import { createRepository } from './repository.js';

const repository = createRepository(chrome.storage.local);

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  // Only our own popup and dashboard may access tracker data.
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL('')) || message?.channel !== 'active-chats') return;
  const task = message.action ? repository.dispatch(message.action) : repository.read();
  task.then(state => respond({ ok: true, state }), error => respond({ ok: false, code: error.code, error: error.message || 'Your change could not be saved. Check extension storage and try again.' }));
  return true;
});
