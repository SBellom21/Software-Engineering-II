**Plan de Construcción por Releases y Asignación del Equipo**

Plataforma Móvil Bidireccional de Arrendamientos en Bogotá D.C.  
Ingeniería de Software II — Universidad Nacional de Colombia

| **Integrante** | **Rol Principal** | **Foco en el Monorepo** |
|----|----|----|
| Edwin | Backend | Módulos NestJS: auth, users, official_requests, verification (ingesta Gmail/KYC), swipe-feed, leases y ratings |
| Tomás | Backend | Módulos NestJS: scoring (TDD \>=80%), properties (PostGIS/S3), chat (Socket.IO), notifications, /admin/\*, Habeas Data 48h, decisión Match, moderación |
| Santiago | Comodín / Full Stack | Contratos packages/api-types, cliente HTTP/SecureStore, base mobile-admin, carga bogota_zones, integraciones cruzadas R1-R5, k6, Maestro E2E, Sentry/CI |
| Mateo | Frontend (Móvil) | apps/mobile-public: Auth/Onboarding/Encuesta (R1), Modal reglas + Chat WS (R2), Solicitud verificación + Ley 1581 (R3), Swipe 60fps (R4), Leases/Ratings/Reportes (R5) |
| Harold | Frontend (Móvil) | apps/mobile-public + apps/mobile-admin: Publicación/Mapa/Búsqueda (R1), Panel Solicitudes + Push (R2), mobile-admin MFA + Visor KYC (R3), Bandeja Likes + Match (R4), Moderación + Simulador pesos (R5) |

**1. Estado Actual Real del Repositorio (Punto de Partida)**

Antes de iniciar el Release 1, la base técnica del monorepo y la base de
datos ya se encuentran montadas y validadas localmente:

| **Componente** | **Estado Actual** | **Detalle Verificado** |
|----|----|----|
| Monorepo y CI | Funcional y probado | pnpm Workspaces + Turborepo + ESLint (eslint-plugin-boundaries protegiendo scoring/domain) + Prettier + GitHub Actions (.github/workflows/ci.yml). |
| Base de Datos PostgreSQL 16 + PostGIS | Funcional y migrada | 18 tablas del dominio + bogota_zones + 5 tablas auxiliares (refresh_tokens, user_push_tokens, data_deletion_requests, gmail_ingested_messages, audit_logs), 17 enums, triggers BR-41/BR-49, vistas \*\_rating_summary e índices GIN/GiST/parciales. |
| packages/api-types | Parcialmente implementado | Contiene enums.ts (sin DRAFT y con NotificationType), errors.ts (RFC 9457) y auth.schemas.ts. Faltan esquemas Zod de encuestas, propiedades, chat, KYC, swipe, leases y admin. |
| apps/backend (NestJS) | Base transversal lista | main.ts (Helmet, Swagger /api/docs, filtro RFC 9457), Pino con redacción PII, PrismaService, HealthController (/api/v1/health). Módulo scoring tiene solo calculateVisibilityScore (2 tests). Los otros 9 módulos tienen solo @Module({}) vacío. |
| apps/mobile-public y apps/mobile-admin | Solo cascarón Expo | Expo Router SDK 52+ inicializado; mobile-admin incluye bloqueo de capturas (expo-screen-capture). Sin pantallas, navegación, cliente HTTP ni SecureStore aún. |

**2. Definiciones y Parámetros Aprobados para Arranque (v1)**

Para evitar ambigüedades o interpretaciones distintas entre los
integrantes, quedan fijados oficialmente los siguientes criterios:

**2.1 Cuestionario v1 del Arrendatario (TENANT — 100 puntos, RF-02)**

| **Dimensión / Pregunta** | **Puntaje Máx.** | **Escala Aprobada** |
|----|----|----|
| Ingresos mensuales vs. canon objetivo | 40 pts | \>= 3x (40) \| 2-2.99x (28) \| 1.5-1.99x (15) \| \< 1.5x (0) |
| Estabilidad laboral / fuente de ingresos | 25 pts | Indefinido / pensión (25) \| Término fijo \>= 1 año (18) \| Independiente con historial (15) \| Otro/informal (5) |
| Antigüedad laboral o actividad | 15 pts | \>= 2 años (15) \| 6 meses - 2 años (10) \| \< 6 meses (4) |
| Respaldo / Codeudor | 10 pts | Codeudor con finca raíz o póliza (10) \| Codeudor con ingresos (6) \| Sin codeudor (0) |
| Historial de arriendos previos | 10 pts | \>= 2 referencias verificables (10) \| 1 referencia (6) \| Primer arriendo (3) |

