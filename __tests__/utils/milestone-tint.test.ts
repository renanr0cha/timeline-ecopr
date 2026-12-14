import { tintOnWhite } from '../../src/constants/milestone-utils';

describe('tintOnWhite', () => {
  it('returns white at alpha 0 and the colour itself at alpha 1', () => {
    expect(tintOnWhite('#e11e38', 0)).toBe('#ffffff');
    expect(tintOnWhite('#e11e38', 1)).toBe('#e11e38');
  });

  it('matches a #rrggbb10 background laid over white', () => {
    // 0x10 / 255 of #e11e38 over white, rounded per channel
    expect(tintOnWhite('#e11e38', 16 / 255)).toBe('#fdf1f3');
  });

  it('always returns an opaque 7-character colour', () => {
    expect(tintOnWhite('#000000', 0.5)).toMatch(/^#[0-9a-f]{6}$/);
  });
});
