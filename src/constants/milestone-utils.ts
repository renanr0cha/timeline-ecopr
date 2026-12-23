import { Ionicons } from '@expo/vector-icons';

import { getLanguage, Language, lowerFirst, t, TextKey } from '../i18n';
import { EntryType } from '../types';
import { daysSince, formatDateOnly, toDateOnly } from '../utils/dates';

/**
 * Maps entry types to their icon names from Ionicons
 */
export const ENTRY_TYPE_ICONS: Record<EntryType, keyof typeof Ionicons.glyphMap> = {
  submission: 'paper-plane-outline',
  aor: 'document-text-outline',
  biometrics_request: 'finger-print-outline',
  biometrics_complete: 'checkmark-circle-outline',
  medicals_request: 'medical-outline',
  medicals_complete: 'medkit-outline',
  background_start: 'shield-outline',
  background_complete: 'shield-checkmark-outline',
  additional_docs: 'folder-open-outline',
  p1: 'person-outline',
  p2: 'people-outline',
  ecopr: 'mail-outline',
  pr_card: 'card-outline',
};

const MONTH_INDEX: Record<string, number> = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
};

/**
 * Calculate how many calendar days ago a date was.
 * Accepts `YYYY-MM-DD` (or an ISO timestamp) and the display format "Nov 7, 2024".
 */
export const getDaysAgo = (dateString: string): number => {
  if (!dateString) return 0;

  const display = /^([A-Za-z]{3})\.?\s(\d{1,2}),\s(\d{4})$/.exec(dateString);
  if (display && display[1] in MONTH_INDEX) {
    const iso = formatDateOnly(
      new Date(Number(display[3]), MONTH_INDEX[display[1]], Number(display[2]))
    );
    return daysSince(iso) ?? 0;
  }

  const iso = toDateOnly(dateString);
  return iso ? (daysSince(iso) ?? 0) : 0;
};

/**
 * `hex` (#rrggbb) at `alpha` (0 to 1) laid over white, as an opaque #rrggbb.
 * Use it for tinted cards that have a shadow: on Android the elevation shadow
 * shows through a translucent background as a hard tinted band, where iOS
 * only draws the soft glow around the card.
 */
export const tintOnWhite = (hex: string, alpha: number): string => {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16);
    return Math.round(255 - (255 - value) * alpha)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
};

/**
 * Provides gradient colors for milestone types
 * Reused across components for consistent styling
 */
export const getMilestoneGradient = (
  milestone: EntryType,
  isCompleted: boolean = true
): readonly [string, string] => {
  if (!isCompleted) {
    return ['#e5e7eb', '#d1d5db'] as const; // neutral gradient for incomplete
  }

  switch (milestone) {
    case 'submission':
      return ['#9333ea', '#a855f7'] as const; // purple gradient
    case 'aor':
      return ['#e11e38', '#ef4444'] as const; // maple red gradient
    case 'biometrics_request':
      return ['#0d9488', '#14b8a6'] as const; // teal gradient
    case 'biometrics_complete':
      return ['#0d9488', '#0f766e'] as const; // dark teal gradient
    case 'medicals_request':
      return ['#3b82f6', '#60a5fa'] as const; // blue gradient
    case 'medicals_complete':
      return ['#2563eb', '#3b82f6'] as const; // darker blue gradient
    case 'background_start':
      return ['#eab308', '#facc15'] as const; // yellow gradient
    case 'background_complete':
      return ['#ca8a04', '#eab308'] as const; // darker yellow gradient
    case 'additional_docs':
      return ['#f97316', '#fb923c'] as const; // orange gradient
    case 'p1':
      return ['#dc2626', '#ef4444'] as const; // hope red gradient
    case 'p2':
      return ['#dc2626', '#b91c1c'] as const; // darker hope red gradient
    case 'ecopr':
      return ['#22c55e', '#4ade80'] as const; // success gradient
    case 'pr_card':
      return ['#f59e0b', '#fbbf24'] as const; // waiting/amber gradient
    default:
      return ['#6b7280', '#9ca3af'] as const; // gray gradient
  }
};

const MILESTONE_NAMES: Record<EntryType, TextKey> = {
  submission: 'milestone.submission',
  aor: 'milestone.aor',
  biometrics_request: 'milestone.biometricsRequest',
  biometrics_complete: 'milestone.biometricsComplete',
  medicals_request: 'milestone.medicalsRequest',
  medicals_complete: 'milestone.medicalsComplete',
  background_start: 'milestone.backgroundStart',
  background_complete: 'milestone.backgroundComplete',
  additional_docs: 'milestone.additionalDocs',
  p1: 'milestone.p1',
  p2: 'milestone.p2',
  ecopr: 'milestone.ecopr',
  pr_card: 'milestone.prCard',
};

const MILESTONE_DESCRIPTIONS: Record<EntryType, TextKey> = {
  submission: 'milestone.description.submission',
  aor: 'milestone.description.aor',
  biometrics_request: 'milestone.description.biometricsRequest',
  biometrics_complete: 'milestone.description.biometricsComplete',
  medicals_request: 'milestone.description.medicalsRequest',
  medicals_complete: 'milestone.description.medicalsComplete',
  background_start: 'milestone.description.backgroundStart',
  background_complete: 'milestone.description.backgroundComplete',
  additional_docs: 'milestone.description.additionalDocs',
  p1: 'milestone.description.p1',
  p2: 'milestone.description.p2',
  ecopr: 'milestone.description.ecopr',
  pr_card: 'milestone.description.prCard',
};

/**
 * Gets the display name for a milestone
 */
export const getMilestoneName = (
  milestone: EntryType,
  language: Language = getLanguage()
): string =>
  milestone in MILESTONE_NAMES ? t(MILESTONE_NAMES[milestone], undefined, language) : milestone;

/**
 * The milestone's name inside a sentence ("Waiting for your PR card"): in
 * French a name that is an ordinary noun is lower case ("votre carte RP"),
 * while acronyms keep their capitals ("votre AR", "votre CRP électronique").
 */
export const getMilestoneNameInSentence = (
  milestone: EntryType,
  language: Language = getLanguage()
): string => {
  const name = getMilestoneName(milestone, language);
  if (language === 'en') return name;
  return /^[A-ZÀ-Ý][a-zà-ÿ]/.test(name) ? lowerFirst(name) : name;
};

/** One line describing the milestone, e.g. "Acknowledgement of Receipt" */
export const getMilestoneDescription = (
  milestone: EntryType,
  language: Language = getLanguage()
): string => t(MILESTONE_DESCRIPTIONS[milestone], undefined, language);

const CONNECTOR_GREY = '#d1d5db';
const PENDING_CONNECTOR_ALPHA = 0.4;

/**
 * Colours of the timeline line between two neighbouring milestones, top to
 * bottom: at the upper icon, halfway, and at the lower icon. Each milestone
 * draws its own half, so both halves take the halfway colour from here and meet
 * without a visible step. Next to a pending milestone the line is paler.
 */
export const getConnectorColors = (
  above: EntryType,
  aboveCompleted: boolean,
  below: EntryType,
  belowCompleted: boolean
): readonly [string, string, string] => {
  const shade = (color: string, completed: boolean) =>
    completed ? color : tintOnWhite(color, PENDING_CONNECTOR_ALPHA);
  return [
    shade(getMilestoneGradient(above, aboveCompleted)[1], aboveCompleted),
    shade(CONNECTOR_GREY, aboveCompleted && belowCompleted),
    shade(getMilestoneGradient(below, belowCompleted)[0], belowCompleted),
  ];
};
