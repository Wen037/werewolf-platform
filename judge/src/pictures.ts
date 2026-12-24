import type { PictureError } from '../shared/avatar.ts';
import { cutOut, type Crop } from './crop.ts';

const SIDE = 256;
/** Enough for a sharp avatar at any zoom. A phone's full photo would make dragging slow. */
const SHORT_SIDE = 1024;
const LONG_SIDE = 4096;

/** Opens a photo the right way up and makes a large one smaller. Null when the browser cannot read it. */
export async function openPicture(file: File): Promise<HTMLCanvasElement | null> {
  const address = URL.createObjectURL(file);
  try {
    const photo = new Image();
    photo.src = address;
    await photo.decode();
    const { naturalWidth: width, naturalHeight: height } = photo;
    const scale = Math.min(1, SHORT_SIDE / Math.min(width, height), LONG_SIDE / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    draw(canvas, photo, 0, 0, width, height);
    return canvas;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(address);
  }
}

function draw(canvas: HTMLCanvasElement, from: CanvasImageSource, left: number, top: number, width: number, height: number) {
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = '#cfc6e6';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(from, left, top, width, height, 0, 0, canvas.width, canvas.height);
}

/** Sends only the part in the circle, small. The new file has none of the old one's details, such as where the photo was taken. */
export async function uploadPicture(picture: HTMLCanvasElement, crop: Crop): Promise<{ avatar: string } | { error: PictureError | 'offline' }> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIDE;
  const { left, top, side } = cutOut(picture, crop);
  draw(canvas, picture, left, top, side, side);
  const small = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
  if (!small) return { error: 'badPicture' };
  try {
    const res = await fetch('/api/pictures', { method: 'POST', body: small });
    return await res.json();
  } catch {
    return { error: 'offline' };
  }
}
