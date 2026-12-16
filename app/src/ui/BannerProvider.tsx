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
import { Pressable, Text, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, layout, radii, spacing, type } from '../theme/tokens';
import { autoHide } from './autoHide';
import { secondsLeft } from './countdown';

export interface BannerSpec {
  /** Showing the same id again replaces the banner (and un-dismisses it). */
  id: string;
  /** Text, or a function of the seconds left when `resumeAt` is set. */
  message: string | ((seconds: number) => string);
  /** Epoch ms of the automatic retry; drives the countdown. */
  resumeAt?: number;
  /** Hides the banner by itself after this many ms; it stays until dismissed otherwise. */
  autoHideMs?: number;
}

interface BannerValue {
  show(spec: BannerSpec): void;
  /** `byUser` keeps the banner closed if the same one is shown again. */
  dismiss(id: string, byUser?: boolean): void;
}

const BannerContext = createContext<BannerValue | null>(null);
/** A screen that renders `BannerSlot` registers here, so the floating overlay stays off its header. */
const SlotContext = createContext<{ current: BannerSpec | undefined; register(): () => void } | null>(null);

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
      <Text numberOfLines={1} style={[type.secondary, { flex: 1, color: colors.text }]}>
        {text}
      </Text>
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

/**
 * Where a screen wants the showing banner: in the flow under its header, so it can't cover the title or back
 * button. Screens without one get the floating overlay below the top safe area.
 */
export function BannerSlot({ style }: { style?: ViewStyle }) {
  const slot = useContext(SlotContext);
  const { dismiss } = useBanner();
  const register = slot?.register;
  useEffect(() => register?.(), [register]);
  const current = slot?.current;
  if (!current) return null;
  return (
    <View style={style}>
      <BannerRow key={`${current.id}:${current.resumeAt ?? ''}`} spec={current} onDismiss={() => dismiss(current.id, true)} />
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

  const show = useCallback((spec: BannerSpec) => {
    if (closed.current.has(`${spec.id}:${spec.resumeAt ?? ''}`)) return;
    setBanners((cur) => (cur.some((b) => b.id === spec.id) ? cur.map((b) => (b.id === spec.id ? spec : b)) : [...cur, spec]));
  }, []);
  const bannersRef = useRef(banners);
  useEffect(() => {
    bannersRef.current = banners;
  });
  const dismiss = useCallback((id: string, byUser = false) => {
    if (byUser) {
      const b = bannersRef.current.find((x) => x.id === id);
      if (b) closed.current.add(`${b.id}:${b.resumeAt ?? ''}`);
    }
    setBanners((cur) => cur.filter((b) => b.id !== id));
  }, []);
  // One banner at a time, oldest first: the next one appears once this is dismissed or gone.
  const current = banners[0];
  const value = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  useEffect(() => {
    if (!current?.autoHideMs) return;
    return autoHide(current.autoHideMs, () => dismiss(current.id));
  }, [current, dismiss]);

  const [slots, setSlots] = useState(0);
  const register = useCallback(() => {
    setSlots((n) => n + 1);
    return () => setSlots((n) => n - 1);
  }, []);
  const slot = useMemo(() => ({ current: hidden ? undefined : current, register }), [hidden, current, register]);

  return (
    <BannerContext.Provider value={value}>
      <SlotContext.Provider value={slot}>{children}</SlotContext.Provider>
      {current && !hidden && slots === 0 && (
        <View
          pointerEvents="box-none"
          style={{ position: 'absolute', top: insets.top + layout.minTouch + spacing.sm, left: spacing.lg, right: spacing.lg, gap: spacing.sm }}
        >
          <BannerRow
            key={`${current.id}:${current.resumeAt ?? ''}`}
            spec={current}
            onDismiss={() => dismiss(current.id, true)}
          />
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
