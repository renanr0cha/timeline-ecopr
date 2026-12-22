import { t } from '../../src/i18n';
import {
  hasUnsavedChanges,
  initialSharingChoice,
  regionHint,
  sharingOptions,
  validateApplicationForm,
} from '../../src/utils/application-form';

const TODAY = '2026-12-13';
const base = {
  program: 'cec' as const,
  region: 'roc' as 'roc' | 'quebec' | null,
  receivedDate: '2026-10-15',
  statsOptIn: true as boolean | null,
};

describe('sharingOptions', () => {
  it('offers exactly yes and no, clearly labelled', () => {
    expect(sharingOptions('en').map((o) => [o.value, o.label])).toEqual([
      [true, 'Yes, include my dates'],
      [false, 'No, keep them out'],
    ]);
  });

  it('labels them in French', () => {
    expect(sharingOptions('fr').map((o) => [o.value, o.label])).toEqual([
      [true, 'Oui, inclure mes dates'],
      [false, 'Non, les exclure'],
    ]);
  });
});

describe('validateApplicationForm', () => {
  it('refuses to save until a sharing choice is made, and says what is missing', () => {
    const result = validateApplicationForm({ ...base, statsOptIn: null }, TODAY);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.title).toBe('Choose whether to share your dates');
    expect(result.message).toContain('Yes, include my dates');
    expect(result.message).toContain('No, keep them out');
  });

  it('sends the explicit choice, yes or no', () => {
    for (const choice of [true, false]) {
      expect(validateApplicationForm({ ...base, statsOptIn: choice }, TODAY)).toEqual({
        ok: true,
        value: {
          program: 'cec',
          region: 'roc',
          application_received_date: '2026-10-15',
          stats_opt_in: choice,
        },
      });
    }
  });

  it('refuses to save until a region is chosen, and says what is missing', () => {
    const result = validateApplicationForm({ ...base, region: null }, TODAY);
    expect(result).toMatchObject({ ok: false, title: 'Choose where you plan to live' });
    if (result.ok) return;
    expect(result.message).toContain('"Outside Quebec" or "Quebec"');
    const fr = validateApplicationForm({ ...base, region: null }, TODAY, 'fr');
    expect(fr).toMatchObject({ ok: false, title: 'Indiquez où vous prévoyez vivre' });
  });

  it('sends the region chosen', () => {
    const quebec = validateApplicationForm({ ...base, region: 'quebec' }, TODAY);
    expect(quebec.ok && quebec.value.region).toBe('quebec');
  });

  it('asks for the program first', () => {
    const result = validateApplicationForm({ ...base, program: null, statsOptIn: null }, TODAY);
    expect(result).toMatchObject({ ok: false, title: 'Choose a program' });
  });

  it('validates the optional date', () => {
    const empty = validateApplicationForm({ ...base, receivedDate: '' }, TODAY);
    expect(empty.ok && empty.value.application_received_date).toBeNull();
    expect(validateApplicationForm({ ...base, receivedDate: '2026-02-30' }, TODAY)).toMatchObject({
      ok: false,
      title: 'Invalid date',
    });
    expect(validateApplicationForm({ ...base, receivedDate: '2026-12-14' }, TODAY)).toMatchObject({
      ok: false,
      title: 'Future date',
    });
    expect(validateApplicationForm({ ...base, receivedDate: '2014-12-31' }, TODAY)).toMatchObject({
      ok: false,
      title: 'Invalid date',
    });
    expect(validateApplicationForm({ ...base, receivedDate: TODAY }, TODAY).ok).toBe(true);
  });
});

describe('initialSharingChoice', () => {
  it('shows the saved answer only when it was an explicit choice', () => {
    expect(initialSharingChoice({ stats_opt_in: true, stats_choice_explicit: true })).toBe(true);
    expect(initialSharingChoice({ stats_opt_in: false, stats_choice_explicit: true })).toBe(false);
  });

  it('selects nothing when no explicit choice is on record', () => {
    expect(initialSharingChoice({ stats_opt_in: false, stats_choice_explicit: false })).toBeNull();
    expect(initialSharingChoice({ stats_opt_in: true, stats_choice_explicit: false })).toBeNull();
  });

  it('uses the saved answer from a server that does not send the field', () => {
    expect(initialSharingChoice({ stats_opt_in: false })).toBe(false);
  });
});

describe('hasUnsavedChanges', () => {
  it('is false until the form has loaded, and while it shows what was loaded', () => {
    expect(hasUnsavedChanges(null, base)).toBe(false);
    expect(hasUnsavedChanges(base, { ...base })).toBe(false);
    expect(hasUnsavedChanges(base, { ...base, receivedDate: ' 2026-10-15 ' })).toBe(false);
  });

  it('notices any changed answer', () => {
    expect(hasUnsavedChanges(base, { ...base, program: 'fsw' })).toBe(true);
    expect(hasUnsavedChanges(base, { ...base, region: 'quebec' })).toBe(true);
    expect(hasUnsavedChanges(base, { ...base, receivedDate: '' })).toBe(true);
    expect(hasUnsavedChanges(base, { ...base, statsOptIn: false })).toBe(true);
  });

  it('treats a new profile with only the suggested date as unchanged', () => {
    const empty = { program: null, region: null, receivedDate: '2026-10-15', statsOptIn: null };
    expect(hasUnsavedChanges(empty, { ...empty })).toBe(false);
    expect(hasUnsavedChanges(empty, { ...empty, program: 'cec' })).toBe(true);
  });
});

describe('regionHint', () => {
  it('hints only for Quebec skilled workers who chose outside Quebec', () => {
    expect(regionHint('qsw', 'roc')).toBe('profile.region.qswHint');
    expect(regionHint('qsw', 'quebec')).toBeNull();
    expect(regionHint('qsw', null)).toBeNull();
    expect(regionHint('cec', 'roc')).toBeNull();
  });

  it('reads as a hint in both languages', () => {
    expect(t('profile.region.qswHint', undefined, 'en')).toMatch(/Quebec/);
    expect(t('profile.region.qswHint', undefined, 'fr')).toMatch(/Québec/);
  });
});
