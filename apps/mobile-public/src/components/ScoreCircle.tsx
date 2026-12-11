import { StyleSheet, Text, View } from 'react-native';
import { NeuSurface } from './NeuSurface';
import { colors, font, radius, space } from '../theme';

interface ScoreCircleProps {
  score: number;
  /** Texto debajo del círculo, p. ej. "Tu puntaje". */
  caption: string;
  accessibilityLabel?: string;
}

/**
 * Puntaje 0–100 en un círculo con el acento `secondary` (borde 2px y número
 * en violeta): el momento de resultado del cuestionario del inquilino.
 */
export function ScoreCircle({ score, caption, accessibilityLabel }: ScoreCircleProps) {
  return (
    <View style={styles.wrap}>
      <NeuSurface
        variant="raised"
        radius={radius.pill}
        border={{ width: 2, color: colors.secondary }}
        style={styles.circle}
      >
        <Text
          accessibilityRole="text"
          accessibilityLabel={accessibilityLabel ?? `Puntaje ${score} de 100`}
          style={styles.score}
        >
          {score}
        </Text>
        <Text style={styles.of}>de 100</Text>
      </NeuSurface>
      <Text style={styles.caption}>{caption}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
  },
  circle: {
    width: 168,
    height: 168,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
  },
  score: {
    fontSize: 56,
    fontWeight: font.weights.bold,
    color: colors.secondary,
  },
  of: {
    fontSize: font.small,
    fontWeight: font.weights.semibold,
    color: colors.textMuted,
  },
  caption: {
    fontSize: font.body,
    fontWeight: font.weights.semibold,
    color: colors.text,
    textAlign: 'center',
  },
});
