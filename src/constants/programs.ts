import { getLanguage, Language, lowerFirstInSentence, t, TextKey } from '../i18n';
import { Program, Region } from '../types';

interface ProgramDefinition {
  value: Program;
  label: TextKey;
  description?: TextKey;
  /**
   * The people in the program, as a phrase with its preposition, when the
   * general form ("in the {label} program", "du programme « {label} »") does
   * not fit: a name that already says "Program", and "Other".
   */
  group?: TextKey;
}

/** The programs IRCC publishes processing times for, in display order. */
const PROGRAMS: ProgramDefinition[] = [
  { value: 'cec', label: 'program.cec', description: 'program.description.expressEntry' },
  { value: 'fsw', label: 'program.fsw', description: 'program.description.expressEntry' },
  { value: 'fst', label: 'program.fst', description: 'program.description.noEstimate' },
  {
    value: 'pnp-ee',
    label: 'program.pnp',
    description: 'program.description.throughExpressEntry',
  },
  {
    value: 'pnp-base',
    label: 'program.pnp',
    description: 'program.description.notThroughExpressEntry',
  },
  { value: 'qsw', label: 'program.qsw', description: 'program.description.quebecSelected' },
  { value: 'aip', label: 'program.aip', group: 'program.group.aip' },
  { value: 'caregiver', label: 'program.caregiver' },
  {
    value: 'spousal-canada',
    label: 'program.spousal',
    description: 'program.description.insideCanada',
  },
  {
    value: 'spousal-abroad',
    label: 'program.spousal',
    description: 'program.description.outsideCanada',
  },
  { value: 'pgp', label: 'program.pgp' },
  {
    value: 'other',
    label: 'program.other',
    description: 'program.description.noEstimate',
    group: 'program.group.other',
  },
];

export interface ProgramOption {
  value: Program;
  label: string;
  /** Second line in the program list; empty when there is none */
  description: string;
}

/** Display names for the programs, in the given language. */
export function programOptions(language: Language = getLanguage()): ProgramOption[] {
  return PROGRAMS.map((p) => ({
    value: p.value,
    label: t(p.label, undefined, language),
    description: p.description ? t(p.description, undefined, language) : '',
  }));
}

export const PROGRAM_VALUES: readonly Program[] = PROGRAMS.map((p) => p.value);

const REGIONS: { value: Region; label: TextKey }[] = [
  { value: 'roc', label: 'region.roc' },
  { value: 'quebec', label: 'region.quebec' },
];

export function regionOptions(
  language: Language = getLanguage()
): { value: Region; label: string }[] {
  return REGIONS.map((r) => ({ value: r.value, label: t(r.label, undefined, language) }));
}

/**
 * True when another program has the same display name (the two provincial
 * nominee programs, the two spouse or partner programs): those names are
 * always shown with their description so the programs can be told apart.
 */
const sharesLabel = (definition: ProgramDefinition): boolean =>
  PROGRAMS.some((p) => p.value !== definition.value && p.label === definition.label);

/** `base` followed by the description in brackets when the name is shared */
const qualified = (base: string, definition: ProgramDefinition, language: Language): string =>
  definition.description && sharesLabel(definition)
    ? t(
        'program.withDescription',
        {
          label: base,
          // Mid-name: only the first letter is lowered, proper nouns keep their
          // capitals ("through Express Entry", "par Entrée express")
          description: lowerFirstInSentence(
            t(definition.description, undefined, language),
            language
          ),
        },
        language
      )
    : base;

/**
 * The program's name on its own: "Canadian Experience Class", and for
 * programs that share a name, with their description: "Provincial Nominee
 * (through Express Entry)", "Spouse or partner (living inside Canada)".
 */
export const getProgramLabel = (program: Program, language: Language = getLanguage()): string => {
  const definition = PROGRAMS.find((p) => p.value === program);
  if (!definition) return program;
  return qualified(t(definition.label, undefined, language), definition, language);
};

/**
 * The people in a program, with the preposition the sentence needs, so the
 * name is never squeezed in front of "users": "at least 5 people in the
 * Spouse or partner (living inside Canada) program", "people in other
 * programs"; French "personnes du programme « Aides familiaux »",
 * "personnes d’autres programmes".
 */
export const getProgramGroup = (program: Program, language: Language = getLanguage()): string => {
  const definition = PROGRAMS.find((p) => p.value === program);
  if (definition?.group) return t(definition.group, undefined, language);
  return t('program.group', { label: getProgramLabel(program, language) }, language);
};

/**
 * A short line next to IRCC's figure saying which region it is for, when
 * IRCC publishes Quebec separately for the program (`estimateRegion` is the
 * region of the figure shown: 'roc' or 'quebec'). Null when IRCC does not
 * split the program ('all' or null): the figure is then for everyone.
 */
export const regionFigureNote = (
  estimateRegion: string | null | undefined,
  language: Language = getLanguage()
): string | null => {
  if (estimateRegion === 'roc') return t('estimateCard.region.roc', undefined, language);
  if (estimateRegion === 'quebec') return t('estimateCard.region.quebec', undefined, language);
  return null;
};

/** Community-statistics steps, in the order they happen */
export const TRANSITION_VALUES = ['aor-p2', 'p2-ecopr', 'ecopr-pr_card'] as const;

const TRANSITION_LABELS: Record<(typeof TRANSITION_VALUES)[number], TextKey> = {
  'aor-p2': 'transition.aorP2',
  'p2-ecopr': 'transition.p2Ecopr',
  'ecopr-pr_card': 'transition.ecoprPrCard',
};

/** Display name for a community-statistics step, e.g. "AOR → P2" */
export const transitionLabel = (value: string, language: Language = getLanguage()): string =>
  value in TRANSITION_LABELS
    ? t(TRANSITION_LABELS[value as keyof typeof TRANSITION_LABELS], undefined, language)
    : value;

/** Display names for the community-statistics steps */
export function transitionOptions(
  language: Language = getLanguage()
): { value: string; label: string }[] {
  return TRANSITION_VALUES.map((value) => ({ value, label: transitionLabel(value, language) }));
}
