import { initialState, STORAGE_KEY } from './model.js';
import { createRepository } from './repository.js';

const PREVIEW_KEY = 'active-chats-preview-v1';

export function previewClient() {
  if (!['localhost', '127.0.0.1'].includes(location.hostname)) throw new Error('Install Active Chats as an extension to use it.');
  if (!localStorage.getItem(PREVIEW_KEY)) {
    const state = initialState();
    const examples = [
      ['11111111-1111-4111-8111-111111111111', 'Making space for what matters', 'emotional', 1],
      ['22222222-2222-4222-8222-222222222222', 'Untangling a difficult conversation', 'emotional', 8],
      ['33333333-3333-4333-8333-333333333333', 'A simpler way to build the first version', 'development', 0],
      ['44444444-4444-4444-8444-444444444444', 'Picking up the side project again', 'development', 12],
    ];
    state.chats = examples.map(([id, title, categoryId, days]) => ({
      id, title, categoryId, url: `https://chatgpt.com/c/${id}`,
      savedAt: new Date(Date.now() - days * 86400000).toISOString(), archivedAt: null,
    }));
    localStorage.setItem(PREVIEW_KEY, JSON.stringify(state));
  }
  const repository = createRepository({
    async get() { return { [STORAGE_KEY]: JSON.parse(localStorage.getItem(PREVIEW_KEY)) }; },
    async set(value) {
      localStorage.setItem(PREVIEW_KEY, JSON.stringify(value[STORAGE_KEY]));
      window.dispatchEvent(new Event('preview-change'));
    },
  });
  return {
    ...repository,
    subscribe(callback) {
      const onStorage = event => { if (event.key === PREVIEW_KEY) callback(); };
      window.addEventListener('storage', onStorage);
      window.addEventListener('preview-change', callback);
      return () => { window.removeEventListener('storage', onStorage); window.removeEventListener('preview-change', callback); };
    },
    async currentTab() {
      return { title: 'A new conversation to return to', url: 'https://chatgpt.com/c/55555555-5555-4555-8555-555555555555' };
    },
    async openTracker() { window.open('./index.html', '_blank', 'noopener'); },
  };
}
