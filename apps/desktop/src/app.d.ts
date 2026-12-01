/// <reference types="vite/client" />

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
    /** Provided by the Linux app in apps/linux. */
    dinoHost?: {
      invoke(command: string, args: Record<string, unknown>): Promise<unknown>;
      listen(handler: (event: unknown) => void): () => void;
    };
  }
}

export {};
