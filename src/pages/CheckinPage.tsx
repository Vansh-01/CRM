import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, History, Plus, Search, UserPlus } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { formatIstTime } from '../lib/dates';
import { digitsOnly, formatIndianPhone } from '../lib/phone';
import { supabase } from '../lib/supabase';
import type {
  Customer,
  CustomerRewardStats,
  LogVisitResult,
  RedeemRewardResult,
  RewardRule,
} from '../types/domain';
import { QuickAddCustomerModal } from '../components/checkin/QuickAddCustomerModal';
import { RewardProgressBar } from '../components/rewards/RewardProgressBar';
import { VisitHistoryModal } from '../components/rewards/VisitHistoryModal';
import { Alert, Badge, Button, Card, EmptyState, LoadingState } from '../components/ui';

interface CustomerWithState {
  customer: Customer;
  countedTodayAt: string | null;
  totalVisits: number;
  availableVisits: number;
  redeemedCount: number;
}

/**
 * Staff & Owner primary check-in screen.
 * Designed for under-10-second visit logging and 1-tap reward redemption on phones.
 */
export function CheckinPage() {
  const { role } = useAuth();
  const [query, setQuery] = useState('');
  const [activeRule, setActiveRule] = useState<RewardRule | null>(null);
  const [results, setResults] = useState<CustomerWithState[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'warning'; text: string } | null>(null);
  const [loggingId, setLoggingId] = useState<string | null>(null);
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const [billInputOpenFor, setBillInputOpenFor] = useState<string | null>(null);
  const [billAmount, setBillAmount] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [historyCustomer, setHistoryCustomer] = useState<Customer | null>(null);

  const searchCustomers = useCallback(async (rawQuery: string) => {
    setLoading(true);
    setError(null);
    try {
      const trimmed = rawQuery.trim();
      const digits = digitsOnly(trimmed);

      let req = supabase
        .from('customers')
        .select('id, cafe_id, name, phone, birth_day, birth_month, tags, notes, created_at, updated_at')
        .order('created_at', { ascending: false })
        .limit(12);

      if (digits.length >= 2) {
        req = req.ilike('phone', `%${digits}%`);
      } else if (trimmed.length >= 2) {
        req = req.ilike('name', `%${trimmed}%`);
      }

      const [{ data: customersData, error: custErr }, { data: ruleData, error: ruleErr }] =
        await Promise.all([
          req,
          supabase
            .from('reward_rules')
            .select('id, cafe_id, visits_required, reward_text, active, created_at, updated_at')
            .eq('active', true)
            .maybeSingle(),
        ]);

      if (custErr) throw custErr;
      if (ruleErr) throw ruleErr;

      setActiveRule((ruleData as RewardRule | null) ?? null);

      const customers = (customersData ?? []) as Customer[];
      if (customers.length === 0) {
        setResults([]);
        return;
      }

      const ids = customers.map((c) => c.id);
      const { data: statsData, error: statsErr } = await supabase.rpc('get_customer_reward_stats', {
        p_customer_ids: ids,
      });

      if (statsErr) throw statsErr;

      const statsMap = new Map<string, CustomerRewardStats>();
      for (const s of (statsData ?? []) as CustomerRewardStats[]) {
        statsMap.set(s.customer_id, s);
      }

      setResults(
        customers.map((customer) => {
          const stat = statsMap.get(customer.id);
          return {
            customer,
            countedTodayAt: stat?.today_visited_at ?? null,
            totalVisits: stat?.total_visits ?? 0,
            availableVisits: stat?.available_visits ?? 0,
            redeemedCount: stat?.redeemed_count ?? 0,
          };
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not search customers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void searchCustomers(query);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query, searchCustomers]);

  const handleLogVisit = async (customer: Customer) => {
    setLoggingId(customer.id);
    setError(null);
    setFeedback(null);

    const parsedBill =
      billInputOpenFor === customer.id && billAmount.trim() !== '' ? Number(billAmount) : null;

    if (parsedBill !== null && (Number.isNaN(parsedBill) || parsedBill < 0)) {
      setError('Enter a valid non-negative bill amount in ₹.');
      setLoggingId(null);
      return;
    }

    try {
      const { data, error: rpcErr } = await supabase.rpc('log_visit', {
        p_customer_id: customer.id,
        p_bill_amount_inr: parsedBill,
      });
      if (rpcErr) throw rpcErr;

      const result = data as LogVisitResult;
      setBillInputOpenFor(null);
      setBillAmount('');

      if (result.status === 'already_counted') {
        setFeedback({
          tone: 'warning',
          text: `${customer.name} already has a counted visit today (${formatIstTime(result.visit.visited_at)} IST). Only 1 visit counts per day.`,
        });
      } else {
        setFeedback({
          tone: 'success',
          text: `Visit logged for ${customer.name}!`,
        });
      }

      await searchCustomers(query);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log visit.');
    } finally {
      setLoggingId(null);
    }
  };

  const handleRedeem = async (customer: Customer) => {
    if (!activeRule) return;
    setRedeemingId(customer.id);
    setError(null);
    setFeedback(null);
    try {
      const { data, error: rpcErr } = await supabase.rpc('redeem_reward', {
        p_customer_id: customer.id,
        p_rule_id: activeRule.id,
      });
      if (rpcErr) throw rpcErr;

      const result = data as RedeemRewardResult;
      if (result.status === 'redeemed' && result.redemption) {
        setFeedback({
          tone: 'success',
          text: `Redeemed "${result.redemption.reward_text_snapshot}" for ${customer.name} (used ${result.redemption.visits_consumed} visits).`,
        });
      } else {
        setFeedback({
          tone: 'warning',
          text: `Reward already redeemed or not enough unused visits yet.`,
        });
      }

      await searchCustomers(query);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not redeem reward.');
    } finally {
      setRedeemingId(null);
    }
  };

  const handleCustomerResolved = (customer: Customer, wasExisting: boolean) => {
    setQuery(customer.phone.slice(-10));
    setFeedback({
      tone: wasExisting ? 'warning' : 'success',
      text: wasExisting
        ? `${customer.name} is already registered — showing their profile.`
        : `${customer.name} added! Tap "Log visit" to count today.`,
    });
    void searchCustomers(customer.phone.slice(-10));
  };

  const showAddFromQuery = digitsOnly(query).length >= 10 && results.length === 0 && !loading;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-espresso-900">Check-in</h1>
          <p className="text-sm text-espresso-700">Search by phone and log a visit in one tap.</p>
        </div>
        <Button onClick={() => setAddOpen(true)} size="md">
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          Add customer
        </Button>
      </div>

      {/* Big phone search input */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-espresso-700/60" aria-hidden="true" />
        <input
          type="search"
          inputMode="search"
          placeholder="Search phone number or name…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search customer by phone number or name"
          className="min-h-[56px] w-full rounded-2xl border-2 border-cream-300 bg-white pl-12 pr-4 text-lg font-medium text-espresso-900 shadow-sm placeholder:font-normal placeholder:text-espresso-700/50 focus:border-amber-roast focus:outline-none focus:ring-2 focus:ring-amber-roast/30"
          autoFocus
        />
      </div>

      {feedback && <Alert tone={feedback.tone}>{feedback.text}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}

      {loading ? (
        <LoadingState label="Finding customers…" />
      ) : results.length === 0 ? (
        <EmptyState
          icon={<Search className="h-8 w-8" aria-hidden="true" />}
          title={query ? 'No matching customer found' : 'No customers yet'}
          description={
            query
              ? 'Check the digits or add them as a new regular right away.'
              : 'Share your cafe QR code or tap "Add customer" to register your first regular.'
          }
          action={
            <Button onClick={() => setAddOpen(true)} size="lg">
              <Plus className="h-4 w-4" aria-hidden="true" />
              {showAddFromQuery ? `Add ${query}` : 'Add first customer'}
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {results.map(({ customer, countedTodayAt, totalVisits, availableVisits, redeemedCount }) => {
            const billOpen = billInputOpenFor === customer.id;
            return (
              <Card key={customer.id} className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      to={`/customers/${customer.id}`}
                      className="block truncate text-lg font-bold text-espresso-900 hover:text-amber-roast hover:underline"
                    >
                      {customer.name}
                    </Link>
                    <p className="text-sm font-medium text-espresso-700">
                      {formatIndianPhone(customer.phone)}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <Badge tone="neutral">
                      {totalVisits} {totalVisits === 1 ? 'visit' : 'visits'}
                    </Badge>
                    {countedTodayAt && (
                      <Badge tone="success">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Counted today
                      </Badge>
                    )}
                  </div>
                </div>

                {activeRule && (
                  <RewardProgressBar
                    rule={activeRule}
                    availableVisits={availableVisits}
                    redeemedCount={redeemedCount}
                    redeeming={redeemingId === customer.id}
                    onRedeem={() => void handleRedeem(customer)}
                  />
                )}

                {countedTodayAt ? (
                  <p className="rounded-xl bg-sage-100 px-3 py-2.5 text-sm font-medium text-sage-600">
                    Already checked in at {formatIstTime(countedTodayAt)} IST. Next visit counts tomorrow.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {billOpen && (
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="1"
                        placeholder="Optional bill amount (₹)"
                        value={billAmount}
                        onChange={(e) => setBillAmount(e.target.value)}
                        className="min-h-[46px] w-full rounded-xl border border-cream-300 bg-white px-3.5 text-base text-espresso-900 focus:outline-none focus:ring-2 focus:ring-amber-roast"
                      />
                    )}
                    <div className="flex items-center gap-2">
                      <Button
                        size="lg"
                        fullWidth
                        loading={loggingId === customer.id}
                        onClick={() => void handleLogVisit(customer)}
                      >
                        Log visit
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="lg"
                        onClick={() => {
                          if (billOpen) {
                            setBillInputOpenFor(null);
                            setBillAmount('');
                          } else {
                            setBillInputOpenFor(customer.id);
                            setBillAmount('');
                          }
                        }}
                        aria-label="Add optional bill amount"
                      >
                        {billOpen ? 'Hide ₹' : '+ ₹'}
                      </Button>
                    </div>
                  </div>
                )}

                {role === 'owner' && (
                  <div className="flex justify-end border-t border-cream-200 pt-2">
                    <button
                      type="button"
                      onClick={() => setHistoryCustomer(customer)}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-espresso-700 hover:bg-cream-200 hover:text-espresso-900"
                    >
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      History / void visit
                    </button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <QuickAddCustomerModal
        open={addOpen}
        initialPhone={digitsOnly(query)}
        onClose={() => setAddOpen(false)}
        onResolved={handleCustomerResolved}
      />

      <VisitHistoryModal
        customer={historyCustomer}
        onClose={() => setHistoryCustomer(null)}
        onChanged={() => void searchCustomers(query)}
      />
    </div>
  );
}
