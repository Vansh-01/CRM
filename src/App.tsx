import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { AppShell } from './components/layout/AppShell';
import {
  RequireActiveCafe,
  RequireAuth,
  RequireOwner,
  RequirePlatformAdmin,
} from './components/layout/Guards';
import { Button } from './components/ui';
import { LoginPage } from './pages/LoginPage';
import { SetPasswordPage } from './pages/SetPasswordPage';
import { SetupCafePage } from './pages/SetupCafePage';
import { SuspendedPage } from './pages/SuspendedPage';
import { PublicSignupPage } from './pages/PublicSignupPage';
import { CheckinPage } from './pages/CheckinPage';
import { CustomersPage } from './pages/CustomersPage';
import { CustomerProfilePage } from './pages/CustomerProfilePage';
import { DashboardPage } from './pages/DashboardPage';
import { CampaignsPage } from './pages/CampaignsPage';
import { QrCodePage } from './pages/QrCodePage';
import { SettingsPage } from './pages/SettingsPage';

function AdminPlaceholderPage() {
  const { signOut } = useAuth();
  return (
    <div className="flex min-h-screen items-center justify-center bg-cream-100 px-4 text-center">
      <div className="w-full max-w-sm space-y-4 rounded-2xl border border-cream-300 bg-cream-50 p-6 shadow-sm">
        <h1 className="text-lg font-bold text-espresso-900">Super admin panel</h1>
        <p className="text-sm text-espresso-700">This view is scheduled for Phase 5.</p>
        <Button variant="secondary" fullWidth onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public routes */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/set-password" element={<SetPasswordPage />} />
          <Route path="/join/:slug" element={<PublicSignupPage />} />

          {/* Authenticated onboarding / suspension routes */}
          <Route
            path="/setup"
            element={
              <RequireAuth>
                <SetupCafePage />
              </RequireAuth>
            }
          />
          <Route
            path="/suspended"
            element={
              <RequireAuth>
                <SuspendedPage />
              </RequireAuth>
            }
          />
          <Route
            path="/admin"
            element={
              <RequireAuth>
                <RequirePlatformAdmin>
                  <AdminPlaceholderPage />
                </RequirePlatformAdmin>
              </RequireAuth>
            }
          />

          {/* Main authenticated app (active/trial cafes only) */}
          <Route
            element={
              <RequireAuth>
                <RequireActiveCafe>
                  <AppShell />
                </RequireActiveCafe>
              </RequireAuth>
            }
          >
            <Route path="/" element={<CheckinPage />} />
            <Route path="/customers" element={<CustomersPage />} />
            <Route path="/customers/:id" element={<CustomerProfilePage />} />
            <Route
              path="/dashboard"
              element={
                <RequireOwner>
                  <DashboardPage />
                </RequireOwner>
              }
            />
            <Route
              path="/campaigns"
              element={
                <RequireOwner>
                  <CampaignsPage />
                </RequireOwner>
              }
            />
            <Route path="/qr" element={<QrCodePage />} />
            <Route
              path="/settings"
              element={
                <RequireOwner>
                  <SettingsPage />
                </RequireOwner>
              }
            />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
