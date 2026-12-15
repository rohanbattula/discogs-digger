import { Directory, File, Paths } from 'expo-file-system';
import { useCallback, useEffect, useState } from 'react';

import { useData } from '../sellers/SellersContext';

const DUMP_META_KEY = 'dump_meta';

/** "1.2 MB", "340 KB", "0 KB". */
export function formatBytes(n: number): string {
  if (n < 1024) return n <= 0 ? '0 KB' : '1 KB';
  const kb = n / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
  return `${(mb / 1024).toFixed(1)} GB`;
}

/** "Dec 1, 2026" from "2026-12-01"; null when unreadable. Read as UTC so the day doesn't shift. */
export function formatDumpDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(t)) return null;
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

/** The date of the stored catalog dump, from the metadata the sync keeps. */
export function parseDumpDate(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { dumpDate?: unknown };
    return typeof v.dumpDate === 'string' ? formatDumpDate(v.dumpDate) : null;
  } catch {
    return null;
  }
}

function sizeOf(dir: Directory): number {
  let total = 0;
  try {
    if (!dir.exists) return 0;
    for (const entry of dir.list()) total += entry instanceof File ? (entry.size ?? 0) : sizeOf(entry);
  } catch {
    // unreadable: count what was read
  }
  return total;
}

/** Bytes the app keeps on the phone: its database and the image cache. */
export function cacheBytes(): number {
  return sizeOf(new Directory(Paths.document, 'SQLite')) + sizeOf(Paths.cache);
}

/** Settings' Data section: the catalog dump date and the cache size, re-read on demand. */
export function useDataInfo() {
  const { store } = useData();
  const [dumpDate, setDumpDate] = useState<string | null>(null);
  const [bytes, setBytes] = useState<number | null>(null);

  const refresh = useCallback(() => {
    setBytes(cacheBytes());
    void store.getKv(DUMP_META_KEY).then((raw) => setDumpDate(parseDumpDate(raw)));
  }, [store]);
  useEffect(() => {
    const t = setTimeout(refresh, 0); // after the first paint: walking directories isn't free
    return () => clearTimeout(t);
  }, [refresh]);

  return { dumpDate, cacheText: bytes === null ? null : formatBytes(bytes), refresh };
}
