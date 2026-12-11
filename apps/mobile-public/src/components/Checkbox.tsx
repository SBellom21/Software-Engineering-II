import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NeuSurface } from './NeuSurface';
import { colors, font, radius, space } from '../theme';

interface CheckboxProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
  disabled?: boolean;
}

/**
 * Casilla con área táctil de 44pt: hundida (pressed) sin marcar, rellena en
 * `secondary` con palomita al marcar (el estado nunca es solo color).
 */
export function Checkbox({ label, checked, onChange, error, disabled = false }: CheckboxProps) {
  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={label}
        accessibilityState={{ checked, disabled }}
        disabled={disabled}
        onPress={() => onChange(!checked)}
        style={styles.row}
      >
        <NeuSurface variant="pressed" radius={radius.sm} background={checked ? colors.secondary : colors.surface} style={styles.box}>
          {checked ? <Ionicons name="checkmark" size={16} color={colors.onPrimary} /> : null}
        </NeuSurface>
        <Text style={styles.label}>{label}</Text>
      </Pressable>
      {error ? (
        <View style={styles.messageRow} accessibilityLiveRegion="polite">
          <Ionicons name="alert-circle" size={16} color={colors.danger} />
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    gap: space.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 44,
  },
  box: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    flex: 1,
    fontSize: font.body,
    fontWeight: font.weights.regular,
    color: colors.text,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  error: {
    flex: 1,
    fontSize: font.small,
    fontWeight: font.weights.regular,
    color: colors.danger,
  },
});
