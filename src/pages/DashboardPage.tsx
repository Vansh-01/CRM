import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Gift, Repeat, UserPlus, Users } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { DashboardMetrics } from '../types/domain';
import { Alert, Card, EmptyState, LoadingState } from '../components/ui';

const PERIOD_OPTIONS = [7, 30, 90] as const;

export function DashboardPage() {
  const [days, setDays] = useState<(typeof PERIOD_OPTIONS)[number]>(30);
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async (periodDays: number) => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: rpcErr } = await supabase.rpc('get_cafe_dashboard', {
        p_days: periodDays,
      });
      if (rpcErr) throw rpcErr;
      setMetrics(data as DashboardMetrics);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard(days);
  }, [days, loadDashboard]);

  const maxDayCount = Math.max(1, ...(metrics?.busiest_days.map((d) => d.count) ?? [0]));
  const maxHourCount = Math.max(1, ...(metrics?.busiest_hours.map((h) => h.count) ?? [0]));
  const peakHours = metrics?.busiest_hours.filter((h) => h.hour >= 6 && h.hour <= 23) ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-espresso-900">Dashboard</h1>
          <p className="text-sm text-espresso-700">Owner analytics in India Standard Time (IST).</p>
        </div>

        <div className="flex rounded-xl border border-cream-300 bg-cream-50 p-1">
          {PERIOD_OPTIONS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setDays(p)}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors ${
                days === p
                  ? 'bg-espresso-900 text-cream-50'
                  : 'text-espresso-800 hover:bg-cream-200'
              }`}
            >
              {p}d
            </button>
          ))}
        </div>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      {loading ? (
        <LoadingState label="Calculating cafe stats…" />
      ) : !metrics ? (
        <EmptyState
          icon={<BarChart3 className="h-8 w-8" aria-hidden="true" />}
          title="No analytics yet"
          description="Log a few visits to see your repeat rate and busiest hours."
        />
      ) : (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Card className="space-y-1 p-4">
              <p className="flex items-center gap-1.5 text-xs font-medium text-espresso-700">
                <UserPlus className="h-3.5 w-3.5 text-amber-roast" aria-hidden="true" />
                New customers
              </p>
              <p className="text-2xl font-bold text-espresso-900">{metrics.new_customers}</p>
              <p className="text-[11px] text-espresso-700">{metrics.total_customers} total</p>
            </Card>

            <Card className="space-y-1 p-4">
              <p className="flex items-center gap-1.5 text-xs font-medium text-espresso-700">
                <Users className="h-3.5 w-3.5 text-sage-600" aria-hidden="true" />
                Returning
              </p>
              <p className="text-2xl font-bold text-espresso-900">{metrics.returning_customers}</p>
              <p className="text-[11px] text-espresso-700">
                of {metrics.active_visitors} visiting
              </p>
            </Card>

            <Card className="space-y-1 p-4">
              <p className="flex items-center gap-1.5 text-xs font-medium text-espresso-700">
                <Repeat className="h-3.5 w-3.5 text-amber-roast" aria-hidden="true" />
                Repeat rate
              </p>
              <p className="text-2xl font-bold text-espresso-900">{metrics.repeat_rate_pct}%</p>
              <p className="text-[11px] text-espresso-700">{metrics.total_visits} visits</p>
            </Card>

            <Card className="space-y-1 p-4">
              <p className="flex items-center gap-1.5 text-xs font-medium text-espresso-700">
                <Gift className="h-3.5 w-3.5 text-sage-600" aria-hidden="true" />
                Redeemed
              </p>
              <p className="text-2xl font-bold text-espresso-900">{metrics.rewards_redeemed}</p>
              <p className="text-[11px] text-espresso-700">last {metrics.days} days</p>
            </Card>
          </div>

          {/* Busiest days (IST) */}
          <Card className="space-y-3">
            <h2 className="text-lg font-bold text-espresso-900">Busiest days (IST)</h2>
            <div className="space-y-2.5">
              {metrics.busiest_days.map((d) => {
                const pct = d.count === 0 ? 0 : Math.max(4, Math.round((d.count / maxDayCount) * 100));
                return (
                  <div key={d.dow} className="grid grid-cols-[44px_1fr_36px] items-center gap-3 text-sm">
                    <span className="font-semibold text-espresso-800">{d.label}</span>
                    <div className="h-3 w-full overflow-hidden rounded-full bg-cream-200">
                      <div
                        className="h-full rounded-full bg-amber-roast transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-right font-semibold text-espresso-700">{d.count}</span>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Busiest hours (IST, 6 AM – 11 PM) */}
          <Card className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-lg font-bold text-espresso-900">Busiest hours (IST)</h2>
              <span className="text-xs text-espresso-700">6 AM – 11 PM</span>
            </div>
            <div className="flex h-40 items-end gap-1 pt-2">
              {peakHours.map((h) => {
                const pct = h.count === 0 ? 3 : Math.max(8, Math.round((h.count / maxHourCount) * 100));
                return (
                  <div
                    key={h.hour}
                    className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                    title={`${h.label}: ${h.count} visits`}
                  >
                    <div
                      className={`w-full rounded-t-md transition-all ${
                        h.count > 0 ? 'bg-espresso-900' : 'bg-cream-200'
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                    <span className="text-[9px] font-medium text-espresso-700">
                      {h.hour % 3 === 0 ? h.label.replace(' ', '') : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
