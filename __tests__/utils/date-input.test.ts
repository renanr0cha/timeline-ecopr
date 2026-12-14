import { applyDateInputEdit, DATE_INPUT_LENGTH, formatDateInput } from '../../src/utils/date-input';
import { parseDateOnly } from '../../src/utils/dates';

/** Type each character at the end of the field, one edit at a time */
function typeInto(start: string, keys: string): string[] {
  const values: string[] = [];
  let value = start;
  for (const key of keys) {
    value = applyDateInputEdit(value, value + key);
    values.push(value);
  }
  return values;
}

/** Backspace with the caret after position `caret` (1-based) of `value` */
function backspaceAt(value: string, caret: number): string {
  return applyDateInputEdit(value, value.slice(0, caret - 1) + value.slice(caret));
}

describe('formatDateInput', () => {
  it('leaves an empty field empty', () => {
    expect(formatDateInput('')).toBe('');
  });

  it('adds a dash only once a digit follows it', () => {
    expect(formatDateInput('2')).toBe('2');
    expect(formatDateInput('2026')).toBe('2026');
    expect(formatDateInput('20260')).toBe('2026-0');
    expect(formatDateInput('202604')).toBe('2026-04');
    expect(formatDateInput('2026041')).toBe('2026-04-1');
    expect(formatDateInput('20260415')).toBe('2026-04-15');
  });

  it('keeps a separator typed after a complete year or month, as a dash', () => {
    expect(formatDateInput('2026-')).toBe('2026-');
    expect(formatDateInput('2026/')).toBe('2026-');
    expect(formatDateInput('2026 ')).toBe('2026-');
    expect(formatDateInput('2026-04-')).toBe('2026-04-');
    expect(formatDateInput('2026.04.')).toBe('2026-04-');
  });

  it('drops a separator anywhere else', () => {
    expect(formatDateInput('-')).toBe('');
    expect(formatDateInput('202-')).toBe('202');
    expect(formatDateInput('2026-0-')).toBe('2026-0');
    expect(formatDateInput('2026-04-1-')).toBe('2026-04-1');
    expect(formatDateInput('2026-04-15-')).toBe('2026-04-15');
    expect(formatDateInput('2026x')).toBe('2026'); // a letter is not a separator
  });

  it.each([
    ['2026-04-15'],
    ['20260415'],
    ['2026/04/15'],
    ['2026.04.15'],
    [' 2026 04 15 '],
    ['2026-04-15T10:30:00Z'],
    [' 2026–04–15'], // line separator, en dashes
  ])('normalises the pasted value %j to 2026-04-15', (pasted) => {
    expect(formatDateInput(pasted)).toBe('2026-04-15');
  });

  it('removes everything that is not an ASCII digit', () => {
    expect(formatDateInput('abc')).toBe('');
    expect(formatDateInput('2a0b2c6')).toBe('2026');
    expect(formatDateInput('-')).toBe('');
    expect(formatDateInput('--2026--04')).toBe('2026-04');
    expect(formatDateInput('+1 (2026)')).toBe('1202-6');
    expect(formatDateInput('٢٠٢٦')).toBe(''); // Arabic-Indic digits are not accepted
    expect(formatDateInput('2026\n04')).toBe('2026-04');
  });

  it('never goes past 8 digits and 10 characters', () => {
    expect(formatDateInput('202604159')).toBe('2026-04-15');
    expect(formatDateInput('2026-04-1599999')).toBe('2026-04-15');
    expect(formatDateInput('9'.repeat(50))).toBe('9999-99-99');
    expect(formatDateInput('1'.repeat(50))).toHaveLength(DATE_INPUT_LENGTH);
  });

  it('only shapes the text; validation still rejects impossible dates', () => {
    expect(formatDateInput('20240231')).toBe('2024-02-31');
    expect(parseDateOnly(formatDateInput('20240231'))).toBeNull();
    expect(parseDateOnly(formatDateInput('20240229'))).not.toBeNull();
  });

  it('is idempotent', () => {
    const samples = [
      '',
      '2',
      '2026',
      '2026-',
      '2026-0',
      '2026-04',
      '2026-04-',
      '2026-04-1',
      '2026-04-15',
      '20260415',
      '2026/04/15',
      '2026-04-15T10:30:00Z',
      'abc',
      '12-34-56-78-90',
      '-2-0-2-6-',
      '9'.repeat(30),
      ' 1 2 3 ',
    ];
    for (const sample of samples) {
      const once = formatDateInput(sample);
      expect(formatDateInput(once)).toBe(once);
    }
  });
});

