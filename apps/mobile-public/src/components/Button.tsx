import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { NeuSurface } from './NeuSurface';
import { colors, font, radius, space } from '../theme';

type Variant = 'primary' | 'secondary';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: Variant;
  disabled?: boolean;
  /** Muestra el spinner y bloquea el doble envío mientras dura la petición. */
  loading?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Botón pill con NeuSurface (raised; pressed = depth menor + `primaryPressed`
 * en el primario). Min height 48; el estado `loading` desactiva el press.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  accessibilityLabel,
  accessibilityHint,
  style,
}: ButtonProps) {
  const inactive = disabled || loading;

  const handlePress = () => {
    if (inactive) {
      return;
    }
    onPress();
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={handlePress}
      style={({ pressed }) => [
        styles.press,
        pressed && !inactive ? styles.pressed : null,
        inactive ? styles.inactive : null,
        style,
      ]}
    >
      {({ pressed }) => {
        const isPressed = Boolean(pressed) && !inactive;
        const primary = variant === 'primary';
        const background = primary
          ? isPressed
            ? colors.primaryPressed
            : colors.primary
          : colors.surface;
        return (
          <NeuSurface
            variant={isPressed ? 'pressed' : 'raised'}
            radius={radius.pill}
            background={background}
            style={styles.content}
          >
            {loading ? (
              <ActivityIndicator
                color={primary ? colors.onPrimary : colors.secondary}
                accessibilityLabel="Cargando"
              />
            ) : (
              <Text style={[styles.label, primary ? styles.labelPrimary : styles.labelSecondary]}>
                {label}
              </Text>
            )}
          </NeuSurface>
        );
      }}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  press: {
    width: '100%',
  },
  content: {
    minHeight: 48,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: font.body,
    fontWeight: font.weights.bold,
    textAlign: 'center',
  },
  labelPrimary: {
    color: colors.onPrimary,
  },
  labelSecondary: {
    color: colors.secondary,
  },
  pressed: {
    opacity: 0.95,
  },
  inactive: {
    opacity: 0.6,
  },
});
