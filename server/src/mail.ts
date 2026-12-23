import nodemailer from 'nodemailer';

import { type OutgoingMail, sendWithCloudflare } from './cloudflare-mail.ts';
import type { Config } from './config.ts';
import type { Logger } from './logger.ts';

/** The languages emails are written in; anything else is sent in English. */
export type Locale = 'en' | 'fr';
export const LOCALES: readonly Locale[] = ['en', 'fr'];

/**
 * A client's language as a Locale: any French tag ("fr", "fr-CA", "fr_FR")
 * is French, anything else (missing, unknown, not a string) is English.
 * Never an error: old clients send nothing.
 */
export function normalizeLocale(value: unknown): Locale {
  return typeof value === 'string' && /^fr(?:$|[-_])/i.test(value.trim()) ? 'fr' : 'en';
}

export interface PasswordResetMessage {
  to: string;
  code: string;
  /** For logs only (never log the address). */
  userId: string;
  validMinutes: number;
  /** The language to write the email in (default English) */
  locale?: Locale;
}

/** Same fields as a reset message: a 6-digit code for one address. */
export type EmailVerificationMessage = PasswordResetMessage;

export interface Mailer {
  sendPasswordResetCode(message: PasswordResetMessage): Promise<void>;
  sendEmailVerificationCode(message: EmailVerificationMessage): Promise<void>;
  close?(): void;
}

/**
 * What a failed send is logged with: the error's name and its SMTP or Cloudflare codes only.
 * The message and `response` of a mail error repeat the mail server's reply,
 * which often contains the recipient's address
 * ("550 5.1.1 <someone@example.com>: Recipient address rejected"), so they
 * are never logged.
 */
export function mailErrorSummary(error: unknown): Record<string, string | number> {
  const summary: Record<string, string | number> = {};
  const name = error instanceof Error ? error.name : typeof error;
  summary.name = /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(name) ? name : 'Error';
  if (error && typeof error === 'object') {
    const { code, responseCode, command } = error as Record<string, unknown>;
    // Nodemailer codes ("EENVELOPE", "EAUTH"), Cloudflare's ("CF_10208") and SMTP commands ("RCPT TO")
    if (typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,39}$/.test(code)) summary.code = code;
    if (typeof responseCode === 'number' && Number.isInteger(responseCode)) {
      summary.response_code = responseCode;
    }
    if (typeof command === 'string' && /^[A-Z]{2,10}(?: [A-Z]{2,10})?$/.test(command)) {
      summary.command = command;
    }
  }
  return summary;
}

/** The app's name is a brand and is not translated. */
const APP_NAME = 'Pousar';

export const PASSWORD_RESET_SUBJECT: Record<Locale, string> = {
  en: `Your ${APP_NAME} password reset code`,
  fr: `Votre code ${APP_NAME} pour réinitialiser votre mot de passe`,
};

export function passwordResetText(code: string, validMinutes: number, locale: Locale = 'en'): string {
  if (locale === 'fr') {
    // French typography: a no-break space (U+00A0) before ":" and ";"
    return [
      `Votre code ${APP_NAME} pour réinitialiser votre mot de passe\u00a0: ${code}`,
      '',
      `Entrez-le dans l’application d’ici ${validMinutes}\u00a0minutes. Il ne peut être utilisé qu’une seule fois.`,
      '',
      'Si vous n’avez pas demandé à réinitialiser votre mot de passe, vous pouvez ignorer ce courriel\u00a0;',
      'votre mot de passe n’a pas changé.',
    ].join('\n');
  }
  return [
    `Your ${APP_NAME} password reset code is: ${code}`,
    '',
    `Enter it in the app within ${validMinutes} minutes. It can be used once.`,
    '',
    'If you did not ask to reset your password, you can ignore this email;',
    'your password has not changed.',
  ].join('\n');
}

export const EMAIL_VERIFICATION_SUBJECTS: Record<Locale, string> = {
  en: `Your ${APP_NAME} email confirmation code`,
  fr: `Votre code ${APP_NAME} pour confirmer votre adresse courriel`,
};

/** The English subject (kept for existing callers) */
export const EMAIL_VERIFICATION_SUBJECT = EMAIL_VERIFICATION_SUBJECTS.en;

export function emailVerificationText(
  code: string,
  validMinutes: number,
  locale: Locale = 'en'
): string {
  if (locale === 'fr') {
    return [
      `Votre code ${APP_NAME} pour confirmer votre adresse courriel\u00a0: ${code}`,
      '',
      `Entrez-le dans l’application d’ici ${validMinutes}\u00a0minutes pour confirmer votre adresse courriel.`,
      'Il ne peut être utilisé qu’une seule fois.',
      '',
      `Si vous n’avez pas créé de compte ${APP_NAME}, vous pouvez ignorer ce courriel.`,
    ].join('\n');
  }
  return [
    `Your ${APP_NAME} email confirmation code is: ${code}`,
    '',
    `Enter it in the app within ${validMinutes} minutes to confirm your email address.`,
    'It can be used once.',
    '',
    `If you did not create a ${APP_NAME} account, you can ignore this email.`,
  ].join('\n');
}

/** How messages leave: Cloudflare when it is set up, otherwise SMTP, otherwise undefined. */
function createTransport(
  config: Config
): { sendMail(mail: OutgoingMail): Promise<unknown>; close(): void } | undefined {
  const { cloudflareMail, smtpUrl } = config;
  if (cloudflareMail) {
    return { sendMail: (mail) => sendWithCloudflare(cloudflareMail, mail), close() {} };
  }
  return smtpUrl ? nodemailer.createTransport(smtpUrl) : undefined;
}

export function createMailer(config: Config, logger: Logger): Mailer {
  const transport = createTransport(config);
  if (transport && config.mailFrom) {
    const from = config.mailFrom;
    return {
      async sendPasswordResetCode({ to, code, userId, validMinutes, locale = 'en' }) {
        await transport.sendMail({
          from,
          to,
          subject: PASSWORD_RESET_SUBJECT[locale],
          text: passwordResetText(code, validMinutes, locale),
        });
        logger.info('password reset email sent', { user_id: userId });
      },
      async sendEmailVerificationCode({ to, code, userId, validMinutes, locale = 'en' }) {
        await transport.sendMail({
          from,
          to,
          subject: EMAIL_VERIFICATION_SUBJECTS[locale],
          text: emailVerificationText(code, validMinutes, locale),
        });
        logger.info('email confirmation code sent', { user_id: userId });
      },
      close() {
        transport.close();
      },
    };
  }

  if (config.isProduction) {
    logger.warn(
      'email is not configured (MAIL_FROM with CLOUDFLARE_* or SMTP_URL unset); password reset and email confirmation codes cannot be delivered'
    );
    return {
      async sendPasswordResetCode({ userId }) {
        logger.warn('password reset requested but email is not configured; code not sent', {
          user_id: userId,
        });
      },
      async sendEmailVerificationCode({ userId }) {
        logger.warn('email confirmation code issued but email is not configured; code not sent', {
          user_id: userId,
        });
      },
    };
  }

  // Development only: print the code so the flow can be tested without email.
  return {
    async sendPasswordResetCode({ code, userId }) {
      logger.info('password reset code (email not configured, development only)', {
        user_id: userId,
        code,
      });
    },
    async sendEmailVerificationCode({ code, userId }) {
      logger.info('email confirmation code (email not configured, development only)', {
        user_id: userId,
        code,
      });
    },
  };
}
