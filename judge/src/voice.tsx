import { useEffect, useRef, useState } from 'react';
import type { Lang } from '../shared/boards.ts';
import type { ClientMessage, Stage } from '../shared/protocol.ts';
import { steps } from '../shared/steps.ts';
import { dayTexts } from './day-text.ts';
import { useLang } from './i18n.tsx';
import { Sheet } from './ui.tsx';

type Texts = ReturnType<typeof useLang>['t'];

/** What the judge says in this stage. The big screen shows the same words. */
export function lineFor(stage: Stage, t: Texts, lang: Lang): string {
  if (stage.kind === 'cards') return t.say.cards;
  if (stage.kind !== 'night') return dayTexts[lang].say(stage);
  if (stage.part === 'fall') return t.say.fall;
  const step = steps[stage.step]!;
  if (stage.step === 'luckyNotice') return stage.part === 'act' ? t.say.notice : t.say.noticeClose;
  return stage.part === 'act' ? t.say.open(step.name[lang], step.ask[lang]) : t.say.close(step.name[lang]);
}

function speak(text: string, lang: Lang, volume: number) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const words = new SpeechSynthesisUtterance(text);
  words.lang = lang === 'zh' ? 'zh-CN' : 'en-US';
  words.rate = 0.9;
  words.volume = volume / 100;
  window.speechSynthesis.speak(words);
}

export interface Voice {
  on: boolean;
  volume: number;
  setVolume: (v: number) => void;
  toggle: () => void;
  test: () => void;
}

/** Reads each stage aloud once. Phones only allow sound after a tap, so it always starts off. */
export function useVoice(stage: Stage | undefined, live: boolean, send: (m: ClientMessage) => void): Voice {
  const { t, lang } = useLang();
  const [on, setOn] = useState(false);
  const [volume, setVolume] = useState(80);
  // Somebody withdrawing changes the stage, but not enough to say it all again.
  const key = stage ? JSON.stringify(stage.kind === 'campaign' ? [stage.kind, stage.day, stage.clockwise] : stage.kind === 'exit' ? [stage.kind, stage.day] : stage) : '';
  const spoken = useRef('');

  useEffect(() => {
    if (live) send({ type: 'sound', on });
  }, [live, on, send]);

  useEffect(() => {
    if (spoken.current === key) return;
    spoken.current = key;
    if (on && stage) speak(lineFor(stage, t, lang), lang, volume);
  }, [key, on, stage, t, lang, volume]);

  const turnOn = () => {
    setOn(true);
    speak(t.voiceSample, lang, volume);
  };
  return { on, volume, setVolume, test: turnOn, toggle: () => (on ? setOn(false) : turnOn()) };
}

export function VoiceSheet({ voice, onClose }: { voice: Voice; onClose: () => void }) {
  const { t } = useLang();
  return (
    <Sheet onClose={onClose}>
      <h2 className="text-xl">{t.voice}</h2>
      <p className="text-sm text-muted">{t.voiceSub}</p>
      <button type="button" aria-pressed={voice.on} onClick={voice.toggle} className={`btn ${voice.on ? 'bg-ink text-white' : 'btn-line'}`}>
        {voice.on ? t.voiceOn : t.voiceOff}
      </button>
      <VolumeSlider voice={voice} />
      <button type="button" onClick={voice.test} className="btn btn-gold">{t.voiceTest}</button>
      <p className="text-sm text-muted">{t.voiceMute}</p>
      <button type="button" onClick={onClose} className="btn bg-rule text-ink">{t.close}</button>
    </Sheet>
  );
}

export function VolumeSlider({ voice }: { voice: Voice }) {
  const { t } = useLang();
  return (
    <label className="flex min-h-11 items-center gap-3 font-bold">
      {t.volume}
      <input type="range" min={10} max={100} step={10} value={voice.volume} onChange={(e) => voice.setVolume(Number(e.target.value))} className="min-w-0 flex-1 accent-wolf" />
      <span className="w-12 text-right tabular-nums">{voice.volume}%</span>
    </label>
  );
}
