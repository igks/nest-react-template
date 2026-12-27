import { hashPassword, verifyPassword } from './password-hasher.js';

describe('password hashing', () => {
  it('uses Argon2id with at least the OWASP minimum', async () => {
    const hash = await hashPassword('correct horse battery');
    const [, algorithm, , settings] = hash.split('$');
    const { m, t, p } = Object.fromEntries(
      settings!.split(',').map((setting) => setting.split('=')),
    );
    expect(algorithm).toBe('argon2id');
    expect(Number(m)).toBeGreaterThanOrEqual(19_456);
    expect(Number(t)).toBeGreaterThanOrEqual(2);
    expect(Number(p)).toBe(1);
  });

  it('salts each hash', async () => {
    const password = 'correct horse battery';
    const first = await hashPassword(password);
    const second = await hashPassword(password);
    expect(first).not.toBe(second);
  });

  it('keeps every character of the password', async () => {
    const password = `  Pässwörd 🎉 ${'x'.repeat(100)}`;
    const hash = await hashPassword(password);
    expect(await verifyPassword(hash, password)).toBe(true);
    for (const wrong of [
      password.trim(),
      password.toLowerCase(),
      password.slice(0, -1),
    ]) {
      expect(await verifyPassword(hash, wrong)).toBe(false);
    }
  });

  it('refuses every password for an account that does not exist', async () => {
    expect(await verifyPassword(undefined, 'correct horse battery')).toBe(
      false,
    );
  });

  it('takes similar time whether the account exists or not', async () => {
    const hash = await hashPassword('correct horse battery');
    const fastest = async (passwordHash?: string): Promise<number> => {
      const times: number[] = [];
      for (let i = 0; i < 7; i++) {
        const start = performance.now();
        await verifyPassword(passwordHash, 'some other password');
        times.push(performance.now() - start);
      }
      return Math.min(...times);
    };
    const ratio = (await fastest()) / (await fastest(hash));
    expect(ratio).toBeGreaterThan(0.5);
    expect(ratio).toBeLessThan(2);
  });
});