**2.2 Cuestionario v1 del Inmueble (PROPERTY — 100 puntos, RF-03)**

| **Dimensión / Pregunta** | **Puntaje Máx.** | **Escala Aprobada** |
|----|----|----|
| Relación Canon vs. Promedio Zonal en Bogotá (BR-04) | 40 pts | \<= 85% promedio (40) \| 85%-95% (34) \| 95%-105% (26) \| 105%-120% (15) \| \> 120% (4) |
| Distribución y espacios del inmueble | 25 pts | Habitaciones \>= 2 (6) \| Baños \>= 2 (5) \| Tiene sala (4) \| Tiene comedor (4) \| Tiene parqueadero (6) |
| Estado físico / Antigüedad | 15 pts | Nuevo o remodelado \< 5 años (15) \| Bueno 5-15 años (10) \| Regular \> 15 años (5) |
| Iluminación, ventilación y acabados | 10 pts | Excelente (10) \| Bueno (7) \| Básico (3) |
| Seguridad, administración y transporte cercano | 10 pts | Vigilancia 24h + transporte cercano (10) \| Vigilancia parcial (6) \| Básica (3) |

**2.3 Pesos de Visibilidad (ranking_weights v1), Geografía y
Verificación**

- **Ranking Weights v1:** score_weight = 1.00 \| verified_bonus = 15.00
  \| stars_weight = 2.00 (VisibilityScore = score\*1.0 +
  I_verified\*15.0 + avg_stars\*2.0).

- **Geografía (BR-04, BR-28):** Se cargarán las 20 Localidades oficiales
  de Bogotá D.C. con su polígono límite en bogota_zones para validar
  BR-28 (ST_Contains). El promedio zonal aplica umbral mínimo de n = 5
  inmuebles comparables antes de activar el fallback radial PostGIS de
  1.5 km / Localidad.

- **Regla de Verificación (RF-07):** Solo existen dos sujetos
  verificables: TENANT (arrendatario) y PROPERTY (inmueble). El
  Arrendador (LANDLORD) NO verifica su perfil de persona por separado;
  verifica su propiedad (target = PROPERTY). Para verificar una
  propiedad se solicita: (1) Cédula del arrendador/propietario, (2)
  Certificado de Tradición y Libertad (\<= 30 días) o escritura pública,
  y (3) recibo de servicio público reciente. Para TENANT se solicita:
  cédula y certificado laboral / extractos últimos 3 meses.

**2.4 Aprovisionamiento Seguro de Cuentas ADMIN (Explicación
Detallada)**

Por seguridad (RNF-02 y \[SUPUESTO-04\]), NO existe endpoint público de
registro para administradores ni se dejan contraseñas de administrador
quemadas en el seed público. En su lugar, se implementa un script CLI
interno ejecutado únicamente por el equipo/operador con acceso al
servidor/BD:

- **1. Ejecución:** Comando: pnpm --filter @arriendos/backend
  admin:create --email admin@arriendosbogota.co --name "Admin Principal"

- **2. Validación y creación:** Valida que el correo no tenga ya una
  cuenta TENANT o LANDLORD (evita conflictos de interés), solicita o
  genera una contraseña robusta hasheada con bcrypt (factor 12) e
  inserta el registro en users con role = ADMIN y status = ACTIVE.

- **3. Vinculación TOTP MFA:** Genera un secreto TOTP (RFC 6238), lo
  cifra simétricamente con AES-256-GCM usando
  ADMIN_ENCRYPTION_MASTER_KEY antes de guardarlo en
  users.mfa_secret_enc, e imprime una única vez en consola la URL
  otpauth:// (o QR) para escanearla con Google Authenticator / Authy en
  el teléfono del administrador.

