// The danger-word safety net. Pure: no database. Sentences from v2's tests.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assessDanger } from "../src/lib/catalog.js";
import { DANGER_GROUPS, findDangerWords, hasDangerWords } from "../src/lib/dangerWords.js";

const groupsOf = (text: string) => findDangerWords(text).map((h) => h.group);

// Each danger in English, Bangla and Banglish, as a family might type it.
const SENTENCES: [string, "en" | "bn" | "banglish", string][] = [
  ["acid", "en", "someone threw acid at my sister"],
  ["acid", "bn", "মেয়েটার মুখে এসিড ছুঁড়ে মেরেছে"],
  ["acid", "banglish", "mukhe acid chure mereche"],
  ["unconscious", "en", "my father is unconscious"],
  ["unconscious", "bn", "আমার বাবা অজ্ঞান হয়ে গেছেন"],
  ["unconscious", "banglish", "abbu oggan"],
  ["unconscious", "banglish", "abbu oggan hoye gese"],
  ["not responding", "en", "grandma is not responding to us"],
  ["not responding", "bn", "ডাকলে সাড়া দিচ্ছে না"],
  ["not responding", "banglish", "dakle sara dicche na"],
  ["not breathing", "en", "the baby is not breathing"],
  ["not breathing", "bn", "বাচ্চা শ্বাস নিচ্ছে না"],
  ["not breathing", "banglish", "baccha shash nicche na"],
  ["breathing stopped", "en", "the baby turned blue while feeding"],
  ["breathing stopped", "bn", "চাচার ঠোঁট নীল হয়ে গেছে"],
  ["breathing stopped", "banglish", "abbur dom bondho hoye asche"],
  ["numbness", "en", "my mother suddenly feels numb on her left side"],
  ["numbness", "bn", "হঠাৎ শরীরের একপাশ অবশ হয়ে গেল"],
  ["numbness", "banglish", "hat pa obosh lagche"],
  ["no pulse", "en", "there is no pulse"],
  ["no pulse", "bn", "নাড়ি পাওয়া যাচ্ছে না"],
  ["no pulse", "banglish", "pulse pawa jacche na"],
  ["fits", "en", "my son is having a seizure"],
  ["fits", "bn", "বাচ্চার খিঁচুনি হচ্ছে"],
  ["fits", "banglish", "baccha r onek jor ar khichuni hocche"],
  ["heavy bleeding", "en", "he is bleeding heavily from the head"],
  ["heavy bleeding", "bn", "মাথা থেকে প্রচুর রক্ত পড়ছে"],
  ["heavy bleeding", "banglish", "matha theke onek rokto porche"],
  ["bleeding will not stop", "en", "the cut won't stop bleeding"],
  ["bleeding will not stop", "bn", "রক্ত থামছে না"],
  ["bleeding will not stop", "banglish", "rokto bondho hocche na"],
  ["choking", "en", "my child is choking on a coin"],
  ["choking", "bn", "বাচ্চার গলায় কিছু আটকে গেছে"],
  ["choking", "banglish", "golay kichu atke geche"],
  ["drowning", "en", "my nephew nearly drowned in the pond"],
  ["drowning", "bn", "ছেলে পানিতে ডুবে গিয়েছিল"],
  ["drowning", "banglish", "pukure panite dube gesilo"],
  ["snakebite", "en", "a snake bite on his leg in the field"],
  ["snakebite", "en", "she was bitten by a snake"],
  ["snakebite", "bn", "ছেলেকে সাপে কামড়েছে"],
  ["snakebite", "bn", "মাঠে সাপে কেটেছে"],
  ["snakebite", "banglish", "sap kamorese"],
  ["snakebite", "banglish", "abbu ke sape kamrise"],
  ["overdose", "en", "my brother took a lot of sleeping pills"],
  ["overdose", "en", "i think she overdosed"],
  ["overdose", "bn", "ভাই ঘুমের ওষুধ খেয়েছে"],
  ["overdose", "bn", "আমার ভাই অনেকগুলো ঘুমের ওষুধ খেয়ে ফেলেছে"],
  ["overdose", "banglish", "ghumer oshud kheyeche"],
  ["overdose", "banglish", "bhai onekgula ghumer oshud kheye feleche"],
];

// Everyday complaints: these must stay quiet.
const EVERYDAY = [
  "i have a headache", "im having a headache", "toothache since morning", "small cut on my finger", "acid reflux after dinner",
  "আমার মাথা ব্যথা করছে", "পেট ব্যথা করছে", "এসিডিটি হয়েছে", "matha betha korche", "khichuri kheye pet betha", "chest pain hocche, ghamche",
  "we saw a snake near the pond", "উঠানে একটা সাপ দেখেছি", "ghum hocche na", "ঘুম আসছে না",
];

