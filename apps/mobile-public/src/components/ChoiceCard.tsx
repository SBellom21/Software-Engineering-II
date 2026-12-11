import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NeuSurface } from './NeuSurface';
import { colors, font, radius, space } from '../theme';

interface ChoiceCardProps {
  title: string;
  description?: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  selected?: boolean;
  onPress: () => void;
  accessibilityHint?: string;
  disabled?: boolean;
}

/**
 * Tarjeta de elección (rol, opciones de cuestionario): NeuSurface raised con
 * icono grande y título corto; seleccionada = variante pressed + borde 2px
 * `secondary` + palomita.
 */
export function ChoiceCard({
  title,
  description,
  icon,
  selected = false,
  onPress,
  accessibilityHint,
  disabled = false,
}: ChoiceCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.press, pressed && !disabled ? styles.pressed : null]}
    >
      {({ pressed }) => (
        <NeuSurface
          variant={selected || pressed ? 'pressed' : 'raised'}
          radius={radius.lg}
          border={selected ? { width: 2, color: colors.secondary } : undefined}
          style={styles.card}
        >
          <View style={styles.row}>
            <NeuSurface variant="raised" radius={radius.pill} style={styles.iconBubble}>
              <Ionicons name={icon} size={26} color={colors.secondary} />
            </NeuSurface>
            <View style={styles.texts}>
              <Text style={styles.title}>{title}</Text>
              {description ? <Text style={styles.description}>{description}</Text> : null}
            </View>
            {selected ? (
              <Ionicons name="checkmark-circle" size={24} color={colors.secondary} />
            ) : null}
          </View>
        </NeuSurface>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  press: {
    width: '100%',
  },
  card: {
    padding: space.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  iconBubble: {
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  texts: {
    flex: 1,
    gap: space.xs,
  },
  title: {
    fontSize: font.body,
    fontWeight: font.weights.bold,
    color: colors.text,
  },
  description: {
    fontSize: font.small,
    fontWeight: font.weights.regular,
    color: colors.textMuted,
  },
  pressed: {
    opacity: 0.95,
  },
});
