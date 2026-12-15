import type React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/Button';
import { getMarketplaceListing, getUserProfile, SellerProfile } from '../discogs/client';
import { DiscogsHttpError, NetworkError } from '../discogs/queue';
import { parseSellerInput } from '../sellers/parseSellerInput';
import { formatCount } from '../sellers/format';
import { useSellers } from '../sellers/hooks';
import { SellerAvatar } from '../sellers/SellerAvatar';
import { colors, layout, radii, spacing, type } from '../theme/tokens';

type Lookup =
  | { state: 'empty' }
  | { state: 'loading' }
  | { state: 'invalid' }
  | { state: 'notFound'; username: string; listing?: boolean }
  | { state: 'failed'; offline: boolean }
  | { state: 'found'; profile: SellerProfile };

// Long enough that a name still being typed isn't looked up half-finished.
const LOOKUP_DELAY_MS = 800;

/** FR-2.1: a username or Discogs link, a profile preview, then Add. */
export default function AddSeller() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { client } = useAuth();
  const { sellers, addSeller } = useSellers();
  const params = useLocalSearchParams<{ username?: string }>();
  const [text, setText] = useState(params.username ?? '');
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ text: string; attempt: number; lookup: Lookup } | null>(null);

  const raw = text.trim();
  const parsed = useMemo(() => parseSellerInput(raw), [raw]);
  const lookup: Lookup = !raw
    ? { state: 'empty' }
    : parsed.kind === 'invalid'
      ? { state: 'invalid' }
      : result?.text === raw && result.attempt === attempt
        ? result.lookup
        : { state: 'loading' };

  useEffect(() => {
    if (!raw || parsed.kind === 'invalid') return;
    const ac = new AbortController();
    const done = (l: Lookup) => {
      if (!ac.signal.aborted) setResult({ text: raw, attempt, lookup: l });
    };
    const timer = setTimeout(async () => {
      let username = parsed.kind === 'username' ? parsed.username : '';
      try {
        if (parsed.kind === 'listing') {
          const l = await getMarketplaceListing(client, parsed.id, ac.signal);
          if (!l.seller) return done({ state: 'notFound', username: String(parsed.id), listing: true });
          username = l.seller;
        }
        const profile = await getUserProfile(client, username, ac.signal);
        // Discogs answers for names that aren't sellers with an empty profile; there is nothing to add.
        done(profile.numForSale === 0 && !profile.rating ? { state: 'notFound', username } : { state: 'found', profile });
      } catch (e) {
        done(
          e instanceof DiscogsHttpError && e.status === 404
            ? { state: 'notFound', username }
            : { state: 'failed', offline: e instanceof NetworkError },
        );
      }
    }, LOOKUP_DELAY_MS);
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [raw, parsed, client, attempt]);

  const found = lookup.state === 'found' ? lookup.profile : null;
  const existing = found ? sellers.find((s) => s.username.toLowerCase() === found.username.toLowerCase()) : undefined;

  const submit = async () => {
    if (!found) return;
    if (!existing) await addSeller(found);
    router.replace({ pathname: '/seller/[username]', params: { username: existing?.username ?? found.username } });
  };

  const message =
    lookup.state === 'invalid'
      ? 'Not a Discogs username or link.'
      : lookup.state === 'notFound'
        ? lookup.listing
          ? "Couldn't find that listing."
          : `No Discogs user named ${lookup.username}.`
        : lookup.state === 'failed'
          ? lookup.offline
            ? "You're offline."
            : "Couldn't look this up."
          : null;

  return (
    <Pressable
      accessible={false}
      onPress={Keyboard.dismiss}
      style={{ flex: 1, backgroundColor: colors.bg, paddingTop: Math.max(insets.top, spacing.xl), paddingHorizontal: spacing.xl }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View testID="add-seller-cancel">
          <Button variant="plain" label="Cancel" onPress={() => router.back()} />
        </View>
        <Text accessibilityRole="header" style={[type.rowTitle, { color: colors.text }]}>
          Add seller
        </Text>
        <View testID="add-seller-submit">
          <Button variant="plain" label={existing ? 'Open' : 'Add'} onPress={submit} disabled={!found} />
        </View>
      </View>

      <TextInput
        testID="add-seller-input"
        ref={input}
        autoFocus
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel="Username or Discogs link"
        placeholder="Username or Discogs link"
        placeholderTextColor={colors.tertiary}
        // Uncontrolled: a controlled value re-renders on every key and drops characters when typing fast.
        defaultValue={params.username ?? ''}
        onChangeText={setText}
        onSubmitEditing={submit}
        returnKeyType="done"
        style={[
          type.body,
          {
            marginTop: spacing.xl,
            minHeight: layout.minTouch,
            paddingHorizontal: spacing.lg,
            borderRadius: radii.button,
            backgroundColor: colors.raised,
            color: colors.text,
            borderWidth: 1,
            borderColor: lookup.state === 'invalid' || lookup.state === 'notFound' ? colors.error : 'transparent',
          },
        ]}
      />

      {lookup.state === 'loading' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md }}>
          <ActivityIndicator color={colors.accent} />
          <Text style={[type.secondary, { color: colors.secondary }]}>Finding seller…</Text>
        </View>
      ) : null}
      {message ? (
        <Text testID="add-seller-message" style={[type.secondary, { color: colors.error, marginTop: spacing.md }]}>
          {message}
        </Text>
      ) : null}
      {lookup.state === 'notFound' ? (
        <View testID="add-seller-edit" style={{ alignSelf: 'flex-start' }}>
          <Button variant="plain" label="Edit seller" onPress={() => input.current?.focus()} />
        </View>
      ) : null}
      {lookup.state === 'failed' ? (
        <View testID="add-seller-retry" style={{ alignSelf: 'flex-start' }}>
          <Button variant="plain" label="Retry" onPress={() => setAttempt((n) => n + 1)} />
        </View>
      ) : null}

      {found ? (
        <View
          style={{
            marginTop: spacing.xl,
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.md,
            padding: spacing.lg,
            borderRadius: radii.card,
            backgroundColor: colors.surface,
          }}
        >
          <SellerAvatar username={found.username} size={52} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={[type.rowTitle, { color: colors.text }]}>
              {found.username}
            </Text>
            <Text style={[type.secondary, { color: colors.secondary }]}>
              {[
                found.rating !== null ? `${Math.round(found.rating * 10) / 10}%` : null,
                found.numForSale !== null ? `${formatCount(found.numForSale)} for sale` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}
