/**
 * Cloudflare Email Sending over its HTTPS API. Its SMTP server only listens on
 * port 465, which Hetzner blocks outgoing, so SMTP is not an option there.
 * https://developers.cloudflare.com/email-service/api/send-emails/rest-api/
 */
export interface CloudflareMailConfig {
  accountId: string;
  token: string;
}

export interface OutgoingMail {
  from: string;
  to: string;
  subject: string;
  text: string;
}

const TIMEOUT_MS = 10_000;

/**
 * Carries codes only: Cloudflare's error texts can repeat the recipient.
 * `code` is Cloudflare's error number ("CF_10208") or a network code, in the
 * shape `mailErrorSummary` lets into the log.
 */
export class CloudflareMailError extends Error {
  readonly code: string;
  readonly responseCode: number | undefined;

  constructor(code: string, responseCode?: number) {
    super(`Cloudflare email failed: ${code}`);
    this.name = 'CloudflareMailError';
    this.code = code;
    this.responseCode = responseCode;
  }
}

/** "Pousar <no-reply@example.com>" or a bare address, as the API wants it. */
export function parseSender(from: string): { address: string; name?: string } {
  const named = from.match(/^\s*"?([^"<]*?)"?\s*<([^<>\s]+)>\s*$/);
  const [, name, address] = named ?? [];
  if (!address) return { address: from };
  return name ? { address, name } : { address };
}

export async function sendWithCloudflare(
  config: CloudflareMailConfig,
  { from, to, subject, text }: OutgoingMail
): Promise<void> {
  let res: Response;
  try {
    res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(config.accountId)}/email/sending/send`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: parseSender(from), to, subject, text }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
  } catch (err) {
    throw new CloudflareMailError(
      err instanceof Error && err.name === 'TimeoutError' ? 'ETIMEDOUT' : 'ECONNECTION'
    );
  }
  const body = (await res.json().catch(() => null)) as {
    success?: unknown;
    errors?: { code?: unknown }[];
    result?: { permanent_bounces?: unknown; suppressed_recipients?: unknown };
  } | null;
  if (!res.ok || body?.success !== true) {
    const code = body?.errors?.[0]?.code;
    throw new CloudflareMailError(typeof code === 'number' ? `CF_${code}` : 'CF_ERROR', res.status);
  }
  // Accepted by the API, but nobody will receive it.
  const refused = [body.result?.permanent_bounces, body.result?.suppressed_recipients];
  if (refused.some((list) => Array.isArray(list) && list.length > 0)) {
    throw new CloudflareMailError('CF_BOUNCED');
  }
}
