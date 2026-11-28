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
import { Disclaimer } from '../components/disclaimer';
import { ScreenContent } from '../components/screen-content';
import { ThemedCard } from '../components/themed-card';
import { COMMUNITY_DATA_NOTICE, OFFICIAL_SOURCES } from '../constants/legal';
import { getProgramLabel, TRANSITIONS } from '../constants/programs';
import { DevMockToggle, useMockMode } from '../dev/dev-tools';
import { logger } from '../lib/logger';
import { applicationService } from '../services/application-service';
import { officialDataService } from '../services/official-data-service';
import { statisticsService } from '../services/statistics-service';
import { Application, CohortEstimate, CommunityStat, OfficialEstimate } from '../types';
import { formatMonthYear } from '../utils/dates';
import { formatMonths, summariseEstimate } from '../utils/estimates';

/** Community rows are only shown from this many completed reports */
const MIN_SAMPLE = 5;

const cohortValueText = (cohort: CohortEstimate): string => {
  if (cohort.status === 'estimate' && cohort.months_left !== null) {
    return `${formatMonths(cohort.months_left)} left`;
  }
  if (cohort.status === 'need_more_time') return 'no estimate';
  if (cohort.status === 'over_10y') return 'over 10 years';
  return 'no data';
};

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
  const [stats, setStats] = useState<CommunityStat[]>([]);
  const [transition, setTransition] = useState(TRANSITIONS[0].value);

  const load = useCallback(async () => {
    const currentRequest = ++requestId.current;
    try {
      if (!hasLoadedOnce.current) setLoading(true);
      setError(false);

      const [app, { estimate: official, cohorts: series }, community] = await Promise.all([
        applicationService.getMyApplication(),
        officialDataService.getMyOfficialData(),
        statisticsService.getCommunityStats(),
      ]);

      // A newer request (refocus, mock toggle) has superseded this one
      if (currentRequest !== requestId.current) return;

      setApplication(app);
      setEstimate(official);
      setCohorts(series);
      setStats(community);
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
    const userMonth = estimate.application_month;
    // Newest application month first
    const items: BarListItem[] = [...cohorts].reverse().map((cohort) => ({
      key: cohort.application_month,
      label: formatMonthYear(cohort.application_month),
      value: cohort.status === 'estimate' ? cohort.months_left : null,
      valueText: cohortValueText(cohort),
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

        {summary.asOf && (
          <Text className="mt-3 text-xs text-text-tertiary">
            {summary.asOf}. Estimates, not guarantees.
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

  const renderCommunity = () => {
    const rows = stats.filter(
      (stat) => stat.transition_type === transition && stat.count >= MIN_SAMPLE
    );
    const label = TRANSITIONS.find((t) => t.value === transition)?.label ?? transition;

    // Newest month first: recent months are what a waiting applicant compares against
    const items: BarListItem[] = [...rows].reverse().map((stat) => ({
      key: `${stat.transition_type}-${stat.start_month}`,
      label: formatMonthYear(stat.start_month),
      value: stat.median_days,
      valueText: `${Math.round(stat.median_days)} days`,
      rangeStart: stat.p25_days,
      rangeEnd: stat.p75_days,
      detail: `Half took ${Math.round(stat.p25_days)}–${Math.round(stat.p75_days)} days · ${stat.count} reports${
        stat.waiting_count > 0 ? ` · ${stat.waiting_count} still waiting` : ''
      }`,
    }));

    return (
      <ThemedCard className="mb-4">
        <Text className="text-xs font-semibold uppercase text-text-tertiary">
          Reported by app users
        </Text>
        <Text className="mb-3 text-base font-bold text-text-primary" accessibilityRole="header">
          How long each step took
        </Text>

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

        {items.length === 0 ? (
          <View className="items-center py-6">
            <Text className="mb-1 text-base font-semibold text-text-primary">
              Not enough reports yet
            </Text>
            <Text className="px-2 text-center text-sm leading-5 text-text-secondary">
              {label} times appear once at least {MIN_SAMPLE} people who started this step in the
              same month have reported finishing it. Keeping your timeline up to date helps.
            </Text>
          </View>
        ) : (
          <>
            <Text className="mb-2 text-xs leading-4 text-text-tertiary">
              Median days for {label}, by the month the step started. The darker band is the middle
              half of reports.
            </Text>
            <BarList
              items={items}
              accessibilityLabel={`Median days for ${label}, by the month the step started`}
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
            {renderCommunity()}
          </>
        )}

        <Disclaimer withEstimatesNotice className="mb-4 px-2" />
      </ScrollView>
    </ScreenContent>
  );
}
