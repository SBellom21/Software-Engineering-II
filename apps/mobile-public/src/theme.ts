/** Paleta y medidas compartidas por todas las pantallas. Sin librería de UI. */
export const colors = {
  background: '#ffffff',
  surface: '#f9fafb',
  border: '#e5e7eb',
  text: '#111827',
  muted: '#4b5563',
  primary: '#1d4ed8',
  primaryPressed: '#1e40af',
  onPrimary: '#ffffff',
  danger: '#b91c1c',
  dangerSurface: '#fef2f2',
  disabled: '#9ca3af',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const radius = {
  sm: 6,
  md: 10,
  lg: 16,
} as const;

export const typography = {
  title: { fontSize: 24, fontWeight: '700' as const, color: colors.text },
  subtitle: { fontSize: 15, fontWeight: '400' as const, color: colors.muted },
  body: { fontSize: 16, fontWeight: '400' as const, color: colors.text },
  caption: { fontSize: 13, fontWeight: '400' as const, color: colors.muted },
  label: { fontSize: 14, fontWeight: '600' as const, color: colors.text },
} as const;
