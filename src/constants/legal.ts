/**
 * Legal and source text shown in the app, in the app's language (the text
 * itself is in src/i18n/messages). Keep the store listings in sync with
 * these: Google Play requires the non-affiliation statement and the official
 * sources to be easy to find in the app and in the listing.
 */
import { getLanguage, Language, t } from '../i18n';

export const nonAffiliation = (language: Language = getLanguage()): string =>
  t('legal.nonAffiliation', undefined, language);

/** Attribution for IRCC's figures (canada.ca terms: source acknowledged, no implied endorsement) */
export const officialDataAttribution = (language: Language = getLanguage()): string =>
  t('legal.attribution', undefined, language);

export const estimatesNotice = (language: Language = getLanguage()): string =>
  t('legal.estimatesNotice', undefined, language);

export const communityDataNotice = (language: Language = getLanguage()): string =>
  t('legal.communityNotice', undefined, language);

/** IRCC's pages, in English or French (canada.ca publishes both) */
const SOURCE_URLS = {
  processingTimes: {
    en: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/application/check-processing-times.html',
    fr: 'https://www.canada.ca/fr/immigration-refugies-citoyennete/services/demande/verifier-delais-traitement.html',
  },
  applicationStatus: {
    en: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/application/check-status.html',
    fr: 'https://www.canada.ca/fr/immigration-refugies-citoyennete/services/demande/verifier-etat.html',
  },
} as const;

export function officialSources(
  language: Language = getLanguage()
): { label: string; url: string }[] {
  return [
    {
      label: t('legal.source.processingTimes', undefined, language),
      url: SOURCE_URLS.processingTimes[language],
    },
    {
      label: t('legal.source.applicationStatus', undefined, language),
      url: SOURCE_URLS.applicationStatus[language],
    },
  ];
}
