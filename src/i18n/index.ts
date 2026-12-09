/**
 * Đa ngôn ngữ. Thêm ngôn ngữ mới:
 *   1. tạo src/i18n/<mã>.ts với kiểu Dict (TypeScript báo lỗi nếu thiếu khóa),
 *   2. thêm vào LOCALES, LOCALE_TAG và dictionaries bên dưới.
 * Mọi trang tự sinh dưới /<mã>/..., kèm hreflang và sitemap.
 */
import { vi } from './vi';
import { en } from './en';
import { es } from './es';

export type I18nKey = keyof typeof vi;
export type Dict = Record<I18nKey, string>;

export const LOCALES = ['vi', 'en', 'es'] as const;
export type Lang = (typeof LOCALES)[number];
export const DEFAULT_LANG: Lang = 'vi';

/** Thẻ BCP 47 cho Intl (số, ngày, tên quốc gia) và hreflang. */
export const LOCALE_TAG: Record<Lang, string> = { vi: 'vi-VN', en: 'en-GB', es: 'es-ES' };

const dictionaries: Record<Lang, Dict> = { vi, en, es };

export const isLang = (x: unknown): x is Lang => LOCALES.includes(x as Lang);

const fill = (s: string, vars: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));

export function useTranslations(lang: Lang) {
  const dict = dictionaries[lang];
  const tag = LOCALE_TAG[lang];
  const plural = new Intl.PluralRules(tag);
  let regions: Intl.DisplayNames | null = null;

  const t = (key: I18nKey | string, vars: Record<string, string | number> = {}) =>
    fill((dict as Record<string, string>)[key] ?? (vi as Record<string, string>)[key] ?? key, vars);

  const num = (v: number, opts: Intl.NumberFormatOptions = {}) => new Intl.NumberFormat(tag, opts).format(v);

  return {
    lang,
    tag,
    t,
    num,
    /** Số nhiều: chuỗi dạng "một|nhiều"; chọn theo Intl.PluralRules. */
    tn(key: I18nKey, n: number) {
      const forms = t(key, { n: num(n) }).split('|');
      return plural.select(n) === 'one' || forms.length === 1 ? forms[0] : forms[forms.length - 1];
    },
    date: (iso: string) => new Date(iso.length === 10 ? iso + 'T00:00:00Z' : iso)
      .toLocaleDateString(tag, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }),
    /** Ngày ngắn không có năm: "5 thg 12", "5 Dec", "5 dic" */
    shortDate: (iso: string) => new Date(iso + 'T00:00:00Z')
      .toLocaleDateString(tag, { timeZone: 'UTC', day: 'numeric', month: 'short' }),
    /** Ngày dạng số: 09/12/2026 */
    numericDate: (iso: string) => new Date(iso.length === 10 ? iso + 'T00:00:00Z' : iso)
      .toLocaleDateString(tag, { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' }),
    dateTime: (iso: string) => new Date(iso)
      .toLocaleString(tag, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' UTC',
    /** Tên quốc gia/đội tuyển theo ngôn ngữ, từ mã ISO ("PT" → "Bồ Đào Nha"). */
    country(code: string) {
      if (code.includes('-')) return t(`country.${code}`);
      try {
        regions ??= new Intl.DisplayNames([tag], { type: 'region' });
        return regions.of(code) ?? code;
      } catch {
        return code;
      }
    },
    position: (code: string) => t(`position.${code}`),
  };
}

export type Translator = ReturnType<typeof useTranslations>;
