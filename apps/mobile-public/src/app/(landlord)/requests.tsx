import { useRouter } from 'expo-router';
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
  fetchLandlordInbox,
  LandlordInboxItem,
} from '../../services/interactions.service';

export default function LandlordRequestsScreen() {
  const router = useRouter();
  const [items, setItems] = useState<LandlordInboxItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadInbox = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchLandlordInbox();
      setItems(res.items);
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'No se pudieron cargar las solicitudes.';
      Alert.alert('Solicitudes', msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.backText}>← Volver</Text>
        </Pressable>
        <Text style={styles.title}>Solicitudes recibidas</Text>
        <Pressable onPress={loadInbox}>
          <Text style={styles.refreshText}>Actualizar</Text>
        </Pressable>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#18272D" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={
            <Text style={styles.empty}>Aún no tienes solicitudes oficiales activas.</Text>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{item.tenant.fullName}</Text>
              <Text style={styles.cardSub}>
                Inmueble: {item.property.neighborhood} · {item.property.address}
              </Text>
              <View style={styles.row}>
                <ScoreBadge
                  score={item.tenant.profileScore}
                  verified={item.tenant.verified}
                  label="Inquilino"
                />
                <Text style={styles.visText}>Visibilidad: {item.visibilityScore.toFixed(1)}</Text>
              </View>
              <Text style={styles.starsText}>
                Estrellas:{' '}
                {item.tenant.avgStars !== null
                  ? `${item.tenant.avgStars.toFixed(1)} (${item.tenant.ratingsCount})`
                  : 'Sin calificaciones (ranking usa 5.0)'}
              </Text>
              <Pressable
                style={styles.chatBtn}
                onPress={() => router.push({ pathname: '/chat/[id]', params: { id: item.id } })}
              >
                <Text style={styles.chatBtnText}>Abrir chat</Text>
              </Pressable>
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
    marginBottom: 16,
  },
  backText: { color: '#B85A2A', fontWeight: '700', fontSize: 14 },
  title: { fontSize: 18, fontWeight: '800', color: '#18272D' },
  refreshText: { color: '#18272D', fontWeight: '700', fontSize: 13 },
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
  cardSub: { fontSize: 12, color: '#4A5960', marginTop: 3, marginBottom: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  visText: { fontSize: 12, color: '#B85A2A', fontWeight: '700' },
  starsText: { fontSize: 12, color: '#4A5960', marginTop: 6 },
  chatBtn: {
    marginTop: 10,
    backgroundColor: '#18272D',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  chatBtnText: { color: '#F4EFE6', fontWeight: '700', fontSize: 13 },
});
