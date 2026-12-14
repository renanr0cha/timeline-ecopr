import { Program, Region } from '../types';

/**
 * Display names for the programs IRCC publishes processing times for.
 * `inSentence` is the form used before "users" in the middle of a sentence,
 * for labels that are not proper names ("5 spouse or partner users").
 */
export const PROGRAM_OPTIONS: {
  value: Program;
  label: string;
  description: string;
  inSentence?: string;
}[] = [
  { value: 'cec', label: 'Canadian Experience Class', description: 'Express Entry' },
  { value: 'fsw', label: 'Federal Skilled Worker', description: 'Express Entry' },
  { value: 'fst', label: 'Federal Skilled Trades', description: 'No official estimate available' },
  { value: 'pnp-ee', label: 'Provincial Nominee', description: 'Through Express Entry' },
  { value: 'pnp-base', label: 'Provincial Nominee', description: 'Not through Express Entry' },
  { value: 'qsw', label: 'Quebec Skilled Worker', description: 'Quebec-selected' },
  { value: 'aip', label: 'Atlantic Immigration Program', description: '' },
  { value: 'caregiver', label: 'Caregivers', description: '', inSentence: 'caregiver program' },
  {
    value: 'spousal-canada',
    label: 'Spouse or partner',
    description: 'Living inside Canada',
    inSentence: 'spouse or partner',
  },
  {
    value: 'spousal-abroad',
    label: 'Spouse or partner',
    description: 'Living outside Canada',
    inSentence: 'spouse or partner',
  },
  {
    value: 'pgp',
    label: 'Parents or grandparents',
    description: '',
    inSentence: 'parents or grandparents',
  },
  {
    value: 'other',
    label: 'Other program',
    description: 'No official estimate available',
    inSentence: 'other program',
  },
];

export const REGION_OPTIONS: { value: Region; label: string }[] = [
  { value: 'roc', label: 'Outside Quebec' },
  { value: 'quebec', label: 'Quebec' },
];

export const getProgramLabel = (program: Program): string => {
  const option = PROGRAM_OPTIONS.find((o) => o.value === program);
  if (!option) return program;
  return option.description && option.value.startsWith('pnp')
    ? `${option.label} (${option.description.toLowerCase()})`
    : option.label;
};

/**
 * The program's name in the middle of a sentence, before "users": proper
 * names keep their capitals ("5 Canadian Experience Class users"), the others
 * are lower case ("5 spouse or partner users").
 */
export const getProgramLabelInSentence = (program: Program): string =>
  PROGRAM_OPTIONS.find((o) => o.value === program)?.inSentence ?? getProgramLabel(program);

/** Display names for community-statistics transitions */
export const TRANSITIONS: { value: string; label: string }[] = [
  { value: 'aor-p2', label: 'AOR → P2' },
  { value: 'p2-ecopr', label: 'P2 → eCOPR' },
  { value: 'ecopr-pr_card', label: 'eCOPR → PR card' },
];
