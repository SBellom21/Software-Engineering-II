import { useLocalSearchParams, useRouter } from 'expo-router';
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
import { LeaseStatus, PublicRegisterRole } from '@arriendos/api-types';
import { useAuth } from '../context/AuthContext';
import { ApiProblemError } from '../services/api-client';
import {
  confirmLease,
  endLease,
  fetchLeases,
  LeaseItem,
  proposeLease,
  rateLease,
  reportUser,
} from '../services/r5.service';

export default function LeasesScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ officialRequestId?: string }>();
  const reqIdParam = params.officialRequestId ? String(params.officialRequestId) : null;

  const [items, setItems] = useState<LeaseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [ratingTarget, setRatingTarget] = useState<LeaseItem | null>(null);
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchLeases();
      setItems(res.items);
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'No se pudieron cargar los arriendos.';
      Alert.alert('Arriendos', msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handlePropose = async () => {
    if (!reqIdParam) return;
    try {
      const created = await proposeLease({ officialRequestId: reqIdParam, startDate: startDate.trim() });
      setItems((prev) => [created, ...prev]);
      Alert.alert('Propuesta enviada', 'Falta que la otra parte confirme el arriendo.');
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'No se pudo proponer el arriendo.';
      Alert.alert('Arriendo', msg);
    }
  };

  const handleConfirm = async (leaseId: string) => {
    try {
      const updated = await confirmLease(leaseId);
      setItems((prev) => prev.map((l) => (l.id === leaseId ? updated : l)));
      Alert.alert(
        'Confirmado',
        updated.status === LeaseStatus.ACTIVE
          ? '¡Arriendo ACTIVE! El inmueble pasó a OCCUPIED.'
          : 'Confirmación registrada.',
      );
    } catch (err) {
      const msg = err instanceof ApiProblemError ? err.problem.detail : 'Error confirmando.';
      Alert.alert('Error', msg);
    }
  };

  const handleEnd = async (leaseId: string) => {
    try {
      const updated = await endLease(leaseId);
      setItems((prev) => prev.map((l) => (l.id === leaseId ? updated : l)));
      Alert.alert('Arriendo finalizado', 'Ya puedes dejar tu calificación de 1 a 5 estrellas.');
    } catch (err) {
      const msg = err instanceof ApiProblemError ? err.problem.detail : 'Error finalizando.';
      Alert.alert('Error', msg);
    }
  };

  const handleSubmitRating = async () => {
    if (!ratingTarget) return;
    try {
      await rateLease(ratingTarget.id, { stars, comment: comment.trim() || null });
      Alert.alert('Calificación guardada', `Enviaste ${stars} estrella(s).`);
      setRatingTarget(null);
      setComment('');
      void load();
    } catch (err) {
      const msg = err instanceof ApiProblemError ? err.problem.detail : 'No se pudo calificar.';
      Alert.alert('Calificación', msg);
    }
  };

  const handleReportOther = (lease: LeaseItem) => {
    const otherId =
      user?.role === PublicRegisterRole.TENANT ? lease.property.landlordId : lease.tenantId;
    Alert.alert('Reportar usuario', '¿Enviar un reporte por mal comportamiento?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Reportar',
        style: 'destructive',
        onPress: async () => {
          try {
            await reportUser({
              reportedId: otherId,
              reason: `Reporte desde arriendo #${lease.id}`,
            });
            Alert.alert('Reporte enviado', 'El equipo de moderación lo revisará.');
          } catch (err) {
            const msg =
              err instanceof ApiProblemError ? err.problem.detail : 'No se pudo reportar.';
            Alert.alert('Error', msg);
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.backText}>← Volver</Text>
        </Pressable>
        <Text style={styles.title}>Mis Arriendos</Text>
        <Pressable onPress={load}>
          <Text style={styles.refreshText}>Actualizar</Text>
        </Pressable>
      </View>

      {reqIdParam && (
        <View style={styles.proposeBox}>
          <Text style={styles.proposeTitle}>Proponer arriendo (Solicitud #{reqIdParam})</Text>
          <TextInput
            style={styles.input}
            value={startDate}
            onChangeText={setStartDate}
            placeholder="YYYY-MM-DD"
          />
          <Pressable style={styles.proposeBtn} onPress={handlePropose}>
            <Text style={styles.proposeBtnText}>Proponer inicio de arriendo</Text>
          </Pressable>
        </View>
      )}

      {loading ? (
        <ActivityIndicator size="large" color="#18272D" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={<Text style={styles.empty}>No tienes arriendos registrados.</Text>}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                {item.property.neighborhood} · {item.status}
              </Text>
              <Text style={styles.meta}>
                {item.property.address} · Inquilino: {item.tenant.fullName}
              </Text>
              <Text style={styles.meta}>
                Inicio: {item.startDate} {item.endDate ? `· Fin: ${item.endDate}` : ''}
              </Text>
              <Text style={styles.meta}>
                Confirmaciones: Inquilino {item.tenantConfirmed ? '✓' : '○'} | Arrendador{' '}
                {item.landlordConfirmed ? '✓' : '○'}
              </Text>

              <View style={styles.row}>
                {item.status === LeaseStatus.PENDING && (
                  <Pressable style={styles.okBtn} onPress={() => handleConfirm(item.id)}>
                    <Text style={styles.okText}>Confirmar</Text>
                  </Pressable>
                )}
                {item.status === LeaseStatus.ACTIVE && (
                  <Pressable style={styles.endBtn} onPress={() => handleEnd(item.id)}>
                    <Text style={styles.endText}>Finalizar arriendo</Text>
                  </Pressable>
                )}
                {item.status === LeaseStatus.ENDED && (
                  <Pressable style={styles.rateBtn} onPress={() => setRatingTarget(item)}>
                    <Text style={styles.rateText}>Calificar (1-5★)</Text>
                  </Pressable>
                )}
                <Pressable style={styles.repBtn} onPress={() => handleReportOther(item)}>
                  <Text style={styles.repText}>Reportar</Text>
                </Pressable>
              </View>
            </View>
          )}
        />
      )}

      <Modal visible={ratingTarget !== null} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Calificar experiencia</Text>
            <View style={styles.starsRow}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Pressable
                  key={n}
                  style={[styles.starChip, stars === n && styles.starChipActive]}
                  onPress={() => setStars(n)}
                >
                  <Text style={[styles.starText, stars === n && styles.starTextActive]}>
                    {n}★
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              style={styles.input}
              placeholder="Comentario opcional"
              value={comment}
              onChangeText={setComment}
              multiline
            />
            <View style={styles.row}>
              <Pressable style={styles.cancelBtn} onPress={() => setRatingTarget(null)}>
                <Text style={styles.cancelText}>Cancelar</Text>
              </Pressable>
              <Pressable style={styles.okBtn} onPress={handleSubmitRating}>
                <Text style={styles.okText}>Enviar calificación</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4EFE6', paddingHorizontal: 18, paddingTop: 46 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  backText: { color: '#B85A2A', fontWeight: '700', fontSize: 14 },
  title: { fontSize: 18, fontWeight: '800', color: '#18272D' },
  refreshText: { color: '#18272D', fontWeight: '700', fontSize: 13 },
  proposeBox: {
    backgroundColor: '#FBF8F3',
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  proposeTitle: { fontSize: 13, fontWeight: '800', color: '#18272D', marginBottom: 8 },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 8,
    padding: 10,
    marginBottom: 8,
  },
  proposeBtn: { backgroundColor: '#B85A2A', borderRadius: 8, paddingVertical: 10, alignItems: 'center' },
  proposeBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  empty: { textAlign: 'center', color: '#4A5960', marginTop: 40 },
  card: {
    backgroundColor: '#FBF8F3',
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  cardTitle: { fontSize: 16, fontWeight: '800', color: '#18272D' },
  meta: { fontSize: 12, color: '#4A5960', marginTop: 3 },
  row: { flexDirection: 'row', gap: 8, marginTop: 10 },
  okBtn: { flex: 1, backgroundColor: '#166534', borderRadius: 8, paddingVertical: 9, alignItems: 'center' },
  okText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },
  endBtn: { flex: 1, backgroundColor: '#18272D', borderRadius: 8, paddingVertical: 9, alignItems: 'center' },
  endText: { color: '#F4EFE6', fontWeight: '700', fontSize: 12 },
  rateBtn: { flex: 1, backgroundColor: '#B85A2A', borderRadius: 8, paddingVertical: 9, alignItems: 'center' },
  rateText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },
  repBtn: { borderWidth: 1, borderColor: '#991B1B', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9 },
  repText: { color: '#991B1B', fontWeight: '700', fontSize: 12 },
  modalBg: { flex: 1, backgroundColor: 'rgba(24,39,45,0.65)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: '#FBF8F3', borderRadius: 16, padding: 18 },
  modalTitle: { fontSize: 17, fontWeight: '800', color: '#18272D', marginBottom: 10 },
  starsRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  starChip: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  starChipActive: { backgroundColor: '#B85A2A', borderColor: '#B85A2A' },
  starText: { fontWeight: '700', color: '#18272D' },
  starTextActive: { color: '#FFFFFF' },
  cancelBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 8,
    paddingVertical: 9,
    alignItems: 'center',
  },
  cancelText: { color: '#4A5960', fontWeight: '700', fontSize: 12 },
});
