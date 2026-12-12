import { useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Button } from '../../components/Button';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Icon } from '../../components/Icon';
import { SendIcon } from '../../features/chat/ChatIcons';
import { MESSAGE_MAX_LENGTH } from '../../features/chat/chat-contract';
import { DisclaimerBanner } from '../../features/chat/DisclaimerBanner';
import { formatDateTime, initials } from '../../features/chat/format';
import { MessageBubble } from '../../features/chat/MessageBubble';
import { useChat } from '../../features/chat/useChat';
import { clearSessionTokens } from '../../services/token-storage';
import { colors } from '../../theme/colors';

/**
 * R2: conversación en tiempo real de una Solicitud Oficial (mockup 09).
 * Parámetros opcionales name/subtitle: los pasa la pantalla que abre el chat.
 */
export default function ChatScreen() {
  const params = useLocalSearchParams<{ requestId: string; name?: string; subtitle?: string }>();
  const requestId = String(params.requestId ?? '');
  const chat = useChat(requestId);
  const [text, setText] = useState('');
  const listRef = useRef<FlatList>(null);
  // Se baja solo si la persona ya estaba abajo (o acaba de enviar); si está leyendo arriba, no se mueve.
  const atBottom = useRef(true);
  const firstScroll = useRef(true);
  const seenCount = useRef(0);
  const contentHeight = useRef(0);
  const listHeight = useRef(0);
  // Mientras el chat baja solo (con animación), se ignoran las posiciones intermedias.
  const autoScrollUntil = useRef(0);
  const [unread, setUnread] = useState(false);

  const scrollToBottom = (animated = true) => {
    atBottom.current = true;
    autoScrollUntil.current = Date.now() + 600;
    setUnread(false);
    // Se calcula con las medidas reales: scrollToEnd usa estimaciones y a veces se queda corto.
    const offset = Math.max(0, contentHeight.current - listHeight.current);
    listRef.current?.scrollToOffset({ offset, animated });
  };

  const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
    // Si cambió el alto del contenido, no fue la persona: onContentSizeChange se encarga.
    if (contentSize.height !== contentHeight.current) return;
    const distance = contentSize.height - layoutMeasurement.height - contentOffset.y;
    if (Date.now() < autoScrollUntil.current && distance >= 80) return;
    atBottom.current = distance < 80;
    if (atBottom.current) setUnread(false);
  };

  const onContentSizeChange = (_width: number, height: number) => {
    contentHeight.current = height;
    const count = chat.messages.length;
    const grew = count > seenCount.current;
    seenCount.current = count;
    if (firstScroll.current) {
      firstScroll.current = false;
      scrollToBottom(false);
    } else if (atBottom.current) {
      scrollToBottom();
    } else if (grew) {
      setUnread(true);
    }
  };

  useEffect(() => {
    if (!chat.sessionExpired) return;
    void clearSessionTokens().then(() => router.replace('/'));
  }, [chat.sessionExpired]);

  const name = chat.history?.counterpart?.fullName ?? params.name ?? 'Conversación';
  const property = chat.history?.property;
  const subtitle = property
    ? `${property.type === 'HOUSE' ? 'Casa' : 'Apartamento'} · ${property.neighborhood}`
    : params.subtitle;
  const request = chat.history?.request;
  const canSend = !chat.readOnly && text.trim().length > 0;

  const submit = () => {
    if (!canSend) return;
    chat.send(text);
    setText('');
    atBottom.current = true; // al enviar, siempre se baja hasta el mensaje nuevo
  };

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Volver"
          onPress={goBack}
          style={styles.back}
        >
          <View style={styles.flip}>
            <Icon name="chevronRight" color={colors.text} size={24} />
          </View>
        </Pressable>
        <View style={styles.avatar} importantForAccessibility="no-hide-descendants">
          <Text style={styles.avatarText}>{initials(name) || '·'}</Text>
        </View>
        <View style={styles.headerTexts}>
          <Text accessibilityRole="header" style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          {subtitle ? (
            <Text style={styles.subtitle} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>

      {chat.history?.showDisclaimer && <DisclaimerBanner />}
      {!chat.loading && !chat.fatalError && chat.status !== 'online' && (
        <Text accessibilityLiveRegion="polite" style={styles.status}>
          {chat.status === 'connecting' ? 'Conectando…' : 'Sin conexión. Reintentando…'}
        </Text>
      )}

      {chat.loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} accessibilityLabel="Cargando" />
        </View>
      ) : chat.fatalError ? (
        <View style={styles.center}>
          <ErrorBanner message={chat.fatalError} />
          <Button title="Reintentar" onPress={chat.reload} />
        </View>
      ) : (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <FlatList
            ref={listRef}
            style={styles.flex}
            contentContainerStyle={styles.list}
            data={chat.messages}
            keyExtractor={(message) => message.clientMsgId ?? message.id}
            onContentSizeChange={onContentSizeChange}
            onScroll={onScroll}
            onLayout={({ nativeEvent }) => {
              listHeight.current = nativeEvent.layout.height;
              // Si cambia el alto de la lista (teclado, avisos de conexión), se mantiene abajo.
              if (atBottom.current) scrollToBottom(false);
            }}
            scrollEventThrottle={100}
            ListHeaderComponent={
              <View style={styles.requestCard}>
                <Text style={styles.requestTitle}>
                  {[
                    'Solicitud oficial enviada',
                    request?.tenantScore != null ? `Puntaje ${request.tenantScore}%` : null,
                    request?.rulesConfirmed === false ? null : 'Reglas confirmadas',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                {request?.createdAt ? (
                  <Text style={styles.requestDate}>{formatDateTime(request.createdAt)}</Text>
                ) : null}
              </View>
            }
            ListEmptyComponent={
              <Text style={styles.empty}>Escribe el primer mensaje para empezar a hablar.</Text>
            }
            renderItem={({ item }) => <MessageBubble message={item} onRetry={chat.retry} />}
          />
          {unread && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Bajar a los mensajes nuevos"
              onPress={() => scrollToBottom()}
              style={styles.unread}
            >
              <Text style={styles.unreadText}>↓ Mensajes nuevos</Text>
            </Pressable>
          )}
          {chat.notice ? (
            <Text accessibilityLiveRegion="polite" style={styles.notice}>
              {chat.notice}
            </Text>
          ) : null}
          <View style={styles.composer}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={chat.readOnly ? 'No puedes enviar mensajes' : 'Escribe un mensaje'}
              placeholderTextColor={colors.textMuted}
              accessibilityLabel="Mensaje"
              editable={!chat.readOnly}
              multiline
              maxLength={MESSAGE_MAX_LENGTH}
              style={styles.input}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Enviar mensaje"
              aria-disabled={!canSend}
              disabled={!canSend}
              onPress={submit}
              style={[styles.sendButton, !canSend && styles.sendDisabled]}
            >
              <SendIcon color={colors.onPrimary} />
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
  },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  flip: { transform: [{ scaleX: -1 }] },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSoft,
  },
  avatarText: { fontSize: 15, fontWeight: '800', color: '#8a4b14' },
  headerTexts: { flex: 1 },
  name: { fontSize: 17, fontWeight: '800', color: colors.text },
  subtitle: { marginTop: 2, fontSize: 13, color: colors.textMuted },
  status: {
    paddingVertical: 6,
    fontSize: 13,
    textAlign: 'center',
    color: colors.text,
    backgroundColor: '#edf0ee',
  },
  center: { flex: 1, justifyContent: 'center', padding: 24 },
  list: { padding: 16, paddingBottom: 8, flexGrow: 1 },
  requestCard: {
    alignSelf: 'center',
    alignItems: 'center',
    marginBottom: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
  },
  requestTitle: { fontSize: 13, fontWeight: '700', textAlign: 'center', color: colors.primary },
  requestDate: { marginTop: 3, fontSize: 12, color: colors.primary },
  empty: { marginTop: 24, fontSize: 15, textAlign: 'center', color: colors.textMuted },
  unread: {
    position: 'absolute',
    alignSelf: 'center',
    bottom: 88,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: colors.text,
  },
  unreadText: { fontSize: 14, fontWeight: '700', color: colors.onPrimary },
  notice: {
    marginHorizontal: 16,
    marginBottom: 6,
    fontSize: 14,
    textAlign: 'center',
    color: colors.danger,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 120,
    paddingHorizontal: 18,
    paddingTop: 13,
    paddingBottom: 13,
    borderRadius: 24,
    fontSize: 16,
    color: colors.text,
    backgroundColor: '#edf0ee',
  },
  sendButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  sendDisabled: { opacity: 0.45 },
});
