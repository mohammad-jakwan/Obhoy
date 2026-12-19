// The case flow: send, rounds, accept / redirect / arrived, timers.
//
// Every change to a case runs in one transaction that first locks the case
// row (SELECT ... FOR UPDATE), so an accept, a redirect and the round timer
// can never interleave: the first accept wins and the rest see it.
// After the transaction, the change is pushed to the family's room and to
// every hospital it touched.
import { randomBytes } from "node:crypto";
import type { BloodAnswer, BloodGroup, CaseLevel, EmergencyType, Lang, Prisma, PrismaClient, Unit } from "../generated/prisma/client.js";
import {
  BLOOD_LABEL,
  stockLabel,
  DEMO_ROUND_SECONDS,
  DONORS,
  HOLD_MINUTES,
  MAX_ROUNDS,
  REQUIREMENTS,
  ROUND_SECONDS,
  ROUND_SIZE,
  DANGER_NOW,
  DANGER_QUESTIONS,
  assessDanger,
  raiseForAi,
} from "../lib/catalog.js";
import { classifierFromEnv, type Classification, type Classifier } from "../ai/classify.js";
import { isCalm } from "../lib/calm.js";
import { haversineKm } from "../lib/geo.js";
import { buildPlan, caseNeeds, type Missing, type PlanItem, type PlanResult } from "../lib/plan.js";
import { HttpError } from "../http.js";
import { assertHospitalAccess } from "../auth/middleware.js";
import type { AuthUser } from "../auth/token.js";
import { silentNotifier, type Notifier } from "../notify.js";

type Tx = Prisma.TransactionClient;

export interface NewCase {
  type: EmergencyType;
  lang: Lang;
  danger: Record<string, boolean>;
  bloodGroup?: BloodAnswer;
  freeText?: string;
  lat: number;
  lng: number;
  areaId?: string;
  phone?: string;
  /** The tile the family tapped, if any. The server decides the type source from it. */
  tile?: EmergencyType;
  /** Help said "This may not be an emergency" and the family chose a hospital anyway. */
  askedForHospital?: boolean;
  /** Help's random id for this one Send (kept through a reload): a second Send with it is the same case. */
  sendId?: string;
}

export interface CaseServiceOptions {
  notifier?: Notifier;
  /** The clock. Tests move it forward instead of waiting. */
  now?: () => Date;
  /** 20-second rounds instead of 180. */
  demoMode?: boolean;
  /** Reads the family's words (src/ai). Defaults to the providers in backend/.env. */
  classifier?: Classifier;
}

/** The case code is the family's only key to the case: 96 random bits. */
export function newCaseCode(): string {
  return randomBytes(12).toString("base64url");
}
export const CASE_CODE_RE = /^[A-Za-z0-9_-]{16}$/;

// Plain words for the family when no hospital can take them (from v2, native-checked Bangla).
const NOTICES = {
  no_answer: {
    title: { en: "No hospital answered in time", bn: "সময়মতো কোনো হাসপাতাল উত্তর দেয়নি" },
    body: {
      en: "Call 999 now, and go to the nearest emergency room below.",
      bn: "এখনই ৯৯৯-এ কল করুন, আর নিচের সবচেয়ে কাছের জরুরি বিভাগে যান।",
    },
  },
  // Every hospital asked said no (Forward), none simply ran out of time.
  no_takers: {
    // NEW (Bangla)
    title: { en: "No hospital could take the patient", bn: "কোনো হাসপাতাল রোগী নিতে পারেনি" },
    body: {
      en: "Call 999 now, and go to the nearest emergency room below.",
      bn: "এখনই ৯৯৯-এ কল করুন, আর নিচের সবচেয়ে কাছের জরুরি বিভাগে যান।",
    },
  },
  no_hospital: {
    title: { en: "No hospital within 40 km on Obhoy", bn: "Obhoy-তে ৪০ কিমির মধ্যে কোনো হাসপাতাল নেই" },
    body: {
      en: "Call 999 now. The nearest emergency room we know is below. Health officials see this gap on Obhoy Radar.",
      bn: "এখনই ৯৯৯-এ কল করুন। আমাদের জানা সবচেয়ে কাছের জরুরি বিভাগ নিচে দেওয়া আছে। স্বাস্থ্য কর্মকর্তারা Obhoy Radar-এ এই ঘাটতি দেখতে পান।",
    },
  },
  hold_expired: {
    title: { en: "The bed hold has ended", bn: "বেড ধরে রাখার সময় শেষ" },
    body: { en: "Call the hospital before you go.", bn: "যাওয়ার আগে হাসপাতালে ফোন করে নিন।" },
  },
} as const;

const HOSPITAL_BRIEF = {
  id: true, nameBn: true, nameEn: true, kind: true, phone: true, addressBn: true, addressEn: true, lat: true, lng: true, pricesPublished: true,
} as const;

export class CaseService {
  /** Where live updates go; the routes use it too (bed changes, mass casualty). */
  readonly notifier: Notifier;
  private readonly now: () => Date;
  private readonly roundSeconds: number;
  private readonly classifier: Classifier;

  constructor(
    private readonly prisma: PrismaClient,
    opts: CaseServiceOptions = {},
  ) {
    this.notifier = opts.notifier ?? silentNotifier;
    this.now = opts.now ?? (() => new Date());
    this.roundSeconds = opts.demoMode ? DEMO_ROUND_SECONDS : ROUND_SECONDS;
    this.classifier = opts.classifier ?? classifierFromEnv();
  }

  // ------------------------------------------------------------ family

  /**
   * Help screen 2, before sending. The family's tile wins; with words alone the
   * AI's type is used, or "other" when no AI answered. The level comes from the
   * danger answers and danger words; the AI can only raise green to amber, and
   * an unsure AI or the type "other" keeps it at amber or above. When the words
   * hold a danger word, `nowQuestion` names the one right-now question to ask;
   * a "No" (danger[DANGER_NOW] = false) stops the words forcing red.
   *
   * Red never waits: with `redFirst`, a case that is already red without the AI
   * is answered at once (`aiPending`), while the AI reads the words in the
   * background; the screen asks again for the AI's line. With `aiAllowed`
   * false (the caller hit the rate limit) no provider is called (`aiLimited`).
   */
  async assess(input: {
    type?: EmergencyType;
    text?: string;
    lang: Lang;
    danger: Record<string, boolean>;
    redFirst?: boolean;
    aiAllowed?: boolean;
  }) {
    const text = input.text?.trim() ?? "";
    let ai = text ? this.classifier.peek(text) : null;
    let aiPending = false;
    let aiLimited = false;
    if (text && !ai) {
      const before = input.type ?? "other";
      if (input.aiAllowed === false) aiLimited = true;
      else if (input.redFirst && assessDanger(before, onlyQuestionsOf(before, input.danger), text).red) {
        aiPending = true;
        void this.classifier.classify(text, input.lang); // fills the cache; never rejects
      } else ai = await this.classifier.classify(text, input.lang);
    }
    const type: EmergencyType = input.type ?? ai?.type ?? "other";
    const typeSource = input.type ? "tile" : ai?.type ? "ai" : "default";
    const a = assessDanger(type, onlyQuestionsOf(type, input.danger), text);
    const level = raiseForAi(a.level, ai, { type, hadText: !!text });
    return {
      type,
      typeSource,
      ai: ai ? aiForScreen(ai) : null,
      aiPending,
      aiLimited,
      level,
      // Help may first offer 16263 or a clinic (src/lib/calm.ts).
      calm: isCalm({ level, red: a.red, yes: a.yes, unanswered: a.unanswered, dangerWords: a.dangerWords, ai, aiPending, aiLimited }),
      red: a.red,
      bleeding: a.bleeding,
      dangerWords: a.dangerWords,
      nowQuestion: a.nowQuestion,
      wordsDenied: a.wordsDenied,
      yes: a.yes,
      unanswered: a.unanswered,
      questions: DANGER_QUESTIONS[type].map((q) => ({ id: q.id, bleeding: !!q.bleeding })),
    };
  }