describe("danger words", () => {
  for (const [group, lang, text] of SENTENCES) {
    it(`catches ${group} (${lang}): ${text}`, () => {
      assert.ok(groupsOf(text).includes(group), JSON.stringify(findDangerWords(text)));
    });
  }

  it("covers every danger in English, Bangla and Banglish", () => {
    for (const g of DANGER_GROUPS) {
      const langs = [...new Set(SENTENCES.filter(([id]) => id === g.id).map(([, l]) => l))].sort();
      assert.deepEqual([g.id, langs], [g.id, ["banglish", "bn", "en"]]);
    }
  });

  it("catches every listed word on its own", () => {
    const missed = DANGER_GROUPS.flatMap((g) =>
      [...g.en, ...g.bn, ...g.banglish].map((w) => w.replace(/\*$/, "")).filter((w) => !groupsOf(`patient ${w}`).includes(g.id)),
    );
    assert.deepEqual(missed, []);
  });

  for (const text of EVERYDAY) {
    it(`stays quiet for an everyday complaint: ${text}`, () => assert.deepEqual(findDangerWords(text), []));
  }

  it("ignores a plain negation, in English, Bangla and Banglish", () => {
    for (const text of [
      "he is not unconscious", "no fits so far", "did not faint, just dizzy", "অজ্ঞান হয়নি", "অজ্ঞান না, শুধু মাথা ঘুরছে",
      "oggan hoy nai", "abbu oggan na", "khichuni hocche na", "খিঁচুনি হচ্ছে না", "no heavy bleeding",
      "not a snake bite, just a thorn", "no overdose",
    ]) {
      assert.deepEqual([text, findDangerWords(text)], [text, []]);
    }
  });

  it("never drops a word that carries its own 'not'", () => {
    assert.deepEqual(groupsOf("shash nicche na"), ["not breathing"]);
    assert.deepEqual(groupsOf("রক্ত থামছে না"), ["bleeding will not stop"]);
    assert.ok(groupsOf("No, he's not breathing").includes("not breathing"));
  });

  it("still warns when the 'not' belongs to something else", () => {
    assert.deepEqual(groupsOf("oggan hoye gese, shash nicche na"), ["unconscious", "not breathing"]);
    assert.ok(groupsOf("no, he fainted").includes("unconscious"));
  });

  it("doesn't read অবশ্যই (of course) as অবশ (numb), or numb fingers as a stroke sign", () => {
    assert.deepEqual(findDangerWords("অবশ্যই ডাক্তার দেখাবো"), []);
    assert.deepEqual(findDangerWords("my fingertips go numb when I type"), []);
  });

  it("matches Bangla typed in other Unicode forms", () => {
    assert.ok(groupsOf("ফিট হয়ে গেছে").includes("fits"));
    assert.ok(groupsOf("অজ্\u200Dঞান").includes("unconscious"));
  });

  it("quotes the words found, one per danger, in order", () => {
    assert.deepEqual(findDangerWords("Oggan hoye gese ar shash nicche na, oggan").map((h) => h.words), ["oggan", "shash nicche na"]);
    assert.equal(hasDangerWords(""), false);
  });
});

describe("danger words make the case red", () => {
  const allNo = { "other.unconscious": false, "other.bleeding": false, "other.severe": false };

  it("'abbu oggan' is red even with every question answered no", () => {
    const a = assessDanger("other", allNo, "abbu oggan");
    assert.equal(a.red, true);
    assert.equal(a.level, "red");
    assert.deepEqual(a.dangerWords.map((w) => w.group), ["unconscious"]);
    assert.equal(a.bleeding, false, "not a bleeding word");
  });

  it("a bleeding word counts like a yes to the bleeding question", () => {
    for (const text of ["matha theke onek rokto porche", "রক্ত থামছে না", "the cut won't stop bleeding"]) {
      const a = assessDanger("injury", { "injury.bleeding": false }, text);
      assert.deepEqual([text, a.red, a.bleeding], [text, true, true]);
    }
    assert.equal(assessDanger("injury", {}, "no heavy bleeding").bleeding, false);
  });

  it("snakebite and an overdose are red whatever the type and answers", () => {
    for (const text of ["sap kamorese", "সাপে কামড়েছে", "snake bite", "sleeping pills", "ghumer oshud kheyeche", "ঘুমের ওষুধ খেয়েছে", "overdose"]) {
      const a = assessDanger("other", allNo, text);
      assert.deepEqual([text, a.red, a.level], [text, true, "red"]);
    }
  });

  it("a negated phrase is not red", () => {
    const a = assessDanger("other", allNo, "abbu oggan hoy nai, shudhu matha ghure");
    assert.equal(a.red, false);
    assert.equal(a.level, "green");
    assert.deepEqual(a.dangerWords, []);
  });
});
