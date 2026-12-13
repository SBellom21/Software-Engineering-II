import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PropertyType } from '@arriendos/api-types';
import { ScoreBadge } from '../../components/ScoreBadge';
import { useAuth } from '../../context/AuthContext';
import { ApiProblemError } from '../../services/api-client';
import { createOfficialRequest } from '../../services/interactions.service';
import { PropertySearchItem, searchProperties } from '../../services/properties.service';

export default function TenantSearchScreen() {
  const router = useRouter();
  const { user, signOut } = useAuth();

  const [type, setType] = useState<PropertyType | undefined>(undefined);
  const [maxPrice, setMaxPrice] = useState('');
  const [bedrooms, setBedrooms] = useState('');
  const [items, setItems] = useState<PropertySearchItem[]>([]);
  const [loading, setLoading] = useState(false);

  const [selectedProperty, setSelectedProperty] = useState<PropertySearchItem | null>(null);
  const [sendingRequest, setSendingRequest] = useState(false);

  const runSearch = useCallback(async () => {
    setLoading(true);
    try {
      const res = await searchProperties({
        type,
        maxPrice: maxPrice ? Number(maxPrice) : undefined,
        bedrooms: bedrooms ? Number(bedrooms) : undefined,
        limit: 20,
      });
      setItems(res.items);
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'Error consultando inmuebles.';
      Alert.alert('Búsqueda', msg);
    } finally {
      setLoading(false);
    }
  }, [type, maxPrice, bedrooms]);

  useEffect(() => {
    void runSearch();
  }, [runSearch]);

  const handleConfirmRulesAndSend = async () => {
    if (!selectedProperty || sendingRequest) return;
    setSendingRequest(true);
    try {
      const created = await createOfficialRequest({
        propertyId: selectedProperty.id,
        rulesConfirmed: true,
      });
      setSelectedProperty(null);
      router.push({ pathname: '/chat/[id]', params: { id: created.id } });
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'No se pudo enviar la solicitud.';
      Alert.alert('Solicitud oficial', msg);
    } finally {
      setSendingRequest(false);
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
          <Text style={styles.eyebrow}>INQUILINO · BOGOTÁ D.C.</Text>
          <Text style={styles.title}>Inmuebles disponibles</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable onPress={() => router.push('/notifications')} style={styles.alertBtn}>
            <Text style={styles.alertText}>Alertas</Text>
          </Pressable>
          <Pressable onPress={handleSignOut} style={styles.logoutBtn}>
            <Text style={styles.logoutText}>Salir</Text>
          </Pressable>
        </View>
      </View>

      {user && (
        <View style={styles.myScore}>
          <ScoreBadge score={user.profileScore} verified={user.verified} label="Tu perfil" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 6 }}>
            <Pressable onPress={() => router.push('/(tenant)/swipe')}>
              <Text style={{ color: '#18272D', fontWeight: '800', fontSize: 13 }}>
                Modo Swipe
              </Text>
            </Pressable>
            <Pressable onPress={() => router.push('/(tenant)/requests')}>
              <Text style={{ color: '#B85A2A', fontWeight: '800', fontSize: 13 }}>
                Mis Chats
              </Text>
            </Pressable>
            <Pressable onPress={() => router.push('/leases')}>
              <Text style={{ color: '#166534', fontWeight: '700', fontSize: 13 }}>
                Arriendos
              </Text>
            </Pressable>
            <Pressable onPress={() => router.push('/history')}>
              <Text style={{ color: '#18272D', fontWeight: '700', fontSize: 13 }}>
                Historial
              </Text>
            </Pressable>
            <Pressable onPress={() => router.push('/verification')}>
              <Text style={{ color: '#B85A2A', fontWeight: '700', fontSize: 13 }}>
                Verificar
              </Text>
            </Pressable>
            <Pressable onPress={() => router.push('/privacy')}>
              <Text style={{ color: '#4A5960', fontWeight: '700', fontSize: 13 }}>
                Mis datos
              </Text>
            </Pressable>
          </View>
        </View>
      )}

      <View style={styles.filters}>
        <View style={styles.typeRow}>
          {[
            { label: 'Todos', val: undefined },
            { label: 'Apto', val: PropertyType.APARTMENT },
            { label: 'Casa', val: PropertyType.HOUSE },
          ].map((opt) => (
            <Pressable
              key={opt.label}
              style={[styles.chip, type === opt.val && styles.chipActive]}
              onPress={() => setType(opt.val)}
            >
              <Text style={[styles.chipText, type === opt.val && styles.chipTextActive]}>
                {opt.label}
              </Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.inputRow}>
          <TextInput
            style={[styles.input, { flex: 1, marginRight: 8 }]}
            placeholder="Canon máx (COP)"
            keyboardType="numeric"
            value={maxPrice}
            onChangeText={setMaxPrice}
          />
          <TextInput
            style={[styles.input, { width: 95, marginRight: 8 }]}
            placeholder="Hab >= "
            keyboardType="numeric"
            value={bedrooms}
            onChangeText={setBedrooms}
          />
          <Pressable style={styles.searchBtn} onPress={runSearch}>
            <Text style={styles.searchBtnText}>Buscar</Text>
          </Pressable>
        </View>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#18272D" style={{ marginTop: 32 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={
            <Text style={styles.empty}>No hay inmuebles con estos filtros todavía.</Text>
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
              <Text style={styles.cardSub}>
                {item.zone?.localityName ?? 'Bogotá D.C.'} · {item.address}
              </Text>
              <Text style={styles.price}>
                ${item.price.toLocaleString('es-CO')} / mes · {item.bedrooms} hab · {item.bathrooms}{' '}
                baños
              </Text>
              <View style={styles.badgeRow}>
                <ScoreBadge score={item.priceQualityScore} verified={item.verified} />
                <Text style={styles.visText}>Visibilidad: {item.visibilityScore.toFixed(1)}</Text>
              </View>
              <Pressable
                style={styles.requestBtn}
                onPress={() => setSelectedProperty(item)}
              >
                <Text style={styles.requestBtnText}>Enviar solicitud oficial</Text>
              </Pressable>
            </View>
          )}
        />
      )}

      <Modal visible={selectedProperty !== null} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Reglas del inmueble (BR-40)</Text>
            <Text style={styles.modalSub}>
              Antes de enviar tu solicitud oficial para {selectedProperty?.neighborhood}, confirma
              que aceptas las reglas publicadas por el arrendador:
            </Text>

            {selectedProperty?.rules.length ? (
              selectedProperty.rules.map((r) => (
                <Text key={r.id} style={styles.ruleItem}>
                  • {r.ruleType}: {r.value}
                </Text>
              ))
            ) : (
              <Text style={styles.ruleItem}>• Sin reglas adicionales registradas.</Text>
            )}

            <View style={styles.modalActions}>
              <Pressable
                style={styles.cancelBtn}
                onPress={() => setSelectedProperty(null)}
                disabled={sendingRequest}
              >
                <Text style={styles.cancelText}>Cancelar</Text>
              </Pressable>
              <Pressable
                style={styles.confirmBtn}
                onPress={handleConfirmRulesAndSend}
                disabled={sendingRequest}
              >
                <Text style={styles.confirmText}>
                  {sendingRequest ? 'Enviando...' : 'Acepto reglas y envío'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4EFE6', paddingHorizontal: 18, paddingTop: 42 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerActions: { flexDirection: 'row', gap: 8 },
  eyebrow: { fontSize: 11, fontWeight: '700', color: '#B85A2A' },
  title: { fontSize: 22, fontWeight: '800', color: '#18272D' },
  alertBtn: { backgroundColor: '#B85A2A', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8 },
  alertText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  logoutBtn: { backgroundColor: '#18272D', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  logoutText: { color: '#F4EFE6', fontSize: 12, fontWeight: '700' },
  myScore: { marginVertical: 10 },
  filters: { marginBottom: 12 },
  typeRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  chip: {
    borderWidth: 1,
    borderColor: '#D9D2C5',
    backgroundColor: '#FBF8F3',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  chipActive: { backgroundColor: '#18272D', borderColor: '#18272D' },
  chipText: { fontSize: 13, color: '#18272D' },
  chipTextActive: { color: '#F4EFE6', fontWeight: '700' },
  inputRow: { flexDirection: 'row', alignItems: 'center' },
  input: {
    backgroundColor: '#FBF8F3',
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 8,
    padding: 10,
    fontSize: 13,
  },
  searchBtn: { backgroundColor: '#B85A2A', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 11 },
  searchBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  empty: { textAlign: 'center', color: '#4A5960', marginTop: 40 },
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
  badgeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  visText: { fontSize: 12, color: '#4A5960', fontWeight: '600' },
  requestBtn: {
    marginTop: 10,
    backgroundColor: '#18272D',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  requestBtnText: { color: '#F4EFE6', fontWeight: '700', fontSize: 13 },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(24,39,45,0.65)',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: { backgroundColor: '#FBF8F3', borderRadius: 16, padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#18272D', marginBottom: 6 },
  modalSub: { fontSize: 13, color: '#4A5960', marginBottom: 12 },
  ruleItem: { fontSize: 13, color: '#18272D', fontWeight: '600', marginBottom: 4 },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  cancelBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  cancelText: { color: '#4A5960', fontWeight: '700' },
  confirmBtn: {
    flex: 2,
    backgroundColor: '#B85A2A',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  confirmText: { color: '#FFFFFF', fontWeight: '700' },
});