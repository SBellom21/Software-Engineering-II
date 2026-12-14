import {
  CreatePropertySchema,
  LandlordPropertySchema,
  MAX_OCCUPANTS_MAX,
  MAX_OCCUPANTS_MIN,
  MIN_CONTRACT_DURATION_MAX,
  MIN_CONTRACT_DURATION_MIN,
  UpdatePropertySchema,
  UserRole,
  propertyRuleToText,
  type LandlordProperty,
  type PropertyQuestionnaire,
  type PropertyRuleInput,
  type PropertyRuleType,
} from '@arriendos/api-types';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '../../components/Button';
import { ChoiceCard } from '../../components/ChoiceCard';
import { ConfirmModal } from '../../components/ConfirmModal';
import { Input } from '../../components/Input';
import { LoadingScreen } from '../../components/LoadingScreen';
import { NeuSurface } from '../../components/NeuSurface';
import { ProgressBar } from '../../components/ProgressBar';
import { Screen } from '../../components/Screen';
import { Toggle } from '../../components/Toggle';
import { request } from '../../services/api';
import { useAuth } from '../../services/auth-context';
import { ApiError, errorMessage, zodFieldErrors } from '../../services/errors';
import { digitsOnly, formatCOP } from '../../utils/money';
import { colors, font, radius, space } from '../../theme';

type IconName = ComponentProps<typeof Ionicons>['name'];
type Condition = PropertyQuestionnaire['condition'];
type Lighting = PropertyQuestionnaire['lighting'];
type Security = PropertyQuestionnaire['security'];

interface Option<T extends string> {
  value: T;
  title: string;
  description: string;
  icon: IconName;
}

const TYPE_OPTIONS: Option<'APARTMENT' | 'HOUSE'>[] = [
  {
    value: 'APARTMENT',
    title: 'Apartamento',
    description: 'Vivienda en edificio.',
    icon: 'business',
  },
  { value: 'HOUSE', title: 'Casa', description: 'Vivienda independiente.', icon: 'home' },
];

const CONDITION_OPTIONS: Option<Condition>[] = [
  {
    value: 'NEW_OR_REMODELED',
    title: 'Nuevo o remodelado',
    description: 'Recién construido o renovado.',
    icon: 'sparkles',
  },
  {
    value: 'GOOD',
    title: 'Buen estado',
    description: 'Sin daños y al día.',
    icon: 'thumbs-up',
  },
  {
    value: 'REGULAR',
    title: 'Estado regular',
    description: 'Usado, con detalles por arreglar.',
    icon: 'construct',
  },
];

const LIGHTING_OPTIONS: Option<Lighting>[] = [
  { value: 'EXCELLENT', title: 'Excelente', description: 'Mucha luz natural.', icon: 'sunny' },
  { value: 'GOOD', title: 'Buena', description: 'Luz suficiente en el día.', icon: 'partly-sunny' },
  { value: 'BASIC', title: 'Básica', description: 'Poca luz natural.', icon: 'moon' },
];

const SECURITY_OPTIONS: Option<Security>[] = [
  {
    value: 'FULL',
    title: 'Completa',
    description: 'Portería, cámaras y alarmas.',
    icon: 'shield-checkmark',
  },
  {
    value: 'PARTIAL',
    title: 'Parcial',
    description: 'Algunas medidas de seguridad.',
    icon: 'shield-half',
  },
  { value: 'BASIC', title: 'Básica', description: 'Solo cierres de las puertas.', icon: 'lock-closed' },
];

const CONDITION_LABEL: Record<Condition, string> = {
  NEW_OR_REMODELED: 'Nuevo o remodelado',
  GOOD: 'Buen estado',
  REGULAR: 'Estado regular',
};
const LIGHTING_LABEL: Record<Lighting, string> = {
  EXCELLENT: 'Excelente',
  GOOD: 'Buena',
  BASIC: 'Básica',
};
const SECURITY_LABEL: Record<Security, string> = {
  FULL: 'Completa',
  PARTIAL: 'Parcial',
  BASIC: 'Básica',
};
const RULE_LABEL: Record<PropertyRuleType, string> = {
  PETS: 'Mascotas',
  SMOKERS: 'Fumadores',
  MAX_OCCUPANTS: 'Ocupantes',
  MIN_CONTRACT_DURATION: 'Contrato mínimo',
};

const MIN_PHOTOS = 3;
const MAX_PHOTOS = 6;
const EXAMPLE_PHOTOS = [
  'https://picsum.photos/seed/arriendo1/800/600',
  'https://picsum.photos/seed/arriendo2/800/600',
  'https://picsum.photos/seed/arriendo3/800/600',
];
const MAX_AMENITIES = 50;
const MAX_PRICE = 9_999_999_999;

/** Solo dígitos con signo menos inicial (piso: -2 es sótano). */
function signedDigitsOnly(text: string): string {
  const negative = text.trimStart().startsWith('-');
  const digits = text.replace(/\D/g, '');
  return negative && digits ? `-${digits}` : digits;
}

