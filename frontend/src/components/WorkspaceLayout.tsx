import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  FileText,
  FolderOpen,
  Globe,
  Layers,
  LogOut,
  Menu,
  Plus,
  Search,
  Share2,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { ApiError, pagesApi } from '../lib/api';
import type { PageSummary } from '../types/api';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { Modal } from './ui/Modal';

export interface WorkspaceOutletContext {
  refreshSidebar: () => Promise<void>;
  openCreatePageModal: () => void;
}

export default function WorkspaceLayout() {
  const { user, isSuperAdmin, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [myPages, setMyPages] = useState<PageSummary[]>([]);
  const [sharedPages, setSharedPages] = useState<PageSummary[]>([]);
  const [loadingSidebar, setLoadingSidebar] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [creating, setCreating] = useState(false);

  const refreshSidebar = useCallback(async () => {
    try {
      const [ownedRes, sharedRes] = await Promise.all([
        pagesApi.list({ scope: 'owned', limit: 20, page: 1 }),
        pagesApi.list({ scope: 'shared', limit: 20, page: 1 }),
      ]);
      setMyPages(ownedRes.data);
      setSharedPages(sharedRes.data);
    } catch {
      // Errors handled gracefully by page-level views
    } finally {
      setLoadingSidebar(false);
    }
  }, []);

  useEffect(() => {
    void refreshSidebar();
  }, [refreshSidebar]);

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  async function handleCreatePage(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed) return;

    setCreating(true);
    try {
      const res = await pagesApi.create(trimmed);
      toast('success', 'Page created', `"${res.data.title}" is ready.`);
      setNewTitle('');
      setCreateOpen(false);
      await refreshSidebar();
      navigate(`/pages/${res.data.id}`);
    } catch (err) {
      toast('error', 'Failed to create page', err instanceof ApiError ? err.message : undefined);
    } finally {
      setCreating(false);
    }
  }

  function handleLogout() {
    logout();
    toast('info', 'Signed out');
    navigate('/login', { replace: true });
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200/80">
      {/* Brand */}
      <div className="flex h-14 items-center justify-between px-4 border-b border-slate-100">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-2xs">
            <Layers className="h-4 w-4" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-slate-900">Block Pages</span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Primary Navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        <div className="space-y-1">
          <Button
            type="button"
            size="sm"
            onClick={() => setCreateOpen(true)}
            className="w-full justify-start"
          >
            <Plus className="h-3.5 w-3.5" />
            New Page
          </Button>

          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`
            }
          >
            <FolderOpen className="h-4 w-4 shrink-0" />
            <span>{isSuperAdmin ? 'All Pages' : 'Workspace'}</span>
          </NavLink>

          {/* Phase 6B/6C prepared navigation placeholders */}
          <button
            type="button"
            disabled
            title="Search will be enabled in Phase 6C"
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm text-slate-400 cursor-not-allowed"
          >
            <span className="flex items-center gap-2.5">
              <Search className="h-4 w-4 shrink-0" />
              <span>Search</span>
            </span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
              Phase 6C
            </span>
          </button>

          <button
            type="button"
            disabled
            title="Trash & Restore will be enabled in Phase 6B"
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm text-slate-400 cursor-not-allowed"
          >
            <span className="flex items-center gap-2.5">
              <Trash2 className="h-4 w-4 shrink-0" />
              <span>Trash</span>
            </span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
              Phase 6B
            </span>
          </button>
        </div>

        {/* Super Admin Section */}
        {isSuperAdmin && (
          <div>
            <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Administration
            </p>
            <div className="mt-1.5 space-y-1">
              <NavLink
                to="/admin/users"
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                <Users className="h-4 w-4 shrink-0" />
                <span>User Management</span>
              </NavLink>
            </div>
          </div>
        )}

        {/* My Pages */}
        <div>
          <div className="flex items-center justify-between px-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              My Pages
            </p>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              aria-label="Create new page"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-1.5 space-y-0.5">
            {loadingSidebar ? (
              <div className="space-y-1.5 px-2.5 py-1">
                <div className="h-4 w-3/4 animate-pulse rounded bg-slate-100" />
                <div className="h-4 w-1/2 animate-pulse rounded bg-slate-100" />
              </div>
            ) : myPages.length === 0 ? (
              <p className="px-2.5 py-1.5 text-xs text-slate-400">No pages yet</p>
            ) : (
              myPages.map((p) => (
                <NavLink
                  key={p.id}
                  to={`/pages/${p.id}`}
                  className={({ isActive }) =>
                    `flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-sm transition-colors ${
                      isActive
                        ? 'bg-indigo-50 font-medium text-indigo-700'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`
                  }
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">{p.title}</span>
                  </span>
                  {p.isPublished && <Globe className="h-3 w-3 shrink-0 text-emerald-500" />}
                </NavLink>
              ))
            )}
          </div>
        </div>

        {/* Shared with Me */}
        <div>
          <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Shared with Me
          </p>
          <div className="mt-1.5 space-y-0.5">
            {loadingSidebar ? (
              <div className="px-2.5 py-1">
                <div className="h-4 w-2/3 animate-pulse rounded bg-slate-100" />
              </div>
            ) : sharedPages.length === 0 ? (
              <p className="px-2.5 py-1.5 text-xs text-slate-400">No shared pages</p>
            ) : (
              sharedPages.map((p) => (
                <NavLink
                  key={p.id}
                  to={`/pages/${p.id}`}
                  className={({ isActive }) =>
                    `flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-sm transition-colors ${
                      isActive
                        ? 'bg-indigo-50 font-medium text-indigo-700'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`
                  }
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Share2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">{p.title}</span>
                  </span>
                  <span className="shrink-0 text-[10px] font-medium uppercase text-slate-400">
                    {p.myRole === 'EDITOR' ? 'Edit' : 'View'}
                  </span>
                </NavLink>
              ))
            )}
          </div>
        </div>
      </div>

      {/* User Footer */}
      <div className="border-t border-slate-100 p-3">
        <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 p-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-700">
              {user?.username.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-900">{user?.username}</p>
              <div className="mt-0.5 flex items-center gap-1">
                {isSuperAdmin ? (
                  <Badge tone="indigo" className="text-[10px] px-1.5 py-0">
                    <Shield className="h-2.5 w-2.5" />
                    Super Admin
                  </Badge>
                ) : (
                  <span className="truncate text-[11px] text-slate-500">General User</span>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-rose-600 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw]">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Topbar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-sm lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-semibold text-slate-900">Block Pages</span>
          <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            New
          </Button>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet
            context={
              {
                refreshSidebar,
                openCreatePageModal: () => setCreateOpen(true),
              } satisfies WorkspaceOutletContext
            }
          />
        </main>
      </div>

      {/* Create Page Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create a new page"
        description="Give your page a clear title. You can rename it or add blocks anytime."
      >
        <form onSubmit={handleCreatePage} className="space-y-4">
          <div>
            <label htmlFor="new-page-title" className="block text-sm font-medium text-slate-700">
              Page title
            </label>
            <input
              id="new-page-title"
              type="text"
              required
              maxLength={255}
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="e.g. Engineering Handbook"
              className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={creating} disabled={!newTitle.trim()}>
              Create Page
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
