import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider, useAuth } from '../auth/AuthContext';
import { ExpiredModal } from '../components/ExpiredModal';
import { PlayerHost, PlayerProvider } from '../player';
import { SellersProvider } from '../sellers/SellersContext';
import { colors } from '../theme/tokens';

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

function Routes() {
  const { state, ready } = useAuth();
  // An expired or re-signing-in session keeps its screens mounted (FR-1.5).
  const hasSession = state.status === 'signedIn' || state.status === 'expired' || (state.status === 'signingIn' && state.username !== undefined);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;

  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Protected guard={hasSession}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="now-playing" options={SHEET} />
          <Stack.Screen name="queue" options={SHEET} />
        </Stack.Protected>
        <Stack.Protected guard={!hasSession}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
      </Stack>
      <PlayerHost />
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
            <SellersProvider>
              <PlayerProvider>
                <StatusBar style="light" />
                <Routes />
              </PlayerProvider>
            </SellersProvider>
          </AuthProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
