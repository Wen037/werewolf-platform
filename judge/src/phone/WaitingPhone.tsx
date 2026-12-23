import { useLang } from '../i18n.tsx';
import { PhoneFrame } from '../ui.tsx';
import { StatusLine } from './StatusLine.tsx';
import type { PhoneProps } from './types.ts';

/** The night waits for the voice. Every phone shows exactly this, and any of them can become the voice. */
export function WaitingPhone({ night, live, waiting, error, send, onVoice }: PhoneProps & { night: number; onVoice: () => void }) {
  const { t } = useLang();
  return (
    <PhoneFrame night rose title={t.night(night)} sub={t.closeEyes}>
      <main className="flex flex-1 flex-col justify-center gap-4 px-5 pb-5 text-center">
        <h1 className="text-[26px]">{t.voiceGone}</h1>
        <p className="text-[#a89eca]">{t.voiceGoneText}</p>
        <StatusLine live={live} waiting={waiting} error={error} />
        <button type="button" disabled={!live} onClick={onVoice} className="btn btn-night">{t.voiceHere}</button>
        <button type="button" disabled={!live || waiting.length > 0} onClick={() => send({ type: 'carryOn' })} className="min-h-11 text-sm font-bold underline">{waiting.length ? t.sending : t.voiceSkip}</button>
      </main>
    </PhoneFrame>
  );
}
