import { randomUUID } from 'node:crypto';
import { clipboard, type ContextMenuParams, type WebContents } from 'electron';
import type { Emit } from './events';
import { parseWebUrl } from './policy';

interface Item {
  id: string;
  label: string;
  divider?: boolean;
}

/** Builds the right-click menu. Dino's interface draws it, so it matches the rest of the app. */
export class ContextMenus {
  private current: { id: string; actions: Map<string, () => void> } | null = null;

  constructor(
    private readonly emit: Emit,
    private readonly openTab: (url: string, opener: string) => void,
  ) {}

  show(contents: WebContents, tabId: string, params: ContextMenuParams, origin: { x: number; y: number }): void {
    const items: Item[] = [];
    const actions = new Map<string, () => void>();
    let group = false;
    const add = (label: string, action: () => void): void => {
      const id = `item-${items.length}`;
      items.push({ id, label, divider: group && items.length > 0 });
      actions.set(id, () => { if (!contents.isDestroyed()) action(); });
      group = false;
    };

    for (const word of params.dictionarySuggestions.slice(0, 4)) add(word, () => contents.replaceMisspelling(word));
    if (params.misspelledWord) add('Add to dictionary', () => { contents.session.addWordToSpellCheckerDictionary(params.misspelledWord); });
    group = true;

    const link = parseWebUrl(params.linkURL);
    if (link) {
      add('Open link in new tab', () => this.openTab(link.href, tabId));
      add('Save link as', () => contents.downloadURL(link.href));
    }
    if (params.linkURL) add('Copy link address', () => clipboard.writeText(params.linkURL));
    group = true;

    if (params.mediaType === 'image') {
      const image = parseWebUrl(params.srcURL);
      if (image) add('Open image in new tab', () => this.openTab(image.href, tabId));
      if (params.srcURL) add('Save image', () => contents.downloadURL(params.srcURL));
      add('Copy image', () => contents.copyImageAt(params.x, params.y));
      group = true;
    } else if (params.mediaType === 'video' || params.mediaType === 'audio') {
      const media = parseWebUrl(params.srcURL);
      if (media) add(`Save ${params.mediaType}`, () => contents.downloadURL(media.href));
      group = true;
    }

    if (params.isEditable) {
      if (params.editFlags.canUndo) add('Undo', () => contents.undo());
      if (params.editFlags.canRedo) add('Redo', () => contents.redo());
      group = true;
      if (params.editFlags.canCut) add('Cut', () => contents.cut());
      if (params.editFlags.canCopy) add('Copy', () => contents.copy());
      if (params.editFlags.canPaste) add('Paste', () => contents.paste());
      if (params.editFlags.canSelectAll) add('Select all', () => contents.selectAll());
    } else if (params.selectionText.trim()) {
      add('Copy', () => contents.copy());
    }
    group = true;

    if (!params.linkURL && !params.isEditable && params.mediaType === 'none' && !params.selectionText.trim()) {
      if (contents.navigationHistory.canGoBack()) add('Back', () => contents.navigationHistory.goBack());
      if (contents.navigationHistory.canGoForward()) add('Forward', () => contents.navigationHistory.goForward());
      add('Reload', () => contents.reload());
      group = true;
      add('Print', () => contents.print());
    }
    group = true;
    add('Inspect', () => contents.inspectElement(params.x, params.y));

    const id = `menu-${randomUUID()}`;
    this.current = { id, actions };
    this.emit({ type: 'page-menu', tabId, menuId: id, items, x: origin.x + params.x, y: origin.y + params.y });
  }

  choose(menuId: string, itemId: string): void {
    const menu = this.current;
    this.current = null;
    if (menu?.id === menuId) menu.actions.get(itemId)?.();
  }
}
