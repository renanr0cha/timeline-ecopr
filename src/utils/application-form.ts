import { getLanguage, Language, t, TextKey } from '../i18n';
import { Application, Program, Region } from '../types';
import { parseDateOnly, todayDateOnly } from './dates';

/**
 * The two answers to "include my dates in community statistics?". Neither is
 * pre-selected on a new profile: sharing has to be an explicit choice.
 */
export function sharingOptions(
  language: Language = getLanguage()
): { value: boolean; label: string; description: string }[] {
  return [
    {
      value: true,
      label: t('profile.sharing.yes', undefined, language),
      description: t('profile.sharing.yesDescription', undefined, language),
    },
    {
      value: false,
      label: t('profile.sharing.no', undefined, language),
      description: t('profile.sharing.noDescription', undefined, language),
    },
  ];
}

/**
 * The sharing answer to show for a saved profile: the saved yes or no only if
 * the user chose it explicitly; otherwise null (neither option selected), so
 * the user is asked again. Servers that predate stats_choice_explicit only
 * ever stored explicit answers from this version of the form.
 */
export function initialSharingChoice(
  application: Pick<Application, 'stats_opt_in' | 'stats_choice_explicit'>
): boolean | null {
  if (application.stats_choice_explicit === false) return null;
  return application.stats_opt_in;
}

export interface ApplicationFormState {
  program: Program | null;
  /**
   * null until the user has chosen: for spouse or partner and parents or
   * grandparents, IRCC publishes separate Quebec estimates, so a default
   * would pick an estimate on the user's behalf
   */
  region: Region | null;
  /** As typed, YYYY-MM-DD or empty */
  receivedDate: string;
  /** null until the user has chosen */
  statsOptIn: boolean | null;
}

/**
 * True when the form differs from what it showed once loaded (the saved
 * profile, or for a new profile the suggested date): leaving would discard
 * those changes. The date is compared as typed, ignoring surrounding spaces.
 */
export function hasUnsavedChanges(
  initial: ApplicationFormState | null,
  current: ApplicationFormState
): boolean {
  if (!initial) return false;
  return (
    initial.program !== current.program ||
    initial.region !== current.region ||
    initial.receivedDate.trim() !== current.receivedDate.trim() ||
    initial.statsOptIn !== current.statsOptIn
  );
}

/**
 * A gentle note under "Where do you plan to live?" when the answer does not
 * fit the program: Quebec skilled workers are selected by Quebec to live
 * there. Only a hint: saving is never blocked (plans change, and IRCC's
 * figure for this program is the same for both answers).
 */
export function regionHint(program: Program | null, region: Region | null): TextKey | null {
  return program === 'qsw' && region === 'roc' ? 'profile.region.qswHint' : null;
}

type ApplicationInput = Pick<
  Application,
  'program' | 'region' | 'application_received_date' | 'stats_opt_in'
>;

export type ApplicationFormResult =
  { ok: true; value: ApplicationInput } | { ok: false; title: string; message: string };

/**
 * Check the profile form before saving. Returns what to send, or the first
 * missing or invalid field explained for an alert.
 */
export function validateApplicationForm(
  form: ApplicationFormState,
  today: string = todayDateOnly(),
  language: Language = getLanguage()
): ApplicationFormResult {
  const fail = (title: TextKey, message: TextKey): ApplicationFormResult => ({
    ok: false,
    title: t(title, undefined, language),
    message: t(message, undefined, language),
  });

  if (!form.program) {
    return fail('profile.error.program.title', 'profile.error.program.message');
  }

  if (!form.region) {
    return fail('profile.error.region.title', 'profile.error.region.message');
  }

  if (form.statsOptIn === null) {
    return fail('profile.error.sharing.title', 'profile.error.sharing.message');
  }

  let date: string | null = null;
  if (form.receivedDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.receivedDate) || !parseDateOnly(form.receivedDate)) {
      return fail('profile.error.invalidDate.title', 'profile.error.invalidDate.message');
    }
    if (form.receivedDate > today) {
      return fail('profile.error.future.title', 'profile.error.future.message');
    }
    if (form.receivedDate < '2015-01-01') {
      return fail('profile.error.invalidDate.title', 'profile.error.year.message');
    }
    date = form.receivedDate;
  }

  return {
    ok: true,
    value: {
      program: form.program,
      region: form.region,
      application_received_date: date,
      stats_opt_in: form.statsOptIn,
    },
  };
}
