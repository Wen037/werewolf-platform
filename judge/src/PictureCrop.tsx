import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import type { PictureError } from '../shared/avatar.ts';
import { change, CIRCLE, shown, ZOOM_MAX, ZOOM_MIN, type Crop } from './crop.ts';
import { useLang } from './i18n.tsx';
import { uploadPicture } from './pictures.ts';
import { Sheet } from './ui.tsx';

const KEYS: Record<string, [number, number]> = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, -0.03], ArrowDown: [0, 0.03] };

/** Shows a photo behind a circle. What is in the circle becomes the avatar. */
export function PictureCrop({ picture, onClose, onDone }: { picture: HTMLCanvasElement; onClose: () => void; onDone: (avatar: string) => void }) {
  const { t } = useLang();
  const [crop, setCrop] = useState<Crop>({ x: 0.5, y: 0.5, zoom: 1 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PictureError | 'offline' | null>(null);
  const holder = useRef<HTMLDivElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  /** False once this is closed, so an upload that ends later changes nothing. */
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => { open.current = false; };
  }, []);
  useEffect(() => holder.current!.replaceChildren(picture), [picture]);

  /** The middle of the fingers, and how far apart they are. */
  const grip = () => {
    const [a, b = a] = [...fingers.current.values()];
    return { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2, apart: Math.hypot(a!.x - b!.x, a!.y - b!.y) };
  };
  const press = (e: PointerEvent<HTMLDivElement>) => {
    if (busy || fingers.current.size === 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (busy || !fingers.current.has(e.pointerId)) return;
    const before = grip();
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = grip();
    const wide = e.currentTarget.clientWidth;
    const grown = before.apart && now.apart ? now.apart / before.apart : 1;
    setCrop((c) => change(picture, c, c.zoom * grown, (now.x - before.x) / wide, (now.y - before.y) / wide));
  };
  const release = (e: PointerEvent) => void fingers.current.delete(e.pointerId);
  const key = (e: KeyboardEvent) => {
    const step = KEYS[e.key];
    if (!step || busy) return;
    e.preventDefault();
    setCrop((c) => change(picture, c, c.zoom, ...step));
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    const done = await uploadPicture(picture, crop);
    if (!open.current) return;
    setBusy(false);
    if ('error' in done) setError(done.error);
    else onDone(done.avatar);
  };

  const { width, height } = shown(picture, crop.zoom);
  // Outside any form, so that Enter on the slider does not send that form.
  return createPortal(
    <Sheet onClose={onClose}>
      <h2 className="text-xl">{t.cropTitle}</h2>
      <p id="crop-note">{t.cropNote}</p>
      <div
        role="group"
        tabIndex={0}
        aria-label={t.cropPicture}
        aria-describedby="crop-note"
        onPointerDown={press}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onKeyDown={key}
        className="relative mx-auto aspect-square w-[clamp(9rem,84dvh-19rem,100%)] flex-none cursor-grab touch-none overflow-hidden rounded-xl bg-night select-none active:cursor-grabbing"
      >
        <div
          ref={holder}
          className="absolute *:block *:size-full"
          style={{ width: `${width * 100}%`, height: `${height * 100}%`, left: `${(0.5 - crop.x * width) * 100}%`, top: `${(0.5 - crop.y * height) * 100}%` }}
        />
        <div data-circle className="pointer-events-none absolute rounded-full shadow-[0_0_0_100vmax_rgb(0_0_0/0.6)] outline-3 outline-gold" style={{ inset: `${((1 - CIRCLE) / 2) * 100}%` }} />
      </div>
      <label className="flex min-h-11 items-center gap-3 font-bold">
        {t.cropZoom}
        <input
          type="range"
          min={ZOOM_MIN * 100}
          max={ZOOM_MAX * 100}
          disabled={busy}
          value={Math.round(crop.zoom * 100)}
          onChange={(e) => { const zoom = Number(e.target.value) / 100; setCrop((c) => change(picture, c, zoom)); }}
          className="min-h-11 min-w-0 flex-1 accent-gold"
        />
        <span className="w-12 text-right tabular-nums">{Math.round(crop.zoom * 100)}%</span>
      </label>
      {error && <p role="alert" className="text-[15px] font-bold text-wolf">✕ {error === 'offline' ? t.offlineError : t.pictureErrors[error]}</p>}
      <div className="grid grid-cols-2 gap-3">
        <button type="button" disabled={busy} onClick={onClose} className="btn btn-line">{t.cancel}</button>
        <button type="button" disabled={busy} data-on={busy || undefined} onClick={() => void save()} className="btn btn-gold">{busy ? t.saving : t.signInNameSave}</button>
      </div>
    </Sheet>,
    document.body,
  );
}
