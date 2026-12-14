import { openDatabaseAsync } from 'expo-sqlite';

import { observeStore, ObservableStore } from './observable';
import { createSqliteStore, migrate, SqlDb } from './sqliteStore';

export type { CrateItem, Dig, HeardEntry, PassedRelease, Store, StyleRow } from './store';
export type { ObservableStore, Topic } from './observable';
export { createMemoryStore } from './memoryStore';
export { observeStore } from './observable';

let opening: Promise<ObservableStore> | null = null;

/** The app's one database, `digger.db`, opened and migrated on first use. */
export function openStore(): Promise<ObservableStore> {
  opening ??= (async () => {
    const db = await openDatabaseAsync('digger.db');
    await migrate(db as unknown as SqlDb);
    return observeStore(createSqliteStore(db as unknown as SqlDb));
  })();
  return opening;
}
