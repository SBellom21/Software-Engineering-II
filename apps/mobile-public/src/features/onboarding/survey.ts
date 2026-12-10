import { TenantSurveyAnswers, TenantSurveyAnswersSchema } from '@arriendos/api-types';

export type SurveyField = keyof TenantSurveyAnswers;
type Value<F extends SurveyField> = TenantSurveyAnswers[F];

export interface SurveyQuestion<F extends SurveyField = SurveyField> {
  field: F;
  title: string;
  hint?: string;
  /** Nombre corto para el desglose del resultado. */
  breakdownLabel: string;
  /**
   * `points` copia los pesos del modelo de scoring v1 (seed del backend, RF-02).
   * Solo se usan para el desglose visual: el puntaje oficial siempre lo calcula el backend.
   */
  options: { value: Value<F>; label: string; points: number }[];
}

const question = <F extends SurveyField>(q: SurveyQuestion<F>) => q as unknown as SurveyQuestion;

export const QUESTIONS = {
  employmentStability: question({
    field: 'employmentStability',
    title: '¿Cuál es tu situación laboral?',
    breakdownLabel: 'Estabilidad laboral',
    options: [
      { value: 'INDEFINITE_OR_PENSION', label: 'Contrato indefinido o pensionado', points: 25 },
      { value: 'FIXED_TERM_GE_1Y', label: 'Contrato fijo de 1 año o más', points: 18 },
      { value: 'INDEPENDENT_WITH_HISTORY', label: 'Independiente con historial', points: 15 },
      { value: 'OTHER', label: 'Otra situación', points: 5 },
    ],
  }),
  employmentTenure: question({
    field: 'employmentTenure',
    title: '¿Cuánto tiempo llevas en tu trabajo actual?',
    breakdownLabel: 'Antigüedad laboral',
    options: [
      { value: 'LT_6M', label: 'Menos de 6 meses', points: 4 },
      { value: 'BETWEEN_6M_AND_2Y', label: 'Entre 6 meses y 2 años', points: 10 },
      { value: 'GE_2Y', label: '2 años o más', points: 15 },
    ],
  }),
  incomeToRentRatio: question({
    field: 'incomeToRentRatio',
    title: '¿Cuánto ganas al mes comparado con el arriendo que buscas?',
    hint: 'Ejemplo: si el arriendo es de $1.500.000 y ganas $4.500.000, son 3 veces.',
    breakdownLabel: 'Ingresos frente al arriendo',
    options: [
      { value: 'GE_3X', label: '3 veces o más', points: 40 },
      { value: 'BETWEEN_2_AND_3X', label: 'Entre 2 y 3 veces', points: 28 },
      { value: 'BETWEEN_1_5_AND_2X', label: 'Entre 1,5 y 2 veces', points: 15 },
      { value: 'LT_1_5X', label: 'Menos de 1,5 veces', points: 0 },
    ],
  }),
  guarantorSupport: question({
    field: 'guarantorSupport',
    title: '¿Tienes codeudor (fiador) o póliza?',
    breakdownLabel: 'Codeudor o póliza',
    options: [
      { value: 'REAL_ESTATE_OR_POLICY', label: 'Codeudor con finca raíz o póliza', points: 10 },
      { value: 'INCOME_GUARANTOR', label: 'Codeudor con ingresos', points: 6 },
      { value: 'NONE', label: 'No tengo', points: 0 },
    ],
  }),
  rentalHistory: question({
    field: 'rentalHistory',
    title: '¿Cuál es tu historial como arrendatario?',
    breakdownLabel: 'Historial de arriendo',
    options: [
      { value: 'FIRST_RENTAL', label: 'Es mi primer arriendo', points: 3 },
      { value: 'ONE_REF', label: '1 referencia de arrendador', points: 6 },
      { value: 'GE_2_REFS', label: '2 o más referencias', points: 10 },
    ],
  }),
} satisfies Record<SurveyField, SurveyQuestion>;

/** RNF-03: 4 pasos cortos para terminar en menos de 4 minutos (mockup 03). */
export const STEPS: { title: string; fields: SurveyField[] }[] = [
  { title: 'Trabajo', fields: ['employmentStability', 'employmentTenure'] },
  { title: 'Ingresos', fields: ['incomeToRentRatio'] },
  { title: 'Codeudor', fields: ['guarantorSupport'] },
  { title: 'Historial', fields: ['rentalHistory'] },
];

/** Orden del desglose en la pantalla de resultado (de mayor a menor peso). */
export const BREAKDOWN_ORDER: SurveyField[] = [
  'incomeToRentRatio',
  'employmentStability',
  'employmentTenure',
  'guarantorSupport',
  'rentalHistory',
];

export type DraftAnswers = Partial<TenantSurveyAnswers>;

export function isComplete(draft: DraftAnswers): draft is TenantSurveyAnswers {
  return TenantSurveyAnswersSchema.safeParse(draft).success;
}

/** Puntaje de 0 a 100 de una categoría, comparado con la mejor respuesta posible. */
export function categoryScore(field: SurveyField, answers: TenantSurveyAnswers): number {
  const { options } = QUESTIONS[field];
  const best = Math.max(...options.map((option) => option.points));
  const chosen = options.find((option) => option.value === answers[field])?.points ?? 0;
  return best > 0 ? Math.round((chosen / best) * 100) : 0;
}

export function scoreLabel(score: number): string {
  if (score >= 75) return 'Perfil fuerte';
  if (score >= 50) return 'Perfil aceptable';
  return 'Perfil por mejorar';
}

/** Lee las respuestas que viajan entre pantallas como texto. */
export function parseAnswers(value: unknown): DraftAnswers {
  if (typeof value !== 'string') return {};
  try {
    const parsed = TenantSurveyAnswersSchema.partial().safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}
