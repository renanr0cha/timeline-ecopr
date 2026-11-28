import { Program, Region } from '../types';

/** Display names for the programs IRCC publishes processing times for */
export const PROGRAM_OPTIONS: { value: Program; label: string; description: string }[] = [
  { value: 'cec', label: 'Canadian Experience Class', description: 'Express Entry' },
  { value: 'fsw', label: 'Federal Skilled Worker', description: 'Express Entry' },
  { value: 'fst', label: 'Federal Skilled Trades', description: 'No official estimate available' },
  { value: 'pnp-ee', label: 'Provincial Nominee', description: 'Through Express Entry' },
  { value: 'pnp-base', label: 'Provincial Nominee', description: 'Not through Express Entry' },
  { value: 'qsw', label: 'Quebec Skilled Worker', description: 'Quebec-selected' },
  { value: 'aip', label: 'Atlantic Immigration Program', description: '' },
  { value: 'caregiver', label: 'Caregivers', description: '' },
  { value: 'spousal-canada', label: 'Spouse or partner', description: 'Living inside Canada' },
  { value: 'spousal-abroad', label: 'Spouse or partner', description: 'Living outside Canada' },
  { value: 'pgp', label: 'Parents or grandparents', description: '' },
  { value: 'other', label: 'Other program', description: 'No official estimate available' },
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

/** Display names for community-statistics transitions */
export const TRANSITIONS: { value: string; label: string }[] = [
  { value: 'aor-p2', label: 'AOR → P2' },
  { value: 'p2-ecopr', label: 'P2 → eCOPR' },
  { value: 'ecopr-pr_card', label: 'eCOPR → PR card' },
];
