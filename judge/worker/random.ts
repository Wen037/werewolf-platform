export const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;

export function randomBelow(n: number) {
  const limit = Math.floor(2 ** 32 / n) * n;
  for (;;) {
    const x = randomSeed();
    if (x < limit) return x % n;
  }
}

export function randomToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}