  /**
   * The same Send again: Help's sendId was already used within
   * RESEND_WINDOW_MS. A family whose first Send reached the server but whose
   * answer was lost (slow network, a reload while sending) taps Send again;
   * the desks must not get the case twice, so they get the first case back.
   */
  async resentCase(input: { sendId?: string }, now: Date = this.now()) {
    if (!input.sendId) return null;
    const first = await this.prisma.caseEvent.findFirst({
      where: { kind: "created", at: { gte: new Date(now.getTime() - RESEND_WINDOW_MS) }, data: { path: ["sendId"], equals: input.sendId } },
      select: { case: { select: { code: true, level: true, status: true } } },
    });
    return first?.case ?? null;
  }

  /** Save the case, plan who to ask, and ask round 1. Never waits for the AI. A resend gets the first case back (again: true). */
  async create(input: NewCase): Promise<{ code: string; level: string; status: string; again?: true }> {
    const now = this.now();
    const resent = await this.resentCase(input, now);
    if (resent) return { code: resent.code, level: resent.level, status: resent.status, again: true };
    const danger = assessDanger(input.type, input.danger, input.freeText);
    // Screen 2 already read these words; only that cached answer is used, so
    // sending never waits on a provider, and there is one AI call per case.
    const ai = input.freeText?.trim() ? this.classifier.peek(input.freeText) : null;
    const level = raiseForAi(danger.level, ai, { type: input.type, hadText: !!input.freeText?.trim() });
    const bloodGroup = danger.bleeding ? (input.bloodGroup ?? "unknown") : null;

    let districtId: string | null = null;
    if (input.areaId) {
      const area = await this.prisma.area.findUnique({ where: { id: input.areaId } });
      if (!area) throw new HttpError(400, "Unknown area");
      districtId = area.districtId;
    } else {
      const districts = await this.prisma.district.findMany();
      districtId = districts.sort((a, b) => haversineKm(input.lat, input.lng, a.lat, a.lng) - haversineKm(input.lat, input.lng, b.lat, b.lng))[0]?.id ?? null;
    }

    const hospitals = await this.loadHospitals();
    const plan = buildPlan(hospitals, input, { type: input.type, bleeding: danger.bleeding, bloodGroup, needsVentilator: danger.needsVentilator, needsAtropine: danger.needsAtropine }, now);

    const { id, code, touched } = await this.inTx(async (tx) => {
      const c = await tx.case.create({
        data: {
          code: newCaseCode(),
          createdAt: now,
          lang: input.lang,
          type: input.type,
          typeSource: typeSourceOf(input.type, input.tile, ai),
          ai: ai ? (aiForScreen(ai) as unknown as Prisma.InputJsonValue) : undefined,
          // The AI's own reading; `level` is what the family and the desk act on.
          aiUrgency: ai && ai.modelUrgency !== "unsure" ? ai.modelUrgency : null,
          danger: input.danger,
          level,
          red: danger.red,
          bleeding: danger.bleeding,
          bloodGroup,
          freeText: input.freeText ?? null,
          areaId: input.areaId ?? null,
          districtId,
          lat: input.lat,
          lng: input.lng,
          phone: input.phone ?? null,
          consentAt: now,
          demoMode: this.roundSeconds === DEMO_ROUND_SECONDS,
          roundSeconds: this.roundSeconds,
          status: plan.match === "none" ? "no_hospital" : "asking",
          match: plan.match,
          plan: plan.plan as unknown as Prisma.InputJsonValue,
          skipped: plan.skipped as unknown as Prisma.InputJsonValue,
          nearestEr: (plan.nearestEr ?? undefined) as Prisma.InputJsonValue | undefined,
          tMax: plan.tMax,
          closedAt: plan.match === "none" ? now : null,
          closedReason: plan.match === "none" ? "no_hospital_40km" : null,
        },
      });
      // Shown on the desk as "Family asked for hospital".
      if (input.askedForHospital) await this.event(tx, c.id, "family_asked_hospital", {}, now);
      await this.event(
        tx,
        c.id,
        "created",
        {
          level, match: plan.match, dangerWords: danger.dangerWords.map((w) => w.group), wordsDenied: danger.wordsDenied, ai: ai?.source ?? null,
          ...(input.sendId ? { sendId: input.sendId } : {}),
        },
        now,
      );
      if (plan.match === "none") {
        await this.event(tx, c.id, "no_hospital", {}, now);
        return { id: c.id, code: c.code, touched: [] as string[] };
      }
      const asked = await this.askNextRound(tx, c.id, now);
      return { id: c.id, code: c.code, touched: asked };
    });

    await this.publish(id, touched, touched);
    const saved = await this.prisma.case.findUniqueOrThrow({ where: { id }, select: { status: true } });
    return { code, level, status: saved.status };
  }

