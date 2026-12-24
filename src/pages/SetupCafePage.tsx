import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Coffee } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { isValidSlug, slugifyCafeName } from '../lib/slug';
import { supabase } from '../lib/supabase';
import { Alert, Button, Card, Input } from '../components/ui';

export function SetupCafePage() {
  const { membership, cafe, refreshContext, signOut } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (membership && cafe) {
    return <Navigate to={cafe.status === 'suspended' ? '/suspended' : '/'} replace />;
  }

  const handleNameChange = (value: string) => {
    setName(value);
    if (!slugTouched) {
      setSlug(slugifyCafeName(value));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanedSlug = slug.trim().toLowerCase();
    if (name.trim().length < 2) {
      setError('Cafe name must be at least 2 characters.');
      return;
    }
    if (!isValidSlug(cleanedSlug)) {
      setError('URL slug must be 2–80 characters using lowercase letters, numbers, and hyphens.');
      return;
    }

    setSaving(true);
    try {
      const { error: rpcErr } = await supabase.rpc('setup_cafe', {
        p_name: name.trim(),
        p_slug: cleanedSlug,
        p_address: address.trim(),
      });
      if (rpcErr) {
        if (rpcErr.code === '23505') {
          throw new Error('That cafe link is already taken. Try a slightly different slug.');
        }
        throw rpcErr;
      }

      await refreshContext();
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not set up your cafe.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-cream-100 px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-espresso-900 text-cream-50">
            <Coffee className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-espresso-900">Set up your cafe</h1>
          <p className="mt-1 text-sm text-espresso-700">Starts with a 14-day free trial. Takes under a minute.</p>
        </div>

        <Card>
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {error && <Alert tone="error">{error}</Alert>}

            <Input
              label="Cafe name"
              placeholder="e.g. Hauz Khas Roast"
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              required
              maxLength={120}
            />

            <Input
              label="Signup link slug"
              placeholder="hauz-khas-roast"
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value.toLowerCase());
              }}
              hint={`Your QR code will open /join/${slug || 'your-cafe'}`}
              required
            />

            <Input
              label="Address (optional)"
              placeholder="12A Hauz Khas Village, New Delhi"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              maxLength={300}
            />

            <Button type="submit" size="lg" fullWidth loading={saving}>
              Create cafe
            </Button>
          </form>
        </Card>

        <div className="text-center">
          <Button variant="ghost" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </div>
    </div>
  );
}
