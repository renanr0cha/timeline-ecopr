import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Text, TouchableOpacity, View } from 'react-native';

import { ABOVE_TAB_BAR_EDGES, ScreenContent } from '../components/screen-content';
import { ThemedCard } from '../components/themed-card';
import {
  communityDataNotice,
  estimatesNotice,
  nonAffiliation,
  officialDataAttribution,
  officialSources,
} from '../constants/legal';
import { Language, t } from '../i18n';
import {
  LANGUAGE_PREFERENCES,
  languagePreference,
  LanguagePreference,
  useDeviceLanguage,
  useLanguage,
  useLanguagePreference,
} from '../i18n/language';
import { sessionStore } from '../lib/api';
import { deleteAccount, signOut } from '../lib/auth';
import { useEmailVerification } from '../lib/email-verification';
import { env, localizedSiteUrl } from '../lib/env';
import { logger } from '../lib/logger';
import { appVersionLine } from '../utils/app-version';

interface RowProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  destructive?: boolean;
  external?: boolean;
  disabled?: boolean;
}

const Row = ({ icon, label, onPress, destructive, external, disabled }: RowProps) => {
  const color = destructive ? '#B91C1C' : '#1A1D1F';
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={external ? 'link' : 'button'}
      accessibilityLabel={label}
      className={`min-h-[48px] flex-row items-center py-3 ${disabled ? 'opacity-50' : ''}`}>
      <Ionicons name={icon} size={20} color={color} />
      <Text className="ml-3 flex-1 text-base" style={{ color }}>
        {label}
      </Text>
      <Ionicons name={external ? 'open-outline' : 'chevron-forward'} size={16} color="#6C757D" />
    </TouchableOpacity>
  );
};

const openUrl = async (url: string) => {
  try {
    await Linking.openURL(url);
  } catch (error) {
    logger.error('Could not open link', { error });
    Alert.alert(t('settings.openFailed'), url);
  }
};

/** Each language's name in that language, as language pickers show them */
const LANGUAGE_NAMES: Record<Language, string> = { en: 'English', fr: 'Français' };

