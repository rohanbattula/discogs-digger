import { ActivityIndicator, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/Button';
import { Sleeve } from '../components/Sleeve';
import { colors, spacing, type } from '../theme/tokens';

export default function SignIn() {
  const { state, signIn } = useAuth();
  const insets = useSafeAreaInsets();
  const busy = state.status === 'signingIn';
  const error = state.status === 'signedOut' ? state.error : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top }}>
      <View style={{ height: 300, marginTop: 20 }}>
        <Sleeve size={170} sleeve="#1F3A5F" label="#E8E2D0" rotate="-12deg" style={{ position: 'absolute', left: 36, top: 50 }} />
        <Sleeve size={170} sleeve="#C3423F" label="#FDE74C" rotate="9deg" style={{ position: 'absolute', left: 184, top: 34 }} />
        <Sleeve size={170} sleeve="#22303C" label="#7FB7BE" rotate="-3deg" style={{ position: 'absolute', left: 110, top: 112 }} />
      </View>
      <View style={{ paddingHorizontal: spacing.xxl, marginTop: 22 }}>
        <Text style={{ fontSize: 40, fontWeight: '700', letterSpacing: -0.8, color: colors.text }}>Digger</Text>
        <View style={{ marginTop: spacing.xxl, gap: spacing.md }}>
          {busy ? (
            <ActivityIndicator color={colors.accent} />
          ) : (
            <Button label="Sign in with Discogs" onPress={signIn} />
          )}
          {error ? <Text style={[type.secondary, { color: colors.error }]}>{error}</Text> : null}
        </View>
      </View>
    </View>
  );
}
