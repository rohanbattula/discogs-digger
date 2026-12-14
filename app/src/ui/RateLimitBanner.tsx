import { useEffect } from 'react';

import { queue as sharedQueue } from '../discogs/client';
import type { DiscogsQueue } from '../discogs/queue';
import { useBanner } from './BannerProvider';
import { rateLimitMessage } from './countdown';

const ID = 'rate-limit';

/** FR-8.10: mounts once under BannerProvider; shows the countdown while the queue is paused. */
export function RateLimitBanner({ queue = sharedQueue }: { queue?: Pick<DiscogsQueue, 'onRateLimit'> }) {
  const { show, dismiss } = useBanner();
  useEffect(
    () =>
      queue.onRateLimit((e) => {
        if (e.state === 'waiting') show({ id: ID, message: rateLimitMessage, resumeAt: e.resumeAt });
        else dismiss(ID);
      }),
    [queue, show, dismiss],
  );
  return null;
}
