import { createExportFile } from './export-utils.mjs';
import {
  configurePagePrivacy,
  whatsappPageAction
} from './whatsapp-page-api.mjs';
import { filterAndSortGroups } from './group-list-utils.mjs';

const listTitle = document.getElementById('list-title');
const total = document.getElementById('total');
const selectAll = document.getElementById('select-all');
const sourceList = document.getElementById('source-list');
const empty = document.getElementById('empty');
const groupSearch = document.getElementById('group-search');
const groupSort = document.getElementById('group-sort');
const selectionSummary = document.getElementById('selection-summary');
const exportButton = document.getElementById('export');
const refreshButton = document.getElementById('refresh');
const status = document.getElementById('status');

const countryData = Array.isArray(globalThis.WA_COUNTRY_CODES)
  ? globalThis.WA_COUNTRY_CODES
  : [];
const state = {
  groups: [],
  selectedSources: new Set(),
  tabId: null,
  loading: false,
  counting: false,
  exporting: false,
  sourceError: ''
};

function setStatus(message, kind = 'info') {
  status.textContent = message;
  status.dataset.kind = kind;
}

function getErrorMessage(error, fallback) {
  return error && typeof error.message === 'string' ? error.message : fallback;
}

function currentItems() {
  return state.groups;
}

function renderList() {
  const items = currentItems();
  const selected = state.selectedSources;
  const visibleItems = filterAndSortGroups(items, groupSearch.value, groupSort.value);
  const unknownCounts = items.some((item) => item.count === null);

  listTitle.textContent = 'Export contacts from groups:';
  total.textContent = `${items.length} groups · ${
    state.counting
      ? 'reading counts'
      : unknownCounts
        ? 'some counts unavailable'
        : `${items.reduce((sum, item) => sum + item.count, 0)} participants`
  }`;
  selectionSummary.textContent = `${selected.size} group${
    selected.size === 1 ? '' : 's'
  } selected for export`;

  sourceList.replaceChildren();
  for (const item of visibleItems) {
    const row = document.createElement('label');
    row.className = 'source-item';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = selected.has(item.id);
    checkbox.disabled = state.loading || state.exporting;
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) selected.add(item.id);
      else selected.delete(item.id);
      renderList();
    });

    const name = document.createElement('span');
    name.className = 'source-name';
    name.textContent = item.name;

    const detail = document.createElement('span');
    detail.className = 'source-count';
    detail.textContent = item.count === null
      ? 'count unavailable'
      : `${item.count} participants`;
    if (item.countError) detail.title = item.countError;

    row.append(checkbox, name, detail);
    sourceList.append(row);
  }

  empty.style.display = visibleItems.length ? 'none' : 'block';
  empty.textContent = state.loading
    ? 'Loading your WhatsApp groups…'
    : items.length && groupSearch.value.trim()
      ? 'No groups match your search.'
      : state.sourceError || 'No WhatsApp groups were found in this account.';

  const selectedVisibleCount = visibleItems.filter((item) => selected.has(item.id)).length;
  selectAll.checked = visibleItems.length > 0 && selectedVisibleCount === visibleItems.length;
  selectAll.indeterminate = selectedVisibleCount > 0 &&
    selectedVisibleCount < visibleItems.length;
  selectAll.disabled = state.loading || state.exporting || visibleItems.length === 0;
  exportButton.disabled = state.loading || state.exporting || selected.size === 0;
  refreshButton.disabled = state.loading || state.counting || state.exporting;
}

async function getActiveWhatsAppTab() {
  if (!globalThis.chrome?.tabs?.query) {
    throw new Error('Open this panel from the browser toolbar.');
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https:\/\/web\.whatsapp\.com\//i.test(tab.url ?? '')) {
    throw new Error('Open WhatsApp Web in this tab, then reopen the extension.');
  }
  return tab;
}

async function ensureWhatsAppApi(tabId) {
  const target = { tabId, frameIds: [0] };
  const [check] = await chrome.scripting.executeScript({
    target,
    world: 'MAIN',
    func: configurePagePrivacy
  });

  if (!check?.result?.privacyConfigured) {
    throw new Error(
      'Another WhatsApp integration is already loaded with different privacy settings. Disable it, refresh WhatsApp, and retry.'
    );
  }
  if (!check.result.ready) {
    await chrome.scripting.executeScript({
      target,
      world: 'MAIN',
      files: ['vendor/wppconnect-wa.js']
    });
  }
}

async function readWhatsAppLists() {
  const [execution] = await chrome.scripting.executeScript({
    target: { tabId: state.tabId, frameIds: [0] },
    world: 'MAIN',
    func: whatsappPageAction,
    args: ['readSources']
  });

  if (!execution?.result || !Array.isArray(execution.result.groups)) {
    throw new Error(
      'WhatsApp did not return a usable group list. Keep WhatsApp open, wait for it to finish loading, then try Refresh.'
    );
  }
  return execution.result;
}

