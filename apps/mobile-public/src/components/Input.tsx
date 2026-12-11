import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NeuSurface } from './NeuSurface';
import { colors, font, radius, space } from '../theme';

interface InputProps extends Omit<TextInputProps, 'style'> {
  label: string;
  /** Mensaje de error en español; se anuncia a lectores de pantalla. */
  error?: string;
  hint?: string;
}

/**
 * Campo "sunken" (NeuSurface pressed) con etiqueta arriba (600), ayuda o error
 * abajo (con icono, nunca solo color), anillo de foco 2px y toggle de
 * contraseña cuando `secureTextEntry` está activo.
 */
export function Input({
  label,
  error,
  hint,
  secureTextEntry,
  onFocus,
  onBlur,
  ...props
}: InputProps) {
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  const isPassword = Boolean(secureTextEntry);

  return (
    <View style={styles.field}>
      <Text style={styles.label} nativeID={`${label}-label`}>
        {label}
      </Text>
      <NeuSurface
        variant="pressed"
        radius={radius.md}
        style={[styles.sunken, error ? styles.errored : null, focused ? styles.focused : null]}
      >
        <View style={styles.row}>
          <TextInput
            accessibilityLabel={label}
            accessibilityHint={hint}
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            secureTextEntry={isPassword && !visible}
            onFocus={(event) => {
              setFocused(true);
              onFocus?.(event);
            }}
            onBlur={(event) => {
              setFocused(false);
              onBlur?.(event);
            }}
            {...props}
          />
          {isPassword ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              onPress={() => setVisible((current) => !current)}
              hitSlop={8}
              style={styles.toggle}
            >
              <Ionicons
                name={visible ? 'eye-off' : 'eye'}
                size={20}
                color={colors.textMuted}
              />
            </Pressable>
          ) : null}
        </View>
      </NeuSurface>
      {error ? (
        <View style={styles.messageRow} accessibilityLiveRegion="polite">
          <Ionicons name="alert-circle" size={16} color={colors.danger} />
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: space.xs,
    width: '100%',
  },
  label: {
    fontSize: font.small,
    fontWeight: font.weights.semibold,
    color: colors.text,
  },
  sunken: {
    minHeight: 48,
  },
  errored: {
    borderColor: colors.danger,
    borderWidth: 1,
  },
  focused: {
    borderColor: colors.focus,
    borderWidth: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    gap: space.sm,
  },
  input: {
    flex: 1,
    fontSize: font.body,
    fontWeight: font.weights.regular,
    color: colors.text,
    paddingVertical: 0,
  },
  toggle: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  hint: {
    fontSize: font.small,
    fontWeight: font.weights.regular,
    color: colors.textMuted,
  },
  error: {
    flex: 1,
    fontSize: font.small,
    fontWeight: font.weights.regular,
    color: colors.danger,
  },
});
