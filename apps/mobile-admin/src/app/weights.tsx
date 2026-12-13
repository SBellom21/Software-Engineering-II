import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AdminProblemError,
  fetchRankingWeights,
  fetchScoringModels,
  ScoringModelItem,
  updateRankingWeights,
  updateScoringModel,
} from '../services/admin-api';

export default function AdminWeightsScreen() {
  const router = useRouter();
  const [scoreWeight, setScoreWeight] = useState('1');
  const [verifiedBonus, setVerifiedBonus] = useState('15');
  const [starsWeight, setStarsWeight] = useState('2');
  const [models, setModels] = useState<ScoringModelItem[]>([]);
  const [selectedTarget, setSelectedTarget] = useState<'TENANT' | 'PROPERTY'>('TENANT');
  const [modelJson, setModelJson] = useState('{}');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [weightsRes, modelsRes] = await Promise.all([
          fetchRankingWeights(),
          fetchScoringModels(),
        ]);
        setScoreWeight(String(weightsRes.scoreWeight));
        setVerifiedBonus(String(weightsRes.verifiedBonus));
        setStarsWeight(String(weightsRes.starsWeight));
        setModels(modelsRes.items);
        const initial = modelsRes.items.find((m) => m.target === 'TENANT');
        if (initial) setModelJson(JSON.stringify(initial.weights, null, 2));
      } catch (err) {
        const msg = err instanceof AdminProblemError ? err.problem.detail : 'Error cargando pesos.';
        Alert.alert('Pesos', msg);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleSelectTarget = (target: 'TENANT' | 'PROPERTY') => {
    setSelectedTarget(target);
    const found = models.find((m) => m.target === target);
    setModelJson(found ? JSON.stringify(found.weights, null, 2) : '{}');
  };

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

  const handleSaveModel = async () => {
    let parsedWeights: Record<string, unknown>;
    try {
      parsedWeights = JSON.parse(modelJson) as Record<string, unknown>;
    } catch {
      Alert.alert('JSON inválido', 'Revisa la sintaxis JSON de los pesos.');
      return;
    }

    setSaving(true);
    try {
      const updated = await updateScoringModel(selectedTarget, { weights: parsedWeights });
      setModels((prev) => prev.map((m) => (m.target === selectedTarget ? updated : m)));
      Alert.alert('Modelo actualizado', `${selectedTarget} v${updated.version} activo.`);
    } catch (err) {
      const msg = err instanceof AdminProblemError ? err.problem.detail : 'Error guardando modelo.';
      Alert.alert('Error', msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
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
            <Text style={styles.btnText}>{saving ? 'Guardando...' : 'Guardar ranking weights'}</Text>
          </Pressable>

          <Text style={styles.sectionTitle}>Modelos de Encuesta (ScoringModel)</Text>
          <View style={styles.row}>
            {(['TENANT', 'PROPERTY'] as const).map((t) => (
              <Pressable
                key={t}
                style={[styles.chip, selectedTarget === t && styles.chipActive]}
                onPress={() => handleSelectTarget(t)}
              >
                <Text style={styles.chipText}>{t}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            style={[styles.input, { minHeight: 150, fontSize: 12 }]}
            multiline
            value={modelJson}
            onChangeText={setModelJson}
          />
          <Pressable style={styles.btnSecondary} onPress={handleSaveModel} disabled={saving}>
            <Text style={styles.btnSecondaryText}>Publicar nueva versión {selectedTarget}</Text>
          </Pressable>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: '#0F172A', paddingHorizontal: 18, paddingTop: 48, paddingBottom: 40 },
  back: { color: '#E68A56', fontWeight: '700', marginBottom: 14 },
  title: { fontSize: 20, fontWeight: '800', color: '#F8FAFC', marginBottom: 18 },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: '#F8FAFC', marginTop: 26, marginBottom: 10 },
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
  row: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  chip: { flex: 1, borderWidth: 1, borderColor: '#475569', borderRadius: 8, paddingVertical: 8, alignItems: 'center' },
  chipActive: { backgroundColor: '#E68A56', borderColor: '#E68A56' },
  chipText: { color: '#F8FAFC', fontWeight: '700', fontSize: 12 },
  btnSecondary: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#E68A56',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  btnSecondaryText: { color: '#E68A56', fontWeight: '800', fontSize: 14 },
});
