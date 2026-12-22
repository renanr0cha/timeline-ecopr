import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Text, TouchableOpacity, View } from 'react-native';

import { CurrentStepCard } from '../components/current-step-card';
import { OfficialEstimateCard } from '../components/official-estimate-card';
import { ProgressSummary } from '../components/progress-summary';
import { ABOVE_TAB_BAR_EDGES, ScreenContent } from '../components/screen-content';
import { ThemedButton } from '../components/themed-button';
import { ThemedCard } from '../components/themed-card';
import { colors } from '../constants/colors';
import { DevMockToggle, useMockMode } from '../dev/dev-tools';
import { t } from '../i18n';
import { useLanguage } from '../i18n/language';
import { ApiError } from '../lib/api';
import {
  describeVerificationError,
  emailVerification,
  shouldShowHomeNotice,
  useEmailVerification,
} from '../lib/email-verification';
import { logger } from '../lib/logger';
import { applicationService } from '../services/application-service';
import { officialDataService } from '../services/official-data-service';
import { statisticsService } from '../services/statistics-service';
import { timelineService } from '../services/timeline-service';
import {
  Application,
  CohortEstimate,
  CommunityStat,
  EntryType,
  OfficialEstimate,
  OfficialHistoryPoint,
  OfficialStepTime,
  TimelineEntry,
} from '../types';
import {
  finalisedMilestone,
  HomeDataSource,
  homeEstimateState,
  keepShownDataOnFailure,
  prCardFigureForStep,
} from '../utils/home-data';
import { programWideFigure } from '../utils/estimates';
import { currentStepInsight } from '../utils/insights';
import { nextMilestone } from '../utils/timeline-order';
import { homeTrendLine } from '../utils/trends';

interface HomeScreenProps {
  navigation: any;
}

/**
 * Home screen component that displays the user's timeline entries
 * with a visual progress summary.
 */
