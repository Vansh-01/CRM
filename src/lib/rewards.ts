export interface RewardProgress {
  visitsRequired: number;
  availableVisits: number;
  unlockedCount: number;
  currentCycleVisits: number;
  visitsToNext: number;
  progressPercent: number;
}

/**
 * Computes reward progress purely from UNCONSUMED (available) non-voided visits.
 * Already-redeemed visits are locked in `redemption_visits`, so changing
 * `visitsRequired` never lets past redemptions earn again.
 */
export function computeRewardProgress(
  availableVisits: number,
  visitsRequired: number
): RewardProgress {
  const safeAvailable = Math.max(0, Math.floor(availableVisits));
  const safeRequired = Math.max(1, Math.floor(visitsRequired));
  const unlockedCount = Math.floor(safeAvailable / safeRequired);
  const currentCycleVisits = safeAvailable % safeRequired;
  const visitsToNext = safeRequired - currentCycleVisits;
  const progressPercent =
    unlockedCount > 0 ? 100 : Math.min(100, Math.round((currentCycleVisits / safeRequired) * 100));

  return {
    visitsRequired: safeRequired,
    availableVisits: safeAvailable,
    unlockedCount,
    currentCycleVisits,
    visitsToNext,
    progressPercent,
  };
}
