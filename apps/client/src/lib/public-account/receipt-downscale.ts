import { PAYMENT_RECEIPT_TYPES } from '@kamito/shared';

/** Server actions cap a body at 1 MB; the API takes 1 MiB. Aim well below both. */
export const RECEIPT_TARGET_BYTES = 900_000;
/** First try keeps a phone photo readable; the second is the fallback for very detailed images. */
export const RECEIPT_STEPS = [{ maxSide: 1600, quality: 0.82 }, { maxSide: 1280, quality: 0.7 }] as const;

export const isReceiptType = (type: string): boolean => (PAYMENT_RECEIPT_TYPES as readonly string[]).includes(type);

/** Longest side down to `maxSide`, ratio kept, never enlarged, never a zero side. */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const encode = (canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> =>
  new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));

/** Through <img>, which applies the photo's EXIF orientation in every engine (createImageBitmap does not in Safari). */
async function decodeImage(file: File): Promise<HTMLImageElement | null> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Browser only. Decodes the picked image, redraws it on a white canvas (transparent PNGs stay readable) and
 * re-encodes it as JPEG, which also drops EXIF data such as the photo location. Returns null when the browser
 * cannot decode the file (HEIC, for one) or the result is still above the target.
 */
export async function downscaleReceipt(file: File): Promise<Blob | null> {
  const image = await decodeImage(file);
  if (!image) return null;
  for (const { maxSide, quality } of RECEIPT_STEPS) {
    const size = fitWithin(image.naturalWidth, image.naturalHeight, maxSide);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, size.width, size.height);
    context.drawImage(image, 0, 0, size.width, size.height);
    const blob = await encode(canvas, quality);
    if (blob && blob.size <= RECEIPT_TARGET_BYTES) return blob;
  }
  return null;
}
