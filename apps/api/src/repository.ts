import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { Database, emptyDatabase } from './models';

export interface Repository {
  read<T>(operation: (state: Database) => T): Promise<T>;
  transact<T>(operation: (state: Database) => T | Promise<T>): Promise<T>;
  close(): Promise<void>;
}
/** Single API process local development repository. Atomic replacement survives restarts. */
export class FileRepository implements Repository {
  private tail: Promise<unknown> = Promise.resolve();
  private state: Database | null = null;
  constructor(private readonly path = resolve(process.env.DATA_DIR ?? '.data', 'database.json')) {}
  private async load(): Promise<Database> {
    if (this.state) return this.state;
    try {
      this.state = JSON.parse(await readFile(this.path, 'utf8')) as Database;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      this.state = emptyDatabase();
    }
    return this.state;
  }
  async read<T>(operation: (state: Database) => T): Promise<T> {
    await this.tail;
    return structuredClone(operation(await this.load()));
  }
  transact<T>(operation: (state: Database) => T | Promise<T>): Promise<T> {
    const pending = this.tail.then(async () => {
      const draft = structuredClone(await this.load());
      const result = await operation(draft);
      await mkdir(dirname(this.path), { recursive: true, mode: 0o700 });
      const temp = `${this.path}.tmp`;
      await writeFile(temp, JSON.stringify(draft), { mode: 0o600 });
      await rename(temp, this.path);
      this.state = draft;
      return structuredClone(result);
    });
    this.tail = pending.catch(() => undefined);
    return pending;
  }
  async close(): Promise<void> {
    await this.tail;
  }
}
