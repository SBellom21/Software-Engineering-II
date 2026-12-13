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
import {
  fetchNotifications,
  markNotificationRead,
  NotificationItem,
} from '../services/interactions.service';

export default function NotificationsScreen() {
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchNotifications();
      setItems(res.items);
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'No se pudieron cargar las alertas.';
      Alert.alert('Notificaciones', msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleMarkRead = async (id: string) => {
    try {
      await markNotificationRead(id);
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    } catch {
      // ignorar error menor
    }
  };

  const unreadCount = items.filter((n) => !n.isRead).length;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.backText}>← Volver</Text>
        </Pressable>
        <Text style={styles.title}>Alertas ({unreadCount} nuevas)</Text>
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
            <Text style={styles.empty}>No tienes notificaciones todavía.</Text>
          }
          renderItem={({ item }) => (
            <Pressable
              style={[styles.card, !item.isRead && styles.cardUnread]}
              onPress={() => !item.isRead && handleMarkRead(item.id)}
            >
              <Text style={styles.type}>{item.type}</Text>
              <Text style={styles.content}>{item.content}</Text>
              <Text style={styles.meta}>
                {new Date(item.createdAt).toLocaleString('es-CO')} ·{' '}
                {item.isRead ? 'Leída' : 'Toca para marcar leída'}
              </Text>
            </Pressable>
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
    marginBottom: 10,
  },
  cardUnread: { borderColor: '#B85A2A', backgroundColor: '#FEF3C7' },
  type: { fontSize: 11, fontWeight: '700', color: '#B85A2A', marginBottom: 4 },
  content: { fontSize: 14, color: '#18272D', marginBottom: 6 },
  meta: { fontSize: 11, color: '#4A5960' },
});
