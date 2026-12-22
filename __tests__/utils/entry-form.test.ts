import { hasUnsavedEntryChanges } from '../../src/utils/entry-form';

const opened = { entryType: 'aor' as const, dateText: '2026-12-14', notes: '' };

describe('hasUnsavedEntryChanges', () => {
  it('is false while the form shows what it opened with', () => {
    expect(hasUnsavedEntryChanges(opened, { ...opened })).toBe(false);
    expect(hasUnsavedEntryChanges(opened, { ...opened, notes: '  ' })).toBe(false);
  });

  it('notices a changed type, date or note', () => {
    expect(hasUnsavedEntryChanges(opened, { ...opened, entryType: 'p1' })).toBe(true);
    expect(hasUnsavedEntryChanges(opened, { ...opened, dateText: '2026-12-01' })).toBe(true);
    expect(hasUnsavedEntryChanges(opened, { ...opened, notes: 'Called IRCC' })).toBe(true);
  });
});
