import { useCallback, useEffect, useRef, useState } from 'react';
import { Socket } from 'socket.io-client';
import { ChatAck, ChatEvent, ChatHistory, ChatMessage, MESSAGE_MAX_LENGTH } from './chat-contract';
import {
  fetchChatHistory,
  fetchMyUserId,
  getChatCodeMessage,
  getChatErrorMessage,
  isSessionExpired,
} from './chat-api';
import { createChatSocket, isAuthError, newClientMsgId } from './chat-socket';

export type ConnectionStatus = 'connecting' | 'online' | 'reconnecting';

export interface UiMessage extends ChatMessage {
  mine: boolean;
  /** sending: esperando confirmación · failed: no llegó, se puede reintentar. */
  state: 'sent' | 'sending' | 'failed';
}

interface ChatState {
  loading: boolean;
  /** Error que impide mostrar la conversación (historial). */
  fatalError: string | null;
  /** Aviso no bloqueante (por ejemplo, solicitud cerrada: solo lectura). */
  notice: string | null;
  readOnly: boolean;
  sessionExpired: boolean;
  status: ConnectionStatus;
  history: Omit<ChatHistory, 'messages'> | null;
  messages: UiMessage[];
}

const SEND_TIMEOUT_MS = 10000;

function byDate(a: UiMessage, b: UiMessage) {
  return a.createdAt.localeCompare(b.createdAt);
}

/** Une mensajes sin duplicar: el servidor es la fuente de verdad (mismo id o mismo clientMsgId). */
function merge(current: UiMessage[], incoming: UiMessage[]): UiMessage[] {
  const result = [...current];
  for (const message of incoming) {
    const index = result.findIndex(
      (m) =>
        m.id === message.id ||
        (message.clientMsgId !== null && m.clientMsgId === message.clientMsgId),
    );
    if (index === -1) result.push(message);
    else result[index] = message;
  }
  return result.sort(byDate);
}

/**
 * Lógica del chat: historial REST, Socket.IO con reconexión automática,
 * mensajes pendientes que se reenvían al reconectar (idempotentes por clientMsgId).
 */
