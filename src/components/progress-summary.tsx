import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Text, TouchableOpacity, View } from 'react-native';

import { colors } from '../constants/colors';
import {
  ENTRY_TYPE_ICONS,
  getMilestoneGradient,
  getMilestoneName,
  tintOnWhite,
} from '../constants/milestone-utils';
import { getLanguage, t, TextKey, tp } from '../i18n';
import { formatNumber } from '../i18n/format';
import { EntryType, TimelineEntry } from '../types';
import { daysSince, formatDisplayDate, toDateOnly } from '../utils/dates';
import { stepDurations } from '../utils/insights';
import { ThemedCard } from './themed-card';

// Constants for consistent layout
const DOT_SIZE = 36;
const CONNECTOR_WIDTH = 2;
const TIMELINE_LEFT_MARGIN = 0;
const CONNECTOR_HEIGHT = 20;

interface ProgressSummaryProps {
  entries: TimelineEntry[];
  onAddEntry?: (entryType: EntryType) => void;
  onEditEntry?: (entry: TimelineEntry) => void;
  emptyState?: boolean;
}

/**
 * Progress summary component that displays a visual representation of the user's journey
 * Shows a progress bar with completed and pending milestones
 */
export const ProgressSummary = ({
  entries,
  onAddEntry,
  onEditEntry,
  emptyState = false,
}: ProgressSummaryProps) => {
  // Animation values
  const progressWidth = useRef(new Animated.Value(0)).current;
  const fadeIn = useRef(new Animated.Value(0)).current;
  const scaleInOut = useRef(new Animated.Value(0.95)).current;

  // Animation values for edit mode
  const editButtonScale = useRef(new Animated.Value(0)).current;
  const editButtonOpacity = useRef(new Animated.Value(0)).current;
  const editToggleRotate = useRef(new Animated.Value(0)).current;

  // Edit mode state
  const [editMode, setEditMode] = useState(false);
  // With nothing left to edit (e.g. the last entry was deleted) leave edit
  // mode, so the Add buttons come back. Adjusting state during render is the
  // React-recommended way to reset state when a prop changes.
  if (editMode && entries.length === 0) {
    setEditMode(false);
  }

  // Define the fixed order of milestones in the journey - ordered from top to bottom
  const milestones: EntryType[] = [
    'submission',
    'aor',
    'biometrics_request',
    'biometrics_complete',
    'medicals_complete',
    'background_complete',
    // additional_docs is optional and not included by default
    'p1',
    'p2',
    'ecopr',
    'pr_card',
  ];

  // Optional milestones are only listed once the user has recorded them
  const optionalMilestones: EntryType[] = [
    'medicals_request',
    'background_start',
    'additional_docs',
  ];

  // Fixed display order for every milestone type
  const displayOrder: EntryType[] = [
    'submission',
    'aor',
    'biometrics_request',
    'biometrics_complete',
    'medicals_request',
    'medicals_complete',
    'background_start',
    'background_complete',
    'additional_docs',
    'p1',
    'p2',
    'ecopr',
    'pr_card',
  ];

  const hasEntry = (milestone: EntryType): boolean =>
    entries.some((entry) => entry.entry_type === milestone);

  const displayMilestones = displayOrder.filter(
    (milestone) => !optionalMilestones.includes(milestone) || hasEntry(milestone)
  );

  // Days each recorded milestone came after the previous recorded one
  const durations = stepDurations(entries, displayOrder);

  // Get the latest milestone stage achieved
  const getCompletedMilestoneIndex = (): number => {
    let completedIndex = -1;

    // Create a sorted array of entries that match our milestones
    const sortedMilestoneEntries = entries
      .filter((entry) => milestones.includes(entry.entry_type))
      .sort((a, b) => {
        // First sort by date (newest first)
        const dateA = a.entry_date ? new Date(a.entry_date).getTime() : 0;
        const dateB = b.entry_date ? new Date(b.entry_date).getTime() : 0;

        if (dateB !== dateA) {
          return dateB - dateA;
        }

        // If dates are the same, sort by milestone sequence
        const indexA = milestones.indexOf(a.entry_type);
        const indexB = milestones.indexOf(b.entry_type);

        return indexA - indexB; // Earlier in milestone sequence comes first
      });

    // Check which milestones have entries and find the furthest one in the sequence
    milestones.forEach((milestone, index) => {
      if (sortedMilestoneEntries.some((entry) => entry.entry_type === milestone)) {
        completedIndex = index;
      }
    });

    return completedIndex;
  };

  const completedIndex = getCompletedMilestoneIndex();
  const progress = emptyState ? 0 : (completedIndex + 1) / milestones.length;

  // Run animations when component mounts or progress changes
  useEffect(() => {
    Animated.parallel([
      Animated.timing(progressWidth, {
        toValue: progress,
        duration: 1200,
        useNativeDriver: false,
      }),
      Animated.timing(fadeIn, {
        toValue: 1,
        duration: 600,
        useNativeDriver: true,
      }),
      Animated.spring(scaleInOut, {
        toValue: 1,
        friction: 8,
        tension: 40,
        useNativeDriver: true,
      }),
    ]).start();
    // Animated values are stable refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress]);

  // Get the display date for a specific milestone if it exists
  const getMilestoneDate = (milestone: EntryType): string | null => {
    const entry = entries.find((e) => e.entry_type === milestone);
    return entry ? formatDisplayDate(entry.entry_date) : null;
  };

  // Get gradient colors for milestone
  const getGradientForMilestone = (
    milestone: EntryType,
    index: number
  ): readonly [string, string] => {
    const isCompleted = index <= completedIndex;
    return getMilestoneGradient(milestone, isCompleted);
  };

  // Add useCallback for the onAddEntry handler to prevent unnecessary re-renders
  const handleAddEntry = useCallback(
    (entryType: EntryType) => {
      if (onAddEntry) {
        onAddEntry(entryType);
      }
    },
    [onAddEntry]
  );

  // Add useCallback for the onEditEntry handler
  const handleEditEntry = useCallback(
    (entry: TimelineEntry) => {
      if (onEditEntry) {
        onEditEntry(entry);
      }
    },
    [onEditEntry]
  );

  // Any milestone without an entry can be added, in any order
  const shouldShowAddButton = (milestone: EntryType): boolean => {
    if (!onAddEntry || editMode) return false;
    return !hasEntry(milestone);
  };

  // One line describing the furthest step recorded. Wording avoids promising
  // what comes next: real files reach medicals, biometrics and background
  // checks in different orders.
  const getStatusMessage = (): string => {
    if (completedIndex === -1) {
      return t(
        entries.length > 0 ? 'progress.status.addSubmissionOrAor' : 'progress.status.addFirst'
      );
    }
    const messages: Partial<Record<EntryType, TextKey>> = {
      submission: 'progress.status.submission',
      aor: 'progress.status.aor',
      biometrics_request: 'progress.status.biometricsRequest',
      biometrics_complete: 'progress.status.biometricsComplete',
      medicals_complete: 'progress.status.medicalsComplete',
      background_complete: 'progress.status.backgroundComplete',
      p1: 'progress.status.p1',
      p2: 'progress.status.p2',
      ecopr: 'progress.status.ecopr',
      pr_card: 'progress.status.prCard',
    };
    const key = messages[milestones[completedIndex]];
    return key ? t(key) : '';
  };

  // Get a motivating message based on the completion percentage
  const getMotivationMessage = (): string => {
    if (progress === 0) return t('progress.motivation.start');
    if (progress <= 0.25) return t('progress.motivation.quarter');
    if (progress <= 0.5) return t('progress.motivation.half');
    if (progress <= 0.75) return t('progress.motivation.threeQuarters');
    if (progress < 1) return t('progress.motivation.almost');
    return t('progress.motivation.done');
  };

  // Keep the edit-button animations in step when edit mode ends without the toggle
  useEffect(() => {
    if (!editMode) {
      editButtonOpacity.setValue(0);
      editButtonScale.setValue(0);
      editToggleRotate.setValue(0);
    }
  }, [editMode, editButtonOpacity, editButtonScale, editToggleRotate]);

  // Toggle edit mode with animations
  const toggleEditMode = () => {
    const newEditMode = !editMode;
    setEditMode(newEditMode);

    // Animate the edit buttons
    Animated.parallel([
      Animated.timing(editButtonOpacity, {
        toValue: newEditMode ? 1 : 0,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.spring(editButtonScale, {
        toValue: newEditMode ? 1 : 0,
        friction: 8,
        tension: 40,
        useNativeDriver: true,
      }),
      Animated.timing(editToggleRotate, {
        toValue: newEditMode ? 1 : 0,
        duration: 300,
        useNativeDriver: true,
      }),
    ]).start();
  };

  // Rotation interpolation for the toggle button icon
  const rotateAnimation = editToggleRotate.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });

  // Check if a milestone entry exists and can be edited
  const canEditMilestone = (milestone: EntryType): boolean => {
    if (!onEditEntry) return false;
    return entries.some((entry) => entry.entry_type === milestone);
  };

  // Get entry for a milestone
  const getEntryForMilestone = (milestone: EntryType): TimelineEntry | undefined => {
    return entries.find((entry) => entry.entry_type === milestone);
  };

  return (
    <Animated.View style={[{ opacity: fadeIn, transform: [{ scale: scaleInOut }] }]}>
      <ThemedCard className="mb-5 bg-transparent">
        <View className="mb-3 flex-row items-center justify-between">
          <Text className="mr-2 flex-1 text-lg font-bold text-[#1e293b]">
            {t('progress.title')}
          </Text>
          <View className="shrink-0 flex-row items-center">
            <View className="rounded-2xl bg-maple-red px-3 py-1.5">
              <Text className="text-sm font-semibold text-white">
                {t('progress.step', {
                  current: Math.max(completedIndex + 1, 0),
                  total: milestones.length,
                })}
              </Text>
            </View>
          </View>
        </View>

        {/* Motivational message */}
        <Text className="mb-4 text-sm italic text-[#64748b]">{getMotivationMessage()}</Text>

        {/* Journey status */}
        <View className="mb-4 overflow-hidden rounded-2xl shadow-sm">
          <LinearGradient
            colors={
              completedIndex >= 0
                ? [
                    `${getGradientForMilestone(milestones[completedIndex], completedIndex)[0]}25`,
                    `${getGradientForMilestone(milestones[completedIndex], completedIndex)[1]}10`,
                  ]
                : ['rgba(255, 30, 56, 0.15)', 'rgba(255, 30, 56, 0.05)']
            }
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{
              paddingHorizontal: 16,
              paddingVertical: 14,
            }}>
            <Text className="text-center text-sm font-medium text-[#1e293b]">
              {getStatusMessage()}
            </Text>
          </LinearGradient>
        </View>

        {/* Milestone timeline with enhanced visuals - vertical layout */}
        <View className="mt-1">
          {displayMilestones.map((milestone, index) => {
            const sequenceIndex = milestones.indexOf(milestone);
            // Completed means the user recorded it, not that a later step exists
            const isCompleted = hasEntry(milestone);
            // The next core milestone after the furthest one recorded
            const isNextPending =
              !isCompleted && sequenceIndex !== -1 && sequenceIndex === completedIndex + 1;
            const isSkipped =
              !isCompleted && sequenceIndex !== -1 && sequenceIndex < completedIndex;
            const gradientColors = getMilestoneGradient(milestone, isCompleted);

            const milestoneDate = getMilestoneDate(milestone);

            // Get the entry for this milestone if it exists
            const entry = getEntryForMilestone(milestone);
            const entryDay = entry ? toDateOnly(entry.entry_date) : null;
            const daysAgo = entryDay ? daysSince(entryDay) : null;

            return (
              <View key={milestone} className="relative pb-0">
                {/* Connecting line to previous milestone */}
                {index > 0 && (
                  <View
                    className="absolute z-10 w-[2px] overflow-hidden"
                    style={{
                      top: -CONNECTOR_HEIGHT,
                      left: TIMELINE_LEFT_MARGIN + DOT_SIZE / 2 - CONNECTOR_WIDTH / 2,
                      height: CONNECTOR_HEIGHT * 1.65,
                      opacity: isCompleted ? 1 : 0.4,
                    }}>
                    <LinearGradient
                      colors={[index > 0 ? '#d1d5db' : '#d1d5db', gradientColors[0]]}
                      start={{ x: 0.5, y: 0 }}
                      end={{ x: 0.5, y: 1 }}
                      style={{ height: '100%', width: '100%' }}
                    />
                  </View>
                )}

                <View className="mb-2.5 flex-row items-center">
                  {/* Milestone circle with icon and gradient */}
                  <View
                    className={`z-10 ml-0 mr-2.5 mt-0 ${isCompleted || isNextPending ? 'opacity-100' : 'opacity-60'}`}>
                    <View className="overflow-hidden rounded-[18px]">
                      <LinearGradient
                        colors={gradientColors}
                        style={{
                          width: 36,
                          height: 36,
                          alignItems: 'center',
                          justifyContent: 'center',
                          shadowColor: '#000',
                          shadowOpacity: 0.2,
                          shadowOffset: { width: 0, height: 2 },
                          shadowRadius: 4,
                          elevation: 4,
                        }}>
                        <Ionicons name={ENTRY_TYPE_ICONS[milestone]} size={20} color="#FFFFFF" />
                      </LinearGradient>
                    </View>

                    {/* Checkmark badge for completed milestones - moved outside overflow container */}
                    {isCompleted && (
                      <View className="elevation-2 absolute -bottom-[3px] -right-[3px] h-4 w-4 items-center justify-center rounded-full bg-[#22c55e] shadow shadow-black/20">
                        <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                      </View>
                    )}
                  </View>

                  {/* Milestone content card - ensure background color is applied */}
                  <View
                    className={`elevation-2 flex-1 rounded-[14px] border border-[#f1f5f9] p-3 shadow ${isCompleted || isNextPending ? 'opacity-100' : 'opacity-100'}`}
                    style={{
                      // Opaque (the old `${color}10` blended over white): a translucent
                      // background let Android's elevation shadow show through the card
                      backgroundColor: isCompleted
                        ? tintOnWhite(gradientColors[0], 16 / 255)
                        : 'white',
                      shadowColor: isCompleted ? gradientColors[0] : '#000000',
                      shadowOpacity: isCompleted ? 0.15 : 0.05,
                      shadowOffset: { width: 0, height: 2 },
                      shadowRadius: 4,
                    }}>
                    <View className="flex-row items-center justify-between">
                      <View className="flex-1">
                        <Text
                          className={`text-sm ${isCompleted ? 'font-semibold text-[#1e293b]' : 'font-medium text-[#475569]'}`}>
                          {getMilestoneName(milestone)}
                        </Text>

                        {milestoneDate ? (
                          <Text className="mt-0.5 text-xs text-[#64748b]">{milestoneDate}</Text>
                        ) : (
                          <Text className="mt-0.5 text-xs text-[#64748b]">
                            {t(
                              isCompleted
                                ? 'progress.completed'
                                : isNextPending
                                  ? 'progress.nextStep'
                                  : isSkipped
                                    ? 'progress.notRecorded'
                                    : 'progress.pending'
                            )}
                          </Text>
                        )}

                        {durations[milestone] && (
                          <Text className="mt-0.5 text-xs font-medium text-[#475569]">
                            {tp('progress.daysAfter', durations[milestone]!.days, {
                              milestone: getMilestoneName(durations[milestone]!.after),
                            })}
                          </Text>
                        )}

                        {!!entry?.notes && (
                          <Text className="mt-1 text-xs text-[#64748b]" numberOfLines={3}>
                            {entry.notes}
                          </Text>
                        )}
                      </View>

                      {/* Days ago counter - only show for completed milestones with a date */}
                      {isCompleted && daysAgo !== null && !editMode && (
                        <View
                          className="min-w-[45px] items-center pl-2"
                          accessible
                          accessibilityLabel={tp('progress.daysAgo', daysAgo)}>
                          <Text className="text-lg font-bold leading-[20px] text-text-primary">
                            {formatNumber(daysAgo, getLanguage())}
                          </Text>
                          <Text className="text-[10px] leading-[12px] text-text-secondary">
                            {tp('progress.daysAgoLabel', daysAgo)}
                          </Text>
                        </View>
                      )}

                      {/* Edit button - only show in edit mode for completed milestones */}
                      {editMode && canEditMilestone(milestone) && entry && (
                        <Animated.View
                          style={{
                            opacity: editButtonOpacity,
                            transform: [{ scale: editButtonScale }],
                          }}>
                          <TouchableOpacity
                            onPress={() => handleEditEntry(entry)}
                            accessibilityRole="button"
                            accessibilityLabel={t('progress.editA11y', {
                              milestone: getMilestoneName(milestone),
                            })}
                            hitSlop={8}
                            className="elevation-1">
                            <View
                              className="flex-row items-center rounded-2xl border-[1px] border-maple-red bg-transparent px-3 py-1.5"
                              style={{
                                shadowColor: colors.maple.red,
                                shadowOpacity: 0.1,
                                shadowOffset: { width: 0, height: 1 },
                                shadowRadius: 2,
                                elevation: 1,
                              }}>
                              <Ionicons name="pencil-outline" size={16} color={colors.maple.red} />
                              <Text className="ml-1 text-sm font-medium text-maple-red">
                                {t('progress.edit')}
                              </Text>
                            </View>
                          </TouchableOpacity>
                        </Animated.View>
                      )}

                      {/* Add button: prominent for the next step, quiet for the rest */}
                      {shouldShowAddButton(milestone) && (
                        <TouchableOpacity
                          onPress={() => handleAddEntry(milestone)}
                          accessibilityRole="button"
                          accessibilityLabel={t('progress.addA11y', {
                            milestone: getMilestoneName(milestone),
                          })}
                          hitSlop={8}>
                          {isNextPending || (emptyState && index === 0) ? (
                            <View className="flex-row items-center rounded-2xl bg-maple-red px-3 py-2">
                              <Ionicons name="add-circle-outline" size={16} color="#FFFFFF" />
                              <Text className="ml-1 text-sm font-medium text-white">
                                {t('progress.add')}
                              </Text>
                            </View>
                          ) : (
                            <View className="flex-row items-center rounded-2xl border border-[#cbd5e1] bg-white px-3 py-2">
                              <Ionicons name="add" size={16} color="#475569" />
                              <Text className="ml-1 text-sm font-medium text-[#475569]">
                                {t('progress.add')}
                              </Text>
                            </View>
                          )}
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                </View>

                {/* Connecting line to next milestone */}
                {index < displayMilestones.length - 1 && (
                  <View
                    className="absolute z-10 w-[2px] overflow-hidden rounded-full"
                    style={{
                      top: DOT_SIZE + 10,
                      left: TIMELINE_LEFT_MARGIN + DOT_SIZE / 2 - CONNECTOR_WIDTH / 2,
                      height: CONNECTOR_HEIGHT / 2,
                      opacity: isCompleted ? 1 : 0.4,
                    }}>
                    <LinearGradient
                      colors={[gradientColors[1], '#d1d5db']}
                      start={{ x: 0.5, y: 0 }}
                      end={{ x: 0.5, y: 1 }}
                      style={{ height: '100%', width: '100%' }}
                    />
                  </View>
                )}
              </View>
            );
          })}
        </View>

        {/* Edit mode toggle button at the bottom - alternative way to toggle edit mode */}
        {entries.length > 0 && onEditEntry && (
          <TouchableOpacity
            onPress={toggleEditMode}
            accessibilityRole="button"
            className="mt-4 self-center">
            <View
              className={`flex-row items-center rounded-2xl border-[1.5px] border-maple-red ${editMode ? 'bg-maple-red/5' : 'bg-white'} px-4 py-2 shadow-sm`}
              style={{
                shadowColor: colors.maple.red,
                shadowOpacity: 0.1,
                shadowOffset: { width: 0, height: 1 },
                shadowRadius: 2,
                elevation: 1,
              }}>
              <Animated.View style={{ transform: [{ rotate: rotateAnimation }] }}>
                <Ionicons
                  name={editMode ? 'close-outline' : 'pencil-outline'}
                  size={18}
                  color={colors.maple.red}
                />
              </Animated.View>
              <Text className="ml-2 text-sm font-medium text-maple-red">
                {t(editMode ? 'progress.exitEditMode' : 'progress.editMilestones')}
              </Text>
            </View>
          </TouchableOpacity>
        )}
      </ThemedCard>
    </Animated.View>
  );
};
