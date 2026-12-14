/**
 * Messages for API errors, in the app's language, chosen from the error's
 * code. The server's `message` is English developer text and is never shown:
 * a code the app does not know gets the generic message.
 */
import { getLanguage, Language, t, TextKey } from '../i18n';
import { ApiError } from './api';

const MESSAGES: Record<string, TextKey> = {
  network_error: 'errors.network',
  rate_limited: 'errors.rateLimited',
  unauthorized: 'errors.sessionExpired',
  validation_error: 'errors.invalidInput',
  not_found: 'errors.notFound',
  invalid_credentials: 'login.error.invalidCredentials',
  email_taken: 'login.error.emailTaken',
  invalid_email: 'login.error.invalidEmail',
  invalid_code: 'login.error.invalidCode',
  code_expired: 'confirm.error.expired',
  too_many_attempts: 'confirm.error.tooManyAttempts',
};

/** The message for an error from api(), or the generic one for anything else. */
export function describeApiError(error: unknown, language: Language = getLanguage()): string {
  const key = error instanceof ApiError ? MESSAGES[error.code] : undefined;
  return t(key ?? 'errors.generic', undefined, language);
}
