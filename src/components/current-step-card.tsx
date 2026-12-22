import React from 'react';
import { Text, View } from 'react-native';

import { getMilestoneNameInSentence } from '../constants/milestone-utils';
import { getLanguage, t, tp } from '../i18n';
import { formatNumber } from '../i18n/format';
import { EntryType, OfficialStepTime } from '../types';
import { summariseOfficialStep } from '../utils/estimates';
import { CurrentStepInsight, currentStepHeading, waitingForHeading } from '../utils/insights';
import { ThemedCard } from './themed-card';

interface CurrentStepCardProps {
  insight: CurrentStepInsight;
  /**
   * The milestone the timeline marks "Next step" (nextMilestone). The card
   * says "Waiting for {to}" only when it is that milestone, so the two agree.
   */
  nextMilestone: EntryType | null;
  /** Milestone types in the user's timeline (the heading depends on what is recorded) */
  recordedTypes: EntryType[];
  /**
   * IRCC's published PR card time for a new permanent resident. Shown only
   * while the user is waiting for the PR card (eCOPR recorded, no PR card).
   */
  officialPrCard?: OfficialStepTime | null;
}

/**
 * Home card for the step the user is waiting on: how long they have waited,
 * what other users reported for the same step and, for the PR card, IRCC's
 * own published figure.
 */
export function CurrentStepCard({
  insight,
  nextMilestone,
  recordedTypes,
  officialPrCard,
}: CurrentStepCardProps) {
  const { daysWaiting, typical } = insight;
  const language = getLanguage();
  const from = getMilestoneNameInSentence(insight.from, language);
  const heading = currentStepHeading(insight, nextMilestone);
  const span = heading.span
    ? {
        from: getMilestoneNameInSentence(heading.span.from, language),
        to: getMilestoneNameInSentence(heading.span.to, language),
      }
    : null;
  // The caller passes the figure only for the PR card step (prCardFigureForStep)
  const official =
    insight.transition === 'ecopr-pr_card' && officialPrCard
      ? summariseOfficialStep(officialPrCard, daysWaiting)
      : null;

  return (
    <ThemedCard className="mb-5">
      <Text className="text-xs font-semibold uppercase text-text-tertiary">
        {t('currentStep.eyebrow')}
      </Text>
      <Text
        className={`${span ? 'mb-1' : 'mb-3'} text-base font-bold text-text-primary`}
        accessibilityRole="header">
        {waitingForHeading(heading.waitingFor, recordedTypes, language)}
      </Text>
      {span && (
        <Text className="mb-3 text-xs leading-4 text-text-tertiary">
          {t('currentStep.span', span)}
        </Text>
      )}

      <View className="flex-row">
        <View className="mr-6">
          <Text className="text-2xl font-bold text-text-primary">
            {formatNumber(daysWaiting, language)}
          </Text>
          <Text className="text-xs text-text-tertiary">
            {tp('currentStep.daysSince', daysWaiting, { milestone: from })}
          </Text>
        </View>
        {typical && (
          <View className="flex-1">
            <Text className="text-2xl font-bold text-text-primary">
              {t('currentStep.typicalValue', { days: typical.medianDays })}
            </Text>
            <Text className="text-xs text-text-tertiary">
              {tp('currentStep.typicalLabel', typical.medianDays)}
            </Text>
          </View>
        )}
      </View>

      {official && (
        <View
          className="mt-3 rounded-lg bg-snow-white p-3"
          accessible
          accessibilityLabel={[
            `${t('common.labelValue', { label: official.label, value: official.valueText })}.`,
            official.caveat,
            official.updatedLine,
          ]
            .filter(Boolean)
            .join(' ')}>
          <Text className="text-xs font-semibold text-text-tertiary">{official.label}</Text>
          <Text className="text-xl font-bold text-text-primary">{official.valueText}</Text>
          {!!official.caveat && (
            <Text className="mt-1 text-xs leading-4 text-text-tertiary">{official.caveat}</Text>
          )}
          {!!official.updatedLine && (
            <Text className="mt-1 text-xs text-text-tertiary">{official.updatedLine}</Text>
          )}
          {official.stale && (
            <Text className="mt-1 text-xs font-semibold text-text-primary">
              {t('common.mayBeOutOfDateSingle')}
            </Text>
          )}
        </View>
      )}

      {typical ? (
        <>
          {/* The range needs at least 10 reports in each month. Plain figures
              side by side, never a judgement of the user's wait. */}
          {typical.p25Days !== null && typical.p75Days !== null && (
            <Text className="mt-3 text-sm leading-5 text-text-secondary">
              {tp('currentStep.figures', daysWaiting, {
                p25: typical.p25Days,
                p75: typical.p75Days,
              })}
            </Text>
          )}
          <Text className="mt-2 text-xs text-text-tertiary">
            {tp('currentStep.basedOn', typical.reports)}
          </Text>
        </>
      ) : (
        <Text className="mt-3 text-sm leading-5 text-text-secondary">
          {t('currentStep.notEnough', {
            from,
            to: getMilestoneNameInSentence(insight.to, language),
          })}
        </Text>
      )}
    </ThemedCard>
  );
}