- **4. Uso y revocación:** El administrador inicia sesión exclusivamente
  desde apps/mobile-admin usando correo + contraseña + código TOTP de 6
  dígitos + biometría del dispositivo. En caso de robo del teléfono,
  otro script/admin incrementa users.token_version revocando todas las
  sesiones en segundos.

**3. Plan de Construcción por Releases y Asignación Exacta**

El trabajo se divide en 5 Releases funcionales. En cada Release, Edwin,
Tomás, Santiago, Mateo y Harold trabajan en paralelo desde el primer día
mediante contratos en packages/api-types y mocks/fixtures en Frontend.
La integración real de cada Release se realiza sin bloquear el inicio
del siguiente.

**Release 1 — Núcleo: Identidad, Scoring TDD, Inmuebles y Búsqueda**

Objetivo: Tener operativo el registro/login multi-cuenta, cálculo de
Scores con TDD \>= 80%, publicación de inmuebles en Bogotá con
fotos/reglas y búsqueda filtrada.

| **Integrante** | **Área** | **Tarea Concreta** | **Inicio y Dependencia Real** |
|----|----|----|----|
| Edwin | Backend | Módulos auth + users base + CLI admin:create | Inicia inmediatamente. Ninguna dependencia. |
| Tomás | Backend | Módulo scoring (TDD \>=80%) + módulo properties (PostGIS, S3/MinIO, búsqueda) | Inicia inmediatamente. Usa guard stub para @CurrentUser() mientras cierra auth. |
| Santiago | Full Stack | Contratos Zod R1 (api-types), seed 20 localidades Bogotá + weights v1, cliente HTTP/SecureStore móvil | Inicia inmediatamente. Desbloquea a Mateo y Harold el día 1. |
| Mateo | Frontend (mobile-public) | Flujos (auth) (rol previo, login dual, Google) + (tenant)/onboarding (encuesta \<4m) + \<ScoreBadge /\> | Inicia inmediatamente con contratos/mocks de Santiago. Integración posterior. |
| Harold | Frontend (mobile-public) | Flujos (landlord)/properties (publicar, editar, fotos, reglas, mapa) + (tenant)/search (filtros) | Inicia inmediatamente con contratos/mocks de Santiago. Integración posterior. |

**Detalle exacto de entregables en Release 1:**

- **Edwin:** Implementar en apps/backend/src/modules/auth/ y users/:
  POST /auth/register (exigir role TENANT\|LANDLORD previo BR-02,
  validar edad \>= 18 BR-27, unicidad (email, role) BR-29, bcrypt factor
  12, registro privacy_policy_version), POST /auth/login (si 1 rol
  entrega tokens; si 2 roles entrega AccountSelectionToken TTL 120s),
  POST /auth/select-role, POST /auth/refresh (rotación con detección de
  reúso en refresh_tokens), POST /auth/logout, verificación de
  googleIdToken con google-auth-library, JwtAuthGuard, @Roles() y el
  script CLI admin:create.

- **Tomás:** 1) En modules/scoring/domain/: implementar
  calculateTenantScore y calculatePropertyScore como funciones puras con
  ciclo TDD (Jest \>= 85% stmts/funcs/lines, \>= 80% branches). 2)
  Endpoints POST /tenant/survey (actualiza users.profile_score), POST
  /landlord/properties/upload-urls (URLs PUT S3/MinIO), POST
  /landlord/properties (valida ST_Contains Bogotá BR-28, reglas BR-09,
  encuesta propiedad y promedio zonal n=5 con fallback 1.5km), PATCH
  /landlord/properties/:id (BR-08), POST .../deactivate (BR-32) y GET
  /properties/search (filtros combinados, exclusión propios BR-33,
  paginación cursor y VisibilityScore).

- **Santiago:** 1) En packages/api-types: crear
  tenant-survey.schemas.ts, property.schemas.ts y search.schemas.ts. 2)
  En apps/backend/prisma/: crear script/seed de las 20 localidades de
  Bogotá (bogota_zones) y modelos/pesos v1 iniciales (scoring_models +
  ranking_weights). 3) En apps/mobile-public/src/services/: configurar
  cliente HTTP (fetch/axios + interceptor JWT + refresh automático con
  expo-secure-store), TanStack Query y mocks JSON para desarrollo
  paralelo.

