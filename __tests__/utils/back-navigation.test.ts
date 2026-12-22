import { confirmEmailBackAction, loginBackTarget } from '../../src/utils/back-navigation';

describe('loginBackTarget', () => {
  it('returns to sign-in from every other mode', () => {
    expect(loginBackTarget('signup')).toBe('signin');
    expect(loginBackTarget('reset')).toBe('signin');
    expect(loginBackTarget('reset-confirm')).toBe('signin');
  });

  it('leaves Back to the system on sign-in', () => {
    expect(loginBackTarget('signin')).toBeNull();
  });
});

describe('confirmEmailBackAction', () => {
  it('opens the app when there is nothing to go back to (right after sign-up)', () => {
    expect(confirmEmailBackAction(false)).toBe('enterApp');
  });

  it('goes back as usual when opened from another screen', () => {
    expect(confirmEmailBackAction(true)).toBe('default');
  });
});
