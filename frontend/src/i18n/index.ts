import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import th from './locales/th.json';

export type AppLanguage = 'en' | 'th';

const LANG_STORAGE_KEY = 'block_pages_lang';

function getInitialLanguage(): AppLanguage {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'th' || saved === 'en') {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'en';
}

function applyDocumentLang(lang: string) {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang === 'th' ? 'th' : 'en';
  }
}

const initialLanguage = getInitialLanguage();

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    th: { translation: th },
  },
  lng: initialLanguage,
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
});

applyDocumentLang(initialLanguage);

i18n.on('languageChanged', (lng) => {
  const normalized: AppLanguage = lng === 'th' ? 'th' : 'en';
  applyDocumentLang(normalized);
  try {
    localStorage.setItem(LANG_STORAGE_KEY, normalized);
  } catch {
    // Ignore storage access errors
  }
});

export function setAppLanguage(lang: AppLanguage) {
  void i18n.changeLanguage(lang);
}

export default i18n;
