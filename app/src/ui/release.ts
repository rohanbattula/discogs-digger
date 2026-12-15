// Maps Discogs' GET /releases/{id} to what the detail screen shows.

import type { DiscogsClient } from '../discogs/client';
import type { Listing } from '../model/types';

export interface ReleaseTrack {
  position: string;
  title: string;
  duration: string;
  /** YouTube id of the video matched to this track, if any. */
  videoId?: string;
}

export interface ReleaseVideo {
  videoId: string;
  title: string;
}

export interface ReleaseDetail {
  id: number;
  title: string;
  artist: string;
  label: string;
  catno: string;
  year?: number;
  country?: string;
  formats: string[];
  images: string[];
  tracklist: ReleaseTrack[];
  /** Videos that matched no track, still playable. */
  otherVideos: ReleaseVideo[];
  discogsUrl: string;
}

/**
 * What the app already knows about a release from one of its listings, so
 * the detail screen has a header before (or without) the full lookup.
 * No tracklist: that needs Discogs.
 */
export function knownRelease(l: Listing): ReleaseDetail {
  const label = l.release?.labels[0];
  return {
    id: l.releaseId,
    title: l.title,
    artist: l.artist,
    label: label?.name ?? '',
    catno: label?.catno ?? l.catno ?? '',
    year: l.release?.year || undefined,
    country: l.release?.country || undefined,
    formats: l.release?.formatDescriptions.length ? l.release.formatDescriptions : l.format.split(',').map((f) => f.trim()).filter(Boolean),
    images: l.thumb ? [l.thumb] : [],
    tracklist: [],
    otherVideos: [],
    discogsUrl: `https://www.discogs.com/release/${l.releaseId}`,
  };
}

/** An empty release, for a screen that has to show its sections with nothing known yet. */
export function emptyRelease(id: number): ReleaseDetail {
  return { id, title: '', artist: '', label: '', catno: '', formats: [], images: [], tracklist: [], otherVideos: [], discogsUrl: `https://www.discogs.com/release/${id}` };
}

/** "VG+ / VG", "NM", or "" when neither grade is known. */
export function conditionText(l: Pick<Listing, 'mediaCondition' | 'sleeveCondition'>): string {
  return [l.mediaCondition, l.sleeveCondition].filter(Boolean).join(' / ');
}

interface RawRelease {
  id?: number;
  title?: string;
  artists?: { name?: string }[];
  labels?: { name?: string; catno?: string }[];
  year?: number;
  country?: string;
  formats?: { name?: string; qty?: string; descriptions?: string[] }[];
  images?: { uri?: string; uri150?: string; type?: string }[];
  tracklist?: { position?: string; title?: string; duration?: string; type_?: string }[];
  videos?: { uri?: string; title?: string }[];
}

export function youTubeId(uri: string | undefined): string | null {
  if (!uri) return null;
  const m = uri.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
  return m ? m[1] : null;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Discogs doesn't link videos to tracks, so match on title; each video is used once. */
export function matchVideos(
  tracks: { title: string }[],
  videos: ReleaseVideo[],
): { byTrack: (string | undefined)[]; unmatched: ReleaseVideo[] } {
  const used = new Set<string>();
  const byTrack = tracks.map((t) => {
    const n = norm(t.title);
    if (n.length < 2) return undefined;
    const hit = videos.find((v) => !used.has(v.videoId) && norm(v.title).includes(n));
    if (hit) used.add(hit.videoId);
    return hit?.videoId;
  });
  return { byTrack, unmatched: videos.filter((v) => !used.has(v.videoId)) };
}

export function parseRelease(raw: RawRelease, id: number): ReleaseDetail {
  const videos: ReleaseVideo[] = [];
  for (const v of raw.videos ?? []) {
    const videoId = youTubeId(v.uri);
    if (videoId && !videos.some((x) => x.videoId === videoId)) videos.push({ videoId, title: v.title ?? '' });
  }
  const tracks = (raw.tracklist ?? [])
    .filter((t) => (t.type_ ?? 'track') === 'track' && t.title)
    .map((t) => ({ position: t.position ?? '', title: t.title ?? '', duration: t.duration ?? '' }));
  const { byTrack, unmatched } = matchVideos(tracks, videos);
  const label = raw.labels?.[0];
  const images = (raw.images ?? [])
    .map((i) => i.uri ?? i.uri150)
    .filter((u): u is string => !!u);
  return {
    id,
    title: raw.title ?? '',
    artist: (raw.artists ?? []).map((a) => (a.name ?? '').replace(/\s\(\d+\)$/, '')).filter(Boolean).join(', '),
    label: label?.name ?? '',
    catno: label?.catno ?? '',
    year: raw.year || undefined,
    country: raw.country || undefined,
    formats: (raw.formats ?? []).flatMap((f) => [
      [f.qty && f.qty !== '1' ? `${f.qty}×` : '', f.name ?? ''].join(''),
      ...(f.descriptions ?? []),
    ]).filter(Boolean),
    images,
    tracklist: tracks.map((t, i) => ({ ...t, videoId: byTrack[i] })),
    otherVideos: unmatched,
    discogsUrl: `https://www.discogs.com/release/${id}`,
  };
}

export const RELEASE_KV_PREFIX = 'release.v1:';

/** The slice of the store the release query keeps its copy in. */
export interface ReleaseKv {
  getKv(key: string): Promise<string | null>;
  setKv(key: string, value: string): Promise<void>;
}

/** A stored release, or null when it is missing or not the shape this version writes. */
export function parseStoredRelease(raw: string | null, id: number): ReleaseDetail | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<ReleaseDetail>;
    return v && v.id === id && Array.isArray(v.tracklist) && Array.isArray(v.images) && Array.isArray(v.otherVideos) ? (v as ReleaseDetail) : null;
  } catch {
    return null;
  }
}

/**
 * The one TanStack Query definition of a release (FR-7.1: fetched once, then
 * cached in memory). The route and any prefetch on press (NFR-8.2) share it,
 * so the key is always ['release', releaseId] with a number.
 *
 * With a `kv`, the parsed release is also kept on disk (NFR-13): a release
 * seen before opens without the network, including after a restart.
 */
export function releaseQuery(client: DiscogsClient, releaseId: number, kv?: ReleaseKv) {
  const key = `${RELEASE_KV_PREFIX}${releaseId}`;
  return {
    queryKey: ['release', releaseId] as const,
    staleTime: Infinity,
    queryFn: async ({ signal }: { signal?: AbortSignal } = {}): Promise<ReleaseDetail> => {
      const stored = kv ? parseStoredRelease(await kv.getKv(key).catch(() => null), releaseId) : null;
      if (stored) return stored;
      const parsed = parseRelease(await client.getJson<RawRelease>(`/releases/${releaseId}`, { signal }), releaseId);
      if (kv) void kv.setKv(key, JSON.stringify(parsed)).catch(() => {});
      return parsed;
    },
  };
}
