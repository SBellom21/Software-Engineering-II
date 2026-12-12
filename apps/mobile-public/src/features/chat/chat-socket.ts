import { io, Socket } from 'socket.io-client';
import { getAccessToken } from '../../services/token-storage';
import { CHAT_NAMESPACE } from './chat-contract';

declare const process: { env: Record<string, string | undefined> };

// Escrito literal (process.env.EXPO_PUBLIC_...) para que Expo lo reemplace al compilar.
const envApiUrl = process.env.EXPO_PUBLIC_API_URL;

/** Mismo servidor que la API REST, sin el prefijo /api/v1. */
export const CHAT_SERVER_URL = (envApiUrl ?? 'http://localhost:3000/api/v1')
  .replace(/\/$/, '')
  .replace(/\/api\/v\d+$/, '');

/**
 * Socket del chat. El token se lee en cada (re)conexión, así usa el más reciente
 * después de una renovación. La reconexión automática la hace socket.io.
 */
export function createChatSocket(): Socket {
  return io(`${CHAT_SERVER_URL}${CHAT_NAMESPACE}`, {
    transports: ['websocket'],
    autoConnect: false,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
    auth: (callback) => {
      void getAccessToken().then((token) => callback({ token }));
    },
  });
}

export function isAuthError(message: string): boolean {
  return /auth|unauthori[sz]ed|401|token/i.test(message);
}

export function newClientMsgId(): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `m-${Date.now().toString(36)}-${random}`;
}
