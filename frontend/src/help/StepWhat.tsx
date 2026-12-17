"use client";
// Screen 1: what happened? 10 tiles, 3 per row, "Something else" across the
// last row, and a text box with the small mic beside it. Fits one phone screen.
import { useRef } from "react";
import { CheckIcon, TYPE_ICON } from "./icons";
import { Note } from "./Shell";
import { Voice } from "./Voice";
import { EMERGENCY_TYPES, TILES, pick, t, type EmergencyType, type Lang } from "./texts";

export function StepWhat({
  lang,
  type,
  setType,
  text,
  setText,
  addText,
  problem,
}: {
  lang: Lang;
  type: EmergencyType | null;
  setType: (t: EmergencyType | null) => void;
  text: string;
  setText: (s: string) => void;
  /** Adds spoken words to whatever is in the box by then, typed words included. */
  addText: (s: string) => void;
  problem: string | null;
}) {
  const box = useRef<HTMLTextAreaElement>(null);

  function choose(k: EmergencyType) {
    const next = type === k ? null : k;
    setType(next);
    // "Something else" with an empty box: put the cursor in the box.
    if (next === "other" && !text.trim()) box.current?.focus();
  }

  return (
    <div className="flex flex-col gap-2">
      <div>
        <p className="text-sm text-ink-2">{t(lang, "app.tagline")}</p>
        <h1 className="text-[33px] font-bold leading-tight">{t(lang, "help.title")}</h1>
      </div>

      <div className="flex items-start gap-2">
        <label className="flex-1">
          <span className="sr-only">{t(lang, "help.describe")}</span>
          <textarea
            ref={box}
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={1}
            maxLength={1000}
            placeholder={type === "other" ? t(lang, "help.describe.other") : t(lang, "help.describe.placeholder")}
            // A one-line pill, 46px tall, that grows to about three lines as the family types.
            className={`block max-h-[96px] min-h-[46px] w-full resize-none rounded-[23px] border bg-white/85 px-4 py-[10px] text-base leading-6 outline-none [field-sizing:content] placeholder:text-hint focus:border-wine ${
              type === "other" && !text.trim() ? "border-2 border-wine" : "border-line"
            }`}
          />
        </label>
        <Voice lang={lang} onText={addText} />
      </div>

      <p className="text-sm font-semibold text-ink">{t(lang, "help.orTap")}</p>

      <div className="glass grid grid-cols-3 gap-1.5 p-2">
        {EMERGENCY_TYPES.map((k) => {
          const selected = type === k;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={selected}
              onClick={() => choose(k)}
              className={`tile relative flex items-start p-3.5 text-left ${k === "other" ? "col-span-3 flex-row items-center gap-3 py-2.5" : "min-h-[88px] flex-col gap-0.5"} ${
                selected ? "tile-selected" : ""
              }`}
            >
              <span className={selected ? "text-wine" : "text-ink-2"}>{TYPE_ICON[k]}</span>
              <span className="flex flex-col">
                <span className={`text-[15px] font-semibold leading-tight ${selected ? "text-wine" : "text-ink"}`}>{pick(lang, TILES[k].name)}</span>
                <span className="line-clamp-3 text-[11.5px] leading-snug text-ink-2">{pick(lang, TILES[k].hint)}</span>
              </span>
              {selected ? (
                <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-wine text-white">
                  <CheckIcon />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {problem ? <Note tone="amber">{problem}</Note> : null}
    </div>
  );
}
