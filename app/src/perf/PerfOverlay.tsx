import { useSyncExternalStore } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSettings } from '../settings/SettingsProvider';
import { colors, spacing, type } from '../theme/tokens';
import { perf } from './perf';

const SHOWN = 6;

/** NFR-8.6: latest timings, only in dev builds and only when the setting is on. */
export function PerfOverlay() {
  const { settings } = useSettings();
  const entries = useSyncExternalStore(perf.subscribe, perf.getEntries);
  const insets = useSafeAreaInsets();
  if (!__DEV__ || !settings.perfOverlay) return null;
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: insets.top + spacing.xs,
        right: spacing.sm,
        padding: spacing.sm,
        borderRadius: 8,
        backgroundColor: 'rgba(0,0,0,0.75)',
        gap: 2,
      }}
    >
      {entries.length === 0 && <Text style={[type.caption, { color: colors.tertiary }]}>No timings yet</Text>}
      {entries.slice(0, SHOWN).map((e) => (
        <Text key={e.id} style={[type.caption, { color: e.kind === 'fetch' ? colors.info : colors.text }]}>
          {e.name} {e.ms} ms
        </Text>
      ))}
    </View>
  );
}
