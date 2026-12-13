import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AdminProblemError,
  AdminQueueItem,
  fetchVerificationQueue,
  getDocumentSignedUrl,
  reauthorizeGmail,
  reviewVerification,
  setAdminToken,
} from '../services/admin-api';

export default function AdminQueueScreen() {
  const router = useRouter();
  const [items, setItems] = useState<AdminQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [rejectTarget, setRejectTarget] = useState<AdminQueueItem | null>(null);
  const [reason, setReason] = useState('');
  const [gmailModal, setGmailModal] = useState(false);
  const [gmailRefreshToken, setGmailRefreshToken] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchVerificationQueue();
      setItems(res.items);
    } catch (err) {
      const msg = err instanceof AdminProblemError ? err.problem.detail : 'Sesión expirada.';
      Alert.alert('Cola KYC', msg);
      if (err instanceof AdminProblemError && err.problem.status === 401) {
        setAdminToken(null);
        router.replace('/');
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleOpenDoc = async (requestId: string, docId: string) => {
    try {
      const res = await getDocumentSignedUrl(requestId, docId);
      await Linking.openURL(res.url);
    } catch (err) {
      const msg = err instanceof AdminProblemError ? err.problem.detail : 'No se pudo abrir.';
      Alert.alert('Documento', msg);
    }
  };

  const handleApprove = (item: AdminQueueItem) => {
    Alert.alert('Confirmar aprobación', `¿Aprobar ${item.ticketCode}?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Aprobar',
        onPress: async () => {
          try {
            await reviewVerification(item.id, { decision: 'APPROVED' });
            setItems((prev) => prev.filter((x) => x.id !== item.id));
          } catch (err) {
            const msg = err instanceof AdminProblemError ? err.problem.detail : 'Error aprobando.';
            Alert.alert('Error', msg);
          }
        },
      },
    ]);
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget || reason.trim().length < 5) {
      Alert.alert('Motivo requerido', 'Escribe al menos 5 caracteres.');
      return;
    }
    try {
      await reviewVerification(rejectTarget.id, {
        decision: 'REJECTED',
        rejectionReason: reason.trim(),
      });
      setItems((prev) => prev.filter((x) => x.id !== rejectTarget.id));
      setRejectTarget(null);
      setReason('');
    } catch (err) {
      const msg = err instanceof AdminProblemError ? err.problem.detail : 'Error rechazando.';
      Alert.alert('Error', msg);
    }
  };

  const handleReauthorizeGmail = async () => {
    if (gmailRefreshToken.trim().length < 10) {
      Alert.alert('Token inválido', 'Pega el nuevo Refresh Token de Gmail.');
      return;
    }
    try {
      const res = await reauthorizeGmail({ refreshToken: gmailRefreshToken.trim() });
      Alert.alert('Gmail reconectado', `Actualizado: ${res.authorizedAt}`);
      setGmailModal(false);
      setGmailRefreshToken('');
    } catch (err) {
      const msg = err instanceof AdminProblemError ? err.problem.detail : 'Error reconectando.';
      Alert.alert('Gmail', msg);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Cola KYC ({items.length})</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable onPress={() => setGmailModal(true)}>
            <Text style={styles.action}>Gmail</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/moderation')}>
            <Text style={styles.action}>Moderación</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/weights')}>
            <Text style={styles.action}>Pesos</Text>
          </Pressable>
          <Pressable onPress={load}>
            <Text style={styles.action}>↻</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setAdminToken(null);
              router.replace('/');
            }}
          >
            <Text style={styles.logout}>Salir</Text>
          </Pressable>
        </View>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#E68A56" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={
            <Text style={styles.empty}>No hay solicitudes pendientes en cola.</Text>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Text style={styles.ticket}>
                {item.ticketCode} · {item.target}
              </Text>
              <Text style={styles.meta}>
                Solicitante: {item.requester.fullName} ({item.requester.email})
              </Text>
              {item.property && (
                <Text style={styles.meta}>
                  Inmueble: {item.property.neighborhood} · {item.property.address}
                </Text>
              )}

              {item.documents.map((doc) => (
                <Pressable
                  key={doc.id}
                  style={styles.docBtn}
                  onPress={() => handleOpenDoc(item.id, doc.id)}
                >
                  <Text style={styles.docText}>Ver documento (URL 60s): {doc.fileName}</Text>
                </Pressable>
              ))}

              <View style={styles.row}>
                <Pressable style={styles.approveBtn} onPress={() => handleApprove(item)}>
                  <Text style={styles.approveText}>Aprobar</Text>
                </Pressable>
                <Pressable style={styles.rejectBtn} onPress={() => setRejectTarget(item)}>
                  <Text style={styles.rejectText}>Rechazar</Text>
                </Pressable>
              </View>
            </View>
          )}
        />
      )}

      <Modal visible={rejectTarget !== null} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Rechazar {rejectTarget?.ticketCode}</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Motivo del rechazo (mín. 5 chars)"
              placeholderTextColor="#94A3B8"
              value={reason}
              onChangeText={setReason}
              multiline
            />
            <View style={styles.row}>
              <Pressable style={styles.cancelBtn} onPress={() => setRejectTarget(null)}>
                <Text style={styles.cancelText}>Cancelar</Text>
              </Pressable>
              <Pressable style={styles.rejectBtn} onPress={handleConfirmReject}>
                <Text style={styles.rejectText}>Confirmar rechazo</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={gmailModal} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Reconectar buzón Gmail</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Nuevo GMAIL_REFRESH_TOKEN (1//...)"
              placeholderTextColor="#94A3B8"
              value={gmailRefreshToken}
              onChangeText={setGmailRefreshToken}
              multiline
            />
            <View style={styles.row}>
              <Pressable style={styles.cancelBtn} onPress={() => setGmailModal(false)}>
                <Text style={styles.cancelText}>Cancelar</Text>
              </Pressable>
              <Pressable style={styles.approveBtn} onPress={handleReauthorizeGmail}>
                <Text style={styles.approveText}>Guardar token</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0F172A', paddingHorizontal: 18, paddingTop: 48 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: { fontSize: 20, fontWeight: '800', color: '#F8FAFC' },
  action: { color: '#E68A56', fontWeight: '700' },
  logout: { color: '#94A3B8', fontWeight: '700' },
  empty: { color: '#94A3B8', textAlign: 'center', marginTop: 40 },
  card: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  ticket: { fontSize: 16, fontWeight: '800', color: '#E68A56' },
  meta: { fontSize: 12, color: '#CBD5E1', marginTop: 3 },
  docBtn: {
    backgroundColor: '#0F172A',
    borderRadius: 8,
    padding: 10,
    marginTop: 8,
  },
  docText: { color: '#38BDF8', fontSize: 12, fontWeight: '600' },
  row: { flexDirection: 'row', gap: 10, marginTop: 12 },
  approveBtn: {
    flex: 1,
    backgroundColor: '#16A34A',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  approveText: { color: '#FFFFFF', fontWeight: '700' },
  rejectBtn: {
    flex: 1,
    backgroundColor: '#DC2626',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  rejectText: { color: '#FFFFFF', fontWeight: '700' },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: '#1E293B', borderRadius: 14, padding: 18 },
  modalTitle: { color: '#F8FAFC', fontSize: 16, fontWeight: '800', marginBottom: 10 },
  modalInput: {
    backgroundColor: '#0F172A',
    color: '#F8FAFC',
    borderRadius: 8,
    padding: 10,
    minHeight: 70,
  },
  cancelBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#475569',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  cancelText: { color: '#CBD5E1', fontWeight: '700' },
});
