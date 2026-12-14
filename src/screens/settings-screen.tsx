import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Text, TouchableOpacity, View } from 'react-native';

import { ScreenContent } from '../components/screen-content';
import { ThemedCard } from '../components/themed-card';
import {
  COMMUNITY_DATA_NOTICE,
  ESTIMATES_NOTICE,
  NON_AFFILIATION,
  OFFICIAL_DATA_ATTRIBUTION,
  OFFICIAL_SOURCES,
} from '../constants/legal';
import { sessionStore } from '../lib/api';
import { deleteAccount, signOut } from '../lib/auth';
import { env } from '../lib/env';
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
    Alert.alert('Could not open link', url);
  }
};

/**
 * Settings: account actions, privacy, sources and the legal notices
 * the app stores require.
 */
export default function SettingsScreen() {
  const email = sessionStore.get()?.user.email ?? null;
  const [deleting, setDeleting] = useState(false);
  const navigation = useNavigation<any>();

  const handleSignOut = () => {
    Alert.alert('Sign out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          try {
            await signOut();
          } catch {
            Alert.alert('Error', 'Failed to sign out. Please try again.');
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
      Alert.alert(
        'Could not delete account',
        'Something went wrong and your account was not deleted. Please try again.'
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete account?',
      'This permanently deletes your account, your timeline and your notes. Your dates are also removed from community statistics. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          style: 'destructive',
          onPress: () =>
            Alert.alert('Are you sure?', 'Your account and all your data will be deleted now.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete my account', style: 'destructive', onPress: runDelete },
            ]),
        },
      ]
    );
  };

  const version = appVersionLine();

  return (
    <ScreenContent scrollable>
      <View className="py-6">
        <Text className="mb-4 text-2xl font-bold text-text-primary" accessibilityRole="header">
          Settings
        </Text>

        <ThemedCard className="mb-4">
          <Text className="mb-1 text-xs font-semibold uppercase text-text-tertiary">Account</Text>
          {email && <Text className="mb-2 text-sm text-text-secondary">{email}</Text>}
          <Row
            icon="document-text-outline"
            label="Application details"
            onPress={() => navigation.navigate('ApplicationProfile')}
          />
          <View className="h-[1px] bg-frost" />
          <Row icon="log-out-outline" label="Sign out" onPress={handleSignOut} />
          <View className="h-[1px] bg-frost" />
          {deleting ? (
            <View className="min-h-[48px] flex-row items-center py-3">
              <ActivityIndicator color="#B91C1C" />
              <Text className="ml-3 text-base text-[#B91C1C]">Deleting your account…</Text>
            </View>
          ) : (
            <Row
              icon="trash-outline"
              label="Delete account and data"
              onPress={handleDeleteAccount}
              destructive
            />
          )}
        </ThemedCard>

        <ThemedCard className="mb-4">
          <Text className="mb-1 text-xs font-semibold uppercase text-text-tertiary">
            Help, privacy and sources
          </Text>
          {!!env.supportUrl && (
            <>
              <Row
                icon="help-circle-outline"
                label="Help and support"
                onPress={() => openUrl(env.supportUrl)}
                external
              />
              <View className="h-[1px] bg-frost" />
            </>
          )}
          {!!env.privacyPolicyUrl && (
            <>
              <Row
                icon="shield-checkmark-outline"
                label="Privacy policy"
                onPress={() => openUrl(env.privacyPolicyUrl)}
                external
              />
              <View className="h-[1px] bg-frost" />
            </>
          )}
          {OFFICIAL_SOURCES.map((source, index) => (
            <React.Fragment key={source.url}>
              <Row
                icon="link-outline"
                label={source.label}
                onPress={() => openUrl(source.url)}
                external
              />
              {index < OFFICIAL_SOURCES.length - 1 && <View className="h-[1px] bg-frost" />}
            </React.Fragment>
          ))}
        </ThemedCard>

        <ThemedCard className="mb-4">
          <Text className="mb-2 text-xs font-semibold uppercase text-text-tertiary">About</Text>
          <Text className="mb-3 text-sm leading-5 text-text-secondary">{NON_AFFILIATION}</Text>
          <Text className="mb-3 text-sm leading-5 text-text-secondary">
            {OFFICIAL_DATA_ATTRIBUTION}
          </Text>
          <Text className="mb-3 text-sm leading-5 text-text-secondary">{ESTIMATES_NOTICE}</Text>
          <Text className="mb-3 text-sm leading-5 text-text-secondary">
            {COMMUNITY_DATA_NOTICE}
          </Text>
          <Text className="text-sm leading-5 text-text-secondary">
            Do not enter application numbers, UCI numbers or other identifying details in notes.
          </Text>
        </ThemedCard>

        {!!version && <Text className="text-center text-xs text-text-tertiary">{version}</Text>}
      </View>
    </ScreenContent>
  );
}
