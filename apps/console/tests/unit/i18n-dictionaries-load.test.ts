import { describe, expect, test } from 'bun:test'
import {
  ensureLanguageDictionary,
  getLanguageDictionary,
} from '@/lib/i18n/dictionaries/load'
import { translateText } from '@/lib/i18n/translate'

describe('language dictionaries', () => {
  test('english never loads a dictionary and passes strings through', async () => {
    expect(await ensureLanguageDictionary('en')).toBeUndefined()
    expect(getLanguageDictionary('en')).toBeUndefined()
    expect(translateText('Error', 'en')).toBe('Error')
  })

  test('hebrew translates after the dictionary chunk loads', async () => {
    const dictionary = await ensureLanguageDictionary('he')
    expect(dictionary?.Error).toBe('שגיאה')
    expect(translateText('Error', 'he')).toBe('שגיאה')
    expect(translateText('Error', 'en')).toBe('Error')
  })

  test('Arabic uses the shared labels and preserves unknown text', async () => {
    await ensureLanguageDictionary('ar')
    expect(translateText('Verify', 'ar')).toBe('التحقّق')
    expect(translateText('Advanced settings', 'ar')).toBe('الإعدادات المتقدمة')
    expect(translateText('Leave blank to auto-generate', 'ar')).toBe(
      'اتركه فارغًا للإنشاء تلقائيًا',
    )
    expect(translateText('New Password', 'ar')).toBe('كلمة المرور الجديدة')
    expect(translateText('Show value', 'ar')).toBe('إظهار القيمة')
    expect(translateText('Wed', 'ar')).toBe('الأربعاء')
    expect(translateText('PM', 'ar')).toBe('م')
    expect(translateText('Build duration', 'ar')).toBe('مدة البناء')
    expect(translateText('Feedback inbox', 'ar')).toBe(
      'صندوق ملاحظات المستخدمين',
    )
    expect(translateText('constructor', 'ar')).toBe('constructor')
  })
})
