import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Coffee } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { Alert, Button, Card, Input } from '../components/ui';

export function LoginPage() {
  const { user, cafe, membership, isPlatformAdmin, loading, error: authError } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!loading && user && !authError) {
    const stateFrom = (location.state as { from?: string } | null)?.from;
    const isAdminRoute = stateFrom === '/admin' || stateFrom?.startsWith('/admin/');

    if (isPlatformAdmin && !membership) return <Navigate to="/admin" replace />;
    if (!membership || !cafe) return <Navigate to="/setup" replace />;
    if (cafe.status === 'suspended') return <Navigate to="/suspended" replace />;

    const safeDestination =
      stateFrom && stateFrom !== '/login' && (!isAdminRoute || isPlatformAdmin)
        ? stateFrom
        : '/';
    return <Navigate to={safeDestination} replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (signInErr) throw signInErr;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in. Check your email and password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-cream-100 px-4 py-10">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-espresso-900 text-cream-50 shadow-sm">
            <Coffee className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-espresso-900">Regulars</h1>
          <p className="mt-1 text-sm text-espresso-700">Loyalty CRM for Delhi cafes</p>
        </div>

        <Card>
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {!isSupabaseConfigured && (
              <Alert tone="warning">
                Supabase env vars are missing. Copy <code>.env.example</code> to <code>.env</code> and add your project URL and anon key.
              </Alert>
            )}
            {(error || authError) && <Alert tone="error">{error ?? authError}</Alert>}

            <Input
              label="Email"
              type="email"
              autoComplete="email"
              placeholder="you@yourcafe.in"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            <Input
              label="Password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />

            <Button type="submit" size="lg" fullWidth loading={submitting} disabled={!isSupabaseConfigured}>
              Sign in
            </Button>
          </form>
        </Card>

        <p className="text-center text-xs text-espresso-700">
          Invited staff member? Open the invite link sent to your email to set your password.
        </p>
      </div>
    </div>
  );
}
