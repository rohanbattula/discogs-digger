import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider, useAuth } from '../auth/AuthContext';
import { ExpiredModal } from '../components/ExpiredModal';
import { PerfOverlay } from '../perf/PerfOverlay';
import { SellersProvider } from '../sellers/SellersContext';
import { SettingsProvider } from '../settings/SettingsProvider';
import { colors } from '../theme/tokens';
import { BannerProvider } from '../ui/BannerProvider';
import { RateLimitBanner } from '../ui/RateLimitBanner';
import { ToastProvider } from '../ui/ToastProvider';

SplashScreen.preventAutoHideAsync();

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
          <Stack.Screen name="seller/[username]" />
          <Stack.Screen name="add-seller" options={{ presentation: 'modal', gestureEnabled: true }} />
          <Stack.Screen name="release/[id]" />
          <Stack.Screen name="buy/[listingId]" options={{ presentation: 'modal', gestureEnabled: true }} />
        </Stack.Protected>
        <Stack.Protected guard={!hasSession}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
      </Stack>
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
              <BannerProvider>
                <ToastProvider>
                  <SellersProvider>
                    <StatusBar style="light" />
                    <Routes />
                    <RateLimitBanner />
                    <PerfOverlay />
                  </SellersProvider>
                </ToastProvider>
              </BannerProvider>
            </SettingsProvider>
          </AuthProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
