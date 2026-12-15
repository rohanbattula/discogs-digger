import { zlibSync } from 'fflate';

import { decodeOnePixelPng, tintFromRgb } from '../artworkColor';

function crc(bytes: number[]): number[] {
  let c = ~0;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return [(~c >>> 24) & 255, (~c >>> 16) & 255, (~c >>> 8) & 255, ~c & 255];
}

function chunk(name: string, data: number[]): number[] {
  const body = [...name].map((ch) => ch.charCodeAt(0)).concat(data);
  const n = data.length;
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255, ...body, ...crc(body)];
}

function onePixelPng(colorType: number, pixel: number[]): string {
  const ihdr = [0, 0, 0, 1, 0, 0, 0, 1, 8, colorType, 0, 0, 0];
  const idat = Array.from(zlibSync(new Uint8Array([0, ...pixel])));
  const bytes = [137, 80, 78, 71, 13, 10, 26, 10, ...chunk('IHDR', ihdr), ...chunk('IDAT', idat), ...chunk('IEND', [])];
  return btoa(String.fromCharCode(...bytes));
}

describe('decodeOnePixelPng', () => {
  it('reads RGBA and RGB pixels', () => {
    expect(decodeOnePixelPng(onePixelPng(6, [200, 100, 50, 255]))).toEqual([200, 100, 50]);
    expect(decodeOnePixelPng(onePixelPng(2, [1, 2, 3]))).toEqual([1, 2, 3]);
  });

  it('rejects anything that is not a PNG', () => {
    expect(decodeOnePixelPng('bm90IGEgcG5n')).toBeNull();
  });
});

describe('tintFromRgb', () => {
  it('keeps the hue but dark', () => {
    expect(tintFromRgb([230, 40, 40])).toMatch(/^#[0-9a-f]{6}$/);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(tintFromRgb([230, 40, 40]).slice(i, i + 2), 16));
    expect(r).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(b);
    expect(r).toBeLessThan(120);
  });

  it('turns white into a dark gray', () => {
    const [r] = [1].map((i) => parseInt(tintFromRgb([255, 255, 255]).slice(i, i + 2), 16));
    expect(r).toBeLessThan(90);
  });
});
