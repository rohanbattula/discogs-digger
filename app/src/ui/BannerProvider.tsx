import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { usePathname } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, layout, radii, spacing, type } from '../theme/tokens';
import { secondsLeft } from './countdown';

export interface BannerSpec {
  /** Showing the same id again replaces the banner (and un-dismisses it). */
  id: string;
  /** Text, or a function of the seconds left when `resumeAt` is set. */
  message: string | ((seconds: number) => string);
  /** Epoch ms of the automatic retry; drives the countdown. */
  resumeAt?: number;
}

interface BannerValue {
  show(spec: BannerSpec): void;
  dismiss(id: string): void;
}

const BannerContext = createContext<BannerValue | null>(null);

function BannerRow({ spec, onDismiss }: { spec: BannerSpec; onDismiss: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (spec.resumeAt === undefined) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [spec.resumeAt]);
  const seconds = spec.resumeAt === undefined ? 0 : secondsLeft(spec.resumeAt, now);
  const text = typeof spec.message === 'function' ? spec.message(seconds) : spec.message;
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: layout.minTouch,
        paddingLeft: spacing.lg,
        borderRadius: radii.card,
        backgroundColor: colors.raised,
        borderWidth: 1,
        borderColor: colors.hairline,
      }}
    >
      <Text style={[type.secondary, { flex: 1, color: colors.text }]}>{text}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dismiss"
        onPress={onDismiss}
        style={{ width: layout.minTouch, height: layout.minTouch, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text style={[type.rowTitle, { color: colors.secondary }]}>✕</Text>
      </Pressable>
    </View>
  );
}

/** FR-8.10: dismissible banners for background failures, stacked at the top. */
export function BannerProvider({ children }: PropsWithChildren) {
  const [banners, setBanners] = useState<BannerSpec[]>([]);
  const insets = useSafeAreaInsets();

  const pathname = usePathname();
  // Full-screen sheets and the buy browser keep their own header strip clear.
  const hidden = /^\/(now-playing|queue|buy)(\/|$)/.test(pathname);
  // A banner the user closed stays closed (per id and countdown) when its screen opens again.
  const closed = useRef(new Set<string>());
  const keyOf = (b: BannerSpec) => `${b.id}:${b.resumeAt ?? ''}`;

  const show = useCallback((spec: BannerSpec) => {
    if (closed.current.has(`${spec.id}:${spec.resumeAt ?? ''}`)) return;
    setBanners((cur) => (cur.some((b) => b.id === spec.id) ? cur.map((b) => (b.id === spec.id ? spec : b)) : [...cur, spec]));
  }, []);
  const dismiss = useCallback((id: string) => setBanners((cur) => cur.filter((b) => b.id !== id)), []);
  const value = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <BannerContext.Provider value={value}>
      {children}
      {banners.length > 0 && !hidden && (
        <View
          pointerEvents="box-none"
          style={{ position: 'absolute', top: insets.top + layout.minTouch + spacing.sm, left: spacing.lg, right: spacing.lg, gap: spacing.sm }}
        >
          {banners.map((b) => (
            <BannerRow key={`${b.id}:${b.resumeAt ?? ''}`} spec={b} onDismiss={() => {
                closed.current.add(keyOf(b));
                dismiss(b.id);
              }} />
          ))}
        </View>
      )}
    </BannerContext.Provider>
  );
}

export function useBanner(): BannerValue {
  const v = useContext(BannerContext);
  if (!v) throw new Error('useBanner must be used inside BannerProvider');
  return v;
}
