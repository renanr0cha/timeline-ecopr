import { getLanguage, Language, lowerFirst, t, TextKey } from '../i18n';
import { Program, Region } from '../types';

interface ProgramDefinition {
  value: Program;
  label: TextKey;
  description?: TextKey;
  /**
   * The form used in the middle of a sentence, for labels that are not proper
   * names ("5 spouse or partner users"). French sentences quote the label.
   */
  inSentence?: TextKey;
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
  { value: 'aip', label: 'program.aip' },
  { value: 'caregiver', label: 'program.caregiver', inSentence: 'program.inSentence.caregiver' },
  {
    value: 'spousal-canada',
    label: 'program.spousal',
    description: 'program.description.insideCanada',
    inSentence: 'program.inSentence.spousal',
  },
  {
    value: 'spousal-abroad',
    label: 'program.spousal',
    description: 'program.description.outsideCanada',
    inSentence: 'program.inSentence.spousal',
  },
  { value: 'pgp', label: 'program.pgp', inSentence: 'program.inSentence.pgp' },
  {
    value: 'other',
    label: 'program.other',
    description: 'program.description.noEstimate',
    inSentence: 'program.inSentence.other',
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
 * The program's name on its own: "Canadian Experience Class", and for the
 * provincial nominee programs, which share a name, with their description:
 * "Provincial Nominee (through Express Entry)".
 */
export const getProgramLabel = (program: Program, language: Language = getLanguage()): string => {
  const definition = PROGRAMS.find((p) => p.value === program);
  if (!definition) return program;
  const label = t(definition.label, undefined, language);
  return definition.description && definition.value.startsWith('pnp')
    ? t(
        'program.withDescription',
        {
          label,
          // English has always lower-cased the whole description; French keeps
          // the proper noun's capital ("par Entrée express")
          description:
            language === 'en'
              ? t(definition.description, undefined, language).toLowerCase()
              : lowerFirst(t(definition.description, undefined, language)),
        },
        language
      )
    : label;
};

/**
 * The program's name in the middle of a sentence, before "users": proper
 * names keep their capitals ("5 Canadian Experience Class users"), the others
 * are lower case ("5 spouse or partner users"). French sentences quote the
 * program's label instead (« Époux ou conjoint »).
 */
export const getProgramLabelInSentence = (
  program: Program,
  language: Language = getLanguage()
): string => {
  const inSentence = PROGRAMS.find((p) => p.value === program)?.inSentence;
  return inSentence ? t(inSentence, undefined, language) : getProgramLabel(program, language);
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
