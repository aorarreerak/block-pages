import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Search,
  Shield,
  Trash2,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { translateApiError } from '../i18n/errorTranslator';
import { adminUsersApi } from '../lib/api';
import { formatLocalizedDate } from '../lib/permissions';
import type { PaginationMeta, User, UserRole } from '../types/api';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState, Skeleton } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';

export default function AdminUsersPage() {
  const { t, i18n } = useTranslation();
  const { user: currentUser } = useAuth();
  const { toast } = useToast();

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | 'true' | 'false'>('');
  const [roleFilter, setRoleFilter] = useState<'' | UserRole>('');
  const [page, setPage] = useState(1);

  const [users, setUsers] = useState<User[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [editTarget, setEditTarget] = useState<User | null>(null);
  const [editUsername, setEditUsername] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('GENERAL_USER');
  const [editActive, setEditActive] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminUsersApi.list({
        page,
        limit: 10,
        search: debouncedSearch,
        isActive: statusFilter,
        role: roleFilter,
      });
      setUsers(res.data);
      if (res.meta) setMeta(res.meta);
    } catch (err) {
      setError(translateApiError(err, t));
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, statusFilter, roleFilter, t]);

  useEffect(() => {
    void fetchUsers();
  }, [fetchUsers]);

  async function handleToggleActive(target: User) {
    setTogglingId(target.id);
    try {
      const nextState = !target.isActive;
      await adminUsersApi.setActive(target.id, nextState);
      toast(
        'success',
        nextState ? t('adminUsers.toasts.activated') : t('adminUsers.toasts.deactivated'),
        t('adminUsers.toasts.statusChangedDesc', {
          username: target.username,
          status: nextState ? t('status.active') : t('status.pending'),
        })
      );
      await fetchUsers();
    } catch (err) {
      toast('error', t('adminUsers.toasts.actionFailed'), translateApiError(err, t));
    } finally {
      setTogglingId(null);
    }
  }

  function openEditModal(target: User) {
    setEditTarget(target);
    setEditUsername(target.username);
    setEditEmail(target.email);
    setEditRole(target.role);
    setEditActive(target.isActive);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;

    setSavingEdit(true);
    try {
      await adminUsersApi.update(editTarget.id, {
        username: editUsername.trim(),
        email: editEmail.trim(),
        role: editRole,
        isActive: editActive,
      });
      toast(
        'success',
        t('adminUsers.toasts.updated'),
        t('adminUsers.toasts.updatedDesc', { username: editUsername.trim() })
      );
      setEditTarget(null);
      await fetchUsers();
    } catch (err) {
      toast('error', t('adminUsers.toasts.updateFailed'), translateApiError(err, t));
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await adminUsersApi.remove(deleteTarget.id);
      toast(
        'success',
        t('adminUsers.toasts.deleted'),
        t('adminUsers.toasts.deletedDesc', { username: deleteTarget.username })
      );
      setDeleteTarget(null);
      await fetchUsers();
    } catch (err) {
      toast('error', t('adminUsers.toasts.deleteFailed'), translateApiError(err, t));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              {t('adminUsers.title')}
            </h1>
            <Badge tone="indigo">
              <Shield className="h-3 w-3" />
              {t('roles.SUPER_ADMIN')}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500">{t('adminUsers.subtitle')}</p>
        </div>
        <div className="text-sm text-slate-500">
          {t('adminUsers.totalAccounts', { total: meta.total })}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('adminUsers.searchPlaceholder')}
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={t('adminUsers.columns.status')}
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as '' | 'true' | 'false');
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            <option value="">{t('adminUsers.allStatus')}</option>
            <option value="true">{t('adminUsers.activeOnly')}</option>
            <option value="false">{t('adminUsers.pendingOnly')}</option>
          </select>

          <select
            aria-label={t('adminUsers.columns.role')}
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value as '' | UserRole);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            <option value="">{t('adminUsers.allRoles')}</option>
            <option value="SUPER_ADMIN">{t('roles.SUPER_ADMIN')}</option>
            <option value="GENERAL_USER">{t('roles.GENERAL_USER')}</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Users Table */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 space-y-3">
          {Array.from({ length: 5 }).map((_, idx) => (
            <Skeleton key={idx} className="h-12 w-full" />
          ))}
        </div>
      ) : users.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title={t('adminUsers.emptyTitle')}
          description={t('adminUsers.emptyDesc')}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200/80 text-left text-sm">
              <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">{t('adminUsers.columns.user')}</th>
                  <th className="px-5 py-3.5">{t('adminUsers.columns.role')}</th>
                  <th className="px-5 py-3.5">{t('adminUsers.columns.status')}</th>
                  <th className="px-5 py-3.5">{t('adminUsers.columns.joined')}</th>
                  <th className="px-5 py-3.5 text-right">{t('adminUsers.columns.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {users.map((u) => {
                  const isSelf = u.id === currentUser?.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700">
                            {u.username.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900">
                              {u.username}
                              {isSelf && (
                                <span className="ml-1.5 text-xs font-normal text-slate-400">
                                  {t('common.you')}
                                </span>
                              )}
                            </p>
                            <p className="truncate text-xs text-slate-500">{u.email}</p>
                          </div>
                        </div>
                      </td>

                      <td className="px-5 py-3.5 whitespace-nowrap">
                        {u.role === 'SUPER_ADMIN' ? (
                          <Badge tone="indigo">{t('roles.SUPER_ADMIN')}</Badge>
                        ) : (
                          <Badge tone="neutral">{t('roles.GENERAL_USER')}</Badge>
                        )}
                      </td>

                      <td className="px-5 py-3.5 whitespace-nowrap">
                        {u.isActive ? (
                          <Badge tone="emerald">
                            <CheckCircle2 className="h-3 w-3" />
                            {t('status.active')}
                          </Badge>
                        ) : (
                          <Badge tone="amber">{t('status.pending')}</Badge>
                        )}
                      </td>

                      <td className="px-5 py-3.5 whitespace-nowrap text-xs text-slate-500">
                        {formatLocalizedDate(u.createdAt, i18n.language)}
                      </td>

                      <td className="px-5 py-3.5 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant={u.isActive ? 'secondary' : 'primary'}
                            disabled={isSelf && u.isActive}
                            isLoading={togglingId === u.id}
                            onClick={() => handleToggleActive(u)}
                            title={
                              isSelf && u.isActive
                                ? t('adminUsers.cannotDeactivateSelf')
                                : u.isActive
                                  ? t('adminUsers.deactivate')
                                  : t('adminUsers.activate')
                            }
                          >
                            {u.isActive ? (
                              <>
                                <UserX className="h-3.5 w-3.5" />
                                {t('adminUsers.deactivate')}
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3.5 w-3.5" />
                                {t('adminUsers.activate')}
                              </>
                            )}
                          </Button>

                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            title={t('adminUsers.editUser')}
                            aria-label={`${t('adminUsers.editUser')} ${u.username}`}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>

                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => setDeleteTarget(u)}
                            title={
                              isSelf ? t('adminUsers.cannotDeleteSelf') : t('adminUsers.deleteUser')
                            }
                            aria-label={`${t('adminUsers.deleteUser')} ${u.username}`}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {meta.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
              <span>
                {t('common.pageOf', { page: meta.page, totalPages: meta.totalPages })}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={meta.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  {t('common.prev')}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  {t('common.next')}
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Edit User Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={t('adminUsers.editModalTitle')}
        description={
          editTarget ? t('adminUsers.editModalDesc', { email: editTarget.email }) : undefined
        }
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <label htmlFor="edit-username" className="block text-sm font-medium text-slate-700">
              {t('auth.usernameLabel')}
            </label>
            <input
              id="edit-username"
              type="text"
              required
              minLength={4}
              maxLength={20}
              value={editUsername}
              onChange={(e) => setEditUsername(e.target.value)}
              className="mt-1.5 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <label htmlFor="edit-email" className="block text-sm font-medium text-slate-700">
              {t('auth.emailLabel')}
            </label>
            <input
              id="edit-email"
              type="email"
              required
              value={editEmail}
              onChange={(e) => setEditEmail(e.target.value)}
              className="mt-1.5 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <label htmlFor="edit-role" className="block text-sm font-medium text-slate-700">
              {t('adminUsers.systemRoleLabel')}
            </label>
            <select
              id="edit-role"
              value={editRole}
              disabled={editTarget?.id === currentUser?.id}
              onChange={(e) => setEditRole(e.target.value as UserRole)}
              className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              <option value="GENERAL_USER">{t('roles.GENERAL_USER')}</option>
              <option value="SUPER_ADMIN">{t('roles.SUPER_ADMIN')}</option>
            </select>
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={editActive}
              disabled={editTarget?.id === currentUser?.id}
              onChange={(e) => setEditActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>{t('adminUsers.accountActiveLabel')}</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditTarget(null)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" isLoading={savingEdit}>
              {t('common.saveChanges')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        isLoading={deleting}
        title={t('adminUsers.deleteDialogTitle')}
        description={t('adminUsers.deleteDialogDesc', {
          username: deleteTarget?.username ?? '',
          email: deleteTarget?.email ?? '',
        })}
        confirmLabel={t('adminUsers.deleteUser')}
      />
    </div>
  );
}
