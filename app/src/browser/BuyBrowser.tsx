import { ComponentType, Ref, useRef, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import RNWebView from 'react-native-webview';
import type { WebView as WebViewHandle, WebViewNavigation, WebViewProps } from 'react-native-webview';

import { colors, layout, spacing, type } from '../theme/tokens';
import { CART_URL, externalUrl } from './urls';

interface Props {
  /** The listing page to open first. */
  url: string;
  onClose: () => void;
}

function ToolButton({ label, onPress, disabled, tint, testID }: { label: string; onPress: () => void; disabled?: boolean; tint?: string; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={{
        minWidth: layout.minTouch,
        minHeight: layout.minTouch,
        paddingHorizontal: spacing.sm,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.35 : 1,
      }}
    >
      <Text style={[type.secondary, { color: tint ?? colors.text, fontWeight: '600' }]}>{label}</Text>
    </Pressable>
  );
}

// The package's class typings clash with React 19's JSX types; this is the same component.
const WebView = RNWebView as unknown as ComponentType<
  WebViewProps & { ref?: Ref<WebViewHandle> }
>;

function hostOf(url: string): string {
  const m = /^https?:\/\/([^/?#]+)/i.exec(url);
  return m ? m[1].replace(/^www\./, '') : 'discogs.com';
}

/**
 * FR-6.4/6.5: Discogs' own pages in a WebView, so the user taps Add to Cart
 * themselves. FR-6.6: the WebView is never given injected JavaScript or a
 * message handler; navigation state comes from native callbacks only.
 * Cookies persist (shared store, not incognito) so sign-in lasts.
 */
export function BuyBrowser({ url, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const web = useRef<WebViewHandle>(null);
  const [uri, setUri] = useState(url);
  const [nav, setNav] = useState<Pick<WebViewNavigation, 'canGoBack' | 'canGoForward' | 'url' | 'title' | 'loading'>>({
    canGoBack: false,
    canGoForward: false,
    url,
    title: '',
    loading: true,
  });

  const current = () => externalUrl(nav.url, url);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingTop: spacing.xs,
          paddingHorizontal: spacing.sm,
          borderBottomWidth: 1,
          borderBottomColor: colors.hairline,
        }}
      >
        <ToolButton testID="buy-close" label="Close" onPress={onClose} tint={colors.accent} />
        <Text numberOfLines={1} style={[type.caption, { flex: 1, textAlign: 'center', color: colors.secondary }]}>
          {hostOf(nav.url)}
        </Text>
        <ToolButton testID="buy-reload" label="Reload" onPress={() => web.current?.reload()} />
      </View>
      <View style={{ flex: 1 }}>
        <WebView
          ref={web}
          source={{ uri }}
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          domStorageEnabled
          allowsBackForwardNavigationGestures
          setSupportMultipleWindows={false}
          onNavigationStateChange={(s) => setNav({ canGoBack: s.canGoBack, canGoForward: s.canGoForward, url: s.url, title: s.title, loading: s.loading })}
          style={{ flex: 1, backgroundColor: colors.bg }}
        />
        {nav.loading && (
          <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2, backgroundColor: colors.accent, opacity: 0.8 }} />
        )}
      </View>
      <Pressable
        testID="buy-safari-view"
        accessibilityRole="button"
        onPress={() => void WebBrowser.openBrowserAsync(current())}
        style={{ minHeight: layout.minTouch, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text style={[type.secondary, { color: colors.accent }]}>Open in Safari view</Text>
      </Pressable>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-around',
          paddingBottom: Math.max(insets.bottom, spacing.sm),
          borderTopWidth: 1,
          borderTopColor: colors.hairline,
          backgroundColor: colors.surface,
        }}
      >
        <ToolButton testID="buy-back" label="Back" disabled={!nav.canGoBack} onPress={() => web.current?.goBack()} />
        <ToolButton testID="buy-forward" label="Forward" disabled={!nav.canGoForward} onPress={() => web.current?.goForward()} />
        <ToolButton testID="buy-cart" label="Open cart" onPress={() => setUri(CART_URL)} />
        <ToolButton testID="buy-open-safari" label="Open in Safari" onPress={() => void Linking.openURL(current())} />
      </View>
    </View>
  );
}