describe('applyDateInputEdit', () => {
  it('builds the date digit by digit', () => {
    expect(typeInto('', '20260415')).toEqual([
      '2',
      '20',
      '202',
      '2026',
      '2026-0',
      '2026-04',
      '2026-04-1',
      '2026-04-15',
    ]);
  });

  it('accepts dashes typed by hand as well', () => {
    expect(typeInto('', '2026-04-15')).toEqual([
      '2',
      '20',
      '202',
      '2026',
      '2026-',
      '2026-0',
      '2026-04',
      '2026-04-',
      '2026-04-1',
      '2026-04-15',
    ]);
  });

  it('ignores letters and further digits once the date is complete', () => {
    expect(typeInto('2026-04', 'x')).toEqual(['2026-04']);
    expect(typeInto('2026-04-15', '9a-')).toEqual(['2026-04-15', '2026-04-15', '2026-04-15']);
  });

  it('backspaces from the end all the way to empty, one character per press', () => {
    // Each result is exactly the text the field already shows after the
    // backspace, so no correction is pushed back and fast deletes cannot race
    const values: string[] = [];
    let value = '2026-04-15';
    while (value) {
      const shown = value.slice(0, -1);
      value = applyDateInputEdit(value, shown);
      expect(value).toBe(shown);
      values.push(value);
    }
    expect(values).toEqual([
      '2026-04-1',
      '2026-04-',
      '2026-04',
      '2026-0',
      '2026-',
      '2026',
      '202',
      '20',
      '2',
      '',
    ]);
  });

  it.each([
    // caret after position -> result
    [1, '0260-41-5'],
    [2, '2260-41-5'],
    [3, '2060-41-5'],
    [4, '2020-41-5'],
    [5, '2020-41-5'], // right after the first dash: removes the 6 before it
    [6, '2026-41-5'],
    [7, '2026-01-5'],
    [8, '2026-01-5'], // right after the second dash: removes the 4 before it
    [9, '2026-04-5'],
    [10, '2026-04-1'],
  ])('backspace with the caret after position %i of 2026-04-15 gives %s', (caret, expected) => {
    expect(backspaceAt('2026-04-15', caret)).toBe(expected);
  });

  it('backspace after a trailing dash removes just the dash', () => {
    expect(applyDateInputEdit('2026-', '2026')).toBe('2026');
    expect(applyDateInputEdit('2026-04-', '2026-04')).toBe('2026-04');
  });

  it('backspace right after a dash that has digits after it removes the digit before it', () => {
    expect(applyDateInputEdit('2026-0', '20260')).toBe('2020');
    expect(applyDateInputEdit('2026-04-1', '2026-041')).toBe('2026-01');
  });

  it('deleting a selection works like the formatter', () => {
    // "-04" selected and deleted
    expect(applyDateInputEdit('2026-04-15', '2026-15')).toBe('2026-15');
    // everything selected and deleted
    expect(applyDateInputEdit('2026-04-15', '')).toBe('');
  });

  it.each([['2026-04-15'], ['20260415'], ['2026/04/15']])(
    'pasting %j into an empty field gives 2026-04-15',
    (pasted) => {
      expect(applyDateInputEdit('', pasted)).toBe('2026-04-15');
    }
  );

  it('pasting over a selected value replaces it', () => {
    expect(applyDateInputEdit('2025-01-01', '2026/04/15')).toBe('2026-04-15');
  });

  it('typing into the middle shifts the later digits and keeps 8 at most', () => {
    // caret after "2026-0", typing 9
    expect(applyDateInputEdit('2026-04-15', '2026-094-15')).toBe('2026-09-41');
  });

  it('always returns a fixed point of the formatter', () => {
    const value = '2026-04-15';
    for (let caret = 1; caret <= value.length; caret++) {
      const result = backspaceAt(value, caret);
      expect(formatDateInput(result)).toBe(result);
    }
    for (const step of typeInto('', '2x0-2/6 0.4a15999')) {
      expect(formatDateInput(step)).toBe(step);
      expect(step.length).toBeLessThanOrEqual(DATE_INPUT_LENGTH);
    }
  });
});
