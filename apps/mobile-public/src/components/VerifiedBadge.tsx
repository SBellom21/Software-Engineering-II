import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { colors } from '../theme/colors';

/** profile: users.verified · property: properties.verified (R3, revisión del administrador). */
export type VerifiedSubject = 'profile' | 'property';

export interface VerifiedBadgeProps {
  verified: boolean;
  subject: VerifiedSubject;
  /** Fondo blanco, para ponerla sobre una foto (mockup 06). */
  onImage?: boolean;
  /** Muestra "No verificado" cuando verified es false (mockup 07). Si no, no muestra nada. */
  showUnverified?: boolean;
  /** Solo el escudo (si está verificado), para listas con poco espacio. Se lee el texto completo. */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

const DARK_GREEN = '#0b5a4b';

const SPOKEN: Record<VerifiedSubject, { yes: string; no: string }> = {
  profile: { yes: 'Perfil verificado', no: 'Perfil no verificado' },
  property: { yes: 'Inmueble verificado', no: 'Inmueble no verificado' },
};

/** Trazo redondeado entre dos puntos (coordenadas dentro del escudo). */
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

// ✓ a la medida del escudo, un poco arriba del centro porque la parte de abajo se angosta.
const CHECK_SHORT = stroke(2.4, 5.4, 4.5, 7.5, 1.7);
const CHECK_LONG = stroke(4.5, 7.5, 8.1, 3.5, 1.7);

/** Escudo con ✓ (mockup 06), dibujado con Views. */
function Shield({ color }: { color: string }) {
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.shield, { borderColor: color }]}
    >
      <View style={[CHECK_SHORT, { backgroundColor: color }]} />
      <View style={[CHECK_LONG, { backgroundColor: color }]} />
    </View>
  );
}

/** Insignia de Verificado (R3, RNF-09): contraste WCAG AA y lectura con TalkBack/VoiceOver. */
export function VerifiedBadge({
  verified,
  subject,
  onImage = false,
  showUnverified = false,
  compact = false,
  style,
}: VerifiedBadgeProps) {
  if (!verified && !showUnverified) return null;
  const label = verified ? SPOKEN[subject].yes : SPOKEN[subject].no;

  if (!verified) {
    return (
      <View
        accessible
        accessibilityRole="text"
        accessibilityLabel={label}
        style={[styles.badge, styles.unverified, style]}
      >
        <Text style={[styles.text, styles.unverifiedText]}>No verificado</Text>
      </View>
    );
  }

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      style={[
        styles.badge,
        onImage ? styles.onImage : styles.verified,
        compact && styles.compact,
        style,
      ]}
    >
      <Shield color={onImage ? colors.primary : DARK_GREEN} />
      {!compact && (
        <Text style={[styles.text, { color: onImage ? colors.primary : DARK_GREEN }]}>
          Verificado
        </Text>
      )}
    </View>
  );
}

// Contraste texto/fondo (WCAG AA exige >= 4.5:1). Sobre foto 6.2:1, verde 7.0:1, no verificado 7.0:1.
const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  onImage: { backgroundColor: colors.surface },
  verified: { backgroundColor: colors.primarySoft },
  unverified: { borderRadius: 8, backgroundColor: '#fbede4' },
  compact: { paddingHorizontal: 6 },
  text: { fontSize: 12, lineHeight: 16, fontWeight: '800' },
  unverifiedText: { color: '#8c3412' },
  shield: {
    width: 14,
    height: 16,
    borderWidth: 1.8,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    borderBottomLeftRadius: 8,
    borderBottomRightRadius: 8,
  },
});
