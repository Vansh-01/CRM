import { Gift } from 'lucide-react';
import { computeRewardProgress } from '../../lib/rewards';
import type { RewardRule } from '../../types/domain';
import { Badge, Button } from '../ui';

interface RewardProgressBarProps {
  rule: RewardRule;
  availableVisits: number;
  redeemedCount: number;
  redeeming?: boolean;
  onRedeem: () => void;
}

export function RewardProgressBar({
  rule,
  availableVisits,
  redeemedCount,
  redeeming = false,
  onRedeem,
}: RewardProgressBarProps) {
  const progress = computeRewardProgress(availableVisits, rule.visits_required);

  return (
    <div className="space-y-2.5 rounded-xl border border-cream-300 bg-cream-100/80 p-3">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="flex items-center gap-1.5 font-semibold text-espresso-900">
          <Gift className="h-3.5 w-3.5 text-amber-roast" aria-hidden="true" />
          {rule.reward_text}
        </span>
        {progress.unlockedCount > 0 ? (
          <Badge tone="success">
            {progress.unlockedCount} ready
          </Badge>
        ) : (
          <span className="font-semibold text-espresso-700">
            {progress.currentCycleVisits} / {progress.visitsRequired}
          </span>
        )}
      </div>

      <div
        className="h-2.5 w-full overflow-hidden rounded-full bg-cream-300"
        role="progressbar"
        aria-valuenow={progress.progressPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Progress toward ${rule.reward_text}`}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            progress.unlockedCount > 0 ? 'bg-sage-600' : 'bg-amber-roast'
          }`}
          style={{ width: `${progress.progressPercent}%` }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-espresso-700">
        <span>
          {progress.unlockedCount > 0
            ? `${availableVisits} unused visits — ${rule.visits_required} will be redeemed.`
            : `${progress.visitsToNext} more ${progress.visitsToNext === 1 ? 'visit' : 'visits'} to unlock.`}
        </span>
        {redeemedCount > 0 && <span>{redeemedCount} redeemed</span>}
      </div>

      {progress.unlockedCount > 0 && (
        <Button variant="success" size="lg" fullWidth loading={redeeming} onClick={onRedeem}>
          <Gift className="h-4 w-4" aria-hidden="true" />
          Redeem reward ({rule.reward_text})
        </Button>
      )}
    </div>
  );
}
