import { mockMode } from '../dev/dev-tools';
import { api, ApiError } from '../lib/api';
import { Application } from '../types';

/** Development mock data is read-only; real writes must not happen under it. */
const assertNotMock = () => {
  if (__DEV__ && mockMode.enabled) {
    throw new ApiError('mock_read_only', 'Mock data is read-only. Switch mock data off first.', 0);
  }
};
type ApplicationInput = Pick<
  Application,
  'program' | 'region' | 'application_received_date' | 'stats_opt_in'
>;

/**
 * The user's application profile: program, region and the date IRCC received
 * the application. It selects which official estimate applies to them.
 */
export const applicationService = {
  /** Returns the signed-in user's application, or null if they have not set one up. */
  async getMyApplication(): Promise<Application | null> {
    if (__DEV__ && mockMode.enabled) {
      const { getMockApplication } =
        require('../dev/mock-data') as typeof import('../dev/mock-data');
      return getMockApplication();
    }

    const { application } = await api<{ application: Application | null }>('/v1/application');
    return application;
  },

  /** Creates or updates the signed-in user's application. */
  async saveMyApplication(input: ApplicationInput): Promise<Application> {
    assertNotMock();
    const { application } = await api<{ application: Application }>('/v1/application', {
      method: 'PUT',
      body: {
        program: input.program,
        region: input.region,
        application_received_date: input.application_received_date,
        stats_opt_in: input.stats_opt_in,
        // The user picked yes or no with nothing pre-selected. Without this
        // marker the server does not store a yes (older builds pre-selected it)
        stats_choice_explicit: true,
      },
    });
    return application;
  },
};
