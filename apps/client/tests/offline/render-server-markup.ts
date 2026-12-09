import type { ReactNode } from 'react';
import { renderToReadableStream } from 'react-dom/server';

/** Resolve async Server Components the same way the Next server does before browser layout checks. */
export async function renderServerMarkup(element: ReactNode): Promise<string> {
  const stream = await renderToReadableStream(element);
  await stream.allReady;
  return new Response(stream).text();
}
