import type { Credentials } from './oauth';

// In-memory copy of the access token for signing requests; the durable copy is
// in secure storage (storage.ts).
let current: Credentials | null = null;

export const getCredentials = () => current;
export const setCredentials = (c: Credentials | null) => {
  current = c;
};
