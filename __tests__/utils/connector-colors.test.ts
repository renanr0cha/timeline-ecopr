import {
  getConnectorColors,
  getMilestoneGradient,
  tintOnWhite,
} from '../../src/constants/milestone-utils';

describe('getConnectorColors', () => {
  it('runs from the colour of the upper icon, through grey, to that of the lower one', () => {
    expect(getConnectorColors('submission', true, 'aor', true)).toEqual([
      getMilestoneGradient('submission')[1],
      '#d1d5db',
      getMilestoneGradient('aor')[0],
    ]);
  });

  it('is already pale halfway to a pending milestone, so the halves meet without a step', () => {
    const [top, middle, bottom] = getConnectorColors('submission', true, 'aor', false);
    expect(top).toBe(getMilestoneGradient('submission')[1]);
    expect(middle).toBe(tintOnWhite('#d1d5db', 0.4));
    expect(bottom).toBe(tintOnWhite(getMilestoneGradient('aor', false)[0], 0.4));
  });

  it('is pale throughout between two pending milestones', () => {
    expect(getConnectorColors('p1', false, 'p2', false)).toEqual([
      tintOnWhite('#d1d5db', 0.4),
      tintOnWhite('#d1d5db', 0.4),
      tintOnWhite('#e5e7eb', 0.4),
    ]);
  });
});
