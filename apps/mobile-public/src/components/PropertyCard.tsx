import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { LandlordProperty } from '@arriendos/api-types';
import { Button } from './Button';
import { NeuSurface } from './NeuSurface';
import { formatDecimalCOP } from '../utils/money';
import { colors, font, radius, space } from '../theme';

type Status = LandlordProperty['status'];

const STATUS_META: Record<
  Status,
  { label: string; color: string; icon: 'checkmark-circle' | 'time' | 'pause-circle' }
> = {
  AVAILABLE: { label: 'Disponible', color: colors.success, icon: 'checkmark-circle' },
  OCCUPIED: { label: 'Ocupada', color: colors.secondary, icon: 'time' },
  DEACTIVATED: { label: 'Desactivada', color: colors.textMuted, icon: 'pause-circle' },
};

const TYPE_LABEL: Record<LandlordProperty['type'], string> = {
  APARTMENT: 'Apartamento',
  HOUSE: 'Casa',
};

interface PropertyCardProps {
  property: LandlordProperty;
  /** Abre el wizard en modo edición; sin botón si no es editable. */
  onEdit?: () => void;
  /** Pide confirmación (ConfirmModal) y desactiva; sin botón si ya está desactivada. */
  onDeactivate?: () => void;
}

/**
 * Tarjeta "Mis propiedades" (receta Property card de la skill): foto con
 * placeholder si no hay o si la URL falla, precio en pesos, barrio, habitaciones
 * y baños, badge de priceQualityScore y estado SIEMPRE con texto, nunca solo
 * color.
 */
export function PropertyCard({ property, onEdit, onDeactivate }: PropertyCardProps) {
  const [photoFailed, setPhotoFailed] = useState(false);

  const status = STATUS_META[property.status];
  const photo = [...property.photos].sort((a, b) => a.position - b.position)[0];
  const showPhoto = Boolean(photo) && !photoFailed;
  const score = property.priceQualityScore;

  return (
    <NeuSurface variant="raised" radius={radius.lg} style={styles.card}>
      {showPhoto && photo ? (
        <Image
          source={{ uri: photo.storageRef }}
          onError={() => setPhotoFailed(true)}
          style={styles.photo}
          resizeMode="cover"
          accessibilityLabel={`Foto de ${property.title ?? property.neighborhood}`}
        />
      ) : (
        <View style={[styles.photo, styles.photoPlaceholder]} accessibilityRole="image" accessibilityLabel="Sin foto">
          <Ionicons name="image-outline" size={40} color={colors.textMuted} />
          <Text style={styles.photoText}>Sin foto</Text>
        </View>
      )}

      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={2}>
            {property.title ?? `${TYPE_LABEL[property.type]} sin título`}
          </Text>
          <NeuSurface
            variant="raised"
            radius={radius.pill}
            border={{ width: 1, color: score === null ? colors.shadowDark : colors.secondary }}
            style={styles.scoreBadge}
          >
            <Text
              accessibilityLabel={
                score === null ? 'Sin puntaje precio/calidad todavía' : `Precio y calidad: ${score} de 100`
              }
              style={[styles.scoreText, score === null ? styles.scoreTextEmpty : null]}
            >
              {score === null ? 'Sin puntaje' : `Precio/calidad ${score}`}
            </Text>
          </NeuSurface>
        </View>

        <View style={styles.metaRow}>
          <Ionicons name="location-outline" size={16} color={colors.textMuted} />
          <Text style={styles.neighborhood} numberOfLines={1}>
            {property.neighborhood}
          </Text>
        </View>

        <Text
          accessibilityLabel={`Arriendo en ${formatDecimalCOP(property.price)} pesos colombianos`}
          style={styles.price}
        >
          ${formatDecimalCOP(property.price)}
        </Text>

        <Text style={styles.meta}>
          {property.bedrooms} {property.bedrooms === 1 ? 'habitación' : 'habitaciones'} ·{' '}
          {property.bathrooms} {property.bathrooms === 1 ? 'baño' : 'baños'}
          {property.areaM2 !== null ? ` · ${property.areaM2} m²` : ''}
        </Text>

        <View style={styles.statusRow}>
          <Ionicons name={status.icon} size={16} color={status.color} />
          <Text accessibilityLabel={`Estado: ${status.label}`} style={[styles.status, { color: status.color }]}>
            {status.label}
          </Text>
        </View>

        {onEdit || onDeactivate ? (
          <View style={styles.actions}>
            {onEdit ? (
              <View style={styles.actionHalf}>
                <Button
                  label="Editar"
                  variant="secondary"
                  onPress={onEdit}
                  accessibilityHint="Abre el formulario para editar esta propiedad"
                />
              </View>
            ) : null}
            {onDeactivate ? (
              <View style={styles.actionHalf}>
                <Button
                  label="Desactivar"
                  variant="secondary"
                  onPress={onDeactivate}
                  accessibilityHint="Pide confirmación y desactiva la propiedad"
                />
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </NeuSurface>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    overflow: 'hidden',
  },
  photo: {
    width: '100%',
    height: 160,
    borderRadius: radius.lg,
  },
  photoPlaceholder: {
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    borderWidth: 1,
    borderColor: colors.shadowDark,
  },
  photoText: {
    fontSize: font.small,
    fontWeight: font.weights.regular,
    color: colors.textMuted,
  },
  body: {
    padding: space.md,
    gap: space.sm,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
  },
  title: {
    flex: 1,
    fontSize: font.body,
    fontWeight: font.weights.bold,
    color: colors.text,
  },
  scoreBadge: {
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
  },
  scoreText: {
    fontSize: font.small,
    fontWeight: font.weights.semibold,
    color: colors.secondary,
  },
  scoreTextEmpty: {
    color: colors.textMuted,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  neighborhood: {
    flex: 1,
    fontSize: font.small,
    fontWeight: font.weights.regular,
    color: colors.textMuted,
  },
  price: {
    fontSize: font.h2,
    fontWeight: font.weights.bold,
    color: colors.text,
  },
  meta: {
    fontSize: font.small,
    fontWeight: font.weights.regular,
    color: colors.textMuted,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  status: {
    fontSize: font.small,
    fontWeight: font.weights.semibold,
  },
  actions: {
    flexDirection: 'row',
    gap: space.sm,
  },
  actionHalf: {
    flex: 1,
  },
});