  /** What the family's status screen shows. Only the right code opens it. */
  async familyStatus(code: string) {
    if (!CASE_CODE_RE.test(code)) throw new HttpError(404, "No case with this code");
    const c = await this.prisma.case.findUnique({
      where: { code },
      include: {
        acceptedHospital: { select: HOSPITAL_BRIEF },
        requests: { orderBy: [{ round: "asc" }, { rank: "asc" }], include: { hospital: { select: HOSPITAL_BRIEF } } },
        timeline: { orderBy: { at: "asc" }, select: { at: true, kind: true, data: true } },
      },
    });
    if (!c) throw new HttpError(404, "No case with this code");

    const hospitalIds = [...new Set([...c.requests.map((q) => q.hospitalId), ...(c.acceptedHospitalId ? [c.acceptedHospitalId] : [])])];
    const prices = await this.prisma.price.findMany({ where: { hospitalId: { in: hospitalIds }, emergencyType: c.type } });
    const priceOf = (h: { id: string; pricesPublished: boolean }) => {
      const p = h.pricesPublished ? prices.find((x) => x.hospitalId === h.id) : undefined;
      return p ? { depositBdt: p.depositBdt, minBdt: p.minBdt, maxBdt: p.maxBdt } : null;
    };
    const brief = <H extends { id: string; pricesPublished: boolean }>({ pricesPublished: _p, ...h }: H) => ({ ...h, price: priceOf({ id: h.id, pricesPublished: _p }) });

    const nearestEr = c.nearestEr as { hospitalId: string; km: number; tMin: number } | null;
    const erHospital = nearestEr ? await this.prisma.hospital.findUnique({ where: { id: nearestEr.hospitalId }, select: HOSPITAL_BRIEF }) : null;
    const closedBadly = c.status === "no_answer" || c.status === "no_hospital" || c.status === "hold_expired";
    const reasonOf = new Map((c.plan as unknown as { hospitalId: string; reason?: string }[]).map((p) => [p.hospitalId, p.reason]));
    // A hospital asking for the blood group, until the family answers (or the case closes).
    const groupAsk = ["asking", "accepted", "hold_expired"].includes(c.status) ? pendingGroupAsk(c.timeline) : null;
    const groupAsker = groupAsk ? (c.requests.find((q) => q.hospitalId === groupAsk.hospitalId)?.hospital ?? null) : null;

    return {
      code: c.code,
      createdAt: c.createdAt,
      serverTime: this.now(),
      lang: c.lang,
      type: c.type,
      level: c.level,
      red: c.red,
      bleeding: c.bleeding,
      bloodGroup: c.bloodGroup ? BLOOD_LABEL[c.bloodGroup] : null,
      /** A hospital is asking for the patient's blood group and the family hasn't answered yet. */
      bloodGroupAsk:
        groupAsk && groupAsker ? { at: groupAsk.at, hospital: { id: groupAsker.id, nameEn: groupAsker.nameEn, nameBn: groupAsker.nameBn } } : null,
      // Where the patient is, for the family's own map (the code is their key).
      lat: c.lat,
      lng: c.lng,
      /** The phone's latest GPS point while the case is open (null: none sent, or the case closed). */
      live: c.status === "asking" || c.status === "accepted" ? livePoint(c.timeline) : null,
      status: c.status,
      match: c.match,
      round: c.round,
      maxRounds: MAX_ROUNDS,
      roundSeconds: c.roundSeconds,
      roundDeadline: c.roundDeadline,
      /** Show the call-999 note: a danger sign, a partial match, or nobody could take the case. */
      call999: c.red || c.match === "partial" || closedBadly,
      notice: closedBadly ? NOTICES[noticeKey(c.status, c.requests)] : null,
      asked: await Promise.all(
        c.requests.map(async (q) => ({
          round: q.round,
          status: q.status,
          redirectReason: q.redirectReason,
          deadline: q.deadline,
          km: q.km,
          tMin: q.tMin,
          missing: q.missing,
          // Why it is on the list: "nearest", "beds", "er" or "next_nearest" (null on older cases).
          reason: reasonOf.get(q.hospitalId) ?? null,
          hospital: brief(q.hospital),
          blood: c.bloodGroup ? await this.bloodFor(q.hospitalId, c.bloodGroup) : null,
        })),
      ),
      accepted: c.acceptedHospital
        ? {
            hospital: brief(c.acceptedHospital),
            doctorName: c.doctorName,
            unit: c.acceptedUnit,
            acceptedAt: c.acceptedAt,
            holdUntil: c.holdUntil,
            blood: c.bloodGroup ? await this.bloodFor(c.acceptedHospital.id, c.bloodGroup) : null,
          }
        : null,
      arrivedAt: c.arrivedAt,
      closedAt: c.closedAt,
      nearestEr: nearestEr && erHospital ? { ...nearestEr, hospital: erHospital } : null,
      // A desk's change shows as the new level and type; the staff member and their note stay on the desk.
      timeline: c.timeline.filter((e) => e.kind !== LIVE_EVENT).map((e) => (e.kind === "desk_changed" ? { ...e, data: deskChangeForFamily(e.data) } : e)),
    };
  }

  /**
   * A hospital's stock for the case's blood group, for the card
   * "AB+ blood: Available (2 AB+, 10 compatible)". The label counts every bag
   * the patient can receive, the same rule the matching uses; exactBags is the
   * chosen group alone (null for "don't know", which counts O- only).
   */
  async bloodFor(hospitalId: string, group: BloodAnswer) {
    const rows = await this.prisma.bloodStock.findMany({ where: { hospitalId, bloodGroup: { in: DONORS[group] } } });
    const exact = group === "unknown" ? undefined : rows.find((r) => r.bloodGroup === group);
    const last = rows.reduce<Date | null>((d, r) => (!d || r.updatedAt > d ? r.updatedAt : d), null);
    const compatibleBags = rows.reduce((n, r) => n + r.bags, 0);
    return {
      group: BLOOD_LABEL[group],
      label: stockLabel(compatibleBags),
      exactBags: group === "unknown" ? null : (exact?.bags ?? 0),
      compatibleBags,
      updatedAt: exact?.updatedAt ?? last,
    };
  }

  // ------------------------------------------------------------ hospital desk

  /**
   * Take the patient. The doctor is optional: one of this hospital's doctors
   * (doctorId), or a typed name; the family sees "Dr X will see you".
   */
  async accept(user: AuthUser, requestId: string, pick: { doctorId?: string; doctorName?: string } = {}) {
    const now = this.now();
    const out = await this.inTx(async (tx) => {
      const { q, c } = await this.lockRequest(tx, user, requestId);
      let doctorName: string | null = pick.doctorName?.trim() || null;
      if (pick.doctorId) {
        const d = await tx.doctor.findFirst({ where: { id: pick.doctorId, hospitalId: q.hospitalId }, select: { name: true } }).catch((err) => {
          if (isMissingTable(err)) return null; // doctors migration not run yet
          throw err;
        });
        if (!d) throw new HttpError(400, "No such doctor at this hospital", { reason: "unknown_doctor" });
        doctorName = d.name;
      }
      if (c.status !== "asking") {
        throw new HttpError(409, c.acceptedHospitalId && c.acceptedHospitalId !== q.hospitalId ? "Another hospital has already taken this patient" : "This case is closed", {
          reason: c.acceptedHospitalId && c.acceptedHospitalId !== q.hospitalId ? "already_taken" : "closed",
        });
      }
      if (q.status !== "waiting") throw new HttpError(409, "This request is no longer open", { reason: "not_waiting" });
      if (now >= q.deadline) throw new HttpError(409, "Time ran out for this request", { reason: "timed_out" });

      // Check again what the patient needs and this hospital had when it was asked.
      const unit = await this.unitFor(tx, q.hospitalId, c.type, q.unit);
      const gone = await this.goneSinceAsked(tx, q, c);
      // The bed last: taking it is the change, and a refusal undoes it with the rest.
      const bedKnownMissing = ((q.missing ?? []) as unknown as Missing[]).some((m) => m.kind === "bed");
      const bedHeld = unit ? await this.takeBed(tx, q.hospitalId, unit, now) : false;
      if (!bedHeld && !bedKnownMissing) gone.unshift({ kind: "bed", item: REQUIREMENTS[c.type].units.join(",") });
      if (gone.length) {
        throw new HttpError(409, "This hospital no longer has what the patient needs. Forward the case instead.", { reason: "no_longer", missing: gone });
      }

      const holdUntil = new Date(now.getTime() + HOLD_MINUTES * 60_000);
      await tx.hospitalRequest.update({ where: { id: q.id }, data: { status: "accepted", answeredAt: now, answeredById: user.userId, doctorName } });
      const others = await tx.hospitalRequest.findMany({ where: { caseId: c.id, status: "waiting" }, select: { hospitalId: true } });
      await tx.hospitalRequest.updateMany({ where: { caseId: c.id, status: "waiting" }, data: { status: "withdrawn", answeredAt: now } });

      await tx.case.update({
        where: { id: c.id },
        data: { status: "accepted", acceptedHospitalId: q.hospitalId, acceptedUnit: unit, acceptedAt: now, doctorName, holdUntil, bedHeld, roundDeadline: null },
      });

      await this.event(tx, c.id, "accepted", { hospitalId: q.hospitalId, doctorName, ...(pick.doctorId ? { doctorId: pick.doctorId } : {}), unit, holdUntil, bedHeld }, now);
      if (others.length) await this.event(tx, c.id, "withdrawn", { hospitals: others.map((o) => o.hospitalId) }, now);
      return { caseId: c.id, touched: [q.hospitalId, ...others.map((o) => o.hospitalId)], holdUntil };
    });
    await this.publish(out.caseId, out.touched);
    return { status: "accepted" as const, holdUntil: out.holdUntil };
  }

