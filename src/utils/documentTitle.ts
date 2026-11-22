const APP_TITLE = 'Syntax';
const MAX_TITLE_SEGMENT_LENGTH = 60;

export interface DocumentTitleState {
  settingsOpen: boolean;
  settingsTabLabel?: string;
  isRenamingChat?: boolean;
  isDeletingChat?: boolean;
  isViewingImage?: boolean;
  activeSessionTitle?: string | null;
  hasActiveMessages?: boolean;
}

function normalizeTitleSegment(raw: string): string {
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= MAX_TITLE_SEGMENT_LENGTH) {
    return collapsed;
  }
  return `${collapsed.slice(0, MAX_TITLE_SEGMENT_LENGTH).trimEnd()}...`;
}

/**
 * Computes the browser tab title based on the active overlay or conversation.
 * Keeps the title fixed as "Syntax" on the idle welcome screen.
 */
export function buildDocumentTitle({
  settingsOpen,
  settingsTabLabel,
  isRenamingChat,
  isDeletingChat,
  isViewingImage,
  activeSessionTitle,
  hasActiveMessages,
}: DocumentTitleState): string {
  if (settingsOpen) {
    const tab = settingsTabLabel ? normalizeTitleSegment(settingsTabLabel) : '';
    return tab ? `Settings · ${tab} – ${APP_TITLE}` : `Settings – ${APP_TITLE}`;
  }

  if (isRenamingChat) {
    return `Rename chat – ${APP_TITLE}`;
  }

  if (isDeletingChat) {
    return `Delete chat – ${APP_TITLE}`;
  }

  if (isViewingImage) {
    return `Image preview – ${APP_TITLE}`;
  }

  if (hasActiveMessages) {
    const title = activeSessionTitle ? normalizeTitleSegment(activeSessionTitle) : '';
    return `${title || 'New conversation'} – ${APP_TITLE}`;
  }

  return APP_TITLE;
}
