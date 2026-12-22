import { useFocusEffect, useNavigation } from '@react-navigation/native';
import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import { BarList, BarListItem } from '../components/charts/bar-list';
import { ColumnChart } from '../components/charts/column-chart';
import { Disclaimer } from '../components/disclaimer';
import { ABOVE_TAB_BAR_EDGES, ScreenContent } from '../components/screen-content';
import { ThemedCard } from '../components/themed-card';
import { communityDataNotice, officialSources } from '../constants/legal';
import {
  getProgramLabel,
  getProgramGroup,
  regionFigureNote,
  TRANSITION_VALUES,
  transitionLabel,
  transitionOptions,
} from '../constants/programs';
import { DevMockToggle, useMockMode } from '../dev/dev-tools';
import { t, tp, tSplit } from '../i18n';
import { irccText, valueAfterLabel } from '../i18n/ircc-text';
import { useLanguage } from '../i18n/language';
import { logger } from '../lib/logger';
import { applicationService } from '../services/application-service';
import { officialDataService } from '../services/official-data-service';
import { statisticsService } from '../services/statistics-service';
import { timelineService } from '../services/timeline-service';
import {
  Application,
  CohortEstimate,
  CommunityQuarter,
  CommunityStat,
  OfficialEstimate,
  OfficialHistoryPoint,
  OfficialStepHistoryPoint,
  OfficialStepTime,
  TimelineEntry,
} from '../types';
import { formatMonthYear } from '../utils/dates';
import {
  currentText,
  dataAsOfLine,
  daysText,
  describeFreshness,
  findOfficialStep,
  inProgramWide,
  monthPeopleDetail,
  officialStepSentence,
  peopleIsProgramTotal,
  programScope,
  programWideFigure,
  programWideSentence,
  statusValueText,
  summariseEstimate,
  summariseHistory,
  summariseOfficialStep,
} from '../utils/estimates';
import { finalisedApplicationText, finalisedMilestone } from '../utils/home-data';
import {
  cohortTrend,
  describeCommunityQuarter,
  historySourceNote,
  quarterLabel,
  stepTrend,
} from '../utils/trends';

/** Community rows are only shown from this many completed reports */
const MIN_SAMPLE = 5;

/**
 * "Applying today: About 6 months" with the value in bold. French writes the
 * value in lower case after the colon ("… : environ 6 mois"), except IRCC's
 * own English text (`published`), shown exactly as published when it could
 * not be translated.
 */
function LabelledValue({
  label,
  value,
  published,
  className,
}: {
  label: 'stats.applyingToday' | 'stats.inQueue';
  value: string;
  published: string;
  className: string;
}) {
  const language = useLanguage();
  const [before, after] = tSplit(label, 'value');
  const shown = valueAfterLabel(value, published, language);
  return (
    <Text className={className}>
      {before}
      <Text className="font-semibold">{shown}</Text>
      {after}
    </Text>
  );
}

/**
 * Statistics: IRCC's official estimates for the user's program, then
 * community-reported durations for each step.
 */
/**
 * The user's timeline, used here only to tell whether the application is
 * finalized. Optional: a failure leaves the statistics as they are.
 */
async function loadTimelineForStatistics(mockEnabled: boolean): Promise<TimelineEntry[]> {
  try {
    if (__DEV__ && mockEnabled) {
      // Development only: mock test data. Not bundled in release builds.
      const { loadMockDataForCurrentUser } =
        require('../dev/mock-data') as typeof import('../dev/mock-data');
      return loadMockDataForCurrentUser('mock-user-id');
    }
    return await timelineService.getUserTimeline();
  } catch (error) {
    logger.warn('Could not load timeline for statistics', { error });
    return [];
  }
}

