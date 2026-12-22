/**
 * The demo account that App Store and Google Play reviewers sign in with.
 *
 * Safeguards:
 * - The address must start with "app-review" (app-review@..., app-review+x@...),
 *   so the command can never replace or delete a real user's account.
 * - Its email is left unconfirmed and its sharing choice is an explicit "no",
 *   so its made-up dates are never counted in community statistics (even if a
 *   reviewer switches sharing on: unconfirmed accounts are not counted).
 */
import { hashPassword } from './auth/crypto.ts';
import { queryOne, withTransaction, type Pool } from './db.ts';
import { charLength, PASSWORD_MAX } from './validation.ts';

const DEMO_EMAIL = /^app-review(?:[+-][a-z0-9.+-]*)?@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
/** Longer than the app's own minimum: this account is known to exist */
export const DEMO_PASSWORD_MIN = 16;

export class DemoAccountError extends Error {}

function checkEmail(email: string): string {
  const trimmed = email.trim();
  if (trimmed.length > 254 || !DEMO_EMAIL.test(trimmed)) {
    throw new DemoAccountError(
      'DEMO_ACCOUNT_EMAIL must be an address you control that starts with "app-review", e.g. app-review@your-domain'
    );
  }
  return trimmed;
}

/** Sample milestones, in days before today: AOR about four months ago, still waiting for P1. */
const SAMPLE_ENTRIES: [type: string, daysAgo: number, notes: string | null][] = [
  ['submission', 128, 'Sample entry for app review'],
  ['aor', 126, null],
  ['biometrics_request', 120, null],
  ['biometrics_complete', 112, null],
  ['medicals_complete', 98, null],
  ['background_start', 61, 'Sample note: the dates in this account are made up'],
];

/**
 * Create the demo account with its sample data, replacing an earlier one (its
 * sessions end and anything a reviewer changed is undone).
 */
export async function createDemoAccount(
  pool: Pool,
  input: { email: string; password: string }
): Promise<{ replaced: boolean }> {
  const email = checkEmail(input.email);
  const length = charLength(input.password);
  if (length < DEMO_PASSWORD_MIN || length > PASSWORD_MAX) {
    throw new DemoAccountError(
      `DEMO_ACCOUNT_PASSWORD must be ${DEMO_PASSWORD_MIN} to ${PASSWORD_MAX} characters (leave it unset to have one generated)`
    );
  }
  const passwordHash = await hashPassword(input.password);
  return withTransaction(pool, async (client) => {
    const deleted = await client.query('delete from users where email = $1', [email]);
    const user = await queryOne<{ id: string }>(
      client,
      'insert into users (email, password_hash) values ($1, $2) returning id',
      [email, passwordHash]
    );
    await client.query(
      `insert into applications
         (user_id, program, region, application_received_date, stats_opt_in, stats_choice_at)
       values ($1, 'cec', 'roc', (now() at time zone 'utc')::date - $2::int, false, now())`,
      [user!.id, SAMPLE_ENTRIES[0][1]]
    );
    for (const [type, daysAgo, notes] of SAMPLE_ENTRIES) {
      await client.query(
        `insert into timeline_entries (user_id, entry_type, entry_date, notes)
         values ($1, $2, (now() at time zone 'utc')::date - $3::int, $4)`,
        [user!.id, type, daysAgo, notes]
      );
    }
    return { replaced: (deleted.rowCount ?? 0) > 0 };
  });
}

/** Delete the demo account and its data. Returns whether there was one. */
export async function removeDemoAccount(pool: Pool, email: string): Promise<boolean> {
  const result = await pool.query('delete from users where email = $1', [checkEmail(email)]);
  return (result.rowCount ?? 0) > 0;
}
