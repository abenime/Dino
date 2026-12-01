import { desktopBridge } from '../bridge/desktop';
import { browserStore } from '../stores/browser';

/** Saves the session, then closes the window even if saving fails. */
export async function closeWindow(): Promise<void> {
  try {
    await browserStore.flush();
  } finally {
    await desktopBridge.windowAction('close');
  }
}
