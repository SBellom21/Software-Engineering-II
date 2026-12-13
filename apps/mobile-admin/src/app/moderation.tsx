import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AdminProblemError,
  AdminReportItem,
  fetchAdminReports,
  moderateUserAccount,
} from '../services/admin-api';

export default function AdminModerationScreen() {
  const router = useRouter();
  const [items, setItems] = useState<AdminReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [target, setTarget] = useState<AdminReportItem | null>(null);
  const [status, setStatus] = useState<'SUSPENDED' | 'BLOCKED' | 'ACTIVE'>('SUSPENDED');
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminReports();
      setItems(res.items);
    } catch (err) {
      const msg = err instanceof AdminProblemError ? err.problem.detail : 'Error cargando reportes.';
      Alert.alert('Moderación', msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleModerate = async () => {
    if (!target || reason.trim().length < 5) {
      Alert.alert('Motivo requerido', 'Escribe al menos 5 caracteres.');
      return;
    }
    try {
      await moderateUserAccount(target.reported.id, {
        status,
        reason: reason.trim(),
      });
      Alert.alert('Cuenta moderada', `${target.reported.fullName} pasó a ${status}.`);
      setTarget(null);
      setReason('');
      void load();
    } catch (err) {
      const msg = err instanceof AdminProblemError ? err.problem.detail : 'Error moderando.';
      Alert.alert('Error', msg);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.back}>← Cola KYC</Text>
        </Pressable>
        <Text style={styles.title}>Moderación ({items.length})</Text>
        <Pressable onPress={load}>
          <Text style={styles.back}>Actualizar</Text>
        </Pressable>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#E68A56" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={<Text style={styles.empty}>No hay reportes registrados.</Text>}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Text style={styles.reported}>
                {item.reported.fullName} ({item.reported.role}) · {item.reported.status}
              </Text>
              <Text style={styles.meta}>
                Reportado por: {item.reporter.fullName} · Estado: {item.status}
              </Text>
              <Text style={styles.reason}>Motivo: {item.reason}</Text>
              <Pressable style={styles.btn} onPress={() => setTarget(item)}>
                <Text style={styles.btnText}>Moderar cuenta</Text>
              </Pressable>
            </View>
          )}
        />
      )}

      <Modal visible={target !== null} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Moderar a {target?.reported.fullName}</Text>
            <View style={styles.row}>
              {(['SUSPENDED', 'BLOCKED', 'ACTIVE'] as const).map((st) => (
                <Pressable
                  key={st}
                  style={[styles.chip, status === st && styles.chipActive]}
                  onPress={() => setStatus(st)}
                >
                  <Text style={styles.chipText}>{st}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              style={styles.input}
              placeholder="Motivo obligatorio (mín. 5 chars)"
              placeholderTextColor="#94A3B8"
              value={reason}
              onChangeText={setReason}
              multiline
            />
            <View style={styles.row}>
              <Pressable style={styles.cancelBtn} onPress={() => setTarget(null)}>
                <Text style={styles.cancelText}>Cancelar</Text>
              </Pressable>
              <Pressable style={styles.btn} onPress={handleModerate}>
                <Text style={styles.btnText}>Aplicar (BR-21)</Text>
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
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  back: { color: '#E68A56', fontWeight: '700' },
  title: { fontSize: 18, fontWeight: '800', color: '#F8FAFC' },
  empty: { color: '#94A3B8', textAlign: 'center', marginTop: 40 },
  card: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  reported: { fontSize: 15, fontWeight: '800', color: '#E68A56' },
  meta: { fontSize: 12, color: '#CBD5E1', marginTop: 3 },
  reason: { fontSize: 13, color: '#F8FAFC', marginVertical: 8 },
  btn: { backgroundColor: '#DC2626', borderRadius: 8, paddingVertical: 10, alignItems: 'center', flex: 1 },
  btnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: '#1E293B', borderRadius: 14, padding: 18 },
  modalTitle: { color: '#F8FAFC', fontSize: 16, fontWeight: '800', marginBottom: 10 },
  row: { flexDirection: 'row', gap: 8, marginTop: 10 },
  chip: { flex: 1, borderWidth: 1, borderColor: '#475569', borderRadius: 8, paddingVertical: 8, alignItems: 'center' },
  chipActive: { backgroundColor: '#E68A56', borderColor: '#E68A56' },
  chipText: { color: '#F8FAFC', fontSize: 11, fontWeight: '700' },
  input: {
    backgroundColor: '#0F172A',
    color: '#F8FAFC',
    borderRadius: 8,
    padding: 10,
    minHeight: 70,
    marginTop: 10,
  },
  cancelBtn: { flex: 1, borderWidth: 1, borderColor: '#475569', borderRadius: 8, paddingVertical: 10, alignItems: 'center' },
  cancelText: { color: '#CBD5E1', fontWeight: '700' },
});
