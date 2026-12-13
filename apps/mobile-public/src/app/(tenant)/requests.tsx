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
import { ApiProblemError } from '../../services/api-client';
import { fetchTenantRequests, TenantRequestItem } from '../../services/interactions.service';

export default function TenantRequestsScreen() {
  const router = useRouter();
  const [items, setItems] = useState<TenantRequestItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchTenantRequests();
      setItems(res.items);
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'No se pudieron cargar tus chats.';
      Alert.alert('Mis Chats', msg);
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
        <Text style={styles.title}>Mis Chats</Text>
        <Pressable onPress={load}>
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
            <Text style={styles.empty}>
              Aún no tienes chats activos. Envía una solicitud oficial o haz Match en Swipe.
            </Text>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                {item.property.neighborhood} · {item.origin}
              </Text>
              <Text style={styles.cardSub}>
                {item.property.address} · Arrendador: {item.property.landlordName}
              </Text>
              <Text style={styles.price}>${item.property.price.toLocaleString('es-CO')} / mes</Text>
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
  cardSub: { fontSize: 12, color: '#4A5960', marginVertical: 4 },
  price: { fontSize: 14, fontWeight: '700', color: '#B85A2A', marginBottom: 8 },
  chatBtn: {
    backgroundColor: '#18272D',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  chatBtnText: { color: '#F4EFE6', fontWeight: '700', fontSize: 13 },
});
