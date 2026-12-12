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
import { ApiProblemError } from '../services/api-client';
import { fetchMyInteractions, MyInteractionsResponse } from '../services/r5.service';

export default function MyHistoryScreen() {
  const router = useRouter();
  const [data, setData] = useState<MyInteractionsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchMyInteractions();
      setData(res);
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'No se pudo cargar el historial.';
      Alert.alert('Mi Historial', msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.backText}>← Volver</Text>
        </Pressable>
        <Text style={styles.title}>Mi Historial</Text>
        <Pressable onPress={load}>
          <Text style={styles.refreshText}>Actualizar</Text>
        </Pressable>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#18272D" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={data?.actions ?? []}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={
            <Text style={styles.empty}>No tienes interacciones registradas todavía.</Text>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Text style={styles.action}>{item.action}</Text>
              <Text style={styles.meta}>
                Inmueble #{item.propertyId ?? 'N/A'} ·{' '}
                {new Date(item.createdAt).toLocaleString('es-CO')}
              </Text>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4EFE6', paddingHorizontal: 18, paddingTop: 46 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  backText: { color: '#B85A2A', fontWeight: '700', fontSize: 14 },
  title: { fontSize: 18, fontWeight: '800', color: '#18272D' },
  refreshText: { color: '#18272D', fontWeight: '700', fontSize: 13 },
  empty: { textAlign: 'center', color: '#4A5960', marginTop: 40 },
  card: {
    backgroundColor: '#FBF8F3',
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
  },
  action: { fontSize: 14, fontWeight: '800', color: '#18272D' },
  meta: { fontSize: 12, color: '#4A5960', marginTop: 2 },
});
