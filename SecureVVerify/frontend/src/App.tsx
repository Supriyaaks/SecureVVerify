import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { AppLayout } from './components/layout/AppLayout';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { ToastContainer } from './components/common/ToastContainer';

// Public & Auth Pages
import { LandingPage } from './pages/public/LandingPage';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { UnauthorizedPage } from './pages/auth/UnauthorizedPage';

// Settings Page
import { SettingsPage } from './pages/settings/SettingsPage';

// Verifier Dashboard Pages (Preserved Phase 13)
import { VerifierOverviewPage } from './pages/verifier/VerifierOverviewPage';
import { OcrVerificationPage } from './pages/verifier/OcrVerificationPage';
import { ManualVerificationPage } from './pages/verifier/ManualVerificationPage';
import { VerificationHistoryPage } from './pages/verifier/VerificationHistoryPage';

// RTO Admin Dashboard Pages (Phases 5-12)
import { AdminDashboardOverviewPage } from './pages/admin/AdminDashboardOverviewPage';
import { AdminVerificationOverviewPage } from './pages/admin/AdminVerificationOverviewPage';
import { AdminPendingVerificationsPage } from './pages/admin/AdminPendingVerificationsPage';
import { AdminAllVerificationsPage } from './pages/admin/AdminAllVerificationsPage';
import { AdminRegistryPage } from './pages/admin/AdminRegistryPage';
import { AdminFilteredVehiclesPage } from './pages/admin/AdminFilteredVehiclesPage';
import { AdminAnalyticsReportsPage } from './pages/admin/AdminAnalyticsReportsPage';
import { AdminAuditViewerPage } from './pages/admin/AdminAuditViewerPage';
import { AdminUserManagementPage } from './pages/admin/AdminUserManagementPage';
import { AdminGovernancePage } from './pages/admin/AdminGovernancePage';
import { ApproverDashboardPage } from './pages/approver/ApproverDashboardPage';

const getDefaultDashboardRoute = (role?: string): string => {
  if (role === 'RTO_ADMIN') return '/admin';
  if (role === 'RTO_APPROVER') return '/approver';
  return '/verifier';
};

const RoleSettingsRedirect: React.FC = () => {
  const { user, isAuthenticated, authLoading } = useApp();
  if (authLoading) return null;
  if (!isAuthenticated || !user) return <Navigate to="/login" replace />;
  if (user.role === 'RTO_ADMIN') return <Navigate to="/admin/settings" replace />;
  if (user.role === 'RTO_APPROVER') return <Navigate to="/approver/settings" replace />;
  return <Navigate to="/verifier/settings" replace />;
};

const FallbackRedirect: React.FC = () => {
  const { user, isAuthenticated, authLoading } = useApp();
  if (authLoading) return null;
  if (!isAuthenticated || !user) return <Navigate to="/" replace />;
  return <Navigate to={getDefaultDashboardRoute(user.role)} replace />;
};

export const App: React.FC = () => {
  return (
    <AppProvider>
      <BrowserRouter>
        <Routes>
          {/* Public Landing & Auth Routes (Standalone Dark Navy Layout) */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/login/verifier" element={<LoginPage initialRole="VERIFIER" />} />
          <Route path="/login/admin" element={<LoginPage initialRole="RTO_ADMIN" />} />
          <Route path="/login/approver" element={<LoginPage initialRole="RTO_APPROVER" />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/unauthorized" element={<UnauthorizedPage />} />

          {/* Authenticated Dashboard Shell */}
          <Route element={<AppLayout />}>
            <Route path="/settings" element={<RoleSettingsRedirect />} />

            {/* Verifier Dashboard Routes (/verifier/*) */}
            <Route
              path="/verifier"
              element={
                <ProtectedRoute allowedRoles={['VERIFIER']}>
                  <VerifierOverviewPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/verifier/ocr"
              element={
                <ProtectedRoute allowedRoles={['VERIFIER']}>
                  <OcrVerificationPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/verifier/manual"
              element={
                <ProtectedRoute allowedRoles={['VERIFIER']}>
                  <ManualVerificationPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/verifier/history"
              element={
                <ProtectedRoute allowedRoles={['VERIFIER']}>
                  <VerificationHistoryPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/verifier/settings"
              element={
                <ProtectedRoute allowedRoles={['VERIFIER']}>
                  <SettingsPage />
                </ProtectedRoute>
              }
            />

            {/* RTO Admin Dashboard Routes (/admin/*) */}
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={['RTO_ADMIN']}>
                  <AdminDashboardOverviewPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/verifications/overview"
              element={
                <ProtectedRoute allowedRoles={['RTO_ADMIN']}>
                  <AdminVerificationOverviewPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/pending"
              element={
                <ProtectedRoute allowedRoles={['RTO_ADMIN']}>
                  <AdminPendingVerificationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/verifications"
              element={
                <ProtectedRoute allowedRoles={['RTO_ADMIN']}>
                  <AdminAllVerificationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/registry"
              element={
                <ProtectedRoute allowedRoles={['RTO_ADMIN']}>
                  <AdminRegistryPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/vehicles/valid"
              element={
                <ProtectedRoute allowedRoles={['RTO_ADMIN']}>
                  <AdminFilteredVehiclesPage mode="VALID" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/vehicles/invalid"
              element={
                <ProtectedRoute allowedRoles={['RTO_ADMIN']}>
                  <AdminFilteredVehiclesPage mode="INVALID" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/vehicles/revoked"
              element={
                <ProtectedRoute allowedRoles={['RTO_ADMIN']}>
                  <AdminFilteredVehiclesPage mode="REVOKED" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/vehicles/unregistered"
              element={
                <ProtectedRoute allowedRoles={['RTO_ADMIN']}>
                  <AdminFilteredVehiclesPage mode="UNREGISTERED" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/analytics"
              element={
                <ProtectedRoute allowedRoles={['RTO_ADMIN']}>
                  <AdminAnalyticsReportsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/audit"
              element={
                <ProtectedRoute allowedRoles={['RTO_ADMIN']}>
                  <AdminAuditViewerPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/governance"
              element={
                <ProtectedRoute allowedRoles={['RTO_ADMIN']}>
                  <AdminGovernancePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/users"
              element={
                <ProtectedRoute allowedRoles={['RTO_ADMIN']}>
                  <AdminUserManagementPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/settings"
              element={
                <ProtectedRoute allowedRoles={['RTO_ADMIN']}>
                  <SettingsPage />
                </ProtectedRoute>
              }
            />

            {/* RTO Approver Dashboard Routes (/approver/*) */}
            <Route
              path="/approver"
              element={
                <ProtectedRoute allowedRoles={['RTO_APPROVER']}>
                  <ApproverDashboardPage defaultTab="PROPOSALS" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/approver/proposals"
              element={
                <ProtectedRoute allowedRoles={['RTO_APPROVER']}>
                  <ApproverDashboardPage defaultTab="PROPOSALS" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/approver/history"
              element={
                <ProtectedRoute allowedRoles={['RTO_APPROVER']}>
                  <ApproverDashboardPage defaultTab="HISTORY" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/approver/settings"
              element={
                <ProtectedRoute allowedRoles={['RTO_APPROVER']}>
                  <SettingsPage />
                </ProtectedRoute>
              }
            />
          </Route>

          {/* Fallback */}
          <Route path="*" element={<FallbackRedirect />} />
        </Routes>
        <ToastContainer />
      </BrowserRouter>
    </AppProvider>
  );
};

export default App;
