import { Pressable, StyleSheet, Text } from 'react-native';
import { colors, font } from '../theme';

interface TextLinkProps {
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
}

/** Enlace de texto con rol de enlace accesible (área táctil mínima de 44pt). */
export function TextLink({ label, onPress, accessibilityLabel }: TextLinkProps) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={styles.link}
    >
      <Text style={styles.text}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  text: {
    fontSize: font.body,
    fontWeight: font.weights.semibold,
    color: colors.secondary,
    textAlign: 'center',
  },
});
