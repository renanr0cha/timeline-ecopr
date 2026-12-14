import { Application, Program, Region } from '../types';
import { parseDateOnly, todayDateOnly } from './dates';

/**
 * The two answers to "include my dates in community statistics?". Neither is
 * pre-selected on a new profile: sharing has to be an explicit choice.
 */
export const SHARING_OPTIONS: { value: boolean; label: string; description: string }[] = [
  {
    value: true,
    label: 'Yes, include my dates',
    description: 'Your milestone dates count towards the combined figures other users see.',
  },
  {
    value: false,
    label: 'No, keep them out',
    description: 'Your dates are only used for your own timeline and estimates.',
  },
];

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
  region: Region;
  /** As typed, YYYY-MM-DD or empty */
  receivedDate: string;
  /** null until the user has chosen */
  statsOptIn: boolean | null;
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
  today: string = todayDateOnly()
): ApplicationFormResult {
  if (!form.program) {
    return {
      ok: false,
      title: 'Choose a program',
      message: 'Select the program you applied under.',
    };
  }

  if (form.statsOptIn === null) {
    return {
      ok: false,
      title: 'Choose whether to share your dates',
      message:
        'Under "Community statistics", choose "Yes, include my dates" or "No, keep them out". You can change this later.',
    };
  }

  let date: string | null = null;
  if (form.receivedDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.receivedDate) || !parseDateOnly(form.receivedDate)) {
      return {
        ok: false,
        title: 'Invalid date',
        message: 'Enter the date as YYYY-MM-DD, or leave it empty.',
      };
    }
    if (form.receivedDate > today) {
      return { ok: false, title: 'Future date', message: 'The date cannot be in the future.' };
    }
    if (form.receivedDate < '2015-01-01') {
      return { ok: false, title: 'Invalid date', message: 'Please check the year of this date.' };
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
