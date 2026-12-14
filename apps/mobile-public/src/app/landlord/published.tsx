import { UserRole } from '@arriendos/api-types';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../../components/Button';
import { LoadingScreen } from '../../components/LoadingScreen';
import { NeuSurface } from '../../components/NeuSurface';
import { Screen } from '../../components/Screen';
import { ScoreCircle } from '../../components/ScoreCircle';
import { useAuth } from '../../services/auth-context';
import { colors, font, radius, space } from '../../theme';

/** Lee el puntaje de la URL; solo dígitos 0–100, si no, se muestra sin badge. */
function scoreFromParam(value: string | string[] | undefined): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !/^\d{1,3}$/.test(raw)) {
    return null;
  }
  const score = Number(raw);
  return score <= 100 ? score : null;
}

/**
 * Éxito tras publicar: muestra el puntaje precio/calidad en el círculo
 * violeta. La lista se invalidó al publicar, así que "Mis propiedades" llega
 * refrescada.
 */
export default function PublishedScreen() {
  const { status, user } = useAuth();
  const params = useLocalSearchParams<{ score?: string | string[]; edited?: string | string[] }>();
  const score = scoreFromParam(params.score);
  const edited = Array.isArray(params.edited) ? params.edited[0] : params.edited;

  if (status === 'loading') {
    return <LoadingScreen />;
  }
  if (status === 'anonymous' || !user) {
    return <Redirect href="/" />;
  }
  if (user.role !== UserRole.LANDLORD) {
    return <Redirect href="/" />;
  }

  return (
    <Screen
      title={edited === '1' ? '¡Cambios guardados!' : '¡Propiedad publicada!'}
      subtitle={
        edited === '1'
          ? 'Tu propiedad se actualizó con los nuevos datos.'
          : 'Tu arriendo ya está disponible para los inquilinos.'
      }
      footer={
        <Button
          label="Mis propiedades"
          onPress={() => router.replace('/landlord')}
          accessibilityHint="Vuelve a la lista de tus propiedades"
        />
      }
      inlineFooter
    >
      <View style={styles.result}>
        {score !== null ? (
          <ScoreCircle score={score} caption="Precio y calidad de tu propiedad" />
        ) : (
          <NeuSurface variant="raised" radius={radius.pill} style={styles.noScore}>
            <Text style={styles.noScoreText}>Sin puntaje disponible</Text>
          </NeuSurface>
        )}
        <Text style={styles.note}>
          Este puntaje compara tu precio con el promedio del barrio y lo que ofrece la propiedad.
          Siempre puedes mejorarlo más adelante.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  result: {
    alignItems: 'center',
    gap: space.md,
    paddingTop: space.md,
  },
  noScore: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  noScoreText: {
    fontSize: font.body,
    fontWeight: font.weights.semibold,
    color: colors.textMuted,
  },
  note: {
    fontSize: font.small,
    fontWeight: font.weights.regular,
    color: colors.textMuted,
    textAlign: 'center',
  },
});
