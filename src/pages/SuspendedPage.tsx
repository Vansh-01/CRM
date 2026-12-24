import { Navigate } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { Button, Card } from '../components/ui';

export function SuspendedPage() {
  const { cafe, signOut } = useAuth();

  if (cafe && cafe.status !== 'suspended') {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-cream-100 px-4">
      <Card className="w-full max-w-md space-y-4 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-terracotta-100 text-terracotta-600">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-bold text-espresso-900">Account suspended</h1>
        <p className="text-sm text-espresso-700">
          Access for <strong>{cafe?.name ?? 'this cafe'}</strong> is currently paused. Your customer and visit records are safely kept and will be available again once the account is reactivated.
        </p>
        <p className="text-xs text-espresso-700">
          Please contact your Regulars administrator to reactivate your subscription.
        </p>
        <Button variant="secondary" fullWidth onClick={() => void signOut()}>
          Sign out
        </Button>
      </Card>
    </div>
  );
}
