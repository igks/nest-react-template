const maxEntries = 10_000;

export class ExpiringMap<T> {
  private readonly entries = new Map<string, { value: T; expiresAt: number }>();

  constructor(private readonly lifetime: number) {}

  get size(): number {
    return this.entries.size;
  }

  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    return entry && entry.expiresAt > Date.now() ? entry.value : undefined;
  }

  set(key: string, value: T): void {
    this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: Date.now() + this.lifetime });
    if (this.entries.size > maxEntries) {
      const [oldest] = this.entries.keys();
      this.entries.delete(oldest!);
    }
  }

  delete(key: string): void {
    this.entries.delete(key);
  }
}
