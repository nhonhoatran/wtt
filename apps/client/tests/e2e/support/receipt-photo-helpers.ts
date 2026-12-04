import type { Page } from '@playwright/test';

/** Sets a 4000x3000 random-noise PNG (about 40 MB, far above the 1 MB cap) on the file input with this label, as a phone photo would arrive. */
export async function attachNoisePhoto(page: Page, label: string): Promise<void> {
  await page.evaluate(async (label) => {
    const canvas = document.createElement('canvas');
    canvas.width = 4000;
    canvas.height = 3000;
    const context = canvas.getContext('2d')!;
    const image = context.createImageData(4000, 3000);
    for (let offset = 0; offset < image.data.length; offset += 65_536) crypto.getRandomValues(image.data.subarray(offset, offset + 65_536));
    for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
    context.putImageData(image, 0, 0);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
    const transfer = new DataTransfer();
    transfer.items.add(new File([blob], 'photo.png', { type: 'image/png' }));
    const input = [...document.querySelectorAll('label')].find((l) => l.textContent === label)!.control as HTMLInputElement;
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, label);
}

/** From now on records the size of every file a server action posts; the returned function reads the sizes. */
export async function trackPostedFiles(page: Page): Promise<() => Promise<number[]>> {
  type Sent = { __sent: number[] };
  await page.evaluate(() => {
    const send = window.fetch.bind(window);
    (window as unknown as Sent).__sent = [];
    window.fetch = (input, init) => {
      if (init?.body instanceof FormData) for (const [, value] of init.body) if (value instanceof File) (window as unknown as Sent).__sent.push(value.size);
      return send(input, init);
    };
  });
  return () => page.evaluate(() => (window as unknown as Sent).__sent);
}
