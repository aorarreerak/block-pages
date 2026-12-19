import type { EffectivePageRole } from '../types/api';

export function canEditPage(role: EffectivePageRole): boolean {
  return role === 'SUPER_ADMIN' || role === 'OWNER' || role === 'EDITOR';
}

export function canDeletePage(role: EffectivePageRole): boolean {
  return role === 'SUPER_ADMIN' || role === 'OWNER';
}

export function getRoleBadge(role: EffectivePageRole): {
  label: string;
  tone: 'indigo' | 'emerald' | 'sky' | 'neutral';
} {
  switch (role) {
    case 'SUPER_ADMIN':
      return { label: 'Super Admin', tone: 'indigo' };
    case 'OWNER':
      return { label: 'Owner', tone: 'emerald' };
    case 'EDITOR':
      return { label: 'Editor', tone: 'sky' };
    case 'VIEWER':
      return { label: 'Viewer', tone: 'neutral' };
  }
}

export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}