- **Mateo:** En apps/mobile-public/src/app/(auth)/ y (tenant)/: pantalla
  de selección previa de rol (BR-02), pantallas de Registro y Login
  (email + Google Sign-In), modal selector de perfil cuando existan 2
  cuentas (RF-01), cuestionario paso a paso del Arrendatario (\< 4 min,
  RNF-03) y componente compartido \<ScoreBadge /\> con contraste WCAG AA
  (\>= 4.5:1) y accessibilityLabel (RNF-09).

- **Harold:** En apps/mobile-public/src/app/(landlord)/ y
  (tenant)/search: formulario de publicación expresa de inmueble
  (APARTMENT/HOUSE, selector de fotos + compresión WebP, reglas
  mascotas/fumadores/ocupantes/duración, pin en mapa Bogotá +
  cuestionario del inmueble), vista de mis inmuebles (editar/desactivar)
  y pantalla de búsqueda con filtros (localidad/zona, rango precio,
  habitaciones, baños, amenities) mostrando \<ScoreBadge /\>.

**Release 2 — Contacto Formal, Chat en Tiempo Real y Notificaciones**

Objetivo: Habilitar Solicitudes Oficiales desde búsqueda, Chat en tiempo
real con descargo legal BR-15 y notificaciones push/internas, además de
cerrar la integración real de Release 1.

| **Integrante** | **Área** | **Tarea Concreta** | **Inicio y Dependencia Real** |
|----|----|----|----|
| Edwin | Backend | Módulo interactions (Solicitudes Oficiales desde búsqueda + bandeja Arrendador) | Inicia inmediatamente (usa Prisma). |
| Tomás | Backend | Módulo chat (Gateway Socket.IO + messages + BR-15) + módulo notifications (Expo Push) | Inicia inmediatamente en paralelo a Edwin. |
| Santiago | Full Stack | Integración real Backend \<-\> Frontend de Release 1 + tests Supertest R1 + contratos WS en api-types | Contratos WS inician día 1; integración R1 depende de cierre de R1. |
| Mateo | Frontend (mobile-public) | Modal confirmación de reglas (BR-09) + Pantalla Chat Socket.IO + Banner legal fijo (BR-15) | Inicia inmediatamente con contratos WS/mocks. Integración posterior. |
| Harold | Frontend (mobile-public) | Panel Solicitudes Oficiales del Arrendador (orden VisibilityScore) + Bandeja Notificaciones + registro Push token | Inicia inmediatamente con fixtures. Integración posterior. |

**Detalle exacto de entregables en Release 2:**

- **Edwin:** En modules/interactions/: POST /official-requests (exigir
  rulesConfirmed = true BR-40, validar inmueble AVAILABLE BR-48,
  bloquear auto-interacción por email/googleId BR-33, origin = SEARCH,
  sent_by = TENANT, registrar en interaction_logs BR-20) y GET
  /landlord/official-requests (ordenado por VisibilityScore DESC).

- **Tomás:** 1) En modules/chat/: ChatGateway (Socket.IO /ws/chat con
  eventos chat:join y chat:send, idempotencia por clientMsgId,
  validación de pertenencia y estado ACTIVE de usuario/solicitud) + GET
  /official-requests/:id/messages calculando dinámicamente
  showDisclaimer = !(tenant.verified && landlordProperty.verified)
  (BR-15). 2) En modules/notifications/: POST /users/me/push-token, GET
  /users/me/notifications, PATCH .../read y servicio de envío por lotes
  con expo-server-sdk.

- **Santiago:** 1) Publicar en packages/api-types los DTOs de
  official-requests, chat (WS events) y notifications. 2) Conectar las
  pantallas de Mateo y Harold de R1 con el backend real de Edwin y
  Tomás, levantando docker-compose (PostgreSQL + MinIO) y ejecutando
  pruebas Supertest de auth, scoring, properties y search.

- **Mateo:** En apps/mobile-public: modal obligatorio de lectura y
  confirmación de reglas del inmueble antes de enviar Solicitud Oficial,
  pantalla de conversación en tiempo real con Socket.IO (reconexión
  automática + carga de historial REST) y banner legal fijo superior
  cuando showDisclaimer === true.

