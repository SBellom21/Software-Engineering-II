import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/colors';

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.box}>
      <Text style={styles.text}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.dangerSoft, borderRadius: 14, padding: 14, marginBottom: 16 },
  text: { color: colors.danger, fontSize: 15, lineHeight: 21 },
});
