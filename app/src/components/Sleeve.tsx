import { View } from 'react-native';

import { colors } from '../theme/tokens';

interface Props {
  size: number;
  sleeve: string;
  label: string;
  radius?: number;
  rotate?: string;
  style?: object;
}

/** Die-cut sleeve artwork: sleeve square, centred label circle, small hole. */
export function Sleeve({ size, sleeve, label, radius = 10, rotate, style }: Props) {
  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: sleeve,
          alignItems: 'center',
          justifyContent: 'center',
          transform: rotate ? [{ rotate }] : undefined,
          shadowColor: '#000',
          shadowOpacity: 0.55,
          shadowRadius: 15,
          shadowOffset: { width: 0, height: 10 },
        },
        style,
      ]}
    >
      <View
        style={{
          width: size * 0.62,
          height: size * 0.62,
          borderRadius: size,
          backgroundColor: label,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            width: size * 0.62 * 0.14,
            height: size * 0.62 * 0.14,
            borderRadius: size,
            backgroundColor: colors.bg,
          }}
        />
      </View>
    </View>
  );
}
