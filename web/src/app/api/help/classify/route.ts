// What do the family's words describe? Obhoy's own AI, or its keyword rules
// when the AI is off, slow or wrong. The words are not stored.
import { classifyText } from '@/lib/ai';
import { failure, json, sameOrigin } from '@/lib/server';

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ ok: false }, 403);
  try {
    const body = (await req.json().catch(() => ({}))) as { text?: unknown };
    const text = typeof body.text === 'string' ? body.text.slice(0, 500) : '';
    if (text.trim().length < 2) return json({ ok: false, error: 'text' }, 400);
    return json(await classifyText(text));
  } catch (err) {
    return failure(err);
  }
}
