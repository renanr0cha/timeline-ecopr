import { useFocusEffect, useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  StyleProp,
  Text,
  TextStyle,
  TouchableOpacity,
  View,
} from 'react-native';

import { CodeInput } from '../components/code-input';
import { BELOW_HEADER_EDGES, ScreenContent } from '../components/screen-content';
import { ThemedButton } from '../components/themed-button';
import { t, tSplit } from '../i18n';
import { useLanguage } from '../i18n/language';
import { sessionStore } from '../lib/api';
import {
  cleanCodeInput,
  CODE_VALID_MINUTES,
  describeVerificationError,
  emailVerification,
  formatWait,
  hasRecentCode,
  isCompleteCode,
  resendWaitSeconds,
  shouldAutoSubmitCode,
  useEmailVerification,
} from '../lib/email-verification';
import { confirmEmailBackAction } from '../utils/back-navigation';

const INPUT_CLASS =
  'mb-4 w-full rounded-[10px] border border-gray-200 bg-white p-[15px] text-center text-xl tracking-[6px]';

/** The countdown's digits keep the same width, so the label does not jump each second */
const TABULAR: StyleProp<TextStyle> = { fontVariant: ['tabular-nums'] };

const Link = ({
  label,
  onPress,
  disabled,
  textStyle,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  textStyle?: StyleProp<TextStyle>;
}) => (
  <TouchableOpacity
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    accessibilityState={{ disabled: !!disabled }}
    hitSlop={8}
    className="py-2">
    <Text
      style={textStyle}
      className={`text-center text-[15px] font-medium ${disabled ? 'text-text-tertiary' : 'text-maple-red'}`}>
      {label}
    </Text>
  </TouchableOpacity>
);

/**
 * The current time, ticking once a second until `until` (ms since epoch), so
 * the resend countdown updates. `sync` sets it to now at once.
 */
function useClockUntil(until: number): [number, () => void] {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until <= Date.now()) return;
    const timer = setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= until) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [until]);
  return [now, () => setNow(Date.now())];
}

/**
 * "Confirm your email": enter the 6-digit code the server emailed at sign-up,
 * from Home's "Send me a code", or a new one sent from here. Shown once after sign-up, and from the Home notice and
 * Settings while the email is unconfirmed. Never required: "Do this later"
 * goes on into the app.
 */
