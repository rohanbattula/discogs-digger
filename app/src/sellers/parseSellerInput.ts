export type SellerInput =
  | { kind: 'username'; username: string }
  | { kind: 'listing'; id: number }
  | { kind: 'invalid' };

const USERNAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const HOST = /^(?:www\.)?discogs\.com$/i;
const LOCALE = /^[a-z]{2}(?:-[A-Za-z]{2})?$/;

function fromUrl(raw: string): SellerInput {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return { kind: 'invalid' };
  }
  if (!HOST.test(url.hostname)) return { kind: 'invalid' };

  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (parts.length > 0 && LOCALE.test(parts[0])) parts.shift();

  const [head, name] = parts;
  if (head === 'sell' && name === 'item' && parts[2]) {
    const m = /^\d+/.exec(parts[2]);
    return m ? { kind: 'listing', id: Number(m[0]) } : { kind: 'invalid' };
  }
  if ((head === 'seller' || head === 'user' || head === 'shop') && name && USERNAME.test(name)) {
    return { kind: 'username', username: name };
  }
  return { kind: 'invalid' };
}

/** FR-2.1: a username, or a Discogs seller / user / shop / listing link. */
export function parseSellerInput(input: string): SellerInput {
  const raw = input.trim();
  if (!raw) return { kind: 'invalid' };
  if (raw.includes('/') || raw.includes('.com')) return fromUrl(raw);
  return USERNAME.test(raw) ? { kind: 'username', username: raw } : { kind: 'invalid' };
}