export default function HomeScreen({ navigation }: HomeScreenProps) {
  useLanguage();
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  // A refresh failed while data from earlier in this session is on screen
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [application, setApplication] = useState<Application | null>(null);
  const [estimate, setEstimate] = useState<OfficialEstimate | null>(null);
  const [history, setHistory] = useState<OfficialHistoryPoint[]>([]);
  const [cohorts, setCohorts] = useState<CohortEstimate[]>([]);
  const [communityStats, setCommunityStats] = useState<CommunityStat[]>([]);
  const [officialSteps, setOfficialSteps] = useState<OfficialStepTime[]>([]);
  const [estimatesFailed, setEstimatesFailed] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const sendingCodeRef = useRef(false);

  /**
   * The notice's "Send me a code": accounts from before email confirmation
   * were never sent one. Emails a code, then opens the confirmation screen.
   * A 429 means a code went out less than a minute ago (or the hourly limit
   * applies): the screen then shows the wait and still takes that code.
   */
  const handleSendCode = async () => {
    if (sendingCodeRef.current) return;
    sendingCodeRef.current = true;
    setSendingCode(true);
    try {
      await emailVerification.requestCode();
      navigation.navigate('ConfirmEmail');
    } catch (error) {
      if (error instanceof ApiError && error.code === 'rate_limited') {
        navigation.navigate('ConfirmEmail');
      } else {
        Alert.alert(t('common.error'), describeVerificationError(error, 'request'));
      }
    } finally {
      sendingCodeRef.current = false;
      setSendingCode(false);
    }
  };
  const mockEnabled = useMockMode();
  const verification = useEmailVerification();
  const requestId = useRef(0);
  const hasLoadedOnce = useRef(false);
  /** Source of the timeline on screen; null before the first successful load */
  const shownSource = useRef<HomeDataSource | null>(null);

  /**
   * Load timeline entries. Ignores responses from superseded requests.
   */
  const loadEntries = useCallback(async () => {
    const currentRequest = ++requestId.current;
    const source: HomeDataSource = __DEV__ && mockEnabled ? 'mock' : 'live';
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
      shownSource.current = source;
      setRefreshFailed(false);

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
      setCohorts(next.cohorts);
      setOfficialSteps(next.steps);
      setCommunityStats(next.communityStats);
      setEstimatesFailed(next.estimatesFailed);
    } catch (error) {
      if (currentRequest !== requestId.current) return;
      logger.error('Error loading timeline entries', { error });
      if (keepShownDataOnFailure(shownSource.current, source)) setRefreshFailed(true);
      else setLoadFailed(true);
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

  // Whether the email is confirmed may have changed on another device
  useFocusEffect(
    useCallback(() => {
      emailVerification.refresh().catch((error) => {
        logger.warn('Could not check email confirmation', { error });
      });
    }, [])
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
          <Text className="mt-4 text-text-secondary">{t('home.loading')}</Text>
        </ThemedCard>
      );
    }

    if (loadFailed) {
      return (
        <ThemedCard className="items-center justify-center py-10">
          <Text className="mb-1 text-base font-semibold text-text-primary">
            {t('home.loadFailed')}
          </Text>
          <Text className="mb-4 text-center text-sm text-text-secondary">
            {t('common.checkConnection')}
          </Text>
          <ThemedButton variant="primary" size="sm" onPress={loadEntries}>
            {t('common.tryAgain')}
          </ThemedButton>
        </ThemedCard>
      );
    }

    const stepInsight = currentStepInsight(entries, communityStats);

    return (
      <>
        {refreshFailed && (
          <View
            className="mb-4 flex-row items-center rounded-lg border-l-4 border-l-status-error bg-[rgba(185,28,28,0.08)] px-3 py-2"
            accessibilityLiveRegion="polite">
            <Text className="flex-1 text-sm text-text-primary">{t('home.refreshFailed')}</Text>
            <TouchableOpacity
              onPress={() => {
                // Hidden while retrying, so a second failure shows it again
                setRefreshFailed(false);
                loadEntries();
              }}
              accessibilityRole="button"
              hitSlop={8}
              className="ml-3 py-1">
              <Text className="text-sm font-semibold text-maple-red">{t('common.tryAgain')}</Text>
            </TouchableOpacity>
          </View>
        )}
        {stepInsight && (
          <CurrentStepCard
            insight={stepInsight}
            nextMilestone={nextMilestone(entries)}
            recordedTypes={entries.map((entry) => entry.entry_type)}
            officialPrCard={prCardFigureForStep(stepInsight.transition, officialSteps)}
          />
        )}
        {estimatesFailed ? (
          <ThemedCard className="mb-5">
            <Text className="text-sm leading-5 text-text-secondary">
              {t('home.estimatesFailed')}
            </Text>
          </ThemedCard>
        ) : (
          <OfficialEstimateCard
            application={application}
            estimate={estimate}
            programWide={programWideFigure(cohorts, estimate)}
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
    <ScreenContent scrollable edges={ABOVE_TAB_BAR_EDGES}>
      <View className="flex-1 py-6">
        <DevMockToggle onOpenDemo={() => navigation.navigate('MockDataDemo')} />

        {shouldShowHomeNotice(verification, mockEnabled) && (
          <View className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <View className="flex-row items-start">
              <Ionicons name="mail-unread-outline" size={20} color="#92400E" />
              <View className="ml-3 flex-1">
                <Text className="text-base font-semibold text-amber-900">
                  {t('common.confirmYourEmail')}
                </Text>
                <Text className="mt-1 text-sm leading-5 text-amber-900">
                  {t('home.notice.body')}
                </Text>
                <TouchableOpacity
                  onPress={handleSendCode}
                  disabled={sendingCode}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: sendingCode, busy: sendingCode }}
                  hitSlop={8}
                  className="mt-2 self-start py-1">
                  <Text className="text-sm font-semibold text-maple-red">
                    {sendingCode ? t('confirm.sending') : t('home.notice.sendCode')}
                  </Text>
                </TouchableOpacity>
              </View>
              <TouchableOpacity
                onPress={() => emailVerification.dismissNotice()}
                accessibilityRole="button"
                accessibilityLabel={t('home.notice.hide')}
                hitSlop={12}>
                <Ionicons name="close" size={20} color="#92400E" />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {renderBody()}
      </View>
    </ScreenContent>
  );
}
