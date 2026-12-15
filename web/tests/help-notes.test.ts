import { describe, expect, it } from 'vitest';
import { showMild, showOffTopic } from '@/lib/help-notes';
import { rulesClassify, soundsMedical } from '@/lib/rules-classifier';
import type { Classification } from '@/lib/types';

// What Obhoy's AI service (obhoy-classifier-3) answered for these words on 16 Dec.
const ai = (suggested_type: Classification['suggested_type'], urgency: Classification['urgency'], confidence: number, lead: number, urgency_confidence: number): Classification => ({
  suggested_type,
  urgency,
  confidence,
  lead,
  urgency_confidence,
  reasons: [],
  source: 'ai',
  model: 'obhoy-classifier-3',
});

const OFF_TOPIC: [string, Classification][] = [
  ['hello', ai('other', 'urgent', 0.61, 0.52, 0.36)],
  ['order pizza', ai('other', 'urgent', 0.56, 0.46, 0.32)],
  ['asdfgh', ai('other', 'urgent', 0.45, 0.31, 0.35)],
  ['qwerty uiop', ai('other', 'routine', 0.65, 0.58, 0.67)],
  ['what is the weather today', ai('stroke', 'urgent', 0.34, 0.13, 0.4)],
  ['হ্যালো', ai('other', 'routine', 0.74, 0.67, 0.69)],
  ['kemon acho', ai('other', 'routine', 0.7, 0.62, 0.47)],
];

const MILD: [string, Classification][] = [
  ['i have a headache', ai('other', 'routine', 0.9, 0.87, 0.87)],
  ['cough and cold', ai('other', 'routine', 0.57, 0.25, 0.67)],
  ['stomach ache', ai('other', 'routine', 0.81, 0.73, 0.8)],
  ['back pain', ai('other', 'routine', 0.82, 0.71, 0.77)],
  ['আমার মাথা ব্যথা করছে', ai('other', 'routine', 0.91, 0.88, 0.87)],
  ['পেট ব্যথা করছে', ai('other', 'routine', 0.97, 0.96, 0.91)],
  ['shordi kashi hoyeche', ai('other', 'routine', 0.79, 0.72, 0.81)],
];

const EMERGENCIES: [string, Classification][] = [
  ['worst headache of my life, sudden', ai('stroke', 'emergency', 0.94, 0.93, 0.38)],
  ['my mother has chest pain', ai('heart', 'emergency', 0.96, 0.94, 0.81)],
  ['he is unconscious and not breathing', ai('other', 'emergency', 0.49, 0.31, 1)],
  ['baccha r onek jor ar khichuni hocche', ai('child', 'emergency', 0.93, 0.9, 0.93)],
  ['my father fell and is bleeding a lot', ai('injury', 'emergency', 0.78, 0.71, 0.98)],
  ['মায়ের বুকে প্রচণ্ড ব্যথা, খুব ঘামছেন', ai('heart', 'emergency', 0.97, 0.95, 0.9)],
];

const none = { type: null, red: false };

describe('"This is for medical emergencies" note', () => {
  it.each(OFF_TOPIC)('shows for %s', (text, a) => {
    expect(showOffTopic({ text, ai: a, ...none })).toBe(true);
    expect(showMild({ text, ai: a, ...none })).toBe(false);
  });

  it('shows with the keyword rules too, when the AI is off', () => {
    expect(showOffTopic({ text: 'order pizza', ai: rulesClassify('order pizza'), ...none })).toBe(true);
  });

  it.each([...MILD, ...EMERGENCIES])('does not show for %s', (text, a) => {
    expect(showOffTopic({ text, ai: a, ...none })).toBe(false);
    expect(showOffTopic({ text, ai: rulesClassify(text), ...none })).toBe(false);
  });

  it('does not show once a type is tapped, for very short text, or when a danger answer made it red', () => {
    expect(showOffTopic({ text: 'hello', ai: OFF_TOPIC[0][1], type: 'heart', red: false })).toBe(false);
    expect(showOffTopic({ text: 'hi', ai: null, ...none })).toBe(false);
    expect(showOffTopic({ text: 'hello', ai: OFF_TOPIC[0][1], type: null, red: true })).toBe(false);
  });
});

describe('"This doesn\'t sound like an emergency" note', () => {
  it.each(MILD)('shows for %s', (text, a) => {
    expect(showMild({ text, ai: a, ...none })).toBe(true);
    expect(showOffTopic({ text, ai: a, ...none })).toBe(false);
  });

  it.each(EMERGENCIES)('does not show for %s', (text, a) => {
    expect(showMild({ text, ai: a, ...none })).toBe(false);
    expect(showMild({ text, ai: a, type: 'other', red: false })).toBe(false);
  });

  it('does not show when the AI is unsure or leans urgent', () => {
    expect(showMild({ text: 'mild fever since yesterday', ai: ai('stroke', 'urgent', 0.5, 0.36, 0.4), ...none })).toBe(false);
    expect(showMild({ text: 'im having a headache', ai: ai('other', 'urgent', 0.65, 0.51, 0.26), ...none })).toBe(false);
  });

  it('does not show when a danger answer made it red, or another type was tapped', () => {
    const [text, a] = MILD[0];
    expect(showMild({ text, ai: a, type: null, red: true })).toBe(false);
    expect(showMild({ text, ai: a, type: 'heart', red: false })).toBe(false);
    expect(showMild({ text, ai: a, type: 'other', red: false })).toBe(true);
  });

  it('does not show when the words name a danger sign, whatever the AI says', () => {
    expect(showMild({ text: 'headache and now unconscious', ai: ai('other', 'routine', 0.7, 0.5, 0.6), ...none })).toBe(false);
  });
});

describe('health words', () => {
  it('finds everyday complaints in all three ways of writing', () => {
    for (const t of ['toothache', 'sore throat', 'I feel dizzy', 'জ্বর', 'সর্দি', 'pet betha', 'kashi', 'I need a doctor']) expect(soundsMedical(t)).toBe(true);
  });
  it('finds none in greetings and orders', () => {
    for (const t of ['hello', 'good morning', 'order pizza', 'what is the weather today', 'হ্যালো', 'kemon acho', 'asdf']) expect(soundsMedical(t)).toBe(false);
  });
});
