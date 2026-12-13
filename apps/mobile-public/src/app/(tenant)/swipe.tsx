import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { PropertyType } from '@arriendos/api-types';
import { ScoreBadge } from '../../components/ScoreBadge';
import { ApiProblemError } from '../../services/api-client';
import { PropertySearchItem } from '../../services/properties.service';
import { fetchSwipeFeed, sendSwipe } from '../../services/swipe.service';

export default function TenantSwipeScreen() {
  const router = useRouter();
  const [cards, setCards] = useState<PropertySearchItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [rulesModalCard, setRulesModalCard] = useState<PropertySearchItem | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const position = useRef(new Animated.ValueXY()).current;
  const currentCard = cards[0] ?? null;

  const loadFeed = useCallback(async (cursor?: string) => {
    setLoading(true);
    try {
      const res = await fetchSwipeFeed(cursor);
      setCards((prev) => (cursor ? [...prev, ...res.items] : res.items));
      setNextCursor(res.nextCursor);
    } catch (err) {
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'No se pudo cargar el feed.';
      Alert.alert('Swipe', msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const advanceCard = useCallback(() => {
    position.setValue({ x: 0, y: 0 });
    setCards((prev) => {
      const rest = prev.slice(1);
      if (rest.length === 0 && nextCursor) {
        void loadFeed(nextCursor);
      }
      return rest;
    });
  }, [loadFeed, nextCursor, position]);

  const handlePass = useCallback(
    async (card: PropertySearchItem) => {
      if (submitting) return;
      setSubmitting(true);
      Animated.timing(position, {
        toValue: { x: -420, y: 0 },
        duration: 220,
        useNativeDriver: true,
      }).start(async () => {
        try {
          await sendSwipe(card.id, { direction: 'LEFT', rulesConfirmed: false });
          advanceCard();
        } catch (err) {
          position.setValue({ x: 0, y: 0 });
          const msg = err instanceof ApiProblemError ? err.problem.detail : 'Error al pasar.';
          Alert.alert('Swipe', msg);
        } finally {
          setSubmitting(false);
        }
      });
    },
    [advanceCard, position, submitting],
  );

  const handleConfirmRightSwipe = async () => {
    if (!rulesModalCard || submitting) return;
    setSubmitting(true);
    const card = rulesModalCard;
    setRulesModalCard(null);
    Animated.timing(position, {
      toValue: { x: 420, y: 0 },
      duration: 220,
      useNativeDriver: true,
    }).start(async () => {
      try {
        await sendSwipe(card.id, { direction: 'RIGHT', rulesConfirmed: true });
        advanceCard();
      } catch (err) {
        position.setValue({ x: 0, y: 0 });
        const msg = err instanceof ApiProblemError ? err.problem.detail : 'Error al dar Me gusta.';
        Alert.alert('Me gusta', msg);
      } finally {
        setSubmitting(false);
      }
    });
  };

  const panResponder = PanResponder.create({
    onStartShouldSetPanResponder: () => Boolean(currentCard) && !submitting,
    onPanResponderMove: (_, gesture) => {
      position.setValue({ x: gesture.dx, y: gesture.dy * 0.2 });
    },
    onPanResponderRelease: (_, gesture) => {
      if (!currentCard) return;
      if (gesture.dx > 110) {
        Animated.spring(position, { toValue: { x: 0, y: 0 }, useNativeDriver: true }).start();
        setRulesModalCard(currentCard);
      } else if (gesture.dx < -110) {
        void handlePass(currentCard);
      } else {
        Animated.spring(position, { toValue: { x: 0, y: 0 }, useNativeDriver: true }).start();
      }
    },
  });

  const rotate = position.x.interpolate({
    inputRange: [-250, 0, 250],
    outputRange: ['-10deg', '0deg', '10deg'],
  });

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.backText}>← Búsqueda</Text>
        </Pressable>
        <Text style={styles.title}>Modo Swipe</Text>
        <Pressable onPress={() => loadFeed()}>
          <Text style={styles.refreshText}>Recargar</Text>
        </Pressable>
      </View>

      <View style={styles.deck}>
        {loading && cards.length === 0 ? (
          <ActivityIndicator size="large" color="#18272D" />
        ) : !currentCard ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No hay más inmuebles por ahora</Text>
            <Text style={styles.emptySub}>
              Ya viste todos los inmuebles disponibles en Bogotá o no hay nuevos publicados.
            </Text>
          </View>
        ) : (
          <Animated.View
            {...panResponder.panHandlers}
            style={[
              styles.card,
              { transform: [{ translateX: position.x }, { translateY: position.y }, { rotate }] },
            ]}
          >
            {currentCard.photos.some((p) => Boolean(p.publicUrl)) && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ maxHeight: 170, marginBottom: 10 }}
              >
                {currentCard.photos.map((photo) =>
                  photo.publicUrl ? (
                    <Image
                      key={photo.id}
                      source={{ uri: photo.publicUrl }}
                      style={{
                        width: 250,
                        height: 165,
                        borderRadius: 12,
                        marginRight: 8,
                        backgroundColor: '#E2E8F0',
                      }}
                      resizeMode="cover"
                    />
                  ) : null,
                )}
              </ScrollView>
            )}
            <Text style={styles.eyebrow}>{currentCard.zone?.localityName ?? 'Bogotá D.C.'}</Text>
            <Text style={styles.cardTitle}>
              {currentCard.type === PropertyType.APARTMENT ? 'Apartamento' : 'Casa'} ·{' '}
              {currentCard.neighborhood}
            </Text>
            <Text style={styles.cardSub}>{currentCard.address}</Text>
            <Text style={styles.price}>${currentCard.price.toLocaleString('es-CO')} / mes</Text>
            <Text style={styles.specs}>
              {currentCard.bedrooms} habitaciones · {currentCard.bathrooms} baños
            </Text>

            <View style={{ marginVertical: 10 }}>
              <ScoreBadge score={currentCard.priceQualityScore} verified={currentCard.verified} />
            </View>

            <Text style={styles.rulesTitle}>Reglas del inmueble:</Text>
            {currentCard.rules.length ? (
              currentCard.rules.map((r) => (
                <Text key={r.id} style={styles.ruleText}>
                  • {r.ruleType}: {r.value}
                </Text>
              ))
            ) : (
              <Text style={styles.ruleText}>• Sin reglas adicionales.</Text>
            )}
          </Animated.View>
        )}
      </View>

      {currentCard && (
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Pasar inmueble"
            style={styles.passBtn}
            onPress={() => void handlePass(currentCard)}
            disabled={submitting}
          >
            <Text style={styles.passText}>◀ Pasar</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Me gusta inmueble"
            style={styles.likeBtn}
            onPress={() => setRulesModalCard(currentCard)}
            disabled={submitting}
          >
            <Text style={styles.likeText}>Me gusta ▶</Text>
          </Pressable>
        </View>
      )}

      <Modal visible={rulesModalCard !== null} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Confirmar reglas (BR-09)</Text>
            <Text style={styles.modalSub}>
              Para dar Me gusta en {rulesModalCard?.neighborhood}, confirma que aceptas sus reglas:
            </Text>
            {rulesModalCard?.rules.length ? (
              rulesModalCard.rules.map((r) => (
                <Text key={r.id} style={styles.ruleText}>
                  • {r.ruleType}: {r.value}
                </Text>
              ))
            ) : (
              <Text style={styles.ruleText}>• Sin reglas adicionales.</Text>
            )}
            <View style={styles.modalRow}>
              <Pressable style={styles.cancelBtn} onPress={() => setRulesModalCard(null)}>
                <Text style={styles.cancelText}>Cancelar</Text>
              </Pressable>
              <Pressable style={styles.confirmBtn} onPress={handleConfirmRightSwipe}>
                <Text style={styles.confirmText}>Acepto y Me gusta</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4EFE6', paddingHorizontal: 18, paddingTop: 46 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  backText: { color: '#B85A2A', fontWeight: '700', fontSize: 14 },
  title: { fontSize: 19, fontWeight: '800', color: '#18272D' },
  refreshText: { color: '#18272D', fontWeight: '700', fontSize: 13 },
  deck: { flex: 1, justifyContent: 'center' },
  card: {
    backgroundColor: '#FBF8F3',
    borderWidth: 1.5,
    borderColor: '#D9D2C5',
    borderRadius: 18,
    padding: 22,
    minHeight: 340,
    justifyContent: 'center',
  },
  eyebrow: { fontSize: 12, fontWeight: '700', color: '#B85A2A', marginBottom: 4 },
  cardTitle: { fontSize: 22, fontWeight: '800', color: '#18272D' },
  cardSub: { fontSize: 13, color: '#4A5960', marginTop: 4 },
  price: { fontSize: 18, fontWeight: '800', color: '#B85A2A', marginTop: 10 },
  specs: { fontSize: 14, color: '#18272D', marginTop: 4 },
  rulesTitle: { fontSize: 13, fontWeight: '700', color: '#18272D', marginTop: 12, marginBottom: 4 },
  ruleText: { fontSize: 13, color: '#4A5960', marginBottom: 3 },
  emptyCard: {
    backgroundColor: '#FBF8F3',
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: '#D9D2C5',
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: '#18272D', textAlign: 'center' },
  emptySub: { fontSize: 13, color: '#4A5960', textAlign: 'center', marginTop: 6 },
  actions: { flexDirection: 'row', gap: 14, paddingBottom: 30, paddingTop: 12 },
  passBtn: {
    flex: 1,
    backgroundColor: '#18272D',
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
  },
  passText: { color: '#F4EFE6', fontSize: 15, fontWeight: '800' },
  likeBtn: {
    flex: 1,
    backgroundColor: '#B85A2A',
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
  },
  likeText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  modalBg: { flex: 1, backgroundColor: 'rgba(24,39,45,0.65)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: '#FBF8F3', borderRadius: 16, padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#18272D', marginBottom: 6 },
  modalSub: { fontSize: 13, color: '#4A5960', marginBottom: 10 },
  modalRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  cancelBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  cancelText: { color: '#4A5960', fontWeight: '700' },
  confirmBtn: {
    flex: 2,
    backgroundColor: '#B85A2A',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  confirmText: { color: '#FFFFFF', fontWeight: '700' },
});
