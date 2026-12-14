// EXPO_PUBLIC_* values are inlined at bundle time. The consumer secret ships in
// the binary (personal build, accepted in docs/DECISIONS.md).
export const config = {
  discogsConsumerKey: process.env.EXPO_PUBLIC_DISCOGS_CONSUMER_KEY ?? '',
  discogsConsumerSecret: process.env.EXPO_PUBLIC_DISCOGS_CONSUMER_SECRET ?? '',
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
};
