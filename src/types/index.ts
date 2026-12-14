/**
 * Type definitions for PR Timeline application
 * This file centralizes type definitions used across the application
 */

// Re-export all custom error types
export * from './errors';

/**
 * Entry types for timeline entries
 */
export type EntryType =
  | 'submission'
  | 'aor'
  | 'biometrics_request'
  | 'biometrics_complete'
  | 'medicals_request'
  | 'medicals_complete'
  | 'background_start'
  | 'background_complete'
  | 'additional_docs'
  | 'p1'
  | 'p2'
  | 'ecopr'
  | 'pr_card';

/**
 * Timeline entry data structure
 */
export interface TimelineEntry {
  id?: string;
  user_id?: string;
  entry_type: EntryType;
  entry_date: string;
  notes?: string | null;
  created_at?: string;
  updated_at?: string;
}

/** Immigration programs, keyed the way IRCC keys its processing-time data */
export type Program =
  | 'cec'
  | 'fsw'
  | 'fst'
  | 'pnp-ee'
  | 'pnp-base'
  | 'qsw'
  | 'aip'
  | 'caregiver'
  | 'spousal-canada'
  | 'spousal-abroad'
  | 'pgp'
  | 'other';

/** roc = rest of Canada, quebec = Quebec-selected */
export type Region = 'roc' | 'quebec';

/** The user's application profile (one per user) */
export interface Application {
  id?: string;
  user_id?: string;
  program: Program;
  region: Region;
  /** Date IRCC received the application, YYYY-MM-DD */
  application_received_date: string | null;
  /** When false, the user's dates are left out of community statistics */
  stats_opt_in: boolean;
  /**
   * False when the user has never saved an explicit yes or no (the server
   * then treats them as not sharing). The profile form shows neither option
   * selected in that case. Missing on servers that predate it.
   */
  stats_choice_explicit?: boolean;
}

export type OfficialEstimateStatus = 'estimate' | 'over_10y' | 'need_more_time' | 'no_data';

/** Row returned by the get_my_official_estimate RPC */
export interface OfficialEstimate {
  program: Program;
  region: Region;
  application_month: string | null;
  snapshot_id: number | null;
  /** Date IRCC last updated the figures, YYYY-MM-DD */
  source_last_updated: string | null;
  /** When the server first downloaded these figures (ISO timestamp) */
  fetched_at: string | null;
  /**
   * Last time the server checked IRCC's file and got it (ISO timestamp), even
   * when nothing had changed. Older than a few days means the daily check is
   * not running. Missing on servers that predate this field.
   */
  checked_at?: string | null;
  /** 'archive' = an Internet Archive copy; with checked_at null it has never been confirmed by a live check */
  origin?: OfficialDataOrigin | null;
  /** Region of the matched IRCC row: roc, quebec, or all (not split by region) */
  estimate_region: string | null;
  /** IRCC's estimate of months left for applications received in application_month */
  months_left: number | null;
  status: OfficialEstimateStatus | null;
  people_ahead: number | null;
  people_ahead_text: string | null;
  raw_text: string | null;
  /** IRCC's estimate for someone applying today */
  current_months: number | null;
  current_text: string | null;
  total_waiting: number | null;
  total_waiting_text: string | null;
}

/** IRCC's estimate for one application month of a program */
export interface CohortEstimate {
  application_month: string;
  months_left: number | null;
  status: OfficialEstimateStatus;
  people_ahead: number | null;
}

/**
 * IRCC's figures for the user's program at one past IRCC update (one stored
 * snapshot), from GET /v1/official/estimate `history`, oldest first.
 */
export interface OfficialHistoryPoint {
  snapshot_id: number;
  /** Date IRCC updated the figures, YYYY-MM-DD (null if IRCC's date was unreadable) */
  source_last_updated: string | null;
  /** When the server downloaded this version (ISO timestamp) */
  fetched_at: string;
  /** "Applying today" estimate for the program at that update */
  current_months: number | null;
  current_text: string | null;
  /** Estimate for the user's application month at that update (null without a month) */
  months_left: number | null;
  status: OfficialEstimateStatus | null;
  people_ahead: number | null;
  /** IRCC's wording for that month, e.g. "About 1 month left" (null on older servers) */
  raw_text?: string | null;
  /**
   * 'live': the server's own daily download; 'archive': an Internet Archive copy
   * of an earlier IRCC release (null on older servers)
   */
  origin?: OfficialDataOrigin | null;
}

