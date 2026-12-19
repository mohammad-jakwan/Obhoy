// Reloads (socket, poll, after each action) can answer out of order. Number
// each call; an answer older than the one already on screen is dropped, so the
// desk never jumps back to old data.

export interface Seq {
  current: { sent: number; shown: number };
}

/** Number a reload; the function it returns says whether its answer may be shown. */
export function fresh(seq: Seq): () => boolean {
  const n = ++seq.current.sent;
  return () => {
    if (n < seq.current.shown) return false;
    seq.current.shown = n;
    return true;
  };
}