function requiredTextError(raw: string, max: number): string | undefined {
  const value = raw.trim();
  if (!value) {
    return 'Este campo es obligatorio.';
  }
  if (value.length > max) {
    return `Máximo ${max} caracteres.`;
  }
  return undefined;
}

function optionalTextError(raw: string, max: number): string | undefined {
  const value = raw.trim();
  if (value && value.length > max) {
    return `Máximo ${max} caracteres.`;
  }
  return undefined;
}

function intError(raw: string, min: number, max: number, required = true): string | undefined {
  const value = raw.trim();
  if (!value) {
    return required ? 'Este campo es obligatorio.' : undefined;
  }
  if (!/^-?\d+$/.test(value)) {
    return 'Escribe un número entero.';
  }
  const n = Number(value);
  if (!Number.isSafeInteger(n)) {
    return 'Número demasiado grande.';
  }
  if (n < min) {
    return min === 0 ? 'No puede ser negativo.' : `Debe ser al menos ${min}.`;
  }
  if (n > max) {
    return `Debe ser como máximo ${max}.`;
  }
  return undefined;
}

function priceError(digits: string): string | undefined {
  if (!digits) {
    return 'Este campo es obligatorio.';
  }
  const n = Number(digits);
  if (!Number.isSafeInteger(n) || n <= 0) {
    return 'Debe ser mayor a cero.';
  }
  if (n > MAX_PRICE) {
    return 'El precio máximo es $9.999.999.999.';
  }
  return undefined;
}

function areaError(raw: string): string | undefined {
  const value = raw.trim();
  if (!value) {
    return undefined;
  }
  if (!/^\d+(\.\d+)?$/.test(value)) {
    return 'Escribe un número válido, por ejemplo 80 o 80.5.';
  }
  const n = Number(value);
  if (n <= 0) {
    return 'Debe ser mayor a cero.';
  }
  if (n > 1_000_000) {
    return 'Debe ser como máximo 1000000.';
  }
  return undefined;
}

/** Valor de regla numérico: entero en texto, MAX_OCCUPANTS 1–20, MIN_CONTRACT_DURATION 1–60. */
function ruleCountError(raw: string, min: number, max: number): string | undefined {
  const value = raw.trim();
  if (!value) {
    return 'Este campo es obligatorio.';
  }
  if (!/^\d+$/.test(value)) {
    return 'Escribe un número entero.';
  }
  if (value.length > 100) {
    return 'Máximo 100 caracteres.';
  }
  const n = Number(value);
  if (!Number.isSafeInteger(n)) {
    return 'Número demasiado grande.';
  }
  if (n < min) {
    return `Debe ser al menos ${min}.`;
  }
  if (n > max) {
    return `Debe ser como máximo ${max}.`;
  }
  return undefined;
}

function photoUrlError(raw: string): string | undefined {
  const value = raw.trim();
  if (!value) {
    return 'Pega la URL de la foto.';
  }
  if (!value.startsWith('https://')) {
    return 'La URL debe empezar con https://';
  }
  if (value.length > 500) {
    return 'La URL puede tener máximo 500 caracteres.';
  }
  return undefined;
}

function amenityError(raw: string, count: number): string | undefined {
  const value = raw.trim();
  if (!value) {
    return 'Escribe una amenidad para agregarla.';
  }
  if (value.length > 100) {
    return 'Máximo 100 caracteres.';
  }
  if (count >= MAX_AMENITIES) {
    return `Puedes agregar hasta ${MAX_AMENITIES} amenidades.`;
  }
  return undefined;
}