/** Where a stored IRCC release came from */
export type OfficialDataOrigin = 'live' | 'archive';

/**
 * IRCC's published time for a step at one point in time, from GET
 * /v1/official/estimate `step_history` (one point per month, oldest first).
 */
export interface OfficialStepHistoryPoint {
  /** Today only 'ecopr_to_pr_card' */
  step: string;
  /** IRCC's date for the figure, YYYY-MM-DD */
  source_last_updated: string;
  days: number | null;
  raw_text: string;
  origin: OfficialDataOrigin | null;
}

/**
 * IRCC's published processing time for one step of the user's timeline, from
 * GET /v1/official/estimate `steps`. Not tied to the user's application.
 */
export interface OfficialStepTime {
  /** Today only 'ecopr_to_pr_card': a PR card for a new permanent resident */
  step: string;
  /** Whole days; null when IRCC publishes no number (see raw_text) */
  days: number | null;
  /** IRCC's text, e.g. "37 days" or "Not enough data" */
  raw_text: string;
  snapshot_id?: number;
  /** Date IRCC last updated the figure, YYYY-MM-DD (null if unreadable) */
  source_last_updated: string | null;
  /** When the server first downloaded this version (ISO timestamp) */
  fetched_at?: string | null;
  /** Last successful check of IRCC's file (ISO timestamp) */
  checked_at?: string | null;
  /** 'archive' = an Internet Archive copy; with checked_at null it has never been confirmed by a live check */
  origin?: OfficialDataOrigin | null;
}

/**
 * One month of community figures for one program
 * (GET /v1/stats/community?program=... `stats`).
 */
export interface CommunityStat {
  transition_type: string;
  /** First day of the month the step started, YYYY-MM-DD */
  start_month: string;
  /** Number of users who completed the step */
  count: number;
  median_days: number;
  /** null when fewer than 10 people are in the group (the server then sends the median only) */
  p25_days: number | null;
  p75_days: number | null;
  /** Users who started the step that month and have not finished it */
  waiting_count: number;
}

/**
 * Pooled community figures for one calendar quarter of one program
 * (GET /v1/stats/community?program=... `quarters`). At most one per step.
 */
export interface CommunityQuarter {
  transition_type: string;
  /** e.g. "2026-Q3" */
  quarter: string;
  /** First day of the quarter's first month, e.g. 2026-07-01 */
  from_month: string;
  /** First day of the quarter's last month, e.g. 2026-09-01 */
  to_month: string;
  /** People who started the step in the quarter and have already finished it */
  count: number;
  median_days: number;
  /** null when fewer than 10 people are in the group */
  p25_days: number | null;
  p75_days: number | null;
}

/** Everything GET /v1/stats/community returns for one program */
export interface CommunityFigures {
  stats: CommunityStat[];
  quarters: CommunityQuarter[];
}

/**
 * Legacy statistics shape, used only by the dev demo screens in src/dev.
 */
export interface CommunityStatistic {
  transition_type: string;
  avg_days: number;
  min_days: number;
  max_days: number;
  count: number;
  month_year?: string;
  waiting_count?: number; // Count of people waiting (e.g., with P2 waiting for ecoPR)
  week_breakdown?: WeeklyBreakdown[]; // Weekly breakdown data
}

/**
 * Weekly breakdown of statistics
 */
export interface WeeklyBreakdown {
  week_range: string;
  count: number;
}

/**
 * Navigation parameters for stack navigator
 */
export type RootStackParamList = {
  Main: undefined;
  Home: undefined;
  AddEntry: {
    entryType?: EntryType;
    entryId?: string;
    mode?: 'create' | 'edit';
    onComplete?: () => void;
    existingEntries?: TimelineEntry[];
  };
  ApplicationProfile: undefined;
  ConfirmEmail: undefined;
  MockDataDemo: undefined;
  StatisticsTab: undefined;
};

/**
 * Navigation parameters for bottom tabs
 */
export type TabsParamList = {
  HomeTab: undefined;
  StatisticsTab: undefined;
  SettingsTab: undefined;
};

// Define application-wide types
/**
 * Statistics for a user's journey transition metrics
 */
export interface TransitionStatistics {
  submissionToAOR: number;
  aorToBiometrics: number;
  biometricsToMedicals: number;
  backgroundCheckDuration: number;
  totalProcessingTime: number;
  applicationProgress: number;
  estimatedDaysRemaining: number;
  milestoneNotes: {
    title: string;
    description: string;
  }[];
}
