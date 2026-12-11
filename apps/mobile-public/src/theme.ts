/** Tokens de la skill `neumorphic-mobile-ui`. Sin librería de UI. */
export const colors = {
  bg: '#E9EDF5',
  surface: '#E9EDF5',
  text: '#1F2937',
  textMuted: '#4B5563',
  primary: '#E11D48',
  primaryPressed: '#BE123C',
  secondary: '#7C3AED',
  success: '#047857',
  danger: '#B91C1C',
  shadowDark: 'rgba(163,177,198,0.65)',
  shadowLight: 'rgba(255,255,255,0.95)',
  focus: '#7C3AED',
  onPrimary: '#FFFFFF',
} as const;

export const radius = { sm: 12, md: 18, lg: 28, pill: 999 } as const;

export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;

/** Tamaños y pesos de la skill (400 / 600 / 800, como strings para RN). */
export const font = {
  title: 28,
  h2: 22,
  body: 16,
  small: 14,
  weights: {
    regular: '400',
    semibold: '600',
    bold: '800',
  },
} as const;

export const depth = { raised: 6, pressed: 2 } as const;

export const maxContentWidth = 480;
