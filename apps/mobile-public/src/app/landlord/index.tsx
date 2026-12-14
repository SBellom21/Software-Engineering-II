import { LandlordPropertySchema, UserRole, type LandlordProperty } from '@arriendos/api-types';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../../components/Button';
import { ConfirmModal } from '../../components/ConfirmModal';
import { LoadingScreen } from '../../components/LoadingScreen';
import { NeuSurface } from '../../components/NeuSurface';
import { PropertyCard } from '../../components/PropertyCard';
import { Screen } from '../../components/Screen';
import { request } from '../../services/api';
import { useAuth } from '../../services/auth-context';
import { ApiError, errorMessage } from '../../services/errors';
import { colors, font, radius, space } from '../../theme';

/**
 * Inicio del arrendador: lista "Mis propiedades" (GET /landlord/properties)
 * con el botón de publicar siempre visible al pie. Guard: sin sesión o rol
 * distinto de LANDLORD → la puerta /.
 */
export default function LandlordHome() {
  const { status, user, logout } = useAuth();
  const queryClient = useQueryClient();
  const [toDeactivate, setToDeactivate] = useState<LandlordProperty | null>(null);
  const [deactivating, setDeactivating] = useState(false);
  const [deactivateError, setDeactivateError] = useState<string | null>(null);

  const properties = useQuery({
    queryKey: ['landlord-properties'],
    queryFn: () =>
      request<LandlordProperty[]>('/landlord/properties', {}, LandlordPropertySchema.array()),
    enabled: status === 'authenticated' && user?.role === UserRole.LANDLORD,
  });

  if (status === 'loading') {
    return <LoadingScreen />;
  }
  if (status === 'anonymous' || !user) {
    return <Redirect href="/" />;
  }
  if (user.role !== UserRole.LANDLORD) {
    return <Redirect href="/" />;
  }

  const onLogout = async () => {
    await logout();
    router.replace('/');
  };

  const goPublish = () => router.push('/landlord/publish');

  const askDeactivate = (property: LandlordProperty) => {
    setDeactivateError(null);
    setToDeactivate(property);
  };

  const confirmDeactivate = async () => {
    if (!toDeactivate || deactivating) {
      return;
    }
    setDeactivating(true);
    setDeactivateError(null);
    try {
      await request(
        `/landlord/properties/${toDeactivate.id}/deactivate`,
        { method: 'POST' },
        LandlordPropertySchema,
      );
      await queryClient.invalidateQueries({ queryKey: ['landlord-properties'] });
      setToDeactivate(null);
    } catch (error) {
      setDeactivateError(
        error instanceof ApiError ? error.message : errorMessage(undefined),
      );
    } finally {
      setDeactivating(false);
    }
  };

  const footer = (
    <>
      <Button
        label="Publicar propiedad"
        onPress={goPublish}
        accessibilityHint="Abre el formulario para publicar un nuevo arriendo"
      />
      <Button
        label="Cerrar sesión"
        variant="secondary"
        accessibilityHint="Cierra la sesión y vuelve a elegir rol"
        onPress={onLogout}
      />
    </>
  );

  if (properties.isLoading) {
    return <LoadingScreen />;
  }

  const list = properties.data ?? [];

  return (
    <Screen title="Mis propiedades" subtitle="Publica y gestiona tus arriendos." scroll footer={footer}>
      {properties.isError ? (
        <View style={styles.errorBox} accessibilityLiveRegion="polite">
          <Ionicons name="alert-circle" size={18} color={colors.danger} />
          <Text style={styles.errorText}>
            {properties.error instanceof ApiError
              ? properties.error.message
              : errorMessage(undefined)}
          </Text>
          <Button
            label="Reintentar"
            variant="secondary"
            onPress={() => properties.refetch()}
            accessibilityHint="Vuelve a cargar tus propiedades"
          />
        </View>
      ) : null}

      {!properties.isError && list.length === 0 ? (
        <NeuSurface variant="raised" radius={radius.lg} style={styles.empty}>
          <NeuSurface variant="raised" radius={radius.pill} style={styles.emptyIcon}>
            <Ionicons name="home" size={28} color={colors.secondary} />
          </NeuSurface>
          <Text style={styles.emptyTitle}>Aún no tienes propiedades</Text>
          <Text style={styles.emptyText}>
            Publica tu primer arriendo y empieza a recibir solicitudes de inquilinos.
          </Text>
          <Button
            label="Publicar mi primera propiedad"
            onPress={goPublish}
            accessibilityHint="Abre el formulario para publicar tu primer arriendo"
          />
        </NeuSurface>
      ) : null}

      {list.map((property) => (
        <PropertyCard
          key={property.id}
          property={property}
          onEdit={
            property.status !== 'DEACTIVATED'
              ? () => router.push(`/landlord/publish?id=${property.id}`)
              : undefined
          }
          onDeactivate={
            property.status !== 'DEACTIVATED' ? () => askDeactivate(property) : undefined
          }
        />
      ))}

      <ConfirmModal
        visible={toDeactivate !== null}
        title="¿Desactivar la propiedad?"
        message="Dejará de aparecer en el feed y se cerrarán las solicitudes pendientes. No se puede desactivar si tiene un contrato activo."
        confirmLabel="Desactivar"
        cancelLabel="Cancelar"
        confirmHint="Desactiva la propiedad de forma permanente"
        loading={deactivating}
        error={deactivateError}
        onConfirm={confirmDeactivate}
        onCancel={() => {
          if (!deactivating) {
            setToDeactivate(null);
            setDeactivateError(null);
          }
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  empty: {
    padding: space.lg,
    gap: space.md,
    alignItems: 'center',
  },
  emptyIcon: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: font.h2,
    fontWeight: font.weights.bold,
    color: colors.text,
    textAlign: 'center',
  },
  emptyText: {
    fontSize: font.body,
    fontWeight: font.weights.regular,
    color: colors.textMuted,
    textAlign: 'center',
  },
  errorBox: {
    gap: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.danger,
    padding: space.sm + 4,
  },
  errorText: {
    fontSize: font.small,
    fontWeight: font.weights.regular,
    color: colors.danger,
  },
});
