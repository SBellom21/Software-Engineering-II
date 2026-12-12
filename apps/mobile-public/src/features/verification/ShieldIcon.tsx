import { StyleSheet, View, ViewStyle } from 'react-native';

function stroke(x1: number, y1: number, x2: number, y2: number, width: number): ViewStyle {
  const length = Math.hypot(x2 - x1, y2 - y1) + width;
  return {
    position: 'absolute',
    left: (x1 + x2) / 2 - length / 2,
    top: (y1 + y2) / 2 - width / 2,
    width: length,
    height: width,
    borderRadius: width / 2,
    transform: [{ rotate: `${Math.atan2(y2 - y1, x2 - x1)}rad` }],
  };
}

const SHORT = stroke(4.2, 9.2, 7.6, 12.6, 2.4);
const LONG = stroke(7.6, 12.6, 13.4, 6.2, 2.4);

/** Escudo con ✓ grande, para la tarjeta "La verificación es opcional" (mockup 14). */
export function ShieldIcon({ color }: { color: string }) {
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.shield, { borderColor: color }]}
    >
      <View style={[SHORT, { backgroundColor: color }]} />
      <View style={[LONG, { backgroundColor: color }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  shield: {
    width: 22,
    height: 25,
    borderWidth: 2.4,
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
    borderBottomLeftRadius: 13,
    borderBottomRightRadius: 13,
  },
});
