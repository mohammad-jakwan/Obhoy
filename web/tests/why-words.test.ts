import { describe, expect, it } from 'vitest';
import { WHY_MAX, whyWords } from '@/lib/ai-confidence';
import en from '../messages/en.json';
import bn from '../messages/bn.json';

const sure = (reasons: string[]) => ({ confidence: 0.9, lead: 0.6, reasons });

describe('"Why:" line under the AI card', () => {
  it('shows the top words, at most three', () => {
    expect(whyWords(sure(['অজ্ঞান', 'breathing', 'pore gechen', 'bleeding']))).toEqual(['অজ্ঞান', 'breathing', 'pore gechen']);
    expect(WHY_MAX).toBe(3);
  });

  it('is hidden when the AI is not sure', () => {
    expect(whyWords({ confidence: 0.4, lead: 0.3, reasons: ['অজ্ঞান'] })).toEqual([]);
    expect(whyWords({ confidence: 0.9, lead: 0.05, reasons: ['অজ্ঞান'] })).toEqual([]);
    expect(whyWords(null)).toEqual([]);
  });

  it('drops filler, numbers, single letters and repeats', () => {
    expect(whyWords(sure(['the', 'আমার', 'ki', 'na hocche', '2', '১২', 'a', 'chest pain', 'pain', 'chest', 'sweating']))).toEqual([
      'chest pain',
      'sweating',
    ]);
    expect(whyWords(sure(['কি করা উচিত', 'what', 'please help']))).toEqual([]);
  });

  it('keeps the words as the family wrote them', () => {
    expect(whyWords(sure(['  Oggan  ', 'shash   nicche na']))).toEqual(['Oggan', 'shash nicche na']);
  });

  it('is labelled "Why:" in English and "কেন:" in Bangla', () => {
    expect((en as Record<string, string>)['help.ai.because']).toBe('Why: {words}');
    expect((bn as Record<string, string>)['help.ai.because']).toBe('কেন: {words}');
  });
});