  /**
   * Forward: this hospital can't take the patient. The case leaves its desk and
   * the next best hospital in the plan not yet asked is asked at once, with its
   * own full time to answer (same round); its desk rings and the family sees
   * it. With nobody left to ask and nobody still waiting, the case ends as
   * no_answer (call 999).
   */
  async redirect(user: AuthUser, requestId: string, reason: string) {
    const now = this.now();
    const out = await this.inTx(async (tx) => {
      const { q, c } = await this.lockRequest(tx, user, requestId);
      if (q.status !== "waiting" || c.status !== "asking") throw new HttpError(409, "This request is no longer open", { reason: "not_waiting" });
      await tx.hospitalRequest.update({ where: { id: q.id }, data: { status: "redirected", answeredAt: now, answeredById: user.userId, redirectReason: reason } });
      await this.event(tx, c.id, "redirected", { hospitalId: q.hospitalId, reason }, now);

      const asked = await this.askReplacement(tx, c.id, now, q.hospitalId);
      return { caseId: c.id, touched: [q.hospitalId, ...asked], asked };
    });
    await this.publish(out.caseId, out.touched, out.asked);
    return { status: "redirected" as const, asked: out.asked.length };
  }

  async arrived(user: AuthUser, requestId: string) {
    const now = this.now();
    const out = await this.inTx(async (tx) => {
      const { q, c } = await this.lockRequest(tx, user, requestId);
      if (q.status !== "accepted" || c.acceptedHospitalId !== q.hospitalId || (c.status !== "accepted" && c.status !== "hold_expired")) {
        throw new HttpError(409, "This patient is not expected here", { reason: "closed" });
      }
      // The hold had already given the bed back; the patient takes one again.
      const bedHeld = c.status === "hold_expired" && c.acceptedUnit ? await this.takeBed(tx, q.hospitalId, c.acceptedUnit, now) : c.bedHeld;
      await tx.case.update({ where: { id: c.id }, data: { status: "arrived", arrivedAt: now, closedAt: now, bedHeld } });
      await this.event(tx, c.id, "arrived", { hospitalId: q.hospitalId }, now);
      return { caseId: c.id, touched: [q.hospitalId] };
    });
    await this.publish(out.caseId, out.touched);
    return { status: "arrived" as const };
  }

  /**
   * The hospital that took the patient asks the family for blood donors
   * (e.g. "2 bags of O+"). Allowed while the patient is expected or after
   * arrival; it is logged on the case and shown on the family's status screen.
   * The group is the family's answer unless the desk names one (after a test).
   */
  async requestBlood(user: AuthUser, requestId: string, input: { bags: number; group?: BloodGroup }) {
    const now = this.now();
    const out = await this.inTx(async (tx) => {
      const { q, c } = await this.lockRequest(tx, user, requestId);
      if (q.status !== "accepted" || c.acceptedHospitalId !== q.hospitalId || !["accepted", "hold_expired", "arrived"].includes(c.status)) {
        throw new HttpError(409, "Only the hospital that took the patient can ask for blood", { reason: "not_accepted" });
      }
      const known = c.bloodGroup && c.bloodGroup !== "unknown" ? c.bloodGroup : null;
      const group = input.group ?? known;
      if (!group) throw new HttpError(400, "Choose the blood group: the family didn't know it", { reason: "group_needed" });
      // One ask at a time: not while the last one still waits for the family's answer.
      const asks = await tx.caseEvent.findMany({ where: { caseId: c.id, kind: { in: DONOR_EVENTS } }, orderBy: { at: "asc" }, select: { at: true, kind: true, data: true } });
      const open = pendingDonorAsk(asks, now);
      if (open) throw new HttpError(409, "The family hasn't answered the last ask yet", { reason: "ask_waiting", at: open.at });
      const data = { hospitalId: q.hospitalId, group: BLOOD_LABEL[group], bags: input.bags };
      await this.event(tx, c.id, "blood_requested", data, now);
      return { caseId: c.id, touched: [q.hospitalId], data };
    });
    await this.publish(out.caseId, out.touched);
    return { status: "blood_requested" as const, ...out.data, at: now };
  }

  /**
   * A hospital asks the family for the patient's blood group: while it is
   * asked (and still answering) or once it has taken the patient, and only
   * when the group isn't known yet. The ask is saved on the case's timeline, so
   * the family's screen shows it at once and after a reload; asking again
   * while an ask is still unanswered adds nothing.
   */
  async askBloodGroup(user: AuthUser, requestId: string) {
    const now = this.now();
    const out = await this.inTx(async (tx) => {
      const { q, c } = await this.lockRequest(tx, user, requestId);
      const asked = q.status === "waiting" && c.status === "asking";
      const took = q.status === "accepted" && c.acceptedHospitalId === q.hospitalId && (c.status === "accepted" || c.status === "hold_expired");
      if (!asked && !took) throw new HttpError(409, "This hospital no longer has this case", { reason: "not_open" });
      if (c.bloodGroup && c.bloodGroup !== "unknown") throw new HttpError(409, "The blood group is already known", { reason: "group_known" });
      const events = await tx.caseEvent.findMany({ where: { caseId: c.id, kind: { in: GROUP_EVENTS } }, orderBy: { at: "asc" }, select: { at: true, kind: true, data: true } });
      const open = pendingGroupAsk(events);
      if (open) return { caseId: c.id, touched: [] as string[], at: open.at, again: true };
      await this.event(tx, c.id, "blood_group_asked", { hospitalId: q.hospitalId }, now);
      return { caseId: c.id, touched: [q.hospitalId], at: now, again: false };
    });
    if (!out.again) await this.publish(out.caseId, out.touched);
    return { status: "blood_group_asked" as const, at: out.at };
  }

  /**
   * The family answers the hospital's ask for blood donors: donors are coming,
   * or they can't find any. Saved on the case; the hospital's desk sees it at
   * once and is prompted to update its blood stock.
   */
  async answerDonors(code: string, answer: DonorAnswer) {
    if (!CASE_CODE_RE.test(code)) throw new HttpError(404, "No case with this code");
    const now = this.now();
    const out = await this.inTx(async (tx) => {
      const found = await tx.case.findUnique({ where: { code }, select: { id: true } });
      if (!found) throw new HttpError(404, "No case with this code");
      const c = await this.lockCase(tx, found.id);
      if (!["accepted", "hold_expired", "arrived"].includes(c.status) || !c.acceptedHospitalId) throw new HttpError(409, "No hospital is asking for blood", { reason: "no_ask" });
      const events = await tx.caseEvent.findMany({ where: { caseId: c.id, kind: { in: DONOR_EVENTS } }, orderBy: { at: "asc" }, select: { at: true, kind: true, data: true } });
      const open = pendingDonorAsk(events);
      if (!open) throw new HttpError(409, "No hospital is asking for blood", { reason: "no_ask" });
      await this.event(tx, c.id, "blood_donor_reply", { answer, hospitalId: open.hospitalId, askAt: open.at.toISOString() }, now);
      return { caseId: c.id, touched: [open.hospitalId] };
    });
    await this.publish(out.caseId, out.touched);
    return { answer, at: now };
  }

