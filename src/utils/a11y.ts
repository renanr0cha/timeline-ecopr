import { getLanguage, Language, lowerFirstInSentence, t } from '../i18n';

/**
 * What a screen reader says for one row of a list chart: "Nov 2026: about 5
 * months left, about 44,000 people ahead". The detail follows a comma, so
 * its first word is lowered (proper nouns and acronyms keep their capitals).
 */
export function barItemA11yLabel(
  item: { label: string; valueText: string; detail?: string; highlighted?: boolean },
  language: Language = getLanguage()
): string {
  const label = item.highlighted
    ? t('chart.yourMonth', { label: item.label }, language)
    : item.label;
  const main = t('common.labelValue', { label, value: item.valueText }, language);
  return item.detail ? `${main}, ${lowerFirstInSentence(item.detail, language)}` : main;
}
