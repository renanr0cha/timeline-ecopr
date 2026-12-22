/**
 * What Android's hardware Back button does on screens where the default
 * (leave the screen, or the app at the root) would be wrong.
 */

/** The sign-in screen's modes (src/screens/login-screen.tsx) */
export type LoginMode = 'signin' | 'signup' | 'reset' | 'reset-confirm';

/**
 * Where Back goes from each sign-in screen mode. The modes are states of one
 * screen, not navigator screens, so without this Back would leave the app
 * from "Create account" or "Forgot password". Every other mode returns to
 * sign-in (the reset-code step too; its "Send a new code" link returns to the
 * email step). Null on sign-in itself, where Back leaves the app as usual.
 */
export function loginBackTarget(mode: LoginMode): LoginMode | null {
  return mode === 'signin' ? null : 'signin';
}

/**
 * "Confirm your email" opened right after sign-up is the first screen of the
 * signed-in app, with nothing to go back to: Back then does what "Do this
 * later" does and opens the app ('enterApp'), rather than closing it. Opened
 * from Home or Settings, Back returns there as usual ('default'). Never signs
 * the user out.
 */
export function confirmEmailBackAction(canGoBack: boolean): 'default' | 'enterApp' {
  return canGoBack ? 'default' : 'enterApp';
}
