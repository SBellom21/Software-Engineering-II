import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../../../components/Button';
import { Screen } from '../../../components/Screen';
import { ScoreRing } from '../../../features/onboarding/ScoreRing';
import {
  BREAKDOWN_ORDER,
  categoryScore,
  isComplete,
  parseAnswers,
  QUESTIONS,
  scoreLabel,
} from '../../../features/onboarding/survey';
import { colors } from '../../../theme/colors';

/** Resultado del cuestionario (mockup 04). El puntaje viene del backend. */
export default function SurveyResultScreen() {
  const params = useLocalSearchParams<{ score?: string; answers?: string }>();
  const score = Number(params.score);
  const answers = parseAnswers(params.answers);

  if (!params.score || !Number.isFinite(score) || !isComplete(answers)) {
    return <Redirect href="/onboarding" />;
  }

  return (
    <Screen>
      <View style={styles.ring}>
        <ScoreRing score={score} label={scoreLabel(score)} />
      </View>
      <Text accessibilityRole="header" style={styles.title}>
        Tu puntaje de perfil
      </Text>
      <Text style={styles.subtitle}>
        Es autodeclarado y queda disponible de inmediato. Los arrendadores lo ven en tu perfil.
      </Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Cómo se calculó</Text>
        {BREAKDOWN_ORDER.map((field) => {
          const value = categoryScore(field, answers);
          const name = QUESTIONS[field].breakdownLabel;
          return (
            <View
              key={field}
              accessible
              accessibilityLabel={`${name}: ${value} de 100`}
              style={styles.row}
            >
              <View style={styles.rowHeader}>
                <Text style={styles.rowLabel}>{name}</Text>
                <Text style={styles.rowValue}>{value}</Text>
              </View>
              <View style={styles.barTrack}>
                <View style={[styles.barFill, { width: `${value}%` }]} />
              </View>
            </View>
          );
        })}
      </View>

      <View style={styles.spacer} />
      <View style={styles.actions}>
        {/* TODO(R1): llevar a (tenant)/search cuando esté la pantalla de Harold. */}
        <Button title="Empezar a explorar" onPress={() => router.replace('/')} />
        <Button
          title="Editar mis respuestas"
          variant="secondary"
          onPress={() =>
            router.replace({ pathname: '/onboarding', params: { answers: params.answers } })
          }
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  ring: { alignItems: 'center', marginTop: 8 },
  title: {
    marginTop: 24,
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
    color: colors.text,
  },
  subtitle: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    color: colors.textMuted,
  },
  card: {
    marginTop: 24,
    padding: 20,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cardTitle: { marginBottom: 6, fontSize: 16, fontWeight: '700', color: colors.text },
  row: { marginTop: 12 },
  rowHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  rowLabel: { flex: 1, fontSize: 15, color: colors.text },
  rowValue: { fontSize: 15, fontWeight: '700', color: colors.text },
  barTrack: { height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: '#e3e7e5' },
  barFill: { height: '100%', borderRadius: 3, backgroundColor: colors.primary },
  spacer: { flex: 1, minHeight: 24 },
  actions: { gap: 12 },
});
