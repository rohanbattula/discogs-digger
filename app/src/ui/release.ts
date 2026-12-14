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

/**
 * The one TanStack Query definition of a release (FR-7.1: fetched once, then
 * cached in memory). The route and any prefetch on press (NFR-8.2) share it,
 * so the key is always ['release', releaseId] with a number.
 */
export function releaseQuery(client: DiscogsClient, releaseId: number) {
  return {
    queryKey: ['release', releaseId] as const,
    staleTime: Infinity,
    queryFn: async () => parseRelease(await client.getJson<RawRelease>(`/releases/${releaseId}`), releaseId),
  };
}
