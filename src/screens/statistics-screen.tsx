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
import { ScreenContent } from '../components/screen-content';
import { ThemedCard } from '../components/themed-card';
import { COMMUNITY_DATA_NOTICE, OFFICIAL_SOURCES } from '../constants/legal';
import { getProgramLabel, getProgramLabelInSentence, TRANSITIONS } from '../constants/programs';
import { DevMockToggle, useMockMode } from '../dev/dev-tools';
import { logger } from '../lib/logger';
import { applicationService } from '../services/application-service';
import { officialDataService } from '../services/official-data-service';
import { statisticsService } from '../services/statistics-service';
import {
  Application,
  CohortEstimate,
  CommunityQuarter,
  CommunityStat,
  OfficialEstimate,
  OfficialHistoryPoint,
  OfficialStepHistoryPoint,
  OfficialStepTime,
} from '../types';
import { formatMonthYear } from '../utils/dates';
import {
  dataAsOfLine,
  describeFreshness,
  findOfficialStep,
  officialStepSentence,
  statusValueText,
  summariseEstimate,
  summariseHistory,
  summariseOfficialStep,
} from '../utils/estimates';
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
 * Statistics: IRCC's official estimates for the user's program, then
 * community-reported durations for each step.
 */
export default function StatisticsScreen() {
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
  const [quarters, setQuarters] = useState<CommunityQuarter[]>([]);
  const [showAllUpdates, setShowAllUpdates] = useState(false);
  const [showAllPrCard, setShowAllPrCard] = useState(false);
  const [transition, setTransition] = useState(TRANSITIONS[0].value);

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
      ] = await Promise.all([
        appRequest,
        officialDataService.getMyOfficialData(),
        appRequest.then((profile) => statisticsService.getCommunityFigures(profile?.program)),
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
    // mockEnabled is not read here, but changing it must reload the data
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
            See the estimate for your application
          </Text>
          <Text className="mb-4 text-sm leading-5 text-text-secondary">
            Choose your program and the date IRCC received your application to see official
            processing-time estimates.
          </Text>
          <TouchableOpacity
            onPress={openProfile}
            accessibilityRole="button"
            className="min-h-[44px] items-center justify-center self-start rounded-full bg-maple-red px-5">
            <Text className="text-sm font-semibold text-white">Set up my application</Text>
          </TouchableOpacity>
        </ThemedCard>
      );
    }

    if (!estimate || (!estimate.snapshot_id && !estimate.current_text)) {
      return (
        <ThemedCard className="mb-4">
          <Text className="text-sm leading-5 text-text-secondary">
            Official processing-time data is not available right now. Please check again later.
          </Text>
        </ThemedCard>
      );
    }

    const summary = summariseEstimate(estimate);
    const asOfLine = dataAsOfLine(estimate);
    const freshness = describeFreshness(estimate.checked_at, undefined, estimate.origin);
    const cohort = cohortTrend(history, estimate.application_month, application.program);
    // Without an application month: IRCC's "applying today" figure over time
    const trend = cohort ? null : summariseHistory(history, null);
    const historySource = historySourceNote(history);
    const userMonth = estimate.application_month;
    // Newest application month first
    const items: BarListItem[] = [...cohorts].reverse().map((cohort) => ({
      key: cohort.application_month,
      label: formatMonthYear(cohort.application_month),
      value: cohort.status === 'estimate' ? cohort.months_left : null,
      valueText: statusValueText(cohort.status, cohort.months_left),
      detail:
        cohort.people_ahead !== null
          ? `About ${cohort.people_ahead.toLocaleString('en-CA')} people ahead`
          : undefined,
      highlighted: cohort.application_month === userMonth,
    }));

    return (
      <ThemedCard className="mb-4">
        <Text className="text-xs font-semibold uppercase text-text-tertiary">
          Official IRCC estimate
        </Text>
        <Text className="mb-2 text-sm text-text-secondary">
          {getProgramLabel(application.program)}
        </Text>
        <Text className="mb-1 text-2xl font-bold text-text-primary">{summary.headline}</Text>
        <Text className="mb-3 text-sm leading-5 text-text-secondary">{summary.explanation}</Text>

        {(estimate.current_text || estimate.total_waiting_text) && (
          <View className="mb-3 rounded-lg bg-snow-white p-3">
            {!!estimate.current_text && (
              <Text className="text-sm text-text-primary">
                Applying today: <Text className="font-semibold">{estimate.current_text}</Text>
              </Text>
            )}
            {!!estimate.total_waiting_text && (
              <Text className="mt-1 text-sm text-text-primary">
                In the queue: <Text className="font-semibold">{estimate.total_waiting_text}</Text>
              </Text>
            )}
          </View>
        )}

        {items.length > 0 && (
          <>
            <Text
              className="mb-1 mt-2 text-base font-bold text-text-primary"
              accessibilityRole="header">
              Time left by application month
            </Text>
            <Text className="mb-2 text-xs leading-4 text-text-tertiary">
              IRCC&apos;s estimate of months left to a final decision, by the month the application
              was received.
            </Text>
            <BarList
              items={items}
              accessibilityLabel="IRCC estimate of months left to a final decision, by application month"
            />
          </>
        )}

        {cohort ? (
          <>
            <Text
              className="mb-1 mt-4 text-base font-bold text-text-primary"
              accessibilityRole="header">
              Your application month over time
            </Text>
            <Text className="mb-3 text-xs leading-4 text-text-tertiary">
              IRCC&apos;s published estimate for applications received in {cohort.monthLabel}, at
              each IRCC update stored here that includes that month. Oldest on the left.
            </Text>
            <Text className="mb-1 text-xs font-semibold text-text-secondary">Months left</Text>
            <ColumnChart items={cohort.monthsChart} accessibilityLabel={cohort.monthsChartLabel} />
            {cohort.peopleChart.length > 0 && (
              <>
                <Text className="mb-1 mt-3 text-xs font-semibold text-text-secondary">
                  People ahead
                </Text>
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
                  ? 'Hide the list of updates'
                  : `Show these updates as a list (${cohort.rows.length})`}
              </Text>
            </TouchableOpacity>
            {showAllUpdates && (
              <BarList
                items={cohort.rows}
                accessibilityLabel={`IRCC's estimate for applications received in ${cohort.monthLabel}, at each IRCC update stored here, newest first`}
              />
            )}

            <Text
              className="mb-1 mt-4 text-base font-bold text-text-primary"
              accessibilityRole="header">
              How IRCC&apos;s estimate has moved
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
                How IRCC&apos;s estimate has changed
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
            {asOfLine}. Estimates, not guarantees.
          </Text>
        )}
        {freshness?.stale && (
          <Text className="mt-1 text-xs font-semibold text-text-primary">
            These figures may be out of date. IRCC&apos;s own page has the latest.
          </Text>
        )}
        <TouchableOpacity
          onPress={() => Linking.openURL(OFFICIAL_SOURCES[0].url)}
          accessibilityRole="link"
          hitSlop={8}
          className="mt-2 py-1">
          <Text className="text-xs font-medium text-maple-red">
            Source: Government of Canada, IRCC processing times
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={openProfile}
          accessibilityRole="button"
          hitSlop={8}
          className="mt-1 py-1">
          <Text className="text-xs font-medium text-maple-red">Change program or date</Text>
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
          Official IRCC processing time
        </Text>
        <Text className="mb-2 text-base font-bold text-text-primary" accessibilityRole="header">
          PR card for a new permanent resident
        </Text>
        <View
          className="mb-1 flex-row items-baseline justify-between"
          accessible
          accessibilityLabel={`${summary.label}: ${summary.valueText}`}>
          <Text className="mr-3 flex-1 text-sm text-text-secondary">{summary.label}</Text>
          <Text className="text-base font-semibold text-text-primary">{summary.valueText}</Text>
        </View>
        <Text className="text-xs leading-4 text-text-tertiary">
          IRCC&apos;s published time for issuing a first PR card to a new permanent resident. It
          does not apply to renewing or replacing a card.
        </Text>
        {!!summary.updatedLine && (
          <Text className="mt-2 text-xs text-text-tertiary">
            {summary.updatedLine}. Estimates, not guarantees.
          </Text>
        )}
        {summary.stale && (
          <Text className="mt-1 text-xs font-semibold text-text-primary">
            This figure may be out of date. IRCC&apos;s own page has the latest.
          </Text>
        )}

        {!!prTrend && (
          <>
            <Text
              className="mb-1 mt-4 text-base font-bold text-text-primary"
              accessibilityRole="header">
              PR card processing time over time
            </Text>
            <Text className="mb-2 text-xs leading-4 text-text-tertiary">
              IRCC&apos;s published time for a new PR card,{' '}
              {prTrend.resolution === 'year'
                ? 'one column per year: the last figure stored here for that year (mostly archived copies, which do not include every IRCC update)'
                : 'one point per month'}
              . Oldest on the left.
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
                  ? 'Hide the list of updates'
                  : `Show recent updates as a list (${prTrend.rows.length})`}
              </Text>
            </TouchableOpacity>
            {showAllPrCard && (
              <BarList
                items={prTrend.rows}
                accessibilityLabel="IRCC's published processing time for new PR cards, by update, newest first"
              />
            )}
            {!!prTrend.sourceNote && (
              <Text className="mt-1 text-xs leading-4 text-text-tertiary">
                {prTrend.sourceNote}
              </Text>
            )}
          </>
        )}

        <TouchableOpacity
          onPress={() => Linking.openURL(OFFICIAL_SOURCES[0].url)}
          accessibilityRole="link"
          hitSlop={8}
          className="mt-2 py-1">
          <Text className="text-xs font-medium text-maple-red">
            Source: Government of Canada, IRCC processing times
          </Text>
        </TouchableOpacity>
      </ThemedCard>
    );
  };

  const renderCommunity = () => {
    const header = (
      <>
        <Text className="text-xs font-semibold uppercase text-text-tertiary">
          Reported by app users
        </Text>
        <Text className="mb-1 text-base font-bold text-text-primary" accessibilityRole="header">
          How long each step took
        </Text>
      </>
    );

    // Figures are published per program only, so they need the user's program
    if (!application) {
      return (
        <ThemedCard className="mb-4">
          {header}
          <Text className="mb-4 mt-2 text-sm leading-5 text-text-secondary">
            Add your program in your application details to see how long each step took for other
            app users in the same program.
          </Text>
          <TouchableOpacity
            onPress={openProfile}
            accessibilityRole="button"
            className="min-h-[44px] items-center justify-center self-start rounded-full bg-maple-red px-5">
            <Text className="text-sm font-semibold text-white">Add my program</Text>
          </TouchableOpacity>
        </ThemedCard>
      );
    }

    const programLabel = getProgramLabel(application.program);
    const programInSentence = getProgramLabelInSentence(application.program);
    const rows = stats.filter(
      (stat) => stat.transition_type === transition && stat.count >= MIN_SAMPLE
    );
    const label = TRANSITIONS.find((t) => t.value === transition)?.label ?? transition;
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
        valueText: `${Math.round(stat.median_days)} days`,
        rangeStart: range?.start,
        rangeEnd: range?.end,
        detail: [
          range ? `Half took ${Math.round(range.start)}–${Math.round(range.end)} days` : null,
          `${stat.count} reports`,
          stat.waiting_count > 0 ? `${stat.waiting_count} still waiting` : null,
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
          {TRANSITIONS.map((option) => {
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
            accessibilityLabel={`${pooledSummary.headline}. ${pooledSummary.detail} Reported by app users, not an official figure.`}>
            <Text className="text-sm font-semibold text-text-primary">
              {pooledSummary.headline}
            </Text>
            <Text className="mt-1 text-xs leading-4 text-text-tertiary">
              {pooledSummary.detail} Reported by app users, not an official figure.
            </Text>
          </View>
        )}

        {items.length === 0 ? (
          <View className="items-center py-6">
            {pooled ? (
              <Text className="px-2 text-center text-sm leading-5 text-text-secondary">
                No single month has {MIN_SAMPLE} finished reports from {programInSentence} users
                yet, so only the combined figure for{' '}
                {quarterLabel(pooled.from_month, pooled.to_month)} is shown. Keeping your timeline
                up to date helps.
              </Text>
            ) : (
              <>
                <Text className="mb-1 text-base font-semibold text-text-primary">
                  Not enough reports yet
                </Text>
                <Text className="px-2 text-center text-sm leading-5 text-text-secondary">
                  {label} times appear once at least {MIN_SAMPLE} {programInSentence} users who
                  started this step in the same month or quarter have reported finishing it. Keeping
                  your timeline up to date helps.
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
                {COMMUNITY_DATA_NOTICE}
              </Text>
            )}
          </View>
        ) : (
          <>
            <Text className="mb-2 text-xs leading-4 text-text-tertiary">
              Median days for {label}, by the month the step started.
              {hasRanges
                ? ' The darker band is the middle half of reports (shown from 10 reports).'
                : ' The middle half of reports is shown once a month has 10 reports.'}
            </Text>
            <BarList
              items={items}
              accessibilityLabel={`Median days for ${label}, ${programLabel}, by the month the step started`}
            />
            <Text className="mt-3 text-xs leading-4 text-text-tertiary">
              Recent months only count people who have already finished, so they can look faster
              than they will turn out. {COMMUNITY_DATA_NOTICE}
            </Text>
          </>
        )}
      </ThemedCard>
    );
  };

  if (loading) {
    return (
      <ScreenContent>
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#D10024" />
          <Text className="mt-4 text-text-secondary">Loading statistics...</Text>
        </View>
      </ScreenContent>
    );
  }

  return (
    <ScreenContent>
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
          Statistics
        </Text>

        {error ? (
          <ThemedCard className="mb-4 items-center py-8">
            <Text className="mb-1 text-base font-semibold text-text-primary">
              Couldn&apos;t load statistics
            </Text>
            <Text className="mb-4 text-center text-sm text-text-secondary">
              Check your connection and try again.
            </Text>
            <TouchableOpacity
              onPress={load}
              accessibilityRole="button"
              className="min-h-[44px] justify-center rounded-full bg-maple-red px-5">
              <Text className="font-medium text-white">Try again</Text>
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
