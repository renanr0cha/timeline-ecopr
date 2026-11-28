import { mockMode } from '../dev/dev-tools';
import { api, ApiError } from '../lib/api';
import {
  DatabaseError,
  DuplicateEntryError,
  EntryNotFoundError,
  EntryType,
  TimelineEntry,
  ValidationError,
} from '../types';

/** Development mock data is read-only; real writes must not happen under it. */
const assertNotMock = () => {
  if (__DEV__ && mockMode.enabled) {
    throw new ApiError('mock_read_only', 'Mock data is read-only. Switch mock data off first.', 0);
  }
};

/** Map API failures to the app's error types; anything else passes through. */
const translate = (error: unknown, context: { entryType?: string; entryId?: string }): never => {
  if (error instanceof ApiError) {
    if (error.code === 'duplicate_entry') throw new DuplicateEntryError(context.entryType ?? '');
    if (error.code === 'not_found') throw new EntryNotFoundError(context.entryId ?? '');
    if (['network_error', 'unauthorized', 'mock_read_only'].includes(error.code)) throw error;
    throw new DatabaseError(error.message, { code: error.code });
  }
  throw error;
};

/**
 * Service for managing the signed-in user's timeline entries.
 */
export const timelineService = {
  /**
   * Adds a timeline entry.
   *
   * @param entryDate - Calendar date, YYYY-MM-DD
   * @param options.replace - Overwrite the user's existing entry of this type.
   *   Without it, adding a type that already exists throws DuplicateEntryError.
   */
  async addEntry(
    entryType: EntryType,
    entryDate: string,
    notes: string = '',
    options: { replace?: boolean } = {}
  ): Promise<TimelineEntry> {
    try {
      assertNotMock();
      const { entry } = await api<{ entry: TimelineEntry }>('/v1/timeline', {
        method: 'POST',
        body: {
          entry_type: entryType,
          entry_date: entryDate,
          notes,
          ...(options.replace ? { replace: true } : {}),
        },
      });
      return entry;
    } catch (error) {
      return translate(error, { entryType });
    }
  },

  /**
   * Retrieves the user's timeline entries, newest first.
   * Throws on failure so the screen can show an error instead of an empty
   * timeline that looks like a brand-new account.
   */
  async getUserTimeline(): Promise<TimelineEntry[]> {
    try {
      const { entries } = await api<{ entries: TimelineEntry[] }>('/v1/timeline');
      return entries;
    } catch (error) {
      return translate(error, {});
    }
  },

  /**
   * Updates an entry. Only the type, date and notes can be changed.
   */
  async updateEntry(entryId: string, updates: Partial<TimelineEntry>): Promise<TimelineEntry> {
    if (!entryId) throw new ValidationError('entryId');

    const body: Partial<Pick<TimelineEntry, 'entry_type' | 'entry_date' | 'notes'>> = {};
    if (updates.entry_type !== undefined) body.entry_type = updates.entry_type;
    if (updates.entry_date !== undefined) body.entry_date = updates.entry_date;
    if (updates.notes !== undefined) body.notes = updates.notes;

    try {
      assertNotMock();
      const { entry } = await api<{ entry: TimelineEntry }>(
        `/v1/timeline/${encodeURIComponent(entryId)}`,
        { method: 'PATCH', body }
      );
      return entry;
    } catch (error) {
      return translate(error, { entryId, entryType: updates.entry_type });
    }
  },

  async deleteEntry(entryId: string): Promise<void> {
    if (!entryId) throw new ValidationError('entryId');

    try {
      assertNotMock();
      await api(`/v1/timeline/${encodeURIComponent(entryId)}`, { method: 'DELETE' });
    } catch (error) {
      translate(error, { entryId });
    }
  },
};
