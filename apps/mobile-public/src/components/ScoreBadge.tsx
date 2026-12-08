import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

/** tenant: users.profile_score (RF-02). property: properties.price_quality_score (RF-03). */
export type ScoreBadgeVariant = 'tenant' | 'property';

export interface ScoreBadgeProps {
  /** Puntaje de 0 a 100. `null` si todavía no se ha calculado. */
  score: number | null | undefined;
  variant: ScoreBadgeVariant;
  /** Muestra solo el porcentaje, para listas. El lector de pantalla siempre lee el texto completo. */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

const LABELS: Record<ScoreBadgeVariant, { visible: string; spoken: string }> = {
  tenant: { visible: 'Perfil', spoken: 'Puntaje del perfil' },
  property: { visible: 'Precio/Calidad', spoken: 'Puntaje de precio y calidad' },
};

/** Insignia de puntaje accesible (RNF-09): contraste WCAG AA y lectura con TalkBack/VoiceOver. */
export function ScoreBadge({ score, variant, compact = false, style }: ScoreBadgeProps) {
  const label = LABELS[variant];
  const value =
    typeof score === 'number' && Number.isFinite(score)
      ? Math.round(Math.min(100, Math.max(0, score)))
      : null;

  const scoreText = value === null ? 'Sin puntaje' : `${value}%`;
  const visibleText = compact ? scoreText : `${scoreText} · ${label.visible}`;
  const accessibilityLabel =
    value === null ? `${label.spoken}: sin calcular` : `${label.spoken}: ${value} de 100`;

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.badge,
        compact && styles.badgeCompact,
        value === null && styles.badgeEmpty,
        style,
      ]}
    >
      <Text style={[styles.text, value === null && styles.textEmpty]}>{visibleText}</Text>
    </View>
  );
}

// Medidas y colores tomados de los mockups 05, 06 y 12.
// Contraste texto/fondo (WCAG AA exige >= 4.5:1). Con puntaje 16.3:1, sin puntaje 8.3:1.
const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#13231f',
  },
  badgeCompact: {
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  badgeEmpty: {
    backgroundColor: '#edf0ee',
  },
  text: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '800',
    color: '#ffffff',
  },
  textEmpty: {
    color: '#3f4744',
  },
});
