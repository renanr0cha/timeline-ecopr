import React from 'react';
import { Text, View } from 'react-native';

import { ESTIMATES_NOTICE, NON_AFFILIATION } from '../constants/legal';

interface DisclaimerProps {
  /** Also show the "estimates are not guarantees" notice */
  withEstimatesNotice?: boolean;
  className?: string;
}

/**
 * Non-affiliation notice required wherever the app presents
 * immigration information.
 */
export function Disclaimer({ withEstimatesNotice = false, className = '' }: DisclaimerProps) {
  return (
    <View className={className} accessibilityRole="text">
      <Text className="text-center text-xs leading-4 text-text-tertiary">{NON_AFFILIATION}</Text>
      {withEstimatesNotice && (
        <Text className="mt-2 text-center text-xs leading-4 text-text-tertiary">
          {ESTIMATES_NOTICE}
        </Text>
      )}
    </View>
  );
}
