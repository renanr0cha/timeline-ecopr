import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Alert,
  BackHandler,
  Image,
  Text,
  TextInput,
  TextInputInstance,
  TouchableOpacity,
  View,
} from 'react-native';

import { CodeInput } from '../components/code-input';
import { Disclaimer } from '../components/disclaimer';
import { ScreenContent } from '../components/screen-content';
import { DevMockSignIn } from '../dev/dev-tools';
import { t, TextKey } from '../i18n';
import { useLanguage } from '../i18n/language';
import { ApiError } from '../lib/api';
import { describeApiError } from '../lib/api-errors';
import {
  accountDeletedNotice,
  confirmPasswordReset,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  requestPasswordReset,
  signInWithEmail,
  signUpWithEmail,
} from '../lib/auth';
import {
  cleanCodeInput,
  CODE_VALID_MINUTES,
  shouldAutoSubmitCode,
} from '../lib/email-verification';
import { isApiConfigured } from '../lib/env';
import { loginBackTarget, LoginMode } from '../utils/back-navigation';

type Mode = LoginMode;

const APP_NAME = 'PR Timeline';
// The app icon's artwork (assets/source/icon.svg), not a separate logo
const APP_ICON = require('../../assets/icon.png');

const SUBTITLES: Record<Mode, TextKey> = {
  signin: 'login.subtitle.signin',
  signup: 'login.subtitle.signup',
  reset: 'login.subtitle.reset',
  'reset-confirm': 'login.subtitle.resetConfirm',
};

const BUTTON_LABELS: Record<Mode, TextKey> = {
  signin: 'login.button.signin',
  signup: 'login.button.signup',
  reset: 'login.button.reset',
  'reset-confirm': 'login.button.resetConfirm',
};

// tracking-[0px]: iOS can reuse a native field from the confirm-email screen's spaced code
// input; without an explicit value the email placeholder keeps that letter spacing.
const INPUT_CLASS =
  'mb-4 w-full rounded-[10px] border border-gray-200 bg-white p-[15px] text-base tracking-[0px]';

/** Wording for the errors users can act on, from the error's code */
const describeError = (error: unknown): string => {
  if (error instanceof ApiError && error.code === 'weak_password') {
    return t('login.error.weakPassword', { min: MIN_PASSWORD_LENGTH, max: MAX_PASSWORD_LENGTH });
  }
  return describeApiError(error);
};

const Link = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <TouchableOpacity onPress={onPress} accessibilityRole="button" hitSlop={12} className="py-2">
    <Text className="text-[15px] font-medium text-maple-red">{label}</Text>
  </TouchableOpacity>
);

/**
 * Sign in, sign up and password reset. On success the session store
 * updates and App.tsx switches to the main app.
 */
