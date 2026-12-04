/** A replaceable system concern hook whose disposer restores the prior owner only while its hook is current. */
export class HookSlot<T> {
  private readonly installed: { hook: T }[] = [];

  get value(): T | undefined {
    return this.installed.at(-1)?.hook;
  }

  install(hook: T): () => void {
    const entry = { hook };
    this.installed.push(entry);
    return () => {
      const index = this.installed.indexOf(entry);
      if (index >= 0) this.installed.splice(index, 1);
    };
  }
}
