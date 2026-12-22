import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Linking, Text, TouchableOpacity, View } from 'react-native';

import { getProgramLabel, regionFigureNote } from '../constants/programs';
import { getLanguage, t, tp } from '../i18n';
import { formatNumber } from '../i18n/format';
import { Application, OfficialEstimate } from '../types';
import {
  addReceivedDateHint,
  dataAsOfLine,
  daysWaiting,
  describeFreshness,
  homePeopleLine,
  ProgramWideFigure,
  summariseEstimate,
} from '../utils/estimates';
import { officialSources } from '../constants/legal';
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
   * IRCC's figure is the same for every recent application month
   * (programWideFigure). When it covers the user's month, the card shows the
   * program's total waiting instead of "people ahead of you".
   */
  programWide?: ProgramWideFigure | null;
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
  programWide,
  finalisedBy,
  onEditApplication,
}: OfficialEstimateCardProps) {
  if (!application) {
    return (
      <ThemedCard className="mb-5">
        <Text className="mb-1 text-base font-bold text-text-primary">
          {t('estimateCard.setup.title')}
        </Text>
        <Text className="mb-4 text-sm leading-5 text-text-secondary">
          {t('estimateCard.setup.body')}
        </Text>
        <TouchableOpacity
          onPress={onEditApplication}
          accessibilityRole="button"
          className="min-h-[44px] items-center justify-center self-start rounded-full bg-maple-red px-5">
          <Text className="text-sm font-semibold text-white">{t('common.setUpApplication')}</Text>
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
              {t('estimateCard.yourApplication')}
            </Text>
            <Text className="text-sm text-text-secondary">
              {getProgramLabel(application.program)}
            </Text>
          </View>
          <TouchableOpacity
            onPress={onEditApplication}
            accessibilityRole="button"
            accessibilityLabel={t('estimateCard.editA11y')}
            hitSlop={12}
            className="p-1">
            <Ionicons name="create-outline" size={20} color="#4A4F54" />
          </TouchableOpacity>
        </View>
        <Text className="mb-1 text-2xl font-bold text-text-primary">
          {t('estimateCard.finalised')}
        </Text>
        <Text className="text-sm leading-5 text-text-secondary">
          {finalisedApplicationText(finalisedBy)}
        </Text>
      </ThemedCard>
    );
  }

  const waited = daysWaiting(application.application_received_date);
  const wide = programWide?.includesUserMonth ? programWide : null;
  const regionNote = regionFigureNote(estimate?.estimate_region);
  const summary = estimate ? summariseEstimate(estimate, getLanguage(), wide) : null;
  // No figure at all for the program: no "estimate, not a guarantee" footer
  const showFooter = !!estimate && summary?.hasFigure !== false;
  const asOfLine = showFooter && estimate ? dataAsOfLine(estimate) : null;
  const freshness =
    showFooter && estimate
      ? describeFreshness(estimate.checked_at, undefined, estimate.origin)
      : null;
  // When IRCC's "people ahead" is the program's total, it is everyone waiting
  const people = homePeopleLine(estimate);

  return (
    <ThemedCard className="mb-5">
      <View className="mb-2 flex-row items-start justify-between">
        <View className="flex-1">
          <Text className="text-xs font-semibold uppercase text-text-tertiary">
            {t('estimateCard.officialEstimate')}
          </Text>
          <Text className="text-sm text-text-secondary">
            {getProgramLabel(application.program)}
          </Text>
        </View>
        <TouchableOpacity
          onPress={onEditApplication}
          accessibilityRole="button"
          accessibilityLabel={t('estimateCard.editA11y')}
          hitSlop={12}
          className="p-1">
          <Ionicons name="create-outline" size={20} color="#4A4F54" />
        </TouchableOpacity>
      </View>

      {summary ? (
        <>
          <Text className="mb-1 text-2xl font-bold text-text-primary">{summary.headline}</Text>
          {!!regionNote && (
            <Text className="mb-1 text-xs leading-4 text-text-tertiary">{regionNote}</Text>
          )}
          <Text className="mb-3 text-sm leading-5 text-text-secondary">{summary.explanation}</Text>
        </>
      ) : (
        <Text className="mb-3 text-sm leading-5 text-text-secondary">
          {t('common.officialDataUnavailable')}
        </Text>
      )}

      <View className="flex-row flex-wrap">
        {waited !== null && (
          <View className="mb-2 mr-6">
            <Text className="text-lg font-bold text-text-primary">
              {formatNumber(waited, getLanguage())}
            </Text>
            <Text className="text-xs text-text-tertiary">
              {tp('estimateCard.daysSinceReceived', waited)}
            </Text>
          </View>
        )}
        {people ? (
          <View className="mb-2 flex-1">
            <Text className="text-sm font-semibold text-text-primary">{people.text}</Text>
            <Text className="text-xs text-text-tertiary">{people.caption}</Text>
          </View>
        ) : null}
      </View>

      {!!summary && !!trendLine && (
        <Text className="mt-1 text-xs leading-4 text-text-secondary">
          {t('estimateCard.trendLine', { line: trendLine })}
        </Text>
      )}

      {!application.application_received_date && !summary?.asksForReceivedDate && (
        <Text className="mt-1 text-xs text-text-tertiary">{addReceivedDateHint()}</Text>
      )}

      {!!asOfLine && (
        <Text className="mt-2 text-xs text-text-tertiary">
          {t('estimateCard.asOf', { line: asOfLine })}
        </Text>
      )}
      {freshness?.stale && (
        <Text className="mt-1 text-xs font-semibold text-text-primary">
          {t('common.mayBeOutOfDatePlural')}
        </Text>
      )}
      <TouchableOpacity
        onPress={() => Linking.openURL(officialSources()[0].url)}
        accessibilityRole="link"
        hitSlop={8}
        className="mt-1 self-start py-1">
        <Text className="text-xs font-medium text-maple-red">{t('stats.source')}</Text>
      </TouchableOpacity>
    </ThemedCard>
  );
}
