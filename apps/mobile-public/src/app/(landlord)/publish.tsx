import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CreatePropertySchema, PropertyType, RuleType } from '@arriendos/api-types';
import { ApiProblemError } from '../../services/api-client';
import { createProperty, requestPropertyUploadUrls } from '../../services/properties.service';

interface PickedPhoto {
  uri: string;
  contentType: 'image/webp' | 'image/jpeg' | 'image/png';
  fileName: string;
}

export default function PublishPropertyScreen() {
  const router = useRouter();

  const [type, setType] = useState<PropertyType>(PropertyType.APARTMENT);
  const [address, setAddress] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [price, setPrice] = useState('');
  const [bedrooms, setBedrooms] = useState('2');
  const [bathrooms, setBathrooms] = useState('2');
  const [latitude, setLatitude] = useState('4.648');
  const [longitude, setLongitude] = useState('-74.055');
  const [allowPets, setAllowPets] = useState(false);
  const [allowSmokers, setAllowSmokers] = useState(false);
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [loading, setLoading] = useState(false);

  const handlePickPhotos = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permiso requerido', 'Autoriza acceso a tu galería para subir fotos.');
      return;
    }

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 10,
      quality: 0.7,
    });

    if (res.canceled) return;
    const picked: PickedPhoto[] = res.assets.slice(0, 10).map((asset, idx) => {
      const mime =
        asset.mimeType === 'image/png'
          ? 'image/png'
          : asset.mimeType === 'image/webp'
            ? 'image/webp'
            : 'image/jpeg';
      return {
        uri: asset.uri,
        contentType: mime,
        fileName: asset.fileName ?? `photo-${idx + 1}.jpg`,
      };
    });
    setPhotos(picked);
  };

  const handlePublish = async () => {
    setLoading(true);
    try {
      let photoStorageRefs: string[] = [];
      if (photos.length > 0) {
        const { uploads } = await requestPropertyUploadUrls(
          photos.map((p) => ({ contentType: p.contentType, fileName: p.fileName })),
        );
        await Promise.all(
          uploads.map(async (u, idx) => {
            const localFile = await fetch(photos[idx]!.uri);
            const blob = await localFile.blob();
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 10000);
            try {
              const putRes = await fetch(u.uploadUrl, {
                method: 'PUT',
                headers: { 'Content-Type': photos[idx]!.contentType },
                body: blob,
                signal: controller.signal,
              });
              if (!putRes.ok) {
                throw new Error(`MinIO rechazó la subida (HTTP ${putRes.status})`);
              }
            } finally {
              clearTimeout(timer);
            }
          }),
        );
        photoStorageRefs = uploads.map((u) => u.storageRef);
      }

      const parsed = CreatePropertySchema.safeParse({
        type,
        address: address.trim(),
        neighborhood: neighborhood.trim(),
        latitude: Number(latitude),
        longitude: Number(longitude),
        price: Number(price),
        bedrooms: Number(bedrooms),
        bathrooms: Number(bathrooms),
        amenities: [],
        rules: [
          { ruleType: RuleType.PETS, value: allowPets ? 'ALLOWED' : 'NOT_ALLOWED' },
          { ruleType: RuleType.SMOKERS, value: allowSmokers ? 'ALLOWED' : 'NOT_ALLOWED' },
        ],
        photoStorageRefs,
        surveyAnswers: {
          bedrooms: Number(bedrooms),
          bathrooms: Number(bathrooms),
          hasLivingRoom: true,
          hasDiningRoom: true,
          hasParking: true,
          physicalCondition: 'GOOD_5_TO_15Y',
          lightingAndFinishes: 'GOOD',
          securityAndTransport: 'GUARD_24H_AND_TRANSIT',
        },
      });

      if (!parsed.success) {
        Alert.alert('Revisa los datos', parsed.error.issues[0]?.message ?? 'Datos inválidos');
        return;
      }

      const created = await createProperty(parsed.data);
      Alert.alert(
        'Inmueble publicado',
        `Puntaje precio-calidad: ${created.priceQualityScore ?? 0}/100`,
        [{ text: 'Volver', onPress: () => router.replace('/(landlord)/properties') }],
      );
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'No se pudo publicar el inmueble.';
      Alert.alert('Error al publicar', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.eyebrow}>PUBLICAR INMUEBLE · BOGOTÁ D.C.</Text>
      <Text style={styles.title}>Nuevo inmueble</Text>

      <View style={styles.typeRow}>
        {[
          { label: 'Apartamento', val: PropertyType.APARTMENT },
          { label: 'Casa', val: PropertyType.HOUSE },
        ].map((opt) => (
          <Pressable
            key={opt.val}
            style={[styles.chip, type === opt.val && styles.chipActive]}
            onPress={() => setType(opt.val)}
          >
            <Text style={[styles.chipText, type === opt.val && styles.chipTextActive]}>
              {opt.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Dirección</Text>
      <TextInput
        style={styles.input}
        value={address}
        onChangeText={setAddress}
        placeholder="Cra 13 # 54-20"
      />

      <Text style={styles.label}>Barrio</Text>
      <TextInput
        style={styles.input}
        value={neighborhood}
        onChangeText={setNeighborhood}
        placeholder="Chapinero"
      />

      <Text style={styles.label}>Canon mensual (COP)</Text>
      <TextInput
        style={styles.input}
        value={price}
        onChangeText={setPrice}
        keyboardType="numeric"
        placeholder="2400000"
      />

      <View style={styles.row}>
        <View style={{ flex: 1, marginRight: 8 }}>
          <Text style={styles.label}>Habitaciones</Text>
          <TextInput
            style={styles.input}
            value={bedrooms}
            onChangeText={setBedrooms}
            keyboardType="numeric"
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>Baños</Text>
          <TextInput
            style={styles.input}
            value={bathrooms}
            onChangeText={setBathrooms}
            keyboardType="numeric"
          />
        </View>
      </View>

      <View style={styles.row}>
        <View style={{ flex: 1, marginRight: 8 }}>
          <Text style={styles.label}>Latitud (Bogotá)</Text>
          <TextInput style={styles.input} value={latitude} onChangeText={setLatitude} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>Longitud (Bogotá)</Text>
          <TextInput style={styles.input} value={longitude} onChangeText={setLongitude} />
        </View>
      </View>

      <View style={styles.switchRow}>
        <Text style={styles.label}>¿Acepta mascotas?</Text>
        <Switch value={allowPets} onValueChange={setAllowPets} />
      </View>

      <View style={styles.switchRow}>
        <Text style={styles.label}>¿Acepta fumadores?</Text>
        <Switch value={allowSmokers} onValueChange={setAllowSmokers} />
      </View>

      <Pressable
        style={{
          backgroundColor: '#18272D',
          borderRadius: 10,
          paddingVertical: 11,
          alignItems: 'center',
          marginBottom: 12,
        }}
        onPress={handlePickPhotos}
      >
        <Text style={{ color: '#F4EFE6', fontWeight: '700', fontSize: 13 }}>
          {photos.length > 0
            ? `${photos.length} foto(s) seleccionada(s) — Cambiar`
            : 'Seleccionar fotos (opcional, máx. 10)'}
        </Text>
      </Pressable>

      <Pressable style={styles.btn} onPress={handlePublish} disabled={loading}>
        {loading ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text style={styles.btnText}>Publicar inmueble</Text>
        )}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: '#F4EFE6', padding: 20, paddingBottom: 40 },
  eyebrow: { fontSize: 12, fontWeight: '700', color: '#B85A2A', marginTop: 20, marginBottom: 4 },
  title: { fontSize: 22, fontWeight: '800', color: '#18272D', marginBottom: 14 },
  typeRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  chip: {
    flex: 1,
    backgroundColor: '#FBF8F3',
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  chipActive: { backgroundColor: '#18272D', borderColor: '#18272D' },
  chipText: { fontWeight: '700', color: '#18272D' },
  chipTextActive: { color: '#F4EFE6' },
  label: { fontSize: 13, fontWeight: '600', color: '#18272D', marginBottom: 6 },
  input: {
    backgroundColor: '#FBF8F3',
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 10,
    padding: 11,
    marginBottom: 12,
    fontSize: 14,
  },
  row: { flexDirection: 'row' },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  btn: {
    backgroundColor: '#B85A2A',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  btnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
