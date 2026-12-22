import { useNavigation, usePreventRemove } from '@react-navigation/native';
import { useCallback, useRef } from 'react';
import { Alert } from 'react-native';

import { t, TextKey } from '../i18n';

/**
 * Asks before a form with unsaved changes is closed: Cancel (goBack), Android
 * Back and, where the platform allows, swiping the screen away. "Keep
 * editing" stays; "Discard" leaves. No prompt while `unsaved` is false.
 *
 * Returns `allowLeave`: call it right before leaving on purpose (after a save
 * or a delete), so that leaving is not mistaken for discarding.
 */
export function useDiscardGuard(unsaved: boolean, message: TextKey): () => void {
  const navigation = useNavigation();
  const leavingRef = useRef(false);

  usePreventRemove(unsaved, ({ data }) => {
    if (leavingRef.current) {
      navigation.dispatch(data.action);
      return;
    }
    Alert.alert(t('discard.title'), t(message), [
      { text: t('discard.keep'), style: 'cancel' },
      {
        text: t('discard.discard'),
        style: 'destructive',
        onPress: () => navigation.dispatch(data.action),
      },
    ]);
  });

  return useCallback(() => {
    leavingRef.current = true;
  }, []);
}
