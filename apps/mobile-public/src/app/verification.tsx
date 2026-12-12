import { useCallback, useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Button } from '../components/Button';
import { ErrorBanner } from '../components/ErrorBanner';
import { Icon } from '../components/Icon';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { ShieldIcon } from '../features/verification/ShieldIcon';
import {
  buildMailto,
  createVerificationRequest,
  fetchMe,
  getVerificationErrorMessage,
  isSessionExpired,
  Me,
  problemCode,
  REQUIRED_DOCUMENTS,
  ticketFromProblem,
  VERIFICATION_INBOX,
  VerificationTarget,
} from '../features/verification/verification-api';
import { clearSessionTokens } from '../services/token-storage';
import { colors } from '../theme/colors';

type Status =
  | { kind: 'none' }
  | { kind: 'open'; ticketCode: string; mailtoUrl: string; subject: string; documents: string[] }
  | { kind: 'verified' };

/**
 * R3 / HU-06: "Solicitar verificación" (mockup 14).
 * Arrendatario: verifica su perfil. Arrendador: verifica un inmueble (params propertyId, propertyTitle,
 * verified). La pantalla de "Mis inmuebles" la abre con esos datos.
 */
export default function VerificationScreen() {
  const params = useLocalSearchParams<{
    propertyId?: string;
    propertyTitle?: string;
    verified?: string;
  }>();
  const [me, setMe] = useState<Me | null>(null);
  const [status, setStatus] = useState<Status>({ kind: 'none' });
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const busy = useRef(false);

  const target: VerificationTarget = params.propertyId ? 'PROPERTY' : 'USER';
  const isProperty = target === 'PROPERTY';
  const wrongRole = me !== null && (isProperty ? me.role !== 'LANDLORD' : me.role !== 'TENANT');

  const expire = useCallback(async () => {
    await clearSessionTokens();
    router.replace('/');
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const user = await fetchMe();
      setMe(user);
      const alreadyVerified = isProperty ? params.verified === 'true' : user.verified;
      if (alreadyVerified) setStatus({ kind: 'verified' });
    } catch (cause) {
      setError(getVerificationErrorMessage(cause));
      if (isSessionExpired(cause)) await expire();
    } finally {
      setLoading(false);
    }
  }, [expire, isProperty, params.verified]);

  useEffect(() => {
    void load();
  }, [load]);

  const openMail = async (url: string) => {
    setNotice(null);
    try {
      await Linking.openURL(url);
    } catch {
      setNotice(
        `No encontramos una app de correo. Envía los documentos a ${VERIFICATION_INBOX} con el asunto que ves arriba.`,
      );
    }
  };

  const request = async () => {
    if (busy.current || !me) return;
    busy.current = true;
    setSending(true);
    setError(null);
    try {
      const created = await createVerificationRequest(target, params.propertyId);
      setStatus({
        kind: 'open',
        ticketCode: created.ticketCode,
        mailtoUrl: created.mailto.url,
        subject: created.mailto.subject,
        documents: created.requiredDocuments,
      });
      await openMail(created.mailto.url);
    } catch (cause) {
      const code = problemCode(cause);
      const ticket = ticketFromProblem(cause);
      if (code === 'VERIFICATION_REQUEST_ALREADY_OPEN' && ticket) {
        const mail = buildMailto(ticket, target, me.email);
        setStatus({
          kind: 'open',
          ticketCode: ticket,
          mailtoUrl: mail.url,
          subject: mail.subject,
          documents: REQUIRED_DOCUMENTS[target],
        });
        setNotice(
          `Ya tenías la solicitud ${ticket} abierta. Envía los documentos con ese radicado.`,
        );
      } else if (code === 'VERIFICATION_ALREADY_VERIFIED') {
        setStatus({ kind: 'verified' });
      } else {
        setError(getVerificationErrorMessage(cause));
        if (isSessionExpired(cause)) await expire();
      }
    } finally {
      busy.current = false;
      setSending(false);
    }
  };

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const documents = status.kind === 'open' ? status.documents : REQUIRED_DOCUMENTS[target];

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Volver"
          onPress={goBack}
          style={styles.back}
        >
          <View style={styles.flip}>
            <Icon name="chevronRight" color={colors.text} size={24} />
          </View>
        </Pressable>
        <View style={styles.headerTexts}>
          <Text accessibilityRole="header" style={styles.headerTitle}>
            Solicitar verificación
          </Text>
          {isProperty && params.propertyTitle ? (
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              {params.propertyTitle}
            </Text>
          ) : null}
        </View>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} accessibilityLabel="Cargando" />
        </View>
      ) : (
        <>
          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.hero}>
              <View style={styles.heroIcon}>
                <ShieldIcon color={colors.onPrimary} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.heroTitle}>La verificación es opcional</Text>
                <Text style={styles.heroText}>
                  {isProperty
                    ? 'Los inmuebles verificados muestran una insignia y aparecen primero en las búsquedas.'
                    : 'Los perfiles verificados muestran una insignia y tienen más prioridad en las bandejas de los arrendadores.'}
                </Text>
              </View>
            </View>

            <View style={[styles.card, styles.statusRow]}>
              <Text style={styles.statusLabel}>Estado actual</Text>
              {status.kind === 'verified' ? (
                <VerifiedBadge verified subject={isProperty ? 'property' : 'profile'} />
              ) : status.kind === 'open' ? (
                <View style={[styles.chip, styles.chipOpen]}>
                  <Text style={[styles.chipText, styles.chipOpenText]}>En revisión</Text>
                </View>
              ) : (
                <View style={styles.chip}>
                  <Text style={styles.chipText}>Sin solicitar</Text>
                </View>
              )}
            </View>

            <ErrorBanner message={error} />
            {wrongRole && (
              <ErrorBanner
                message={
                  isProperty
                    ? 'Solo el arrendador puede verificar sus inmuebles.'
                    : 'Los arrendadores verifican cada inmueble desde "Mis inmuebles".'
                }
              />
            )}

            {status.kind === 'verified' ? (
              <View style={styles.card}>
                <Text style={styles.stepTitle}>
                  {isProperty
                    ? '¡Este inmueble ya está verificado!'
                    : '¡Tu perfil ya está verificado!'}
                </Text>
                <Text style={styles.stepText}>
                  La insignia ya aparece en {isProperty ? 'la publicación' : 'tu perfil'}. No tienes
                  que hacer nada más.
                </Text>
              </View>
            ) : (
              <View style={styles.card}>
                <Step number={1} title="Prepara tus documentos">
                  {documents.map((doc) => (
                    <Text key={doc} style={styles.stepText}>
                      • {doc}
                    </Text>
                  ))}
                  <Text style={styles.stepHint}>PDF, JPG o PNG de máximo 15 MB cada uno.</Text>
                </Step>
                <Step number={2} title="Envíalos al equipo de auditoría">
                  <Text style={styles.stepText}>
                    {status.kind === 'open'
                      ? 'Usa este asunto sin cambiarlo y envíalo desde el correo de tu cuenta:'
                      : 'Al tocar el botón te damos un número de radicado y abrimos tu correo con todo listo.'}
                  </Text>
                  {status.kind === 'open' && (
                    <View style={styles.codeBox}>
                      <Text selectable style={styles.codeLabel}>
                        Asunto
                      </Text>
                      <Text selectable style={styles.codeValue}>
                        {status.subject}
                      </Text>
                    </View>
                  )}
                  <View style={styles.codeBox}>
                    <Text selectable style={styles.codeLabel}>
                      Para
                    </Text>
                    <Text selectable style={styles.codeValue}>
                      {VERIFICATION_INBOX}
                    </Text>
                  </View>
                </Step>
                <Step number={3} title="Espera la revisión" last>
                  <Text style={styles.stepText}>
                    El equipo revisa tus documentos. Si los aprueba, la insignia aparece de
                    inmediato.
                  </Text>
                </Step>
              </View>
            )}
            {notice ? (
              <Text accessibilityLiveRegion="polite" style={styles.notice}>
                {notice}
              </Text>
            ) : null}
          </ScrollView>

          <View style={styles.footer}>
            {status.kind === 'none' && (
              <Button
                title="Solicitar y abrir mi correo"
                loading={sending}
                disabled={!me || wrongRole}
                onPress={() => void request()}
              />
            )}
            {status.kind === 'open' && (
              <>
                <Button
                  title="Abrir mi correo otra vez"
                  variant="secondary"
                  onPress={() => void openMail(status.mailtoUrl)}
                />
                <Button title="Ya envié mis documentos" onPress={goBack} />
              </>
            )}
            {status.kind === 'verified' && <Button title="Volver" onPress={goBack} />}
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

