import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  CreateVerificationRequestDto,
  PublicRegisterRole,
  VerificationTarget,
} from '@arriendos/api-types';
import { useAuth } from '../context/AuthContext';
import { ApiProblemError } from '../services/api-client';
import {
  createVerificationRequest,
  listMyVerifications,
  VerificationRequestItem,
} from '../services/verification.service';

export default function VerificationScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ propertyId?: string }>();
  const propertyId = params.propertyId ? String(params.propertyId) : undefined;

  const [items, setItems] = useState<VerificationRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listMyVerifications();
      setItems(res.items);
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'No se pudieron cargar tus tickets.';
      Alert.alert('Verificación', msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async () => {
    if (!user || creating) return;
    setCreating(true);
    try {
      const dto: CreateVerificationRequestDto =
        user.role === PublicRegisterRole.LANDLORD && propertyId
          ? { target: VerificationTarget.PROPERTY, propertyId }
          : { target: VerificationTarget.USER };

      const created = await createVerificationRequest(dto);
      setItems((prev) => [created, ...prev]);
      Alert.alert(
        `Radicado ${created.ticketCode}`,
        `Envía tus documentos a ${created.mailto.to} sin cambiar el asunto.`,
        [
          { text: 'Cerrar', style: 'cancel' },
          { text: 'Abrir correo', onPress: () => void Linking.openURL(created.mailto.url) },
        ],
      );
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'No se pudo crear el radicado.';
      Alert.alert('Error', msg);
    } finally {
      setCreating(false);
    }
  };

  const canCreate =
    user?.role === PublicRegisterRole.TENANT ||
    (user?.role === PublicRegisterRole.LANDLORD && Boolean(propertyId));

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.backText}>← Volver</Text>
        </Pressable>
        <Text style={styles.title}>Verificación KYC</Text>
        <Pressable onPress={load}>
          <Text style={styles.refreshText}>Actualizar</Text>
        </Pressable>
      </View>

      <View style={styles.infoBox}>
        <Text style={styles.infoTitle}>Envío 100% por correo electrónico</Text>
        <Text style={styles.infoText}>
          {user?.role === PublicRegisterRole.TENANT
            ? 'Inquilino: adjunta tu cédula (ambas caras) y certificado laboral o extractos (3 meses).'
            : 'Arrendador: adjunta cédula, Certificado de Tradición y Libertad (<= 30 días) o escritura y recibo público.'}
        </Text>
      </View>

      {canCreate && (
        <Pressable style={styles.createBtn} onPress={handleCreate} disabled={creating}>
          <Text style={styles.createText}>
            {creating ? 'Generando radicado...' : 'Generar radicado de verificación'}
          </Text>
        </Pressable>
      )}

      {loading ? (
        <ActivityIndicator size="large" color="#18272D" style={{ marginTop: 32 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={
            <Text style={styles.empty}>No tienes solicitudes de verificación todavía.</Text>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Text style={styles.ticket}>{item.ticketCode}</Text>
              <Text style={styles.meta}>
                Tipo: {item.target} · Estado: {item.status} · Docs: {item.documentsReceived}
              </Text>
              {item.rejectionReason && (
                <Text style={styles.reject}>Motivo rechazo: {item.rejectionReason}</Text>
              )}
              <Pressable
                style={styles.mailBtn}
                onPress={() => void Linking.openURL(item.mailto.url)}
              >
                <Text style={styles.mailText}>Enviar documentos por correo</Text>
              </Pressable>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4EFE6', paddingHorizontal: 18, paddingTop: 46 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  backText: { color: '#B85A2A', fontWeight: '700', fontSize: 14 },
  title: { fontSize: 18, fontWeight: '800', color: '#18272D' },
  refreshText: { color: '#18272D', fontWeight: '700', fontSize: 13 },
  infoBox: {
    backgroundColor: '#FBF8F3',
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  infoTitle: { fontSize: 14, fontWeight: '800', color: '#18272D', marginBottom: 4 },
  infoText: { fontSize: 13, color: '#4A5960' },
  createBtn: {
    backgroundColor: '#B85A2A',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginBottom: 14,
  },
  createText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  empty: { textAlign: 'center', color: '#4A5960', marginTop: 30 },
  card: {
    backgroundColor: '#FBF8F3',
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
  },
  ticket: { fontSize: 16, fontWeight: '800', color: '#18272D' },
  meta: { fontSize: 12, color: '#4A5960', marginVertical: 4 },
  reject: { fontSize: 12, color: '#991B1B', fontWeight: '600', marginBottom: 6 },
  mailBtn: {
    backgroundColor: '#18272D',
    borderRadius: 8,
    paddingVertical: 9,
    alignItems: 'center',
    marginTop: 4,
  },
  mailText: { color: '#F4EFE6', fontSize: 12, fontWeight: '700' },
});
