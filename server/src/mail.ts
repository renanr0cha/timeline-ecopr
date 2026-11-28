import nodemailer from 'nodemailer';

import type { Config } from './config.ts';
import type { Logger } from './logger.ts';

export interface PasswordResetMessage {
  to: string;
  code: string;
  /** For logs only (never log the address). */
  userId: string;
  validMinutes: number;
}

export interface Mailer {
  sendPasswordResetCode(message: PasswordResetMessage): Promise<void>;
  close?(): void;
}

export function passwordResetText(code: string, validMinutes: number): string {
  return [
    `Your PR Timeline password reset code is: ${code}`,
    '',
    `Enter it in the app within ${validMinutes} minutes. It can be used once.`,
    '',
    'If you did not ask to reset your password, you can ignore this email;',
    'your password has not changed.',
  ].join('\n');
}

export function createMailer(config: Config, logger: Logger): Mailer {
  if (config.smtpUrl && config.mailFrom) {
    const transport = nodemailer.createTransport(config.smtpUrl);
    const from = config.mailFrom;
    return {
      async sendPasswordResetCode({ to, code, userId, validMinutes }) {
        await transport.sendMail({
          from,
          to,
          subject: 'Your PR Timeline password reset code',
          text: passwordResetText(code, validMinutes),
        });
        logger.info('password reset email sent', { user_id: userId });
      },
      close() {
        transport.close();
      },
    };
  }

  if (config.isProduction) {
    logger.warn('email is not configured (SMTP_URL / MAIL_FROM unset); password reset codes cannot be delivered');
    return {
      async sendPasswordResetCode({ userId }) {
        logger.warn('password reset requested but email is not configured; code not sent', {
          user_id: userId,
        });
      },
    };
  }

  // Development only: print the code so the flow can be tested without SMTP.
  return {
    async sendPasswordResetCode({ code, userId }) {
      logger.info('password reset code (email not configured, development only)', {
        user_id: userId,
        code,
      });
    },
  };
}
