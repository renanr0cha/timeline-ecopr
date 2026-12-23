import React, { isValidElement, ReactElement, ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text } from 'react-native';

import { ScreenContent } from '../../src/components/screen-content';

type Props = Record<string, any>;

/** Props of the first element of a type in what ScreenContent returns */
function propsOf(node: ReactNode, type: unknown): Props | null {
  for (const child of React.Children.toArray(node)) {
    if (!isValidElement(child)) continue;
    const element = child as ReactElement<Props>;
    if (element.type === type) return element.props;
    const found = propsOf(element.props.children, type);
    if (found) return found;
  }
  return null;
}

const render = (scrollable: boolean) =>
  // No hooks inside: the element tree can be read without a renderer
  ScreenContent({ scrollable, children: <Text>field</Text> }) as ReactNode;

describe('ScreenContent keyboard handling', () => {
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
  });

  it('leaves scrolling screens on iOS to the native scroll view, and only to it', () => {
    Platform.OS = 'ios';
    const tree = render(true);
    expect(propsOf(tree, ScrollView)?.automaticallyAdjustKeyboardInsets).toBe(true);
    // Both at once would leave a second keyboard-high gap
    expect(propsOf(tree, KeyboardAvoidingView)?.enabled).toBe(false);
  });

  it('pads for the keyboard on Android, where scroll views have no keyboard insets', () => {
    Platform.OS = 'android';
    const tree = render(true);
    expect(propsOf(tree, ScrollView)?.automaticallyAdjustKeyboardInsets).toBe(false);
    expect(propsOf(tree, KeyboardAvoidingView)).toMatchObject({
      enabled: true,
      behavior: 'padding',
    });
  });

  it('still pads screens that do not scroll on iOS', () => {
    Platform.OS = 'ios';
    expect(propsOf(render(false), KeyboardAvoidingView)?.enabled).toBe(true);
  });
});
