import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { supabase } from '../lib/supabase';
import { Alert, Button, Card, Input, LoadingState } from '../components/ui';

export function SetPasswordPage() {
  const { user, loading, refreshContext } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="min-h-screen bg-cream-100 p-6">
        <LoadingState label="Verifying invite link…" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cream-100 px-4">
        <Card className="w-full max-w-sm space-y-4 text-center">
          <h1 className="text-xl font-bold text-espresso-900">Invite link expired</h1>
          <p className="text-sm text-espresso-700">
            Please ask your cafe owner to send a fresh invite email, or sign in if you already set a password.
          </p>
          <Button fullWidth onClick={() => navigate('/login')}>
            Go to sign in
          </Button>
        </Card>
      </div>
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError('Use a password with at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    setSaving(true);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({ password });
      if (updateErr) throw updateErr;

      await supabase.rpc('accept_pending_invite');
      await refreshContext();
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not set password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-cream-100 px-4 py-10">
      <div className="w-full max-w-sm space-y-5">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-espresso-900 text-cream-50">
            <KeyRound className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-espresso-900">Set your password</h1>
          <p className="mt-1 text-sm text-espresso-700">Signed in as {user.email}</p>
        </div>

        <Card>
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {error && <Alert tone="error">{error}</Alert>}
            <Input
              label="New password"
              type="password"
              autoComplete="new-password"
              placeholder="At least 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
            />
            <Input
              label="Confirm password"
              type="password"
              autoComplete="new-password"
              placeholder="Re-enter password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              minLength={8}
            />
            <Button type="submit" size="lg" fullWidth loading={saving}>
              Save &amp; continue
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
