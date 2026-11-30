const STORAGE_KEY = 'styleSpyKits';

let currentStyles = {
  domain: '',
  colors: [],
  fonts: [],
  samples: []
};

let toastTimer = null;

document.addEventListener('DOMContentLoaded', () => {
  initTabs();
  document.getElementById('refresh-btn').addEventListener('click', scanActiveTab);
  document.getElementById('save-kit-btn').addEventListener('click', handleSaveKit);

  scanActiveTab();
  loadSavedKits();
});

function initTabs() {
  const buttons = document.querySelectorAll('.tab-btn');
  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      buttons.forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));

      btn.classList.add('active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
    });
  });
}

function showToast(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.add('hidden');
  }, 1800);
}

async function copyText(text, label) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label || `Copied ${text}`);
  } catch (err) {
    showToast('Copy failed');
  }
}

function showError(message) {
  const banner = document.getElementById('error-banner');
  if (message) {
    banner.textContent = message;
    banner.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
  }
}

async function scanActiveTab() {
  showError(null);
  const domainEl = document.getElementById('page-domain');
  domainEl.textContent = 'Inspecting...';

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id || !tab.url) {
      showError('No active webpage found.');
      domainEl.textContent = 'Unavailable';
      return;
    }

    const restricted = ['chrome://', 'chrome-extension://', 'edge://', 'about:', 'https://chromewebstore.google.com'];
    if (restricted.some((prefix) => tab.url.startsWith(prefix))) {
      showError('Style Spy cannot inspect browser internal pages. Open a regular website and try again.');
      domainEl.textContent = 'Protected page';
      renderColors([]);
      renderFonts([], []);
      return;
    }

    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractPageStyles
    });

    const data = results && results[0] && results[0].result;
    if (!data) {
      showError('Could not extract styles from this page.');
      return;
    }

    currentStyles = data;
    domainEl.textContent = data.domain || 'Local page';
    const kitInput = document.getElementById('kit-name-input');
    if (!kitInput.value.trim() && data.domain) {
      kitInput.placeholder = `${data.domain} kit`;
    }

    renderColors(data.colors);
    renderFonts(data.fonts, data.samples);
  } catch (err) {
    showError('Unable to inspect this page. Try refreshing the tab.');
    domainEl.textContent = 'Error';
  }
}

/**
 * Runs inside the active webpage context to extract colours and fonts.
 */
