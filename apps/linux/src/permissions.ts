import { randomUUID } from 'node:crypto';
import { desktopCapturer, type Session, type WebContents } from 'electron';
import { Pending, type Emit } from './events';
import { externalScheme, secureOrigin } from './policy';

/** Safe features that a normal browser also allows without asking. */
const ALWAYS_ALLOWED = new Set([
  'fullscreen', 'automatic-fullscreen', 'pointerLock', 'keyboardLock', 'clipboard-sanitized-write', 'speaker-selection',
  'storage-access', 'top-level-storage-access', 'mediaKeySystem', 'screen-wake-lock', 'persistent-storage',
  // Screen sharing always asks through the picker below.
  'display-capture',
]);

const PROMPTS: Record<string, string> = {
  geolocation: 'location',
  'geolocation-approximate': 'location',
  notifications: 'notifications',
  'clipboard-read': 'clipboard',
  midi: 'midi',
  midiSysex: 'midi',
};

const ANSWER_MS = 60_000;

interface Question {
  id: string;
  tabId: string;
  origin: string;
  kind: string;
}

type ScreenChoice = string | null;

export class Permissions {
  private readonly answers = new Pending<boolean>(false, ANSWER_MS);
  private readonly screens = new Pending<ScreenChoice>(null, ANSWER_MS, 2);
  /** Waiting questions. Only the first is on screen. */
  private questions: Question[] = [];
  /** tab id, then site, then what that site may use until the tab leaves it. */
  private readonly grants = new Map<string, Map<string, Set<string>>>();
  /** tab id, then questions already answered "no". Kept until the page reloads, so sites cannot nag. */
  private readonly denials = new Map<string, Set<string>>();
  /** Repeats of a question that is already waiting share its answer. */
  private readonly sharing = new Map<string, ((allow: boolean) => void)[]>();

  constructor(
    private readonly emit: Emit,
    private readonly tabFor: (contents: WebContents | null) => string | null,
  ) {}

  attach(session: Session): void {
    session.setPermissionRequestHandler((contents, permission, callback, details) => {
      const tabId = this.tabFor(contents);
      if (!tabId) return callback(false);

      if (permission === 'openExternal') {
        const scheme = externalScheme('externalURL' in details ? details.externalURL : undefined);
        if (!scheme) return callback(false);
        const page = secureOrigin(details.requestingUrl) ?? new URL(contents.getURL() || 'about:blank').origin;
        return this.ask(tabId, page, `opening ${scheme} links in another app`, callback);
      }
      if (ALWAYS_ALLOWED.has(permission)) return callback(true);

      const origin = secureOrigin(details.requestingUrl);
      if (!origin) return callback(false);
      if (permission === 'media') {
        const types = ('mediaTypes' in details && details.mediaTypes) || [];
        const wanted = [...new Set(types.map((type) => (type === 'video' ? 'camera' : 'microphone')))].sort();
        if (!wanted.length) return callback(false);
        return this.askOnce(tabId, origin, wanted, wanted.join(' and '), callback);
      }
      const kind = PROMPTS[permission];
      if (!kind) return callback(false);
      this.askOnce(tabId, origin, [kind], kind, callback);
    });

    session.setPermissionCheckHandler((contents, permission, requestingOrigin, details) => {
      if (ALWAYS_ALLOWED.has(permission)) return true;
      const origin = secureOrigin(requestingOrigin);
      if (!origin) return false;
      const kind = permission === 'media'
        ? details.mediaType === 'video' ? 'camera' : details.mediaType === 'audio' ? 'microphone' : null
        : PROMPTS[permission];
      if (!kind) return false;
      const tabId = this.tabFor(contents);
      // Chromium gives no page for some embedded frames, so check each tab using that site.
      const tabs = tabId ? [this.grants.get(tabId)] : [...this.grants.values()];
      return tabs.some((sites) => sites?.get(origin)?.has(kind));
    });

    session.setDevicePermissionHandler(() => false);

    session.setDisplayMediaRequestHandler((request, callback) => {
      const contents = request.frame ? this.contentsFor(request.frame) : null;
      const tabId = this.tabFor(contents);
      const origin = secureOrigin(request.securityOrigin);
      if (!tabId || !origin || !request.userGesture || !request.videoRequested) return callback({});
      void this.shareScreen(tabId, origin, callback);
    });
  }