  /**
   * The family answers a hospital's blood-group ask on the waiting screen
   * (a group or "unknown"). Saved on the case; every hospital still asked or
   * holding the patient sees it at once.
   */
  async answerBloodGroup(code: string, group: BloodAnswer) {
    if (!CASE_CODE_RE.test(code)) throw new HttpError(404, "No case with this code");
    const now = this.now();
    const out = await this.inTx(async (tx) => {
      const found = await tx.case.findUnique({ where: { code }, select: { id: true } });
      if (!found) throw new HttpError(404, "No case with this code");
      const c = await this.lockCase(tx, found.id);
      if (!["asking", "accepted", "hold_expired"].includes(c.status)) throw new HttpError(409, "This case is closed", { reason: "closed" });
      const events = await tx.caseEvent.findMany({ where: { caseId: c.id, kind: { in: GROUP_EVENTS } }, orderBy: { at: "asc" }, select: { at: true, kind: true, data: true } });
      const open = pendingGroupAsk(events);
      if (!open) throw new HttpError(409, "No hospital is asking for the blood group", { reason: "no_ask" });
      await tx.case.update({ where: { id: c.id }, data: { bloodGroup: group } });
      await this.event(tx, c.id, "blood_group_given", { group: BLOOD_LABEL[group], askedBy: open.hospitalId }, now);
      const holding = await tx.hospitalRequest.findMany({ where: { caseId: c.id, status: { in: ["waiting", "accepted"] } }, select: { hospitalId: true } });
      return { caseId: c.id, touched: [open.hospitalId, ...holding.map((h) => h.hospitalId)] };
    });
    await this.publish(out.caseId, out.touched);
    return { bloodGroup: BLOOD_LABEL[group] };
  }

  /**
   * The two ends of the family's road route, once a hospital has accepted:
   * the place they set and that hospital. The key is shared with the desk's
   * route, so OSRM is asked once per case. 404 for a bad code, 409 before an
   * accept or after the case closed.
   */
  async routeEnds(code: string) {
    if (!CASE_CODE_RE.test(code)) throw new HttpError(404, "No case with this code");
    const c = await this.prisma.case.findUnique({
      where: { code },
      select: { id: true, status: true, lat: true, lng: true, acceptedHospital: { select: { id: true, lat: true, lng: true } } },
    });
    if (!c) throw new HttpError(404, "No case with this code");
    if (c.status !== "accepted" || !c.acceptedHospital) throw new HttpError(409, "No hospital has taken this case", { reason: "not_accepted" });
    const h = c.acceptedHospital;
    return { key: `${c.id}|${h.id}`, from: { lat: c.lat, lng: c.lng }, to: { lat: h.lat, lng: h.lng } };
  }

  /** What picks the case's first-aid card: its type, danger answers and the family's words. 404 for a bad code. */
  async firstAidInput(code: string) {
    if (!CASE_CODE_RE.test(code)) throw new HttpError(404, "No case with this code");
    const c = await this.prisma.case.findUnique({ where: { code }, select: { id: true, type: true, danger: true, freeText: true } });
    if (!c) throw new HttpError(404, "No case with this code");
    const danger = c.danger && typeof c.danger === "object" && !Array.isArray(c.danger) ? (c.danger as Record<string, unknown>) : null;
    return { key: c.id, type: c.type, danger, words: c.freeText };
  }

  /**
   * The phone's latest GPS point while the case is open (Help sends one about
   * every 10 seconds once the family allowed location). Only the latest point
   * is kept, in one timeline row that is overwritten; the place the family set
   * (case lat/lng, used for matching) never changes. It goes live to the
   * family's room and, once a hospital has taken the patient, to that
   * hospital's desk only. A point sooner than 4 seconds after the last is
   * dropped. Refused once the case is closed.
   */
  async updateLocation(code: string, point: { lat: number; lng: number; accuracy?: number }) {
    if (!CASE_CODE_RE.test(code)) throw new HttpError(404, "No case with this code");
    const now = this.now();
    const out = await this.inTx(async (tx) => {
      const found = await tx.case.findUnique({ where: { code }, select: { id: true } });
      if (!found) throw new HttpError(404, "No case with this code");
      const c = await this.lockCase(tx, found.id);
      if (c.status !== "asking" && c.status !== "accepted") throw new HttpError(409, "This case is closed", { reason: "closed" });
      const last = await tx.caseEvent.findFirst({ where: { caseId: c.id, kind: LIVE_EVENT }, orderBy: { at: "desc" }, select: { id: true, at: true } });
      if (last && now.getTime() - last.at.getTime() < MIN_LIVE_GAP_MS) return { saved: false as const, code: c.code };
      const data = { lat: point.lat, lng: point.lng, ...(point.accuracy !== undefined ? { accuracy: Math.round(point.accuracy) } : {}) };
      if (last) await tx.caseEvent.update({ where: { id: last.id }, data: { at: now, data } });
      else await this.event(tx, c.id, LIVE_EVENT, data, now);
      return { saved: true as const, code: c.code, caseId: c.id, accepted: c.status === "accepted" ? c.acceptedHospitalId : null };
    });
    if (out.saved) {
      const live = { lat: point.lat, lng: point.lng, at: now };
      this.notifier.toCase(out.code, "case:location", live);
      if (out.accepted) this.notifier.toHospital(out.accepted, "case:location", { caseId: out.caseId, ...live });
    }
    return { saved: out.saved };
  }

  /**
   * The family cancels the request on Help (after "Are you sure?"): while
   * hospitals are still being asked, or a bed is held. Every hospital still
   * asked is withdrawn, a held bed is given back, and the desks are told.
   */
  async cancel(code: string) {
    if (!CASE_CODE_RE.test(code)) throw new HttpError(404, "No case with this code");
    const now = this.now();
    let out: { caseId: string; touched: string[] };
    try {
      out = await this.inTx(async (tx) => {
        const found = await tx.case.findUnique({ where: { code }, select: { id: true } });
        if (!found) throw new HttpError(404, "No case with this code");
        const c = await this.lockCase(tx, found.id);
        if (c.status !== "asking" && c.status !== "accepted") throw new HttpError(409, "This case is already closed", { reason: "closed" });
        const holding = await tx.hospitalRequest.findMany({ where: { caseId: c.id, status: { in: ["waiting", "accepted"] } }, select: { hospitalId: true } });
        await tx.case.update({ where: { id: c.id }, data: { status: "cancelled", closedAt: now, roundDeadline: null, bedHeld: false } });
        await tx.hospitalRequest.updateMany({ where: { caseId: c.id, status: "waiting" }, data: { status: "withdrawn", answeredAt: now } });
        if (c.status === "accepted" && c.bedHeld && c.acceptedHospitalId && c.acceptedUnit) {
          await tx.$executeRaw`
            update hospital_units set free_beds = least(free_beds + 1, total_beds), updated_at = ${now}
            where hospital_id = ${c.acceptedHospitalId} and unit = ${c.acceptedUnit}::"Unit"`;
        }
        await this.event(tx, c.id, "family_cancelled", { from: c.status }, now);
        return { caseId: c.id, touched: holding.map((h) => h.hospitalId) };
      });
    } catch (err) {
      // The database doesn't know "cancelled" until the migration runs: nothing was changed.
      if (isUnknownEnumValue(err)) throw new HttpError(503, "Cancelling isn't ready yet. Call the hospital to cancel.", {
          reason: "cancel_not_ready",
          errorBn: "বাতিল করার ব্যবস্থা এখনো চালু হয়নি। বাতিল করতে হাসপাতালে ফোন করুন।",
        });
      throw err;
    }
    await this.publish(out.caseId, out.touched);
    return { status: "cancelled" as const };
  }

