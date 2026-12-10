import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import {
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Button } from '../../../components/Button';
import { ErrorBanner } from '../../../components/ErrorBanner';
import { Icon } from '../../../components/Icon';
import { OptionChip } from '../../../features/onboarding/OptionChip';
import {
  DraftAnswers,
  isComplete,
  parseAnswers,
  QUESTIONS,
  STEPS,
  SurveyField,
} from '../../../features/onboarding/survey';
import {
  getSurveyErrorMessage,
  isSessionExpired,
  submitTenantSurvey,
} from '../../../features/onboarding/survey-api';
import { clearSessionTokens } from '../../../services/token-storage';
import { colors } from '../../../theme/colors';

/** HU-02 / RNF-03: cuestionario del arrendatario paso a paso (mockup 03). */
export default function OnboardingScreen() {
  const params = useLocalSearchParams<{ answers?: string }>();
  const [answers, setAnswers] = useState<DraftAnswers>(() => parseAnswers(params.answers));
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const current = STEPS[Math.min(step, STEPS.length - 1)] ?? STEPS[0]!;
  const isLast = step === STEPS.length - 1;
  const stepAnswered = current.fields.every((field) => answers[field] !== undefined);

  const choose = (field: SurveyField, value: string) => {
    setError(null);
    setAnswers((previous) => ({ ...previous, [field]: value }));
  };

  const goBack = () => {
    setError(null);
    if (step > 0) setStep(step - 1);
    else if (router.canGoBack()) router.back();
  };

  const next = async () => {
    if (!stepAnswered) return;
    if (!isLast) {
      setStep(step + 1);
      return;
    }
    if (!isComplete(answers)) return;

    setLoading(true);
    setError(null);
    try {
      const result = await submitTenantSurvey(answers);
      router.replace({
        pathname: '/onboarding/result',
        params: { score: String(result.profileScore), answers: JSON.stringify(answers) },
      });
    } catch (cause) {
      setError(getSurveyErrorMessage(cause));
      if (isSessionExpired(cause)) {
        await clearSessionTokens();
        router.replace('/');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={step > 0 ? 'Paso anterior' : 'Volver'}
            disabled={loading || (step === 0 && !router.canGoBack())}
            onPress={goBack}
            style={[styles.back, step === 0 && !router.canGoBack() && styles.hidden]}
          >
            <View style={styles.flip}>
              <Icon name="chevronRight" color={colors.text} size={24} />
            </View>
          </Pressable>
          <View>
            <Text accessibilityRole="header" style={styles.title}>
              Fortaleza del perfil
            </Text>
            <Text style={styles.stepText}>
              Paso {step + 1} de {STEPS.length} · {current.title}
            </Text>
          </View>
        </View>
        <View
          accessibilityRole="progressbar"
          accessibilityLabel={`Paso ${step + 1} de ${STEPS.length}`}
          style={styles.progressTrack}
        >
          <View style={[styles.progressFill, { width: `${((step + 1) / STEPS.length) * 100}%` }]} />
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {current.fields.map((field) => {
          const question = QUESTIONS[field];
          return (
            <View key={field} style={styles.question}>
              <Text style={styles.questionTitle}>{question.title}</Text>
              {question.hint && <Text style={styles.hint}>{question.hint}</Text>}
              <View accessibilityRole="radiogroup" style={styles.options}>
                {question.options.map((option) => (
                  <OptionChip
                    key={option.value}
                    label={option.label}
                    selected={answers[field] === option.value}
                    disabled={loading}
                    onPress={() => choose(field, option.value)}
                  />
                ))}
              </View>
            </View>
          );
        })}
      </ScrollView>

      <View style={styles.footer}>
        <ErrorBanner message={error} />
        <Text style={styles.footerNote}>
          Unos 4 minutos en total · Las respuestas son autodeclaradas
        </Text>
        <Button
          title={isLast ? 'Ver mi puntaje' : 'Siguiente'}
          disabled={!stepAnswered}
          loading={loading}
          onPress={() => void next()}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 16,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -10 },
  hidden: { opacity: 0 },
  flip: { transform: [{ scaleX: -1 }] },
  title: { fontSize: 18, fontWeight: '800', color: colors.text },
  stepText: { marginTop: 2, fontSize: 14, color: colors.textMuted },
  progressTrack: {
    height: 6,
    marginTop: 14,
    borderRadius: 3,
    overflow: 'hidden',
    backgroundColor: '#e3e7e5',
  },
  progressFill: { height: '100%', borderRadius: 3, backgroundColor: colors.primary },
  content: { padding: 20, paddingBottom: 32 },
  question: { marginBottom: 28 },
  questionTitle: { fontSize: 17, lineHeight: 23, fontWeight: '700', color: colors.text },
  hint: { marginTop: 6, fontSize: 14, lineHeight: 20, color: colors.textMuted },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 20,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  footerNote: { marginBottom: 12, fontSize: 13, textAlign: 'center', color: colors.textMuted },
});
