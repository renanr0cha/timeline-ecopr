import { EntryType } from '../types';

/** The milestone form's answers (src/screens/add-entry-screen.tsx) */
export interface EntryFormState {
  entryType: EntryType;
  /** As typed, YYYY-MM-DD */
  dateText: string;
  notes: string;
}

/**
 * True when the milestone form differs from what it opened with (the entry
 * being edited, or for a new milestone its type and today's date): leaving
 * would discard those changes. Text is compared ignoring surrounding spaces.
 */
export function hasUnsavedEntryChanges(initial: EntryFormState, current: EntryFormState): boolean {
  return (
    initial.entryType !== current.entryType ||
    initial.dateText.trim() !== current.dateText.trim() ||
    initial.notes.trim() !== current.notes.trim()
  );
}
