import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../../theme/colors';

interface ScoreRingProps {
  score: number;
  label: string;
  size?: number;
  thickness?: number;
}

/**
 * Anillo de progreso del puntaje (mockup 04), hecho con Views para no agregar librerías.
 * Cada mitad es un círculo con dos bordes de color que se gira dentro de una caja recortada.
 */
export function ScoreRing({ score, label, size = 180, thickness = 14 }: ScoreRingProps) {
  const value = Math.round(Math.min(100, Math.max(0, score)));
  const turn = (value / 100) * 360;
  const rightAngle = -135 + Math.min(turn, 180);
  const leftAngle = 45 + Math.max(turn - 180, 0);

  const circle = {
    width: size,
    height: size,
    borderRadius: size / 2,
    borderWidth: thickness,
  };
  const arc = (angle: number, offset: number) => (
    <View style={[styles.half, { width: size / 2, height: size, left: offset ? size / 2 : 0 }]}>
      <View
        style={[styles.arc, circle, { left: -offset, transform: [{ rotate: `${angle}deg` }] }]}
      />
    </View>
  );

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={`Puntaje del perfil: ${value} de 100. ${label}`}
      style={{ width: size, height: size }}
    >
      <View style={[styles.track, circle]} />
      {arc(rightAngle, size / 2)}
      {value > 50 && arc(leftAngle, 0)}
      <View style={styles.center}>
        <Text style={[styles.value, { fontSize: size * 0.27 }]}>{value}%</Text>
        <Text style={styles.label}>{label}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: { position: 'absolute', borderColor: '#e3e7e5' },
  half: { position: 'absolute', top: 0, overflow: 'hidden' },
  arc: {
    position: 'absolute',
    top: 0,
    borderColor: 'transparent',
    borderTopColor: colors.primary,
    borderRightColor: colors.primary,
  },
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  value: { fontWeight: '800', color: colors.text },
  label: { marginTop: 2, fontSize: 14, fontWeight: '700', color: colors.primary },
});
