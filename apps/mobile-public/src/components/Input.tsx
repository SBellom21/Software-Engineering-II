import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { colors, font, radius, space } from '../theme';

interface InputProps extends Omit<TextInputProps, 'style'> {
  label: string;
  /** Mensaje de error en español; se anuncia a lectores de pantalla. */
  error?: string;
  hint?: string;
}

/** Campo de texto con etiqueta visible, accesible y error anunciado. */
export function Input({ label, error, hint, ...props }: InputProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label} nativeID={`${label}-label`}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={hint}
        placeholderTextColor={colors.textMuted}
        style={[styles.input, error ? styles.inputError : null]}
        {...props}
      />
      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: space.xs,
  },
  label: {
    fontSize: font.small,
    fontWeight: font.weights.semibold,
    color: colors.text,
  },
  input: {
    fontSize: font.body,
    fontWeight: font.weights.regular,
    borderWidth: 1,
    borderColor: colors.shadowDark,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
    minHeight: 44,
  },
  inputError: {
    borderColor: colors.danger,
  },
  error: {
    fontSize: font.small,
    fontWeight: font.weights.regular,
    color: colors.danger,
  },
});
