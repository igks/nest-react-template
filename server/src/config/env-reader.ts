// Collects every problem, so one failed start lists all of them.
// Problems contain variable names and rules, never values.
export class EnvReader {
  private readonly problems: string[] = [];

  constructor(private readonly env: NodeJS.ProcessEnv) {}

  get production(): boolean {
    return this.env.NODE_ENV === 'production';
  }

  // An empty value counts as not set.
  optional(name: string): string | undefined {
    return this.env[name] || undefined;
  }

  required(name: string): string {
    const value = this.optional(name);
    if (value === undefined) {
      this.fail(name, 'is missing');
    }
    return value ?? '';
  }

  port(name: string, fallback?: string): number {
    const value = this.optional(name) ?? fallback ?? this.required(name);
    const valid = /^[1-9]\d{0,4}$/.test(value) && Number(value) <= 65535;
    if (value && !valid) {
      this.fail(name, 'must be a port number');
    }
    return Number(value);
  }

  boolean(name: string, fallback?: string): boolean {
    const value = this.optional(name) ?? fallback ?? this.required(name);
    if (value && value !== 'true' && value !== 'false') {
      this.fail(name, 'must be true or false');
    }
    return value === 'true';
  }

  fail(name: string, rule: string): void {
    this.problems.push(`${name} ${rule}`);
  }

  finish(): void {
    if (this.problems.length > 0) {
      throw new Error(`Invalid configuration: ${this.problems.join('; ')}`);
    }
  }
}
