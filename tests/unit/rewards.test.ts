import { describe, expect, it } from 'vitest';
import { computeRewardProgress } from '../../src/lib/rewards';

describe('Reward progress calculation', () => {
  it('shows exact progress before unlocking', () => {
    expect(computeRewardProgress(0, 6)).toMatchObject({
      unlockedCount: 0,
      currentCycleVisits: 0,
      visitsToNext: 6,
      progressPercent: 0,
    });
    expect(computeRewardProgress(4, 6)).toMatchObject({
      unlockedCount: 0,
      currentCycleVisits: 4,
      visitsToNext: 2,
      progressPercent: 67,
    });
  });

  it('unlocks when available unused visits reach the requirement', () => {
    expect(computeRewardProgress(6, 6)).toMatchObject({
      unlockedCount: 1,
      progressPercent: 100,
    });
    expect(computeRewardProgress(13, 6)).toMatchObject({
      unlockedCount: 2,
      currentCycleVisits: 1,
      progressPercent: 100,
    });
  });

  it('uses only unconsumed visits so a lowered rule cannot double-count redeemed visits', () => {
    // 6 visits were already redeemed under a 6-visit rule; 2 new visits remain unused.
    // Rule changes to 4 visits -> only 2 available visits count -> NOT unlocked!
    expect(computeRewardProgress(2, 4)).toMatchObject({
      availableVisits: 2,
      unlockedCount: 0,
      currentCycleVisits: 2,
      visitsToNext: 2,
    });
  });
});
