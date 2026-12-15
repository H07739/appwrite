import {
  loadDebugOverrides,
  type DebugLanguageOverride,
} from '@/lib/debug-overrides'

export type SupportedLanguage = DebugLanguageOverride

export const UI_LANGUAGE_LABELS: Record<SupportedLanguage, string> = {
  en: 'English',
  ar: 'العربية',
  he: 'עברית',
  ja: '日本語',
}

/**
 * Resolve a stored language preference to a concrete language.
 * Defaults to English when unset or invalid.
 */
export function resolveLanguagePreference(
  preference: DebugLanguageOverride | string,
): SupportedLanguage {
  if (
    preference === 'en' ||
    preference === 'he' ||
    preference === 'ja' ||
    preference === 'ar'
  ) {
    return preference
  }
  return 'en'
}

/**
 * Current active UI language from the stored preference.
 * Safe to call outside React and during SSR.
 */
export function getActiveLanguage(): SupportedLanguage {
  return resolveLanguagePreference(loadDebugOverrides().language)
}
