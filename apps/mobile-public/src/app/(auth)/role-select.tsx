import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PublicRegisterRole } from '@arriendos/api-types';

export default function RoleSelectScreen() {
  const router = useRouter();

  const goRegister = (role: PublicRegisterRole) => {
    router.push({ pathname: '/(auth)/register', params: { role } });
  };

  return (
    <View style={styles.container}>
      <Text style={styles.eyebrow}>ARRIENDOS BOGOTÁ D.C.</Text>
      <Text style={styles.title}>¿Cómo quieres usar la app?</Text>
      <Text style={styles.subtitle}>
        Selecciona tu perfil para crear una cuenta o inicia sesión si ya tienes una.
      </Text>

      <Pressable
        accessibilityRole="button"
        style={styles.card}
        onPress={() => goRegister(PublicRegisterRole.TENANT)}
      >
        <Text style={styles.cardTitle}>Busco inmueble (Inquilino)</Text>
        <Text style={styles.cardDesc}>
          Completa tu perfil de confianza, busca por localidad en Bogotá y envía solicitudes.
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        style={styles.card}
        onPress={() => goRegister(PublicRegisterRole.LANDLORD)}
      >
        <Text style={styles.cardTitle}>Ofrezco inmueble (Arrendador)</Text>
        <Text style={styles.cardDesc}>
          Publica apartamentos o casas en Bogotá con reglas claras y candidatos ordenados.
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        style={styles.loginBtn}
        onPress={() => router.push('/(auth)/login')}
      >
        <Text style={styles.loginText}>Ya tengo cuenta · Iniciar sesión</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4EFE6', padding: 24, justifyContent: 'center' },
  eyebrow: { fontSize: 12, fontWeight: '700', color: '#B85A2A', marginBottom: 6 },
  title: { fontSize: 26, fontWeight: '800', color: '#18272D', marginBottom: 8 },
  subtitle: { fontSize: 14, color: '#4A5960', marginBottom: 24 },
  card: {
    backgroundColor: '#FBF8F3',
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 14,
    padding: 18,
    marginBottom: 14,
  },
  cardTitle: { fontSize: 17, fontWeight: '700', color: '#18272D', marginBottom: 4 },
  cardDesc: { fontSize: 13, color: '#4A5960' },
  loginBtn: {
    marginTop: 12,
    backgroundColor: '#18272D',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  loginText: { color: '#F4EFE6', fontSize: 15, fontWeight: '700' },
});