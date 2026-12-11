import {
  TenantSurveyResponseSchema,
  TenantSurveySchema,
  UserRole,
  type GuarantorBackingAnswer,
  type IncomeStabilityAnswer,
  type RentalHistoryAnswer,
  type TenantSurveyResponse,
} from '@arriendos/api-types';
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { request } from '../services/api';
import { useAuth } from '../services/auth-context';
import { ApiError, errorMessage, zodFieldErrors } from '../services/errors';
import { Button } from '../components/Button';
import { ChoiceCard } from '../components/ChoiceCard';
import { Input } from '../components/Input';
import { ProgressBar } from '../components/ProgressBar';
import { ScoreCircle } from '../components/ScoreCircle';
import { Screen } from '../components/Screen';
import { colors, font, radius, space } from '../theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

interface Option {
  value: string;
  title: string;
  description: string;
  icon: IconName;
}

const STABILITY_OPTIONS: (Option & { value: IncomeStabilityAnswer })[] = [
  {
    value: 'INDEFINITE_CONTRACT',
    title: 'Contrato indefinido',
    description: 'Empleo estable sin fecha de fin.',
    icon: 'briefcase',
  },
  {
    value: 'PENSION',
    title: 'Pensión',
    description: 'Recibes una pensión mensual.',
    icon: 'wallet',
  },
  {
    value: 'FIXED_TERM_1Y_PLUS',
    title: 'Término fijo de un año o más',
    description: 'Contrato por tiempo definido largo.',
    icon: 'calendar',
  },
  {
    value: 'SELF_EMPLOYED_WITH_HISTORY',
    title: 'Independiente con historial',
    description: 'Trabajas por tu cuenta y puedes demostrar ingresos.',
    icon: 'trending-up',
  },
  {
    value: 'OTHER',
    title: 'Otra situación',
    description: 'Ingresos variables o sin contrato.',
    icon: 'help-circle',
  },
];

const GUARANTOR_OPTIONS: (Option & { value: GuarantorBackingAnswer })[] = [
  {
    value: 'PROPERTY_OR_POLICY',
    title: 'Propiedad o póliza',
    description: 'Codeudor con bien en garantía o seguro de arrendamiento.',
    icon: 'shield-checkmark',
  },
  {
    value: 'INCOME',
    title: 'Ingresos comprobables',
    description: 'Alguien con ingresos firmes responde por ti.',
    icon: 'person',
  },
  {
    value: 'NONE',
    title: 'Sin codeudor',
    description: 'Asumes el canon por tu cuenta.',
    icon: 'close-circle',
  },
];

const HISTORY_OPTIONS: (Option & { value: RentalHistoryAnswer })[] = [
  {
    value: 'FIRST_TIME',
    title: 'Es mi primer arriendo',
    description: 'Todavía no tienes historial.',
    icon: 'sparkles',
  },
  {
    value: 'ONE_VERIFIED',
    title: 'Un arriendo verificado',
    description: 'Una referencia que podemos confirmar.',
    icon: 'checkmark-circle',
  },
  {
    value: 'TWO_OR_MORE_VERIFIED',
    title: 'Dos o más verificados',
    description: 'Historial largo y confirmable.',
    icon: 'trophy',
  },
];

const TOTAL_STEPS = 5;

/** Solo dígitos: lo que se guarda es el número crudo. */
function digitsOnly(text: string): string {
  return text.replace(/\D/g, '');
}

