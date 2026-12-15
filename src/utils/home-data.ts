import { getLanguage, Language, t } from '../i18n';
import type { OfficialData } from '../services/official-data-service';
import { Application, CommunityStat, OfficialStepTime, TimelineEntry } from '../types';
import { findOfficialStep } from './estimates';

/** What the Home screen shows from its three secondary requests */
export interface HomeEstimateState {
  application: Application | null;
  estimate: OfficialData['estimate'];
  history: OfficialData['history'];
  /** IRCC's recent application months for the program (see programWideFigure) */
  cohorts: OfficialData['cohorts'];
  steps: OfficialStepTime[];
  communityStats: CommunityStat[];
  /** The official estimate card cannot be shown (its data or the profile failed to load) */
  estimatesFailed: boolean;
}

/**
 * Combine the Home screen's requests so one failing does not hide what the
 * others returned:
 * - IRCC's step figures (the PR card) need only the official data;
 * - the estimate card needs the official data and the application profile;
 * - community statistics are optional (without them the current step shows no
 *   "typical" figure).
 */
export function homeEstimateState(
  official: PromiseSettledResult<OfficialData>,
  application: PromiseSettledResult<Application | null>,
  stats: PromiseSettledResult<CommunityStat[]>
): HomeEstimateState {
  const officialData = official.status === 'fulfilled' ? official.value : null;
  const app = application.status === 'fulfilled' ? application.value : null;
  const estimateUsable = officialData !== null && application.status === 'fulfilled';
  return {
    application: estimateUsable ? app : null,
    estimate: estimateUsable ? officialData.estimate : null,
    history: estimateUsable ? officialData.history : [],
    cohorts: estimateUsable ? officialData.cohorts : [],
    steps: officialData?.steps ?? [],
    communityStats: stats.status === 'fulfilled' ? stats.value : [],
    estimatesFailed: !estimateUsable,
  };
}

/** Where the timeline on Home came from: the server, or development mock data */
export type HomeDataSource = 'live' | 'mock';

/**
 * After the timeline fails to load: keep what is already on screen (loaded
 * earlier in this session from the same source) under a small "Couldn't
 * refresh" banner, rather than replace it with the full error card. With
 * nothing loaded yet, or only data from the other source (mock data was just
 * switched on or off), the error card is shown.
 */
export function keepShownDataOnFailure(
  shownSource: HomeDataSource | null,
  source: HomeDataSource
): boolean {
  return shownSource === source;
}

/**
 * IRCC's PR card figure to show with the user's current step: only while they
 * wait for the PR card (eCOPR recorded, no PR card yet) and IRCC's figure is
 * known. Independent of the application profile and community statistics.
 */
export function prCardFigureForStep(
  transition: string | null | undefined,
  steps: OfficialStepTime[]
): OfficialStepTime | null {
  return transition === 'ecopr-pr_card' ? findOfficialStep(steps) : null;
}

/**
 * The milestone that closes the application in the user's timeline: eCOPR,
 * or a PR card when no eCOPR is recorded. Null while the application is still
 * in IRCC's queue. Once it is set, IRCC's queue estimate (time left, people
 * ahead) no longer applies to the user.
 */
export function finalisedMilestone(entries: TimelineEntry[]): 'ecopr' | 'pr_card' | null {
  if (entries.some((e) => e.entry_type === 'ecopr')) return 'ecopr';
  if (entries.some((e) => e.entry_type === 'pr_card')) return 'pr_card';
  return null;
}

/** What the Home estimate card says once the application is finalised */
export function finalisedApplicationText(
  milestone: 'ecopr' | 'pr_card',
  language: Language = getLanguage(),
  /** Where the note is shown: Home points to the Statistics tab, Statistics to the figures below */
  shownOn: 'home' | 'statistics' = 'home'
): string {
  const why = t(
    milestone === 'ecopr' ? 'home.finalised.ecopr' : 'home.finalised.prCard',
    undefined,
    language
  );
  const where = t(
    shownOn === 'home' ? 'home.finalised.onHome' : 'home.finalised.onStatistics',
    undefined,
    language
  );
  return `${why} ${where}`;
}