/** Miniatura de foto con placeholder si la imagen no carga. */
function PhotoThumb({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <View style={styles.thumb} accessibilityLabel="Imagen no disponible">
        <Ionicons name="image-outline" size={20} color={colors.textMuted} />
      </View>
    );
  }
  return (
    <Image
      source={{ uri: url }}
      onError={() => setFailed(true)}
      style={styles.thumb}
      resizeMode="cover"
      accessibilityLabel="Vista previa de la foto"
    />
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

/**
 * Publicar o editar una propiedad en pasos cortos con barra de progreso (mismo
 * patrón que el cuestionario del inquilino). Con `?id=` se edita: el wizard se
 * precarga con GET /landlord/properties y el envío es PATCH (las fotos no se
 * editan, se salta su paso). Al salir a mitad de camino pide confirmación con
 * un modal propio (sin Alert ni window.confirm, que fallan en web). El envío es
 * uno solo, bloqueado con `submitting`.
 */
export default function PublishScreen() {
  const { status, user } = useAuth();
  const queryClient = useQueryClient();
  const { id: idParam } = useLocalSearchParams<{ id?: string }>();
  const editId = typeof idParam === 'string' && /^\d+$/.test(idParam) ? idParam : null;
  const isEdit = editId !== null;

  const [step, setStep] = useState(0);
  const [type, setType] = useState<'APARTMENT' | 'HOUSE' | null>(null);
  const [title, setTitle] = useState('');
  const [address, setAddress] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [priceDigits, setPriceDigits] = useState('');
  const [bedrooms, setBedrooms] = useState('');
  const [bathrooms, setBathrooms] = useState('');
  const [areaM2, setAreaM2] = useState('');
  const [floor, setFloor] = useState('');
  const [amenities, setAmenities] = useState<string[]>([]);
  const [amenityDraft, setAmenityDraft] = useState('');
  const [pets, setPets] = useState(false);
  const [smokers, setSmokers] = useState(false);
  const [maxOccupants, setMaxOccupants] = useState('');
  const [minDuration, setMinDuration] = useState('');
  const [condition, setCondition] = useState<Condition | null>(null);
  const [lighting, setLighting] = useState<Lighting | null>(null);
  const [security, setSecurity] = useState<Security | null>(null);
  const [hasLivingRoom, setHasLivingRoom] = useState<boolean | null>(null);
  const [hasDiningRoom, setHasDiningRoom] = useState<boolean | null>(null);
  const [hasParking, setHasParking] = useState<boolean | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [photoDraft, setPhotoDraft] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [prefilled, setPrefilled] = useState(false);

  // Misma clave que la lista: reutiliza la caché de react-query (sin endpoint nuevo).
  const propertyQuery = useQuery({
    queryKey: ['landlord-properties'],
    queryFn: () =>
      request<LandlordProperty[]>('/landlord/properties', {}, LandlordPropertySchema.array()),
    enabled: isEdit && status === 'authenticated' && user?.role === UserRole.LANDLORD,
  });
  const existing = isEdit
    ? (propertyQuery.data?.find((property) => property.id === editId) ?? null)
    : null;

  useEffect(() => {
    if (!isEdit || prefilled || !existing) {
      return;
    }
    const ruleValue = (ruleType: PropertyRuleType) =>
      existing.rules.find((rule) => rule.ruleType === ruleType)?.value;
    const petsValue = ruleValue('PETS');
    const smokersValue = ruleValue('SMOKERS');

    setType(existing.type);
    setTitle(existing.title ?? '');
    setAddress(existing.address);
    setNeighborhood(existing.neighborhood);
    setPriceDigits(digitsOnly(existing.price));
    setBedrooms(String(existing.bedrooms));
    setBathrooms(String(existing.bathrooms));
    setAreaM2(existing.areaM2 === null ? '' : String(existing.areaM2));
    setFloor(existing.floor === null ? '' : String(existing.floor));
    setAmenities(existing.amenities);
    setPets(petsValue === 'ALLOWED' || petsValue === 'SI');
    setSmokers(smokersValue === 'ALLOWED' || smokersValue === 'SI');
    setMaxOccupants(ruleValue('MAX_OCCUPANTS') ?? '');
    setMinDuration(ruleValue('MIN_CONTRACT_DURATION') ?? '');
    if (existing.questionnaire) {
      setCondition(existing.questionnaire.condition);
      setLighting(existing.questionnaire.lighting);
      setSecurity(existing.questionnaire.security);
      setHasLivingRoom(existing.questionnaire.hasLivingRoom);
      setHasDiningRoom(existing.questionnaire.hasDiningRoom);
      setHasParking(existing.questionnaire.hasParking);
    }
    setPhotos(
      [...existing.photos]
        .sort((a, b) => a.position - b.position)
        .map((photo) => photo.storageRef),
    );
    setPrefilled(true);
  }, [isEdit, prefilled, existing]);

  if (status === 'loading') {
    return <LoadingScreen />;
  }
  if (status === 'anonymous' || !user || user.role !== UserRole.LANDLORD) {
    return <Redirect href="/" />;
  }
  if (isEdit && propertyQuery.isLoading) {
    return <LoadingScreen />;
  }
  if (isEdit && (propertyQuery.isError || (propertyQuery.isSuccess && !existing))) {
    return (
      <Screen title="Editar propiedad" subtitle="No se pudo cargar la propiedad." footer={
        <Button
          label="Mis propiedades"
          onPress={() => router.replace('/landlord')}
          accessibilityHint="Vuelve a la lista de tus propiedades"
        />
      }>
        <View style={styles.formError} accessibilityLiveRegion="polite">
          <Ionicons name="alert-circle" size={18} color={colors.danger} />
          <Text style={styles.formErrorText}>
            {propertyQuery.isError && propertyQuery.error instanceof ApiError
              ? propertyQuery.error.message
              : 'La propiedad no existe o no te pertenece.'}
          </Text>
        </View>
      </Screen>
    );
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

  // En edición se salta el paso de fotos (no se editan); el resto es igual.
  const visibleSteps = isEdit ? [0, 1, 2, 4] : [0, 1, 2, 3, 4];
  const stepCount = visibleSteps.length;
  const currentIndex = visibleSteps.indexOf(step);

  const goTo = (nextStep: number) => {
    setFormError(null);
    setStep(nextStep);
  };

  const validateStep = (): boolean => {
    const errors: Record<string, string> = {};

    if (step === 0) {
      if (!type) errors.type = 'Elige una opción para continuar.';
      const titleError = optionalTextError(title, 255);
      if (titleError) errors.title = titleError;
      const addressError = requiredTextError(address, 255);
      if (addressError) errors.address = addressError;
      const neighborhoodError = requiredTextError(neighborhood, 100);
      if (neighborhoodError) errors.neighborhood = neighborhoodError;
      const priceFailure = priceError(priceDigits);
      if (priceFailure) errors.price = priceFailure;
      const bedroomsError = intError(bedrooms, 0, 32767);
      if (bedroomsError) errors.bedrooms = bedroomsError;
      const bathroomsError = intError(bathrooms, 0, 32767);
      if (bathroomsError) errors.bathrooms = bathroomsError;
      const areaFailure = areaError(areaM2);
      if (areaFailure) errors.areaM2 = areaFailure;
      const floorError = intError(floor, -200, 500, false);
      if (floorError) errors.floor = floorError;
    } else if (step === 1) {
      const occupantsError = ruleCountError(maxOccupants, MAX_OCCUPANTS_MIN, MAX_OCCUPANTS_MAX);
      if (occupantsError) errors.maxOccupants = occupantsError;
      const durationError = ruleCountError(
        minDuration,
        MIN_CONTRACT_DURATION_MIN,
        MIN_CONTRACT_DURATION_MAX,
      );
      if (durationError) errors.minDuration = durationError;
    } else if (step === 2) {
      if (!condition) errors.condition = 'Elige una opción para continuar.';
      if (!lighting) errors.lighting = 'Elige una opción para continuar.';
      if (!security) errors.security = 'Elige una opción para continuar.';
      if (hasLivingRoom === null) errors.hasLivingRoom = 'Elige Sí o No para continuar.';
      if (hasDiningRoom === null) errors.hasDiningRoom = 'Elige Sí o No para continuar.';
      if (hasParking === null) errors.hasParking = 'Elige Sí o No para continuar.';
    } else if (step === 3) {
      if (photos.length < MIN_PHOTOS) {
        errors.photo = `Agrega al menos ${String(MIN_PHOTOS)} fotos para publicar.`;
      } else if (photos.length > MAX_PHOTOS) {
        errors.photo = `Puedes agregar hasta ${String(MAX_PHOTOS)} fotos.`;
      }
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const rulesForSubmit = (): PropertyRuleInput[] => [
    { ruleType: 'PETS', value: pets ? 'ALLOWED' : 'NOT_ALLOWED' },
    { ruleType: 'SMOKERS', value: smokers ? 'ALLOWED' : 'NOT_ALLOWED' },
    { ruleType: 'MAX_OCCUPANTS', value: maxOccupants.trim() },
    { ruleType: 'MIN_CONTRACT_DURATION', value: minDuration.trim() },
  ];

  const buildDto = () => ({
    type,
    title: title.trim() || undefined,
    address: address.trim(),
    neighborhood: neighborhood.trim(),
    price: Number(priceDigits),
    bedrooms: Number(bedrooms),
    bathrooms: Number(bathrooms),
    areaM2: areaM2.trim() ? Number(areaM2) : undefined,
    floor: floor.trim() ? Number(floor) : undefined,
    amenities: amenities.length > 0 ? amenities : undefined,
    rules: rulesForSubmit(),
    photos: photos.map((storageRef, position) => ({ storageRef, position })),
    questionnaire: {
      condition,
      lighting,
      security,
      hasLivingRoom,
      hasDiningRoom,
      hasParking,
    },
  });

  const onNext = async () => {
    if (submitting) {
      return;
    }
    setFormError(null);
    if (!validateStep()) {
      return;
    }

    if (currentIndex < stepCount - 1) {
      goTo(visibleSteps[currentIndex + 1] ?? step);
      return;
    }

    const parsed = (isEdit ? UpdatePropertySchema : CreatePropertySchema).safeParse(buildDto());
    if (!parsed.success) {
      setFieldErrors(zodFieldErrors(parsed.error));
      setFormError('Revisa los datos marcados.');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const saved = await request<LandlordProperty>(
        isEdit ? `/landlord/properties/${editId}` : '/landlord/properties',
        { method: isEdit ? 'PATCH' : 'POST', body: parsed.data },
        LandlordPropertySchema,
      );
      await queryClient.invalidateQueries({ queryKey: ['landlord-properties'] });
      const score = saved.priceQualityScore;
      const query = [
        score === null ? null : `score=${String(score)}`,
        isEdit ? 'edited=1' : null,
      ]
        .filter((part) => part !== null)
        .join('&');
      router.replace(`/landlord/published${query ? `?${query}` : ''}`);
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

  const addAmenity = () => {
    const failure = amenityError(amenityDraft, amenities.length);
    if (failure) {
      setFieldError('amenity', failure);
      return;
    }
    setFieldError('amenity');
    setAmenities((current) => [...current, amenityDraft.trim()]);
    setAmenityDraft('');
  };

  const addPhoto = () => {
    const failure = photoUrlError(photoDraft);
    if (failure) {
      setFieldError('photo', failure);
      return;
    }
    if (photos.length >= MAX_PHOTOS) {
      setFieldError('photo', `Puedes agregar hasta ${MAX_PHOTOS} fotos.`);
      return;
    }
    setFieldError('photo');
    setPhotos((current) => [...current, photoDraft.trim()]);
    setPhotoDraft('');
  };

  const hasData =
    step > 0 ||
    type !== null ||
    Boolean(title || address || neighborhood || priceDigits || bedrooms || bathrooms || areaM2 || floor) ||
    amenities.length > 0 ||
    pets ||
    smokers ||
    Boolean(maxOccupants || minDuration) ||
    condition !== null ||
    lighting !== null ||
    security !== null ||
    hasLivingRoom !== null ||
    hasDiningRoom !== null ||
    hasParking !== null ||
    photos.length > 0;

  const isLast = currentIndex === stepCount - 1;

  const optionError = (field: string) =>
    fieldErrors[field] ? (
      <View accessibilityLiveRegion="polite" style={styles.optionError}>
        <Ionicons name="alert-circle" size={16} color={colors.danger} />
        <Text style={styles.optionErrorText}>{fieldErrors[field]}</Text>
      </View>
    ) : null;

  const yesNoGroup = (
    label: string,
    field: string,
    value: boolean | null,
    onChange: (next: boolean) => void,
    iconYes: IconName,
  ) => (
    <View style={styles.group} key={field}>
      <Text style={styles.groupLabel}>{label}</Text>
      {optionError(field)}
      <View style={styles.yesNoRow}>
        <View style={styles.yesNoHalf}>
          <ChoiceCard
            title="Sí"
            icon={iconYes}
            selected={value === true}
            onPress={() => {
              onChange(true);
              setFieldError(field);
            }}
            accessibilityHint={`Responde sí a ${label}`}
          />
        </View>
        <View style={styles.yesNoHalf}>
          <ChoiceCard
            title="No"
            icon="close-circle"
            selected={value === false}
            onPress={() => {
              onChange(false);
              setFieldError(field);
            }}
            accessibilityHint={`Responde no a ${label}`}
          />
        </View>
      </View>
    </View>
  );

  return (
    <Screen
      title={isEdit ? 'Editar propiedad' : 'Publicar propiedad'}
      subtitle={
        isEdit
          ? 'Actualiza los datos de tu arriendo; las fotos no se modifican.'
          : 'Cinco pasos cortos y tu arriendo queda disponible.'
      }
      scroll
      inlineFooter
      footer={
        <>
          <Button
            label={isLast ? (isEdit ? 'Guardar cambios' : 'Publicar propiedad') : 'Siguiente'}
            onPress={onNext}
            loading={submitting}
            accessibilityHint={
              isLast
                ? isEdit
                  ? 'Guarda los cambios de la propiedad'
                  : 'Publica tu propiedad'
                : 'Pasa al siguiente paso'
            }
          />
          <View style={styles.footerRow}>
            {step > 0 ? (
              <Button
                label="Atrás"
                variant="secondary"
                disabled={submitting}
                onPress={() => goTo(visibleSteps[currentIndex - 1] ?? step)}
                style={styles.footerHalf}
              />
            ) : null}
            <Button
              label="Cancelar"
              variant="secondary"
              disabled={submitting}
              onPress={() => {
                if (hasData) {
                  setConfirmExit(true);
                } else {
                  router.replace('/landlord');
                }
              }}
              style={styles.footerHalf}
            />
          </View>
        </>
      }
    >
      <ConfirmModal
        visible={confirmExit}
        title={isEdit ? '¿Salir de editar?' : '¿Salir de publicar?'}
        message={
          isEdit
            ? 'Si sales ahora, perderás los cambios que no hayas guardado.'
            : 'Si sales ahora, perderás todo lo que escribiste en este formulario.'
        }
        confirmLabel="Salir"
        cancelLabel="Seguir editando"
        confirmHint="Descarta lo que escribiste y sale"
        onConfirm={() => {
          setConfirmExit(false);
          router.replace('/landlord');
        }}
        onCancel={() => setConfirmExit(false)}
      />

      <ProgressBar
        label={`Paso ${String(currentIndex + 1)} de ${String(stepCount)}`}
        current={currentIndex + 1}
        total={stepCount}
      />

      {formError ? (
        <View accessibilityLiveRegion="polite" style={styles.formError}>
          <Ionicons name="alert-circle" size={18} color={colors.danger} />
          <Text style={styles.formErrorText}>{formError}</Text>
        </View>
      ) : null}

      {step === 0 ? (
        <>
          <Text style={styles.stepTitle}>Datos de tu propiedad</Text>
          <Text style={styles.stepHelp}>Empecemos por lo básico: tipo, dirección y precio.</Text>

          {optionError('type')}
          <View style={styles.group}>
            <Text style={styles.groupLabel}>Tipo de vivienda</Text>
            {TYPE_OPTIONS.map((option) => (
              <ChoiceCard
                key={option.value}
                title={option.title}
                description={option.description}
                icon={option.icon}
                selected={type === option.value}
                onPress={() => {
                  setType(option.value);
                  setFieldError('type');
                }}
                accessibilityHint={option.description}
              />
            ))}
          </View>

          <Input
            label="Título (opcional)"
            value={title}
            onChangeText={(text) => {
              setTitle(text);
              setFieldError('title');
            }}
            onBlur={() => setFieldError('title', optionalTextError(title, 255))}
            error={fieldErrors.title}
            hint="Máximo 255 caracteres. Si lo dejas vacío, usaremos el tipo y el barrio."
            placeholder="Ej. Apartamento luminoso en Chapinero"
          />
          <Input
            label="Dirección"
            value={address}
            onChangeText={(text) => {
              setAddress(text);
              setFieldError('address');
            }}
            onBlur={() => setFieldError('address', requiredTextError(address, 255))}
            error={fieldErrors.address}
            hint="Calle y número. Máximo 255 caracteres."
            placeholder="Ej. Cra. 13 # 63-42"
          />
          <Input
            label="Barrio"
            value={neighborhood}
            onChangeText={(text) => {
              setNeighborhood(text);
              setFieldError('neighborhood');
            }}
            onBlur={() => setFieldError('neighborhood', requiredTextError(neighborhood, 100))}
            error={fieldErrors.neighborhood}
            hint="Máximo 100 caracteres."
            placeholder="Ej. Chapinero"
          />
          <Input
            label="Precio mensual"
            value={formatCOP(priceDigits)}
            onChangeText={(text) => {
              setPriceDigits(digitsOnly(text));
              setFieldError('price');
            }}
            onBlur={() => setFieldError('price', priceError(priceDigits))}
            error={fieldErrors.price}
            hint="Escribe solo números; se formatea solo en pesos."
            keyboardType="numeric"
            placeholder="Ej. 1.500.000"
            accessibilityHint="Arriendo mensual en pesos colombianos"
          />
          <Input
            label="Habitaciones"
            value={bedrooms}
            onChangeText={(text) => {
              setBedrooms(digitsOnly(text));
              setFieldError('bedrooms');
            }}
            onBlur={() => setFieldError('bedrooms', intError(bedrooms, 0, 32767))}
            error={fieldErrors.bedrooms}
            hint="Número entero entre 0 y 32767."
            keyboardType="numeric"
            placeholder="Ej. 3"
          />
          <Input
            label="Baños"
            value={bathrooms}
            onChangeText={(text) => {
              setBathrooms(digitsOnly(text));
              setFieldError('bathrooms');
            }}
            onBlur={() => setFieldError('bathrooms', intError(bathrooms, 0, 32767))}
            error={fieldErrors.bathrooms}
            hint="Número entero entre 0 y 32767."
            keyboardType="numeric"
            placeholder="Ej. 2"
          />
          <Input
            label="Área en m² (opcional)"
            value={areaM2}
            onChangeText={(text) => {
              setAreaM2(text);
              setFieldError('areaM2');
            }}
            onBlur={() => setFieldError('areaM2', areaError(areaM2))}
            error={fieldErrors.areaM2}
            hint="Puede incluir decimales, por ejemplo 80.5. Máximo 1000000."
            keyboardType="numeric"
            placeholder="Ej. 80"
          />
          <Input
            label="Piso (opcional)"
            value={floor}
            onChangeText={(text) => {
              setFloor(signedDigitsOnly(text));
              setFieldError('floor');
            }}
            onBlur={() => setFieldError('floor', intError(floor, -200, 500, false))}
            error={fieldErrors.floor}
            hint="Número entero entre -200 y 500. En casas deja este campo vacío."
            keyboardType="numeric"
            placeholder="Ej. 4"
          />

          <View style={styles.group}>
            <Text style={styles.groupLabel}>Amenidades</Text>
            {fieldErrors.amenity ? (
              <View accessibilityLiveRegion="polite" style={styles.optionError}>
                <Ionicons name="alert-circle" size={16} color={colors.danger} />
                <Text style={styles.optionErrorText}>{fieldErrors.amenity}</Text>
              </View>
            ) : null}
            <Input
              label="Agregar amenidad"
              value={amenityDraft}
              onChangeText={(text) => {
                setAmenityDraft(text);
                setFieldError('amenity');
              }}
              onBlur={() =>
                setFieldError(
                  'amenity',
                  amenityDraft.trim()
                    ? amenityError(amenityDraft, amenities.length)
                    : undefined,
                )
              }
              hint="Máximo 50 amenidades de 100 caracteres cada una."
              placeholder="Ej. Ascensor"
            />
            <Button label="Agregar amenidad" variant="secondary" onPress={addAmenity} />
            <View style={styles.chips}>
              {amenities.map((item, index) => (
                <View key={`${item}-${String(index)}`} style={styles.chip}>
                  <Text style={styles.chipText}>{item}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Quitar amenidad ${item}`}
                    hitSlop={8}
                    onPress={() => setAmenities((current) => current.filter((_, i) => i !== index))}
                    style={styles.chipRemove}
                  >
                    <Ionicons name="close" size={16} color={colors.textMuted} />
                  </Pressable>
                </View>
              ))}
            </View>
          </View>
        </>
      ) : null}

      {step === 1 ? (
        <>
          <Text style={styles.stepTitle}>Reglas de la casa</Text>
          <Text style={styles.stepHelp}>Define las condiciones básicas del arriendo.</Text>

          <View style={styles.group}>
            <Toggle label="Se permiten mascotas" checked={pets} onChange={setPets} />
            <Toggle label="Se permite fumadores" checked={smokers} onChange={setSmokers} />
          </View>

          <Input
            label="Máximo de ocupantes"
            value={maxOccupants}
            onChangeText={(text) => {
              setMaxOccupants(digitsOnly(text));
              setFieldError('maxOccupants');
            }}
            onBlur={() =>
              setFieldError(
                'maxOccupants',
                ruleCountError(maxOccupants, MAX_OCCUPANTS_MIN, MAX_OCCUPANTS_MAX),
              )
            }
            error={fieldErrors.maxOccupants}
            hint={`Número entero entre ${String(MAX_OCCUPANTS_MIN)} y ${String(MAX_OCCUPANTS_MAX)}.`}
            keyboardType="numeric"
            placeholder="Ej. 4"
          />
          <Input
            label="Duración mínima del contrato (meses)"
            value={minDuration}
            onChangeText={(text) => {
              setMinDuration(digitsOnly(text));
              setFieldError('minDuration');
            }}
            onBlur={() =>
              setFieldError(
                'minDuration',
                ruleCountError(minDuration, MIN_CONTRACT_DURATION_MIN, MIN_CONTRACT_DURATION_MAX),
              )
            }
            error={fieldErrors.minDuration}
            hint={`Número entero entre ${String(MIN_CONTRACT_DURATION_MIN)} y ${String(
              MIN_CONTRACT_DURATION_MAX,
            )}, en meses. Por ejemplo 12.`}
            keyboardType="numeric"
            placeholder="Ej. 12"
          />
        </>
      ) : null}

      {step === 2 ? (
        <>
          <Text style={styles.stepTitle}>Cuestionario del inmueble</Text>
          <Text style={styles.stepHelp}>
            Con estas respuestas calculamos tu puntaje precio/calidad. Marca Sí o No en cada espacio.
          </Text>

          {yesNoGroup('¿Tiene sala?', 'hasLivingRoom', hasLivingRoom, setHasLivingRoom, 'tv')}
          {yesNoGroup('¿Tiene comedor?', 'hasDiningRoom', hasDiningRoom, setHasDiningRoom, 'restaurant')}
          {yesNoGroup('¿Tiene parqueadero?', 'hasParking', hasParking, setHasParking, 'car')}

          <View style={styles.group}>
            <Text style={styles.groupLabel}>Estado del inmueble</Text>
            {optionError('condition')}
            {CONDITION_OPTIONS.map((option) => (
              <ChoiceCard
                key={option.value}
                title={option.title}
                description={option.description}
                icon={option.icon}
                selected={condition === option.value}
                onPress={() => {
                  setCondition(option.value);
                  setFieldError('condition');
                }}
                accessibilityHint={option.description}
              />
            ))}
          </View>

          <View style={styles.group}>
            <Text style={styles.groupLabel}>Iluminación</Text>
            {optionError('lighting')}
            {LIGHTING_OPTIONS.map((option) => (
              <ChoiceCard
                key={option.value}
                title={option.title}
                description={option.description}
                icon={option.icon}
                selected={lighting === option.value}
                onPress={() => {
                  setLighting(option.value);
                  setFieldError('lighting');
                }}
                accessibilityHint={option.description}
              />
            ))}
          </View>

          <View style={styles.group}>
            <Text style={styles.groupLabel}>Seguridad</Text>
            {optionError('security')}
            {SECURITY_OPTIONS.map((option) => (
              <ChoiceCard
                key={option.value}
                title={option.title}
                description={option.description}
                icon={option.icon}
                selected={security === option.value}
                onPress={() => {
                  setSecurity(option.value);
                  setFieldError('security');
                }}
                accessibilityHint={option.description}
              />
            ))}
          </View>
        </>
      ) : null}

      {step === 3 ? (
        <>
          <Text style={styles.stepTitle}>Fotos</Text>
          <Text style={styles.stepHelp}>
            Pega entre {String(MIN_PHOTOS)} y {String(MAX_PHOTOS)} URLs de imágenes (https) para
            publicar.
          </Text>

          <Input
            label="URL de la foto"
            value={photoDraft}
            onChangeText={(text) => {
              setPhotoDraft(text);
              setFieldError('photo');
            }}
            onBlur={() =>
              setFieldError(
                'photo',
                photoDraft.trim() ? photoUrlError(photoDraft) : undefined,
              )
            }
            error={fieldErrors.photo}
            hint={`Entre ${String(MIN_PHOTOS)} y ${String(
              MAX_PHOTOS,
            )} fotos, una URL https de hasta 500 caracteres cada una.`}
            placeholder="https://ejemplo.com/foto.jpg"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
          <View style={styles.photoActions}>
            <View style={styles.photoAction}>
              <Button label="Agregar foto" variant="secondary" onPress={addPhoto} />
            </View>
            <View style={styles.photoAction}>
              <Button
                label="Usar fotos de ejemplo"
                variant="secondary"
                accessibilityHint="Rellena la lista con tres fotos de ejemplo"
                onPress={() => {
                  setPhotos(EXAMPLE_PHOTOS);
                  setFieldError('photo');
                }}
              />
            </View>
          </View>

          <View style={styles.list}>
            {photos.map((url, index) => (
              <NeuSurface
                key={`${url}-${String(index)}`}
                variant="pressed"
                radius={radius.md}
                style={styles.photoRow}
              >
                <PhotoThumb url={url} />
                <View style={styles.photoInfo}>
                  <Text style={styles.photoIndex}>Foto {index + 1}</Text>
                  <Text style={styles.photoUrl} numberOfLines={1}>
                    {url}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Quitar foto ${index + 1}`}
                  hitSlop={8}
                  onPress={() => setPhotos((current) => current.filter((_, i) => i !== index))}
                  style={styles.chipRemove}
                >
                  <Ionicons name="close-circle" size={24} color={colors.textMuted} />
                </Pressable>
              </NeuSurface>
            ))}
          </View>
        </>
      ) : null}

      {step === 4 ? (
        <>
          <Text style={styles.stepTitle}>Revisa antes de publicar</Text>
          <Text style={styles.stepHelp}>Si algo está mal, vuelve y corrígelo. Nada se envía hasta que publiques.</Text>

          <NeuSurface variant="raised" radius={radius.lg} style={styles.summary}>
            <SummaryRow label="Tipo" value={type === 'HOUSE' ? 'Casa' : 'Apartamento'} />
            <SummaryRow label="Título" value={title.trim() || 'Sin título'} />
            <SummaryRow label="Dirección" value={address.trim()} />
            <SummaryRow label="Barrio" value={neighborhood.trim()} />
            <SummaryRow label="Precio mensual" value={`$${formatCOP(priceDigits)}`} />
            <SummaryRow label="Habitaciones" value={bedrooms} />
            <SummaryRow label="Baños" value={bathrooms} />
            <SummaryRow label="Área" value={areaM2.trim() ? `${areaM2.trim()} m²` : 'Sin informar'} />
            <SummaryRow label="Piso" value={floor.trim() || 'Sin informar'} />
            <SummaryRow
              label="Amenidades"
              value={amenities.length > 0 ? amenities.join(', ') : 'Ninguna'}
            />
            {rulesForSubmit().map((rule) => (
              <SummaryRow
                key={rule.ruleType}
                label={RULE_LABEL[rule.ruleType]}
                value={propertyRuleToText(rule)}
              />
            ))}
            <SummaryRow label="Sala" value={hasLivingRoom ? 'Sí' : 'No'} />
            <SummaryRow label="Comedor" value={hasDiningRoom ? 'Sí' : 'No'} />
            <SummaryRow label="Parqueadero" value={hasParking ? 'Sí' : 'No'} />
            <SummaryRow
              label="Estado"
              value={condition ? CONDITION_LABEL[condition] : ''}
            />
            <SummaryRow label="Iluminación" value={lighting ? LIGHTING_LABEL[lighting] : ''} />
            <SummaryRow label="Seguridad" value={security ? SECURITY_LABEL[security] : ''} />
            <SummaryRow
              label="Fotos"
              value={
                isEdit
                  ? `${String(photos.length)} fotos (no se editan)`
                  : photos.length >= MIN_PHOTOS
                    ? `${String(photos.length)} fotos`
                    : `${String(photos.length)} (mínimo ${String(MIN_PHOTOS)})`
              }
            />
          </NeuSurface>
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
  group: {
    gap: space.sm,
    width: '100%',
  },
  groupLabel: {
    fontSize: font.body,
    fontWeight: font.weights.semibold,
    color: colors.text,
  },
  yesNoRow: {
    flexDirection: 'row',
    gap: space.sm,
  },
  yesNoHalf: {
    flex: 1,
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
  footerRow: {
    flexDirection: 'row',
    gap: space.sm,
  },
  footerHalf: {
    flex: 1,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.shadowDark,
    paddingLeft: space.md,
    paddingRight: space.sm,
    paddingVertical: space.xs,
    minHeight: 44,
  },
  chipText: {
    fontSize: font.small,
    fontWeight: font.weights.semibold,
    color: colors.text,
  },
  chipRemove: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    gap: space.sm,
    width: '100%',
  },
  photoActions: {
    flexDirection: 'row',
    gap: space.sm,
    width: '100%',
  },
  photoAction: {
    flex: 1,
  },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.sm,
  },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.shadowDark,
  },
  photoInfo: {
    flex: 1,
    gap: space.xs,
  },
  photoIndex: {
    fontSize: font.small,
    fontWeight: font.weights.semibold,
    color: colors.secondary,
  },
  photoUrl: {
    fontSize: font.small,
    fontWeight: font.weights.regular,
    color: colors.textMuted,
  },
  summary: {
    padding: space.md,
    gap: space.sm,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: space.md,
  },
  summaryLabel: {
    fontSize: font.small,
    fontWeight: font.weights.regular,
    color: colors.textMuted,
  },
  summaryValue: {
    flex: 1,
    fontSize: font.small,
    fontWeight: font.weights.semibold,
    color: colors.text,
    textAlign: 'right',
  },
});
