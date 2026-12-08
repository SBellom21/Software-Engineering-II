import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PropertyType } from '@arriendos/api-types';
import { ScoreBadge } from '../../components/ScoreBadge';
import { useAuth } from '../../context/AuthContext';
import { ApiProblemError } from '../../services/api-client';
import { PropertySearchItem, searchProperties } from '../../services/properties.service';

export default function TenantSearchScreen() {
  const router = useRouter();
  const { user, signOut } = useAuth();

  const [type, setType] = useState<PropertyType | undefined>(undefined);
  const [maxPrice, setMaxPrice] = useState('');
  const [bedrooms, setBedrooms] = useState('');
  const [items, setItems] = useState<PropertySearchItem[]>([]);
  const [loading, setLoading] = useState(false);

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
        <Pressable onPress={handleSignOut} style={styles.logoutBtn}>
          <Text style={styles.logoutText}>Salir</Text>
        </Pressable>
      </View>

      {user && (
        <View style={styles.myScore}>
          <ScoreBadge score={user.profileScore} verified={user.verified} label="Tu perfil" />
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
});
