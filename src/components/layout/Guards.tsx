import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { Alert, LoadingState } from '../ui';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-cream-100 p-6">
        <LoadingState label="Checking session…" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return <>{children}</>;
}

/**
 * Ensures the signed-in user belongs to an active/trial cafe.
 * - Redirects users without a cafe to /setup (unless super admin).
 * - Redirects suspended cafes to /suspended.
 */
export function RequireActiveCafe({ children }: { children: ReactNode }) {
  const { loading, cafe, membership, isPlatformAdmin, error } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-cream-100 p-6">
        <LoadingState label="Loading cafe…" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-md p-6">
        <Alert tone="error">{error}</Alert>
      </div>
    );
  }

  if (!membership || !cafe) {
    if (isPlatformAdmin) {
      return <Navigate to="/admin" replace />;
    }
    return <Navigate to="/setup" replace />;
  }

  if (cafe.status === 'suspended') {
    return <Navigate to="/suspended" replace />;
  }

  return <>{children}</>;
}

export function RequireOwner({ children }: { children: ReactNode }) {
  const { role, loading } = useAuth();

  if (loading) {
    return <LoadingState label="Checking permissions…" />;
  }

  if (role !== 'owner') {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

export function RequirePlatformAdmin({ children }: { children: ReactNode }) {
  const { isPlatformAdmin, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-cream-100 p-6">
        <LoadingState label="Checking admin access…" />
      </div>
    );
  }

  if (!isPlatformAdmin) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
