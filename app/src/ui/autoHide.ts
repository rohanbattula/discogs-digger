/** Runs `fn` after `ms`; the returned function cancels it. */
export function autoHide(ms: number, fn: () => void): () => void {
  const t = setTimeout(fn, ms);
  return () => clearTimeout(t);
}
