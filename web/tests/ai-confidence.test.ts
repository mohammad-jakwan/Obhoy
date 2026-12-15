import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { classifyText } from '@/lib/ai';
import { AI_LEAD, AI_SURE, aiIsSure, aiUrgencyIsSure, aiWarns } from '@/lib/ai-confidence';

const json = (body: unknown) =>
  (async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;

describe('when the AI guess is shown', () => {
  beforeEach(() => {
    process.env.OBHOY_AI_URL = 'http://ai.test';
  });
  afterEach(() => {
    delete process.env.OBHOY_AI_URL;
  });

  it('stays quiet below 55% sure', () => {
    expect(AI_SURE).toBe(0.55);
    expect(aiIsSure({ confidence: 0.35, lead: 0.09 })).toBe(false); // "im having a headache" before the fix
    expect(aiIsSure({ confidence: 0.5, lead: 0.36 })).toBe(false);
  });

  it('stays quiet when two types are nearly tied', () => {
    expect(aiIsSure({ confidence: 0.55, lead: AI_LEAD - 0.01 })).toBe(false);
    expect(aiIsSure({ confidence: 0.55, lead: AI_LEAD })).toBe(true);
  });

  it('shows a clear guess', () => {
    expect(aiIsSure({ confidence: 0.96, lead: 0.95 })).toBe(true);
  });

  it('warns only for a clear or very likely emergency', () => {
    expect(aiWarns({ confidence: 0.97, lead: 0.95, urgency: 'emergency', urgency_confidence: 0.9 })).toBe(true);
    expect(aiWarns({ confidence: 0.49, lead: 0.31, urgency: 'emergency', urgency_confidence: 0.997 })).toBe(true); // unconscious, not breathing
    expect(aiWarns({ confidence: 0.3, lead: 0.01, urgency: 'emergency', urgency_confidence: 0.76 })).toBe(false); // a torn guess
    expect(aiWarns({ confidence: 0.9, lead: 0.8, urgency: 'routine', urgency_confidence: 0.9 })).toBe(false);
  });

  it('shows the urgency only when the AI gives it at least half a chance', () => {
    expect(aiUrgencyIsSure({ confidence: 0.65, lead: 0.51, urgency_confidence: 0.26 })).toBe(false); // "im having a headache" now
    expect(aiUrgencyIsSure({ confidence: 0.97, lead: 0.96, urgency_confidence: 0.94 })).toBe(true);
    expect(aiUrgencyIsSure({ confidence: 0.4, lead: 0.3, urgency_confidence: 0.94 })).toBe(false);
  });

  it('judges the keyword rules on their confidence alone', () => {
    expect(aiIsSure({ confidence: 0.6 })).toBe(true);
    expect(aiIsSure({ confidence: 0.3 })).toBe(false);
    expect(aiIsSure(null)).toBe(false);
  });

  it('keeps the lead and urgency chance from the AI answer', async () => {
    const r = await classifyText('headache', json({ type: 'stroke', urgency: 'urgent', confidence: 0.34, lead: 0.09, urgency_confidence: 0.41, reasons: ['headache'], model: 'm' }));
    expect(r).toMatchObject({ source: 'ai', lead: 0.09, urgency_confidence: 0.41 });
    expect(aiIsSure(r)).toBe(false);
  });
});
