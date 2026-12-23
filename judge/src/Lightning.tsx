import { useEffect, useState } from 'react';

const BOLT = 'M50 0 L20 80 L60 80 L10 180 L50 180 L0 300';
const FLASH_MS = 700;

/**
 * One flash every 8 to 20 seconds, as on the old werewolf.sg; with `once`, a single flash right away.
 * Sits behind the text of a parent with the `isolate` class. Never shown on phones at night.
 */
export function Lightning({ once = false }: { once?: boolean }) {
  const [bolt, setBolt] = useState<{ x: number; scale: number; turn: number } | null>(null);
  useEffect(() => {
    let timer: number;
    const strike = () => {
      setBolt({ x: 10 + Math.random() * 80, scale: 0.8 + Math.random() * 0.5, turn: Math.random() * 30 - 15 });
      timer = window.setTimeout(() => {
        setBolt(null);
        if (!once) timer = window.setTimeout(strike, 8_000 + Math.random() * 12_000);
      }, FLASH_MS);
    };
    timer = window.setTimeout(strike, once ? 0 : 5_000);
    return () => window.clearTimeout(timer);
  }, [once]);
  if (!bolt) return null;
  return (
    <div aria-hidden className="lightning pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#93c5fd]/12">
      <svg viewBox="0 0 100 300" fill="none" className="absolute -top-[8vh] h-[85vh] origin-top overflow-visible" style={{ left: `${bolt.x}%`, transform: `rotate(${bolt.turn}deg) scale(${bolt.scale})` }}>
        <path d={BOLT} stroke="#93c5fd" strokeOpacity="0.45" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        <path d={BOLT} stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
