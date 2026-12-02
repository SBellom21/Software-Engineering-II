/** API pública del módulo verification (Tomás: push y reautorización de Gmail). */
export { VerificationModule } from './verification.module';
export { GmailWorker, PUSH_NOTIFIER } from './gmail.worker';
export type { PushNotifier } from './gmail.worker';
