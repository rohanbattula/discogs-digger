import { Text, View } from 'react-native';

import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { ScreenShell } from '../../components/ScreenShell';
import { colors, radii, spacing, type } from '../../theme/tokens';

export default function Settings() {
  const { state, signOut } = useAuth();
  const username = state.status === 'signedOut' ? '' : state.username;
  return (
    <ScreenShell title="Settings">
      <View
        style={{
          marginTop: spacing.xl,
          padding: spacing.lg,
          borderRadius: radii.card,
          backgroundColor: colors.surface,
          gap: spacing.xs,
        }}
      >
        <Text style={[type.caption, { color: colors.tertiary }]}>Signed in as</Text>
        <Text style={[type.rowTitle, { color: colors.text }]}>{username || 'Discogs account'}</Text>
      </View>
      <View style={{ marginTop: spacing.lg }}>
        <Button label="Sign out" variant="plain" onPress={signOut} />
      </View>
    </ScreenShell>
  );
}