async function readSourceCounts(items) {
  const [execution] = await chrome.scripting.executeScript({
    target: { tabId: state.tabId, frameIds: [0] },
    world: 'MAIN',
    func: whatsappPageAction,
    args: ['readCounts', items.map((item) => item.id), 8000]
  });
  if (!Array.isArray(execution?.result)) {
    throw new Error('WhatsApp did not return count information.');
  }
  return execution.result;
}

async function updateSourceCounts(items) {
  if (!items.length) return '';
  try {
    const counts = await readSourceCounts(items);
    const countsById = new Map(counts.map((item) => [item.id, item]));
    for (const item of items) {
      const count = countsById.get(item.id);
      if (!count) throw new Error('WhatsApp omitted a count result.');
      item.count = Number.isInteger(count.count) ? count.count : null;
      item.countError = count.countError || '';
    }
    return items
      .filter((item) => item.countError)
      .map((item) => `${item.name}: ${item.countError}`)
      .join(' ');
  } catch (error) {
    const message = getErrorMessage(error, 'WhatsApp could not read these counts.');
    for (const item of items) {
      item.count = null;
      item.countError = message;
    }
    return message;
  }
}

async function loadSources() {
  if (state.loading || state.counting || state.exporting) return;
  state.loading = true;
  state.sourceError = '';
  setStatus('Loading your WhatsApp groups…');
  renderList();

  let sourcesLoaded = false;
  try {
    if (!countryData.length) {
      throw new Error('The offline country list did not load. Reload the extension.');
    }
    const tab = await getActiveWhatsAppTab();
    state.tabId = tab.id;
    await ensureWhatsAppApi(tab.id);
    const sources = await readWhatsAppLists();
    state.groups = sources.groups;
    state.sourceError = sources.errors?.groups || '';
    state.selectedSources.clear();

    sourcesLoaded = true;
    state.loading = false;
    state.counting = true;
    setStatus('Groups found. Reading member counts…');
    renderList();

    const countError = await updateSourceCounts(state.groups);
    const warnings = [
      state.sourceError,
      countError
    ].filter(Boolean);
    const unavailableGroups = state.groups.filter((group) => group.count === null).length;
    if (unavailableGroups) {
      warnings.push(
        `${unavailableGroups} group member count(s) are unavailable; they can still be selected and exported.`
      );
    }
    setStatus(warnings.join(' '), warnings.length ? 'warning' : 'info');
  } catch (error) {
    if (sourcesLoaded) {
      setStatus(
        `Groups were found, but their member counts could not be read: ${
          getErrorMessage(error, 'WhatsApp returned an unexpected response.')
        }`,
        'error'
      );
    } else {
      state.groups = [];
      state.selectedSources.clear();
      setStatus(
        getErrorMessage(error, 'Could not load WhatsApp groups.'),
        'error'
      );
    }
  } finally {
    state.loading = false;
    state.counting = false;
    renderList();
  }
}

async function collectSelectedContacts(selectedIds) {
  const [execution] = await chrome.scripting.executeScript({
    target: { tabId: state.tabId, frameIds: [0] },
    world: 'MAIN',
    args: ['export', selectedIds],
    func: whatsappPageAction
  });

  if (!Array.isArray(execution?.result)) {
    throw new Error('WhatsApp did not return an exportable contact list.');
  }
  return execution.result;
}

async function exportContacts() {
  if (state.exporting || state.loading) return;
  const selected = state.selectedSources;
  if (!selected.size) {
    setStatus('Select at least one group first.', 'error');
    return;
  }

  state.exporting = true;
  setStatus('Collecting contacts locally…');
  renderList();
  try {
    const contacts = await collectSelectedContacts([...selected]);
    if (!contacts.length) {
      throw new Error('No phone numbers were available for that selection.');
    }

    const format = document.querySelector('input[name="format"]:checked')?.value;
    const sourceNames = state.groups
      .filter((item) => selected.has(item.id))
      .map((item) => item.name);
    const file = createExportFile(
      format,
      contacts,
      globalThis.XLSX,
      countryData,
      sourceNames
    );
    const url = URL.createObjectURL(new Blob([file.data], { type: file.mimeType }));
    const link = document.createElement('a');
    link.href = url;
    link.download = file.filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(`Exported ${contacts.length} contacts to ${file.extension.toUpperCase()}.`);
  } catch (error) {
    setStatus(
      getErrorMessage(error, 'Could not export the selected contacts.'),
      'error'
    );
  } finally {
    state.exporting = false;
    renderList();
  }
}

selectAll.addEventListener('change', () => {
  const selected = state.selectedSources;
  const visibleItems = filterAndSortGroups(
    currentItems(),
    groupSearch.value,
    groupSort.value
  );
  if (selectAll.checked) {
    for (const item of visibleItems) selected.add(item.id);
  } else {
    for (const item of visibleItems) selected.delete(item.id);
  }
  renderList();
});
groupSearch.addEventListener('input', renderList);
groupSort.addEventListener('change', renderList);
refreshButton.addEventListener('click', loadSources);
exportButton.addEventListener('click', exportContacts);

renderList();
loadSources();
