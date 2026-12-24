import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Coffee } from 'lucide-react';
import { MONTHS, isValidBirthday } from '../lib/dates';
import { normalizeIndianPhone } from '../lib/phone';
import { getEdgeFunctionUrl } from '../lib/supabase';
import type { PublicCafeInfo } from '../types/domain';
import { Alert, Button, Card, Input, LoadingState } from '../components/ui';

/**
 * Public QR signup page (/join/:slug).
 * Security: Never queries Postgres tables directly as anon.
 * Communicates strictly with public-cafe-info & public-signup Edge Functions.
 */
export function PublicSignupPage() {
  const { slug = '' } = useParams();
  const [cafe, setCafe] = useState<PublicCafeInfo | null>(null);
  const [loadingCafe, setLoadingCafe] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [birthDay, setBirthDay] = useState('');
  const [birthMonth, setBirthMonth] = useState('');
  const [marketingOptIn, setMarketingOptIn] = useState(false); // Separate unticked box
  const [honeypot, setHoneypot] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadCafe = async () => {
      setLoadingCafe(true);
      setLoadError(null);
      try {
        const res = await fetch(
          `${getEdgeFunctionUrl('public-cafe-info')}?slug=${encodeURIComponent(slug.toLowerCase())}`
        );
        const body = (await res.json()) as PublicCafeInfo & { error?: string };
        if (!res.ok) {
          throw new Error(body.error ?? 'Cafe not found.');
        }
        if (active) setCafe(body);
      } catch (err) {
        if (active) setLoadError(err instanceof Error ? err.message : 'Unable to load cafe signup.');
      } finally {
        if (active) setLoadingCafe(false);
      }
    };

    void loadCafe();
    return () => {
      active = false;
    };
  }, [slug]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!name.trim()) {
      setSubmitError('Please enter your name.');
      return;
    }

    const normalized = normalizeIndianPhone(phone);
    if (!normalized) {
      setSubmitError('Please enter a valid 10-digit Indian mobile number.');
      return;
    }

    const dayVal = birthDay ? Number(birthDay) : null;
    const monthVal = birthMonth ? Number(birthMonth) : null;
    if (!isValidBirthday(dayVal, monthVal)) {
      setSubmitError('Please pick both day and month for your birthday, or leave both blank.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(getEdgeFunctionUrl('public-signup'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: slug.toLowerCase(),
          name: name.trim(),
          phone: normalized,
          birth_day: dayVal,
          birth_month: monthVal,
          marketing_opt_in: marketingOptIn,
          website: honeypot,
        }),
      });
      const body = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) {
        throw new Error(body.error ?? 'Could not complete signup. Please try again.');
      }
      setSuccessMessage(
        body.message ?? "Thanks! You're registered. Show your phone number at the counter on your next visit."
      );
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not complete signup.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingCafe) {
    return (
      <div className="min-h-screen bg-cream-100 p-6">
        <LoadingState label="Opening signup form…" />
      </div>
    );
  }

  if (loadError || !cafe) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cream-100 px-4">
        <Card className="w-full max-w-sm space-y-3 text-center">
          <h1 className="text-xl font-bold text-espresso-900">Signup link unavailable</h1>
          <p className="text-sm text-espresso-700">{loadError ?? 'This cafe signup link does not exist.'}</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-cream-100 px-4 py-8">
      <div className="w-full max-w-md space-y-5">
        <div className="flex flex-col items-center text-center">
          {cafe.logo_url ? (
            <img
              src={cafe.logo_url}
              alt={`${cafe.name} logo`}
              className="mb-3 h-16 w-16 rounded-2xl border border-cream-300 object-cover shadow-sm"
            />
          ) : (
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-espresso-900 text-cream-50 shadow-sm">
              <Coffee className="h-7 w-7" aria-hidden="true" />
            </div>
          )}
          <h1 className="text-2xl font-bold text-espresso-900">{cafe.name}</h1>
          {cafe.address && <p className="mt-0.5 text-xs text-espresso-700">{cafe.address}</p>}
          <p className="mt-2 text-sm text-espresso-800">Join our loyalty list — takes 15 seconds.</p>
        </div>

        <Card>
          {!cafe.accepts_signups ? (
            <Alert tone="warning">Signups for this cafe are paused right now. Please ask at the counter.</Alert>
          ) : successMessage ? (
            <div className="space-y-3 py-4 text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-sage-600" aria-hidden="true" />
              <h2 className="text-lg font-bold text-espresso-900">All set!</h2>
              <p className="text-sm text-espresso-700">{successMessage}</p>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              {submitError && <Alert tone="error">{submitError}</Alert>}

              {/* Hidden honeypot against automated spam */}
              <div className="hidden" aria-hidden="true">
                <label htmlFor="website">Website</label>
                <input
                  id="website"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              <Input
                label="Your name"
                placeholder="e.g. Ananya Sharma"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={120}
              />

              <Input
                label="Mobile number"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder="98100 12345"
                hint="10-digit Indian mobile number"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />

              <div className="space-y-1.5">
                <p className="text-sm font-medium text-espresso-900">Birthday (optional)</p>
                <div className="grid grid-cols-2 gap-3">
                  <select
                    aria-label="Birthday day"
                    value={birthDay}
                    onChange={(e) => setBirthDay(e.target.value)}
                    className="min-h-[48px] rounded-xl border border-cream-300 bg-white px-3 text-base text-espresso-900 focus:outline-none focus:ring-2 focus:ring-amber-roast"
                  >
                    <option value="">Day</option>
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Birthday month"
                    value={birthMonth}
                    onChange={(e) => setBirthMonth(e.target.value)}
                    className="min-h-[48px] rounded-xl border border-cream-300 bg-white px-3 text-base text-espresso-900 focus:outline-none focus:ring-2 focus:ring-amber-roast"
                  >
                    <option value="">Month</option>
                    {MONTHS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-cream-300 bg-white p-3.5">
                <input
                  type="checkbox"
                  checked={marketingOptIn}
                  onChange={(e) => setMarketingOptIn(e.target.checked)}
                  className="mt-0.5 h-5 w-5 rounded border-cream-300 text-amber-roast focus:ring-amber-roast"
                />
                <span className="text-xs leading-relaxed text-espresso-800">
                  Yes, I’d like occasional WhatsApp offers and birthday messages from {cafe.name}. (Optional — you can opt out anytime.)
                </span>
              </label>

              <Button type="submit" size="lg" fullWidth loading={submitting}>
                Join {cafe.name}
              </Button>
            </form>
          )}
        </Card>

        <p className="text-center text-[11px] text-espresso-700">
          Powered by Regulars • We never sell your phone number.
        </p>
      </div>
    </div>
  );
}
