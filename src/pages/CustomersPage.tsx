import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Search, UserPlus, Users } from 'lucide-react';
import { formatIstDate, MONTHS } from '../lib/dates';
import { formatIndianPhone } from '../lib/phone';
import { SEGMENT_OPTIONS } from '../lib/segments';
import { supabase } from '../lib/supabase';
import type { CustomerSegment, SegmentedCustomer } from '../types/domain';
import { QuickAddCustomerModal } from '../components/checkin/QuickAddCustomerModal';
import { Alert, Badge, Button, Card, EmptyState, LoadingState } from '../components/ui';

export function CustomersPage() {
  const [segment, setSegment] = useState<CustomerSegment>('all');
  const [search, setSearch] = useState('');
  const [customers, setCustomers] = useState<SegmentedCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const loadCustomers = useCallback(async (activeSegment: CustomerSegment, rawSearch: string) => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: rpcErr } = await supabase.rpc('list_customers_segmented', {
        p_segment: activeSegment,
        p_search: rawSearch.trim(),
      });
      if (rpcErr) throw rpcErr;
      setCustomers((data ?? []) as SegmentedCustomer[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load customers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadCustomers(segment, search);
    }, 180);
    return () => window.clearTimeout(t);
  }, [segment, search, loadCustomers]);

  const activeSegmentMeta = SEGMENT_OPTIONS.find((s) => s.id === segment);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-espresso-900">Customers</h1>
          <p className="text-sm text-espresso-700">
            {activeSegmentMeta?.description ?? 'Everyone registered at your cafe.'}
          </p>
        </div>
        <Button onClick={() => setAddOpen(true)}>
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          Add customer
        </Button>
      </div>

      {/* Segment filter chips */}
      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Customer segments">
        {SEGMENT_OPTIONS.map((opt) => {
          const active = segment === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSegment(opt.id)}
              className={`min-h-[40px] shrink-0 rounded-full px-4 text-sm font-semibold transition-colors ${
                active
                  ? 'bg-espresso-900 text-cream-50 shadow-sm'
                  : 'border border-cream-300 bg-cream-50 text-espresso-800 hover:bg-cream-200'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-espresso-700/60" aria-hidden="true" />
        <input
          type="search"
          placeholder="Search by name or phone…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="min-h-[48px] w-full rounded-xl border border-cream-300 bg-white pl-11 pr-4 text-base text-espresso-900 focus:border-amber-roast focus:outline-none focus:ring-2 focus:ring-amber-roast/30"
        />
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      {loading ? (
        <LoadingState label="Loading customers…" />
      ) : customers.length === 0 ? (
        <EmptyState
          icon={<Users className="h-8 w-8" aria-hidden="true" />}
          title="No customers in this view"
          description={
            search
              ? 'Try a different name or phone number.'
              : segment === 'all'
                ? 'Share your QR code to start collecting regulars.'
                : 'No customers match this segment right now.'
          }
        />
      ) : (
        <div className="space-y-2.5">
          {customers.map((c) => {
            const monthLabel = c.birth_month ? MONTHS[c.birth_month - 1]?.label.slice(0, 3) : null;
            return (
              <Link
                key={c.id}
                to={`/customers/${c.id}`}
                className="block rounded-2xl focus:outline-none focus:ring-2 focus:ring-amber-roast"
              >
                <Card className="flex items-center justify-between gap-3 transition-colors hover:border-amber-roast/60 hover:bg-white">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-base font-bold text-espresso-900">{c.name}</p>
                      {c.is_regular && <Badge tone="success">Regular</Badge>}
                      {c.is_birthday_soon && <Badge tone="warning">Birthday soon</Badge>}
                      {c.is_lapsed && !c.is_new && <Badge tone="danger">Lapsed</Badge>}
                      {c.is_new && <Badge tone="accent">New</Badge>}
                    </div>
                    <p className="text-sm text-espresso-700">{formatIndianPhone(c.phone)}</p>
                    <p className="text-xs text-espresso-700/80">
                      {c.total_visits} total • {c.visits_30d} in 30d
                      {c.last_visit_at ? ` • Last ${formatIstDate(c.last_visit_at)}` : ' • No visits yet'}
                      {c.birth_day && monthLabel ? ` • 🎂 ${c.birth_day} ${monthLabel}` : ''}
                    </p>
                  </div>
                  <ChevronRight className="h-5 w-5 shrink-0 text-espresso-700/50" aria-hidden="true" />
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      <QuickAddCustomerModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onResolved={() => void loadCustomers(segment, search)}
      />
    </div>
  );
}
