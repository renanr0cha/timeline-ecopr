import { mockMode } from '../dev/dev-tools';
import { api } from '../lib/api';
import { CommunityStat, Program } from '../types';

/**
 * Community statistics: how long each step took for other users of the app.
 *
 * The server only returns a month once enough users have completed the step
 * (to protect individuals and avoid misleading small samples), so an empty
 * result is normal while the community is small.
 */
export const statisticsService = {
  /**
   * @param transitionType - e.g. 'aor-p2'; omit for all transitions
   * @param program - limit to one immigration program; omit for all
   * @returns rows ordered by start month, oldest first
   * @throws ApiError so the screen can tell "failed" apart from "no data yet"
   */
  async getCommunityStats(transitionType?: string, program?: Program): Promise<CommunityStat[]> {
    // Development only: mock test data, switched on from the dev toggle.
    // The require sits inside `__DEV__` so release bundles drop it entirely.
    if (__DEV__ && mockMode.enabled) {
      const { getMockCommunityStats } =
        require('../dev/mock-data') as typeof import('../dev/mock-data');
      return getMockCommunityStats(transitionType);
    }

    const { stats } = await api<{ stats: CommunityStat[] }>('/v1/stats/community', {
      query: { transition: transitionType, program },
    });
    return stats ?? [];
  },
};
