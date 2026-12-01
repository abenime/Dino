import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { rm, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { app, shell, type DownloadItem, type Session, type WebContents } from 'electron';
import { Pending, type Emit } from './events';
import type { JsonFile } from './files';
import { availablePath, isRunnable, parseWebUrl } from './policy';

const ANSWER_MS = 5 * 60_000;
const PROGRESS_MS = 250;
const MAX_SAVED_PATHS = 100;

export class Downloads {
  private readonly answers = new Pending<boolean>(false, ANSWER_MS);
  private readonly active = new Map<string, DownloadItem>();
  private readonly reserved = new Set<string>();
  /** Where finished files are. Private downloads are kept only until Dino closes. */
  private readonly paths = new Map<string, { path: string; isPrivate: boolean }>();

  constructor(
    private readonly emit: Emit,
    private readonly tabFor: (contents: WebContents | null) => string | null,
    private readonly saved: JsonFile,
  ) {}

  async load(): Promise<void> {
    const value = await this.saved.read();
    if (typeof value !== 'object' || value === null) return;
    for (const [id, path] of Object.entries(value).slice(-MAX_SAVED_PATHS)) {
      if (typeof path === 'string' && !this.paths.has(id)) this.paths.set(id, { path, isPrivate: false });
    }
  }

  get activeCount(): number {
    return this.active.size;
  }

  attach(session: Session, isPrivate: boolean): void {
    session.on('will-download', (event, item, contents) => {
      const tabId = this.tabFor(contents);
      if (!tabId) return event.preventDefault();
      let path: string;
      try {
        path = availablePath(app.getPath('downloads'), item.getFilename(), (candidate) => this.reserved.has(candidate) || existsSync(candidate));
      } catch {
        return event.preventDefault();
      }
      this.start(item, contents, tabId, path, isPrivate);
    });
  }

  decide(id: string, allow: boolean): void {
    if (!this.answers.resolve(id, allow)) throw new Error('That download has expired. Start it again.');
  }

  cancel(id: string): void {
    this.active.get(id)?.cancel();
  }

  forget(tabId: string): void {
    this.answers.cancelForTab(tabId);
  }

  /** Opens a finished file. Anything that could run is shown in its folder instead. */
  async open(id: string, showOnly: boolean): Promise<void> {
    const path = this.paths.get(id)?.path;
    const info = path ? await stat(path).catch(() => null) : null;
    if (!path || !info?.isFile()) throw new Error('That file was moved or deleted.');
    if (showOnly || isRunnable(path, info.mode)) return shell.showItemInFolder(path);
    const problem = await shell.openPath(path);
    if (problem) throw new Error(problem);
  }

  private start(item: DownloadItem, contents: WebContents, tabId: string, path: string, isPrivate: boolean): void {
    const id = `download-${randomUUID()}`;
    this.reserved.add(path);
    this.active.set(id, item);
    // The path must be set now, but nothing continues until the user agrees.
    item.setSavePath(path);
    item.pause();

    let allowed: boolean | null = null;
    let finishedState: string | null = null;
    let lastProgress = 0;

    const report = (): void => {
      if (finishedState === null || allowed === null) return;
      this.reserved.delete(path);
      if (!allowed) return void rm(path, { force: true }).catch(() => undefined);
      if (finishedState === 'completed') this.remember(id, path, isPrivate);
      const status = finishedState === 'completed' ? 'complete' : finishedState === 'cancelled' ? 'cancelled' : 'failed';
      if (status === 'complete') this.progress(id, item);
      this.emit({
        type: 'download-updated',
        downloadId: id,
        status,
        error: status === 'failed' ? 'The connection was interrupted' : undefined,
      });
    };

    item.on('updated', (_event, state) => {
      if (!allowed) return;
      if (state === 'interrupted' && item.canResume()) item.resume();
      if (Date.now() - lastProgress < PROGRESS_MS) return;
      lastProgress = Date.now();
      this.progress(id, item);
    });
    item.once('done', (_event, state) => {
      this.active.delete(id);
      finishedState = state;
      report();
    });
    this.answers.add(id, tabId, (allow) => {
      allowed = allow;
      if (finishedState !== null) report();
      else if (allow) item.resume();
      else item.cancel();
      // A timeout or closed tab also has to update the list.
      if (!allow) this.emit({ type: 'download-updated', downloadId: id, status: 'cancelled' });
    });
    if (!this.answers.has(id)) return;

    // Files made by a page have no web address of their own, so show the page they came from.
    const source = parseWebUrl(item.getURL()) ?? parseWebUrl(contents.getURL());
    this.emit({
      type: 'download-created',
      download: {
        id,
        tabId,
        url: source ? `${source.origin}/` : 'https://unknown.invalid/',
        fileName: basename(path),
        isPrivate,
        status: 'awaiting-confirmation',
        receivedBytes: 0,
        totalBytes: item.getTotalBytes() || undefined,
        createdAt: Date.now(),
      },
    });
  }

  private progress(id: string, item: DownloadItem): void {
    this.emit({
      type: 'download-progress',
      downloadId: id,
      receivedBytes: item.getReceivedBytes(),
      totalBytes: item.getTotalBytes() || undefined,
    });
  }

  private remember(id: string, path: string, isPrivate: boolean): void {
    this.paths.set(id, { path, isPrivate });
    const lasting = [...this.paths].filter(([, entry]) => !entry.isPrivate).slice(-MAX_SAVED_PATHS);
    void this.saved.write(Object.fromEntries(lasting.map(([key, entry]) => [key, entry.path]))).catch(() => undefined);
  }
}
