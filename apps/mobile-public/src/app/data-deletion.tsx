import { useRef, useState } from 'react';
import { router } from 'expo-router';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Button } from '../components/Button';
import { ErrorBanner } from '../components/ErrorBanner';
import { Icon } from '../components/Icon';
import { DangerButton } from '../features/data-deletion/DangerButton';
import {
  DataDeletionRequest,
  formatDeadline,
  getDeletionErrorMessage,
  isSessionExpired,
  REASON_MAX_LENGTH,
  requestDataDeletion,
} from '../features/data-deletion/data-deletion-api';
import { clearSessionTokens } from '../services/token-storage';
import { colors } from '../theme/colors';

const DELETED = [
  'Tus datos personales: nombre, correo y fecha de nacimiento.',
  'Tus fotos y documentos, incluidos los de verificación.',
  'Tus respuestas de la encuesta y tu puntaje.',
];

/** R3 / Ley 1581 (Habeas Data): solicitud de eliminación de datos personales en <= 48 h. */
export default function DataDeletionScreen() {
  const [reason, setReason] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<DataDeletionRequest | null>(null);
  const busy = useRef(false);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const finish = async () => {
    await clearSessionTokens();
    router.replace('/');
  };

  const submit = async () => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setError(null);
    try {
      setDone(await requestDataDeletion(reason));
      setConfirming(false);
    } catch (cause) {
      setConfirming(false);
      setError(getDeletionErrorMessage(cause));
      if (isSessionExpired(cause)) await finish();
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };

  if (done) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.doneBox}>
          <View style={styles.doneIcon}>
            <Icon name="check" color={colors.onPrimary} size={30} strokeWidth={3} />
          </View>
          <Text accessibilityRole="header" style={styles.doneTitle}>
            Solicitud recibida
          </Text>
          <Text style={styles.doneText}>
            Eliminaremos tus datos a más tardar{' '}
            <Text style={styles.bold}>{formatDeadline(done.deadlineAt)}</Text>
            {'\n'}Por seguridad, vamos a cerrar tu sesión.
          </Text>
          <Button title="Entendido" onPress={() => void finish()} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Volver"
          disabled={loading}
          onPress={goBack}
          style={styles.back}
        >
          <View style={styles.flip}>
            <Icon name="chevronRight" color={colors.text} size={24} />
          </View>
        </Pressable>
        <Text accessibilityRole="header" style={styles.headerTitle}>
          Eliminar mis datos
        </Text>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.warning}>
            <Text style={styles.warningTitle}>Esta acción no se puede deshacer</Text>
            <Text style={styles.warningText}>
              Según la Ley 1581 de 2012 puedes pedir que eliminemos tus datos personales. Lo hacemos
              en máximo 48 horas.
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Qué se elimina</Text>
            {DELETED.map((item) => (
              <Text key={item} style={styles.item}>
                • {item}
              </Text>
            ))}
            <Text style={styles.note}>
              Solo se elimina este perfil. Si tienes otro perfil (arrendatario o arrendador) con el
              mismo correo, ese sigue activo.
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Antes de continuar</Text>
            <Text style={styles.item}>
              Si tienes un arriendo activo, primero debes finalizarlo. Mientras tanto no podemos
              eliminar tus datos.
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>¿Por qué te vas? (opcional)</Text>
            <TextInput
              value={reason}
              onChangeText={setReason}
              accessibilityLabel="Motivo (opcional)"
              placeholder="Cuéntanos si quieres"
              placeholderTextColor={colors.textMuted}
              multiline
              maxLength={REASON_MAX_LENGTH}
              editable={!loading}
              style={styles.input}
            />
            <Text style={styles.counter}>
              {reason.length}/{REASON_MAX_LENGTH}
            </Text>
          </View>

          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel="Entiendo que esta acción no se puede deshacer"
            aria-checked={understood}
            aria-disabled={loading}
            disabled={loading}
            onPress={() => {
              setUnderstood(!understood);
              setError(null);
            }}
            style={styles.check}
          >
            <View style={[styles.checkbox, understood && styles.checkboxOn]}>
              {understood && (
                <Icon name="check" color={colors.onPrimary} size={16} strokeWidth={3} />
              )}
            </View>
            <Text style={styles.checkText}>Entiendo que esta acción no se puede deshacer</Text>
          </Pressable>
        </ScrollView>

        <View style={styles.footer}>
          <ErrorBanner message={error} />
          <DangerButton
            title="Solicitar eliminación"
            disabled={!understood}
            onPress={() => setConfirming(true)}
          />
          <Button title="Cancelar" variant="link" disabled={loading} onPress={goBack} />
        </View>
      </KeyboardAvoidingView>

      <Modal
        visible={confirming}
        transparent
        animationType="fade"
        onRequestClose={() => !loading && setConfirming(false)}
      >
        <View style={styles.backdrop}>
          <View style={styles.dialog} accessibilityViewIsModal>
            <Text accessibilityRole="header" style={styles.dialogTitle}>
              ¿Eliminar tus datos?
            </Text>
            <Text style={styles.dialogText}>
              Vamos a eliminar los datos de este perfil y a cerrar tu sesión. No podrás
              recuperarlos.
            </Text>
            <DangerButton
              title="Sí, eliminar mis datos"
              loading={loading}
              onPress={() => void submit()}
            />
            <Button
              title="No, volver"
              variant="secondary"
              disabled={loading}
              onPress={() => setConfirming(false)}
            />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
  },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  flip: { transform: [{ scaleX: -1 }] },
  headerTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  content: { padding: 16, gap: 14, paddingBottom: 24 },
  warning: {
    padding: 18,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#f3c2bd',
    backgroundColor: colors.dangerSoft,
  },
  warningTitle: { fontSize: 16, fontWeight: '800', color: colors.danger },
  warningText: { marginTop: 6, fontSize: 14, lineHeight: 20, color: '#5c1a15' },
  card: {
    padding: 18,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cardTitle: { marginBottom: 8, fontSize: 16, fontWeight: '700', color: colors.text },
  item: { fontSize: 14, lineHeight: 21, color: colors.textMuted },
  note: { marginTop: 10, fontSize: 13, lineHeight: 19, color: colors.text },
  input: {
    minHeight: 84,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    fontSize: 15,
    color: colors.text,
    textAlignVertical: 'top',
  },
  counter: { marginTop: 6, fontSize: 12, textAlign: 'right', color: colors.textMuted },
  check: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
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
  checkboxOn: { borderColor: colors.danger, backgroundColor: colors.danger },
  checkText: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.text },
  footer: {
    gap: 6,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 20,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(20, 35, 31, 0.5)',
  },
  dialog: { gap: 10, padding: 22, borderRadius: 20, backgroundColor: colors.surface },
  dialogTitle: { fontSize: 20, fontWeight: '800', color: colors.text },
  dialogText: { marginBottom: 6, fontSize: 15, lineHeight: 22, color: colors.textMuted },
  doneBox: { flex: 1, justifyContent: 'center', gap: 16, padding: 24 },
  doneIcon: {
    alignSelf: 'center',
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  doneTitle: { fontSize: 24, fontWeight: '800', textAlign: 'center', color: colors.text },
  doneText: { fontSize: 16, lineHeight: 23, textAlign: 'center', color: colors.textMuted },
  bold: { fontWeight: '700', color: colors.text },
});
