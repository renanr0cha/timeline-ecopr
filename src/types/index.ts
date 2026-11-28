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
  fetched_at: string | null;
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

/** Row returned by the get_community_statistics RPC */
export interface CommunityStat {
  transition_type: string;
  /** First day of the month the step started, YYYY-MM-DD */
  start_month: string;
  /** Number of users who completed the step */
  count: number;
  median_days: number;
  p25_days: number;
  p75_days: number;
  /** Users who started the step that month and have not finished it */
  waiting_count: number;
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
