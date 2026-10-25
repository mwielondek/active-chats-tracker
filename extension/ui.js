export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'className') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key in node && !key.startsWith('aria-') && key !== 'role') node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.filter(child => child !== null && child !== undefined));
  return node;
}

export function icon(name, className = '') {
  const paths = {
    mark: 'M5 4h14v12H9l-4 4V4Z M9 8h6 M9 12h4',
    arrow: 'M5 12h14 M13 6l6 6-6 6',
    plus: 'M12 5v14 M5 12h14',
    more: 'M5 12h.01 M12 12h.01 M19 12h.01',
    pencil: 'm15 5 4 4 M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15v5Z',
    archive: 'M4 8h16v12H4V8Z M3 4h18v4H3V4Z M10 12h4',
    restore: 'M4 4v6h6 M4 10a8 8 0 1 1 1 8',
    check: 'm5 12 4 4L19 6',
    close: 'm6 6 12 12 M6 18 18 6',
    download: 'M12 3v12 m-5-5 5 5 5-5 M4 16v5h16v-5',
    upload: 'M12 16V4 m-5 5 5-5 5 5 M4 16v5h16v-5',
    star: 'm12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z',
    chevron: 'm9 5 7 7-7 7',
  };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [key, value] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.65', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: `icon ${className}` })) svg.setAttribute(key, value);
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', paths[name] || paths.mark);
  svg.append(path);
  return svg;
}

export function setMessage(node, message, error = false) {
  node.textContent = message;
  node.hidden = !message;
  node.classList.toggle('error', error);
  node.setAttribute('role', error ? 'alert' : 'status');
}

export function downloadJSON(value) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const link = el('a', { href: url, download: `active-chats-${new Date().toISOString().slice(0, 10)}.backup.json` });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