export default function LoginScreen() {
  useLanguage();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const submittingRef = useRef(false);
  const passwordRef = useRef<TextInputInstance>(null);
  // After account deletion: said once, on this screen only
  const [deletedNotice, setDeletedNotice] = useState(accountDeletedNotice.pending);

  useEffect(() => {
    if (!accountDeletedNotice.pending()) return;
    accountDeletedNotice.clear();
    AccessibilityInfo.announceForAccessibility(t('login.accountDeleted'));
  }, []);

  // Only state setters: stable, so the Back handler below can depend on it
  const switchMode = useCallback((next: Mode) => {
    setMode(next);
    setError(null);
    setDeletedNotice(false);
    setPassword('');
    setCode('');
  }, []);

  // Android Back: return to sign-in from the other modes (see loginBackTarget)
  useEffect(() => {
    const target = loginBackTarget(mode);
    if (!target) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      // A request in flight finishes on its own; leaving mid-request would
      // show its result (or error) on the wrong mode
      if (!submittingRef.current) switchMode(target);
      return true;
    });
    return () => subscription.remove();
  }, [mode, switchMode]);

  const handleSubmit = async () => {
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      setError(t('login.error.emailRequired'));
      return;
    }
    if (mode !== 'reset' && !password) {
      setError(t('login.error.passwordRequired'));
      return;
    }
    if ((mode === 'signup' || mode === 'reset-confirm') && password.length < MIN_PASSWORD_LENGTH) {
      setError(t('login.error.passwordTooShort', { min: MIN_PASSWORD_LENGTH }));
      return;
    }
    if (mode === 'reset-confirm' && !/^\d{6}$/.test(code.trim())) {
      setError(t('login.error.codeRequired'));
      return;
    }

    if ((mode === 'signup' || mode === 'reset-confirm') && password.length > MAX_PASSWORD_LENGTH) {
      setError(t('login.error.passwordTooLong', { max: MAX_PASSWORD_LENGTH }));
      return;
    }

    // Ignore a second tap while the first request is in flight
    if (submittingRef.current) return;
    submittingRef.current = true;

    try {
      setIsLoading(true);
      setError(null);
      setDeletedNotice(false);

      if (mode === 'signin') {
        await signInWithEmail(trimmedEmail, password);
      } else if (mode === 'signup') {
        await signUpWithEmail(trimmedEmail, password);
      } else if (mode === 'reset') {
        await requestPasswordReset(trimmedEmail);
        switchMode('reset-confirm');
        Alert.alert(
          t('login.resetSent.title'),
          t('login.resetSent.message', { minutes: CODE_VALID_MINUTES })
        );
      } else {
        await confirmPasswordReset(trimmedEmail, code.trim(), password);
      }
    } catch (err) {
      setError(describeError(err));
    } finally {
      submittingRef.current = false;
      setIsLoading(false);
    }
  };

  return (
    <ScreenContent scrollable>
      <View className="items-center px-2 py-12">
        <Image
          source={APP_ICON}
          accessible
          accessibilityRole="image"
          accessibilityLabel={t('login.logoA11y', { app: APP_NAME })}
          // Rounded like an app icon on the home screen
          className="mb-6 h-[88px] w-[88px] rounded-[20px]"
        />

        <Text className="mb-2 text-[28px] font-bold text-text-primary" accessibilityRole="header">
          {APP_NAME}
        </Text>
        <Text className="mb-8 text-center text-base text-text-secondary">{t(SUBTITLES[mode])}</Text>

        <View className="w-full max-w-[350px]">
          {deletedNotice && (
            <View className="mb-4 rounded-lg border-l-4 border-l-success bg-[rgba(46,133,64,0.08)] p-3">
              <Text className="text-sm text-text-primary">{t('login.accountDeleted')}</Text>
            </View>
          )}

          {!isApiConfigured && (
            <View className="mb-4 rounded-lg bg-amber-50 p-3">
              <Text className="text-sm text-amber-800">
                {__DEV__
                  ? 'DEV: EXPO_PUBLIC_API_URL is not set, so sign-in is unavailable. Use mock data below, or set it in .env and restart.'
                  : t('login.notConfigured')}
              </Text>
            </View>
          )}

          <TextInput
            placeholder={t('login.email')}
            accessibilityLabel={t('login.email')}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            // The account's username for iOS Password AutoFill. With
            // "emailAddress", iOS takes the nearest field above the new
            // password (the 6-digit code) as the username and suggests one there
            textContentType="username"
            editable={mode !== 'reset-confirm'}
            // On a small phone the keyboard covers the fields and button below
            returnKeyType={mode === 'reset' ? 'go' : 'next'}
            submitBehavior={mode === 'reset' ? 'blurAndSubmit' : 'submit'}
            onSubmitEditing={() =>
              mode === 'reset' ? handleSubmit() : passwordRef.current?.focus()
            }
            className={INPUT_CLASS}
            placeholderTextColor="#64748b"
          />

          {mode === 'reset-confirm' && (
            <CodeInput
              value={code}
              onChangeText={(text) => {
                const next = cleanCodeInput(text);
                setCode(next);
                // The number pad has no return key: the 6th digit moves on to
                // the new password, which has one
                if (shouldAutoSubmitCode(code, next)) passwordRef.current?.focus();
              }}
              className={INPUT_CLASS}
            />
          )}

          {mode !== 'reset' && (
            <TextInput
              // Remount per mode: iOS decides between "saved password" and
              // "suggest a strong password" when the field is created, and
              // keeps offering a strong password on sign-in otherwise
              key={mode}
              ref={passwordRef}
              placeholder={t(mode === 'reset-confirm' ? 'login.newPassword' : 'login.password')}
              accessibilityLabel={t(
                mode === 'reset-confirm' ? 'login.newPassword' : 'login.password'
              )}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              textContentType={mode === 'signin' ? 'password' : 'newPassword'}
              returnKeyType="go"
              onSubmitEditing={handleSubmit}
              className={INPUT_CLASS}
              placeholderTextColor="#64748b"
            />
          )}

          {error && (
            <View className="mb-4 rounded-lg border-l-4 border-l-status-error bg-[rgba(185,28,28,0.08)] p-3">
              <Text className="text-sm text-status-error" accessibilityLiveRegion="polite">
                {error}
              </Text>
            </View>
          )}

          <TouchableOpacity
            onPress={handleSubmit}
            disabled={isLoading || !isApiConfigured}
            accessibilityRole="button"
            accessibilityState={{ disabled: isLoading || !isApiConfigured, busy: isLoading }}
            className={`mb-4 min-h-[52px] w-full items-center justify-center rounded-[10px] bg-maple-red ${
              !isApiConfigured ? 'opacity-50' : ''
            }`}>
            <Text className="text-base font-semibold text-white">
              {isLoading ? t('common.pleaseWait') : t(BUTTON_LABELS[mode])}
            </Text>
          </TouchableOpacity>

          <View className="flex-row flex-wrap items-center justify-center">
            {mode === 'signin' ? (
              <>
                <Link label={t('login.link.createAccount')} onPress={() => switchMode('signup')} />
                <Text className="mx-3 text-text-secondary">•</Text>
                <Link label={t('login.link.forgotPassword')} onPress={() => switchMode('reset')} />
              </>
            ) : (
              <>
                {mode === 'reset-confirm' && (
                  <>
                    <Link label={t('common.sendNewCode')} onPress={() => switchMode('reset')} />
                    <Text className="mx-3 text-text-secondary">•</Text>
                  </>
                )}
                <Link label={t('login.link.backToSignIn')} onPress={() => switchMode('signin')} />
              </>
            )}
          </View>

          <DevMockSignIn />
        </View>

        <Disclaimer className="mt-10 w-full max-w-[350px]" />
      </View>
    </ScreenContent>
  );
}
