import { Pressable, StyleSheet, Text, View } from 'react-native';
import { NeuSurface } from './NeuSurface';
import { colors, font, radius, space } from '../theme';

interface ToggleProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Texto del estado visible; si falta se deriva de `checked`. */
  valueLabel?: string;
  disabled?: boolean;
}

/**
 * Interruptor neumórfico: cancha hundida (pressed) con el pulgar extruido;
 * activa en `secondary`. El estado nunca es solo color: siempre lleva el texto
 * "Sí"/"No" (o `valueLabel`) al lado de la etiqueta.
 */
export function Toggle({ label, checked, onChange, valueLabel, disabled = false }: ToggleProps) {
  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={label}
        accessibilityState={{ checked, disabled }}
        disabled={disabled}
        onPress={() => onChange(!checked)}
        style={({ pressed }) => [styles.row, pressed && !disabled ? styles.pressed : null]}
      >
        <View style={styles.texts}>
          <Text style={styles.label}>{label}</Text>
          <Text style={[styles.state, checked ? styles.stateOn : null]}>
            {valueLabel ?? (checked ? 'Sí' : 'No')}
          </Text>
        </View>
        <NeuSurface
          variant="pressed"
          radius={radius.pill}
          background={checked ? colors.secondary : colors.surface}
          style={styles.track}
        >
          <View style={[styles.thumbWrap, checked ? styles.thumbWrapOn : null]}>
            <NeuSurface variant="raised" radius={radius.pill} style={styles.thumb} />
          </View>
        </NeuSurface>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 44,
    paddingVertical: space.xs,
  },
  texts: {
    flex: 1,
    gap: space.xs,
  },
  label: {
    fontSize: font.body,
    fontWeight: font.weights.semibold,
    color: colors.text,
  },
  state: {
    fontSize: font.small,
    fontWeight: font.weights.regular,
    color: colors.textMuted,
  },
  stateOn: {
    color: colors.secondary,
    fontWeight: font.weights.semibold,
  },
  track: {
    width: 56,
    height: 30,
    padding: 3,
    justifyContent: 'center',
  },
  thumbWrap: {
    width: '100%',
    alignItems: 'flex-start',
  },
  thumbWrapOn: {
    alignItems: 'flex-end',
  },
  thumb: {
    width: 24,
    height: 24,
  },
  pressed: {
    opacity: 0.95,
  },
});
