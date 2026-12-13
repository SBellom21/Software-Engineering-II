import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { io, Socket } from 'socket.io-client';
import { useAuth } from '../../context/AuthContext';
import { ApiProblemError } from '../../services/api-client';
import {
  ChatMessageItem,
  fetchMessages,
  sendMessageRest,
} from '../../services/interactions.service';
import { getAccessToken } from '../../services/token-storage';

const envApiUrl = (
  globalThis as { process?: { env?: Record<string, string | undefined> } }
).process?.env?.EXPO_PUBLIC_API_URL;
const WS_ORIGIN = (envApiUrl ?? 'http://localhost:3000/api/v1').replace(/\/api\/v1\/?$/, '');

export default function ChatScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const requestId = String(id ?? '');

  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [showDisclaimer, setShowDisclaimer] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState('');
  const socketRef = useRef<Socket | null>(null);

  const appendUnique = useCallback((incoming: ChatMessageItem) => {
    setMessages((prev) =>
      prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming],
    );
  }, []);

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const res = await fetchMessages(requestId);
        if (!active) return;
        setMessages(res.items);
        setShowDisclaimer(res.showDisclaimer);
      } catch (err) {
        const msg =
          err instanceof ApiProblemError ? err.problem.detail : 'No se pudo cargar el chat.';
        Alert.alert('Chat', msg);
      } finally {
        if (active) setLoading(false);
      }

      const token = await getAccessToken();
      if (!active || !token) return;

      const socket = io(`${WS_ORIGIN}/ws/chat`, {
        auth: { token },
        transports: ['websocket', 'polling'],
      });
      socketRef.current = socket;

      socket.on('connect', () => {
        setWsConnected(true);
        socket.emit('chat:join', { officialRequestId: requestId });
      });

      socket.on('disconnect', () => {
        setWsConnected(false);
      });

      socket.on('chat:message', (msg: ChatMessageItem) => {
        appendUnique(msg);
      });
    })();

    return () => {
      active = false;
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [requestId, appendUnique]);

  const handleSend = async () => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setText('');
    try {
      const socket = socketRef.current;
      if (socket && socket.connected) {
        const ack = await new Promise<ChatMessageItem>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('timeout')), 3500);
          socket.emit(
            'chat:send',
            { officialRequestId: requestId, body: trimmed },
            (res: ChatMessageItem) => {
              clearTimeout(timer);
              resolve(res);
            },
          );
        }).catch(() => null);

        if (ack?.id) {
          appendUnique(ack);
          return;
        }
      }

      // Respaldo REST si el WebSocket no respondió
      const saved = await sendMessageRest(requestId, { body: trimmed });
      appendUnique(saved);
    } catch (err) {
      setText(trimmed);
      const msg =
        err instanceof ApiProblemError ? err.problem.detail : 'No se pudo enviar el mensaje.';
      Alert.alert('Error', msg);
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>← Volver</Text>
        </Pressable>
        <Text style={styles.title}>Solicitud #{requestId}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Pressable
            onPress={() =>
              router.push({ pathname: '/leases', params: { officialRequestId: requestId } })
            }
          >
            <Text style={styles.backText}>Arriendo</Text>
          </Pressable>
          <Text style={styles.status}>{wsConnected ? '● Vivo' : '○ REST'}</Text>
        </View>
      </View>

      {showDisclaimer && (
        <View style={styles.disclaimer}>
          <Text style={styles.disclaimerText}>
            Aviso legal (BR-15): Al menos una de las partes aún no está verificada. Verifica
            identidad y documentos antes de entregar dinero o firmar contratos.
          </Text>
        </View>
      )}

      {loading ? (
        <ActivityIndicator size="large" color="#18272D" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={messages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <Text style={styles.empty}>Envía el primer mensaje para iniciar la conversación.</Text>
          }
          renderItem={({ item }) => {
            const mine = item.senderId === user?.id;
            return (
              <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}>
                <Text style={[styles.msgText, mine && styles.msgTextMine]}>{item.body}</Text>
                <Text style={[styles.timeText, mine && styles.timeTextMine]}>
                  {new Date(item.sentAt).toLocaleTimeString('es-CO', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </Text>
              </View>
            );
          }}
        />
      )}

      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder="Escribe un mensaje..."
          multiline
        />
        <Pressable style={styles.sendBtn} onPress={handleSend} disabled={sending}>
          <Text style={styles.sendText}>{sending ? '...' : 'Enviar'}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4EFE6' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 46,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: '#18272D',
  },
  backBtn: { paddingVertical: 4, paddingRight: 8 },
  backText: { color: '#E68A56', fontWeight: '700', fontSize: 14 },
  title: { color: '#F4EFE6', fontWeight: '800', fontSize: 16 },
  status: { color: '#CBD5E1', fontSize: 12, fontWeight: '600' },
  disclaimer: {
    backgroundColor: '#FEF3C7',
    borderBottomWidth: 1,
    borderBottomColor: '#F59E0B',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  disclaimerText: { color: '#92400E', fontSize: 12, fontWeight: '600' },
  list: { padding: 14, flexGrow: 1 },
  empty: { textAlign: 'center', color: '#4A5960', marginTop: 30 },
  bubble: {
    maxWidth: '80%',
    borderRadius: 12,
    padding: 10,
    marginBottom: 8,
  },
  bubbleMine: { alignSelf: 'flex-end', backgroundColor: '#18272D' },
  bubbleOther: {
    alignSelf: 'flex-start',
    backgroundColor: '#FBF8F3',
    borderWidth: 1,
    borderColor: '#D9D2C5',
  },
  msgText: { color: '#18272D', fontSize: 14 },
  msgTextMine: { color: '#F4EFE6' },
  timeText: { fontSize: 10, color: '#64748B', marginTop: 4, textAlign: 'right' },
  timeTextMine: { color: '#CBD5E1' },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: '#FBF8F3',
    borderTopWidth: 1,
    borderTopColor: '#D9D2C5',
  },
  input: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D9D2C5',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    maxHeight: 90,
    marginRight: 8,
  },
  sendBtn: {
    backgroundColor: '#B85A2A',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  sendText: { color: '#FFFFFF', fontWeight: '700' },
});
