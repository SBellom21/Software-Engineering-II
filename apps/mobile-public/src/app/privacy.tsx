import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ApiProblemError } from '../services/api-client';
import { requestDataDeletion } from '../services/verification.service';

export default function PrivacyDeletionScreen() {
  const router = useRouter();
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);

  const handleDelete = () => {
    Alert.alert(
      'Eliminar mis datos (Ley 1581)',
      'Tus datos personales, fotos y documentos serán purgados en máximo 48 horas si no tienes arriendos activos.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Confirmar solicitud',
          style: 'destructive',
          onPress: async () => {
            setLoading(true);
            try {
              const res = await requestDataDeletion({ reason: reason.trim() || undefined });
              Alert.alert(
                'Solicitud registrada',
                `Estado: ${res.status}. Plazo límite: ${new Date(res.deadlineAt).toLocaleString('es-CO')}`,
                [{ text: 'Entendido', onPress: () => router.back() }],
              );
            } catch (err) {
              const msg =
                err instanceof ApiProblemError ? err.problem.detail : 'No se pudo registrar.';
              Alert.alert('No permitido', msg);
            } finally {
              setLoading(false);
            }
          },
        },
      ],
    );
  };

  return (
    <View style={styles.container}>
      <Pressable onPress={() => router.back()}>
        <Text style={styles.backText}>← Volver</Text>
      </Pressable>
      <Text style={styles.eyebrow}>HABEAS DATA · LEY 1581</Text>
      <Text style={styles.title}>Eliminar mis datos</Text>
      <Text style={styles.desc}>
        Puedes solicitar la anonimización de tu cuenta y el borrado de archivos en bóveda. El
        proceso se completa en máximo 48 horas siempre que no exista un contrato ACTIVE.
      </Text>

      <TextInput
        style={styles.input}
        value={reason}
        onChangeText={setReason}
        placeholder="Motivo (opcional)"
        multiline
      />

      <Pressable style={styles.btn} onPress={handleDelete} disabled={loading}>
        {loading ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text style={styles.btnText}>Solicitar eliminación de datos</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4EFE6', paddingHorizontal: 20, paddingTop: 48 },
  backText: { color: '#B85A2A', fontWeight: '700', fontSize: 14, marginBottom: 18 },
  eyebrow: { fontSize: 11, fontWeight: '700', color: '#B85A2A', marginBottom: 4 },
  title: { fontSize: 24, fontWeight: '800', color: '#18272D', marginBottom: 8 },
  desc: { fontSize: 14, color: '#4A5960', marginBottom: 18 },
  input: {
    backgroundColor: '#FBF8F3',
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 10,
    padding: 12,
    minHeight: 80,
    marginBottom: 16,
  },
  btn: {
    backgroundColor: '#991B1B',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  btnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
});
