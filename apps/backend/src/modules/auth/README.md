# Módulo auth + users (R1, Edwin)

| Archivo                        | Qué hace                                                                                      |
| ------------------------------ | --------------------------------------------------------------------------------------------- |
| `auth.controller.ts`           | Rutas y validación Zod de `/auth/*`.                                                          |
| `auth.service.ts`              | Registro, login, selección de rol, refresh con rotación y detección de reúso, logout, Google. |
| `auth.guard.ts`                | `JwtAuthGuard`, `RolesGuard` y los decoradores `@Auth()`, `@Roles()`, `@CurrentUser()`.       |
| `auth.module.ts`               | Módulo global (JWT HS256).                                                                    |
| `../users/users.controller.ts` | `GET /users/me`.                                                                              |
| `../../cli/admin-create.ts`    | CLI `admin:create` (ADMIN con contraseña bcrypt 12 + secreto TOTP cifrado AES-256-GCM).       |

## Endpoints (`/api/v1`)

| Método | Ruta                | Qué hace                                                                                                                   |
| ------ | ------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/auth/register`    | TENANT/LANDLORD con `password` **o** `googleIdToken`. BR-02, BR-27 (≥ 18), BR-29 (único por correo y rol). 201 con tokens. |
| POST   | `/auth/login`       | 1 cuenta → `AUTHENTICATED` + tokens. 2 cuentas → `ACCOUNT_SELECTION_REQUIRED` + `selectionToken` (120 s).                  |
| POST   | `/auth/select-role` | `{ selectionToken, role }` → tokens del rol elegido.                                                                       |
| POST   | `/auth/refresh`     | Rota el refresh. Reusar uno viejo revoca toda la familia (`AUTH_REFRESH_TOKEN_REUSED`).                                    |
| POST   | `/auth/logout`      | 204, revoca la sesión.                                                                                                     |
| GET    | `/users/me`         | Perfil de la cuenta autenticada.                                                                                           |

## Para otros módulos (Tomás)

`AuthModule` es global: no hay que importarlo.

```ts
import { Auth, CurrentUser, AuthenticatedUser } from '../auth';

@Post('landlord/properties')
@Auth('LANDLORD') // @Auth() = solo sesión válida
create(@CurrentUser() user: AuthenticatedUser) { /* user.id es bigint */ }
```

Para cerrar todas las sesiones de un usuario (moderación BR-21): `AuthService.revokeAllForUser(userId)`.

## Variables de entorno

`JWT_ACCESS_SECRET` y `JWT_SELECTION_SECRET` (obligatorias, ≥ 32 caracteres), `JWT_ACCESS_TTL_SECONDS` (900),
`REFRESH_TOKEN_TTL_DAYS` (30), `GOOGLE_OAUTH_CLIENT_ID` (uno o varios separados por coma),
`ADMIN_ENCRYPTION_MASTER_KEY` (para `admin:create`, `openssl rand -hex 32`).

## CLI

```bash
pnpm --filter @arriendos/backend admin:create --email admin@arriendosbogota.co --name "Admin Principal"
```