- **Harold:** En apps/mobile-public: pantalla "Solicitudes Recibidas"
  del Arrendador mostrando el VisibilityScore y detalle de cada
  candidato, campana/bandeja de notificaciones internas con contador de
  no leídas y flujo de solicitud de permisos expo-notifications.

**Release 3 — Verificación Documental (Gmail + KYC), Habeas Data y
mobile-admin Base**

Objetivo: Implementar la verificación voluntaria por correo (TENANT y
PROPERTY), bóveda privada SHA-256, lanzamiento de apps/mobile-admin con
MFA + visor documental y supresión de datos Ley 1581 en \<= 48h.

| **Integrante** | **Área** | **Tarea Concreta** | **Inicio y Dependencia Real** |
|----|----|----|----|
| Edwin | Backend | Módulo verification (radicado VER-XXXX, worker Gmail API cada 60s, SHA-256, subida a kyc-vault) | Inicia inmediatamente (pruebas con mock Gmail API). |
| Tomás | Backend | Endpoints /admin/auth/\* (TOTP MFA), /admin/verifications/\* (URL 60s + audit_logs + review + Gmail OAuth) + Worker Ley 1581 (48h) | Inicia inmediatamente en paralelo a Edwin. |
| Santiago | Full Stack | Integración real R2 + base técnica de apps/mobile-admin (JWT RAM 5m, biometría, X-Client-App) + contratos KYC | Base mobile-admin y contratos inician día 1; integración R2 tras cierre R2. |
| Mateo | Frontend (mobile-public) | Pantalla "Solicitar verificación" (TENANT/PROPERTY, mailto: prellenado), badge Verificado y pantalla "Eliminar mis datos" | Inicia inmediatamente con contratos. Integración posterior. |
| Harold | Frontend (mobile-admin) | Login Admin + TOTP MFA + Biometría, cola de tickets, visor PDF/imagen en RAM (horizontal + zoom), modal 2 pasos y Reconectar Gmail | Inicia inmediatamente sobre base mobile-admin de Santiago. |

**Detalle exacto de entregables en Release 3:**

- **Edwin:** En modules/verification/: POST
  /users/me/verification-requests (solo target USER para TENANT o target
  PROPERTY para LANDLORD dueño del inmueble, genera VER-YYYY-NNNNN y
  enlace mailto:), worker @nestjs/schedule cada 60s consultando Gmail
  API (gmail.readonly) con historyId, validación de magic bytes
  (PDF/JPEG/PNG \<= 15MB), cálculo SHA-256, subida inmutable a
  arriendos-kyc-vault, registro en verification_documents y
  gmail_ingested_messages, y alerta push preventiva al día 6 por
  expiración de token OAuth.

- **Tomás:** 1) Guard AdminMfaGuard (valida role ADMIN,
  mfa_verified=true, cabecera X-Client-App: mobile-admin), POST
  /admin/auth/login + /mfa-verify (JWT 5 min), GET /admin/verifications,
  GET /admin/verifications/:id/documents/:docId/url (registra audit_logs
  y firma GET TTL 60s), POST /admin/verifications/:id/review (actualiza
  verified en users o properties + notifica) y POST
  /admin/integrations/gmail/reauthorize. 2) En modules/users/: POST
  /users/me/data-deletion y worker horario que purga R2/MinIO y
  anonimiza PII en \<= 48h verificando ausencia de Lease ACTIVE
  (RNF-07).

- **Santiago:** 1) Conectar flujo R2 real (Solicitudes + Chat WS +
  Push). 2) En apps/mobile-admin/src/services/: configurar cliente HTTP
  exclusivo (Access Token 5 min solo en RAM, expo-local-authentication
  al volver de background, cabecera X-Client-App: mobile-admin) y añadir
  DTOs de verificación/admin/data-deletion en packages/api-types.

- **Mateo:** En apps/mobile-public: flujo "Solicitar Verificación"
  mostrando instructivo exacto (cédula + laboral/extractos para TENANT;
  cédula del arrendador + Certificado de Tradición y
  Libertad/escritura + recibo público para PROPERTY) y botón mailto: con
  asunto VER-XXXX, insignia de Verificado en tarjetas/perfil y flujo de
  confirmación para solicitar eliminación de datos personales (Ley
  1581).

