"use client";
// Screen 1: what happened? The wide mic pill first (the main way in) with its
// one-line "Speaking: বাংলা · Change" row, the text box under it for typing, then
// 10 smaller tiles, 3 per row, "Something else" across the last row.
import { useRef } from "react";
import { CheckIcon, TYPE_ICON } from "./icons";
import { Note } from "./Shell";
import { Voice } from "./Voice";
import { MORE_TYPES, TILES, TILE_TYPES, pick, t, type EmergencyType, type Lang } from "./texts";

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

      <Voice lang={lang} onText={addText} />
      <label className="block">
        <span className="sr-only">{t(lang, "help.describe")}</span>
        <textarea
          ref={box}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={2}
          maxLength={1000}
          placeholder={type === "other" ? t(lang, "help.describe.other") : t(lang, "help.describe.placeholder")}
          // Two lines tall (76px), growing to about four lines as the family types, then it scrolls.
          className={`block max-h-[124px] min-h-[76px] w-full resize-none rounded-[26px] border bg-white/85 px-4 py-[13px] text-base leading-6 outline-none [field-sizing:content] placeholder:text-hint focus:border-wine ${
            type === "other" && !text.trim() ? "border-2 border-wine" : "border-line"
          }`}
        />
      </label>

      <p className="text-sm font-semibold text-ink">{t(lang, "help.orTap")}</p>

      <div className="glass grid grid-cols-3 gap-1.5 p-2">
        {TILE_TYPES.map((k) => {
          const selected = type === k;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={selected}
              onClick={() => choose(k)}
              className={`tile relative flex items-start p-2.5 text-left ${k === "other" ? "col-span-3 flex-row items-center gap-3 py-2" : "min-h-[78px] flex-col gap-0.5"} ${
                selected ? "tile-selected" : ""
              }`}
            >
              <span className={selected ? "text-wine" : "text-ink-2"}>{TYPE_ICON[k]}</span>
              <span className="flex flex-col">
                <span className={`text-[14px] font-semibold leading-tight ${selected ? "text-wine" : "text-ink"}`}>{pick(lang, TILES[k].name)}</span>
                <span className="line-clamp-2 text-[11px] leading-snug text-ink-2">{pick(lang, TILES[k].hint)}</span>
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

      {/* Three more types as small chips, so the grid stays as designed. */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-sm text-ink-2">{t(lang, "help.more")}</span>
        {MORE_TYPES.map((k) => {
          const selected = type === k;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={selected}
              onClick={() => choose(k)}
              className={`flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold ${
                selected ? "border-wine bg-white text-wine" : "border-line bg-white/70 text-ink"
              }`}
            >
              <span className={`[&>svg]:h-[18px] [&>svg]:w-[18px] ${selected ? "text-wine" : "text-ink-2"}`}>{TYPE_ICON[k]}</span>
              {pick(lang, TILES[k].name)}
            </button>
          );
        })}
      </div>

      {problem ? <Note tone="amber">{problem}</Note> : null}
    </div>
  );
}