  /**
   * A nurse sets the case's level and type, with a short reason: the hospital
   * must still be asked (waiting) or have taken the patient. Every change is
   * kept on the case's timeline (old and new level and type, reason, who,
   * when), and the family's screen, every desk with the case open and Radar
   * update at once. The plan of who to ask next is not worked out again.
   */
  async changeLevel(user: AuthUser, requestId: string, input: { level: CaseLevel; type: EmergencyType; reason: string }) {
    const now = this.now();
    const out = await this.inTx(async (tx) => {
      const { q, c } = await this.lockRequest(tx, user, requestId);
      if (q.status !== "waiting" && q.status !== "accepted") throw new HttpError(409, "This hospital no longer has this case", { reason: "not_open" });
      if (c.level === input.level && c.type === input.type) throw new HttpError(400, "Choose a different level or type", { reason: "unchanged" });
      await tx.case.update({ where: { id: c.id }, data: { level: input.level, type: input.type, red: input.level === "red" } });
      const change = {
        hospitalId: q.hospitalId,
        by: user.userId,
        from: { level: c.level, type: c.type },
        to: { level: input.level, type: input.type },
        reason: input.reason,
      };
      await this.event(tx, c.id, "desk_changed", change, now);
      const open = await tx.hospitalRequest.findMany({ where: { caseId: c.id, status: { in: ["waiting", "accepted"] } }, select: { hospitalId: true } });
      return { caseId: c.id, touched: [q.hospitalId, ...open.map((o) => o.hospitalId)], change };
    });
    await this.publish(out.caseId, out.touched);
    return { status: "changed" as const, ...out.change.to, from: out.change.from, reason: out.change.reason, at: now };
  }

  /**
   * A calm case the family took to the 16263 helpline or a clinic instead of a
   * hospital: one row for Radar's count, with only the choice, type, language
   * and nearest district (never the words, phone or exact place). Needs the
   * calm_advice migration; until it runs this answers 503 and nothing else breaks.
   */
  async recordCalm(input: { choice: "helpline" | "clinic"; type: EmergencyType; lang: Lang; lat?: number; lng?: number; areaId?: string }) {
    let districtId: string | null = null;
    if (input.areaId) districtId = (await this.prisma.area.findUnique({ where: { id: input.areaId }, select: { districtId: true } }))?.districtId ?? null;
    else if (input.lat !== undefined && input.lng !== undefined) {
      const districts = await this.prisma.district.findMany({ select: { id: true, lat: true, lng: true } });
      districtId = districts.sort((a, b) => haversineKm(input.lat!, input.lng!, a.lat, a.lng) - haversineKm(input.lat!, input.lng!, b.lat, b.lng))[0]?.id ?? null;
    }
    try {
      await this.prisma.calmAdvice.create({ data: { choice: input.choice, type: input.type, lang: input.lang, districtId, createdAt: this.now() } });
    } catch (err) {
      if (isMissingTable(err)) throw new HttpError(503, "Not counted yet", { reason: "calm_not_ready" });
      throw err;
    }
    this.notifier.toRadar("calm:added", { choice: input.choice });
    return { status: "counted" as const };
  }

  /** The desk opened the request: it stops counting on the bell. */
  async markRead(user: AuthUser, requestId: string) {
    const q = await this.prisma.hospitalRequest.findUnique({ where: { id: requestId }, select: { hospitalId: true, readAt: true } });
    if (!q) throw new HttpError(404, "No such request");
    assertHospitalAccess(user, q.hospitalId, "write");
    const readAt = q.readAt ?? this.now();
    if (!q.readAt) await this.prisma.hospitalRequest.update({ where: { id: requestId }, data: { readAt } });
    await this.ringBell(q.hospitalId);
    return { id: requestId, readAt };
  }

  /** Waiting requests the desk hasn't opened yet: the bell's number. */
  unreadCount(hospitalId: string): Promise<number> {
    return this.prisma.hospitalRequest.count({ where: { hospitalId, status: "waiting", readAt: null } });
  }

  // ------------------------------------------------------------ timers

  /**
   * Move every case whose timer ran out: a round that ran out of time asks the
   * next round (or ends as no_answer); a bed hold that ran out gives the bed
   * back. Also wipes call-back numbers older than 30 days.
   * `only` limits the tick to some cases (tests).
   */
  async tick(only?: string[]): Promise<number> {
    const now = this.now();
    const due = await this.prisma.case.findMany({
      where: {
        ...(only ? { id: { in: only } } : {}),
        OR: [
          { status: "asking", roundDeadline: { lte: now } },
          // A forward gives the hospital it asks its own deadline, so requests in a round can end at different times.
          { status: "asking", requests: { some: { status: "waiting", deadline: { lte: now } } } },
          { status: "accepted", holdUntil: { lte: now }, arrivedAt: null },
        ],
      },
      select: { id: true },
      orderBy: { createdAt: "asc" },
    });

    let changed = 0;
    for (const { id } of due) {
      const out = await this.inTx(async (tx) => {
        const c = await this.lockCase(tx, id);
        if (c.status === "asking") {
          // Every request whose own time ran out; the next round only once nobody is left waiting.
          const late = await tx.hospitalRequest.findMany({ where: { caseId: id, status: "waiting", deadline: { lte: now } }, select: { hospitalId: true } });
          const waiting = await tx.hospitalRequest.findMany({ where: { caseId: id, status: "waiting", deadline: { gt: now } }, select: { deadline: true } });
          if (late.length) {
            await tx.hospitalRequest.updateMany({ where: { caseId: id, status: "waiting", deadline: { lte: now } }, data: { status: "timed_out", answeredAt: now } });
            await this.event(tx, id, "round_timed_out", { round: c.round, hospitals: late.map((x) => x.hospitalId) }, now);
          }
          if (waiting.length === 0) {
            const asked = await this.askNextRound(tx, id, now);
            return { touched: [...late.map((x) => x.hospitalId), ...asked], asked };
          }
          // Others still have time: the family's countdown runs to the last of them.
          const last = waiting.reduce((d, w) => (w.deadline > d ? w.deadline : d), waiting[0]!.deadline);
          await tx.case.update({ where: { id }, data: { roundDeadline: last } });
          return late.length ? { touched: late.map((x) => x.hospitalId), asked: [] } : null;
        }
        if (c.status === "accepted" && c.holdUntil && now >= c.holdUntil && !c.arrivedAt) {
          await tx.case.update({ where: { id }, data: { status: "hold_expired", closedAt: now, bedHeld: false } });
          // Give the bed back only if accepting really took one.
          if (c.bedHeld && c.acceptedHospitalId && c.acceptedUnit) {
            await tx.$executeRaw`
              update hospital_units set free_beds = least(free_beds + 1, total_beds), updated_at = ${now}
              where hospital_id = ${c.acceptedHospitalId} and unit = ${c.acceptedUnit}::"Unit"`;
          }
          await this.event(tx, id, "hold_expired", { hospitalId: c.acceptedHospitalId }, now);
          return { touched: c.acceptedHospitalId ? [c.acceptedHospitalId] : [], asked: [] };
        }
        return null;
      });
      if (out) {
        changed++;
        await this.publish(id, out.touched, out.asked);
      }
    }

    if (!only) {
      await this.prisma.case.updateMany({
        where: { phone: { not: null }, createdAt: { lt: new Date(now.getTime() - 30 * 24 * 3600_000) } },
        data: { phone: null, phoneWipedAt: now },
      });
    }
    return changed;
  }

