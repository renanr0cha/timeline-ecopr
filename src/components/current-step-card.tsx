import React from 'react';
import { Text, View } from 'react-native';

import { getMilestoneName } from '../constants/milestone-utils';
import { OfficialStepTime } from '../types';
import { summariseOfficialStep } from '../utils/estimates';
import { CurrentStepInsight } from '../utils/insights';
import { ThemedCard } from './themed-card';

const VERDICT_TEXT: Record<NonNullable<CurrentStepInsight['verdict']>, string> = {
  early: 'Most people waited longer than you have so far.',
  usual: 'Your wait is within the usual range.',
  long: 'You have waited longer than most people who reported this step.',
};

interface CurrentStepCardProps {
  insight: CurrentStepInsight;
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
export function CurrentStepCard({ insight, officialPrCard }: CurrentStepCardProps) {
  const { daysWaiting, typical, verdict } = insight;
  const from = getMilestoneName(insight.from);
  const to = getMilestoneName(insight.to);
  // The caller passes the figure only for the PR card step (prCardFigureForStep)
  const official =
    insight.transition === 'ecopr-pr_card' && officialPrCard
      ? summariseOfficialStep(officialPrCard, daysWaiting)
      : null;

  return (
    <ThemedCard className="mb-5">
      <Text className="text-xs font-semibold uppercase text-text-tertiary">Your current step</Text>
      <Text className="mb-3 text-base font-bold text-text-primary" accessibilityRole="header">
        Waiting for {to}
      </Text>

      <View className="flex-row">
        <View className="mr-6">
          <Text className="text-2xl font-bold text-text-primary">{daysWaiting}</Text>
          <Text className="text-xs text-text-tertiary">
            {daysWaiting === 1 ? 'day' : 'days'} since {from}
          </Text>
        </View>
        {typical && (
          <View className="flex-1">
            <Text className="text-2xl font-bold text-text-primary">about {typical.medianDays}</Text>
            <Text className="text-xs text-text-tertiary">days is typical for other users</Text>
          </View>
        )}
      </View>

      {official && (
        <View
          className="mt-3 rounded-lg bg-snow-white p-3"
          accessible
          accessibilityLabel={[
            `${official.label}: ${official.valueText}.`,
            official.comparison,
            official.caveat,
            official.updatedLine,
          ]
            .filter(Boolean)
            .join(' ')}>
          <Text className="text-xs font-semibold text-text-tertiary">{official.label}</Text>
          <Text className="text-xl font-bold text-text-primary">{official.valueText}</Text>
          {!!official.comparison && (
            <Text className="mt-1 text-sm leading-5 text-text-secondary">
              {official.comparison}
            </Text>
          )}
          {!!official.caveat && (
            <Text className="mt-1 text-xs leading-4 text-text-tertiary">{official.caveat}</Text>
          )}
          {!!official.updatedLine && (
            <Text className="mt-1 text-xs text-text-tertiary">{official.updatedLine}</Text>
          )}
          {official.stale && (
            <Text className="mt-1 text-xs font-semibold text-text-primary">
              This figure may be out of date. IRCC&apos;s own page has the latest.
            </Text>
          )}
        </View>
      )}

      {typical ? (
        <>
          {/* The range (and so a comparison) needs at least 10 reports in each month */}
          {verdict && typical.p25Days !== null && typical.p75Days !== null && (
            <Text className="mt-3 text-sm leading-5 text-text-secondary">
              {VERDICT_TEXT[verdict]} Half of recent reports took {typical.p25Days}–
              {typical.p75Days} days.
            </Text>
          )}
          <Text className="mt-2 text-xs text-text-tertiary">
            Based on {typical.reports} reports from app users. Not an official estimate.
          </Text>
        </>
      ) : (
        <Text className="mt-3 text-sm leading-5 text-text-secondary">
          {official
            ? 'Not enough app users have reported this step yet to compare with others.'
            : 'Not enough people have reported this step yet to show what is typical.'}
        </Text>
      )}
    </ThemedCard>
  );
}
