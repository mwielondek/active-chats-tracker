export const isExtension = Boolean(globalThis.chrome?.runtime?.id);

async function request(action) {
  let reply;
  try {
    reply = await chrome.runtime.sendMessage({ channel: 'active-chats', ...(action ? { action } : {}) });
  } catch {
    throw new Error('Active Chats could not connect. Reload the extension in your browser, then try again.');
  }
  if (!reply?.ok) throw Object.assign(new Error(reply?.error || 'Your change could not be saved. Please try again.'), { code: reply?.code });
  return reply.state;
}

export async function createClient() {
  if (!isExtension) {
    const { previewClient } = await import('./preview-client.js');
    return previewClient();
  }
  return {
    read: () => request(),
    dispatch: action => request(action),
    subscribe(callback) {
      const listener = (changes, area) => {
        if (area === 'local' && changes.activeChatsTracker) callback();
      };
      chrome.storage.onChanged.addListener(listener);
      return () => chrome.storage.onChanged.removeListener(listener);
    },
    async currentTab() {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      return tab || {};
    },
    async openTracker() {
      await chrome.tabs.create({ url: chrome.runtime.getURL('index.html') });
    },
  };
}
