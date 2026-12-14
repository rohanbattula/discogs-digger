import { useEffect, useState } from 'react';

import { perf } from './perf';

const now = () => globalThis.performance?.now() ?? Date.now();

/** Records time from first render to first commit of a screen (dev only). */
export function useRenderTiming(screen: string): void {
  const [startedAt] = useState(() => now());
  useEffect(() => {
    if (!__DEV__) return;
    perf.record(`${screen} render`, Math.round(now() - startedAt), 'render');
  }, [screen, startedAt]);
}