export default function ConfirmEmailScreen() {
  useLanguage();
  const navigation = useNavigation<any>();
  const verification = useEmailVerification();
  const email = sessionStore.get()?.user.email ?? null;
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const busyRef = useRef(false);

  const [now, syncClock] = useClockUntil(verification.resendAvailableAt);
  const wait = resendWaitSeconds(verification.resendAvailableAt, now);

  // Shown after sign-up only once, even if the navigator is rebuilt
  useEffect(() => {
    emailVerification.clearSignupPrompt();
  }, []);

  /** Back to where the user came from, or into the app after sign-up. */
  const leave = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.reset({ index: 0, routes: [{ name: 'Main' }] });
  }, [navigation]);

  // Android Back right after sign-up (nothing to go back to): into the app,
  // like "Do this later", instead of closing it. Otherwise the navigator's
  // own Back handling applies.
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (confirmEmailBackAction(navigation.canGoBack()) === 'default') return false;
        leave();
        return true;
      });
      return () => subscription.remove();
    }, [navigation, leave])
  );

  const handleConfirm = async (typed: string = code) => {
    const entered = cleanCodeInput(typed);
    if (!isCompleteCode(entered)) {
      setError(t('confirm.error.codeRequired'));
      return;
    }
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      setConfirming(true);
      setError(null);
      // Success: the status turns 'verified' and the screen shows its done
      // state, the only confirmation (no alert on top of it)
      await emailVerification.confirm(entered);
    } catch (err) {
      setError(describeVerificationError(err, 'confirm'));
    } finally {
      busyRef.current = false;
      setConfirming(false);
    }
  };

  const handleResend = async () => {
    if (busyRef.current || wait > 0) return;
    busyRef.current = true;
    try {
      setSending(true);
      setError(null);
      await emailVerification.requestCode();
      syncClock();
      setCode('');
      Alert.alert(
        t('confirm.codeSent.title'),
        t('confirm.codeSent.message', {
          email: email ?? t('confirm.yourEmailAddress'),
          minutes: CODE_VALID_MINUTES,
        })
      );
    } catch (err) {
      syncClock();
      setError(describeVerificationError(err, 'request'));
    } finally {
      busyRef.current = false;
      setSending(false);
    }
  };

  // "We sent a code" only after this app had one sent (sign-up, Home's "Send
  // me a code", or "Send a new code" here). Accounts from before email
  // confirmation were never sent one.
  const codeSent = hasRecentCode(verification, now);
  const [introBefore, introAfter] = tSplit(
    codeSent ? 'confirm.intro' : 'confirm.introNoCode',
    'email',
    {
      minutes: CODE_VALID_MINUTES,
    }
  );

  if (verification.status === 'verified') {
    return (
      <ScreenContent edges={BELOW_HEADER_EDGES}>
        <View className="flex-1 items-center justify-center px-4">
          <Text
            className="mb-2 text-center text-xl font-bold text-text-primary"
            accessibilityRole="header">
            {t('confirm.done.title')}
          </Text>
          <Text className="mb-6 text-center text-sm text-text-secondary">
            {t('confirm.done.message')}
          </Text>
          <ThemedButton variant="primary" onPress={leave}>
            {t('common.continue')}
          </ThemedButton>
        </View>
      </ScreenContent>
    );
  }

  return (
    <ScreenContent scrollable edges={BELOW_HEADER_EDGES}>
      <View className="items-center px-2 py-8">
        <Text
          className="mb-2 text-center text-[26px] font-bold text-text-primary"
          accessibilityRole="header">
          {t('common.confirmYourEmail')}
        </Text>
        <Text className="mb-6 text-center text-base text-text-secondary">
          {introBefore}
          <Text className="font-semibold text-text-primary">
            {email ?? t('confirm.yourEmailAddress')}
          </Text>
          {introAfter}
        </Text>

        <View className="w-full max-w-[350px]">
          <CodeInput
            value={code}
            onChangeText={(text) => {
              const next = cleanCodeInput(text);
              setCode(next);
              // The number pad has no return key: the 6th digit (typed,
              // pasted or filled in by iOS) submits; busyRef blocks a second
              // request while one is in flight
              if (shouldAutoSubmitCode(code, next)) handleConfirm(next);
            }}
            // Room for a pasted "123 456"; the spaces are removed
            maxLength={12}
            autoFocus
            onSubmitEditing={() => handleConfirm()}
            className={INPUT_CLASS}
          />

          {error && (
            <View className="mb-4 rounded-lg border-l-4 border-l-status-error bg-[rgba(185,28,28,0.08)] p-3">
              <Text className="text-sm text-status-error" accessibilityLiveRegion="polite">
                {error}
              </Text>
            </View>
          )}

          <ThemedButton
            variant="primary"
            onPress={() => handleConfirm()}
            loading={confirming}
            disabled={sending}
            className="mb-4">
            {t('confirm.button')}
          </ThemedButton>

          {/* Stacked: side by side they wrapped in French around a bullet */}
          <View className="items-center">
            <Link
              label={
                sending
                  ? t('confirm.sending')
                  : wait > 0
                    ? t('confirm.resendIn', { wait: formatWait(wait) })
                    : t('common.sendNewCode')
              }
              onPress={handleResend}
              disabled={sending || confirming || wait > 0}
              textStyle={TABULAR}
            />
            <Link label={t('confirm.later')} onPress={leave} />
          </View>

          {/* About a code that was sent: nothing to look for otherwise */}
          {codeSent && (
            <Text className="mt-6 text-center text-xs leading-4 text-text-tertiary">
              {t('confirm.noEmail')}
            </Text>
          )}
          <Text
            className={`${codeSent ? 'mt-3' : 'mt-6'} text-center text-xs leading-4 text-text-tertiary`}>
            {t('confirm.why')}
          </Text>
        </View>
      </View>
    </ScreenContent>
  );
}
