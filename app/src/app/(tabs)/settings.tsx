import { Image } from 'expo-image';
import { Alert, Switch, Text, View } from 'react-native';

import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { ScreenShell } from '../../components/ScreenShell';
import { useFx } from '../../fx';
import { useRenderTiming } from '../../perf/useRenderTiming';
import { useDataInfo } from '../../settings/dataInfo';
import { useSettings } from '../../settings/SettingsProvider';
import { CURRENCIES } from '../../settings/settings';
import { Row, Section, Segmented, Stepper } from '../../settings/SettingsParts';
import { colors, spacing, type } from '../../theme/tokens';

export const ATTRIBUTION =
  "This application uses Discogs' API but is not affiliated with, sponsored or endorsed by Discogs. 'Discogs' is a trademark of Zink Media, LLC.";

function Toggle({ label, value, onChange, last, testID }: { label: string; value: boolean; onChange: (v: boolean) => void; last?: boolean; testID: string }) {
  return (
    <Row label={label} last={last}>
      <Switch
        testID={testID}
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.accent, false: '#3A3A40' }}
        thumbColor="#FFFFFF"
      />
    </Row>
  );
}

const BROWSERS = ['Built-in', 'Safari view'] as const;

export default function Settings() {
  useRenderTiming('Settings');
  const { state, signOut, signIn } = useAuth();
  const data = useDataInfo();
  const { settings, update } = useSettings();
  const { currency, setCurrency } = useFx();
  const username = (state.status === 'signedOut' ? '' : state.username) ?? '';
  const expired = state.status === 'expired';

  /** Empties the image cache; the catalog and sellers stay. */
  const clearImages = () => {
    void Image.clearDiskCache()
      .then(() => Image.clearMemoryCache())
      .finally(data.refresh);
  };

  const confirmSignOut = () =>
    Alert.alert('Sign out?', 'Cached sellers are deleted.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);

  return (
    <ScreenShell title="Settings">
      <Section title="Account">
        <Row label={username || 'Discogs account'} last />
        <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, alignItems: 'flex-start' }}>
          {expired && (
            <View testID="settings-sign-in-again">
              <Button label="Sign in again" variant="plain" onPress={() => void signIn()} />
            </View>
          )}
          <View testID="settings-sign-out">
            <Button label="Sign out" variant="plain" onPress={confirmSignOut} />
          </View>
        </View>
      </Section>

      <Section title="Playback">
        <Toggle testID="settings-skim-by-default" label="Skim by default" value={settings.skimByDefault} onChange={(skimByDefault) => update({ skimByDefault })} />
        <Stepper
          testID="settings-skim-start"
          label="Start at"
          value={settings.skimStartPercent}
          unit="%"
          min={0}
          max={90}
          step={5}
          onChange={(v) => update({ skimStartPercent: v })}
        />
        <Stepper
          testID="settings-skim-advance"
          label="Advance after"
          value={settings.skimSeconds}
          unit="s"
          min={5}
          max={120}
          step={5}
          onChange={(v) => update({ skimSeconds: v })}
        />
        <Toggle testID="settings-keep-awake" label="Keep screen awake while playing" value={settings.keepAwake} onChange={(keepAwake) => update({ keepAwake })} last />
      </Section>

      <Section title="Preferences">
        <Row label="Currency">
          <Segmented
            options={CURRENCIES}
            value={(CURRENCIES as readonly string[]).includes(currency) ? (currency as (typeof CURRENCIES)[number]) : 'USD'}
            testID="settings-currency"
            onChange={(c) => void setCurrency(c).catch(() => {})}
          />
        </Row>
        <Toggle testID="settings-show-passed" label="Show passed records" value={settings.showPassed} onChange={(showPassed) => update({ showPassed })} last />
      </Section>

      <Section title="Buying">
        <Row label="Open listings in" last>
          <Segmented
            testID="settings-open-in"
            options={BROWSERS}
            value={settings.openListingsIn === 'safari' ? 'Safari view' : 'Built-in'}
            onChange={(v) => update({ openListingsIn: v === 'Safari view' ? 'safari' : 'builtin' })}
          />
        </Row>
      </Section>

      <Section title="Data">
        <Row label="Catalog">
          <Text testID="settings-catalog-date" style={[type.body, { color: colors.secondary }]}>
            {data.dumpDate ?? 'Not loaded'}
          </Text>
        </Row>
        <Row label="Cached" last>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Text testID="settings-cache-size" style={[type.body, { color: colors.secondary }]}>
              {data.cacheText ?? '…'}
            </Text>
            <View testID="settings-clear-images">
              <Button label="Clear images" variant="plain" onPress={clearImages} />
            </View>
          </View>
        </Row>
      </Section>

      {__DEV__ && (
        <Section title="Developer">
          <Toggle testID="settings-perf-overlay" label="Performance overlay" value={settings.perfOverlay} onChange={(perfOverlay) => update({ perfOverlay })} last />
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
