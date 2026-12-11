import type { ReactNode } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { colors, depth, radius as radiusToken } from '../theme';

export type NeuVariant = 'raised' | 'pressed' | 'flat';

interface NeuSurfaceProps extends ViewProps {
  /** raised = extruido; pressed = hundido (inputs, botones pulsados); flat = sin relieve. */
  variant?: NeuVariant;
  radius?: number;
  background?: string;
  /** Borde opcional sobre el borde exterior (p. ej. selección: 2px `secondary`). */
  border?: { width: number; color: string };
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}

/**
 * Superficie neumórfica compartida: React Native admite una sombra por vista,
 * así que la receta son dos vistas anidadas (luz afuera, oscura adentro) con el
 * mismo fondo y radio. Android no tiene sombras de color: `elevation` + borde
 * de 1px `shadowDark` como respaldo. Las pantallas nunca escriben sombras.
 */
export function NeuSurface({
  variant = 'raised',
  radius = radiusToken.md,
  background = colors.surface,
  border,
  style,
  children,
  ...rest
}: NeuSurfaceProps) {
  const d = variant === 'pressed' ? depth.pressed : depth.raised;
  const android = Platform.OS === 'android';

  const outer: ViewStyle = { borderRadius: radius, backgroundColor: background };
  const inner: ViewStyle = { borderRadius: radius, backgroundColor: background };

  if (variant !== 'flat') {
    if (android) {
      outer.elevation = variant === 'pressed' ? 2 : 4;
      inner.borderWidth = 1;
      inner.borderColor = colors.shadowDark;
    } else {
      outer.shadowColor = colors.shadowLight;
      outer.shadowOffset = { width: -d, height: -d };
      outer.shadowOpacity = 1;
      outer.shadowRadius = d;
      inner.shadowColor = colors.shadowDark;
      inner.shadowOffset = { width: d, height: d };
      inner.shadowOpacity = 1;
      inner.shadowRadius = d;
      if (variant === 'pressed') {
        inner.borderWidth = 1;
        inner.borderColor = colors.shadowDark;
      }
    }
  }

  if (border) {
    outer.borderWidth = border.width;
    outer.borderColor = border.color;
  }

  return (
    <View style={[styles.outer, outer]} {...rest}>
      <View style={[styles.inner, inner, style]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    overflow: 'visible',
  },
  inner: {
    overflow: 'visible',
  },
});
