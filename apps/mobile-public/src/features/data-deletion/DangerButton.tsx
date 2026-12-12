import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { colors } from '../../theme/colors';

interface DangerButtonProps {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
}

/** Botón rojo para acciones que no se pueden deshacer. */
export function DangerButton({
  title,
  onPress,
  loading = false,
  disabled = false,
}: DangerButtonProps) {
  const blocked = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      aria-disabled={blocked}
      aria-busy={loading}
      disabled={blocked}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed, blocked && styles.blocked]}
    >
      {loading ? (
        <ActivityIndicator color={colors.onPrimary} />
      ) : (
        <Text style={styles.text}>{title}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.danger,
  },
  pressed: { opacity: 0.85 },
  blocked: { opacity: 0.45 },
  text: { fontSize: 16, fontWeight: '700', color: colors.onPrimary, textAlign: 'center' },
});