function Step({
  number,
  title,
  last = false,
  children,
}: {
  number: number;
  title: string;
  last?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View style={[styles.step, !last && styles.stepGap]}>
      <View style={styles.stepNumber}>
        <Text style={styles.stepNumberText}>{number}</Text>
      </View>
      <View style={styles.flex}>
        <Text style={styles.stepTitle}>{title}</Text>
        {children}
      </View>
    </View>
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
  headerTexts: { flex: 1 },
  headerTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  headerSubtitle: { marginTop: 2, fontSize: 13, color: colors.textMuted },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, gap: 14, paddingBottom: 24 },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 18,
    borderRadius: 18,
    backgroundColor: '#14231f',
  },
  heroIcon: {
    width: 52,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#263a34',
  },
  heroTitle: { fontSize: 16, fontWeight: '800', color: colors.onPrimary },
  heroText: { marginTop: 4, fontSize: 14, lineHeight: 20, color: '#d5ded9' },
  card: {
    padding: 18,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statusLabel: { fontSize: 15, fontWeight: '700', color: colors.text },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: '#edf0ee' },
  chipText: { fontSize: 13, fontWeight: '700', color: colors.text },
  chipOpen: { backgroundColor: '#fdf3d7' },
  chipOpenText: { color: '#6b4a00' },
  step: { flexDirection: 'row', gap: 12 },
  stepGap: { marginBottom: 18 },
  stepNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  stepNumberText: { fontSize: 14, fontWeight: '800', color: colors.onPrimary },
  stepTitle: { fontSize: 16, fontWeight: '700', color: colors.text, marginBottom: 4 },
  stepText: { fontSize: 14, lineHeight: 20, color: colors.textMuted },
  stepHint: { marginTop: 4, fontSize: 13, color: colors.textMuted },
  codeBox: {
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#edf0ee',
  },
  codeLabel: { fontSize: 12, fontWeight: '700', color: colors.textMuted },
  codeValue: { marginTop: 2, fontSize: 14, fontWeight: '700', color: colors.text },
  notice: { fontSize: 14, lineHeight: 20, color: colors.text, textAlign: 'center' },
  footer: {
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 20,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
});
