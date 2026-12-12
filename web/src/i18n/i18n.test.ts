import { describe, expect, it } from "vitest";
import { bn } from "./bn";
import { en } from "./en";
import { formatClock, formatNumber, translate } from "./index";

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("text lists", () => {
  it("Bangla and English have exactly the same keys", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(bn).sort());
  });

  it("no text is empty", () => {
    for (const [key, text] of [...Object.entries(bn), ...Object.entries(en)]) {
      expect(text.trim(), key).not.toBe("");
    }
  });

  it("both languages use the same {placeholders}", () => {
    for (const key of Object.keys(bn) as (keyof typeof bn)[]) {
      expect(placeholders(en[key]), key).toEqual(placeholders(bn[key]));
    }
  });

  it("every singular text has a plural partner and the other way round", () => {
    const keys = Object.keys(bn);
    for (const key of keys) {
      if (key.endsWith(".one")) expect(keys, key).toContain(key.replace(/\.one$/, ".other"));
      if (key.endsWith(".other")) expect(keys, key).toContain(key.replace(/\.other$/, ".one"));
    }
  });
});

describe("translate", () => {
  it("returns the text for the language", () => {
    expect(translate("bn", "app.tagline")).toBe("সঠিক হাসপাতাল, প্রথমবারেই।");
    expect(translate("en", "app.tagline")).toBe("The right hospital, the first time.");
  });

  it("writes numbers with Bangla digits in Bangla", () => {
    expect(formatNumber("bn", 12)).toBe("১২");
    expect(formatNumber("en", 12)).toBe("12");
    expect(formatNumber("bn", 2.25, 1)).toBe("২.৩");
  });
});

describe("formatClock", () => {
  // 21:12 UTC is 3:12 AM in Dhaka (UTC+6).
  const lateNight = "2026-12-10T21:12:00Z";

  it("uses Bangladesh time and the Bangla part of the day", () => {
    expect(formatClock("bn", lateNight)).toBe("রাত ৩:১২");
    expect(formatClock("en", lateNight)).toBe("3:12 AM");
  });

  it("pads minutes", () => {
    expect(formatClock("en", "2026-12-11T04:05:00Z")).toBe("10:05 AM");
    expect(formatClock("bn", "2026-12-11T04:05:00Z")).toBe("সকাল ১০:০৫");
  });
});
