/** Unique enough ids for the mock backend (a real backend uses database ids). */
export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** Small deterministic random generator so the demo seed is the same on every machine. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** SB-YYMMDD-NNNN */
export function createOrderNumber(date: Date, random: () => number = Math.random): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  const stamp = `${String(date.getFullYear()).slice(2)}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  return `SB-${stamp}-${Math.floor(1000 + random() * 9000)}`;
}
