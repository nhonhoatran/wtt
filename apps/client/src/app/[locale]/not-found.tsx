'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { boundaryCopyFor, boundaryLocale } from '../../i18n/boundary-copy';

export default function NotFound() {
  const params = useParams<{ locale?: string }>();
  const locale = boundaryLocale(params.locale);
  const t = boundaryCopyFor(locale).notFound;
  return (
    <main id="content" className="container">
      <h1>{t.title}</h1>
      <p>{t.body}</p>
      <Link href={`/${locale}`}>{t.home}</Link>
    </main>
  );
}
