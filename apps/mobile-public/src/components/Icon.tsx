import { StyleSheet, View, ViewStyle } from 'react-native';

export type IconName = 'search' | 'house' | 'houseSimple' | 'check' | 'chevronRight';

interface IconProps {
  name: IconName;
  color: string;
  size?: number;
  /** Grosor de línea en la cuadrícula de 24×24. */
  strokeWidth?: number;
}

/** Medidas en una cuadrícula de 24×24, como los íconos de línea de los mockups. */
type Part = ViewStyle & { left: number; top: number; width: number; height: number };

const roof = (S: number, left: number, angle: string): Part => ({
  left,
  top: 6.5 - S / 2,
  width: 12.4,
  height: S,
  borderRadius: S / 2,
  transform: [{ rotate: angle }],
});

/** Mitad de un trazo en "V" que gira alrededor del centro del ícono. */
const stroke = (S: number, left: number, top: number, width: number, angle: string): Part => ({
  left,
  top: top + 1 - S / 2,
  width,
  height: S,
  borderRadius: S / 2,
  transform: [{ rotate: angle }],
});

const houseBody = (S: number): Part[] => [
  roof(S, 1.3, '-37.9deg'),
  roof(S, 10.3, '37.9deg'),
  {
    left: 3,
    top: 9,
    width: 18,
    height: 12,
    borderWidth: S,
    borderTopWidth: 0,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
  },
];

const PARTS: Record<IconName, (S: number) => Part[]> = {
  search: (S) => [
    { left: 3, top: 3, width: 16, height: 16, borderRadius: 8, borderWidth: S },
    stroke(S, 15.2, 17.1, 7.2, '45deg'),
  ],
  houseSimple: houseBody,
  house: (S) => [
    ...houseBody(S),
    {
      left: 9,
      top: 13,
      width: 6,
      height: 8,
      borderWidth: S,
      borderBottomWidth: 0,
      borderTopLeftRadius: 1,
      borderTopRightRadius: 1,
    },
  ],
  check: (S) => [stroke(S, 3.6, 13.3, 7.6, '45deg'), stroke(S, 7.6, 10.6, 13.6, '-45deg')],
  chevronRight: (S) => [stroke(S, 7.7, 8.4, 8.6, '45deg'), stroke(S, 7.7, 13.6, 8.6, '-45deg')],
};

const BORDERED = ['borderWidth', 'borderTopWidth', 'borderBottomWidth'];

/** Íconos de línea dibujados con Views, para no agregar librerías al proyecto. Son decorativos. */
export function Icon({ name, color, size = 24, strokeWidth = 2 }: IconProps) {
  const k = size / 24;
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}
    >
      {PARTS[name](strokeWidth).map((part, index) => {
        const scaled = Object.fromEntries(
          Object.entries(part).map(([key, value]) => [
            key,
            typeof value === 'number' ? value * k : value,
          ]),
        ) as ViewStyle;
        const outlined = BORDERED.some((key) => key in part);
        return (
          <View
            key={index}
            style={[
              styles.part,
              scaled,
              outlined ? { borderColor: color } : { backgroundColor: color },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  part: { position: 'absolute' },
});
