import { createClient, isExtension } from './client.js';
import { conversationFromURL, cleanTitle } from './model.js';
import { el, icon, setMessage } from './ui.js';

const $ = id => document.getElementById(id);
$('brand-mark').append(icon('mark'));
if (!isExtension) $('popup-local').textContent = 'PREVIEW';
let client, state, current, saving = false;

function render() {
  const existing = state.chats.find(chat => chat.id === current.id);
  $('capture-hint').textContent = existing
    ? existing.archivedAt ? 'Archived. Choose a category to track it again.' : 'Already saved. Choose a category to save again.'
    : 'Choose a category to save.';
  $('popup-count').textContent = `${state.chats.filter(chat => !chat.archivedAt).length} active`;
  $('capture-categories').replaceChildren(...state.categories.map((category, index) => {
    const selected = existing?.categoryId === category.id && !existing.archivedAt;
    const button = el('button', { type: 'button', className: `capture-option${selected ? ' selected' : ''}`, disabled: saving,
      onClick: () => save(category.id), 'aria-label': `Save to ${category.name}` },
    el('span', { className: `category-dot tone-${index % 4}` }), el('span', { className: 'capture-name' }, category.name), icon(selected ? 'check' : 'arrow'));
    return button;
  }));
  $('capture-categories').setAttribute('aria-busy', String(saving));
}

async function save(categoryId) {
  if (saving) return;
  saving = true;
  const focusIndex = state.categories.findIndex(category => category.id === categoryId);
  setMessage($('capture-message'), '');
  render();
  try {
    state = await client.dispatch({ type: 'save', url: current.url, title: current.title, categoryId });
    setMessage($('capture-message'), `Saved to ${state.categories.find(category => category.id === categoryId).name}.`);
  } catch (error) {
    setMessage($('capture-message'), `Not saved. ${error.message}`, true);
  } finally {
    saving = false;
    render();
    $('capture-categories').children[focusIndex]?.focus();
  }
}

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
