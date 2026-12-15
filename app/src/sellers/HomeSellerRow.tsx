import * as Haptics from 'expo-haptics';
import { useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

import type { Seller } from '../model/types';
import { colors, layout, spacing, type } from '../theme/tokens';
import { SellerAvatar } from './SellerAvatar';
import { sellerStats, syncLabel } from './format';

interface Props {
  seller: Seller;
  stale: boolean;
  now: number;
  onOpen(): void;
  onTogglePin(): void;
  onRemove(): void;
  onOptions(): void;
}

const ACTION_WIDTH = 84;

function Action({ label, testID, bg, fg, onPress }: { label: string; testID: string; bg: string; fg: string; onPress(): void }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={{ width: ACTION_WIDTH, alignItems: 'center', justifyContent: 'center', backgroundColor: bg }}
    >
      <Text style={[type.rowTitle, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

/** A Home row: tap opens, swipe left shows Pin and Remove, long press shows the same choices (FR-2.3). */
export function HomeSellerRow({ seller: s, stale, now, onOpen, onTogglePin, onRemove, onOptions }: Props) {
  const swipe = useRef<SwipeableMethods>(null);
  const stats = sellerStats(s);
  const close = () => swipe.current?.close();

  return (
    <ReanimatedSwipeable
      ref={swipe}
      friction={2}
      overshootRight={false}
      renderRightActions={() => (
        <View style={{ flexDirection: 'row' }}>
          <Action
            testID={`seller-pin-${s.username}`}
            label={s.pinned ? 'Unpin' : 'Pin'}
            bg={colors.raised}
            fg={colors.text}
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              close();
              onTogglePin();
            }}
          />
          <Action
            testID={`seller-remove-${s.username}`}
            label="Remove"
            bg={colors.error}
            fg={colors.onAccent}
            onPress={() => {
              close();
              onRemove();
            }}
          />
        </View>
      )}
    >
      <Pressable
        testID={`seller-row-${s.username}`}
        accessibilityRole="button"
        accessibilityLabel={`${s.username}${s.pinned ? ', pinned' : ''}`}
        accessibilityActions={[
          { name: 'pin', label: s.pinned ? 'Unpin' : 'Pin' },
          { name: 'remove', label: 'Remove' },
        ]}
        onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'pin' ? onTogglePin() : onRemove())}
        onPress={onOpen}
        onLongPress={onOptions}
        style={{
          minHeight: Math.max(64, layout.minTouch),
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          backgroundColor: colors.bg,
          borderBottomWidth: 1,
          borderBottomColor: colors.hairline,
        }}
      >
        <SellerAvatar username={s.username} url={s.avatarUrl} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={[type.rowTitle, { color: colors.text }]}>
            {s.pinned ? '• ' : ''}
            {s.username}
          </Text>
          {stats ? (
            <Text numberOfLines={1} style={[type.secondary, { color: colors.secondary }]}>
              {stats}
            </Text>
          ) : null}
        </View>
        <Text style={[type.caption, { color: stale && s.lastSyncedAt ? colors.warning : colors.tertiary }]}>
          {syncLabel(s, now, stale)}
        </Text>
      </Pressable>
    </ReanimatedSwipeable>
  );
}
