import type { EffectivePageRole } from '../types/api';

export function canEditPage(role: EffectivePageRole): boolean {
  return role === 'SUPER_ADMIN' || role === 'OWNER' || role === 'EDITOR';
}

export function canDeletePage(role: EffectivePageRole): boolean {
  return role === 'SUPER_ADMIN' || role === 'OWNER';
}

export function getRoleBadgeTone(role: EffectivePageRole): 'indigo' | 'emerald' | 'sky' | 'neutral' {
  switch (role) {
    case 'SUPER_ADMIN':
      return 'indigo';
    case 'OWNER':
      return 'emerald';
    case 'EDITOR':
      return 'sky';
    case 'VIEWER':
      return 'neutral';
  }
}

export function formatLocalizedDate(iso: string, language: string): string {
  const date = new Date(iso);
  const locale = language === 'th' ? 'th-TH' : 'en-US';
  return date.toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}
