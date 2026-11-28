import { ApiError } from '../../src/lib/api';
import { timelineService } from '../../src/services/timeline-service';
import { DuplicateEntryError, EntryNotFoundError, ValidationError } from '../../src/types';

const mockApi = jest.fn();

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

jest.mock('../../src/lib/api', () => {
  const actual = jest.requireActual('../../src/lib/api');
  return { ...actual, api: (...args: unknown[]) => mockApi(...args) };
});

beforeEach(() => {
  jest.clearAllMocks();
});

describe('addEntry', () => {
  it('posts the entry without replace by default and returns the stored row', async () => {
    const entry = { id: 'e1', entry_type: 'aor', entry_date: '2024-01-15', notes: '' };
    mockApi.mockResolvedValue({ entry });

    await expect(timelineService.addEntry('aor', '2024-01-15')).resolves.toEqual(entry);
    expect(mockApi).toHaveBeenCalledWith('/v1/timeline', {
      method: 'POST',
      body: { entry_type: 'aor', entry_date: '2024-01-15', notes: '' },
    });
  });

  it('only asks the server to overwrite when replace is requested', async () => {
    mockApi.mockResolvedValue({ entry: { id: 'e1' } });

    await timelineService.addEntry('aor', '2024-01-15', 'note', { replace: true });
    expect(mockApi.mock.calls[0][1].body).toEqual({
      entry_type: 'aor',
      entry_date: '2024-01-15',
      notes: 'note',
      replace: true,
    });
  });

  it('reports a duplicate type instead of silently overwriting', async () => {
    mockApi.mockRejectedValue(new ApiError('duplicate_entry', 'exists', 409));
    await expect(timelineService.addEntry('aor', '2024-01-15')).rejects.toBeInstanceOf(
      DuplicateEntryError
    );
  });
});

describe('getUserTimeline', () => {
  it('returns the entries', async () => {
    const entries = [{ id: 'e1', entry_type: 'aor', entry_date: '2024-01-15' }];
    mockApi.mockResolvedValue({ entries });
    await expect(timelineService.getUserTimeline()).resolves.toEqual(entries);
  });

  it('throws on failure rather than returning an empty timeline', async () => {
    mockApi.mockRejectedValue(new ApiError('network_error', 'offline', 0));
    await expect(timelineService.getUserTimeline()).rejects.toBeInstanceOf(ApiError);
  });
});

describe('updateEntry', () => {
  it('sends only the editable fields', async () => {
    mockApi.mockResolvedValue({ entry: { id: 'e1' } });

    await timelineService.updateEntry('e1', {
      entry_date: '2024-02-01',
      notes: 'n',
      user_id: 'someone-else',
      id: 'other',
    });
    expect(mockApi).toHaveBeenCalledWith('/v1/timeline/e1', {
      method: 'PATCH',
      body: { entry_date: '2024-02-01', notes: 'n' },
    });
  });

  it('throws EntryNotFoundError when the entry is not the caller’s', async () => {
    mockApi.mockRejectedValue(new ApiError('not_found', 'missing', 404));
    await expect(timelineService.updateEntry('missing', { notes: 'n' })).rejects.toBeInstanceOf(
      EntryNotFoundError
    );
  });

  it('validates the id without calling the server', async () => {
    await expect(timelineService.updateEntry('', {})).rejects.toBeInstanceOf(ValidationError);
    expect(mockApi).not.toHaveBeenCalled();
  });
});

describe('deleteEntry', () => {
  it('deletes by id', async () => {
    mockApi.mockResolvedValue(undefined);
    await expect(timelineService.deleteEntry('e1')).resolves.toBeUndefined();
    expect(mockApi).toHaveBeenCalledWith('/v1/timeline/e1', { method: 'DELETE' });
  });

  it('throws EntryNotFoundError when nothing was deleted', async () => {
    mockApi.mockRejectedValue(new ApiError('not_found', 'missing', 404));
    await expect(timelineService.deleteEntry('missing')).rejects.toBeInstanceOf(EntryNotFoundError);
  });
});