  // ------------------------------------------------------------ internals

  /** A transaction with room to wait for the case lock over a slow link. */
  private inTx<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(fn, { maxWait: 10_000, timeout: 20_000 });
  }

  /** Hospitals a family can be sent to. Radar's fictional demo hospitals never are. */
  private loadHospitals() {
    return this.prisma.hospital.findMany({
      where: { demo: false },
      include: { units: true, specialists: true, equipment: true, bloodStock: true, antivenom: true, erLoad: true },
    });
  }

  private async lockCase(tx: Tx, id: string) {
    await tx.$queryRaw`select id from cases where id = ${id}::uuid for update`;
    return tx.case.findUniqueOrThrow({ where: { id } });
  }

  /** Load a request the user may change, then lock its case and re-read both. */
  private async lockRequest(tx: Tx, user: AuthUser, requestId: string) {
    const first = await tx.hospitalRequest.findUnique({ where: { id: requestId }, select: { caseId: true, hospitalId: true } });
    if (!first) throw new HttpError(404, "No such request");
    assertHospitalAccess(user, first.hospitalId, "write");
    const c = await this.lockCase(tx, first.caseId);
    const q = await tx.hospitalRequest.findUniqueOrThrow({ where: { id: requestId } });
    return { q, c };
  }

  /** The plan's hospitals (at most 3 rounds' worth) that haven't been asked yet, best first. */
  private async notYetAsked(tx: Tx, caseId: string, plan: PlanItem[]): Promise<PlanItem[]> {
    const asked = new Set((await tx.hospitalRequest.findMany({ where: { caseId }, select: { hospitalId: true } })).map((q) => q.hospitalId));
    return plan.slice(0, MAX_ROUNDS * ROUND_SIZE).filter((p) => !asked.has(p.hospitalId));
  }

  /**
   * After a forward: ask the next hospital not yet asked at once, in the
   * current round, with a full answer time of its own. Nobody left to ask:
   * once nobody is waiting either, the case ends as no_answer.
   */
  private async askReplacement(tx: Tx, caseId: string, now: Date, from: string): Promise<string[]> {
    const c = await tx.case.findUniqueOrThrow({ where: { id: caseId }, select: { round: true, plan: true, roundSeconds: true, roundDeadline: true } });
    const [p] = await this.notYetAsked(tx, caseId, c.plan as unknown as PlanItem[]);
    if (!p) {
      const waiting = await tx.hospitalRequest.count({ where: { caseId, status: "waiting" } });
      if (waiting === 0) return this.askNextRound(tx, caseId, now);
      return [];
    }
    const rank = (await tx.hospitalRequest.count({ where: { caseId } })) + 1;
    const deadline = new Date(now.getTime() + c.roundSeconds * 1000);
    await tx.hospitalRequest.create({
      data: {
        caseId, hospitalId: p.hospitalId, round: c.round, rank, sentAt: now, deadline, status: "waiting", unit: p.unit,
        missing: p.missing as unknown as Prisma.InputJsonValue, score: p.score, tMin: p.tMin, km: p.km, pFree: p.pFree, pSource: p.pSource,
      },
    });
    const roundDeadline = c.roundDeadline && c.roundDeadline > deadline ? c.roundDeadline : deadline;
    await tx.case.update({ where: { id: caseId }, data: { roundDeadline } });
    await this.event(tx, caseId, "forwarded", { from, to: p.hospitalId, round: c.round, deadline }, now);
    return [p.hospitalId];
  }

  /** Ask the next 3 in the plan not yet asked; with nobody left (or after 3 rounds) the case ends as no_answer. */
  private async askNextRound(tx: Tx, caseId: string, now: Date): Promise<string[]> {
    const c = await tx.case.findUniqueOrThrow({ where: { id: caseId }, select: { round: true, plan: true, roundSeconds: true } });
    const next = c.round + 1;
    const plan = c.plan as unknown as PlanItem[];
    const slice = next > MAX_ROUNDS ? [] : (await this.notYetAsked(tx, caseId, plan)).slice(0, ROUND_SIZE);
    const already = await tx.hospitalRequest.count({ where: { caseId } });

    if (slice.length === 0) {
      await tx.case.update({ where: { id: caseId }, data: { status: "no_answer", closedReason: "no_answer", closedAt: now, roundDeadline: null } });
      await this.event(tx, caseId, "no_answer", { rounds: c.round }, now);
      return [];
    }

    const deadline = new Date(now.getTime() + c.roundSeconds * 1000);
    await tx.hospitalRequest.createMany({
      data: slice.map((p, i) => ({
        caseId,
        hospitalId: p.hospitalId,
        round: next,
        rank: already + i + 1,
        sentAt: now,
        deadline,
        status: "waiting" as const,
        unit: p.unit,
        missing: p.missing as unknown as Prisma.InputJsonValue,
        score: p.score,
        tMin: p.tMin,
        km: p.km,
        pFree: p.pFree,
        pSource: p.pSource,
      })),
      skipDuplicates: true,
    });
    await tx.case.update({ where: { id: caseId }, data: { round: next, roundDeadline: deadline, status: "asking" } });
    const hospitals = slice.map((p) => p.hospitalId);
    await this.event(tx, caseId, "round_sent", { round: next, hospitals, deadline }, now);
    return hospitals;
  }

  /**
   * The unit to admit to, only ever one the emergency type lists: the planned
   * unit if it still has a free bed, else the first listed unit with one, else
   * the planned unit (or the first listed one the hospital has) with no bed free.
   * Null when the hospital has none of the type's units.
   */
  private async unitFor(tx: Tx, hospitalId: string, type: EmergencyType, planned: Unit | null): Promise<Unit | null> {
    const listed = REQUIREMENTS[type].units;
    const rows = await tx.hospitalUnit.findMany({ where: { hospitalId, unit: { in: listed } } });
    const free = (u: Unit) => rows.some((r) => r.unit === u && r.freeBeds > 0);
    if (planned && free(planned)) return planned;
    const withBed = listed.find(free);
    if (withBed) return withBed;
    if (planned && listed.includes(planned)) return planned;
    return listed.find((u) => rows.some((r) => r.unit === u && r.totalBeds > 0)) ?? null;
  }

  /**
   * What the patient needs that this hospital had when it was asked and no
   * longer has: working equipment, and blood it can give. Things already
   * missing when it was asked were known to the desk and the family, so they
   * don't count. (The bed is checked by taking it.)
   */
  private async goneSinceAsked(tx: Tx, q: { hospitalId: string; missing: Prisma.JsonValue }, c: { type: EmergencyType; danger: Prisma.JsonValue; freeText: string | null; bleeding: boolean; bloodGroup: BloodAnswer | null }): Promise<Missing[]> {
    const known = ((q.missing ?? []) as unknown as Missing[]);
    const knew = (kind: Missing["kind"], item?: string) => known.some((m) => m.kind === kind && (item === undefined || m.item === item));
    const d = assessDanger(c.type, (c.danger ?? {}) as Record<string, boolean>, c.freeText ?? undefined);
    const needs = caseNeeds({ type: c.type, bleeding: c.bleeding, bloodGroup: c.bloodGroup, needsVentilator: d.needsVentilator, needsAtropine: d.needsAtropine });
    const gone: Missing[] = [];
    if (needs.equipment.length) {
      const have = await tx.equipment.findMany({ where: { hospitalId: q.hospitalId, equipment: { in: needs.equipment }, working: true }, select: { equipment: true } });
      for (const e of needs.equipment) if (!have.some((h) => h.equipment === e) && !knew("equipment", e)) gone.push({ kind: "equipment", item: e });
    }
    if (c.bleeding && !knew("blood") && !knew("blood_bank")) {
      const group = c.bloodGroup ?? "unknown";
      const rows = await tx.bloodStock.findMany({ where: { hospitalId: q.hospitalId, bloodGroup: { in: DONORS[group] } }, select: { bags: true } });
      if (rows.reduce((n, r) => n + r.bags, 0) < 1) gone.push({ kind: "blood", item: BLOOD_LABEL[group] });
    }
    return gone;
  }

  /** Take one free bed; false when the unit had none left to take. */
  private async takeBed(tx: Tx, hospitalId: string, unit: Unit, now: Date): Promise<boolean> {
    const n = await tx.$executeRaw`
      update hospital_units set free_beds = free_beds - 1, updated_at = ${now}
      where hospital_id = ${hospitalId} and unit = ${unit}::"Unit" and free_beds > 0`;
    return n > 0;
  }

  private event(tx: Tx, caseId: string, kind: string, data: Record<string, unknown>, at: Date) {
    return tx.caseEvent.create({ data: { caseId, kind, data: data as Prisma.InputJsonValue, at } });
  }

  private async ringBell(hospitalId: string) {
    this.notifier.toHospital(hospitalId, "bell", { unread: await this.unreadCount(hospitalId) });
  }

  /** Push the change: full status to the family, a nudge and the bell to each hospital touched. */
  private async publish(caseId: string, touched: string[], newlyAsked: string[] = []) {
    try {
      const c = await this.prisma.case.findUniqueOrThrow({ where: { id: caseId }, select: { code: true, status: true } });
      this.notifier.toCase(c.code, "case:status", await this.familyStatus(c.code));
      for (const h of new Set(touched)) {
        this.notifier.toHospital(h, newlyAsked.includes(h) ? "request:new" : "request:changed", { caseId, status: c.status });
        await this.ringBell(h);
      }
      // Radar sees only figures added up on the server (districts under 5 hidden),
      // so a single case's id, place or type is never sent to it: just the status,
      // which rings the planner's bell when nobody could take a case.
      this.notifier.toRadar("case:changed", { status: c.status });
    } catch (err) {
      // The change is saved; a failed push must not turn it into an error.
      console.error("publish failed", err);
    }
  }
}

