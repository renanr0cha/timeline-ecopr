import { mockMode } from '../dev/dev-tools';
import { api } from '../lib/api';
import { CohortEstimate, OfficialEstimate } from '../types';

export interface OfficialData {
  /** IRCC's estimate for the user's program, region and application month */
  estimate: OfficialEstimate | null;
  /** Estimates for recent application months of the same program, oldest first */
  cohorts: CohortEstimate[];
}

/**
 * Official IRCC processing-time data. The server copies it from IRCC's
 * published file once a day; the app only reads it.
 */
export const officialDataService = {
  /**
   * `estimate` is null when the user has no application profile or no IRCC
   * data has been loaded yet.
   */
  async getMyOfficialData(): Promise<OfficialData> {
    if (__DEV__ && mockMode.enabled) {
      const { getMockOfficialEstimate, getMockCohortSeries } =
        require('../dev/mock-data') as typeof import('../dev/mock-data');
      return { estimate: getMockOfficialEstimate(), cohorts: getMockCohortSeries() };
    }

    const data = await api<OfficialData>('/v1/official/estimate');
    return { estimate: data.estimate ?? null, cohorts: data.cohorts ?? [] };
  },
};