- **Harold:** En apps/mobile-admin/src/app/: pantallas de Login +
  ingreso de código TOTP de 6 dígitos + desbloqueo biométrico, cola FIFO
  de tickets PENDING/UNMATCHED, visor de PDF/imagen en memoria
  (orientación horizontal habilitada, pinch-to-zoom, bottom sheet
  comparativo de datos declarados, sin caché en disco), confirmación
  modal de 2 pasos para Aprobar/Rechazar con motivo, y botón "Reconectar
  buzón Gmail" (expo-auth-session).

**Release 4 — Descubrimiento (Swipe \< 300 ms), Bandeja de Likes y Match
Atómico**

Objetivo: Entregar el modo Swipe a 60 fps con botones accesibles,
bandeja privada de Me Gusta, generación atómica de Match + Solicitud
Oficial (BR-36) y privacidad absoluta de rechazos (RNF-12).

| **Integrante** | **Área** | **Tarea Concreta** | **Inicio y Dependencia Real** |
|----|----|----|----|
| Edwin | Backend | GET /properties/swipe-feed (cursor + NOT EXISTS), POST /properties/:id/swipe y GET /users/me/interactions (RNF-12) | Inicia inmediatamente. |
| Tomás | Backend | GET /landlord/properties/:id/likes (VisibilityScore) y POST /landlord/likes/:likeId/decision (transacción Match + Request) | Inicia inmediatamente en paralelo a Edwin. |
| Santiago | Full Stack | Integración real R3 (Gmail/KYC/Admin/48h) + contratos Swipe/Match + pruebas de carga k6 (p95 \< 2s, 5.000 usuarios) | Contratos y k6 inician día 1; integración R3 tras cierre R3. |
| Mateo | Frontend (mobile-public) | Vista Swipe en hilo UI (Reanimated \<300ms), prefetch expo-image, confirmación reglas y botones accesibles ◀ / ▶ | Inicia inmediatamente con mock de tarjetas. Integración posterior. |
| Harold | Frontend (mobile-public) | Bandeja separada de Me Gusta recibidos (Arrendador) + pantalla/modal de Match con acceso directo al Chat | Inicia inmediatamente con fixtures. Integración posterior. |

**Detalle exacto de entregables en Release 4:**

- **Edwin:** En modules/properties/ y interactions/: GET
  /properties/swipe-feed (lote de 20 inmuebles AVAILABLE no propios
  BR-33 ni vistos en interaction_logs LIKE/PASS, paginado por cursor),
  POST /properties/:id/swipe (LEFT -\> PASS silencioso sin notificar
  BR-10; RIGHT -\> exige rulesConfirmed=true BR-09 y crea Like PENDING;
  segundo intento devuelve 409 uniforme RNF-12) y GET
  /users/me/interactions ocultando status/decided_at de likes al TENANT.

- **Tomás:** En modules/interactions/: GET
  /landlord/properties/:id/likes (solo PENDING ordenados por
  VisibilityScore del Tenant DESC) y POST
  /landlord/likes/:likeId/decision (valida propiedad del landlord; si
  REJECT actualiza status sin notificar jamás al Tenant BR-13; si ACCEPT
  ejecuta transacción ACID: UPDATE likes + INSERT matches + INSERT
  official_requests(origin=MATCH, sent_by=SYSTEM) + INSERT
  interaction_logs + notificación push MATCH a ambos BR-36).

- **Santiago:** 1) Conectar flujo completo de R3 (verificación por
  correo en MinIO/Gmail sandbox + apps/mobile-admin). 2) Añadir esquemas
  Swipe/Match a packages/api-types. 3) Crear script k6 sobre
  /properties/search y /properties/swipe-feed con \> 10.000 inmuebles
  sembrados en entorno de prueba para validar RNF-01 (\< 2s p95) y
  RNF-05.

