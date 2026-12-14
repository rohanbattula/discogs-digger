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
import { Pressable, Text, View } from 'react-native';

import { colors, layout, radii, spacing, type } from '../theme/tokens';

export interface ToastOptions {
  durationMs?: number;
  /** e.g. Undo; tapping runs it and hides the toast. */
  action?: { label: string; onPress: () => void };
}

interface ToastValue {
  show(text: string, opts?: ToastOptions): void;
  hide(): void;
}

interface ActiveToast extends ToastOptions {
  key: number;
  text: string;
}

const ToastContext = createContext<ToastValue | null>(null);

export const DEFAULT_TOAST_MS = 3500;

/** Short toasts such as "Skipped: video unavailable" (FR-8.12). One at a time. */
export function ToastProvider({ children }: PropsWithChildren) {
  const [toast, setToast] = useState<ActiveToast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const counter = useRef(0);

  const hide = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setToast(null);
  }, []);

  const show = useCallback(
    (text: string, opts: ToastOptions = {}) => {
      if (timer.current) clearTimeout(timer.current);
      counter.current += 1;
      setToast({ key: counter.current, text, ...opts });
      timer.current = setTimeout(hide, opts.durationMs ?? DEFAULT_TOAST_MS);
    },
    [hide],
  );

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const value = useMemo(() => ({ show, hide }), [show, hide]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast && (
        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            left: spacing.lg,
            right: spacing.lg,
            bottom: layout.tabBarHeight + layout.miniPlayerHeight + spacing.xl,
            alignItems: 'center',
          }}
        >
          <View
            key={toast.key}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              minHeight: layout.minTouch,
              paddingHorizontal: spacing.lg,
              gap: spacing.md,
              borderRadius: radii.chip,
              backgroundColor: colors.raised,
              borderWidth: 1,
              borderColor: colors.hairline,
            }}
          >
            <Text style={[type.secondary, { color: colors.text }]}>{toast.text}</Text>
            {toast.action && (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  toast.action?.onPress();
                  hide();
                }}
                style={{ minHeight: layout.minTouch, justifyContent: 'center' }}
              >
                <Text style={[type.secondary, { color: colors.accent, fontWeight: '600' }]}>{toast.action.label}</Text>
              </Pressable>
            )}
          </View>
        </View>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastValue {
  const v = useContext(ToastContext);
  if (!v) throw new Error('useToast must be used inside ToastProvider');
  return v;
}
