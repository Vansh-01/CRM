import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Cake, CheckCircle2, Tag } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { formatInr, formatIstDate, formatIstTime, MONTHS } from '../lib/dates';
import { formatIndianPhone } from '../lib/phone';
import { parseTagsInput } from '../lib/segments';
import { supabase } from '../lib/supabase';
import type {
  ConsentRecord,
  Customer,
  CustomerRewardStats,
  LogVisitResult,
  RedeemRewardResult,
  Redemption,
  RewardRule,
  Visit,
} from '../types/domain';
import { RewardProgressBar } from '../components/rewards/RewardProgressBar';
import { Alert, Badge, Button, Card, LoadingState } from '../components/ui';

export function CustomerProfilePage() {
  const { id = '' } = useParams();
  const { role } = useAuth();
  const isOwner = role === 'owner';

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [consents, setConsents] = useState<ConsentRecord[]>([]);
  const [redemptions, setRedemptions] = useState<Redemption[]>([]);
  const [consumedIds, setConsumedIds] = useState<Set<string>>(new Set());
  const [activeRule, setActiveRule] = useState<RewardRule | null>(null);
  const [stats, setStats] = useState<CustomerRewardStats | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'warning'; text: string } | null>(null);

  // Owner-only CRM notes & tags
  const [tagsInput, setTagsInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [savingCrm, setSavingCrm] = useState(false);

  // Action states
  const [loggingVisit, setLoggingVisit] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [voidingId, setVoidingId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [submittingVoid, setSubmittingVoid] = useState(false);
  const [optingOut, setOptingOut] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const { data: custData, error: custErr } = await supabase
        .from('customers')
        .select('id, cafe_id, name, phone, birth_day, birth_month, tags, notes, created_at, updated_at')
        .eq('id', id)
        .maybeSingle();

      if (custErr) throw custErr;
      if (!custData) {
        setCustomer(null);
        setLoading(false);
        return;
      }

      const cust = custData as Customer;
      setCustomer(cust);
      setTagsInput(cust.tags.join(', '));
      setNotesInput(cust.notes);

      const [visitsRes, consentsRes, redemptionsRes, ledgerRes, ruleRes, statsRes] =
        await Promise.all([
          supabase
            .from('visits')
            .select('id, cafe_id, customer_id, visited_at, visit_date_ist, bill_amount_inr, logged_by, voided_at, voided_by, void_reason')
            .eq('customer_id', cust.id)
            .order('visited_at', { ascending: false })
            .limit(100),
          supabase
            .from('consents')
            .select('id, cafe_id, customer_id, marketing_opt_in, source, recorded_by, recorded_at')
            .eq('customer_id', cust.id)
            .order('recorded_at', { ascending: false }),
          supabase
            .from('redemptions')
            .select('id, cafe_id, customer_id, rule_id, reward_text_snapshot, visits_consumed, milestone_number, redeemed_by, redeemed_at')
            .eq('customer_id', cust.id)
            .order('redeemed_at', { ascending: false }),
          supabase
            .from('redemption_visits')
            .select('visit_id')
            .eq('cafe_id', cust.cafe_id),
          supabase
            .from('reward_rules')
            .select('id, cafe_id, visits_required, reward_text, active, created_at, updated_at')
            .eq('active', true)
            .maybeSingle(),
          supabase.rpc('get_customer_reward_stats', {
            p_customer_ids: [cust.id],
          }),
        ]);

      if (visitsRes.error) throw visitsRes.error;
      if (consentsRes.error) throw consentsRes.error;
      if (redemptionsRes.error) throw redemptionsRes.error;
      if (ledgerRes.error) throw ledgerRes.error;
      if (ruleRes.error) throw ruleRes.error;
      if (statsRes.error) throw statsRes.error;

      setVisits((visitsRes.data ?? []) as Visit[]);
      setConsents((consentsRes.data ?? []) as ConsentRecord[]);
      setRedemptions((redemptionsRes.data ?? []) as Redemption[]);
      setConsumedIds(new Set((ledgerRes.data ?? []).map((r) => r.visit_id as string)));
      setActiveRule((ruleRes.data as RewardRule | null) ?? null);
      const statsList = (statsRes.data ?? []) as CustomerRewardStats[];
      setStats(statsList[0] ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load customer profile.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handleLogVisit = async () => {
    if (!customer) return;
    setLoggingVisit(true);
    setError(null);
    setFeedback(null);
    try {
      const { data, error: rpcErr } = await supabase.rpc('log_visit', {
        p_customer_id: customer.id,
      });
      if (rpcErr) throw rpcErr;
      const result = data as LogVisitResult;
      setFeedback(
        result.status === 'already_counted'
          ? { tone: 'warning', text: 'Already counted today (IST). Only 1 visit counts per day.' }
          : { tone: 'success', text: 'Visit logged!' }
      );
      await loadProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log visit.');
    } finally {
      setLoggingVisit(false);
    }
  };

  const handleRedeem = async () => {
    if (!customer || !activeRule) return;
    setRedeeming(true);
    setError(null);
    setFeedback(null);
    try {
      const { data, error: rpcErr } = await supabase.rpc('redeem_reward', {
        p_customer_id: customer.id,
        p_rule_id: activeRule.id,
      });
      if (rpcErr) throw rpcErr;
      const result = data as RedeemRewardResult;
      setFeedback(
        result.status === 'redeemed' && result.redemption
          ? { tone: 'success', text: `Redeemed "${result.redemption.reward_text_snapshot}"!` }
          : { tone: 'warning', text: 'Not enough unused visits to redeem yet.' }
      );
      await loadProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not redeem reward.');
    } finally {
      setRedeeming(false);
    }
  };

  const handleSaveCrm = async (e: FormEvent) => {
    e.preventDefault();
    if (!customer || !isOwner) return;
    setSavingCrm(true);
    setError(null);
    setFeedback(null);
    try {
      const parsedTags = parseTagsInput(tagsInput);
      const { error: updateErr } = await supabase
        .from('customers')
        .update({
          tags: parsedTags,
          notes: notesInput.trim(),
        })
        .eq('id', customer.id);
      if (updateErr) throw updateErr;
      setFeedback({ tone: 'success', text: 'Notes and tags saved.' });
      await loadProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save notes and tags.');
    } finally {
      setSavingCrm(false);
    }
  };

  const handleConfirmVoid = async (visitId: string) => {
    setSubmittingVoid(true);
    setError(null);
    try {
      const { error: rpcErr } = await supabase.rpc('void_visit', {
        p_visit_id: visitId,
        p_reason: voidReason.trim(),
      });
      if (rpcErr) throw rpcErr;
      setVoidingId(null);
      setVoidReason('');
      setFeedback({ tone: 'success', text: 'Visit voided (audit record kept).' });
      await loadProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not void visit.');
    } finally {
      setSubmittingVoid(false);
    }
  };

  const handleRecordOptOut = async () => {
    if (!customer || !isOwner) return;
    setOptingOut(true);
    setError(null);
    setFeedback(null);
    try {
      const { error: rpcErr } = await supabase.rpc('record_opt_out', {
        p_customer_id: customer.id,
      });
      if (rpcErr) throw rpcErr;
      setFeedback({ tone: 'warning', text: 'Marketing opt-out recorded.' });
      await loadProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record opt-out.');
    } finally {
      setOptingOut(false);
    }
  };

  if (loading) return <LoadingState label="Loading customer profile…" />;

  if (!customer) {
    return (
      <div className="space-y-4">
        <Link to="/customers" className="inline-flex items-center gap-1.5 text-sm font-medium text-espresso-700 hover:text-espresso-900">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to customers
        </Link>
        <Alert tone="error">Customer not found or you do not have access.</Alert>
      </div>
    );
  }

  const latestConsent = consents[0] ?? null;
  const monthLabel = customer.birth_month ? MONTHS[customer.birth_month - 1]?.label : null;

  return (
    <div className="space-y-5">
      <Link
        to="/customers"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-espresso-700 hover:text-espresso-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to customers
      </Link>

      {feedback && <Alert tone={feedback.tone}>{feedback.text}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}

      {/* Header & quick actions */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h1 className="text-2xl font-bold text-espresso-900">{customer.name}</h1>
            <p className="text-base font-medium text-espresso-700">
              {formatIndianPhone(customer.phone)}
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-espresso-700">
              <span>Joined {formatIstDate(customer.created_at)}</span>
              {customer.birth_day && monthLabel && (
                <span className="inline-flex items-center gap-1">
                  <Cake className="h-3.5 w-3.5 text-amber-roast" aria-hidden="true" />
                  {customer.birth_day} {monthLabel}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col items-end gap-1.5">
            <Badge tone="neutral">{stats?.total_visits ?? 0} visits</Badge>
            <Badge tone={latestConsent?.marketing_opt_in ? 'success' : 'neutral'}>
              {latestConsent?.marketing_opt_in ? 'WhatsApp opted in' : 'No marketing consent'}
            </Badge>
          </div>
        </div>

        {activeRule && stats && (
          <RewardProgressBar
            rule={activeRule}
            availableVisits={stats.available_visits}
            redeemedCount={stats.redeemed_count}
            redeeming={redeeming}
            onRedeem={() => void handleRedeem()}
          />
        )}

        {stats?.today_visited_at ? (
          <p className="flex items-center gap-2 rounded-xl bg-sage-100 px-3 py-2.5 text-sm font-medium text-sage-600">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            Counted today at {formatIstTime(stats.today_visited_at)} IST
          </p>
        ) : (
          <Button size="lg" fullWidth loading={loggingVisit} onClick={() => void handleLogVisit()}>
            Log visit
          </Button>
        )}
      </Card>

      {/* Notes & Tags (Owner editable; Staff read-only) */}
      <Card className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-bold text-espresso-900">
            <Tag className="h-4 w-4 text-amber-roast" aria-hidden="true" />
            Notes &amp; tags
          </h2>
          {!isOwner && <Badge>Read-only</Badge>}
        </div>

        {isOwner ? (
          <form onSubmit={(e) => void handleSaveCrm(e)} className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="tags-input" className="block text-sm font-medium text-espresso-900">
                Tags (comma-separated)
              </label>
              <input
                id="tags-input"
                type="text"
                placeholder="oat-milk, morning-regular, iced-coffee"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                className="min-h-[46px] w-full rounded-xl border border-cream-300 bg-white px-3.5 text-sm text-espresso-900 focus:outline-none focus:ring-2 focus:ring-amber-roast"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="notes-input" className="block text-sm font-medium text-espresso-900">
                Notes
              </label>
              <textarea
                id="notes-input"
                rows={3}
                maxLength={2000}
                placeholder="Preferred drink, table, allergies, etc."
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                className="w-full rounded-xl border border-cream-300 bg-white p-3.5 text-sm text-espresso-900 focus:outline-none focus:ring-2 focus:ring-amber-roast"
              />
            </div>

            <Button type="submit" loading={savingCrm}>
              Save notes &amp; tags
            </Button>
          </form>
        ) : (
          <div className="space-y-2 text-sm text-espresso-800">
            <div className="flex flex-wrap gap-1.5">
              {customer.tags.length > 0 ? (
                customer.tags.map((t) => <Badge key={t}>{t}</Badge>)
              ) : (
                <span className="text-xs text-espresso-700">No tags yet.</span>
              )}
            </div>
            <p className="whitespace-pre-wrap rounded-xl bg-cream-100 p-3 text-sm text-espresso-800">
              {customer.notes || 'No notes added yet.'}
            </p>
          </div>
        )}
      </Card>

      {/* Rewards redeemed */}
      <Card className="space-y-3">
        <h2 className="text-lg font-bold text-espresso-900">Rewards redeemed</h2>
        {redemptions.length === 0 ? (
          <p className="text-sm text-espresso-700">No rewards redeemed yet.</p>
        ) : (
          <div className="space-y-2">
            {redemptions.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-sage-600/25 bg-sage-100 px-3.5 py-2.5 text-sm"
              >
                <div>
                  <p className="font-semibold text-sage-600">{r.reward_text_snapshot}</p>
                  <p className="text-xs text-espresso-700">
                    {formatIstDate(r.redeemed_at)} • Used {r.visits_consumed} visits
                  </p>
                </div>
                <Badge tone="success">#{r.milestone_number}</Badge>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Visit history */}
      <Card className="space-y-3">
        <h2 className="text-lg font-bold text-espresso-900">Visit history</h2>
        {visits.length === 0 ? (
          <p className="text-sm text-espresso-700">No visits logged yet.</p>
        ) : (
          <div className="space-y-2">
            {visits.map((v) => {
              const isVoided = Boolean(v.voided_at);
              const isConsumed = consumedIds.has(v.id);
              const isConfirming = voidingId === v.id;
              return (
                <div
                  key={v.id}
                  className={`space-y-2 rounded-xl border px-3.5 py-2.5 text-sm ${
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
                        <p className="text-xs text-terracotta-600">
                          Voided {v.void_reason ? `— ${v.void_reason}` : ''}
                        </p>
                      )}
                    </div>
                    {isVoided ? (
                      <Badge tone="danger">Voided</Badge>
                    ) : isConsumed ? (
                      <Badge tone="success">Redeemed</Badge>
                    ) : isOwner ? (
                      <Button
                        variant="ghost"
                        className="min-h-[36px] px-2.5 text-xs text-terracotta-600 hover:bg-terracotta-100"
                        onClick={() => {
                          setVoidingId(isConfirming ? null : v.id);
                          setVoidReason('');
                        }}
                      >
                        Void
                      </Button>
                    ) : null}
                  </div>

                  {isConfirming && (
                    <div className="space-y-2 border-t border-cream-300 pt-2">
                      <input
                        type="text"
                        maxLength={300}
                        placeholder="Reason (optional)"
                        value={voidReason}
                        onChange={(e) => setVoidReason(e.target.value)}
                        className="min-h-[40px] w-full rounded-lg border border-cream-300 bg-cream-50 px-3 text-sm"
                      />
                      <div className="flex gap-2">
                        <Button variant="secondary" fullWidth onClick={() => setVoidingId(null)}>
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
            })}
          </div>
        )}
      </Card>

      {/* Consent history */}
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-espresso-900">Consent history</h2>
          {isOwner && latestConsent?.marketing_opt_in && (
            <Button
              variant="secondary"
              loading={optingOut}
              onClick={() => void handleRecordOptOut()}
              className="min-h-[38px] px-3 text-xs"
            >
              Record opt-out
            </Button>
          )}
        </div>
        {consents.length === 0 ? (
          <p className="text-sm text-espresso-700">No consent records found.</p>
        ) : (
          <div className="space-y-2">
            {consents.map((cn) => (
              <div
                key={cn.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-cream-300 bg-white px-3.5 py-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-espresso-900">
                    {cn.marketing_opt_in ? 'Opted in to marketing' : 'Not opted in'}
                  </p>
                  <p className="text-espresso-700">
                    Source: {cn.source.replace(/_/g, ' ')} • {formatIstDate(cn.recorded_at)}
                  </p>
                </div>
                <Badge tone={cn.marketing_opt_in ? 'success' : 'neutral'}>
                  {cn.marketing_opt_in ? 'Yes' : 'No'}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
