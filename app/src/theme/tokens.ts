export const colors = {
  bg: '#0B0B0D',
  surface: '#18181B',
  raised: '#232327',
  hairline: '#2A2A2F',
  text: '#F5F5F7',
  secondary: '#A1A1AA',
  tertiary: '#8A8A93',
  accent: '#FF5B2E',
  onAccent: '#160803',
  info: '#4DA3FF',
  onInfo: '#04121F',
  warning: '#FFD24D',
  onWarning: '#1F1800',
  error: '#FF7A7A',
  tabBar: 'rgba(24,24,27,0.72)',
} as const;

export const type = {
  largeTitle: { fontSize: 32, fontWeight: '700', letterSpacing: -0.5 },
  section: { fontSize: 20, fontWeight: '700' },
  rowTitle: { fontSize: 16, fontWeight: '600' },
  body: { fontSize: 16, fontWeight: '400' },
  secondary: { fontSize: 14, fontWeight: '400' },
  caption: { fontSize: 13, fontWeight: '400' },
  tabLabel: { fontSize: 11, fontWeight: '500' },
} as const;

export const radii = {
  listArt: 6,
  gridArt: 10,
  card: 12,
  sheet: 14,
  chip: 999,
  button: 12,
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;

export const layout = {
  tabBarHeight: 83,
  miniPlayerHeight: 60,
  minTouch: 44,
} as const;
