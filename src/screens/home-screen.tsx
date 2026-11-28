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
import { Application, CommunityStat, EntryType, OfficialEstimate, TimelineEntry } from '../types';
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
  const [communityStats, setCommunityStats] = useState<CommunityStat[]>([]);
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

      // The estimate card is secondary: if it fails, the timeline still shows
      try {
        const [{ estimate: official }, app, stats] = await Promise.all([
          officialDataService.getMyOfficialData(),
          applicationService.getMyApplication(),
          statisticsService.getCommunityStats(),
        ]);
        if (currentRequest !== requestId.current) return;
        setApplication(app);
        setEstimate(official);
        setCommunityStats(stats);
        setEstimatesFailed(false);
      } catch (error) {
        if (currentRequest !== requestId.current) return;
        logger.error('Error loading estimates', { error });
        // Do not leave figures from an earlier load (or from mock data) on screen
        setApplication(null);
        setEstimate(null);
        setCommunityStats([]);
        setEstimatesFailed(true);
      }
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
        {stepInsight && <CurrentStepCard insight={stepInsight} />}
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
