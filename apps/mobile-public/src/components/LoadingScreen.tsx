import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors, spacing, typography } from '../theme';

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
    gap: spacing.md,
    backgroundColor: colors.background,
    padding: spacing.lg,
  },
  text: {
    ...typography.subtitle,
  },
});
