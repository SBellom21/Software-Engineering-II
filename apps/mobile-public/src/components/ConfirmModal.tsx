import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from './Button';
import { NeuSurface } from './NeuSurface';
import { colors, font, radius, space } from '../theme';

interface ConfirmModalProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Modal de confirmación propio (React Native `Modal`, funciona en web): sin
 * `window.confirm` ni `Alert`. El tap fuera cierra; las acciones van con
 * botones pill y etiquetas accesibles.
 */
export function ConfirmModal({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      accessibilityViewIsModal
    >
      <View style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar el diálogo"
          onPress={onCancel}
          style={StyleSheet.absoluteFill}
        />
        <NeuSurface variant="raised" radius={radius.lg} style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          <Text style={styles.message}>{message}</Text>
          <View style={styles.actions}>
            <Button label={confirmLabel} onPress={onConfirm} accessibilityHint="Descarta lo que escribiste y sale" />
            <Button label={cancelLabel} variant="secondary" onPress={onCancel} />
          </View>
        </NeuSurface>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.lg,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    padding: space.lg,
    gap: space.md,
  },
  title: {
    fontSize: font.h2,
    fontWeight: font.weights.bold,
    color: colors.text,
  },
  message: {
    fontSize: font.body,
    fontWeight: font.weights.regular,
    color: colors.textMuted,
  },
  actions: {
    gap: space.sm,
  },
});
