import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ScoreBadge } from '../../components/ScoreBadge';
import { ApiProblemError } from '../../services/api-client';
import {
  decideLike,
  fetchPropertyLikes,
  LandlordLikeItem,
} from '../../services/swipe.service';

export default function LandlordLikesScreen() {
  const router = useRouter();
  const { propertyId } = useLocalSearchParams<{ propertyId?: string }>();
  const pid = String(propertyId ?? '');

  const [items, setItems] = useState<LandlordLikeItem[]>([]);
  const [propertyLabel, setPropertyLabel] = useState('');
  const [loading, setLoading] = useState(true);

  const loadLikes = useCallback(async () => {
    if (!pid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetchPropertyLikes(pid);
      setPropertyLabel(`${res.property.neighborhood} · ${res.property.address}`);
      setItems(res.items);
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'No se pudieron cargar los Me gusta.';
      Alert.alert('Me gusta recibidos', msg);
    } finally {
      setLoading(false);
    }
  }, [pid]);

  useEffect(() => {
    void loadLikes();
  }, [loadLikes]);

  const handleDecision = async (likeId: string, decision: 'ACCEPT' | 'REJECT') => {
    try {
      const res = await decideLike(likeId, { decision });
      setItems((prev) => prev.filter((item) => item.likeId !== likeId));

      if (res.decision === 'ACCEPTED') {
        Alert.alert('¡Match confirmado!', 'Se creó la solicitud oficial automática (BR-36).', [
          { text: 'Seguir viendo', style: 'cancel' },
          {
            text: 'Abrir chat',
            onPress: () =>
              router.push({ pathname: '/chat/[id]', params: { id: res.officialRequestId } }),
          },
        ]);
      }
    } catch (err) {
      const msg = err instanceof ApiProblemError ? err.problem.detail : 'Error al procesar.';
      Alert.alert('Decisión', msg);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.backText}>← Volver</Text>
        </Pressable>
        <Text style={styles.title}>Me gusta recibidos</Text>
        <Pressable onPress={loadLikes}>
          <Text style={styles.refreshText}>Actualizar</Text>
        </Pressable>
      </View>

      {Boolean(propertyLabel) && <Text style={styles.sub}>{propertyLabel}</Text>}

      {loading ? (
        <ActivityIndicator size="large" color="#18272D" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.likeId}
          ListEmptyComponent={
            <Text style={styles.empty}>No hay Me gusta pendientes para este inmueble.</Text>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{item.tenant.fullName}</Text>
              <View style={styles.row}>
                <ScoreBadge
                  score={item.tenant.profileScore}
                  verified={item.tenant.verified}
                  label="Inquilino"
                />
                <Text style={styles.visText}>Visibilidad: {item.visibilityScore.toFixed(1)}</Text>
              </View>
              <View style={styles.actions}>
                <Pressable
                  style={styles.rejectBtn}
                  onPress={() => void handleDecision(item.likeId, 'REJECT')}
                >
                  <Text style={styles.rejectText}>Rechazar</Text>
                </Pressable>
                <Pressable
                  style={styles.acceptBtn}
                  onPress={() => void handleDecision(item.likeId, 'ACCEPT')}
                >
                  <Text style={styles.acceptText}>Aceptar (Match)</Text>
                </Pressable>
              </View>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4EFE6', paddingHorizontal: 18, paddingTop: 46 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  backText: { color: '#B85A2A', fontWeight: '700', fontSize: 14 },
  title: { fontSize: 18, fontWeight: '800', color: '#18272D' },
  refreshText: { color: '#18272D', fontWeight: '700', fontSize: 13 },
  sub: { fontSize: 12, color: '#4A5960', marginBottom: 14 },
  empty: { textAlign: 'center', color: '#4A5960', marginTop: 40 },
  card: {
    backgroundColor: '#FBF8F3',
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  cardTitle: { fontSize: 16, fontWeight: '800', color: '#18272D', marginBottom: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  visText: { fontSize: 12, color: '#B85A2A', fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  rejectBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#991B1B',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  rejectText: { color: '#991B1B', fontWeight: '700', fontSize: 13 },
  acceptBtn: {
    flex: 1.4,
    backgroundColor: '#166534',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  acceptText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
});
