import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';

import { getProgramLabel } from '../constants/programs';
import { Application, OfficialEstimate } from '../types';
import {
  ADD_RECEIVED_DATE_HINT,
  dataAsOfLine,
  daysWaiting,
  describeFreshness,
  summariseEstimate,
} from '../utils/estimates';
import { finalisedApplicationText } from '../utils/home-data';
import { ThemedCard } from './themed-card';

interface OfficialEstimateCardProps {
  application: Application | null;
  estimate: OfficialEstimate | null;
  /**
   * One line on how IRCC's estimate for the user's month started (see
   * homeTrendLine); null hides it. The Statistics tab has the full history.
   */
  trendLine?: string | null;
  /**
   * The milestone that finalised the application (see finalisedMilestone).
   * When set, IRCC's queue estimate no longer applies and the card says so
   * instead of showing time left and people ahead.
   */
  finalisedBy?: 'ecopr' | 'pr_card' | null;
  /** Opens the application profile form */
  onEditApplication: () => void;
}

/**
 * Home card answering "how much longer?": IRCC's own estimate for the
 * user's program and application month, next to how long they have waited.
 */
export function OfficialEstimateCard({
  application,
  estimate,
  trendLine,
  finalisedBy,
  onEditApplication,
}: OfficialEstimateCardProps) {
  if (!application) {
    return (
      <ThemedCard className="mb-5">
        <Text className="mb-1 text-base font-bold text-text-primary">How long will you wait?</Text>
        <Text className="mb-4 text-sm leading-5 text-text-secondary">
          Tell us your program and when IRCC received your application to see the official
          processing-time estimate for applications like yours.
        </Text>
        <TouchableOpacity
          onPress={onEditApplication}
          accessibilityRole="button"
          className="min-h-[44px] items-center justify-center self-start rounded-full bg-maple-red px-5">
          <Text className="text-sm font-semibold text-white">Set up my application</Text>
        </TouchableOpacity>
      </ThemedCard>
    );
  }

  if (finalisedBy) {
    return (
      <ThemedCard className="mb-5">
        <View className="mb-2 flex-row items-start justify-between">
          <View className="flex-1">
            <Text className="text-xs font-semibold uppercase text-text-tertiary">
              Your application
            </Text>
            <Text className="text-sm text-text-secondary">
              {getProgramLabel(application.program)}
            </Text>
          </View>
          <TouchableOpacity
            onPress={onEditApplication}
            accessibilityRole="button"
            accessibilityLabel="Edit application details"
            hitSlop={12}
            className="p-1">
            <Ionicons name="create-outline" size={20} color="#4A4F54" />
          </TouchableOpacity>
        </View>
        <Text className="mb-1 text-2xl font-bold text-text-primary">Application finalised</Text>
        <Text className="text-sm leading-5 text-text-secondary">
          {finalisedApplicationText(finalisedBy)}
        </Text>
      </ThemedCard>
    );
  }

  const waited = daysWaiting(application.application_received_date);
  const summary = estimate ? summariseEstimate(estimate) : null;
  const asOfLine = estimate ? dataAsOfLine(estimate) : null;
  const freshness = estimate
    ? describeFreshness(estimate.checked_at, undefined, estimate.origin)
    : null;

  return (
    <ThemedCard className="mb-5">
      <View className="mb-2 flex-row items-start justify-between">
        <View className="flex-1">
          <Text className="text-xs font-semibold uppercase text-text-tertiary">
            Official IRCC estimate
          </Text>
          <Text className="text-sm text-text-secondary">
            {getProgramLabel(application.program)}
          </Text>
        </View>
        <TouchableOpacity
          onPress={onEditApplication}
          accessibilityRole="button"
          accessibilityLabel="Edit application details"
          hitSlop={12}
          className="p-1">
          <Ionicons name="create-outline" size={20} color="#4A4F54" />
        </TouchableOpacity>
      </View>

      {summary ? (
        <>
          <Text className="mb-1 text-2xl font-bold text-text-primary">{summary.headline}</Text>
          <Text className="mb-3 text-sm leading-5 text-text-secondary">{summary.explanation}</Text>
        </>
      ) : (
        <Text className="mb-3 text-sm leading-5 text-text-secondary">
          Official processing-time data is not available right now. Please check again later.
        </Text>
      )}

      <View className="flex-row flex-wrap">
        {waited !== null && (
          <View className="mb-2 mr-6">
            <Text className="text-lg font-bold text-text-primary">{waited}</Text>
            <Text className="text-xs text-text-tertiary">
              {waited === 1 ? 'day' : 'days'} since received
            </Text>
          </View>
        )}
        {estimate?.people_ahead_text ? (
          <View className="mb-2 flex-1">
            <Text className="text-sm font-semibold text-text-primary">
              {estimate.people_ahead_text}
            </Text>
            <Text className="text-xs text-text-tertiary">in the same program</Text>
          </View>
        ) : null}
      </View>

      {!!summary && !!trendLine && (
        <Text className="mt-1 text-xs leading-4 text-text-secondary">
          {trendLine} The Statistics tab shows the IRCC updates stored here.
        </Text>
      )}

      {!application.application_received_date && !summary?.asksForReceivedDate && (
        <Text className="mt-1 text-xs text-text-tertiary">{ADD_RECEIVED_DATE_HINT}</Text>
      )}

      {!!asOfLine && (
        <Text className="mt-2 text-xs text-text-tertiary">
          {asOfLine}. An estimate, not a guarantee.
        </Text>
      )}
      {freshness?.stale && (
        <Text className="mt-1 text-xs font-semibold text-text-primary">
          These figures may be out of date. IRCC&apos;s own page has the latest.
        </Text>
      )}
    </ThemedCard>
  );
}
