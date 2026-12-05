import { DEFAULT_LOCALE, isLocale, type Locale } from './locales';

/**
 * Text of the error and not-found boundaries. Both are client components, and importing the runtime
 * dictionary there would ship `vi.json` and `en.json` whole to the browser. The JSON stays the single
 * source: tests/unit/boundary-copy.test.ts fails when this copy drifts from it.
 */
export const boundaryCopy = {
  vi: {
    error: { title: 'Đã có lỗi khi tải trang', body: 'Vui lòng thử lại sau ít phút.', retry: 'Thử lại' },
    notFound: { title: 'Không tìm thấy trang', body: 'Trang này không tồn tại hoặc chưa được công bố.', home: 'Về trang chủ' },
  },
  en: {
    error: { title: 'Something went wrong', body: 'Please try again in a moment.', retry: 'Try again' },
    notFound: { title: 'Page not found', body: 'This page does not exist or has not been published yet.', home: 'Back to home' },
  },
} as const satisfies Record<Locale, unknown>;

/** The locale for a route param that may be missing or not a supported one. */
export function boundaryLocale(locale: string | undefined): Locale {
  return locale && isLocale(locale) ? locale : DEFAULT_LOCALE;
}

/** The copy for a route param that may be missing or not a supported locale. */
export function boundaryCopyFor(locale: string | undefined) {
  return boundaryCopy[boundaryLocale(locale)];
}
