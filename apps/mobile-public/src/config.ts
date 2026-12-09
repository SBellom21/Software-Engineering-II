/**
 * URL base del API. `EXPO_PUBLIC_API_URL` es la única fuente de configuración:
 * Expo la inyecta en build (web y nativo). Si no existe, se usa el backend local.
 *
 * En un celular `localhost` apunta al propio aparato: hay que apuntar a la IP
 * de la máquina donde corre el backend (ver .env.example).
 */
const configured = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000/api/v1';

export const API_URL = configured.replace(/\/+$/, '');
