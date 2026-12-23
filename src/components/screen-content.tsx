import React, { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Edge, SafeAreaView } from 'react-native-safe-area-context';

interface ScreenContentProps {
  children: ReactNode;
  scrollable?: boolean;
  padded?: boolean;
  gradient?: boolean;
  noSafeArea?: boolean;
  /**
   * Safe-area edges to pad (default: all). A navigation header already clears
   * the status bar, and the tab bar the home indicator: padding those edges
   * again leaves an empty strip.
   */
  edges?: Edge[];
}

/** For screens under a navigation header */
export const BELOW_HEADER_EDGES: Edge[] = ['right', 'bottom', 'left'];
/** For screens above the bottom tab bar */
export const ABOVE_TAB_BAR_EDGES: Edge[] = ['top', 'right', 'left'];

/**
 * Wrapper component for screen content with consistent styling.
 * Handles safe areas on both platforms and keeps inputs clear of the keyboard.
 * Screens with inputs should be `scrollable`: only a scroll view can bring a
 * covered field back into view.
 */
export const ScreenContent: React.FC<ScreenContentProps> = ({
  children,
  scrollable = false,
  padded = true,
  gradient = true,
  noSafeArea = false,
  edges,
}) => {
  // Typed loosely: View ignores `edges`
  const Container: React.ElementType = noSafeArea ? View : SafeAreaView;
  const paddingClass = padded ? 'px-4' : '';
  // KeyboardAvoidingView compares its position in its parent with the
  // keyboard's position on the screen, so in a sheet or under a header it falls
  // short by the height above it. On iOS the scroll view does it natively, from
  // its real place on screen, and scrolls to the focused field.
  const nativeKeyboardInsets = Platform.OS === 'ios' && scrollable;

  return (
    <View style={{ flex: 1, backgroundColor: gradient ? '#f8f9fa' : '#ffffff' }}>
      <Container style={{ flex: 1 }} edges={edges}>
        {/* Android too: edge-to-edge windows no longer resize for the keyboard */}
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior="padding"
          enabled={!nativeKeyboardInsets}>
          {scrollable ? (
            <ScrollView
              className={`flex-1 ${paddingClass}`}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets={nativeKeyboardInsets}
              contentContainerStyle={padded ? { paddingBottom: 20 } : undefined}>
              {children}
            </ScrollView>
          ) : (
            <View className={`flex-1 ${paddingClass}`}>{children}</View>
          )}
        </KeyboardAvoidingView>
      </Container>
    </View>
  );
};
