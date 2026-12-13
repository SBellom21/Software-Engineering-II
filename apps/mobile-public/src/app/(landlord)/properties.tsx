import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { PropertyStatus, PropertyType } from '@arriendos/api-types';
import { ScoreBadge } from '../../components/ScoreBadge';
import { useAuth } from '../../context/AuthContext';
import { ApiProblemError } from '../../services/api-client';
import {
  deactivateProperty,
  fetchMyProperties,
  PropertyItem,
} from '../../services/properties.service';

export default function LandlordPropertiesScreen() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const [items, setItems] = useState<PropertyItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadProperties = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchMyProperties();
      setItems(res.items);
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'No se pudieron cargar tus inmuebles.';
      Alert.alert('Mis inmuebles', msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProperties();
  }, [loadProperties]);

  const handleDeactivate = async (id: string) => {
    try {
      const updated = await deactivateProperty(id);
      setItems((prev) => prev.map((p) => (p.id === id ? updated : p)));
      Alert.alert('Inmueble desactivado', 'Ya no aparecerá en búsquedas.');
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'No se pudo desactivar.';
      Alert.alert('Error', msg);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    router.replace('/(auth)/role-select');
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>ARRENDADOR · BOGOTÁ D.C.</Text>
          <Text style={styles.title}>{user?.fullName ?? 'Mis inmuebles'}</Text>
        </View>
        <Pressable onPress={handleSignOut} style={styles.logoutBtn}>
          <Text style={styles.logoutText}>Salir</Text>
        </Pressable>
      </View>

      <Pressable
        style={styles.publishBtn}
        onPress={() => router.push('/(landlord)/publish')}
      >
        <Text style={styles.publishBtnText}>+ Publicar inmueble en Bogotá</Text>
      </Pressable>

      <View style={styles.navRow}>
        <Pressable
          style={styles.navBtn}
          onPress={() => router.push('/(landlord)/requests')}
        >
          <Text style={styles.navBtnText}>Solicitudes</Text>
        </Pressable>
        <Pressable
          style={styles.navBtn}
          onPress={() => router.push('/leases')}
        >
          <Text style={styles.navBtnText}>Arriendos</Text>
        </Pressable>
        <Pressable
          style={styles.navBtn}
          onPress={() => router.push('/notifications')}
        >
          <Text style={styles.navBtnText}>Alertas</Text>
        </Pressable>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#18272D" style={{ marginTop: 32 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>
                Publica tu primer apartamento o casa con coordenadas en Bogotá, reglas claras y
                encuesta de calidad.
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              {item.photos.some((p) => Boolean(p.publicUrl)) && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={{ marginBottom: 10 }}
                >
                  {item.photos.map((photo) =>
                    photo.publicUrl ? (
                      <Image
                        key={photo.id}
                        source={{ uri: photo.publicUrl }}
                        style={{
                          width: 240,
                          height: 150,
                          borderRadius: 10,
                          marginRight: 8,
                          backgroundColor: '#E2E8F0',
                        }}
                        resizeMode="cover"
                      />
                    ) : null,
                  )}
                </ScrollView>
              )}
              <Text style={styles.cardTitle}>
                {item.type === PropertyType.APARTMENT ? 'Apartamento' : 'Casa'} · {item.neighborhood}
              </Text>
              <Text style={styles.cardSub}>{item.address}</Text>
              <Text style={styles.price}>${item.price.toLocaleString('es-CO')} / mes</Text>
              <View style={styles.row}>
                <ScoreBadge score={item.priceQualityScore} verified={item.verified} />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Pressable
                    onPress={() =>
                      router.push({ pathname: '/(landlord)/likes', params: { propertyId: item.id } })
                    }
                  >
                    <Text style={{ color: '#18272D', fontSize: 12, fontWeight: '700' }}>
                      Me gusta
                    </Text>
                  </Pressable>
                  {!item.verified && (
                    <Pressable
                      onPress={() =>
                        router.push({ pathname: '/verification', params: { propertyId: item.id } })
                      }
                    >
                      <Text style={{ color: '#B85A2A', fontSize: 12, fontWeight: '700' }}>
                        Verificar
                      </Text>
                    </Pressable>
                  )}
                  {item.status !== PropertyStatus.DEACTIVATED ? (
                    <Pressable
                      style={styles.deactBtn}
                      onPress={() => handleDeactivate(item.id)}
                    >
                      <Text style={styles.deactText}>Desactivar</Text>
                    </Pressable>
                  ) : (
                    <Text style={styles.deactDone}>Desactivado</Text>
                  )}
                </View>
              </View>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4EFE6', paddingHorizontal: 18, paddingTop: 42 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  eyebrow: { fontSize: 11, fontWeight: '700', color: '#B85A2A' },
  title: { fontSize: 22, fontWeight: '800', color: '#18272D' },
  logoutBtn: { backgroundColor: '#18272D', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  logoutText: { color: '#F4EFE6', fontSize: 12, fontWeight: '700' },
  
  publishBtn: {
    backgroundColor: '#B85A2A',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginVertical: 16,
  },
  publishBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },

  navRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  navBtn: {
    flex: 1,
    backgroundColor: '#18272D',
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
  },
  navBtnText: { color: '#F4EFE6', fontSize: 13, fontWeight: '700' },

  emptyBox: {
    backgroundColor: '#FBF8F3',
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 12,
    padding: 18,
  },
  emptyText: { color: '#4A5960', fontSize: 14, textAlign: 'center' },
  card: {
    backgroundColor: '#FBF8F3',
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#18272D' },
  cardSub: { fontSize: 12, color: '#4A5960', marginVertical: 3 },
  price: { fontSize: 14, fontWeight: '700', color: '#B85A2A', marginBottom: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  deactBtn: {
    borderWidth: 1,
    borderColor: '#991B1B',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  deactText: { color: '#991B1B', fontSize: 12, fontWeight: '700' },
  deactDone: { color: '#64748B', fontSize: 12, fontWeight: '700' },
});
