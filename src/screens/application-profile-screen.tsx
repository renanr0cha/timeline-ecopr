import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Text, TouchableOpacity, View } from 'react-native';

import { DateInput } from '../components/date-input';
import { ScreenContent } from '../components/screen-content';
import { ThemedButton } from '../components/themed-button';
import { ThemedCard } from '../components/themed-card';
import { PROGRAM_OPTIONS, REGION_OPTIONS } from '../constants/programs';
import { ApiError } from '../lib/api';
import { logger } from '../lib/logger';
import { applicationService } from '../services/application-service';
import { timelineService } from '../services/timeline-service';
import { Program, Region } from '../types';
import {
  initialSharingChoice,
  SHARING_OPTIONS,
  validateApplicationForm,
} from '../utils/application-form';
import { toDateOnly } from '../utils/dates';

/**
 * Application profile: program, region and the date IRCC received the
 * application. This picks which official estimate applies to the user.
 */
export default function ApplicationProfileScreen() {
  const navigation = useNavigation();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [program, setProgram] = useState<Program | null>(null);
  const [region, setRegion] = useState<Region>('roc');
  const [receivedDate, setReceivedDate] = useState('');
  // null until the user picks: a new profile has no default sharing choice
  const [statsOptIn, setStatsOptIn] = useState<boolean | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const savingRef = useRef(false);

  const load = useCallback(async (isActive: () => boolean) => {
    try {
      const existing = await applicationService.getMyApplication();
      if (!isActive()) return;

      if (existing) {
        setProgram(existing.program);
        setRegion(existing.region);
        setReceivedDate(existing.application_received_date ?? '');
        // No explicit choice on record: show neither option, so the user chooses
        setStatsOptIn(initialSharingChoice(existing));
        return;
      }

      // No profile yet: suggest the date from the timeline (AOR, else submission).
      // This is only a convenience, so a failure here still shows the form.
      try {
        const entries = await timelineService.getUserTimeline();
        if (!isActive()) return;
        const source =
          entries.find((e) => e.entry_type === 'aor') ??
          entries.find((e) => e.entry_type === 'submission');
        const suggested = source ? toDateOnly(source.entry_date) : null;
        if (suggested) setReceivedDate(suggested);
      } catch (error) {
        logger.warn('Could not load timeline for date suggestion', { error });
      }
    } catch (error) {
      if (!isActive()) return;
      // Without the saved profile, saving this form would overwrite the user's
      // real program, date and sharing choice with defaults. Block it.
      logger.error('Error loading application profile', { error });
      setLoadFailed(true);
    } finally {
      if (isActive()) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    // Fetch on mount; every state update in `load` happens after an await
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load(() => active);
    return () => {
      active = false;
    };
  }, [load]);

  const handleSave = async () => {
    const checked = validateApplicationForm({ program, region, receivedDate, statsOptIn });
    if (!checked.ok) {
      Alert.alert(checked.title, checked.message);
      return;
    }

    // Ignore a second tap while the first save is in flight
    if (savingRef.current) return;
    savingRef.current = true;

    try {
      setSaving(true);
      await applicationService.saveMyApplication(checked.value);
      navigation.goBack();
    } catch (error) {
      Alert.alert(
        'Error',
        error instanceof ApiError && error.code === 'mock_read_only'
          ? error.message
          : 'There was a problem saving your application. Please try again.'
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <ScreenContent>
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#D10024" />
        </View>
      </ScreenContent>
    );
  }

  if (loadFailed) {
    return (
      <ScreenContent>
        <View className="flex-1 items-center justify-center px-4">
          <Text className="mb-1 text-base font-semibold text-text-primary">
            Couldn&apos;t load your application
          </Text>
          <Text className="mb-5 text-center text-sm text-text-secondary">
            Check your connection and try again.
          </Text>
          <View className="flex-row gap-4">
            <ThemedButton variant="secondary" onPress={() => navigation.goBack()}>
              Close
            </ThemedButton>
            <ThemedButton
              variant="primary"
              onPress={() => {
                setLoading(true);
                setLoadFailed(false);
                load(() => true);
              }}>
              Try again
            </ThemedButton>
          </View>
        </View>
      </ScreenContent>
    );
  }

  return (
    <ScreenContent scrollable>
      <View className="py-6">
        <Text className="mb-1 text-2xl font-bold text-text-primary" accessibilityRole="header">
          Your application
        </Text>
        <Text className="mb-5 text-sm leading-5 text-text-secondary">
          Used to show the official IRCC estimate for applications like yours.
        </Text>

        <ThemedCard className="mb-4">
          <Text className="mb-2 text-sm font-semibold text-text-primary">Program</Text>
          <View accessibilityRole="radiogroup">
            {PROGRAM_OPTIONS.map((option, index) => {
              const selected = program === option.value;
              return (
                <TouchableOpacity
                  key={option.value}
                  onPress={() => setProgram(option.value)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${option.label}${option.description ? `, ${option.description}` : ''}`}
                  className={`min-h-[48px] flex-row items-center py-2 ${
                    index < PROGRAM_OPTIONS.length - 1 ? 'border-b border-frost' : ''
                  }`}>
                  <Ionicons
                    name={selected ? 'radio-button-on' : 'radio-button-off'}
                    size={22}
                    color={selected ? '#D10024' : '#6C757D'}
                  />
                  <View className="ml-3 flex-1">
                    <Text
                      className={`text-base text-text-primary ${selected ? 'font-semibold' : ''}`}>
                      {option.label}
                    </Text>
                    {!!option.description && (
                      <Text className="text-xs text-text-tertiary">{option.description}</Text>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </ThemedCard>

        <ThemedCard className="mb-4">
          <Text className="mb-2 text-sm font-semibold text-text-primary">
            Where do you plan to live?
          </Text>
          <View className="flex-row" accessibilityRole="radiogroup">
            {REGION_OPTIONS.map((option) => {
              const selected = region === option.value;
              return (
                <TouchableOpacity
                  key={option.value}
                  onPress={() => setRegion(option.value)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  className={`mr-3 min-h-[44px] flex-row items-center rounded-full border px-4 ${
                    selected ? 'border-maple-red bg-maple-red' : 'border-frost bg-white'
                  }`}>
                  {selected && <Ionicons name="checkmark" size={16} color="#FFFFFF" />}
                  <Text
                    className={`text-sm font-medium ${selected ? 'ml-1 text-white' : 'text-text-primary'}`}>
                    {option.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text className="mt-2 text-xs text-text-tertiary">
            IRCC publishes separate estimates for Quebec for some programs.
          </Text>
        </ThemedCard>

        <ThemedCard className="mb-4">
          <Text className="mb-2 text-sm font-semibold text-text-primary">
            Date IRCC received your application
          </Text>
          <DateInput
            value={receivedDate}
            onChangeText={(text) => setReceivedDate(text)}
            placeholder="YYYY-MM-DD"
            placeholderTextColor="#6C757D"
            keyboardType="numeric"
            accessibilityLabel="Date IRCC received your application, year month day"
            style={{
              backgroundColor: '#FFFFFF',
              minHeight: 52,
              fontSize: 16,
              paddingHorizontal: 16,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: '#E0E0E0',
              color: '#1A1D1F',
            }}
          />
          <Text className="mt-2 text-xs text-text-tertiary">
            Usually the date on your acknowledgement of receipt (AOR). Optional, but needed for the
            estimate for your month.
          </Text>
        </ThemedCard>

        <ThemedCard className="mb-6">
          <Text className="text-sm font-semibold text-text-primary">Community statistics</Text>
          <Text className="mb-1 mt-1 text-sm leading-5 text-text-secondary">
            Include your milestone dates in community statistics?
          </Text>
          <Text className="mb-2 text-xs leading-4 text-text-tertiary">
            Only combined figures are shown, such as the typical number of days for a step, and only
            for groups of at least 5 people. Your notes and email are never shared. You can change
            this at any time.
          </Text>
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel="Include your milestone dates in community statistics?">
            {SHARING_OPTIONS.map((option, index) => {
              const selected = statsOptIn === option.value;
              return (
                <TouchableOpacity
                  key={String(option.value)}
                  onPress={() => setStatsOptIn(option.value)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, checked: selected }}
                  accessibilityLabel={`${option.label}, ${option.description}`}
                  className={`min-h-[48px] flex-row items-center py-2 ${
                    index < SHARING_OPTIONS.length - 1 ? 'border-b border-frost' : ''
                  }`}>
                  <Ionicons
                    name={selected ? 'radio-button-on' : 'radio-button-off'}
                    size={22}
                    color={selected ? '#D10024' : '#6C757D'}
                  />
                  <View className="ml-3 flex-1">
                    <Text
                      className={`text-base text-text-primary ${selected ? 'font-semibold' : ''}`}>
                      {option.label}
                    </Text>
                    <Text className="text-xs text-text-tertiary">{option.description}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </ThemedCard>

        <View className="flex-row justify-end gap-4">
          <ThemedButton variant="secondary" onPress={() => navigation.goBack()}>
            Cancel
          </ThemedButton>
          <ThemedButton variant="primary" onPress={handleSave} loading={saving}>
            Save
          </ThemedButton>
        </View>
      </View>
    </ScreenContent>
  );
}
