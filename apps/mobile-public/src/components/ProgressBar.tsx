import { StyleSheet, Text, View } from 'react-native';
import { NeuSurface } from './NeuSurface';
import { colors, font, radius, space } from '../theme';

interface ProgressBarProps {
  /** Texto visible y accesible, p. ej. "Paso 2 de 5". */
  label: string;
  current: number;
  total: number;
}

/**
 * Barra de progreso de pasos cortos: cancha hundida (NeuSurface pressed) y
 * parte activa en `secondary`, como indican las reglas de la skill.
 */
export function ProgressBar({ label, current, total }: ProgressBarProps) {
  const ratio = total > 0 ? Math.max(0, Math.min(1, current / total)) : 0;

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: total, now: current }}
      style={styles.wrap}
    >
      <NeuSurface variant="pressed" radius={radius.pill} style={styles.track}>
        <View style={[styles.fill, { width: `${ratio * 100}%` }]} />
      </NeuSurface>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    gap: space.xs,
  },
  track: {
    height: 12,
    padding: 3,
    justifyContent: 'center',
  },
  fill: {
    height: '100%',
    borderRadius: radius.pill,
    backgroundColor: colors.secondary,
  },
  label: {
    fontSize: font.small,
    fontWeight: font.weights.semibold,
    color: colors.textMuted,
  },
});
