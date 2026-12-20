import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import {
  GuestOnlyRoute,
  ProtectedRoute,
  SuperAdminRoute,
} from './components/RouteGuards';
import WorkspaceLayout from './components/WorkspaceLayout';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import PendingActivationPage from './pages/PendingActivationPage';
import WorkspaceHomePage from './pages/WorkspaceHomePage';

const PageWorkspacePage = lazy(() => import('./pages/PageWorkspacePage'));
const TrashPage = lazy(() => import('./pages/TrashPage'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const PublicPageView = lazy(() => import('./pages/PublicPageView'));
const AdminUsersPage = lazy(() => import('./pages/AdminUsersPage'));

function RouteLoader() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<RouteLoader />}>
            <Routes>
              {/* Public / Guest Routes */}
              <Route element={<GuestOnlyRoute />}>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
              </Route>
              <Route path="/pending-activation" element={<PendingActivationPage />} />
              <Route path="/p/:slug" element={<PublicPageView />} />

              {/* Protected Workspace Routes */}
              <Route element={<ProtectedRoute />}>
                <Route element={<WorkspaceLayout />}>
                  <Route path="/" element={<WorkspaceHomePage />} />
                  <Route path="/pages/:id" element={<PageWorkspacePage />} />
                  <Route path="/search" element={<SearchPage />} />
                  <Route path="/trash" element={<TrashPage />} />

                  {/* Super Admin Only Routes */}
                  <Route element={<SuperAdminRoute />}>
                    <Route path="/admin/users" element={<AdminUsersPage />} />
                  </Route>
                </Route>
              </Route>

              {/* Fallback */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
