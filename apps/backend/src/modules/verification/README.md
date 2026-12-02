# Módulo verification (R3, Edwin)

| Archivo                                      | Qué hace                                                                                                                                                                                                                   |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `verification.controller.ts` / `.service.ts` | `POST /users/me/verification-requests`: radicado `VER-YYYY-NNNNN` + enlace `mailto:`.                                                                                                                                      |
| `gmail.worker.ts`                            | Worker cada 60 s (Gmail API, `historyId`), magic bytes PDF/JPEG/PNG ≤ 15 MB, SHA-256, subida inmutable a `arriendos-kyc-vault`, registro en `verification_documents` y `gmail_ingested_messages`, y alerta push del día 6. |
| `verification.module.ts`                     | Registra todo y activa `@nestjs/schedule`.                                                                                                                                                                                 |

- TENANT solo verifica su perfil (`target: USER`); LANDLORD verifica un inmueble suyo (`target: PROPERTY`).
  403 `VERIFICATION_TARGET_NOT_ALLOWED`, 404, 409 `VERIFICATION_ALREADY_VERIFIED` / `VERIFICATION_REQUEST_ALREADY_OPEN`.
- Correo sin radicado o con solicitud cerrada: solo se registra (no se guardan adjuntos). Remitente distinto
  al solicitante: se guardan los documentos y la solicitud pasa a `UNMATCHED_TICKET`.
- Día 6 desde `GMAIL_AUTHORIZED_AT` (el token de Gmail en modo Testing vence a los 7): push a los ADMIN activos.
  También avisa al vencer y si Gmail responde `invalid_grant`. Una vez por autorización.

## Para Tomás

- Push: registrar un proveedor `{ provide: PUSH_NOTIFIER, useClass: ... }` en un módulo `@Global`
  (`import { PUSH_NOTIFIER, PushNotifier } from '../verification'`). Sin él, el aviso queda en el log.
- Reautorizar Gmail: `GmailWorker.setCredentials(refreshToken, authorizedAt)` (el módulo exporta `GmailWorker`).
- URLs firmadas de 60 s: el bucket y las credenciales son las variables `S3_*` del `.env.example`.

## Variables

`GMAIL_INBOX_ADDRESS`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_AUTHORIZED_AT`,
`S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET_KYC`.
Sin las de Gmail o S3 el backend arranca y el worker queda en pausa (lo dice en el log).
