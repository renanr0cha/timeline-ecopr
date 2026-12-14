/**
 * Legal and source text shown in the app. Keep the store listings in sync
 * with these: Google Play requires the non-affiliation statement and the
 * official sources to be easy to find in the app and in the listing.
 */
export const NON_AFFILIATION =
  'This app is not affiliated with, endorsed by, or connected to Immigration, Refugees and Citizenship Canada (IRCC) or the Government of Canada.';

/** Attribution for IRCC's figures (canada.ca terms: source acknowledged, no implied endorsement) */
export const OFFICIAL_DATA_ATTRIBUTION =
  "Official processing times: source Immigration, Refugees and Citizenship Canada (IRCC), canada.ca. Earlier releases come from copies of IRCC's files saved by the Internet Archive. Reproduced for non-commercial use, without affiliation with or endorsement by IRCC or the Government of Canada.";

export const ESTIMATES_NOTICE =
  'Processing times are estimates, not guarantees, and are not legal or immigration advice. Always rely on your official IRCC account for the status of your application.';

export const COMMUNITY_DATA_NOTICE =
  'Community statistics are calculated from dates entered by other users of this app. They are self-reported and may not match your situation.';

export const OFFICIAL_SOURCES: { label: string; url: string }[] = [
  {
    label: 'IRCC: Check processing times',
    url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/application/check-processing-times.html',
  },
  {
    label: 'IRCC: Check your application status',
    url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/application/check-status.html',
  },
];
