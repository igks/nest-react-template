import { useCallback, useEffect, useState } from 'react';

export function useCountdown(seconds: number) {
  const [now, setNow] = useState(() => Date.now());
  const [end, setEnd] = useState(now + seconds * 1000);
  const secondsLeft = Math.max(0, Math.ceil((end - now) / 1000));
  const running = secondsLeft > 0;

  useEffect(() => {
    if (!running) {
      return;
    }
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running, end]);

  const restart = useCallback(() => {
    const start = Date.now();
    setNow(start);
    setEnd(start + seconds * 1000);
  }, [seconds]);

  return { secondsLeft, restart };
}