/** System / English / Français. Applied at once and saved on the device. */
const LanguagePicker = () => {
  const preference = useLanguagePreference();
  const device = useDeviceLanguage();
  const label = (option: LanguagePreference) =>
    option === 'system' ? t('settings.language.system') : LANGUAGE_NAMES[option];
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t('settings.language')}>
      {LANGUAGE_PREFERENCES.map((option, index) => {
        const selected = preference === option;
        const detail =
          option === 'system'
            ? t('settings.language.systemDetail', { language: LANGUAGE_NAMES[device] })
            : null;
        return (
          <TouchableOpacity
            key={option}
            onPress={() => void languagePreference.set(option)}
            accessibilityRole="radio"
            accessibilityState={{ selected, checked: selected }}
            accessibilityLabel={
              detail
                ? t('common.labelDescription', { label: label(option), description: detail })
                : label(option)
            }
            // Read "Français" with French pronunciation whatever the app's language
            accessibilityLanguage={option === 'system' ? undefined : option}
            className={`min-h-[48px] flex-row items-center py-2 ${
              index < LANGUAGE_PREFERENCES.length - 1 ? 'border-b border-frost' : ''
            }`}>
            <Ionicons
              name={selected ? 'radio-button-on' : 'radio-button-off'}
              size={22}
              color={selected ? '#D10024' : '#6C757D'}
            />
            <View className="ml-3 flex-1">
              <Text className={`text-base text-text-primary ${selected ? 'font-semibold' : ''}`}>
                {label(option)}
              </Text>
              {!!detail && <Text className="text-xs text-text-tertiary">{detail}</Text>}
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

/**
 * Settings: account actions, privacy, sources and the legal notices
 * the app stores require.
 */
export default function SettingsScreen() {
  const language = useLanguage();
  const email = sessionStore.get()?.user.email ?? null;
  const [deleting, setDeleting] = useState(false);
  const navigation = useNavigation<any>();
  const verification = useEmailVerification();

  const handleSignOut = () => {
    Alert.alert(t('settings.signOut'), t('settings.signOut.message'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('settings.signOut'),
        style: 'destructive',
        onPress: async () => {
          try {
            await signOut();
          } catch {
            Alert.alert(t('common.error'), t('settings.signOut.failed'));
          }
        },
      },
    ]);
  };

  const runDelete = async () => {
    try {
      setDeleting(true);
      await deleteAccount();
      // The auth listener in App.tsx returns the user to the login screen
    } catch {
      Alert.alert(t('settings.delete.failedTitle'), t('settings.delete.failedMessage'));
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteAccount = () => {
    Alert.alert(t('settings.delete.title'), t('settings.delete.message'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.continue'),
        style: 'destructive',
        onPress: () =>
          Alert.alert(t('settings.delete.confirmTitle'), t('settings.delete.confirmMessage'), [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('settings.delete.button'), style: 'destructive', onPress: runDelete },
          ]),
      },
    ]);
  };

  const version = appVersionLine();
  const sources = officialSources();
  // The website's French pages are under /fr
  const supportUrl = localizedSiteUrl(env.supportUrl, language);
  const privacyPolicyUrl = localizedSiteUrl(env.privacyPolicyUrl, language);

  return (
    <ScreenContent scrollable edges={ABOVE_TAB_BAR_EDGES}>
      <View className="py-6">
        <Text className="mb-4 text-2xl font-bold text-text-primary" accessibilityRole="header">
          {t('settings.title')}
        </Text>

        <ThemedCard className="mb-4">
          <Text className="mb-1 text-xs font-semibold uppercase text-text-tertiary">
            {t('settings.account')}
          </Text>
          {email && <Text className="mb-2 text-sm text-text-secondary">{email}</Text>}
          {verification.status === 'unverified' && (
            <>
              <Row
                icon="mail-unread-outline"
                label={t('common.confirmYourEmail')}
                onPress={() => navigation.navigate('ConfirmEmail')}
              />
              <View className="h-[1px] bg-frost" />
            </>
          )}
          <Row
            icon="document-text-outline"
            label={t('settings.applicationDetails')}
            onPress={() => navigation.navigate('ApplicationProfile')}
          />
          <View className="h-[1px] bg-frost" />
          <Row icon="log-out-outline" label={t('settings.signOut')} onPress={handleSignOut} />
          <View className="h-[1px] bg-frost" />
          {deleting ? (
            <View className="min-h-[48px] flex-row items-center py-3">
              <ActivityIndicator color="#B91C1C" />
              <Text className="ml-3 text-base text-[#B91C1C]">{t('settings.deleting')}</Text>
            </View>
          ) : (
            <Row
              icon="trash-outline"
              label={t('settings.deleteAccount')}
              onPress={handleDeleteAccount}
              destructive
            />
          )}
        </ThemedCard>

        <ThemedCard className="mb-4">
          <Text className="mb-1 text-xs font-semibold uppercase text-text-tertiary">
            {t('settings.language')}
          </Text>
          <LanguagePicker />
        </ThemedCard>

        <ThemedCard className="mb-4">
          <Text className="mb-1 text-xs font-semibold uppercase text-text-tertiary">
            {t('settings.help')}
          </Text>
          {!!supportUrl && (
            <>
              <Row
                icon="help-circle-outline"
                label={t('settings.support')}
                onPress={() => openUrl(supportUrl)}
                external
              />
              <View className="h-[1px] bg-frost" />
            </>
          )}
          {!!privacyPolicyUrl && (
            <>
              <Row
                icon="shield-checkmark-outline"
                label={t('settings.privacy')}
                onPress={() => openUrl(privacyPolicyUrl)}
                external
              />
              <View className="h-[1px] bg-frost" />
            </>
          )}
          {sources.map((source, index) => (
            <React.Fragment key={source.url}>
              <Row
                icon="link-outline"
                label={source.label}
                onPress={() => openUrl(source.url)}
                external
              />
              {index < sources.length - 1 && <View className="h-[1px] bg-frost" />}
            </React.Fragment>
          ))}
        </ThemedCard>

        <ThemedCard className="mb-4">
          <Text className="mb-2 text-xs font-semibold uppercase text-text-tertiary">
            {t('settings.about')}
          </Text>
          <Text className="mb-3 text-sm leading-5 text-text-secondary">{nonAffiliation()}</Text>
          <Text className="mb-3 text-sm leading-5 text-text-secondary">
            {officialDataAttribution()}
          </Text>
          <Text className="mb-3 text-sm leading-5 text-text-secondary">{estimatesNotice()}</Text>
          <Text className="mb-3 text-sm leading-5 text-text-secondary">
            {communityDataNotice()}
          </Text>
          <Text className="text-sm leading-5 text-text-secondary">
            {t('settings.notesWarning')}
          </Text>
        </ThemedCard>

        {!!version && <Text className="text-center text-xs text-text-tertiary">{version}</Text>}
      </View>
    </ScreenContent>
  );
}
