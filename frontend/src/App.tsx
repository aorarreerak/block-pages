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
import PageWorkspacePage from './pages/PageWorkspacePage';
import TrashPage from './pages/TrashPage';
import SearchPage from './pages/SearchPage';
import PublicPageView from './pages/PublicPageView';
import AdminUsersPage from './pages/AdminUsersPage';

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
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
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