export default function StatisticsScreen() {
  const language = useLanguage();
  const navigation = useNavigation<any>();
  const mockEnabled = useMockMode();
  const requestId = useRef(0);
  const hasLoadedOnce = useRef(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [application, setApplication] = useState<Application | null>(null);
  const [estimate, setEstimate] = useState<OfficialEstimate | null>(null);
  const [cohorts, setCohorts] = useState<CohortEstimate[]>([]);
  const [history, setHistory] = useState<OfficialHistoryPoint[]>([]);
  const [officialSteps, setOfficialSteps] = useState<OfficialStepTime[]>([]);
  const [stepHistory, setStepHistory] = useState<OfficialStepHistoryPoint[]>([]);
  const [stats, setStats] = useState<CommunityStat[]>([]);
  // The timeline, only to know whether the application is finalized (eCOPR or PR card)
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  const [quarters, setQuarters] = useState<CommunityQuarter[]>([]);
  const [showAllUpdates, setShowAllUpdates] = useState(false);
  const [showAllPrCard, setShowAllPrCard] = useState(false);
  const [transition, setTransition] = useState<string>(TRANSITION_VALUES[0]);

  const load = useCallback(async () => {
    const currentRequest = ++requestId.current;
    try {
      if (!hasLoadedOnce.current) setLoading(true);
      setError(false);

      // Community figures are published per program, so they wait for the profile
      const appRequest = applicationService.getMyApplication();
      const [
        app,
        { estimate: official, cohorts: series, history: past, steps, stepHistory: pastSteps },
        community,
        timeline,
      ] = await Promise.all([
        appRequest,
        officialDataService.getMyOfficialData(),
        appRequest.then((profile) => statisticsService.getCommunityFigures(profile?.program)),
        loadTimelineForStatistics(mockEnabled),
      ]);

      // A newer request (refocus, mock toggle) has superseded this one
      if (currentRequest !== requestId.current) return;

      setApplication(app);
      setEstimate(official);
      setCohorts(series);
      setHistory(past);
      setOfficialSteps(steps);
      setStepHistory(pastSteps);
      setStats(community.stats);
      setQuarters(community.quarters);
      setEntries(timeline);
      hasLoadedOnce.current = true;
    } catch (err) {
      if (currentRequest !== requestId.current) return;
      logger.error('Error loading statistics', { error: err });
      setError(true);
    } finally {
      if (currentRequest === requestId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
    // Changing mockEnabled reloads the data (and the timeline comes from mock data)
  }, [mockEnabled]);

  // Reload on focus so new timeline entries and profile changes show up
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const openProfile = () => navigation.navigate('ApplicationProfile');

  const renderOfficial = () => {
    if (!application) {
      return (
        <ThemedCard className="mb-4">
          <Text className="mb-1 text-base font-bold text-text-primary">
            {t('stats.setup.title')}
          </Text>
          <Text className="mb-4 text-sm leading-5 text-text-secondary">
            {t('stats.setup.body')}
          </Text>
          <TouchableOpacity
            onPress={openProfile}
            accessibilityRole="button"
            className="min-h-[44px] items-center justify-center self-start rounded-full bg-maple-red px-5">
            <Text className="text-sm font-semibold text-white">{t('common.setUpApplication')}</Text>
          </TouchableOpacity>
        </ThemedCard>
      );
    }

    if (!estimate || (!estimate.snapshot_id && !estimate.current_text)) {
      return (
        <ThemedCard className="mb-4">
          <Text className="text-sm leading-5 text-text-secondary">
            {t('common.officialDataUnavailable')}
          </Text>
        </ThemedCard>
      );
    }

    // IRCC's figure for the newest months may be the program's own (see programWideFigure)
    const wide = programWideFigure(cohorts, estimate);
    // Finalized: IRCC's queue estimate no longer applies to the user (as on Home)
    const finalizedBy = finalisedMilestone(entries);
    const regionNote = regionFigureNote(estimate.estimate_region, language);
    const summary = summariseEstimate(estimate, language, wide);
    // No figure at all for the program: no "estimates, not guarantees" footer
    const asOfLine = summary.hasFigure ? dataAsOfLine(estimate) : null;
    const freshness = summary.hasFigure
      ? describeFreshness(estimate.checked_at, undefined, estimate.origin)
      : null;
    // IRCC's count for the user's month is the program's total: not "people ahead"
    const cohort = cohortTrend(
      history,
      estimate.application_month,
      application.program,
      language,
      peopleIsProgramTotal(estimate) ? programScope(estimate.estimate_region, language) : null
    );
    // Without an application month: IRCC's "applying today" figure over time
    const trend = cohort ? null : summariseHistory(history, null);
    const historySource = historySourceNote(history);
    const userMonth = estimate.application_month;
    // Newest application month first; the program-wide months are one statement instead
    const items: BarListItem[] = [...cohorts]
      .reverse()
      .filter((cohort) => !inProgramWide(wide, cohort.application_month))
      .map((cohort) => ({
        key: cohort.application_month,
        label: formatMonthYear(cohort.application_month),
        value: cohort.status === 'estimate' ? cohort.months_left : null,
        valueText: statusValueText(cohort.status, cohort.months_left),
        detail: monthPeopleDetail(
          cohort,
          { userMonth, finalized: !!finalizedBy, estimate },
          language
        ),
        highlighted: cohort.application_month === userMonth,
      }));

    return (
      <ThemedCard className="mb-4">
        <Text className="text-xs font-semibold uppercase text-text-tertiary">
          {t('estimateCard.officialEstimate')}
        </Text>
        <Text className="mb-2 text-sm text-text-secondary">
          {getProgramLabel(application.program)}
        </Text>
        <Text className="mb-1 text-2xl font-bold text-text-primary">{summary.headline}</Text>
        {!!regionNote && (
          <Text className="mb-1 text-xs leading-4 text-text-tertiary">{regionNote}</Text>
        )}
        <Text className="mb-3 text-sm leading-5 text-text-secondary">{summary.explanation}</Text>
        {!!finalizedBy && (
          <View className="mb-3 rounded-lg bg-snow-white p-3">
            <Text className="text-sm leading-5 text-text-primary">
              {finalisedApplicationText(finalizedBy, language, 'statistics')}
            </Text>
          </View>
        )}

        {(estimate.current_text || estimate.total_waiting_text) && (
          <View className="mb-3 rounded-lg bg-snow-white p-3">
            {!!estimate.current_text && (
              <LabelledValue
                label="stats.applyingToday"
                value={currentText(estimate.current_text, estimate.current_months, language)}
                published={estimate.current_text}
                className="text-sm text-text-primary"
              />
            )}
            {!!estimate.total_waiting_text && (
              <LabelledValue
                label="stats.inQueue"
                value={irccText(estimate.total_waiting_text, language) ?? ''}
                published={estimate.total_waiting_text}
                className="mt-1 text-sm text-text-primary"
              />
            )}
          </View>
        )}

        {(items.length > 0 || !!wide) && (
          <>
            <Text
              className="mb-1 mt-2 text-base font-bold text-text-primary"
              accessibilityRole="header">
              {t('stats.byMonth.title')}
            </Text>
            <Text className="mb-2 text-xs leading-4 text-text-tertiary">
              {t('stats.byMonth.note')}
            </Text>
            {!!wide && (
              <View className="mb-2 rounded-lg bg-snow-white p-3">
                <Text className="text-sm leading-5 text-text-primary">
                  {programWideSentence(wide, userMonth, language)}
                </Text>
              </View>
            )}
            {items.length > 0 && (
              <BarList items={items} accessibilityLabel={t('stats.byMonth.a11y')} />
            )}
          </>
        )}

        {cohort ? (
          <>
            <Text
              className="mb-1 mt-4 text-base font-bold text-text-primary"
              accessibilityRole="header">
              {t('stats.cohort.title')}
            </Text>
            <Text className="mb-3 text-xs leading-4 text-text-tertiary">
              {t('stats.cohort.note', { month: cohort.monthLabel })}
            </Text>
            <Text className="mb-1 text-xs font-semibold text-text-secondary">
              {t('stats.monthsLeft')}
            </Text>
            <ColumnChart items={cohort.monthsChart} accessibilityLabel={cohort.monthsChartLabel} />
            {cohort.peopleChart.length > 0 && (
              <>
                <Text className="mb-1 mt-3 text-xs font-semibold text-text-secondary">
                  {cohort.peopleTitle}
                </Text>
                {!!cohort.peopleNote && (
                  <Text className="mb-1 text-xs leading-4 text-text-tertiary">
                    {cohort.peopleNote}
                  </Text>
                )}
                <ColumnChart
                  items={cohort.peopleChart}
                  accessibilityLabel={cohort.peopleChartLabel}
                />
              </>
            )}
            <TouchableOpacity
              onPress={() => setShowAllUpdates((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ expanded: showAllUpdates }}
              hitSlop={8}
              className="mt-2 py-1">
              <Text className="text-xs font-medium text-maple-red">
                {showAllUpdates
                  ? t('stats.hideList')
                  : t('stats.showList', { count: cohort.rows.length })}
              </Text>
            </TouchableOpacity>
            {showAllUpdates && (
              <BarList
                items={cohort.rows}
                accessibilityLabel={t('stats.list.a11y', { month: cohort.monthLabel })}
              />
            )}

            <Text
              className="mb-1 mt-4 text-base font-bold text-text-primary"
              accessibilityRole="header">
              {t('stats.moved.title')}
            </Text>
            {cohort.moved.map((sentence) => (
              <Text key={sentence} className="mb-1 text-sm leading-5 text-text-secondary">
                {sentence}
              </Text>
            ))}
            {cohort.repeats.map((note) => (
              <Text key={note} className="mb-1 text-xs leading-4 text-text-tertiary">
                {note}
              </Text>
            ))}
            {!!cohort.sourceNote && (
              <Text className="mt-1 text-xs leading-4 text-text-tertiary">{cohort.sourceNote}</Text>
            )}
          </>
        ) : (
          !!trend &&
          trend.mode === 'applying_today' && (
            <>
              <Text
                className="mb-1 mt-4 text-base font-bold text-text-primary"
                accessibilityRole="header">
                {t('stats.changed.title')}
              </Text>
              <Text className="mb-2 text-xs leading-4 text-text-tertiary">{trend.description}</Text>
              <Text className="mb-1 text-sm leading-5 text-text-secondary">{trend.sentence}</Text>
              <BarList items={trend.items} accessibilityLabel={trend.accessibilityLabel} />
              {!!historySource && (
                <Text className="mt-1 text-xs leading-4 text-text-tertiary">{historySource}</Text>
              )}
            </>
          )
        )}

        {!!asOfLine && (
          <Text className="mt-3 text-xs text-text-tertiary">
            {t('stats.asOf', { line: asOfLine })}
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
          className="mt-2 py-1">
          <Text className="text-xs font-medium text-maple-red">{t('stats.source')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={openProfile}
          accessibilityRole="button"
          hitSlop={8}
          className="mt-1 py-1">
          <Text className="text-xs font-medium text-maple-red">{t('stats.changeProfile')}</Text>
        </TouchableOpacity>
      </ThemedCard>
    );
  };

  /** IRCC's published PR card time: not tied to the user's program, so always shown when known */
  const renderOfficialPrCard = () => {
    const step = findOfficialStep(officialSteps);
    if (!step) return null;
    const summary = summariseOfficialStep(step, null);
    const prTrend = stepTrend(stepHistory);
    return (
      <ThemedCard className="mb-4">
        <Text className="text-xs font-semibold uppercase text-text-tertiary">
          {t('stats.prCard.eyebrow')}
        </Text>
        <Text className="mb-2 text-base font-bold text-text-primary" accessibilityRole="header">
          {t('stats.prCard.title')}
        </Text>
        <View
          className="mb-1 flex-row items-baseline justify-between"
          accessible
          accessibilityLabel={t('common.labelValue', {
            label: summary.label,
            value: summary.valueText,
          })}>
          <Text className="mr-3 flex-1 text-sm text-text-secondary">{summary.label}</Text>
          <Text className="text-base font-semibold text-text-primary">{summary.valueText}</Text>
        </View>
        <Text className="text-xs leading-4 text-text-tertiary">{t('stats.prCard.note')}</Text>
        {!!summary.updatedLine && (
          <Text className="mt-2 text-xs text-text-tertiary">
            {t('stats.asOf', { line: summary.updatedLine })}
          </Text>
        )}
        {summary.stale && (
          <Text className="mt-1 text-xs font-semibold text-text-primary">
            {t('common.mayBeOutOfDateSingle')}
          </Text>
        )}

        {!!prTrend && (
          <>
            <Text
              className="mb-1 mt-4 text-base font-bold text-text-primary"
              accessibilityRole="header">
              {t('stats.prCard.trendTitle')}
            </Text>
            <Text className="mb-2 text-xs leading-4 text-text-tertiary">
              {t(
                prTrend.resolution === 'year'
                  ? 'stats.prCard.trendNoteYear'
                  : 'stats.prCard.trendNoteMonth'
              )}
            </Text>
            <ColumnChart items={prTrend.chart} accessibilityLabel={prTrend.chartLabel} />
            <Text className="mt-2 text-sm leading-5 text-text-secondary">{prTrend.sentence}</Text>
            <TouchableOpacity
              onPress={() => setShowAllPrCard((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ expanded: showAllPrCard }}
              hitSlop={8}
              className="mt-1 py-1">
              <Text className="text-xs font-medium text-maple-red">
                {showAllPrCard
                  ? t('stats.hideList')
                  : t('stats.prCard.showList', { count: prTrend.rows.length })}
              </Text>
            </TouchableOpacity>
            {showAllPrCard && (
              <BarList items={prTrend.rows} accessibilityLabel={t('stats.prCard.list.a11y')} />
            )}
            {!!prTrend.sourceNote && (
              <Text className="mt-1 text-xs leading-4 text-text-tertiary">
                {prTrend.sourceNote}
              </Text>
            )}
          </>
        )}

        <TouchableOpacity
          onPress={() => Linking.openURL(officialSources()[0].url)}
          accessibilityRole="link"
          hitSlop={8}
          className="mt-2 py-1">
          <Text className="text-xs font-medium text-maple-red">{t('stats.source')}</Text>
        </TouchableOpacity>
      </ThemedCard>
    );
  };

  const renderCommunity = () => {
    const header = (
      <>
        <Text className="text-xs font-semibold uppercase text-text-tertiary">
          {t('community.eyebrow')}
        </Text>
        <Text className="mb-1 text-base font-bold text-text-primary" accessibilityRole="header">
          {t('community.title')}
        </Text>
      </>
    );

    // Figures are published per program only, so they need the user's program
    if (!application) {
      return (
        <ThemedCard className="mb-4">
          {header}
          <Text className="mb-4 mt-2 text-sm leading-5 text-text-secondary">
            {t('community.needProgram')}
          </Text>
          <TouchableOpacity
            onPress={openProfile}
            accessibilityRole="button"
            className="min-h-[44px] items-center justify-center self-start rounded-full bg-maple-red px-5">
            <Text className="text-sm font-semibold text-white">{t('community.addProgram')}</Text>
          </TouchableOpacity>
        </ThemedCard>
      );
    }

    const programLabel = getProgramLabel(application.program);
    const programGroup = getProgramGroup(application.program);
    const rows = stats.filter(
      (stat) => stat.transition_type === transition && stat.count >= MIN_SAMPLE
    );
    const label = transitionLabel(transition);
    const prCardStep = findOfficialStep(officialSteps);
    const prCardText = prCardStep ? officialStepSentence(prCardStep) : null;
    const pooled = quarters.find((q) => q.transition_type === transition);
    const pooledSummary = pooled ? describeCommunityQuarter(pooled, application.program) : null;
    const hasRanges = rows.some((stat) => stat.p25_days !== null && stat.p75_days !== null);

    // Newest month first: recent months are what a waiting applicant compares against
    const items: BarListItem[] = [...rows].reverse().map((stat) => {
      const range =
        stat.p25_days !== null && stat.p75_days !== null
          ? { start: stat.p25_days, end: stat.p75_days }
          : null;
      return {
        key: `${stat.transition_type}-${stat.start_month}`,
        label: formatMonthYear(stat.start_month),
        value: stat.median_days,
        valueText: daysText(Math.round(stat.median_days)),
        rangeStart: range?.start,
        rangeEnd: range?.end,
        detail: [
          range
            ? t('community.halfTook', {
                p25: Math.round(range.start),
                p75: Math.round(range.end),
              })
            : null,
          tp('community.reports', stat.count),
          stat.waiting_count > 0 ? tp('community.stillWaiting', stat.waiting_count) : null,
        ]
          .filter(Boolean)
          .join(' · '),
      };
    });

    return (
      <ThemedCard className="mb-4">
        {header}
        <Text className="mb-3 text-sm text-text-secondary">{programLabel}</Text>

        <View className="mb-3 flex-row flex-wrap" accessibilityRole="radiogroup">
          {transitionOptions().map((option) => {
            const selected = option.value === transition;
            return (
              <TouchableOpacity
                key={option.value}
                onPress={() => setTransition(option.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                className={`mb-2 mr-2 min-h-[44px] justify-center rounded-full border px-4 ${
                  selected ? 'border-maple-red bg-maple-red' : 'border-frost bg-white'
                }`}>
                <Text
                  className={`text-sm font-medium ${selected ? 'text-white' : 'text-text-primary'}`}>
                  {option.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {!!pooledSummary && (
          <View
            className="mb-3 rounded-lg bg-snow-white p-3"
            accessible
            accessibilityLabel={`${pooledSummary.headline}. ${pooledSummary.detail} ${t('community.notOfficial')}`}>
            <Text className="text-sm font-semibold text-text-primary">
              {pooledSummary.headline}
            </Text>
            <Text className="mt-1 text-xs leading-4 text-text-tertiary">
              {pooledSummary.detail} {t('community.notOfficial')}
            </Text>
          </View>
        )}

        {items.length === 0 ? (
          <View className="items-center py-6">
            {pooled ? (
              <Text className="px-2 text-center text-sm leading-5 text-text-secondary">
                {t('community.onlyPooled', {
                  min: MIN_SAMPLE,
                  group: programGroup,
                  period: quarterLabel(pooled.from_month, pooled.to_month),
                })}
              </Text>
            ) : (
              <>
                <Text className="mb-1 text-base font-semibold text-text-primary">
                  {t('community.notEnough.title')}
                </Text>
                <Text className="px-2 text-center text-sm leading-5 text-text-secondary">
                  {t('community.notEnough.body', {
                    step: label,
                    min: MIN_SAMPLE,
                    group: programGroup,
                  })}
                </Text>
              </>
            )}
            {transition === 'ecopr-pr_card' && !!prCardText && (
              <Text className="mt-3 px-2 text-center text-sm leading-5 text-text-secondary">
                {prCardText}
              </Text>
            )}
            {!pooled && (
              <Text className="mt-3 px-2 text-center text-xs leading-4 text-text-tertiary">
                {communityDataNotice()}
              </Text>
            )}
          </View>
        ) : (
          <>
            <Text className="mb-2 text-xs leading-4 text-text-tertiary">
              {t(hasRanges ? 'community.median.ranges' : 'community.median.noRanges', {
                step: label,
              })}
            </Text>
            <BarList
              items={items}
              accessibilityLabel={t('community.median.a11y', {
                step: label,
                program: programLabel,
              })}
            />
            <Text className="mt-3 text-xs leading-4 text-text-tertiary">
              {t('community.recentNote')} {communityDataNotice()}
            </Text>
          </>
        )}
      </ThemedCard>
    );
  };

  if (loading) {
    return (
      <ScreenContent edges={ABOVE_TAB_BAR_EDGES}>
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#D10024" />
          <Text className="mt-4 text-text-secondary">{t('stats.loading')}</Text>
        </View>
      </ScreenContent>
    );
  }

  return (
    <ScreenContent edges={ABOVE_TAB_BAR_EDGES}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerStyle={{ paddingVertical: 24 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
            tintColor="#D10024"
          />
        }>
        <DevMockToggle />

        <Text className="mb-4 text-2xl font-bold text-text-primary" accessibilityRole="header">
          {t('stats.title')}
        </Text>

        {error ? (
          <ThemedCard className="mb-4 items-center py-8">
            <Text className="mb-1 text-base font-semibold text-text-primary">
              {t('stats.loadFailed')}
            </Text>
            <Text className="mb-4 text-center text-sm text-text-secondary">
              {t('common.checkConnection')}
            </Text>
            <TouchableOpacity
              onPress={load}
              accessibilityRole="button"
              className="min-h-[44px] justify-center rounded-full bg-maple-red px-5">
              <Text className="font-medium text-white">{t('common.tryAgain')}</Text>
            </TouchableOpacity>
          </ThemedCard>
        ) : (
          <>
            {renderOfficial()}
            {renderOfficialPrCard()}
            {renderCommunity()}
          </>
        )}

        <Disclaimer withEstimatesNotice className="mb-4 px-2" />
      </ScrollView>
    </ScreenContent>
  );
}
