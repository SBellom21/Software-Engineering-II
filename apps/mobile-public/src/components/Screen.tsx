import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  SafeAreaView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { colors, font, maxContentWidth, space } from '../theme';

/** Desde este ancho (px) el botón principal va en el flujo, no anclado al pie. */
const WIDE_MIN_WIDTH = 768;

interface ScreenProps {
  children: ReactNode;
  /** Título visible y como encabezado accesible de la pantalla. */
  title?: string;
  subtitle?: string;
  scroll?: boolean;
  /** Elemento fijo al pie (p. ej. el botón principal). */
  footer?: ReactNode;
  /** En pantallas >= 768px el footer queda justo debajo del formulario. */
  inlineFooter?: boolean;
}

/**
 * Contenedor común: fondo `bg`, columna centrada de máximo 480px, safe area,
 * teclado (scroll con el teclado) y cabecera accesible.
 */
export function Screen({
  children,
  title,
  subtitle,
  scroll,
  footer,
  inlineFooter,
}: ScreenProps) {
  const { width } = useWindowDimensions();
  const inline = Boolean(inlineFooter) && width >= WIDE_MIN_WIDTH;

  const body = (
    <>
      {title ? (
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
      ) : null}
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      {children}
      {inline && footer ? <View style={styles.footerInline}>{footer}</View> : null}
    </>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {scroll ? (
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
          >
            {body}
          </ScrollView>
        ) : (
          <View style={styles.content}>{body}</View>
        )}
        {!inline && footer ? <View style={styles.footer}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  flex: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    width: '100%',
    maxWidth: maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.lg,
    gap: space.md,
  },
  footer: {
    width: '100%',
    maxWidth: maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.md,
    gap: space.sm,
  },
  footerInline: {
    width: '100%',
    paddingTop: space.xs,
    gap: space.sm,
  },
  title: {
    fontSize: font.title,
    fontWeight: font.weights.bold,
    color: colors.text,
  },
  subtitle: {
    fontSize: font.body,
    fontWeight: font.weights.regular,
    color: colors.textMuted,
  },
});
