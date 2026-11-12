export interface BrowserCommand {
  id: string;
  label: string;
  detail: string;
  shortcut?: string;
  keywords: readonly string[];
  action: () => void | Promise<void>;
}

export function rankCommands(commands: readonly BrowserCommand[], rawQuery: string): BrowserCommand[] {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return [...commands];
  const terms = query.split(/\s+/);

  return commands
    .map((command) => {
      const label = command.label.toLowerCase();
      const haystack = `${label} ${command.detail.toLowerCase()} ${command.keywords.join(' ').toLowerCase()}`;
      if (!terms.every((term) => haystack.includes(term))) return null;
      const score = label.startsWith(query) ? 0 : label.includes(query) ? 1 : 2;
      return { command, score };
    })
    .filter((entry): entry is { command: BrowserCommand; score: number } => entry !== null)
    .sort((a, b) => a.score - b.score || a.command.label.localeCompare(b.command.label))
    .map(({ command }) => command);
}
