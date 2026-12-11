import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors, font, space } from '../theme';

/** Pantalla neutra mientras se restaura la sesión (estado "cargando"). */
export function LoadingScreen({ label = 'Cargando sesión…' }: { label?: string }) {
  return (
    <View style={styles.container} accessibilityLabel={label} accessibilityLiveRegion="polite">
      <ActivityIndicator size="large" color={colors.primary} accessibilityLabel={label} />
      <Text style={styles.text}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
    backgroundColor: colors.bg,
    padding: space.lg,
  },
  text: {
    fontSize: font.body,
    fontWeight: font.weights.regular,
    color: colors.textMuted,
  },
});
