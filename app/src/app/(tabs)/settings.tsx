import { Alert, Switch, Text, View } from 'react-native';

import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { ScreenShell } from '../../components/ScreenShell';
import { useFx } from '../../fx';
import { useRenderTiming } from '../../perf/useRenderTiming';
import { useSettings } from '../../settings/SettingsProvider';
import { CURRENCIES } from '../../settings/settings';
import { Row, Section, Segmented, Stepper } from '../../settings/SettingsParts';
import { colors, spacing, type } from '../../theme/tokens';

export const ATTRIBUTION =
  "This application uses Discogs' API but is not affiliated with, sponsored or endorsed by Discogs. 'Discogs' is a trademark of Zink Media, LLC.";

function Toggle({ label, value, onChange, last }: { label: string; value: boolean; onChange: (v: boolean) => void; last?: boolean }) {
  return (
    <Row label={label} last={last}>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.accent, false: '#3A3A40' }}
        thumbColor="#FFFFFF"
      />
    </Row>
  );
}

export default function Settings() {
  useRenderTiming('Settings');
  const { state, signOut } = useAuth();
  const { settings, update } = useSettings();
  const { currency, setCurrency } = useFx();
  const username = state.status === 'signedOut' ? '' : state.username;

  const confirmSignOut = () =>
    Alert.alert('Sign out?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);

  return (
    <ScreenShell title="Settings">
      <Section title="Account">
        <Row label={username || 'Discogs account'} last />
        <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, alignItems: 'flex-start' }}>
          <Button label="Sign out" variant="plain" onPress={confirmSignOut} />
        </View>
      </Section>

      <Section title="Skim">
        <Stepper
          label="Start at"
          value={settings.skimStartPercent}
          unit="%"
          min={0}
          max={90}
          step={5}
          onChange={(v) => update({ skimStartPercent: v })}
        />
        <Stepper
          label="Advance after"
          value={settings.skimSeconds}
          unit="s"
          min={5}
          max={120}
          step={5}
          onChange={(v) => update({ skimSeconds: v })}
          last
        />
      </Section>

      <Section title="Preferences">
        <Row label="Currency">
          <Segmented
            options={CURRENCIES}
            value={(CURRENCIES as readonly string[]).includes(currency) ? (currency as (typeof CURRENCIES)[number]) : 'USD'}
            onChange={(c) => void setCurrency(c).catch(() => {})}
          />
        </Row>
        <Toggle label="Show passed records" value={settings.showPassed} onChange={(showPassed) => update({ showPassed })} last />
      </Section>

      {__DEV__ && (
        <Section title="Developer">
          <Toggle label="Performance overlay" value={settings.perfOverlay} onChange={(perfOverlay) => update({ perfOverlay })} last />
        </Section>
      )}

      <Section title="About">
        <View style={{ padding: spacing.lg }}>
          <Text style={[type.secondary, { color: colors.secondary }]}>{ATTRIBUTION}</Text>
        </View>
      </Section>
    </ScreenShell>
  );
}
