import { useEffect, useState } from 'react';

/**
 * True once `active` has held for `ms` (FR-8.6): placeholders gate on this so
 * loads under ~150 ms never flash grey. Resets when `active` goes false.
 */
export function useDelayedFlag(ms = 150, active = true): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => setOn(true), ms);
    return () => {
      clearTimeout(t);
      setOn(false);
    };
  }, [ms, active]);
  return active && on;
}