  /** Set by the tab manager, which can look up a page by its frame. */
  contentsFor: (frame: Electron.WebFrameMain) => WebContents | null = () => null;

  answer(id: string, allow: boolean): void {
    if (!this.answers.resolve(id, allow)) throw new Error('That permission request has expired');
  }

  chooseScreen(id: string, sourceId: ScreenChoice): void {
    if (!this.screens.resolve(id, sourceId)) throw new Error('That screen sharing request has expired');
  }

  /** True while a tab may be on a call, so it must not be put to sleep. */
  usesMedia(tabId: string): boolean {
    return [...(this.grants.get(tabId)?.values() ?? [])].some((kinds) => ['camera', 'microphone', 'screen'].some((kind) => kinds.has(kind)));
  }

  /** Lets a page ask again after it reloads. */
  forgetDenials(tabId: string): void {
    this.denials.delete(tabId);
  }

  /** Forgets everything when a tab closes or moves to a different site. */
  forget(tabId: string): void {
    this.answers.cancelForTab(tabId);
    this.screens.cancelForTab(tabId);
    this.grants.delete(tabId);
    this.denials.delete(tabId);
  }

  private askOnce(tabId: string, origin: string, kinds: string[], label: string, done: (allow: boolean) => void): void {
    const granted = this.grants.get(tabId)?.get(origin);
    if (kinds.every((kind) => granted?.has(kind))) return done(true);
    this.ask(tabId, origin, label, (allow) => {
      if (allow) this.grant(tabId, origin, kinds);
      done(allow);
    });
  }

  private grant(tabId: string, origin: string, kinds: string[]): void {
    const sites = this.grants.get(tabId) ?? new Map<string, Set<string>>();
    sites.set(origin, new Set([...(sites.get(origin) ?? []), ...kinds]));
    this.grants.set(tabId, sites);
  }

  private ask(tabId: string, origin: string, kind: string, done: (allow: boolean) => void): void {
    const question = `${origin} ${kind}`;
    if (this.denials.get(tabId)?.has(question)) return done(false);
    const key = `${tabId} ${question}`;
    const waiting = this.sharing.get(key);
    if (waiting) {
      waiting.push(done);
      return;
    }
    const callbacks = [done];
    this.sharing.set(key, callbacks);
    const id = `permission-${randomUUID()}`;
    const added = this.answers.add(id, tabId, (allow) => {
      const wasShown = this.questions[0]?.id === id;
      this.questions = this.questions.filter((question) => question.id !== id);
      this.emit({ type: 'permission-closed', requestId: id });
      // Remember a "no" before answering, because Chromium may ask again immediately.
      if (!allow) this.denials.set(tabId, new Set([...(this.denials.get(tabId) ?? []), question]));
      this.sharing.delete(key);
      for (const callback of callbacks) callback(allow);
      if (wasShown) this.showNext();
    });
    if (!added) return;
    this.questions.push({ id, tabId, origin, kind });
    if (this.questions.length === 1) this.showNext();
  }

  private showNext(): void {
    const next = this.questions[0];
    if (next) this.emit({ type: 'permission-requested', request: { ...next, requestedAt: Date.now() } });
  }

  private async shareScreen(tabId: string, origin: string, callback: (streams: Electron.Streams) => void): Promise<void> {
    let finished = false;
    const finish = (video?: Electron.DesktopCapturerSource): void => {
      if (finished) return;
      finished = true;
      if (video) this.grant(tabId, origin, ['screen']);
      try {
        callback(video ? { video: { id: video.id, name: video.name } } : {});
      } catch {
        // Electron reports an empty choice as an error. The page still sees "denied".
      }
    };
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 200 } });
      // On Wayland, the desktop's own picker has already asked and returns just one choice.
      if (process.env.XDG_SESSION_TYPE === 'wayland' && sources.length === 1) return finish(sources[0]);
      if (!sources.length) return finish();
      const id = `screen-${randomUUID()}`;
      const added = this.screens.add(id, tabId, (choice) => {
        this.emit({ type: 'screen-closed', requestId: id });
        finish(sources.find((source) => source.id === choice));
      });
      if (!added) return;
      this.emit({
        type: 'screen-requested',
        request: {
          id,
          origin,
          sources: sources.slice(0, 40).map((source) => ({ id: source.id, name: source.name.slice(0, 120), thumbnail: source.thumbnail.toDataURL() })),
        },
      });
    } catch {
      finish();
    }
  }
}
