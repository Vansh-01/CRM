import { useCallback, useEffect, useState } from 'react';
import { formatInr, formatIstDate, formatIstTime } from '../../lib/dates';
import { supabase } from '../../lib/supabase';
import type { Customer, Redemption, Visit } from '../../types/domain';
import { Alert, Badge, Button, LoadingState, Modal } from '../ui';

interface VisitHistoryModalProps {
  customer: Customer | null;
  onClose: () => void;
  onChanged: () => void;
}

/**
 * Owner-only visit history & void dialog.
 * Voided visits stay in the database with timestamp, actor, and reason.
 * Visits already consumed by a redeemed reward cannot be voided.
 */
export function VisitHistoryModal({ customer, onClose, onChanged }: VisitHistoryModalProps) {
  const [visits, setVisits] = useState<Visit[]>([]);
  const [redemptions, setRedemptions] = useState<Redemption[]>([]);
  const [consumedIds, setConsumedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voidingTargetId, setVoidingTargetId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [submittingVoid, setSubmittingVoid] = useState(false);

  const loadHistory = useCallback(async (targetCustomer: Customer) => {
    setLoading(true);
    setError(null);
    try {
      const [{ data: visitsData, error: vErr }, { data: redemptionsData, error: rErr }, { data: ledgerData, error: lErr }] =
        await Promise.all([
          supabase
            .from('visits')
            .select('id, cafe_id, customer_id, visited_at, visit_date_ist, bill_amount_inr, logged_by, voided_at, voided_by, void_reason')
            .eq('customer_id', targetCustomer.id)
            .order('visited_at', { ascending: false })
            .limit(30),
          supabase
            .from('redemptions')
            .select('id, cafe_id, customer_id, rule_id, reward_text_snapshot, visits_consumed, milestone_number, redeemed_by, redeemed_at')
            .eq('customer_id', targetCustomer.id)
            .order('redeemed_at', { ascending: false })
            .limit(20),
          supabase
            .from('redemption_visits')
            .select('visit_id')
            .eq('cafe_id', targetCustomer.cafe_id),
        ]);

      if (vErr) throw vErr;
      if (rErr) throw rErr;
      if (lErr) throw lErr;

      setVisits((visitsData ?? []) as Visit[]);
      setRedemptions((redemptionsData ?? []) as Redemption[]);
      setConsumedIds(new Set((ledgerData ?? []).map((row) => row.visit_id as string)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load visit history.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (customer) {
      void loadHistory(customer);
    } else {
      setVoidingTargetId(null);
      setVoidReason('');
      setError(null);
    }
  }, [customer, loadHistory]);

  const handleConfirmVoid = async (visitId: string) => {
    if (!customer) return;
    setSubmittingVoid(true);
    setError(null);
    try {
      const { error: rpcErr } = await supabase.rpc('void_visit', {
        p_visit_id: visitId,
        p_reason: voidReason.trim(),
      });
      if (rpcErr) throw rpcErr;
      setVoidingTargetId(null);
      setVoidReason('');
      await loadHistory(customer);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not void visit.');
    } finally {
      setSubmittingVoid(false);
    }
  };

  return (
    <Modal
      open={Boolean(customer)}
      title={customer ? `History — ${customer.name}` : 'Visit history'}
      onClose={onClose}
    >
      {loading ? (
        <LoadingState label="Loading history…" />
      ) : (
        <div className="space-y-4">
          {error && <Alert tone="error">{error}</Alert>}

          {redemptions.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-espresso-700">
                Rewards redeemed
              </h3>
              {redemptions.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-sage-600/25 bg-sage-100 px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-sage-600">{r.reward_text_snapshot}</p>
                    <p className="text-espresso-700">
                      {formatIstDate(r.redeemed_at)} • Used {r.visits_consumed} visits
                    </p>
                  </div>
                  <Badge tone="success">#{r.milestone_number}</Badge>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-espresso-700">
              Recent visits (record kept when voided)
            </h3>
            {visits.length === 0 ? (
              <p className="text-sm text-espresso-700">No visits logged yet.</p>
            ) : (
              visits.map((v) => {
                const isVoided = Boolean(v.voided_at);
                const isConsumed = consumedIds.has(v.id);
                const isConfirming = voidingTargetId === v.id;

                return (
                  <div
                    key={v.id}
                    className={`space-y-2 rounded-xl border px-3 py-2.5 text-sm ${
                      isVoided
                        ? 'border-terracotta-600/25 bg-terracotta-100/60'
                        : 'border-cream-300 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className={`font-medium ${isVoided ? 'text-terracotta-600 line-through' : 'text-espresso-900'}`}>
                          {formatIstDate(v.visited_at)} • {formatIstTime(v.visited_at)} IST
                        </p>
                        {v.bill_amount_inr !== null && (
                          <p className="text-xs text-espresso-700">Bill: {formatInr(v.bill_amount_inr)}</p>
                        )}
                        {isVoided && (
                          <p className="mt-0.5 text-xs text-terracotta-600">
                            Voided {v.void_reason ? `— ${v.void_reason}` : ''}
                          </p>
                        )}
                      </div>

                      {isVoided ? (
                        <Badge tone="danger">Voided</Badge>
                      ) : isConsumed ? (
                        <Badge tone="success">Redeemed</Badge>
                      ) : (
                        <Button
                          variant="ghost"
                          className="min-h-[36px] px-2.5 text-xs text-terracotta-600 hover:bg-terracotta-100"
                          onClick={() => {
                            setVoidingTargetId(isConfirming ? null : v.id);
                            setVoidReason('');
                          }}
                        >
                          Void
                        </Button>
                      )}
                    </div>

                    {isConfirming && (
                      <div className="space-y-2 border-t border-cream-300 pt-2">
                        <input
                          type="text"
                          maxLength={300}
                          placeholder="Reason (optional, e.g. wrong customer)"
                          value={voidReason}
                          onChange={(e) => setVoidReason(e.target.value)}
                          className="min-h-[40px] w-full rounded-lg border border-cream-300 bg-cream-50 px-3 text-sm text-espresso-900 focus:outline-none focus:ring-2 focus:ring-amber-roast"
                        />
                        <div className="flex gap-2">
                          <Button
                            variant="secondary"
                            fullWidth
                            onClick={() => setVoidingTargetId(null)}
                          >
                            Cancel
                          </Button>
                          <Button
                            variant="danger"
                            fullWidth
                            loading={submittingVoid}
                            onClick={() => void handleConfirmVoid(v.id)}
                          >
                            Confirm void
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
