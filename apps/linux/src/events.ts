/** Sends an event to Dino's own interface. Keep in step with BrowserEvent in apps/desktop. */
export type Emit = (event: { type: string } & Record<string, unknown>) => void;

/** Resolves once, and falls back on its own if nobody answers. */
export class Pending<T> {
  private readonly waiting = new Map<string, { finish: (value: T) => void; tabId: string }>();

  constructor(private readonly fallback: T, private readonly timeoutMs: number, private readonly max = 16) {}

  /** `finish` always runs exactly once. */
  add(id: string, tabId: string, finish: (value: T) => void): boolean {
    if (this.waiting.size >= this.max) {
      finish(this.fallback);
      return false;
    }
    const timer = setTimeout(() => this.resolve(id, this.fallback), this.timeoutMs);
    this.waiting.set(id, {
      tabId,
      finish: (value) => {
        clearTimeout(timer);
        finish(value);
      },
    });
    return true;
  }

  has(id: string): boolean {
    return this.waiting.has(id);
  }

  resolve(id: string, value: T): boolean {
    const entry = this.waiting.get(id);
    if (!entry) return false;
    this.waiting.delete(id);
    entry.finish(value);
    return true;
  }

  cancelForTab(tabId: string): void {
    for (const [id, entry] of [...this.waiting]) if (entry.tabId === tabId) this.resolve(id, this.fallback);
  }
}
