import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Text, View } from 'react-native';

import { CurrentStepCard } from '../components/current-step-card';
import { OfficialEstimateCard } from '../components/official-estimate-card';
import { ProgressSummary } from '../components/progress-summary';
import { ScreenContent } from '../components/screen-content';
import { ThemedButton } from '../components/themed-button';
import { ThemedCard } from '../components/themed-card';
import { colors } from '../constants/colors';
import { DevMockToggle, useMockMode } from '../dev/dev-tools';
import { logger } from '../lib/logger';
import { applicationService } from '../services/application-service';
import { officialDataService } from '../services/official-data-service';
import { statisticsService } from '../services/statistics-service';
import { timelineService } from '../services/timeline-service';
import {
  Application,
  CommunityStat,
  EntryType,
  OfficialEstimate,
  OfficialHistoryPoint,
  OfficialStepTime,
  TimelineEntry,
} from '../types';
import { finalisedMilestone, homeEstimateState, prCardFigureForStep } from '../utils/home-data';
import { homeTrendLine } from '../utils/trends';
import { currentStepInsight } from '../utils/insights';

interface HomeScreenProps {
  navigation: any;
}

/**
 * Home screen component that displays the user's timeline entries
 * with a visual progress summary.
 */
export default function HomeScreen({ navigation }: HomeScreenProps) {
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [application, setApplication] = useState<Application | null>(null);
  const [estimate, setEstimate] = useState<OfficialEstimate | null>(null);
  const [history, setHistory] = useState<OfficialHistoryPoint[]>([]);
  const [communityStats, setCommunityStats] = useState<CommunityStat[]>([]);
  const [officialSteps, setOfficialSteps] = useState<OfficialStepTime[]>([]);
  const [estimatesFailed, setEstimatesFailed] = useState(false);
  const mockEnabled = useMockMode();
  const requestId = useRef(0);
  const hasLoadedOnce = useRef(false);

  /**
   * Load timeline entries. Ignores responses from superseded requests.
   */
  const loadEntries = useCallback(async () => {
    const currentRequest = ++requestId.current;
    try {
      // Only show the full-card spinner on first load, not on every refocus
      if (!hasLoadedOnce.current) setLoading(true);
      setLoadFailed(false);

      let data: TimelineEntry[];
      if (__DEV__ && mockEnabled) {
        // Development only: mock test data. Not bundled in release builds.
        const { loadMockDataForCurrentUser } =
          require('../dev/mock-data') as typeof import('../dev/mock-data');
        data = loadMockDataForCurrentUser('mock-user-id');
      } else {
        data = await timelineService.getUserTimeline();
      }

      if (currentRequest !== requestId.current) return;
      setEntries(data);
      hasLoadedOnce.current = true;

      // The estimate cards are secondary: if they fail, the timeline still
      // shows. Each request is handled on its own, so (for example) failing
      // community statistics do not hide IRCC's PR card figure.
      // Community statistics are published per program: they wait for the profile
      const myApplication = applicationService.getMyApplication();
      const [official, app, stats] = await Promise.allSettled([
        officialDataService.getMyOfficialData(),
        myApplication,
        myApplication.then((profile) => statisticsService.getCommunityStats(profile?.program)),
      ]);
      if (currentRequest !== requestId.current) return;
      for (const result of [official, app, stats]) {
        if (result.status === 'rejected') {
          logger.error('Error loading estimates', { error: result.reason });
        }
      }
      // Failed parts are emptied, so figures from an earlier load (or from
      // mock data) never stay on screen
      const next = homeEstimateState(official, app, stats);
      setApplication(next.application);
      setEstimate(next.estimate);
      setHistory(next.history);
      setOfficialSteps(next.steps);
      setCommunityStats(next.communityStats);
      setEstimatesFailed(next.estimatesFailed);
    } catch (error) {
      if (currentRequest !== requestId.current) return;
      logger.error('Error loading timeline entries', { error });
      setLoadFailed(true);
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }, [mockEnabled]);

  // Load on focus, and again whenever the data source changes
  useFocusEffect(
    useCallback(() => {
      loadEntries();
    }, [loadEntries])
  );

  /**
   * Mock entries are not real rows, so they cannot be added to or edited.
   */
  const blockedByMockMode = (): boolean => {
    if (!mockEnabled) return false;
    Alert.alert('Mock data is read-only', 'Switch mock data off to add or edit real entries.');
    return true;
  };

  const handleAddEntry = (entryType: EntryType) => {
    if (blockedByMockMode()) return;
    navigation.navigate('AddEntry', {
      entryType,
      existingEntries: entries,
    });
  };

  const handleEditEntry = (entry: TimelineEntry) => {
    if (blockedByMockMode()) return;
    navigation.navigate('AddEntry', {
      entryType: entry.entry_type,
      entryId: entry.id,
      mode: 'edit',
      existingEntries: entries,
    });
  };

  const renderBody = () => {
    if (loading) {
      return (
        <ThemedCard className="items-center justify-center py-12">
          <ActivityIndicator size="large" color={colors.maple.red} />
          <Text className="mt-4 text-text-secondary">Loading your journey data...</Text>
        </ThemedCard>
      );
    }

    if (loadFailed) {
      return (
        <ThemedCard className="items-center justify-center py-10">
          <Text className="mb-1 text-base font-semibold text-text-primary">
            Couldn&apos;t load your timeline
          </Text>
          <Text className="mb-4 text-center text-sm text-text-secondary">
            Check your connection and try again.
          </Text>
          <ThemedButton variant="primary" size="sm" onPress={loadEntries}>
            Try again
          </ThemedButton>
        </ThemedCard>
      );
    }

    const stepInsight = currentStepInsight(entries, communityStats);

    return (
      <>
        {stepInsight && (
          <CurrentStepCard
            insight={stepInsight}
            officialPrCard={prCardFigureForStep(stepInsight.transition, officialSteps)}
          />
        )}
        {estimatesFailed ? (
          <ThemedCard className="mb-5">
            <Text className="text-sm leading-5 text-text-secondary">
              Estimates could not be loaded right now. Your timeline is shown below.
            </Text>
          </ThemedCard>
        ) : (
          <OfficialEstimateCard
            application={application}
            estimate={estimate}
            finalisedBy={finalisedMilestone(entries)}
            trendLine={homeTrendLine(
              history,
              estimate?.application_month ?? null,
              application?.program
            )}
            onEditApplication={() => {
              if (!blockedByMockMode()) navigation.navigate('ApplicationProfile');
            }}
          />
        )}
        <ProgressSummary
          entries={entries}
          onAddEntry={handleAddEntry}
          onEditEntry={handleEditEntry}
          emptyState={entries.length === 0}
        />
      </>
    );
  };

  return (
    <ScreenContent scrollable>
      <View className="flex-1 py-6">
        <DevMockToggle onOpenDemo={() => navigation.navigate('MockDataDemo')} />

        {renderBody()}
      </View>
    </ScreenContent>
  );
}
