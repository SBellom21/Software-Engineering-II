import  { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { TenantSurveyAnswers } from '@arriendos/api-types';
import { useAuth } from '../../context/AuthContext';
import { ApiProblemError } from '../../services/api-client';
import { submitTenantSurvey } from '../../services/properties.service';

type Option<T extends string> = { label: string; value: T };

const QUESTIONS: {
  key: keyof TenantSurveyAnswers;
  title: string;
  options: Option<string>[];
}[] = [
  {
    key: 'incomeToRentRatio',
    title: '1. Ingresos mensuales vs. canon objetivo',
    options: [
      { label: '3 veces o más', value: 'GE_3X' },
      { label: 'Entre 2 y 2.99 veces', value: 'BETWEEN_2_AND_3X' },
      { label: 'Entre 1.5 y 1.99 veces', value: 'BETWEEN_1_5_AND_2X' },
      { label: 'Menos de 1.5 veces', value: 'LT_1_5X' },
    ],
  },
  {
    key: 'employmentStability',
    title: '2. Estabilidad laboral / fuente de ingresos',
    options: [
      { label: 'Término indefinido / pensión', value: 'INDEFINITE_OR_PENSION' },
      { label: 'Término fijo >= 1 año', value: 'FIXED_TERM_GE_1Y' },
      { label: 'Independiente con historial', value: 'INDEPENDENT_WITH_HISTORY' },
      { label: 'Otro / informal', value: 'OTHER' },
    ],
  },
  {
    key: 'employmentTenure',
    title: '3. Antigüedad laboral o en la actividad',
    options: [
      { label: '2 años o más', value: 'GE_2Y' },
      { label: '6 meses a 2 años', value: 'BETWEEN_6M_AND_2Y' },
      { label: 'Menos de 6 meses', value: 'LT_6M' },
    ],
  },
  {
    key: 'guarantorSupport',
    title: '4. Respaldo / Codeudor',
    options: [
      { label: 'Codeudor con finca raíz o póliza', value: 'REAL_ESTATE_OR_POLICY' },
      { label: 'Codeudor con ingresos', value: 'INCOME_GUARANTOR' },
      { label: 'Sin codeudor', value: 'NONE' },
    ],
  },
  {
    key: 'rentalHistory',
    title: '5. Historial de arriendos previos',
    options: [
      { label: '2 o más referencias verificables', value: 'GE_2_REFS' },
      { label: '1 referencia', value: 'ONE_REF' },
      { label: 'Primer arriendo', value: 'FIRST_RENTAL' },
    ],
  },
];

export default function TenantOnboardingScreen() {
  const router = useRouter();
  const { user, setUser } = useAuth();
  const [loading, setLoading] = useState(false);
  const [answers, setAnswers] = useState<TenantSurveyAnswers>({
    incomeToRentRatio: 'BETWEEN_2_AND_3X',
    employmentStability: 'INDEFINITE_OR_PENSION',
    employmentTenure: 'BETWEEN_6M_AND_2Y',
    guarantorSupport: 'INCOME_GUARANTOR',
    rentalHistory: 'FIRST_RENTAL',
  });

  const handleSubmit = async () => {
    setLoading(true);
    try {
      const res = await submitTenantSurvey(answers);
      if (user) {
        setUser({ ...user, profileScore: res.profileScore });
      }
      Alert.alert('Perfil calculado', `Tu puntaje inicial es ${res.profileScore}/100`, [
        { text: 'Ir a buscar', onPress: () => router.replace('/(tenant)/search') },
      ]);
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'No se pudo guardar la encuesta.';
      Alert.alert('Error', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.eyebrow}>ENCUESTA INQUILINO (RF-02)</Text>
      <Text style={styles.title}>Calcula tu puntaje de confianza</Text>

      {QUESTIONS.map((q) => (
        <View key={q.key} style={styles.card}>
          <Text style={styles.qTitle}>{q.title}</Text>
          {q.options.map((opt) => {
            const active = answers[q.key] === opt.value;
            return (
              <Pressable
                key={opt.value}
                style={[styles.opt, active && styles.optActive]}
                onPress={() => setAnswers((prev) => ({ ...prev, [q.key]: opt.value }))}
              >
                <Text style={[styles.optText, active && styles.optTextActive]}>{opt.label}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}

      <Pressable style={styles.btn} onPress={handleSubmit} disabled={loading}>
        {loading ? (
          <ActivityIndicator color="#F4EFE6" />
        ) : (
          <Text style={styles.btnText}>Guardar y ver puntaje</Text>
        )}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: '#F4EFE6', padding: 20, paddingBottom: 40 },
  eyebrow: { fontSize: 12, fontWeight: '700', color: '#B85A2A', marginTop: 20, marginBottom: 4 },
  title: { fontSize: 22, fontWeight: '800', color: '#18272D', marginBottom: 16 },
  card: {
    backgroundColor: '#FBF8F3',
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  qTitle: { fontSize: 14, fontWeight: '700', color: '#18272D', marginBottom: 10 },
  opt: {
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 8,
    padding: 10,
    marginBottom: 6,
    backgroundColor: '#FFFFFF',
  },
  optActive: { backgroundColor: '#18272D', borderColor: '#18272D' },
  optText: { fontSize: 13, color: '#18272D' },
  optTextActive: { color: '#F4EFE6', fontWeight: '700' },
  btn: {
    backgroundColor: '#B85A2A',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  btnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
