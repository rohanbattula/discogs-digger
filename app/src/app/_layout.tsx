import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider, useAuth } from '../auth/AuthContext';
import { MiniPlayerSlot } from '../components/MiniPlayerSlot';
import { ExpiredModal } from '../components/ExpiredModal';
import { PerfOverlay } from '../perf/PerfOverlay';
import { FxProvider } from '../fx';
import { PlayerHost } from '../player';
import { SellersProvider } from '../sellers/SellersContext';
import { SettingsProvider } from '../settings/SettingsProvider';
import { colors } from '../theme/tokens';
import { BannerProvider } from '../ui/BannerProvider';
import { RateLimitBanner } from '../ui/RateLimitBanner';
import { ToastProvider } from '../ui/ToastProvider';
import { PlayerWiring } from '../wiring';

SplashScreen.preventAutoHideAsync();

// Now Playing and Queue are cards that slide up, not native modals, so the
// persistent player (mounted after the Stack) can sit over them.
const SHEET = {
  presentation: 'card',
  animation: 'slide_from_bottom',
  gestureEnabled: true,
  gestureDirection: 'vertical',
  fullScreenGestureEnabled: true,
} as const;

/** Signing out drops what the app cached in memory too (FR-1.4); SellersProvider clears SQLite. */
function SignOutCleanup() {
  const { state } = useAuth();
  const queryClient = useQueryClient();
  const signedOut = state.status === 'signedOut';
  useEffect(() => {
    if (signedOut) queryClient.clear();
  }, [signedOut, queryClient]);
  return null;
}

function Routes() {
  const { state, ready } = useAuth();
  // An expired or re-signing-in session keeps its screens mounted (FR-1.5).
  const hasSession =
    state.status === 'signedIn' ||
    state.status === 'expired' ||
    (state.status === 'signingIn' && state.username !== undefined);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  // The player mounts at launch, before auth settles, so YouTube's iframe
  // and API are loaded before the first Play (NFR-8.2). Positions in the
  // fragment stay fixed so it never remounts.
  return (
    <>
      {ready ? (
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.bg },
          }}
        >
          <Stack.Protected guard={hasSession}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="seller/[username]" />
            <Stack.Screen name="add-seller" options={{ presentation: 'modal', gestureEnabled: true }} />
            <Stack.Screen name="now-playing" options={SHEET} />
            <Stack.Screen name="queue" options={SHEET} />
            <Stack.Screen name="release/[id]" />
            <Stack.Screen name="buy/[listingId]" options={{ presentation: 'modal', gestureEnabled: true }} />
          </Stack.Protected>
          <Stack.Protected guard={!hasSession}>
            <Stack.Screen name="sign-in" />
          </Stack.Protected>
        </Stack>
      ) : null}
      <PlayerHost />
      <MiniPlayerSlot />
      <ExpiredModal />
    </>
  );
}

export default function RootLayout() {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <SettingsProvider>
              <FxProvider>
                <BannerProvider>
                  <ToastProvider>
                    <SellersProvider>
                      <PlayerWiring>
                        <SignOutCleanup />
                        <StatusBar style="light" />
                        <Routes />
                        <RateLimitBanner />
                        <PerfOverlay />
                      </PlayerWiring>
                    </SellersProvider>
                  </ToastProvider>
                </BannerProvider>
              </FxProvider>
            </SettingsProvider>
          </AuthProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
