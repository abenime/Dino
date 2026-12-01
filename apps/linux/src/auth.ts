import { randomUUID } from 'node:crypto';
import { app, type WebContents } from 'electron';
import { Pending, type Emit } from './events';

interface Login {
  username: string;
  password: string;
}

/** Username and password requests made by a site or proxy itself, not by a form on the page. */
export class LoginPrompts {
  private readonly answers = new Pending<Login | null>(null, 5 * 60_000, 4);

  constructor(emit: Emit, tabFor: (contents: WebContents | null) => string | null) {
    app.on('login', (event, contents, details, info, callback) => {
      const tabId = tabFor(contents ?? null);
      if (!tabId) return;
      event.preventDefault();
      const id = `login-${randomUUID()}`;
      const added = this.answers.add(id, tabId, (login) => {
        emit({ type: 'login-closed', requestId: id });
        if (login) callback(login.username, login.password);
        else callback();
      });
      if (!added) return;
      emit({
        type: 'login-requested',
        request: {
          id,
          host: `${info.host}:${info.port}`,
          isProxy: info.isProxy,
          secure: info.isProxy ? false : details.url.startsWith('https:'),
        },
      });
    });
  }

  answer(id: string, login: Login | null): void {
    if (!this.answers.resolve(id, login)) throw new Error('That sign-in request has expired');
  }
}
