const day = 24 * 60 * 60 * 1000;
const maxIdle = 7 * day;
const maxAge = 30 * day;

export function sessionExpiry(startedAt: Date, now: Date): Date {
  return new Date(
    Math.min(now.getTime() + maxIdle, startedAt.getTime() + maxAge),
  );
}