export function useChat(requestId: string) {
  const [state, setState] = useState<ChatState>({
    loading: true,
    fatalError: null,
    notice: null,
    readOnly: false,
    sessionExpired: false,
    status: 'connecting',
    history: null,
    messages: [],
  });
  const socketRef = useRef<Socket | null>(null);
  const myIdRef = useRef<string | null>(null);
  const joinedRef = useRef(false);
  const messagesRef = useRef<UiMessage[]>([]);
  messagesRef.current = state.messages;

  const toUi = useCallback(
    (message: ChatMessage): UiMessage => ({
      ...message,
      id: String(message.id),
      senderId: String(message.senderId),
      mine: String(message.senderId) === myIdRef.current,
      state: 'sent',
    }),
    [],
  );

  const loadHistory = useCallback(async () => {
    const history = await fetchChatHistory(requestId);
    const { messages, ...rest } = history;
    setState((s) => ({
      ...s,
      loading: false,
      fatalError: null,
      history: rest,
      messages: merge(s.messages, messages.map(toUi)),
    }));
  }, [requestId, toUi]);

  const emitSend = useCallback(
    (message: UiMessage) => {
      const socket = socketRef.current;
      if (!socket?.connected || !joinedRef.current || message.clientMsgId === null) return;
      socket
        .timeout(SEND_TIMEOUT_MS)
        .emit(
          ChatEvent.SEND,
          { requestId, clientMsgId: message.clientMsgId, body: message.body },
          (error: Error | null, ack?: ChatAck<ChatMessage>) => {
            setState((s) => {
              if (!error && ack?.ok)
                return { ...s, messages: merge(s.messages, [toUi(ack.message)]) };
              const failed = s.messages.map((m) =>
                m.clientMsgId === message.clientMsgId ? { ...m, state: 'failed' as const } : m,
              );
              const notice = ack && !ack.ok ? getChatCodeMessage(ack.code) : s.notice;
              return { ...s, messages: failed, notice };
            });
          },
        );
    },
    [requestId, toUi],
  );

  const flushPending = useCallback(() => {
    messagesRef.current.filter((m) => m.state === 'sending').forEach(emitSend);
  }, [emitSend]);

  useEffect(() => {
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retryDelay = 1500;
    const socket = createChatSocket();
    socketRef.current = socket;

    const expire = () => setState((s) => ({ ...s, sessionExpired: true }));

    const scheduleReconnect = (refreshFirst: boolean) => {
      if (retryTimer !== null) clearTimeout(retryTimer);
      retryTimer = setTimeout(async () => {
        if (cancelled) return;
        if (refreshFirst) {
          try {
            await fetchMyUserId(); // renueva el token si venció
          } catch (cause) {
            if (isSessionExpired(cause)) return expire();
          }
        }
        socket.connect();
      }, retryDelay);
      retryDelay = Math.min(retryDelay * 1.5, 8000);
    };

    socket.on('connect', () => {
      retryDelay = 1500;
      socket.emit(ChatEvent.JOIN, { requestId }, (ack?: ChatAck) => {
        if (cancelled) return;
        if (!ack?.ok) {
          joinedRef.current = false;
          setState((s) => ({
            ...s,
            status: 'online',
            readOnly: true,
            notice: getChatCodeMessage(ack && !ack.ok ? ack.code : ''),
          }));
          return;
        }
        joinedRef.current = true;
        setState((s) => ({ ...s, status: 'online', readOnly: false }));
        // Al reconectar, trae lo que llegó mientras no había conexión y reenvía lo pendiente.
        loadHistory()
          .catch(() => undefined)
          .finally(flushPending);
      });
    });

    socket.on(ChatEvent.MESSAGE, (message: ChatMessage) => {
      setState((s) => ({ ...s, messages: merge(s.messages, [toUi(message)]) }));
    });

    socket.on('disconnect', (reason) => {
      joinedRef.current = false;
      setState((s) => ({ ...s, status: 'reconnecting' }));
      // Si el servidor cerró la conexión, socket.io no reintenta solo.
      if (reason === 'io server disconnect') scheduleReconnect(true);
    });

    socket.on('connect_error', (error) => {
      setState((s) => ({ ...s, status: 'reconnecting' }));
      // Error del servidor (por ejemplo, token vencido): socket.io deja de reintentar.
      if (!socket.active) scheduleReconnect(isAuthError(error.message));
    });

    (async () => {
      try {
        myIdRef.current = await fetchMyUserId();
        await loadHistory();
        if (!cancelled) socket.connect();
      } catch (cause) {
        if (cancelled) return;
        if (isSessionExpired(cause)) expire();
        setState((s) => ({ ...s, loading: false, fatalError: getChatErrorMessage(cause) }));
      }
    })();

    return () => {
      cancelled = true;
      if (retryTimer !== null) clearTimeout(retryTimer);
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [requestId, loadHistory, flushPending, toUi]);

  const send = useCallback(
    (text: string) => {
      const body = text.trim().slice(0, MESSAGE_MAX_LENGTH);
      if (!body || !myIdRef.current) return;
      const message: UiMessage = {
        id: `local-${newClientMsgId()}`,
        clientMsgId: newClientMsgId(),
        senderId: myIdRef.current,
        body,
        createdAt: new Date().toISOString(),
        mine: true,
        state: 'sending',
      };
      setState((s) => ({
        ...s,
        notice: s.readOnly ? s.notice : null,
        messages: merge(s.messages, [message]),
      }));
      emitSend(message); // si no hay conexión, queda pendiente y sale al reconectar
    },
    [emitSend],
  );

  const retry = useCallback(
    (message: UiMessage) => {
      const again = { ...message, state: 'sending' as const };
      setState((s) => ({ ...s, messages: merge(s.messages, [again]) }));
      emitSend(again);
    },
    [emitSend],
  );

  const reload = useCallback(() => {
    setState((s) => ({ ...s, loading: true, fatalError: null }));
    loadHistory()
      .then(() => socketRef.current?.connect())
      .catch((cause) =>
        setState((s) => ({ ...s, loading: false, fatalError: getChatErrorMessage(cause) })),
      );
  }, [loadHistory]);

  return { ...state, send, retry, reload };
}
