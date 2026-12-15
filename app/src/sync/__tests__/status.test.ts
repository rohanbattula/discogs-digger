import { createMemoryStore } from '../../db/memoryStore';
import { listing } from '../../db/testing';
import type { DiscogsClient } from '../../discogs/client';
import { goneKey } from '../engine';
import { checkIfGone } from '../status';

function setup() {
  const store = createMemoryStore();
  const requests: string[] = [];
  const client: DiscogsClient = {
    request: async () => {
      throw new Error('unused');
    },
    getJson: (async (path: string) => {
      requests.push(path);
      return { id: 1, status: 'Sold' };
    }) as DiscogsClient['getJson'],
  };
  return { store, client, requests };
}

describe('checkIfGone', () => {
  it('does not ask Discogs while the seller has nothing gone', async () => {
    const { store, client, requests } = setup();
    await store.upsertListings([listing(1, { seller: 'Wax_Co' })]);
    await store.setKv(goneKey('Wax_Co'), '0');
    expect(await checkIfGone(store, client, 1)).toBeNull();
    expect(requests).toEqual([]);
  });

  it('does not ask for a listing it does not know', async () => {
    const { store, client, requests } = setup();
    expect(await checkIfGone(store, client, 99)).toBeNull();
    expect(requests).toEqual([]);
  });

  it('asks once the seller has gone listings and records the answer', async () => {
    const { store, client, requests } = setup();
    await store.upsertListings([listing(1, { seller: 'Wax_Co' })]);
    await store.setKv(goneKey('Wax_Co'), '3');
    expect(await checkIfGone(store, client, 1)).toBe('sold');
    expect(requests).toEqual(['/marketplace/listings/1']);
    expect((await store.getListings([1])).get(1)?.status).toBe('sold');
  });
});