- **Mateo:** En apps/mobile-public/src/app/(tenant)/swipe: tarjeta
  animada con react-native-reanimated + gesture-handler ejecutándose en
  hilo UI nativo (\< 300ms), precarga de imágenes WebP de las siguientes
  3 tarjetas con expo-image, modal previo de confirmación de reglas al
  deslizar a la derecha y botones accesibles explícitos ◀ (Pasar) / ▶
  (Me gusta) con soporte TalkBack/VoiceOver (RNF-13).

- **Harold:** En apps/mobile-public/src/app/(landlord)/: bandeja
  independiente de "Me Gusta Recibidos" por propiedad ordenada por
  puntaje (mostrando Score, badge Verificado y botones Aceptar/Rechazar
  con confirmación) y pantalla de celebración de Match con botón directo
  para abrir el chat generado automáticamente.

**Release 5 — Reputación, Moderación, Pesos en Caliente e Integración
Final**

Objetivo: Completar ciclo de arriendo (Lease), calificaciones 1-5
estrellas, historial propio, moderación y ajuste dinámico de pesos en
mobile-admin, junto con la integración total, E2E Maestro y preparación
para despliegue.

| **Integrante** | **Área** | **Tarea Concreta** | **Inicio y Dependencia Real** |
|----|----|----|----|
| Edwin | Backend | Módulos leases (confirm/end) + ratings (post-arriendo con vistas \*\_rating_summary conectadas a VisibilityScore) + historial | Inicia inmediatamente. |
| Tomás | Backend | Módulo moderation (reports + suspensión/bloqueo + revocación WS) + PUT /admin/ranking-weights y /scoring-models | Inicia inmediatamente en paralelo a Edwin. |
| Mateo | Frontend (mobile-public) | Pantallas Lease (confirmar inicio/fin), Calificación 1-5 estrellas, Reputación promedio, Historial propio y Reportar cuenta | Inicia inmediatamente con contratos. Integración posterior. |
| Harold | Frontend (mobile-admin) | Bandeja de Reportes + Moderación (suspender/bloquear con motivo) + Editor y Simulador de pesos de ranking/scoring | Inicia inmediatamente con contratos. Integración posterior. |
| Santiago | Full Stack / QA / DevOps | Integración R4 y R5, suite Supertest seguridad (RNF-12/BR-49/BR-41), E2E Maestro CLI, Sentry + UptimeRobot + EAS/Docker | Configuración base inicia día 1; integración final y E2E tras cierre de módulos R4/R5. |

**Detalle exacto de entregables en Release 5:**

- **Edwin:** En modules/leases/ y ratings/: POST /leases (desde
  OfficialRequest), POST /leases/:id/confirm (pasa a ACTIVE cuando ambos
  confirman, protegido por índices parciales uq_leases_active\_\*), POST
  /leases/:id/end (pasa a ENDED), POST /leases/:id/ratings (1-5
  estrellas + comentario opcional; Tenant califica PROPERTY, Landlord
  califica TENANT; trigger trg_ratings_lease_ended valida ENDED) y
  exposición de tenant_rating_summary / property_rating_summary hacia
  VisibilityScore.

- **Tomás:** 1) En modules/moderation/: POST /reports, GET
  /admin/reports y POST /admin/users/:id/moderate (SUSPENDED/BLOCKED con
  motivo obligatorio, incrementa token_version, emite account:revoked
  por Socket.IO cerrando conexiones activas y envía notificación push
  BR-21). 2) En modules/scoring/: PUT /admin/ranking-weights y PUT
  /admin/scoring-models/:target (desactiva versión previa, crea nueva
  versión en transacción e invalida caché en memoria aplicando hacia
  adelante BR-22).

- **Mateo:** En apps/mobile-public: flujo bilateral para confirmar
  inicio y cierre de arriendo, modal/formulario de calificación 1-5
  estrellas tras finalizar arriendo, visualización de estrellas promedio
  en perfiles/propiedades, pantalla de "Mi Historial de Interacciones" y
  botón de "Reportar cuenta" en perfiles/chat.

- **Harold:** En apps/mobile-admin: pestaña de "Moderación" (lista de
  reportes abiertos, detalle del reportado y acción Suspender/Bloquear
  con motivo obligatorio) y pestaña de "Algoritmo y Pesos" (formularios
  para score_weight, verified_bonus, stars_weight y pesos de
  cuestionarios, con vista previa de simulación antes de guardar).

