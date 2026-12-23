import type { PictureError } from '../shared/avatar.ts';

const SIDE = 256;

/** Cuts a square from the middle and makes it small. The new file has none of the old one's details, such as where the photo was taken. */
async function shrink(file: File): Promise<Blob | null> {
  try {
    const picture = await createImageBitmap(file);
    const side = Math.min(picture.width, picture.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIDE;
    const pen = canvas.getContext('2d')!;
    pen.fillStyle = '#cfc6e6';
    pen.fillRect(0, 0, SIDE, SIDE);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, SIDE, SIDE);
    picture.close();
    return await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
  } catch {
    return null;
  }
}

export async function uploadPicture(file: File): Promise<{ avatar: string } | { error: PictureError | 'offline' }> {
  const small = await shrink(file);
  if (!small) return { error: 'badPicture' };
  try {
    const res = await fetch('/api/pictures', { method: 'POST', body: small });
    return await res.json();
  } catch {
    return { error: 'offline' };
  }
}
