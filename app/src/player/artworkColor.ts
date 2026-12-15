import { Image } from 'expo-image';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { unzlibSync } from 'fflate';
import { useEffect, useState } from 'react';

/** The tint used before a color is known, or when the artwork can't be read. */
export const FALLBACK_TINT = '#16161B';

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n =
      (B64.indexOf(clean[i]) << 18) |
      (B64.indexOf(clean[i + 1]) << 12) |
      ((i + 2 < clean.length ? B64.indexOf(clean[i + 2]) : 0) << 6) |
      (i + 3 < clean.length ? B64.indexOf(clean[i + 3]) : 0);
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}

/**
 * The one pixel of a 1x1 PNG, as [r, g, b]; null for anything else. With a
 * single pixel every PNG filter reduces to the raw bytes, so no unfiltering.
 */
export function decodeOnePixelPng(base64: string): [number, number, number] | null {
  try {
    const b = base64ToBytes(base64);
    const sig = [137, 80, 78, 71, 13, 10, 26, 10];
    if (b.length < 33 || sig.some((v, i) => b[i] !== v)) return null;
    const u32 = (at: number) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;
    let colorType = -1;
    const idat: Uint8Array[] = [];
    for (let at = 8; at + 8 <= b.length;) {
      const len = u32(at);
      const name = String.fromCharCode(b[at + 4], b[at + 5], b[at + 6], b[at + 7]);
      const data = b.subarray(at + 8, at + 8 + len);
      if (name === 'IHDR') {
        if (u32(at + 8) !== 1 || u32(at + 12) !== 1 || data[8] !== 8) return null;
        colorType = data[9];
      } else if (name === 'IDAT') idat.push(data);
      else if (name === 'IEND') break;
      at += 12 + len;
    }
    const joined = new Uint8Array(idat.reduce((n, c) => n + c.length, 0));
    let o = 0;
    for (const c of idat) {
      joined.set(c, o);
      o += c.length;
    }
    const raw = unzlibSync(joined);
    if (colorType === 2 || colorType === 6) return raw.length >= 4 ? [raw[1], raw[2], raw[3]] : null;
    if (colorType === 0 || colorType === 4) return raw.length >= 2 ? [raw[1], raw[1], raw[1]] : null;
    return null;
  } catch {
    return null;
  }
}

/** A background top color from the artwork's average: its hue, dark and not too vivid so text stays readable. */
export function tintFromRgb([r8, g8, b8]: [number, number, number]): string {
  const r = r8 / 255;
  const g = g8 / 255;
  const b = b8 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  const l0 = (max + min) / 2;
  const s0 = d === 0 ? 0 : d / (1 - Math.abs(2 * l0 - 1));
  const s = Math.min(0.55, s0);
  const l = Math.min(0.3, Math.max(0.16, l0 * 0.6));
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [rp, gp, bp] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  const hex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${hex(rp)}${hex(gp)}${hex(bp)}`;
}

const cache = new Map<string, Promise<string>>();

async function readTint(url: string): Promise<string> {
  try {
    await Image.prefetch(url);
    const path = await Image.getCachePathAsync(url);
    const uri = path ? (path.includes('://') ? path : `file://${path}`) : url;
    const ref = await ImageManipulator.manipulate(uri)
      .resize({ width: 24 })
      .resize({ width: 1, height: 1 })
      .renderAsync();
    const result = await ref.saveAsync({ format: SaveFormat.PNG, base64: true });
    const rgb = result.base64 ? decodeOnePixelPng(result.base64) : null;
    return rgb ? tintFromRgb(rgb) : FALLBACK_TINT;
  } catch {
    return FALLBACK_TINT;
  }
}

/** The artwork's tint, read once per URL (NFR-16). */
export function artworkTint(url: string): Promise<string> {
  let p = cache.get(url);
  if (!p) {
    p = readTint(url);
    cache.set(url, p);
  }
  return p;
}

/** Tint for a background gradient: the fallback until the color is read. */
export function useArtworkTint(url: string | null): string {
  const [tints, setTints] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!url) return;
    let alive = true;
    void artworkTint(url).then((t) => alive && setTints((cur) => (cur[url] === t ? cur : { ...cur, [url]: t })));
    return () => {
      alive = false;
    };
  }, [url]);
  return (url && tints[url]) || FALLBACK_TINT;
}
