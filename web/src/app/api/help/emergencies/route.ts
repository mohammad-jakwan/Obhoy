import { createEmergency, senderKey } from '@/lib/create-emergency';
import { failure, json, sameOrigin } from '@/lib/server';

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ ok: false }, 403);
  try {
    const result = await createEmergency(await req.json().catch(() => null), senderKey(req.headers));
    return result.ok ? json(result, 201) : json(result, result.status);
  } catch (err) {
    return failure(err);
  }
}
