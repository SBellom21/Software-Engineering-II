import { StyleSheet, Text, View } from 'react-native';

/** Flecha de enviar (triángulo), dibujada con bordes. */
export function SendIcon({ color }: { color: string }) {
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.send}>
      <View style={[styles.triangle, { borderLeftColor: color }]} />
    </View>
  );
}

/** Triángulo de advertencia con "!" del aviso legal. */
export function WarningIcon({ color }: { color: string }) {
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.warning}>
      <View style={[styles.warningTriangle, { borderBottomColor: color }]} />
      <Text style={styles.bang}>!</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  send: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
  triangle: {
    marginLeft: 4,
    width: 0,
    height: 0,
    borderTopWidth: 9,
    borderBottomWidth: 9,
    borderLeftWidth: 16,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
  },
  warning: { width: 22, height: 20, alignItems: 'center' },
  warningTriangle: {
    position: 'absolute',
    width: 0,
    height: 0,
    borderLeftWidth: 11,
    borderRightWidth: 11,
    borderBottomWidth: 19,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  bang: { marginTop: 4, fontSize: 12, lineHeight: 14, fontWeight: '900', color: '#ffffff' },
});
