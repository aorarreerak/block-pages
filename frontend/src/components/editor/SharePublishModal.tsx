import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Lock,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../contexts/ToastContext';
import { translateApiError } from '../../i18n/errorTranslator';
import { pagesApi } from '../../lib/api';
import type { PageDetail, PagePermissionItem, PageRole } from '../../types/api';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Skeleton } from '../ui/EmptyState';

export function SharePublishModal({
  open,
  page,
  onClose,
  onPageUpdated,
}: {
  open: boolean;
  page: PageDetail;
  onClose: () => void;
  onPageUpdated: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();

  const [permissions, setPermissions] = useState<PagePermissionItem[]>([]);
  const [loadingPerms, setLoadingPerms] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<PageRole>('VIEWER');
  const [inviting, setInviting] = useState(false);

  const [togglingPublish, setTogglingPublish] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const publicUrl =
    page.isPublished && page.publicSlug
      ? `${window.location.origin}/p/${page.publicSlug}`
      : null;

  const loadPermissions = useCallback(async () => {
    if (!open) return;
    setLoadingPerms(true);
    setError(null);
    try {
      const res = await pagesApi.listPermissions(page.id);
      setPermissions(res.data);
    } catch (err) {
      setError(translateApiError(err, t));
    } finally {
      setLoadingPerms(false);
    }
  }, [open, page.id, t]);

  useEffect(() => {
    void loadPermissions();
  }, [loadPermissions]);

  async function handleTogglePublish() {
    setTogglingPublish(true);
    setError(null);
    try {
      const next = !page.isPublished;
      await pagesApi.update(page.id, { isPublished: next });
      toast('success', next ? t('sharing.publishedToast') : t('sharing.unpublishedToast'));
      await onPageUpdated();
    } catch (err) {
      setError(translateApiError(err, t));
    } finally {
      setTogglingPublish(false);
    }
  }

  async function handleCopyLink() {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  }

  async function handleShare(e: FormEvent) {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    setError(null);
    try {
      await pagesApi.share(page.id, {
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      toast('success', t('sharing.sharedToast'));
      setInviteEmail('');
      await loadPermissions();
    } catch (err) {
      setError(translateApiError(err, t));
    } finally {
      setInviting(false);
    }
  }

  async function handleRoleChange(userId: string, nextRole: PageRole) {
    setBusyUserId(userId);
    setError(null);
    try {
      await pagesApi.updatePermission(page.id, userId, nextRole);
      toast('success', t('sharing.roleUpdatedToast'));
      await loadPermissions();
    } catch (err) {
      setError(translateApiError(err, t));
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleRevoke(userId: string) {
    setBusyUserId(userId);
    setError(null);
    try {
      await pagesApi.revokePermission(page.id, userId);
      toast('success', t('sharing.revokedToast'));
      await loadPermissions();
    } catch (err) {
      setError(translateApiError(err, t));
    } finally {
      setBusyUserId(null);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('sharing.title')}
      description={t('sharing.description')}
    >
      <div className="space-y-5">
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Section 1: Public Page */}
        <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  page.isPublished
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-200/80 text-slate-600'
                }`}
              >
                {page.isPublished ? <Globe className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {t('sharing.publicSectionTitle')}
                </p>
                <p className="text-xs text-slate-500">
                  {page.isPublished
                    ? t('sharing.publicEnabledDesc')
                    : t('sharing.publicDisabledDesc')}
                </p>
              </div>
            </div>

            <Button
              type="button"
              size="sm"
              variant={page.isPublished ? 'secondary' : 'primary'}
              isLoading={togglingPublish}
              onClick={() => void handleTogglePublish()}
            >
              {page.isPublished ? t('sharing.unpublishButton') : t('sharing.publishButton')}
            </Button>
          </div>

          {publicUrl && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  readOnly
                  value={publicUrl}
                  aria-label="Public page URL"
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none"
                />
                <Button type="button" size="sm" variant="secondary" onClick={handleCopyLink}>
                  {copiedLink ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedLink ? t('sharing.linkCopied') : t('sharing.copyLink')}
                </Button>
              </div>
              <a
                href={publicUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {t('sharing.openPublicPage')}
              </a>
            </div>
          )}
        </div>

        {/* Section 2: Share with Team Members */}
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {t('sharing.membersSectionTitle')}
          </p>

          <form onSubmit={handleShare} className="flex flex-col gap-2 sm:flex-row">
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder={t('sharing.emailPlaceholder')}
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            <select
              aria-label="Permission role"
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as PageRole)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="VIEWER">{t('roles.VIEWER')}</option>
              <option value="EDITOR">{t('roles.EDITOR')}</option>
            </select>
            <Button type="submit" size="sm" isLoading={inviting} disabled={!inviteEmail.trim()}>
              <UserPlus className="h-3.5 w-3.5" />
              {t('sharing.inviteButton')}
            </Button>
          </form>

          <div className="max-h-52 space-y-2 overflow-y-auto pt-1">
            {loadingPerms ? (
              <div className="space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : permissions.length === 0 ? (
              <p className="py-3 text-center text-xs text-slate-400">{t('sharing.noMembers')}</p>
            ) : (
              permissions.map((perm) => (
                <div
                  key={perm.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-900">
                      {perm.user.username}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">{perm.user.email}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <select
                      aria-label={`Role for ${perm.user.username}`}
                      value={perm.role}
                      disabled={busyUserId === perm.userId}
                      onChange={(e) =>
                        void handleRoleChange(perm.userId, e.target.value as PageRole)
                      }
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="VIEWER">{t('roles.VIEWER')}</option>
                      <option value="EDITOR">{t('roles.EDITOR')}</option>
                    </select>

                    <button
                      type="button"
                      disabled={busyUserId === perm.userId}
                      onClick={() => void handleRevoke(perm.userId)}
                      title={t('sharing.removeAccess')}
                      aria-label={`${t('sharing.removeAccess')} ${perm.user.username}`}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
