import { useEffect, useState } from 'react';

/** true di layar HP (< 640px). */
export function useHp(): boolean {
  const q = '(max-width: 639px)';
  const [hp, setHp] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(q).matches);
  useEffect(() => {
    const m = window.matchMedia?.(q); if (!m) return undefined;
    const f = () => setHp(m.matches); m.addEventListener?.('change', f); return () => m.removeEventListener?.('change', f);
  }, []);
  return hp;
}
