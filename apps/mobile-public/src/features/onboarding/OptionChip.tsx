import { Pressable, StyleSheet, Text } from 'react-native';
import { colors } from '../../theme/colors';

interface OptionChipProps {
  label: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}

/** Opción de respuesta en forma de pastilla (mockup 03). */
export function OptionChip({ label, selected, disabled = false, onPress }: OptionChipProps) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      aria-checked={selected}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        selected && styles.chipSelected,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.text, selected && styles.textSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  pressed: { opacity: 0.8 },
  text: { fontSize: 15, fontWeight: '600', color: colors.text },
  textSelected: { color: colors.primary },
});
