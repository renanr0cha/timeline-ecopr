import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Text, TouchableOpacity, View } from 'react-native';

import { DateInput } from '../components/date-input';
import { ScreenContent } from '../components/screen-content';
import { ThemedButton } from '../components/themed-button';
import { ThemedCard } from '../components/themed-card';
import { programOptions, regionOptions } from '../constants/programs';
import { t } from '../i18n';
import { useLanguage } from '../i18n/language';
import { ApiError } from '../lib/api';
import {
  sharingNeedsConfirmation,
  sharingWaitsForConfirmation,
  useEmailVerification,
} from '../lib/email-verification';
import { logger } from '../lib/logger';
import { useDiscardGuard } from '../hooks/use-discard-guard';
import { applicationService } from '../services/application-service';
import { timelineService } from '../services/timeline-service';
import { Program, Region } from '../types';
import {
  ApplicationFormState,
  hasUnsavedChanges,
  initialSharingChoice,
  regionHint,
  sharingOptions,
  validateApplicationForm,
} from '../utils/application-form';
import { toDateOnly } from '../utils/dates';

/**
 * Application profile: program, region and the date IRCC received the
 * application. This picks which official estimate applies to the user.
 */
export default function ApplicationProfileScreen() {
  useLanguage();
  const navigation = useNavigation<any>();
  const verification = useEmailVerification();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [program, setProgram] = useState<Program | null>(null);
  // null until the user picks: for some programs it decides which IRCC
  // estimate is shown (separate Quebec figures), so it is never assumed
  const [region, setRegion] = useState<Region | null>(null);
  const [receivedDate, setReceivedDate] = useState('');
  // null until the user picks: a new profile has no default sharing choice
  const [statsOptIn, setStatsOptIn] = useState<boolean | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  // The form as loaded: leaving with other values asks before discarding them
  const [initial, setInitial] = useState<ApplicationFormState | null>(null);
  const savingRef = useRef(false);

  const load = useCallback(async (isActive: () => boolean) => {
    try {
      const existing = await applicationService.getMyApplication();
      if (!isActive()) return;

      if (existing) {
        const loaded: ApplicationFormState = {
          program: existing.program,
          region: existing.region,
          receivedDate: existing.application_received_date ?? '',
          // No explicit choice on record: show neither option, so the user chooses
          statsOptIn: initialSharingChoice(existing),
        };
        setProgram(loaded.program);
        setRegion(loaded.region);
        setReceivedDate(loaded.receivedDate);
        setStatsOptIn(loaded.statsOptIn);
        setInitial(loaded);
        return;
      }

      // A new profile starts empty (plus the suggested date, below)
      let suggested: string | null = null;

      // No profile yet: suggest the date from the timeline (AOR, else submission).
      // This is only a convenience, so a failure here still shows the form.
      try {
        const entries = await timelineService.getUserTimeline();
        if (!isActive()) return;
        const source =
          entries.find((e) => e.entry_type === 'aor') ??
          entries.find((e) => e.entry_type === 'submission');
        suggested = source ? toDateOnly(source.entry_date) : null;
        if (suggested) setReceivedDate(suggested);
      } catch (error) {
        logger.warn('Could not load timeline for date suggestion', { error });
      }
      if (!isActive()) return;
      setInitial({ program: null, region: null, receivedDate: suggested ?? '', statsOptIn: null });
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

  const unsaved = hasUnsavedChanges(initial, { program, region, receivedDate, statsOptIn });

  // Cancel, Android Back and (where the platform allows) swiping the form
  // away: ask before discarding unsaved changes
  const allowLeave = useDiscardGuard(unsaved, 'profile.discard.message');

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
      allowLeave();
      navigation.goBack();
    } catch (error) {
      Alert.alert(
        t('common.error'),
        // Development mock data: its own (English, developer-only) message
        error instanceof ApiError && error.code === 'mock_read_only'
          ? error.message
          : t('profile.saveFailed')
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
            {t('profile.loadFailed')}
          </Text>
          <Text className="mb-5 text-center text-sm text-text-secondary">
            {t('common.checkConnection')}
          </Text>
          <View className="flex-row gap-4">
            <ThemedButton variant="secondary" onPress={() => navigation.goBack()}>
              {t('common.close')}
            </ThemedButton>
            <ThemedButton
              variant="primary"
              onPress={() => {
                setLoading(true);
                setLoadFailed(false);
                load(() => true);
              }}>
              {t('common.tryAgain')}
            </ThemedButton>
          </View>
        </View>
      </ScreenContent>
    );
  }

  const programs = programOptions();
  const sharing = sharingOptions();
  const hint = regionHint(program, region);

  return (
    <ScreenContent scrollable>
      <View className="py-6">
        <Text className="mb-1 text-2xl font-bold text-text-primary" accessibilityRole="header">
          {t('profile.title')}
        </Text>
        <Text className="mb-5 text-sm leading-5 text-text-secondary">{t('profile.subtitle')}</Text>

        <ThemedCard className="mb-4">
          <Text className="mb-2 text-sm font-semibold text-text-primary">
            {t('profile.program')}
          </Text>
          <View accessibilityRole="radiogroup">
            {programs.map((option, index) => {
              const selected = program === option.value;
              return (
                <TouchableOpacity
                  key={option.value}
                  onPress={() => setProgram(option.value)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={
                    option.description
                      ? t('common.labelDescription', {
                          label: option.label,
                          description: option.description,
                        })
                      : option.label
                  }
                  className={`min-h-[48px] flex-row items-center py-2 ${
                    index < programs.length - 1 ? 'border-b border-frost' : ''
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
            {t('profile.region.title')}
          </Text>
          <View className="flex-row" accessibilityRole="radiogroup">
            {regionOptions().map((option) => {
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
          <Text className="mt-2 text-xs text-text-tertiary">{t('profile.region.note')}</Text>
          {!!hint && (
            <View className="mt-3 rounded-lg bg-amber-50 p-3" accessibilityLiveRegion="polite">
              <Text className="text-sm leading-5 text-amber-900">{t(hint)}</Text>
            </View>
          )}
        </ThemedCard>

        <ThemedCard className="mb-4">
          <Text className="mb-2 text-sm font-semibold text-text-primary">
            {t('profile.date.title')}
          </Text>
          <DateInput
            value={receivedDate}
            onChangeText={(text) => setReceivedDate(text)}
            placeholder={t('common.datePlaceholder')}
            placeholderTextColor="#6C757D"
            keyboardType="numeric"
            accessibilityLabel={t('profile.date.a11y')}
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
          <Text className="mt-2 text-xs text-text-tertiary">{t('profile.date.note')}</Text>
        </ThemedCard>

        <ThemedCard className="mb-6">
          <Text className="text-sm font-semibold text-text-primary">
            {t('profile.sharing.title')}
          </Text>
          <Text className="mb-1 mt-1 text-sm leading-5 text-text-secondary">
            {t('profile.sharing.question')}
          </Text>
          <Text className="mb-2 text-xs leading-4 text-text-tertiary">
            {t('profile.sharing.note')}
          </Text>
          <View accessibilityRole="radiogroup" accessibilityLabel={t('profile.sharing.question')}>
            {sharing.map((option, index) => {
              const selected = statsOptIn === option.value;
              return (
                <TouchableOpacity
                  key={String(option.value)}
                  onPress={() => setStatsOptIn(option.value)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, checked: selected }}
                  accessibilityLabel={t('common.labelDescription', {
                    label: option.label,
                    description: option.description,
                  })}
                  className={`min-h-[48px] flex-row items-center py-2 ${
                    index < sharing.length - 1 ? 'border-b border-frost' : ''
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
          {sharingWaitsForConfirmation(statsOptIn, verification.status) && (
            <View className="mt-3 rounded-lg bg-amber-50 p-3">
              <Text className="text-sm leading-5 text-amber-900">{sharingNeedsConfirmation()}</Text>
              <TouchableOpacity
                onPress={() => navigation.navigate('ConfirmEmail')}
                accessibilityRole="button"
                hitSlop={8}
                className="mt-1 self-start py-1">
                <Text className="text-sm font-semibold text-maple-red">
                  {t('common.confirmYourEmail')}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </ThemedCard>

        <View className="flex-row justify-end gap-4">
          <ThemedButton variant="secondary" onPress={() => navigation.goBack()}>
            {t('common.cancel')}
          </ThemedButton>
          <ThemedButton variant="primary" onPress={handleSave} loading={saving}>
            {t('common.save')}
          </ThemedButton>
        </View>
      </View>
    </ScreenContent>
  );
}