/** What the screen and the case keep of the AI's reading. */
function aiForScreen(ai: Classification) {
  return {
    type: ai.type,
    urgency: ai.urgency,
    modelUrgency: ai.modelUrgency,
    why: ai.why,
    label: ai.label,
    source: ai.source,
    model: ai.model,
    raisedBySafetyNet: ai.raisedBySafetyNet,
  };
}

/** Danger answers that belong to this type's questions (and the right-now answer); the rest are dropped. */
function onlyQuestionsOf(type: EmergencyType, danger: Record<string, boolean>) {
  return Object.fromEntries(Object.entries(danger).filter(([k]) => k === DANGER_NOW || DANGER_QUESTIONS[type].some((q) => q.id === k)));
}

/** How long a second Send of the same case counts as a resend. */
export const RESEND_WINDOW_MS = 5 * 60_000;

/** The one timeline row holding the phone's latest GPS point (overwritten, never added to). */
export const LIVE_EVENT = "live_location";
const MIN_LIVE_GAP_MS = 4_000;

/** The latest live point from a case's timeline, or null. */
export function livePoint(events: { at: Date; kind: string; data: Prisma.JsonValue }[]): { lat: number; lng: number; at: Date } | null {
  // Any order: the newest wins (there is normally just one row).
  const e = events.filter((x) => x.kind === LIVE_EVENT).reduce<(typeof events)[number] | undefined>((a, x) => (!a || x.at > a.at ? x : a), undefined);
  const d = e?.data as { lat?: unknown; lng?: unknown } | undefined;
  return e && typeof d?.lat === "number" && typeof d?.lng === "number" ? { lat: d.lat, lng: d.lng, at: e.at } : null;
}

/** The timeline kinds of a hospital's blood-group ask and the family's answer. */
export const GROUP_EVENTS = ["blood_group_asked", "blood_group_given"];

/**
 * The hospital's blood-group ask still waiting for the family's answer, from
 * the case's timeline in time order: the newest ask with no answer after it.
 */
export function pendingGroupAsk(events: { at: Date; kind: string; data: Prisma.JsonValue }[]): { at: Date; hospitalId: string } | null {
  let open: { at: Date; hospitalId: string } | null = null;
  for (const e of events) {
    if (e.kind === "blood_group_asked") open = { at: e.at, hospitalId: String((e.data as { hospitalId?: string } | null)?.hospitalId ?? "") };
    else if (e.kind === "blood_group_given") open = null;
  }
  return open;
}

/** The family's answer to a hospital's ask for blood donors. */
export type DonorAnswer = "coming" | "none";
/** The timeline kinds of a hospital's ask for donors and the family's reply. */
export const DONOR_EVENTS = ["blood_requested", "blood_donor_reply"];
/** After this long with no reply, the desk may ask again. */
export const DONOR_ASK_WAIT_MS = 30 * 60_000;

/**
 * The hospital's ask for donors still waiting for the family's reply: the
 * newest ask with no reply after it (and, given `now`, asked under 30 min ago).
 */
export function pendingDonorAsk(events: { at: Date; kind: string; data: Prisma.JsonValue }[], now?: Date): { at: Date; hospitalId: string } | null {
  let open: { at: Date; hospitalId: string } | null = null;
  for (const e of events) {
    if (e.kind === "blood_requested") open = { at: e.at, hospitalId: String((e.data as { hospitalId?: string } | null)?.hospitalId ?? "") };
    else if (e.kind === "blood_donor_reply") open = null;
  }
  if (open && now && now.getTime() - open.at.getTime() >= DONOR_ASK_WAIT_MS) return null;
  return open;
}

/** Postgres refused an enum value it doesn't have yet (a migration that hasn't run). */
export function isUnknownEnumValue(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /invalid input value for enum/i.test(msg);
}

/** Prisma's "table does not exist" (a migration that hasn't run yet). */
export function isMissingTable(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === "P2021";
}

/** What the family's timeline keeps of a desk's change: the new level and type. */
function deskChangeForFamily(data: Prisma.JsonValue): Prisma.JsonValue {
  const d = (data ?? {}) as { from?: Prisma.JsonValue; to?: Prisma.JsonValue };
  return { from: d.from ?? null, to: d.to ?? null };
}

/**
 * How the type was chosen, decided here rather than trusted from the browser:
 * the tile the family tapped, else the AI's answer for these words, else
 * "default" (words only and no AI answer, or a type neither of them gave).
 */
export function typeSourceOf(type: EmergencyType, tile: EmergencyType | undefined, ai: Classification | null): "tile" | "ai" | "default" {
  if (tile && tile === type) return "tile";
  if (ai?.type === type) return "ai";
  return "default";
}

export type { PlanResult };

/**
 * Which notice a closed case shows. A case that ran out of hospitals where
 * every one asked said no (none ran out of time) was turned down, not left
 * unanswered: "No hospital could take the patient".
 */
export function noticeKey(status: string, requests: { status: string }[]): keyof typeof NOTICES {
  if (status === "no_answer" && requests.length > 0 && requests.every((q) => q.status === "redirected")) return "no_takers";
  return status as keyof typeof NOTICES;
}