/** Formato pesos colombianos al mostrar ("1.500.000"). */
function formatCOP(digits: string): string {
  if (!digits) {
    return '';
  }
  return Number(digits)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function moneyError(digits: string): string | undefined {
  if (!digits) {
    return 'Este campo es obligatorio.';
  }
  if (Number(digits) <= 0) {
    return 'Debe ser mayor a cero.';
  }
  return undefined;
}

function monthsError(digits: string): string | undefined {
  if (!digits) {
    return 'Este campo es obligatorio.';
  }
  return undefined;
}

/**
 * Cuestionario del inquilino (BR-19): cinco pasos cortos con barra de
 * progreso y pantalla de resultado con el puntaje 0–100.
 */
export default function SurveyScreen() {
  const { status, user, refreshProfile } = useAuth();

  const [step, setStep] = useState(0);
  const [incomeDigits, setIncomeDigits] = useState('');
  const [rentDigits, setRentDigits] = useState('');
  const [stability, setStability] = useState<IncomeStabilityAnswer | null>(null);
  const [monthsDigits, setMonthsDigits] = useState('');
  const [guarantor, setGuarantor] = useState<GuarantorBackingAnswer | null>(null);
  const [history, setHistory] = useState<RentalHistoryAnswer | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [score, setScore] = useState<number | null>(null);

  if (status === 'loading') {
    return null;
  }
  if (status === 'anonymous' || !user || user.role !== UserRole.TENANT) {
    return <Redirect href="/" />;
  }

  const setFieldError = (field: string, message?: string) => {
    setFieldErrors((current) => {
      const next = { ...current };
      if (message) {
        next[field] = message;
      } else {
        delete next[field];
      }
      return next;
    });
  };

  const goTo = (nextStep: number) => {
    setFormError(null);
    setStep(nextStep);
  };

  /** Valida el paso actual; muestra el error bajo cada campo. */
  const validateStep = (): boolean => {
    const errors: Record<string, string> = {};

    if (step === 0) {
      const income = moneyError(incomeDigits);
      const rent = moneyError(rentDigits);
      if (income) {
        errors.monthlyIncome = income;
      }
      if (rent) {
        errors.targetRent = rent;
      }
    } else if (step === 1 && !stability) {
      errors.incomeStability = 'Elige una opción para continuar.';
    } else if (step === 2) {
      const months = monthsError(monthsDigits);
      if (months) {
        errors.employmentMonths = months;
      }
    } else if (step === 3 && !guarantor) {
      errors.guarantor = 'Elige una opción para continuar.';
    } else if (step === 4 && !history) {
      errors.rentalHistory = 'Elige una opción para continuar.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const onSubmit = async () => {
    if (submitting) {
      return;
    }
    setFormError(null);
    if (!validateStep()) {
      return;
    }

    if (step < TOTAL_STEPS - 1) {
      goTo(step + 1);
      return;
    }

    const parsed = TenantSurveySchema.safeParse({
      monthlyIncome: Number(incomeDigits),
      targetRent: Number(rentDigits),
      incomeStability: stability,
      employmentMonths: Number(monthsDigits),
      guarantor,
      rentalHistory: history,
    });
    if (!parsed.success) {
      setFieldErrors(zodFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const result = await request<TenantSurveyResponse>(
        '/tenant/survey',
        { method: 'POST', body: parsed.data },
        TenantSurveyResponseSchema,
      );
      setScore(result.score);
      // El perfil se recarga para que el filtro BR-19 deje de pedirlo.
      await refreshProfile(result.score).catch(() => undefined);
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.message);
      } else {
        setFormError(errorMessage(undefined));
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (score !== null) {
    return (
      <Screen
        title="¡Tu puntaje está listo!"
        subtitle="Así te ven los arrendadores cuando reciben tu solicitud."
        footer={
          <Button
            label="Ir al inicio"
            onPress={() => router.replace('/tenant')}
            accessibilityHint="Entra a tu espacio de inquilino"
          />
        }
        inlineFooter
      >
        <View style={styles.result}>
          <ScoreCircle score={score} caption="Tu puntaje de inquilino" />
          <Text style={styles.resultNote}>
            Puedes repetir el cuestionario cuando quieras: cada respuesta se guarda y tu puntaje
            se actualiza.
          </Text>
        </View>
      </Screen>
    );
  }

  const isLast = step === TOTAL_STEPS - 1;

  return (
    <Screen
      title="Cuéntanos de ti"
      subtitle="Con estas respuestas calculamos tu puntaje de inquilino. Toma menos de un minuto."
      scroll
      inlineFooter
      footer={
        <>
          <Button
            label={isLast ? 'Ver mi puntaje' : 'Siguiente'}
            onPress={onSubmit}
            loading={submitting}
            accessibilityHint={isLast ? 'Envía tus respuestas y muestra tu puntaje' : 'Pasa al siguiente paso'}
          />
          {step > 0 ? (
            <Button
              label="Atrás"
              variant="secondary"
              disabled={submitting}
              onPress={() => goTo(step - 1)}
            />
          ) : null}
        </>
      }
    >
      <ProgressBar label={`Paso ${step + 1} de ${TOTAL_STEPS}`} current={step + 1} total={TOTAL_STEPS} />

      {formError ? (
        <View accessibilityLiveRegion="polite" style={styles.formError}>
          <Ionicons name="alert-circle" size={18} color={colors.danger} />
          <Text style={styles.formErrorText}>{formError}</Text>
        </View>
      ) : null}

      {step === 0 ? (
        <>
          <Text style={styles.stepTitle}>Tus ingresos</Text>
          <Text style={styles.stepHelp}>
            Usa valores mensuales en pesos. Nos sirven para saber qué tan cómodo sería el canon para
            ti.
          </Text>
          <Input
            label="Ingresos mensuales"
            value={formatCOP(incomeDigits)}
            onChangeText={(text) => {
              setIncomeDigits(digitsOnly(text));
              setFieldError('monthlyIncome');
            }}
            onBlur={() => setFieldError('monthlyIncome', moneyError(incomeDigits))}
            error={fieldErrors.monthlyIncome}
            hint="Escribe solo números; se formatea solo."
            keyboardType="numeric"
            placeholder="Ej. 2.400.000"
            accessibilityHint="Ingresos mensuales en pesos colombianos"
          />
          <Input
            label="Canon objetivo"
            value={formatCOP(rentDigits)}
            onChangeText={(text) => {
              setRentDigits(digitsOnly(text));
              setFieldError('targetRent');
            }}
            onBlur={() => setFieldError('targetRent', moneyError(rentDigits))}
            error={fieldErrors.targetRent}
            hint="Cuánto quieres pagar por tu arriendo."
            keyboardType="numeric"
            placeholder="Ej. 900.000"
            accessibilityHint="Canon mensual objetivo en pesos colombianos"
          />
        </>
      ) : null}

      {step === 1 ? (
        <>
          <Text style={styles.stepTitle}>¿Qué tan estable es tu ingreso?</Text>
          <Text style={styles.stepHelp}>Elige la opción que mejor te describa.</Text>
          {fieldErrors.incomeStability ? (
            <View accessibilityLiveRegion="polite" style={styles.optionError}>
              <Ionicons name="alert-circle" size={16} color={colors.danger} />
              <Text style={styles.optionErrorText}>{fieldErrors.incomeStability}</Text>
            </View>
          ) : null}
          {STABILITY_OPTIONS.map((option) => (
            <ChoiceCard
              key={option.value}
              title={option.title}
              description={option.description}
              icon={option.icon}
              selected={stability === option.value}
              onPress={() => {
                setStability(option.value);
                setFieldError('incomeStability');
              }}
              accessibilityHint={option.description}
            />
          ))}
        </>
      ) : null}

      {step === 2 ? (
        <>
          <Text style={styles.stepTitle}>Antigüedad en tu empleo</Text>
          <Text style={styles.stepHelp}>
            ¿Cuántos meses llevas en tu trabajo actual? Si estás independiente, cuenta los meses
            con el mismo oficio.
          </Text>
          <Input
            label="Meses en el empleo actual"
            value={monthsDigits}
            onChangeText={(text) => {
              setMonthsDigits(digitsOnly(text));
              setFieldError('employmentMonths');
            }}
            onBlur={() => setFieldError('employmentMonths', monthsError(monthsDigits))}
            error={fieldErrors.employmentMonths}
            hint="Solo números. Si llevas menos de un mes, escribe 0."
            keyboardType="numeric"
            placeholder="Ej. 24"
            accessibilityHint="Número de meses en el empleo actual"
          />
        </>
      ) : null}

      {step === 3 ? (
        <>
          <Text style={styles.stepTitle}>¿Tienes codeudor?</Text>
          <Text style={styles.stepHelp}>Quién responde por ti si no puedes pagar el canon.</Text>
          {fieldErrors.guarantor ? (
            <View accessibilityLiveRegion="polite" style={styles.optionError}>
              <Ionicons name="alert-circle" size={16} color={colors.danger} />
              <Text style={styles.optionErrorText}>{fieldErrors.guarantor}</Text>
            </View>
          ) : null}
          {GUARANTOR_OPTIONS.map((option) => (
            <ChoiceCard
              key={option.value}
              title={option.title}
              description={option.description}
              icon={option.icon}
              selected={guarantor === option.value}
              onPress={() => {
                setGuarantor(option.value);
                setFieldError('guarantor');
              }}
              accessibilityHint={option.description}
            />
          ))}
        </>
      ) : null}

      {step === 4 ? (
        <>
          <Text style={styles.stepTitle}>Tu historial de arriendos</Text>
          <Text style={styles.stepHelp}>
            Si ya arrendaste antes, cuéntanos cuántas veces pudimos confirmarlo.
          </Text>
          {fieldErrors.rentalHistory ? (
            <View accessibilityLiveRegion="polite" style={styles.optionError}>
              <Ionicons name="alert-circle" size={16} color={colors.danger} />
              <Text style={styles.optionErrorText}>{fieldErrors.rentalHistory}</Text>
            </View>
          ) : null}
          {HISTORY_OPTIONS.map((option) => (
            <ChoiceCard
              key={option.value}
              title={option.title}
              description={option.description}
              icon={option.icon}
              selected={history === option.value}
              onPress={() => {
                setHistory(option.value);
                setFieldError('rentalHistory');
              }}
              accessibilityHint={option.description}
            />
          ))}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stepTitle: {
    fontSize: font.h2,
    fontWeight: font.weights.bold,
    color: colors.text,
  },
  stepHelp: {
    fontSize: font.body,
    fontWeight: font.weights.regular,
    color: colors.textMuted,
  },
  optionError: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  optionErrorText: {
    flex: 1,
    fontSize: font.small,
    fontWeight: font.weights.regular,
    color: colors.danger,
  },
  formError: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.danger,
    padding: space.sm + 4,
  },
  formErrorText: {
    flex: 1,
    fontSize: font.small,
    fontWeight: font.weights.regular,
    color: colors.danger,
  },
  result: {
    alignItems: 'center',
    gap: space.md,
  },
  resultNote: {
    fontSize: font.small,
    fontWeight: font.weights.regular,
    color: colors.textMuted,
    textAlign: 'center',
  },
});
