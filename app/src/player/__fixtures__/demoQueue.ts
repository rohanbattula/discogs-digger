import type { Listing } from '../../model/types';
import type { PlayerActions } from '../contexts';
import { listingsToQueue } from '../queue';
import { listing } from './testListings';

const IDS = [
  ['M7lc1UVf-VE', 'jNQXAC9IVRw', 'dQw4w9WgXcQ'],
  ['9bZkp7q19f0', 'kJQP7kiw5Fk'],
  ['dQw4w9WgXcQ'],
  ['jNQXAC9IVRw', 'M7lc1UVf-VE', '9bZkp7q19f0', 'kJQP7kiw5Fk'],
];

/** Dev only: a few listings with real, embeddable video ids. */
export function demoListings(): Listing[] {
  return IDS.map((vids, i) => listing(900 + i, vids, { artist: `Demo Artist ${i + 1}`, title: `Demo Record ${i + 1}`, seller: 'demo_seller' }));
}

/** Dev only: call from a temporary button or effect to load the demo queue. */
export function loadDemoQueue(actions: Pick<PlayerActions, 'playQueue'>, shuffle = false) {
  actions.playQueue(listingsToQueue(demoListings()), { shuffle });
}
