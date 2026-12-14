-- =============================================================================
-- 0006_email_verification: confirm that the account's email address works
--
-- Community statistics only count accounts with a confirmed email, so faking
-- several accounts to isolate a real person's dates needs as many working
-- mailboxes. It also shows that password reset codes reach the user.
--
-- 1. users.email_verified_at: when the user entered a code sent to their email
--    (or completed a password reset, which proves the same). Null = not
--    confirmed. Every existing account stays unconfirmed: nothing was ever
--    sent to check it.
-- 2. email_verifications / email_verification_issues: the same design as
--    password_resets / password_reset_issues (0001), in separate tables so the
--    deployed reset flow and its one-code-per-user key are left untouched:
--    at most one active code per user (only a hash is stored), 15-minute
--    expiry, a counter of wrong guesses, and one row per issued code kept for
--    24 h to cap codes per account per hour and per day. Expired codes and old
--    issue rows are purged by the daily job, like reset codes.
--
-- Adding a nullable column without a default does not rewrite the table.
-- =============================================================================

-- Fail fast instead of queueing behind a long-running query on a live table.
set local lock_timeout = '10s';

alter table users
  add column email_verified_at timestamptz;

comment on column users.email_verified_at is
  'When the user proved they receive email at this address (confirmation code, or a completed password reset). Null = not confirmed; such accounts are left out of community statistics.';

-- At most one active confirmation code per user (primary key on user_id).
-- attempts counts wrong guesses against this code only; a new code starts at 0.
create table email_verifications (
  user_id uuid primary key references users (id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  attempts integer not null default 0,
  constraint email_verifications_attempts_check check (attempts >= 0)
);

-- One row per issued confirmation code, kept for 24 h: caps codes per account
-- per rolling hour / day (bounds guessing and email bombing).
create table email_verification_issues (
  user_id uuid not null references users (id) on delete cascade,
  issued_at timestamptz not null default now()
);

create index email_verification_issues_user_id_issued_at_idx
  on email_verification_issues (user_id, issued_at);
