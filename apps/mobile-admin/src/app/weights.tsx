import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AdminProblemError,
  fetchRankingWeights,
  updateRankingWeights,
} from '../services/admin-api';

export default function AdminWeightsScreen() {
  const router = useRouter();
  const [scoreWeight, setScoreWeight] = useState('1');
  const [verifiedBonus, setVerifiedBonus] = useState('15');
  const [starsWeight, setStarsWeight] = useState('2');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetchRankingWeights();
        setScoreWeight(String(res.scoreWeight));
        setVerifiedBonus(String(res.verifiedBonus));
        setStarsWeight(String(res.starsWeight));
      } catch (err) {
        const msg = err instanceof AdminProblemError ? err.problem.detail : 'Error cargando pesos.';
        Alert.alert('Pesos', msg);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const simScore = (base: number, verified: boolean, stars: number) =>
    (
      base * (Number(scoreWeight) || 0) +
      (verified ? 1 : 0) * (Number(verifiedBonus) || 0) +
      stars * (Number(starsWeight) || 0)
    ).toFixed(1);

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateRankingWeights({
        scoreWeight: Number(scoreWeight),
        verifiedBonus: Number(verifiedBonus),
        starsWeight: Number(starsWeight),
      });
      Alert.alert('Pesos actualizados (BR-22)', 'Los nuevos pesos aplican en caliente.');
    } catch (err) {
      const msg = err instanceof AdminProblemError ? err.problem.detail : 'Error guardando pesos.';
      Alert.alert('Error', msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <Pressable onPress={() => router.back()}>
        <Text style={styles.back}>← Cola KYC</Text>
      </Pressable>
      <Text style={styles.title}>Algoritmo y Pesos (BR-22)</Text>

      {loading ? (
        <ActivityIndicator size="large" color="#E68A56" style={{ marginTop: 40 }} />
      ) : (
        <>
          <Text style={styles.label}>Peso del Score base (0-100)</Text>
          <TextInput
            style={styles.input}
            keyboardType="decimal-pad"
            value={scoreWeight}
            onChangeText={setScoreWeight}
          />

          <Text style={styles.label}>Bono de Verificado (+)</Text>
          <TextInput
            style={styles.input}
            keyboardType="decimal-pad"
            value={verifiedBonus}
            onChangeText={setVerifiedBonus}
          />

          <Text style={styles.label}>Peso de Estrellas (1-5)</Text>
          <TextInput
            style={styles.input}
            keyboardType="decimal-pad"
            value={starsWeight}
            onChangeText={setStarsWeight}
          />

          <View style={styles.simBox}>
            <Text style={styles.simTitle}>Simulación en vivo:</Text>
            <Text style={styles.simText}>
              • Perfil 70 pts, NO verificado, 5★ → {simScore(70, false, 5)}
            </Text>
            <Text style={styles.simText}>
              • Perfil 70 pts, VERIFICADO, 5★ → {simScore(70, true, 5)}
            </Text>
          </View>

          <Pressable style={styles.btn} onPress={handleSave} disabled={saving}>
            <Text style={styles.btnText}>{saving ? 'Guardando...' : 'Guardar nuevos pesos'}</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0F172A', paddingHorizontal: 18, paddingTop: 48 },
  back: { color: '#E68A56', fontWeight: '700', marginBottom: 14 },
  title: { fontSize: 20, fontWeight: '800', color: '#F8FAFC', marginBottom: 18 },
  label: { fontSize: 13, color: '#CBD5E1', marginBottom: 6, fontWeight: '600' },
  input: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    padding: 12,
    color: '#F8FAFC',
    marginBottom: 14,
  },
  simBox: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 14,
    marginBottom: 18,
  },
  simTitle: { color: '#E68A56', fontWeight: '800', marginBottom: 6 },
  simText: { color: '#F8FAFC', fontSize: 13, marginBottom: 3 },
  btn: { backgroundColor: '#E68A56', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  btnText: { color: '#0F172A', fontWeight: '800', fontSize: 15 },
});