function extractPageStyles() {
  function rgbToHex(colorStr) {
    if (!colorStr || colorStr === 'transparent') return null;
    const match = colorStr.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!match) return null;
    const alpha = match[4] !== undefined ? parseFloat(match[4]) : 1;
    if (alpha === 0) return null;

    const toHex = (n) => Number(n).toString(16).padStart(2, '0').toUpperCase();
    return `#${toHex(match[1])}${toHex(match[2])}${toHex(match[3])}`;
  }

  const colorCounts = new Map();
  const fontCounts = new Map();
  const elements = Array.from(document.querySelectorAll('*')).slice(0, 1000);

  for (const el of elements) {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') continue;

    for (const prop of ['color', 'backgroundColor', 'borderColor']) {
      const hex = rgbToHex(style[prop]);
      if (hex) {
        colorCounts.set(hex, (colorCounts.get(hex) || 0) + 1);
      }
    }

    if (style.fontFamily) {
      const family = style.fontFamily.trim();
      fontCounts.set(family, (fontCounts.get(family) || 0) + 1);
    }
  }

  const totalColorHits = Array.from(colorCounts.values()).reduce((sum, n) => sum + n, 0) || 1;
  const colors = Array.from(colorCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([hex, count]) => ({
      hex,
      count,
      percentage: Math.max(1, Math.round((count / totalColorHits) * 100))
    }));

  const fonts = Array.from(fontCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([family, count]) => ({
      family,
      primary: family.split(',')[0].replace(/['"]/g, '').trim(),
      count
    }));

  const samples = [];

  // Check currently selected text first
  const selection = window.getSelection();
  if (selection && selection.toString().trim().length > 0 && selection.anchorNode) {
    const anchorEl = selection.anchorNode.nodeType === 1
      ? selection.anchorNode
      : selection.anchorNode.parentElement;
    if (anchorEl) {
      const s = window.getComputedStyle(anchorEl);
      samples.push({
        role: 'Selected Text',
        family: s.fontFamily,
        size: s.fontSize,
        weight: s.fontWeight
      });
    }
  }

  const roleSelectors = [
    { role: 'H1 Heading', selector: 'h1' },
    { role: 'H2 Heading', selector: 'h2' },
    { role: 'Body Text', selector: 'p, body' }
  ];

  for (const item of roleSelectors) {
    const el = document.querySelector(item.selector);
    if (el) {
      const s = window.getComputedStyle(el);
      samples.push({
        role: item.role,
        family: s.fontFamily,
        size: s.fontSize,
        weight: s.fontWeight
      });
    }
  }

  return {
    domain: window.location.hostname || 'local-file',
    colors,
    fonts,
    samples
  };
}

function renderColors(colors) {
  const container = document.getElementById('colors-list');
  container.innerHTML = '';

  if (!colors || colors.length === 0) {
    container.innerHTML = '<div class="hint">No colours detected.</div>';
    return;
  }

  colors.forEach((c, index) => {
    const card = document.createElement('div');
    card.className = 'color-card';
    card.title = `Click to copy ${c.hex}`;

    const swatch = document.createElement('div');
    swatch.className = 'color-swatch';
    swatch.style.backgroundColor = c.hex;

    const meta = document.createElement('div');
    meta.className = 'color-meta';

    const hexSpan = document.createElement('span');
    hexSpan.className = 'color-hex';
    hexSpan.textContent = c.hex;

    const rankSpan = document.createElement('span');
    rankSpan.className = 'color-rank';
    rankSpan.textContent = `#${index + 1} · ${c.percentage}%`;

    meta.appendChild(hexSpan);
    meta.appendChild(rankSpan);
    card.appendChild(swatch);
    card.appendChild(meta);

    card.addEventListener('click', () => copyText(c.hex, `Copied ${c.hex}`));
    container.appendChild(card);
  });
}

function renderFonts(fonts, samples) {
  const container = document.getElementById('fonts-list');
  container.innerHTML = '';

  const hasSamples = samples && samples.length > 0;
  const hasFonts = fonts && fonts.length > 0;

  if (!hasSamples && !hasFonts) {
    container.innerHTML = '<div class="hint">No fonts detected.</div>';
    return;
  }

  if (hasSamples) {
    samples.forEach((sample) => {
      const card = document.createElement('div');
      card.className = 'font-card';
      const cssSnippet = `font-family: ${sample.family}; font-size: ${sample.size}; font-weight: ${sample.weight};`;
      card.title = 'Click to copy font CSS';

      card.innerHTML = `
        <div class="font-top">
          <span class="font-role">${escapeHtml(sample.role)}</span>
          <span class="font-specs">${escapeHtml(sample.size)} · w${escapeHtml(sample.weight)}</span>
        </div>
        <div class="font-family">${escapeHtml(sample.family)}</div>
      `;

      card.addEventListener('click', () => copyText(cssSnippet, `Copied ${sample.role} font`));
      container.appendChild(card);
    });
  }

  if (hasFonts) {
    fonts.forEach((font, idx) => {
      const card = document.createElement('div');
      card.className = 'font-card';
      card.title = 'Click to copy font-family';

      card.innerHTML = `
        <div class="font-top">
          <span class="font-role">Font Family #${idx + 1}</span>
          <span class="font-specs">${escapeHtml(font.primary)}</span>
        </div>
        <div class="font-family">${escapeHtml(font.family)}</div>
      `;

      card.addEventListener('click', () => copyText(font.family, `Copied ${font.primary}`));
      container.appendChild(card);
    });
  }
}

async function handleSaveKit() {
  if (!currentStyles.colors.length && !currentStyles.fonts.length) {
    showToast('Nothing to save yet');
    return;
  }

  const input = document.getElementById('kit-name-input');
  const rawName = input.value.trim();
  const name = rawName || `${currentStyles.domain || 'Website'} Kit`;

  const kit = {
    id: Date.now().toString(),
    name,
    domain: currentStyles.domain,
    createdAt: new Date().toISOString(),
    colors: currentStyles.colors,
    fonts: currentStyles.fonts,
    samples: currentStyles.samples
  };

  const result = await chrome.storage.local.get([STORAGE_KEY]);
  const kits = result[STORAGE_KEY] || [];
  kits.unshift(kit);

  await chrome.storage.local.set({ [STORAGE_KEY]: kits });
  input.value = '';
  showToast(`Saved "${name}"`);
  loadSavedKits();
}

async function loadSavedKits() {
  const result = await chrome.storage.local.get([STORAGE_KEY]);
  const kits = result[STORAGE_KEY] || [];

  document.getElementById('kits-count').textContent = kits.length;
  const listEl = document.getElementById('kits-list');
  const emptyEl = document.getElementById('empty-kits');

  listEl.innerHTML = '';

  if (kits.length === 0) {
    emptyEl.classList.remove('hidden');
    return;
  }

  emptyEl.classList.add('hidden');

  kits.forEach((kit) => {
    const card = document.createElement('div');
    card.className = 'kit-card';

    const swatchesHtml = (kit.colors || [])
      .slice(0, 8)
      .map((c) => `<span class="kit-swatch-dot" style="background:${escapeHtml(c.hex)}" title="${escapeHtml(c.hex)}"></span>`)
      .join('');

    const fontNames = (kit.fonts || []).slice(0, 3).map((f) => f.primary).join(', ') || 'None';

    card.innerHTML = `
      <div class="kit-header">
        <div>
          <div class="kit-name">${escapeHtml(kit.name)}</div>
          <div class="kit-domain">${escapeHtml(kit.domain || '')}</div>
        </div>
      </div>
      <div class="kit-swatches">${swatchesHtml}</div>
      <div class="kit-fonts-preview">Fonts: ${escapeHtml(fontNames)}</div>
      <div class="kit-actions">
        <button class="btn primary copy-css-btn">Copy CSS</button>
        <button class="btn download-css-btn">Download .css</button>
        <button class="btn danger delete-kit-btn">Delete</button>
      </div>
    `;

    card.querySelector('.copy-css-btn').addEventListener('click', () => {
      const css = generateCssVariables(kit);
      copyText(css, 'CSS variables copied!');
    });

    card.querySelector('.download-css-btn').addEventListener('click', () => {
      const css = generateCssVariables(kit);
      downloadCssFile(kit.name, css);
    });

    card.querySelector('.delete-kit-btn').addEventListener('click', () => {
      deleteKit(kit.id);
    });

    listEl.appendChild(card);
  });
}

async function deleteKit(id) {
  const result = await chrome.storage.local.get([STORAGE_KEY]);
  const kits = (result[STORAGE_KEY] || []).filter((k) => k.id !== id);
  await chrome.storage.local.set({ [STORAGE_KEY]: kits });
  showToast('Kit deleted');
  loadSavedKits();
}

function generateCssVariables(kit) {
  const lines = [
    `/* Style Kit: ${kit.name} */`,
    `/* Source: ${kit.domain || 'Unknown'} */`,
    '',
    ':root {'
  ];

  if (kit.colors && kit.colors.length) {
    lines.push('  /* Colours */');
    kit.colors.forEach((c, idx) => {
      lines.push(`  --color-${idx + 1}: ${c.hex};`);
    });
  }

  if (kit.fonts && kit.fonts.length) {
    lines.push('');
    lines.push('  /* Font Families */');
    kit.fonts.forEach((f, idx) => {
      lines.push(`  --font-${idx + 1}: ${f.family};`);
    });
  }

  if (kit.samples && kit.samples.length) {
    lines.push('');
    lines.push('  /* Typography Scale */');
    kit.samples.forEach((s) => {
      const slug = s.role.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      lines.push(`  --font-size-${slug}: ${s.size};`);
      lines.push(`  --font-weight-${slug}: ${s.weight};`);
    });
  }

  lines.push('}');
  return lines.join('\n');
}

function downloadCssFile(name, cssContent) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'style-kit';
  const blob = new Blob([cssContent], { type: 'text/css' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}.css`;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`Downloaded ${slug}.css`);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
