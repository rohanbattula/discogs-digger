import { useEffect, useRef, useSyncExternalStore } from 'react';

import type { PendingRetry, SyncManager } from '../sync/manager';
import { useBanner } from '../ui/BannerProvider';

const bannerId = (username: string) => `sync:${username.toLowerCase()}`;

export function syncBannerText(i: PendingRetry, seconds: number): string {
  const head = `Sync paused for ${i.username}: ${i.reason}`;
  return i.retryAt === null ? `${head}.` : `${head}. Retrying in ${seconds}s`;
}

/** FR-8.10: a dismissible banner for a sync that failed, saying why and when it tries again. */
export function SyncBanners({ manager }: { manager: SyncManager }) {
  const { show, dismiss } = useBanner();
  const issues = useSyncExternalStore(
    (cb) => manager.subscribe(cb),
    () => manager.issues(),
  );
  const shown = useRef(new Map<string, string>());

  useEffect(() => {
    const now = new Set<string>();
    for (const i of issues) {
      const id = bannerId(i.username);
      now.add(id);
      const version = `${i.reason}|${i.retryAt}`;
      if (shown.current.get(id) === version) continue; // a dismissed banner stays dismissed
      shown.current.set(id, version);
      show({
        id,
        message: (seconds) => syncBannerText(i, seconds),
        resumeAt: i.retryAt ?? undefined,
      });
    }
    for (const id of [...shown.current.keys()]) {
      if (now.has(id)) continue;
      shown.current.delete(id);
      dismiss(id);
    }
  }, [issues, show, dismiss]);

  return null;
}
