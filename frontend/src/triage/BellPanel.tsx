"use client";

// The bell's dropdown: the latest events on this desk (new case, blood answer,
// family arrived), newest first, with the sound switch. Opening it marks them seen.

import { useEffect, useRef } from "react";
import type { BellEvent } from "./bell";
import type { Lang } from "@/help/texts";
import { ago, tt } from "./texts";

const KIND_TEXT = { new: "bellp.new", blood: "bellp.blood", arrived: "bellp.arrived", donorAsk: "bellp.donorAsk", donors: "bellp.donorsComing" } as const;
const DOT = { red: "bg-t-red", amber: "bg-t-amber", green: "bg-t-green" } as Record<string, string>;

export function BellPanel({
  lang,
  events,
  seenAt,
  unopened,
  now,
  sound,
  setSound,
  onPick,
  onClose,
}: {
  lang: Lang;
  events: BellEvent[];
  /** When the panel was last opened: events after it are shown as new. */
  seenAt: number;
  /** Waiting requests nobody has opened yet: still new, whenever they came. */
  unopened: Set<string>;
  now: number;
  sound: boolean;
  setSound: (on: boolean) => void;
  onPick: (e: BellEvent) => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node) && !(e.target as HTMLElement).closest("[data-bell]")) onClose();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [onClose]);

  return (
    <div ref={box} role="dialog" aria-label={tt(lang, "bellp.title")} className="t-panel absolute right-0 top-[calc(100%+8px)] z-[1100] w-[min(360px,90vw)] overflow-hidden bg-white shadow-lg">
      <div className="flex items-center justify-between gap-3 border-b border-t-line px-4 py-3">
        <p className="text-base font-bold text-t-ink">{tt(lang, "bellp.title")}</p>
        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-t-ink-2">
          <input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} className="h-4 w-4 accent-[var(--color-t-wine)]" />
          {tt(lang, sound ? "sound.on" : "sound.off")}
        </label>
      </div>
      {events.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-t-ink-2">{tt(lang, "bellp.empty")}</p>
      ) : (
        <ul className="max-h-[60vh] overflow-y-auto">
          {events.map((e) => {
            const fresh = Date.parse(e.at) > seenAt || (e.kind === "new" && unopened.has(e.requestId));
            const level = e.level === "red" || e.level === "amber" || e.level === "green" ? tt(lang, `urg.${e.level}`) : null;
            return (
              <li key={e.key}>
                <button type="button" onClick={() => onPick(e)} className={`flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-t-hover ${fresh ? "bg-t-wine/5" : ""}`}>
                  <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${DOT[e.level] ?? "bg-t-ink-3"}`} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-[15px] text-t-ink ${fresh ? "font-bold" : "font-semibold"}`}>
                      {tt(lang, e.kind === "donors" && e.answer === "none" ? "bellp.donorsNone" : KIND_TEXT[e.kind], { group: !e.group || e.group === "unknown" ? tt(lang, "bellp.dontKnow") : e.group })}
                    </span>
                    <span className="block text-xs text-t-ink-2">
                      {level ? `${level} · ` : ""}
                      {ago(lang, e.at, now)}
                    </span>
                  </span>
                  {fresh ? <span className="mt-1 text-[11px] font-bold uppercase text-t-wine">{tt(lang, "bellp.unread")}</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
