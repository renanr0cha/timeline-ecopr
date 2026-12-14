import React from 'react';
import { Text, View } from 'react-native';

import { estimatesNotice, nonAffiliation } from '../constants/legal';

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
      <Text className="text-center text-xs leading-4 text-text-tertiary">{nonAffiliation()}</Text>
      {withEstimatesNotice && (
        <Text className="mt-2 text-center text-xs leading-4 text-text-tertiary">
          {estimatesNotice()}
        </Text>
      )}
    </View>
  );
}
