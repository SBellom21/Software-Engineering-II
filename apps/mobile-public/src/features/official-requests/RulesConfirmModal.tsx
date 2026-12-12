import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '../../components/Button';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Icon } from '../../components/Icon';
import { colors } from '../../theme/colors';
import {
  getRequestErrorMessage,
  isSessionExpired,
  OfficialRequest,
  RulesProperty,
  sendOfficialRequest,
} from './official-requests-api';
import { RuleIcon } from './RuleIcon';
import { describeRule, propertyTitle, sortRules } from './rules';

interface RulesConfirmModalProps {
  /** null = cerrado. */
  property: RulesProperty | null;
  onClose: () => void;
  /** Se llama al tocar "Listo" después de enviar. Aquí se puede abrir el chat (R2). */
  onSent: (request: OfficialRequest) => void;
  /** La sesión venció: quien abre el modal decide a dónde llevar al usuario. */
  onSessionExpired?: () => void;
}

/**
 * BR-09 / BR-40: modal obligatorio para leer y confirmar las reglas del inmueble
 * antes de enviar la Solicitud Oficial (mockup 07). Sin confirmar, no se puede enviar.
 */
export function RulesConfirmModal({
  property,
  onClose,
  onSent,
  onSessionExpired,
}: RulesConfirmModalProps) {
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<OfficialRequest | null>(null);
  // Evita enviar dos veces si se toca el botón muy rápido, antes de que se deshabilite.
  const sending = useRef(false);

  // Cada vez que se abre para un inmueble, empieza sin confirmar.
  useEffect(() => {
    setConfirmed(false);
    setError(null);
    setSent(null);
    setLoading(false);
  }, [property?.id]);

  const close = () => {
    if (!loading) onClose();
  };

  const send = async () => {
    if (!property || !confirmed || sending.current) return;
    sending.current = true;
    setLoading(true);
    setError(null);
    try {
      setSent(await sendOfficialRequest(property.id));
    } catch (cause) {
      setError(getRequestErrorMessage(cause));
      if (isSessionExpired(cause)) onSessionExpired?.();
    } finally {
      sending.current = false;
      setLoading(false);
    }
  };

  const rules = property ? sortRules(property.rules).map(describeRule) : [];

  return (
    <Modal visible={property !== null} transparent animationType="slide" onRequestClose={close}>
      <View style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar"
          style={styles.backdropTouch}
          onPress={close}
        />
        <View style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.handle} />
          {sent ? (
            <View style={styles.success}>
              <View style={styles.successIcon}>
                <Icon name="check" color={colors.onPrimary} size={30} strokeWidth={3} />
              </View>
              <Text accessibilityRole="header" style={styles.title}>
                ¡Solicitud enviada!
              </Text>
              <Text style={styles.successText}>
                El arrendador la verá en su bandeja con tu puntaje y que confirmaste las reglas.
              </Text>
              <Button title="Listo" onPress={() => onSent(sent)} />
            </View>
          ) : (
            <>
              <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
                <Text accessibilityRole="header" style={styles.title}>
                  Reglas del inmueble
                </Text>
                {property && <Text style={styles.subtitle}>{propertyTitle(property)}</Text>}
                <Text style={styles.intro}>
                  Léelas antes de enviar tu solicitud oficial. El arrendador verá que las
                  confirmaste.
                </Text>

                <View style={styles.card}>
                  {rules.length === 0 ? (
                    <Text style={styles.ruleText}>Este inmueble no tiene reglas especiales.</Text>
                  ) : (
                    rules.map((rule, index) => (
                      <View key={index} style={styles.rule}>
                        <RuleIcon kind={rule.kind} />
                        <Text style={styles.ruleText}>{rule.text}</Text>
                      </View>
                    ))
                  )}
                  <View style={styles.divider} />
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityLabel={
                      rules.length > 0
                        ? 'Confirmo que cumplo estas reglas'
                        : 'Confirmo que leí las condiciones del inmueble'
                    }
                    aria-checked={confirmed}
                    aria-disabled={loading}
                    disabled={loading}
                    onPress={() => {
                      setConfirmed(!confirmed);
                      setError(null);
                    }}
                    style={styles.confirm}
                  >
                    <View style={[styles.checkbox, confirmed && styles.checkboxOn]}>
                      {confirmed && (
                        <Icon name="check" color={colors.onPrimary} size={16} strokeWidth={3} />
                      )}
                    </View>
                    <Text style={styles.confirmText}>
                      {rules.length > 0
                        ? 'Confirmo que cumplo estas reglas'
                        : 'Confirmo que leí las condiciones del inmueble'}
                    </Text>
                  </Pressable>
                </View>
              </ScrollView>

              <View style={styles.footer}>
                <ErrorBanner message={error} />
                {!confirmed && (
                  <Text style={styles.help}>Marca la casilla para poder enviar la solicitud.</Text>
                )}
                <Button
                  title="Enviar solicitud oficial"
                  disabled={!confirmed}
                  loading={loading}
                  onPress={() => void send()}
                />
                <Button title="Cancelar" variant="link" disabled={loading} onPress={close} />
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(20, 35, 31, 0.45)' },
  backdropTouch: { ...StyleSheet.absoluteFillObject },
  sheet: {
    maxHeight: '90%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: colors.background,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    marginTop: 10,
    borderRadius: 3,
    backgroundColor: colors.border,
  },
  scroll: { flexGrow: 0 },
  content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  title: { fontSize: 22, fontWeight: '800', color: colors.text },
  subtitle: { marginTop: 4, fontSize: 15, fontWeight: '600', color: colors.primary },
  intro: { marginTop: 10, fontSize: 15, lineHeight: 22, color: colors.textMuted },
  card: {
    marginTop: 18,
    padding: 18,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7 },
  ruleText: { flex: 1, fontSize: 16, color: colors.text },
  divider: { height: 1, marginVertical: 12, backgroundColor: colors.border },
  confirm: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.inputBorder,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  checkboxOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  confirmText: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.text },
  footer: {
    gap: 8,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 24,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  help: { fontSize: 14, textAlign: 'center', color: colors.textMuted },
  success: { alignItems: 'stretch', gap: 14, padding: 24, paddingBottom: 32 },
  successIcon: {
    alignSelf: 'center',
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  successText: { fontSize: 16, lineHeight: 23, textAlign: 'center', color: colors.textMuted },
});
