import { createClient, isExtension } from './client.js';
import { conversationFromURL, cleanTitle, DUPLICATE_CHAT, duplicateChatMessage } from './model.js';
import { el, icon, setMessage } from './ui.js';

const $ = id => document.getElementById(id);
$('brand-mark').append(icon('mark'));
if (!isExtension) $('popup-local').textContent = 'PREVIEW';
let client, state, current, saving = false, undoArchivedAt = null;

function render() {
  const existing = state.chats.find(chat => chat.id === current.id);
  if (!existing?.archivedAt || existing.archivedAt !== undoArchivedAt) undoArchivedAt = null;
  $('capture-hint').textContent = existing
    ? duplicateChatMessage(existing)
    : 'Choose a category to save.';
  $('popup-count').textContent = `${state.chats.filter(chat => !chat.archivedAt).length} active`;
  $('capture-categories').hidden = Boolean(existing);
  $('capture-categories').replaceChildren(...(existing ? [] : state.categories.map((category, index) => {
    const button = el('button', { type: 'button', className: 'capture-option', disabled: saving,
      onClick: () => save(category.id), 'aria-label': `Save to ${category.name}` },
    el('span', { className: `category-dot tone-${index % 4}` }), el('span', { className: 'capture-name' }, category.name), icon('arrow'));
    return button;
  })));
  $('capture-categories').setAttribute('aria-busy', String(saving));
  $('archive-chat').hidden = !existing || Boolean(existing.archivedAt);
  $('archive-chat').disabled = saving;
  $('undo-archive').hidden = !undoArchivedAt;
  $('undo-archive').disabled = saving;
}

async function finishWrite(focusIndex, duplicate = false) {
  try {
    state = await client.read();
    if (duplicate && state.chats.some(chat => chat.id === current.id)) setMessage($('capture-message'), '');
  } catch (error) {
    const message = $('capture-message').textContent;
    setMessage($('capture-message'), `${message ? `${message} ` : ''}Could not refresh. ${error.message}`, true);
  }
  saving = false;
  render();
  const target = !$('undo-archive').hidden ? $('undo-archive')
    : !$('archive-chat').hidden ? $('archive-chat')
      : $('capture-categories').children[focusIndex] || $('open-tracker');
  target.focus();
}

async function save(categoryId) {
  if (saving) return;
  saving = true;
  const focusIndex = state.categories.findIndex(category => category.id === categoryId);
  let duplicate = false;
  setMessage($('capture-message'), '');
  render();
  try {
    state = await client.dispatch({ type: 'save', url: current.url, title: current.title, categoryId });
    setMessage($('capture-message'), `Saved to ${state.categories.find(category => category.id === categoryId).name}.`);
  } catch (error) {
    duplicate = error.code === DUPLICATE_CHAT;
    if (duplicate) {
      setMessage($('capture-message'), error.message);
    } else {
      setMessage($('capture-message'), `Not saved. ${error.message}`, true);
    }
  } finally {
    await finishWrite(focusIndex, duplicate);
  }
}

async function changeArchive(type) {
  if (saving) return;
  saving = true;
  setMessage($('capture-message'), '');
  render();
  try {
    state = await client.dispatch({ type, id: current.id });
    undoArchivedAt = type === 'archive' ? state.chats.find(chat => chat.id === current.id).archivedAt : null;
    setMessage($('capture-message'), type === 'archive' ? 'Chat archived.' : 'Chat restored.');
  } catch (error) {
    setMessage($('capture-message'), `Could not ${type === 'archive' ? 'archive' : 'restore'} chat. ${error.message}`, true);
  } finally {
    await finishWrite();
  }
}
$('archive-chat').addEventListener('click', () => changeArchive('archive'));
$('undo-archive').addEventListener('click', () => changeArchive('restore'));

$('open-tracker').addEventListener('click', async () => {
  try {
    client ||= await createClient();
    await client.openTracker();
    if (isExtension) window.close();
  } catch (error) { setMessage($('capture-message'), error.message, true); }
});

try {
  client = await createClient();
  const [data, tab] = await Promise.all([client.read(), client.currentTab()]);
  state = data;
  current = { ...conversationFromURL(tab.url), title: cleanTitle(tab.title) };
  $('chat-title').textContent = current.title;
  render();
  client.subscribe(async () => {
    if (saving) return;
    try { state = await client.read(); render(); } catch (error) { setMessage($('capture-message'), error.message, true); }
  });
} catch (error) {
  $('chat-title').textContent = 'A place for your next pause.';
  $('capture-hint').textContent = '';
  $('capture-categories').setAttribute('aria-busy', 'false');
  setMessage($('capture-message'), error.message, true);
}
