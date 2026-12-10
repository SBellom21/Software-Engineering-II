import { PublicRegisterRole } from '@arriendos/api-types';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { Button } from '../../components/Button';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Screen } from '../../components/Screen';
import { colors } from '../../theme/colors';
import { AccountSelectionResponse } from './auth-api';
import { RoleCard } from './RoleCard';
import { ROLE_INFO } from './roles';

interface ProfileSelectorModalProps {
  /** null = cerrado. */
  selection: AccountSelectionResponse | null;
  loading: boolean;
  error: string | null;
  onSelect: (role: PublicRegisterRole) => void;
  onCancel: () => void;
}

/** RF-01: aparece cuando el mismo correo tiene cuenta de arrendatario y de arrendador. */
export function ProfileSelectorModal({
  selection,
  loading,
  error,
  onSelect,
  onCancel,
}: ProfileSelectorModalProps) {
  const fullName = selection?.accounts[0]?.fullName.trim() ?? '';
  const words = fullName.split(/\s+/);
  const initials = words
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');

  return (
    <Modal visible={selection !== null} animationType="slide" onRequestClose={onCancel}>
      <Screen>
        <View style={styles.avatar} importantForAccessibility="no-hide-descendants">
          <Text style={styles.initials}>{initials}</Text>
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          Hola de nuevo, {words[0]}
        </Text>
        <Text style={styles.subtitle}>Tienes dos perfiles. Elige cuál quieres usar ahora.</Text>
        <ErrorBanner message={error} />
        {selection?.accounts.map(({ role }) => (
          <RoleCard
            key={role}
            role={role}
            title={`Perfil de ${ROLE_INFO[role].name.toLowerCase()}`}
            description={ROLE_INFO[role].description}
            disabled={loading}
            onPress={() => onSelect(role)}
          />
        ))}
        <View style={styles.note}>
          <Text style={styles.noteText}>
            Cada perfil es independiente: tiene sus propios datos, puntaje, calificaciones e
            historial.
          </Text>
        </View>
        <View style={styles.spacer} />
        <Button title="Cancelar" variant="link" onPress={onCancel} disabled={loading} />
      </Screen>
    </Modal>
  );
}

const styles = StyleSheet.create({
  avatar: {
    alignSelf: 'center',
    width: 74,
    height: 74,
    borderRadius: 37,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  initials: { fontSize: 26, fontWeight: '800', color: colors.primary },
  title: {
    marginTop: 18,
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center',
    color: colors.text,
  },
  subtitle: {
    marginTop: 8,
    marginBottom: 28,
    fontSize: 16,
    lineHeight: 23,
    textAlign: 'center',
    color: colors.textMuted,
  },
  note: { padding: 16, borderRadius: 14, backgroundColor: '#edf0ee' },
  noteText: { fontSize: 14, lineHeight: 21, color: colors.text },
  spacer: { flex: 1, minHeight: 24 },
});