- **Santiago:** 1) Integración total R4 y R5 (Backend \<-\>
  mobile-public y mobile-admin). 2) Pruebas de integración Supertest
  validando ausencia de fugas RNF-12, inmutabilidad BR-49 y bloqueo de
  ratings antes de ENDED BR-41. 3) Flujos E2E con Maestro CLI (Android
  KVM + macOS runner) cubriendo onboarding, publicación/búsqueda,
  swipe/match/chat y login Admin MFA. 4) Configurar Sentry (scrubbing
  PII), healthchecks/UptimeRobot (SLA 99.5%) y perfiles EAS
  Update/Build.

**4. Mapa de Dependencias Reales vs. Trabajo Paralelo**

Solo existen las siguientes dependencias técnicas inevitables. Cualquier
otra relación entre Backend y Frontend se resuelve trabajando en
paralelo contra los contratos de packages/api-types y fixtures locales:

- **1. Contratos iniciales:** Definición de contratos Zod en
  packages/api-types (Santiago) ---\> Inicio de formularios con tipado
  estricto en Mateo y Harold (solo día 1 de cada Release).

- **2. Cascarón mobile-admin:** Base de cliente HTTP + biometría en
  apps/mobile-admin (Santiago en R3) ---\> Pantallas Admin de Harold en
  R3.

- **3. Integración incremental:** Cierre de código Backend + Frontend de
  Release N ---\> Integración Backend\<-\>Frontend de Release N
  (ejecutada por Santiago durante el Release N+1 para no frenar al
  equipo).

- **4. Cierre E2E y Despliegue:** Cierre de módulos R4 y R5 ---\>
  Pruebas E2E completas con Maestro CLI y validación final de
  carga/despliegue en R5.

**Resumen de Paralelización**

- **Backend 100% paralelo:** Edwin y Tomás trabajan en paralelo en todas
  las Releases (módulos y endpoints separados bajo
  apps/backend/src/modules/).

- **Frontend 100% paralelo:** Mateo y Harold trabajan en paralelo en
  todas las Releases (grupos de rutas separados en mobile-public, y apps
  distintas en R3/R5).

- **Integración controlada:** Las integraciones reales se concentran al
  cierre de cada Release en manos de Santiago, evitando esperas entre
  los 4 desarrolladores principales.

**5. Balance de Carga y Estrategia Git Anti-Conflictos**

**5.1 Revisión de Equilibrio de Carga**

- **Backend (Edwin / Tomás):** Edwin y Tomás tienen carga técnica
  equivalente a lo largo de las 5 Releases. El único pico adicional de
  Tomás en R1 (scoring TDD + properties PostGIS) queda compensado porque
  Santiago asume la carga inicial de bogota_zones y los contratos de
  packages/api-types.

- **Frontend (Mateo / Harold):** Mateo asume el reto de animación
  Reanimated (\< 300 ms) en R4; Harold asume la complejidad del visor
  documental en RAM y UX multi-orientación de mobile-admin en R3 y R5.
  Carga balanceada.

- **Comodín (Santiago):** Santiago actúa como multiplicador de
  velocidad: desbloquea al equipo al inicio de cada Release con
  contratos/infraestructura y absorbe la integración y QA automatizado
  sin frenar el desarrollo paralelo.

**5.2 Estrategia de Ramas Git para Evitar Conflictos de Merge**

- **Rama main:** main: solo releases etiquetados y validados (v1.0.0 ..
  v5.0.0).

- **Rama develop:** develop: rama de integración diaria que dispara CI y
  EAS Update (canal staging).

- **Ramas de trabajo:** Ramas cortas por persona y Release:
  feat/r1-auth-edwin, feat/r1-scoring-tomas, feat/r1-contracts-santiago,
  feat/r1-onboarding-mateo, feat/r1-properties-harold.

- **Separación física:** Regla anti-conflictos: Los módulos de NestJS ya
  están declarados en app.module.ts y las rutas de Expo Router viven en
  carpetas separadas ((auth), (tenant), (landlord), mobile-admin). Cada
  persona trabaja dentro de su carpeta asignada y hace rebase sobre
  develop cada vez que Santiago publica nuevos contratos en
  packages/api-types.
