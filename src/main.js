import './styles/tokens.css';
import './styles/app.css';
import './components/material.js';

import {
  APPS_SCRIPT_CODE,
  FOOD_CATEGORIES,
  GIFT_OCCASIONS,
  GIFT_PRIORITIES,
  GIFT_RECIPIENTS,
  GOOGLE_SHEET_URL,
  MOVIE_TYPES,
} from './data/seedData.js';

import {
  buildCoupleShareUrl,
  downloadJsonBackup,
  generateId,
  loadConfig,
  loadLocalData,
  pullFromGoogleSheets,
  pushDeleteToSheet,
  pushFullSyncToSheet,
  pushUpsertToSheet,
  refreshMoviePlatformsInSheet,
  resetToSeedData,
  saveConfig,
  saveLocalData,
} from './services/storage.js';

import { mountStarPicker, renderStarsHtml } from './components/starRating.js';
import {
  WEEKDAYS,
  getDuoHoursForDay,
  getWeekdayMeta,
  hasDuoGourmetOnDay,
} from './utils/duoSchedule.js';

// ==========================================================================
// Application State
// ==========================================================================

const state = {
  activeTab: 'food', // 'food' | 'movies' | 'gifts'
  data: loadLocalData(),
  config: loadConfig(),
  syncStatus: 'local', // 'local' | 'syncing' | 'synced' | 'error'
  revealedGiftIds: new Set(),
  filters: {
    food: { subtab: 'all', search: '', category: '', duoOnly: false, sort: 'default' },
    movies: { subtab: 'all', search: '', type: '', sort: 'default' },
    gifts: { subtab: 'all', search: '', status: '', sort: 'default' },
  },
};

// Active dialog helpers
let activeEditorSubmit = null;
let activeConfirmCallback = null;
let snackbarTimer = null;

// DOM references
const pageContent = document.getElementById('page-content');
const topAppBar = document.getElementById('top-app-bar');
const topBarSubtitle = document.getElementById('top-bar-subtitle');
const syncStatusBtn = document.getElementById('sync-status-btn');
const syncStatusLabel = document.getElementById('sync-status-label');
const syncProgressWrap = document.getElementById('sync-progress-wrap');
const mainFab = document.getElementById('main-fab');
const snackbarEl = document.getElementById('m3-snackbar');
const snackbarText = document.getElementById('snackbar-text');

const editorDialog = document.getElementById('editor-dialog');
const editorDialogTitle = document.getElementById('editor-dialog-title');
const editorForm = document.getElementById('editor-form');
const detailDialog = document.getElementById('detail-dialog');
const detailDialogTitle = document.getElementById('detail-dialog-title');
const detailDialogBody = document.getElementById('detail-dialog-body');
const detailDialogActions = document.getElementById('detail-dialog-actions');
const rouletteDialog = document.getElementById('roulette-dialog');
const rouletteDialogTitle = document.getElementById('roulette-dialog-title');
const rouletteDialogBody = document.getElementById('roulette-dialog-body');
const settingsDialog = document.getElementById('settings-dialog');
const settingsDialogBody = document.getElementById('settings-dialog-body');
const confirmDialog = document.getElementById('confirm-dialog');
const confirmDialogTitle = document.getElementById('confirm-dialog-title');
const confirmDialogBody = document.getElementById('confirm-dialog-body');

// ==========================================================================
// Utilities
// ==========================================================================

function escapeHtml(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function normalizeText(str = '') {
  return String(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function showSnackbar(message, duration = 3200) {
  snackbarText.textContent = message;
  snackbarEl.classList.add('visible');
  clearTimeout(snackbarTimer);
  snackbarTimer = setTimeout(() => {
    snackbarEl.classList.remove('visible');
  }, duration);
}

function googleMapsUrl(placeName) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${placeName} Belo Horizonte`)}`;
}

function normalizeExternalUrl(raw = '') {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return '';
}

function formatPrettyUrlLabel(rawUrl) {
  try {
    const normalized = normalizeExternalUrl(rawUrl);
    const u = new URL(normalized);
    const host = u.hostname.replace(/^www\./i, '');
    const parts = u.pathname.split('/').filter(Boolean);
    const tail = parts.length ? parts[parts.length - 1] : '';
    if (!tail) return host;
    let decoded = tail;
    try {
      decoded = decodeURIComponent(tail);
    } catch {
      decoded = tail;
    }
    const shortTail = decoded.length > 24 ? `${decoded.slice(0, 24)}…` : decoded;
    return `${host}/${shortTail}`;
  } catch {
    const str = String(rawUrl || '');
    return str.length > 30 ? `${str.slice(0, 30)}…` : str;
  }
}

function renderNotesWithLinksHtml(text = '') {
  if (!text) return '';
  const urlRegex = /(https?:\/\/[^\s<>"']+)/gi;
  let result = '';
  let lastIndex = 0;
  let match;
  while ((match = urlRegex.exec(text)) !== null) {
    const start = match.index;
    let url = match[0];
    let trailing = '';
    while (/[.,);!?]$/.test(url)) {
      trailing = url.slice(-1) + trailing;
      url = url.slice(0, -1);
    }
    result += escapeHtml(text.slice(lastIndex, start));
    const safeHref = normalizeExternalUrl(url);
    if (safeHref) {
      result += `<a class="inline-note-link" href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer" data-stop-card-open><span class="material-symbols-rounded" aria-hidden="true">link</span><span>${escapeHtml(formatPrettyUrlLabel(safeHref))}</span></a>`;
    } else {
      result += escapeHtml(url);
    }
    result += escapeHtml(trailing);
    lastIndex = start + match[0].length;
  }
  result += escapeHtml(text.slice(lastIndex));
  return result.replace(/\n/g, '<br />');
}

function categoryIcon(cat) {
  switch (cat) {
    case 'Bar':
      return 'local_bar';
    case 'Hamburgueria':
      return 'lunch_dining';
    case 'Café':
    case 'Café / Lanche':
      return 'local_cafe';
    default:
      return 'restaurant';
  }
}

function categoryBadgeClass(cat) {
  switch (cat) {
    case 'Bar':
      return 'cat-bar';
    case 'Hamburgueria':
      return 'cat-hamburgueria';
    case 'Café':
    case 'Café / Lanche':
      return 'cat-cafe';
    default:
      return 'cat-restaurante';
  }
}

function formatGoogleRating(val) {
  const num = Number(val) || 0;
  return num > 0 ? num.toFixed(1).replace('.', ',') : '';
}

function giftStatusMeta(status) {
  switch (status) {
    case 'bought':
      return { label: 'Comprado', icon: 'shopping_bag', badgeClass: 'badge-warn', next: 'gifted', nextLabel: 'Marcar entregue' };
    case 'gifted':
      return { label: 'Entregue', icon: 'celebration', badgeClass: 'badge-success', next: 'idea', nextLabel: 'Voltar p/ ideia' };
    default:
      return { label: 'Ideia', icon: 'lightbulb', badgeClass: 'badge-primary', next: 'bought', nextLabel: 'Marcar comprado' };
  }
}

function applyTheme(theme) {
  state.config.theme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  const metaTheme = document.getElementById('meta-theme-color');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme === 'dark' ? '#1A1110' : '#FFF8F7');
  }
  const iconName = theme === 'dark' ? 'light_mode' : 'dark_mode';
  const topIcon = document.getElementById('top-theme-icon');
  const railIcon = document.getElementById('rail-theme-icon');
  if (topIcon) topIcon.textContent = iconName;
  if (railIcon) railIcon.textContent = iconName;
  saveConfig(state.config);
}

function setSyncStatus(status, labelOverride = '') {
  state.syncStatus = status;
  syncStatusBtn.dataset.state = status;
  const labels = {
    local: 'Modo local',
    syncing: 'Sincronizando…',
    synced: 'Sheets conectado',
    error: 'Erro ao sincronizar',
  };
  syncStatusLabel.textContent = labelOverride || labels[status] || 'Local';
  syncProgressWrap.hidden = status !== 'syncing';
}

// ==========================================================================
// Persistence + Optional Background Google Sheets Sync
// ==========================================================================

async function syncFromCloud({ silent = false } = {}) {
  if (!state.config.appsScriptUrl) {
    setSyncStatus('local');
    return false;
  }
  setSyncStatus('syncing');
  try {
    const cloudData = await pullFromGoogleSheets(state.config.appsScriptUrl);
    state.data = cloudData;
    saveLocalData(state.data);
    state.config.lastSyncedAt = new Date().toISOString();
    saveConfig(state.config);
    setSyncStatus('synced');
    renderCurrentTab();
    if (!silent) showSnackbar('Sincronizado com o Google Sheets!');
    return true;
  } catch (err) {
    setSyncStatus('error');
    if (!silent) showSnackbar(`Não foi possível sincronizar: ${err.message}`, 4200);
    return false;
  }
}

async function persistUpsert(collection, item, options = {}) {
  const list = state.data[collection];
  const idx = list.findIndex((x) => x.id === item.id);
  const enriched = { ...item, updatedAt: new Date().toISOString() };
  if (idx >= 0) {
    list[idx] = enriched;
  } else {
    list.unshift(enriched);
  }
  saveLocalData(state.data);
  renderCurrentTab();

  if (state.config.appsScriptUrl) {
    setSyncStatus('syncing');
    try {
      const res = await pushUpsertToSheet(state.config.appsScriptUrl, collection, enriched, options);
      let finalItem = enriched;
      if (res && res.item && res.item.id) {
        finalItem = { ...enriched, ...res.item };
        const freshList = state.data[collection];
        const freshIdx = freshList.findIndex((x) => x.id === finalItem.id);
        if (freshIdx >= 0) {
          freshList[freshIdx] = finalItem;
          saveLocalData(state.data);
          renderCurrentTab();
        }
        if (
          collection === 'movies' &&
          finalItem.platform &&
          (finalItem.platform !== item.platform || options.refreshPlatform)
        ) {
          showSnackbar(`Onde assistir "${finalItem.title}": ${finalItem.platform}`, 4000);
        }
      }
      state.config.lastSyncedAt = new Date().toISOString();
      saveConfig(state.config);
      setSyncStatus('synced');
      return finalItem;
    } catch {
      setSyncStatus('error');
      showSnackbar('Salvo neste dispositivo. Falha ao enviar para o Sheets.');
    }
  }
  return enriched;
}

async function persistDelete(collection, id) {
  state.data[collection] = state.data[collection].filter((x) => x.id !== id);
  saveLocalData(state.data);
  renderCurrentTab();

  if (state.config.appsScriptUrl) {
    setSyncStatus('syncing');
    try {
      await pushDeleteToSheet(state.config.appsScriptUrl, collection, id);
      state.config.lastSyncedAt = new Date().toISOString();
      saveConfig(state.config);
      setSyncStatus('synced');
    } catch {
      setSyncStatus('error');
      showSnackbar('Removido localmente. Falha ao atualizar o Sheets.');
    }
  }
}

// ==========================================================================
// Navigation & Shell Controls
// ==========================================================================

function setActiveTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('[data-nav-tab]').forEach((btn) => {
    const isActive = btn.dataset.navTab === tab;
    btn.classList.toggle('active', isActive);
    if (isActive) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });

  const subtitles = {
    food: 'BH · Restaurantes & Bares',
    movies: 'Sessão pipoca · Filmes & Séries',
    gifts: 'Ideias especiais · Presentes JoRa',
  };
  const fabLabels = {
    food: 'Novo lugar',
    movies: 'Novo filme',
    gifts: 'Novo presente',
  };
  topBarSubtitle.textContent = subtitles[tab];
  mainFab.setAttribute('aria-label', fabLabels[tab]);
  mainFab.setAttribute('title', fabLabels[tab]);
  const railFab = document.getElementById('rail-fab');
  if (railFab) {
    railFab.setAttribute('aria-label', fabLabels[tab]);
    railFab.setAttribute('title', fabLabels[tab]);
  }

  renderCurrentTab();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderCurrentTab() {
  if (state.activeTab === 'food') renderFoodView();
  else if (state.activeTab === 'movies') renderMoviesView();
  else renderGiftsView();
}

// ==========================================================================
// TAB 1: FOOD PLACES (BH)
// ==========================================================================

function getFilteredFood() {
  const f = state.filters.food;
  const q = normalizeText(f.search.trim());
  let items = [...state.data.food];

  if (f.subtab === 'wishlist') items = items.filter((i) => i.status !== 'visited');
  else if (f.subtab === 'visited') items = items.filter((i) => i.status === 'visited');
  else if (f.subtab === 'favorites') items = items.filter((i) => Boolean(i.favorite));

  if (f.category) items = items.filter((i) => i.category === f.category);
  if (f.duoOnly) items = items.filter((i) => Boolean(i.duoGourmet));

  if (q) {
    items = items.filter((i) => {
      const hay = normalizeText(
        `${i.name} ${i.category} ${i.review} ${i.tags} ${i.neighborhood} ${i.duoGourmet ? 'duo gourmet' : ''} ${i.duoGourmetSchedule || ''}`
      );
      return hay.includes(q);
    });
  }

  if (f.sort === 'rating') {
    items.sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0) || a.name.localeCompare(b.name, 'pt-BR'));
  } else if (f.sort === 'google') {
    items.sort(
      (a, b) => (Number(b.googleRating) || 0) - (Number(a.googleRating) || 0) || a.name.localeCompare(b.name, 'pt-BR')
    );
  } else if (f.sort === 'alpha') {
    items.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  } else if (f.sort === 'recent') {
    items.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  } else {
    // Default: Favorites & highest-rated reviewed first, then wishlist neatly ordered
    items.sort((a, b) => {
      const aVisited = a.status === 'visited' ? 1 : 0;
      const bVisited = b.status === 'visited' ? 1 : 0;
      if (aVisited !== bVisited) return bVisited - aVisited;
      if (aVisited && bVisited) {
        if (Boolean(b.favorite) !== Boolean(a.favorite)) return Number(b.favorite) - Number(a.favorite);
        return (Number(b.rating) || 0) - (Number(a.rating) || 0);
      }
      const catDiff = FOOD_CATEGORIES.indexOf(a.category) - FOOD_CATEGORIES.indexOf(b.category);
      if (catDiff !== 0) return catDiff;
      return (Number(b.googleRating) || 0) - (Number(a.googleRating) || 0) || a.name.localeCompare(b.name, 'pt-BR');
    });
  }

  return items;
}

function renderFoodCard(place) {
  const isVisited = place.status === 'visited';
  const tags = place.tags
    ? place.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
    : [];

  let returnBadge = '';
  if (place.wouldReturn === 'Com certeza') {
    returnBadge = `<span class="m3-badge badge-success"><span class="material-symbols-rounded">verified</span>Voltaríamos!</span>`;
  } else if (place.wouldReturn === 'Talvez') {
    returnBadge = `<span class="m3-badge badge-warn">Talvez</span>`;
  } else if (place.wouldReturn === 'Passo') {
    returnBadge = `<span class="m3-badge badge-pass">Passo</span>`;
  }

  const gScore = formatGoogleRating(place.googleRating);
  const gMapsRow = !isVisited && (gScore || place.googleReviews)
    ? `
      <div class="gmaps-score-row">
        <span class="gmaps-score-left">
          <span class="material-symbols-rounded" aria-hidden="true">${gScore ? 'star' : 'new_releases'}</span>
          ${gScore ? `Google Maps ${gScore}` : escapeHtml(place.googleReviews)}
        </span>
        ${gScore && place.googleReviews ? `<span class="gmaps-reviews-count">${escapeHtml(place.googleReviews)} avaliações</span>` : ''}
      </div>
    `
    : '';

  const duoStrip = place.duoGourmet
    ? `
      <div class="duo-schedule-strip">
        <span class="material-symbols-rounded" aria-hidden="true">confirmation_number</span>
        <div>
          <strong>Duo Gourmet</strong>${place.duoGourmetSchedule ? ` · ${escapeHtml(place.duoGourmetSchedule)}` : ' · Disponível'}
        </div>
      </div>
    `
    : '';

  return `
    <article class="jora-card ${isVisited ? '' : 'is-wishlist'} ${place.favorite ? 'is-favorite' : ''}" data-card-id="${escapeHtml(place.id)}">
      <div class="card-top-row">
        <div class="card-title-block" data-open-food="${escapeHtml(place.id)}">
          <div class="card-badges-row">
            <span class="m3-badge ${categoryBadgeClass(place.category)}">
              <span class="material-symbols-rounded">${categoryIcon(place.category)}</span>
              ${escapeHtml(place.category || 'Restaurante')}
            </span>
            ${
              isVisited
                ? `<span class="m3-badge badge-tertiary"><span class="material-symbols-rounded">check_circle</span>Já fomos</span>`
                : `<span class="m3-badge"><span class="material-symbols-rounded">bookmark</span>Wishlist</span>`
            }
            ${returnBadge}
          </div>
          <h3 class="card-title">${escapeHtml(place.name)}</h3>
          ${
            place.neighborhood || place.priceRange
              ? `<div class="card-subinfo">
                  ${place.neighborhood ? `<span>${escapeHtml(place.neighborhood)}</span>` : ''}
                  ${place.priceRange ? `<span>· ${escapeHtml(place.priceRange)}</span>` : ''}
                </div>`
              : ''
          }
        </div>

        <div class="card-icon-actions">
          <md-icon-button
            class="fav-btn ${place.favorite ? 'is-fav' : ''}"
            data-toggle-fav-food="${escapeHtml(place.id)}"
            aria-label="${place.favorite ? 'Remover dos favoritos' : 'Favoritar lugar'}"
            title="Favorito"
          >
            <md-icon class="${place.favorite ? 'icon-filled' : ''}">favorite</md-icon>
          </md-icon-button>
        </div>
      </div>

      ${isVisited ? `<div class="rating-row">${renderStarsHtml(place.rating)}</div>` : ''}

      ${gMapsRow}
      ${duoStrip}

      ${
        place.review
          ? `<p class="card-review" data-open-food="${escapeHtml(place.id)}">${escapeHtml(place.review)}</p>`
          : ''
      }

      ${
        tags.length
          ? `<div class="card-tags">${tags.map((t) => `<span class="tag-pill">${escapeHtml(t)}</span>`).join('')}</div>`
          : ''
      }

      <div class="card-footer">
        <div class="card-footer-left">
          ${
            !isVisited
              ? `<button type="button" class="compact-action-btn primary-action" data-review-food="${escapeHtml(place.id)}">
                  <md-ripple></md-ripple>
                  <span class="material-symbols-rounded">rate_review</span>
                  Já fomos! Avaliar
                </button>`
              : `<button type="button" class="compact-action-btn" data-open-food="${escapeHtml(place.id)}">
                  <md-ripple></md-ripple>
                  <span class="material-symbols-rounded">auto_stories</span>
                  Ler review
                </button>`
          }
        </div>

        <div class="card-footer-right">
          <a
            class="compact-action-btn ghost-action"
            href="${googleMapsUrl(place.name)}"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Abrir ${escapeHtml(place.name)} no Google Maps"
          >
            <span class="material-symbols-rounded">map</span>
            Maps
          </a>
          <button
            type="button"
            class="compact-action-btn ghost-action"
            data-edit-food="${escapeHtml(place.id)}"
            aria-label="Editar ${escapeHtml(place.name)}"
          >
            <span class="material-symbols-rounded">edit</span>
          </button>
        </div>
      </div>
    </article>
  `;
}

function renderFoodView() {
  const allFood = state.data.food;
  const wishlistCount = allFood.filter((x) => x.status !== 'visited').length;
  const visitedCount = allFood.filter((x) => x.status === 'visited').length;
  const favCount = allFood.filter((x) => Boolean(x.favorite)).length;
  const duoCount = allFood.filter((x) => Boolean(x.duoGourmet)).length;
  const f = state.filters.food;
  const filtered = getFilteredFood();

  const subtabOrder = ['all', 'wishlist', 'visited', 'favorites'];
  const activeTabIdx = Math.max(0, subtabOrder.indexOf(f.subtab));

  let listMarkup = '';
  if (filtered.length === 0) {
    listMarkup = `
      <div class="empty-state">
        <div class="empty-state-icon"><span class="material-symbols-rounded">restaurant_menu</span></div>
        <h3>Nenhum lugar encontrado</h3>
        <p>Tente limpar a busca ou os filtros, ou adicione uma nova descoberta em BH para o nosso guia.</p>
        <md-filled-tonal-button id="empty-food-add-btn">
          <md-icon slot="icon">add</md-icon>
          Adicionar restaurante
        </md-filled-tonal-button>
      </div>
    `;
  } else if (f.subtab === 'wishlist' && !f.category && f.sort === 'default') {
    // Group Wishlist by category just like their original BH list!
    listMarkup = FOOD_CATEGORIES.map((cat) => {
      const catItems = filtered.filter((i) => i.category === cat);
      if (!catItems.length) return '';
      return `
        <section class="cards-section-group">
          <div class="group-heading-row">
            <h2 class="group-heading">
              <span class="material-symbols-rounded">${categoryIcon(cat)}</span>
              ${escapeHtml(cat)} · ${catItems.length}
            </h2>
          </div>
          <div class="cards-grid">${catItems.map(renderFoodCard).join('')}</div>
        </section>
      `;
    }).join('');
  } else {
    listMarkup = `<div class="cards-grid">${filtered.map(renderFoodCard).join('')}</div>`;
  }

  pageContent.innerHTML = `
    <section class="section-header">
      <div class="section-header-copy">
        <div class="section-eyebrow">
          <span class="material-symbols-rounded">favorite</span>
          Lista Gastronômica de BH
        </div>
        <h2 class="section-heading">Onde comer em Belo Horizonte</h2>
        <p class="section-meta">
          <strong>${visitedCount}</strong> avaliados · <strong>${wishlistCount}</strong> na wishlist · <strong>${duoCount}</strong> no Duo Gourmet.
        </p>
      </div>
      <div class="section-header-actions">
        <md-filled-tonal-button id="open-food-roulette-btn">
          <md-icon slot="icon">casino</md-icon>
          Onde vamos hoje?
        </md-filled-tonal-button>
      </div>
    </section>

    <div class="controls-stack">
      <div class="m3-tabs-shell">
        <md-tabs id="food-subtabs" active-tab-index="${activeTabIdx}">
          <md-primary-tab data-subtab="all"><span class="tab-label-inline">Todos <span class="tab-count-badge">${allFood.length}</span></span></md-primary-tab>
          <md-primary-tab data-subtab="wishlist"><span class="tab-label-inline">Quero Ir <span class="tab-count-badge">${wishlistCount}</span></span></md-primary-tab>
          <md-primary-tab data-subtab="visited"><span class="tab-label-inline">Já Fomos <span class="tab-count-badge">${visitedCount}</span></span></md-primary-tab>
          <md-primary-tab data-subtab="favorites"><span class="tab-label-inline">Favoritos <span class="tab-count-badge">${favCount}</span></span></md-primary-tab>
        </md-tabs>
      </div>

      <div class="search-sort-row">
        <div class="m3-search-bar">
          <span class="material-symbols-rounded search-icon" aria-hidden="true">search</span>
          <input
            type="search"
            id="food-search-input"
            placeholder="Buscar lugar, bairro, Duo Gourmet ou review…"
            value="${escapeHtml(f.search)}"
            aria-label="Buscar restaurantes"
          />
          <button type="button" class="search-clear-btn" id="food-search-clear" ${f.search ? '' : 'hidden'} aria-label="Limpar busca">
            <span class="material-symbols-rounded">close</span>
          </button>
        </div>

        <label class="sort-select-wrap">
          <span class="material-symbols-rounded" aria-hidden="true">sort</span>
          <select id="food-sort-select" aria-label="Ordenar lugares">
            <option value="default" ${f.sort === 'default' ? 'selected' : ''}>Destaque</option>
            <option value="google" ${f.sort === 'google' ? 'selected' : ''}>Melhor nota Google</option>
            <option value="rating" ${f.sort === 'rating' ? 'selected' : ''}>Nossa melhor nota</option>
            <option value="alpha" ${f.sort === 'alpha' ? 'selected' : ''}>Ordem A–Z</option>
            <option value="recent" ${f.sort === 'recent' ? 'selected' : ''}>Mais recentes</option>
          </select>
        </label>
      </div>

      <div class="chips-scroll">
        <md-chip-set id="food-category-chips">
          ${FOOD_CATEGORIES.map(
            (cat) => `
              <md-filter-chip
                label="${escapeHtml(cat)}"
                data-cat="${escapeHtml(cat)}"
                ${f.category === cat ? 'selected' : ''}
              ></md-filter-chip>
            `
          ).join('')}
          <md-filter-chip
            id="food-duo-chip"
            class="duo-filter-chip"
            label="Duo Gourmet (${duoCount})"
            ${f.duoOnly ? 'selected' : ''}
          ></md-filter-chip>
        </md-chip-set>
      </div>
    </div>

    ${listMarkup}
  `;

  // Wire Food view events
  const tabsEl = document.getElementById('food-subtabs');
  tabsEl?.addEventListener('change', () => {
    const selected = subtabOrder[tabsEl.activeTabIndex] || 'all';
    if (state.filters.food.subtab !== selected) {
      state.filters.food.subtab = selected;
      renderFoodView();
    }
  });

  const searchInput = document.getElementById('food-search-input');
  const clearBtn = document.getElementById('food-search-clear');
  searchInput?.addEventListener('input', (e) => {
    state.filters.food.search = e.target.value;
    renderFoodView();
    const fresh = document.getElementById('food-search-input');
    if (fresh) {
      fresh.focus();
      fresh.setSelectionRange(fresh.value.length, fresh.value.length);
    }
  });
  clearBtn?.addEventListener('click', () => {
    state.filters.food.search = '';
    renderFoodView();
  });

  document.getElementById('food-sort-select')?.addEventListener('change', (e) => {
    state.filters.food.sort = e.target.value;
    renderFoodView();
  });

  document.querySelectorAll('#food-category-chips md-filter-chip[data-cat]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const cat = chip.dataset.cat;
      state.filters.food.category = state.filters.food.category === cat ? '' : cat;
      renderFoodView();
    });
  });

  document.getElementById('food-duo-chip')?.addEventListener('click', () => {
    state.filters.food.duoOnly = !state.filters.food.duoOnly;
    renderFoodView();
  });

  document.getElementById('open-food-roulette-btn')?.addEventListener('click', () => openRouletteDialog('food'));
  document.getElementById('empty-food-add-btn')?.addEventListener('click', () => openFoodEditor());

  pageContent.querySelectorAll('[data-open-food]').forEach((el) => {
    el.addEventListener('click', () => {
      const item = state.data.food.find((x) => x.id === el.dataset.openFood);
      if (item) openFoodDetail(item);
    });
  });

  pageContent.querySelectorAll('[data-edit-food]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const item = state.data.food.find((x) => x.id === el.dataset.editFood);
      if (item) openFoodEditor(item);
    });
  });

  pageContent.querySelectorAll('[data-review-food]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const item = state.data.food.find((x) => x.id === el.dataset.reviewFood);
      if (item) openFoodEditor({ ...item, status: 'visited', rating: item.rating || 4.5 }, { promotingToVisited: true });
    });
  });

  pageContent.querySelectorAll('[data-toggle-fav-food]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const item = state.data.food.find((x) => x.id === el.dataset.toggleFavFood);
      if (!item) return;
      const updated = { ...item, favorite: !item.favorite };
      persistUpsert('food', updated);
      showSnackbar(updated.favorite ? `${updated.name} adicionado aos favoritos!` : `${updated.name} removido dos favoritos.`);
    });
  });
}

// ==========================================================================
// TAB 2: MOVIES & SERIES
// ==========================================================================

function getFilteredMovies() {
  const f = state.filters.movies;
  const q = normalizeText(f.search.trim());
  let items = [...state.data.movies];

  if (f.subtab === 'wishlist') items = items.filter((i) => i.status !== 'watched');
  else if (f.subtab === 'watched') items = items.filter((i) => i.status === 'watched');
  else if (f.subtab === 'favorites') items = items.filter((i) => Boolean(i.favorite));

  if (f.type) items = items.filter((i) => i.type === f.type);

  if (q) {
    items = items.filter((i) =>
      normalizeText(`${i.title} ${i.type} ${i.platform} ${i.genre} ${i.review}`).includes(q)
    );
  }

  if (f.sort === 'rating') {
    items.sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0));
  } else if (f.sort === 'alpha') {
    items.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
  } else {
    items.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  }
  return items;
}

function renderWatchStripHtml(platform, { inEditor = false } = {}) {
  const hasPlatform = Boolean(platform && String(platform).trim());
  const isConnected = Boolean(state.config.appsScriptUrl);

  if (hasPlatform) {
    return `
      <div class="watch-strip" aria-label="Onde assistir (somente leitura)">
        <span class="watch-strip-left">
          <span class="material-symbols-rounded" aria-hidden="true">live_tv</span>
          <span>Onde assistir: <strong>${escapeHtml(platform)}</strong></span>
        </span>
        ${inEditor ? '<span class="watch-strip-meta">Somente leitura · automático</span>' : ''}
      </div>
    `;
  }

  if (inEditor) {
    return `
      <div class="watch-strip is-pending" aria-label="Onde assistir (somente leitura)">
        <span class="watch-strip-left">
          <span class="material-symbols-rounded" aria-hidden="true">auto_awesome</span>
          <span>Onde assistir: <strong>${isConnected ? 'buscado automaticamente ao salvar' : 'automático com Sheets conectado'}</strong></span>
        </span>
        <span class="watch-strip-meta">Somente leitura</span>
      </div>
    `;
  }

  if (isConnected) {
    return `
      <div class="watch-strip is-pending" aria-label="Onde assistir">
        <span class="watch-strip-left">
          <span class="material-symbols-rounded" aria-hidden="true">live_tv</span>
          <span>Onde assistir: <strong>Buscando no streaming BR…</strong></span>
        </span>
      </div>
    `;
  }

  return '';
}

function renderMovieCard(movie) {
  const isWatched = movie.status === 'watched';
  const watchStrip = renderWatchStripHtml(movie.platform);
  return `
    <article class="jora-card ${isWatched ? '' : 'is-wishlist'} ${movie.favorite ? 'is-favorite' : ''}">
      <div class="card-top-row">
        <div class="card-title-block" data-open-movie="${escapeHtml(movie.id)}">
          <div class="card-badges-row">
            <span class="m3-badge badge-primary">
              <span class="material-symbols-rounded">${movie.type === 'Série' ? 'tv' : 'movie'}</span>
              ${escapeHtml(movie.type || 'Filme')}
            </span>
            ${
              isWatched
                ? `<span class="m3-badge badge-tertiary"><span class="material-symbols-rounded">check_circle</span>Assistido</span>`
                : `<span class="m3-badge"><span class="material-symbols-rounded">bookmark</span>Para ver</span>`
            }
          </div>
          <h3 class="card-title">${escapeHtml(movie.title)}</h3>
          ${movie.genre ? `<div class="card-subinfo"><span>${escapeHtml(movie.genre)}</span></div>` : ''}
        </div>
        <div class="card-icon-actions">
          <md-icon-button
            class="fav-btn ${movie.favorite ? 'is-fav' : ''}"
            data-toggle-fav-movie="${escapeHtml(movie.id)}"
            aria-label="Favoritar"
          >
            <md-icon class="${movie.favorite ? 'icon-filled' : ''}">favorite</md-icon>
          </md-icon-button>
        </div>
      </div>

      ${watchStrip}
      ${isWatched ? `<div class="rating-row">${renderStarsHtml(movie.rating)}</div>` : ''}
      ${movie.review ? `<p class="card-review" data-open-movie="${escapeHtml(movie.id)}">${escapeHtml(movie.review)}</p>` : ''}

      <div class="card-footer">
        <div class="card-footer-left">
          ${
            !isWatched
              ? `<button type="button" class="compact-action-btn primary-action" data-watch-movie="${escapeHtml(movie.id)}">
                  <md-ripple></md-ripple>
                  <span class="material-symbols-rounded">done_all</span>
                  Já assistimos!
                </button>`
              : `<button type="button" class="compact-action-btn" data-open-movie="${escapeHtml(movie.id)}">
                  <md-ripple></md-ripple>
                  <span class="material-symbols-rounded">visibility</span>
                  Ver notas
                </button>`
          }
        </div>
        <div class="card-footer-right">
          <button type="button" class="compact-action-btn ghost-action" data-edit-movie="${escapeHtml(movie.id)}" aria-label="Editar">
            <span class="material-symbols-rounded">edit</span>
          </button>
          <button type="button" class="compact-action-btn ghost-action" data-delete-movie="${escapeHtml(movie.id)}" aria-label="Excluir">
            <span class="material-symbols-rounded">delete</span>
          </button>
        </div>
      </div>
    </article>
  `;
}

function renderMoviesView() {
  const allMovies = state.data.movies;
  const watchCount = allMovies.filter((x) => x.status !== 'watched').length;
  const watchedCount = allMovies.filter((x) => x.status === 'watched').length;
  const favCount = allMovies.filter((x) => Boolean(x.favorite)).length;
  const f = state.filters.movies;
  const filtered = getFilteredMovies();

  const subtabOrder = ['all', 'wishlist', 'watched', 'favorites'];
  const activeTabIdx = Math.max(0, subtabOrder.indexOf(f.subtab));

  const bodyMarkup =
    allMovies.length === 0
      ? `
        <div class="empty-state">
          <div class="empty-state-icon"><span class="material-symbols-rounded">theaters</span></div>
          <h3>Nossa sessão cinema começa aqui</h3>
          <p>Salve filmes, séries e documentários para a próxima noite de pipoca — e avaliem juntos depois de assistir.</p>
          <md-filled-button id="empty-movie-add-btn">
            <md-icon slot="icon">add</md-icon>
            Adicionar primeiro filme
          </md-filled-button>
        </div>
      `
      : filtered.length === 0
        ? `
          <div class="empty-state">
            <div class="empty-state-icon"><span class="material-symbols-rounded">search_off</span></div>
            <h3>Nenhum título encontrado</h3>
            <p>Nenhum filme ou série corresponde aos filtros atuais.</p>
          </div>
        `
        : `<div class="cards-grid">${filtered.map(renderMovieCard).join('')}</div>`;

  pageContent.innerHTML = `
    <section class="section-header">
      <div class="section-header-copy">
        <div class="section-eyebrow">
          <span class="material-symbols-rounded">movie_filter</span>
          Noite de Cinema JoRa
        </div>
        <h2 class="section-heading">Filmes &amp; Séries para ver juntos</h2>
        <p class="section-meta">
          ${
            allMovies.length
              ? `<strong>${watchCount}</strong> na fila para assistir e <strong>${watchedCount}</strong> já maratonados.`
              : 'Pronto para guardar nossa lista de filmes, séries e notas da sessão pipoca.'
          }
        </p>
      </div>
      <div class="section-header-actions">
        ${
          allMovies.length > 0 && state.config.appsScriptUrl
            ? `<md-outlined-button id="refresh-movie-platforms-btn">
                <md-icon slot="icon">live_tv</md-icon>
                Atualizar onde assistir
              </md-outlined-button>`
            : ''
        }
        <md-filled-tonal-button id="open-movie-roulette-btn" ${watchCount === 0 ? 'disabled' : ''}>
          <md-icon slot="icon">casino</md-icon>
          Sortear filme
        </md-filled-tonal-button>
      </div>
    </section>

    <div class="controls-stack">
      <div class="m3-tabs-shell">
        <md-tabs id="movies-subtabs" active-tab-index="${activeTabIdx}">
          <md-primary-tab><span class="tab-label-inline">Todos <span class="tab-count-badge">${allMovies.length}</span></span></md-primary-tab>
          <md-primary-tab><span class="tab-label-inline">Para Assistir <span class="tab-count-badge">${watchCount}</span></span></md-primary-tab>
          <md-primary-tab><span class="tab-label-inline">Já Assistimos <span class="tab-count-badge">${watchedCount}</span></span></md-primary-tab>
          <md-primary-tab><span class="tab-label-inline">Favoritos <span class="tab-count-badge">${favCount}</span></span></md-primary-tab>
        </md-tabs>
      </div>

      <div class="search-sort-row">
        <div class="m3-search-bar">
          <span class="material-symbols-rounded search-icon" aria-hidden="true">search</span>
          <input
            type="search"
            id="movies-search-input"
            placeholder="Buscar filme, série, plataforma ou gênero…"
            value="${escapeHtml(f.search)}"
          />
          <button type="button" class="search-clear-btn" id="movies-search-clear" ${f.search ? '' : 'hidden'} aria-label="Limpar busca">
            <span class="material-symbols-rounded">close</span>
          </button>
        </div>

        <label class="sort-select-wrap">
          <span class="material-symbols-rounded" aria-hidden="true">sort</span>
          <select id="movies-sort-select" aria-label="Ordenar filmes">
            <option value="default" ${f.sort === 'default' ? 'selected' : ''}>Mais recentes</option>
            <option value="rating" ${f.sort === 'rating' ? 'selected' : ''}>Melhor nota</option>
            <option value="alpha" ${f.sort === 'alpha' ? 'selected' : ''}>Ordem A–Z</option>
          </select>
        </label>
      </div>

      <div class="chips-scroll">
        <md-chip-set id="movie-type-chips">
          ${MOVIE_TYPES.map(
            (type) => `
              <md-filter-chip
                label="${escapeHtml(type)}"
                data-type="${escapeHtml(type)}"
                ${f.type === type ? 'selected' : ''}
              ></md-filter-chip>
            `
          ).join('')}
        </md-chip-set>
      </div>
    </div>

    ${bodyMarkup}
  `;

  const tabsEl = document.getElementById('movies-subtabs');
  tabsEl?.addEventListener('change', () => {
    const selected = subtabOrder[tabsEl.activeTabIndex] || 'all';
    if (state.filters.movies.subtab !== selected) {
      state.filters.movies.subtab = selected;
      renderMoviesView();
    }
  });

  document.getElementById('movies-search-input')?.addEventListener('input', (e) => {
    state.filters.movies.search = e.target.value;
    renderMoviesView();
    const fresh = document.getElementById('movies-search-input');
    if (fresh) {
      fresh.focus();
      fresh.setSelectionRange(fresh.value.length, fresh.value.length);
    }
  });
  document.getElementById('movies-search-clear')?.addEventListener('click', () => {
    state.filters.movies.search = '';
    renderMoviesView();
  });
  document.getElementById('movies-sort-select')?.addEventListener('change', (e) => {
    state.filters.movies.sort = e.target.value;
    renderMoviesView();
  });

  document.querySelectorAll('#movie-type-chips md-filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const t = chip.dataset.type;
      state.filters.movies.type = state.filters.movies.type === t ? '' : t;
      renderMoviesView();
    });
  });

  document.getElementById('empty-movie-add-btn')?.addEventListener('click', () => openMovieEditor());
  document.getElementById('open-movie-roulette-btn')?.addEventListener('click', () => openRouletteDialog('movies'));
  document.getElementById('refresh-movie-platforms-btn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    setSyncStatus('syncing', 'Buscando streamings…');
    showSnackbar('Atualizando onde assistir no Brasil…', 3500);
    try {
      const res = await refreshMoviePlatformsInSheet(state.config.appsScriptUrl);
      if (res && Array.isArray(res.movies)) {
        state.data.movies = res.movies;
        saveLocalData(state.data);
      }
      state.config.lastSyncedAt = new Date().toISOString();
      saveConfig(state.config);
      setSyncStatus('synced');
      renderCurrentTab();
      showSnackbar('Onde assistir atualizado para todos os títulos!', 3500);
    } catch {
      setSyncStatus('error');
      btn.disabled = false;
      showSnackbar('Erro ao buscar streamings. Confirme se o Apps Script foi atualizado.', 4500);
    }
  });

  pageContent.querySelectorAll('[data-open-movie]').forEach((el) => {
    el.addEventListener('click', () => {
      const item = state.data.movies.find((x) => x.id === el.dataset.openMovie);
      if (item) openMovieDetail(item);
    });
  });
  pageContent.querySelectorAll('[data-edit-movie]').forEach((el) => {
    el.addEventListener('click', () => {
      const item = state.data.movies.find((x) => x.id === el.dataset.editMovie);
      if (item) openMovieEditor(item);
    });
  });
  pageContent.querySelectorAll('[data-watch-movie]').forEach((el) => {
    el.addEventListener('click', () => {
      const item = state.data.movies.find((x) => x.id === el.dataset.watchMovie);
      if (item) openMovieEditor({ ...item, status: 'watched', rating: item.rating || 4.5 });
    });
  });
  pageContent.querySelectorAll('[data-toggle-fav-movie]').forEach((el) => {
    el.addEventListener('click', () => {
      const item = state.data.movies.find((x) => x.id === el.dataset.toggleFavMovie);
      if (!item) return;
      persistUpsert('movies', { ...item, favorite: !item.favorite });
    });
  });
  pageContent.querySelectorAll('[data-delete-movie]').forEach((el) => {
    el.addEventListener('click', () => {
      const item = state.data.movies.find((x) => x.id === el.dataset.deleteMovie);
      if (item) askDelete('movies', item.id, item.title);
    });
  });
}

// ==========================================================================
// TAB 3: GIFTS (WITH SURPRISE MODE!)
// ==========================================================================

function getFilteredGifts() {
  const f = state.filters.gifts;
  const q = normalizeText(f.search.trim());
  let items = [...state.data.gifts];

  if (f.subtab === 'her') items = items.filter((i) => i.recipient === 'Para Ela');
  else if (f.subtab === 'him') items = items.filter((i) => i.recipient === 'Para Ele');
  else if (f.subtab === 'us') items = items.filter((i) => i.recipient === 'Para Nós');

  if (f.status) items = items.filter((i) => i.status === f.status);

  if (q) {
    items = items.filter((i) =>
      normalizeText(`${i.item} ${i.recipient} ${i.occasion} ${i.notes} ${i.priceEstimate}`).includes(q)
    );
  }

  const prioRank = { Alta: 3, Média: 2, Baixa: 1 };
  items.sort((a, b) => (prioRank[b.priority] || 0) - (prioRank[a.priority] || 0));
  return items;
}

function renderGiftCard(gift) {
  const isSecretMasked =
    state.config.surpriseMode &&
    gift.recipient !== 'Para Nós' &&
    !state.revealedGiftIds.has(gift.id);

  if (isSecretMasked) {
    return `
      <article class="gift-surprise-veil">
        <span class="material-symbols-rounded">visibility_off</span>
        <strong>Surpresa oculta (${escapeHtml(gift.recipient)})</strong>
        <span style="font-size: 0.82rem;">Modo Surpresa ativo para ninguém levar spoiler!</span>
        <button type="button" class="compact-action-btn" data-reveal-gift="${escapeHtml(gift.id)}">
          <span class="material-symbols-rounded">visibility</span>
          Revelar item
        </button>
      </article>
    `;
  }

  const meta = giftStatusMeta(gift.status);
  const prioBadge =
    gift.priority === 'Alta'
      ? `<span class="m3-badge badge-primary" title="Prioridade alta"><span class="material-symbols-rounded">flag</span>Alta</span>`
      : gift.priority === 'Média'
        ? `<span class="m3-badge" title="Prioridade média"><span class="material-symbols-rounded">flag</span>Média</span>`
        : '';
  const safeLink = normalizeExternalUrl(gift.link);

  return `
    <article class="jora-card ${gift.status === 'idea' ? 'is-wishlist' : ''}">
      <div class="card-top-row">
        <div class="card-title-block" data-open-gift="${escapeHtml(gift.id)}">
          <div class="card-badges-row">
            <span class="m3-badge badge-tertiary">
              <span class="material-symbols-rounded">person_heart</span>
              ${escapeHtml(gift.recipient || 'Para Nós')}
            </span>
            <span class="m3-badge ${meta.badgeClass}">
              <span class="material-symbols-rounded">${meta.icon}</span>
              ${meta.label}
            </span>
            ${prioBadge}
          </div>
          <h3 class="card-title">${escapeHtml(gift.item)}</h3>
          <div class="card-subinfo">
            ${gift.occasion ? `<span>${escapeHtml(gift.occasion)}</span>` : ''}
            ${gift.priceEstimate ? `<span>· <strong>${escapeHtml(gift.priceEstimate)}</strong></span>` : ''}
          </div>
        </div>
      </div>

      ${
        safeLink
          ? `<div><a class="inline-note-link" href="${escapeHtml(safeLink)}" target="_blank" rel="noopener noreferrer" data-stop-card-open><span class="material-symbols-rounded" aria-hidden="true">open_in_new</span><span>${escapeHtml(formatPrettyUrlLabel(safeLink))}</span></a></div>`
          : ''
      }
      ${gift.notes ? `<div class="gift-card-notes" data-open-gift="${escapeHtml(gift.id)}">${renderNotesWithLinksHtml(gift.notes)}</div>` : ''}

      <div class="card-footer">
        <div class="card-footer-left">
          <button type="button" class="compact-action-btn" data-advance-gift="${escapeHtml(gift.id)}">
            <md-ripple></md-ripple>
            <span class="material-symbols-rounded">arrow_forward</span>
            ${meta.nextLabel}
          </button>
        </div>
        <div class="card-footer-right">
          ${
            safeLink
              ? `<a class="compact-action-btn ghost-action icon-only" href="${escapeHtml(safeLink)}" target="_blank" rel="noopener noreferrer" aria-label="Abrir link da loja" title="Abrir link da loja">
                  <span class="material-symbols-rounded">open_in_new</span>
                </a>`
              : ''
          }
          <button type="button" class="compact-action-btn ghost-action icon-only" data-edit-gift="${escapeHtml(gift.id)}" aria-label="Editar" title="Editar">
            <span class="material-symbols-rounded">edit</span>
          </button>
          <button type="button" class="compact-action-btn ghost-action icon-only" data-delete-gift="${escapeHtml(gift.id)}" aria-label="Excluir" title="Excluir">
            <span class="material-symbols-rounded">delete</span>
          </button>
        </div>
      </div>
    </article>
  `;
}

function renderGiftsView() {
  const allGifts = state.data.gifts;
  const herCount = allGifts.filter((g) => g.recipient === 'Para Ela').length;
  const himCount = allGifts.filter((g) => g.recipient === 'Para Ele').length;
  const usCount = allGifts.filter((g) => g.recipient === 'Para Nós').length;
  const f = state.filters.gifts;
  const filtered = getFilteredGifts();

  const subtabOrder = ['all', 'her', 'him', 'us'];
  const activeTabIdx = Math.max(0, subtabOrder.indexOf(f.subtab));

  const bodyMarkup =
    allGifts.length === 0
      ? `
        <div class="empty-state">
          <div class="empty-state-icon"><span class="material-symbols-rounded">featured_seasonal_and_gifts</span></div>
          <h3>Guarde ideias de presentes sem esquecer</h3>
          <p>Anote desejos, links, tamanhos e ideias surpresa para aniversários, datas especiais ou nossa casa nova.</p>
          <md-filled-button id="empty-gift-add-btn">
            <md-icon slot="icon">add</md-icon>
            Adicionar primeira ideia
          </md-filled-button>
        </div>
      `
      : filtered.length === 0
        ? `
          <div class="empty-state">
            <div class="empty-state-icon"><span class="material-symbols-rounded">search_off</span></div>
            <h3>Nenhum presente encontrado</h3>
            <p>Limpe os filtros ou adicione uma nova ideia de presente.</p>
          </div>
        `
        : `<div class="cards-grid">${filtered.map(renderGiftCard).join('')}</div>`;

  pageContent.innerHTML = `
    <section class="section-header">
      <div class="section-header-copy">
        <div class="section-eyebrow">
          <span class="material-symbols-rounded">redeem</span>
          Lista de Desejos &amp; Surpresas
        </div>
        <h2 class="section-heading">Ideias de Presentes</h2>
        <p class="section-meta">
          ${
            allGifts.length
              ? `<strong>${allGifts.length}</strong> ${allGifts.length === 1 ? 'ideia salva' : 'ideias salvas'} para surpreender nas datas especiais.`
              : 'Organize presentes Para Ela, Para Ele e Para Nós com links, ocasiões e Modo Surpresa.'
          }
        </p>
      </div>
    </section>

    <div class="controls-stack">
      <div class="surprise-toggle-bar">
        <div class="surprise-toggle-info">
          <span class="material-symbols-rounded">visibility_off</span>
          <div>
            <strong>Modo Surpresa</strong>
            <span>Oculta presentes "Para Ela" e "Para Ele" quando vocês estiverem olhando juntos.</span>
          </div>
        </div>
        <md-switch id="surprise-mode-switch" ${state.config.surpriseMode ? 'selected' : ''} aria-label="Ativar modo surpresa"></md-switch>
      </div>

      <div class="m3-tabs-shell">
        <md-tabs id="gifts-subtabs" active-tab-index="${activeTabIdx}">
          <md-primary-tab><span class="tab-label-inline">Todos <span class="tab-count-badge">${allGifts.length}</span></span></md-primary-tab>
          <md-primary-tab><span class="tab-label-inline">Para Ela <span class="tab-count-badge">${herCount}</span></span></md-primary-tab>
          <md-primary-tab><span class="tab-label-inline">Para Ele <span class="tab-count-badge">${himCount}</span></span></md-primary-tab>
          <md-primary-tab><span class="tab-label-inline">Para Nós <span class="tab-count-badge">${usCount}</span></span></md-primary-tab>
        </md-tabs>
      </div>

      <div class="search-sort-row">
        <div class="m3-search-bar">
          <span class="material-symbols-rounded search-icon" aria-hidden="true">search</span>
          <input
            type="search"
            id="gifts-search-input"
            placeholder="Buscar presente ou ocasião…"
            value="${escapeHtml(f.search)}"
          />
          <button type="button" class="search-clear-btn" id="gifts-search-clear" ${f.search ? '' : 'hidden'} aria-label="Limpar busca">
            <span class="material-symbols-rounded">close</span>
          </button>
        </div>
      </div>

      <div class="chips-scroll">
        <md-chip-set id="gift-status-chips">
          <md-filter-chip label="Ideia" data-status="idea" ${f.status === 'idea' ? 'selected' : ''}></md-filter-chip>
          <md-filter-chip label="Comprado" data-status="bought" ${f.status === 'bought' ? 'selected' : ''}></md-filter-chip>
          <md-filter-chip label="Entregue" data-status="gifted" ${f.status === 'gifted' ? 'selected' : ''}></md-filter-chip>
        </md-chip-set>
      </div>
    </div>

    ${bodyMarkup}
  `;

  document.getElementById('surprise-mode-switch')?.addEventListener('change', (e) => {
    state.config.surpriseMode = e.target.selected;
    state.revealedGiftIds.clear();
    saveConfig(state.config);
    renderGiftsView();
  });

  const tabsEl = document.getElementById('gifts-subtabs');
  tabsEl?.addEventListener('change', () => {
    const selected = subtabOrder[tabsEl.activeTabIndex] || 'all';
    if (state.filters.gifts.subtab !== selected) {
      state.filters.gifts.subtab = selected;
      renderGiftsView();
    }
  });

  document.getElementById('gifts-search-input')?.addEventListener('input', (e) => {
    state.filters.gifts.search = e.target.value;
    renderGiftsView();
    const fresh = document.getElementById('gifts-search-input');
    if (fresh) {
      fresh.focus();
      fresh.setSelectionRange(fresh.value.length, fresh.value.length);
    }
  });
  document.getElementById('gifts-search-clear')?.addEventListener('click', () => {
    state.filters.gifts.search = '';
    renderGiftsView();
  });

  document.querySelectorAll('#gift-status-chips md-filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const s = chip.dataset.status;
      state.filters.gifts.status = state.filters.gifts.status === s ? '' : s;
      renderGiftsView();
    });
  });

  document.getElementById('empty-gift-add-btn')?.addEventListener('click', () => openGiftEditor());

  pageContent.querySelectorAll('[data-reveal-gift]').forEach((el) => {
    el.addEventListener('click', () => {
      state.revealedGiftIds.add(el.dataset.revealGift);
      renderGiftsView();
    });
  });

  pageContent.querySelectorAll('[data-advance-gift]').forEach((el) => {
    el.addEventListener('click', () => {
      const gift = state.data.gifts.find((x) => x.id === el.dataset.advanceGift);
      if (!gift) return;
      const nextStatus = giftStatusMeta(gift.status).next;
      persistUpsert('gifts', { ...gift, status: nextStatus });
      showSnackbar(`Status atualizado para "${giftStatusMeta(nextStatus).label}"!`);
    });
  });

  pageContent.querySelectorAll('[data-edit-gift]').forEach((el) => {
    el.addEventListener('click', () => {
      const gift = state.data.gifts.find((x) => x.id === el.dataset.editGift);
      if (gift) openGiftEditor(gift);
    });
  });

  pageContent.querySelectorAll('[data-stop-card-open]').forEach((el) => {
    el.addEventListener('click', (e) => e.stopPropagation());
  });

  pageContent.querySelectorAll('[data-open-gift]').forEach((el) => {
    el.addEventListener('click', () => {
      const gift = state.data.gifts.find((x) => x.id === el.dataset.openGift);
      if (gift) openGiftDetail(gift);
    });
  });

  pageContent.querySelectorAll('[data-delete-gift]').forEach((el) => {
    el.addEventListener('click', () => {
      const gift = state.data.gifts.find((x) => x.id === el.dataset.deleteGift);
      if (gift) askDelete('gifts', gift.id, gift.item);
    });
  });
}

// ==========================================================================
// Detail Dialogs
// ==========================================================================

function openFoodDetail(place) {
  const isVisited = place.status === 'visited';
  const tags = place.tags
    ? place.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
    : [];

  const gScore = formatGoogleRating(place.googleRating);

  detailDialogTitle.textContent = place.name;
  detailDialogBody.innerHTML = `
    <div class="card-badges-row">
      <span class="m3-badge ${categoryBadgeClass(place.category)}">
        <span class="material-symbols-rounded">${categoryIcon(place.category)}</span>
        ${escapeHtml(place.category)}
      </span>
      ${
        place.duoGourmet
          ? `<span class="m3-badge badge-duo"><span class="material-symbols-rounded">confirmation_number</span>Duo Gourmet</span>`
          : ''
      }
      <span class="m3-badge ${isVisited ? 'badge-tertiary' : ''}">
        ${isVisited ? 'Já fomos' : 'Wishlist'}
      </span>
      ${place.favorite ? `<span class="m3-badge badge-primary"><span class="material-symbols-rounded icon-filled">favorite</span>Favorito</span>` : ''}
    </div>

    ${isVisited ? `<div>${renderStarsHtml(place.rating)}</div>` : ''}

    ${
      gScore || place.googleReviews
        ? `
          <div class="gmaps-score-row">
            <span class="gmaps-score-left">
              <span class="material-symbols-rounded">star</span>
              ${gScore ? `Nota Google Maps: ${gScore}` : escapeHtml(place.googleReviews)}
            </span>
            ${gScore && place.googleReviews ? `<span class="gmaps-reviews-count">${escapeHtml(place.googleReviews)} avaliações</span>` : ''}
          </div>
        `
        : ''
    }

    ${
      place.duoGourmet
        ? `
          <div class="duo-schedule-strip">
            <span class="material-symbols-rounded">confirmation_number</span>
            <div>
              <strong>Duo Gourmet disponível</strong><br />
              ${escapeHtml(place.duoGourmetSchedule || 'Consulte horários no app Duo Gourmet')}
            </div>
          </div>
        `
        : ''
    }

    ${
      place.review
        ? `<div class="detail-review-box">${escapeHtml(place.review)}</div>`
        : `<div class="detail-review-box" style="opacity:0.78;">Ainda não escrevemos uma avaliação para este lugar. Quando forem, toque em "Já fomos! Avaliar" para registrar a experiência!</div>`
    }

    ${tags.length ? `<div class="card-tags">${tags.map((t) => `<span class="tag-pill">${escapeHtml(t)}</span>`).join('')}</div>` : ''}

    <div class="detail-meta-grid">
      <div class="detail-meta-item">
        <span>Voltaríamos?</span>
        <strong>${escapeHtml(place.wouldReturn || (isVisited ? 'Não informado' : 'Ainda vamos!'))}</strong>
      </div>
      <div class="detail-meta-item">
        <span>Bairro / Faixa</span>
        <strong>${escapeHtml([place.neighborhood, place.priceRange].filter(Boolean).join(' · ') || 'Belo Horizonte')}</strong>
      </div>
    </div>
  `;

  detailDialogActions.innerHTML = `
    <md-text-button id="detail-delete-btn" type="button" style="--md-text-button-label-text-color: var(--md-sys-color-error);">Excluir</md-text-button>
    ${
      place.duoGourmet && place.duoGourmetUrl
        ? `<a href="${escapeHtml(place.duoGourmetUrl)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">
            <md-outlined-button type="button">
              <md-icon slot="icon">confirmation_number</md-icon>
              Duo Gourmet
            </md-outlined-button>
          </a>`
        : ''
    }
    <a href="${googleMapsUrl(place.name)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">
      <md-outlined-button type="button">
        <md-icon slot="icon">map</md-icon>
        Maps
      </md-outlined-button>
    </a>
    <md-filled-tonal-button id="detail-edit-btn" type="button">
      <md-icon slot="icon">edit</md-icon>
      ${isVisited ? 'Editar' : 'Avaliar'}
    </md-filled-tonal-button>
    <md-text-button id="detail-close-btn" type="button">Fechar</md-text-button>
  `;

  document.getElementById('detail-close-btn').addEventListener('click', () => detailDialog.close());
  document.getElementById('detail-edit-btn').addEventListener('click', () => {
    detailDialog.close();
    openFoodEditor(isVisited ? place : { ...place, status: 'visited', rating: 4.5 });
  });
  document.getElementById('detail-delete-btn').addEventListener('click', () => {
    detailDialog.close();
    askDelete('food', place.id, place.name);
  });

  detailDialog.show();
}

function openMovieDetail(movie) {
  detailDialogTitle.textContent = movie.title;
  const watchStrip = movie.platform
    ? renderWatchStripHtml(movie.platform, { inEditor: true })
    : `
      <div class="watch-strip is-pending" aria-label="Onde assistir (somente leitura)">
        <span class="watch-strip-left">
          <span class="material-symbols-rounded" aria-hidden="true">live_tv</span>
          <span>Onde assistir: <strong>${state.config.appsScriptUrl ? 'Ainda não encontrado' : 'Conecte o Sheets para busca automática'}</strong></span>
        </span>
        <span class="watch-strip-meta">Somente leitura</span>
      </div>
    `;

  detailDialogBody.innerHTML = `
    <div class="card-badges-row">
      <span class="m3-badge badge-primary">${escapeHtml(movie.type || 'Filme')}</span>
      ${movie.genre ? `<span class="m3-badge">${escapeHtml(movie.genre)}</span>` : ''}
    </div>
    ${watchStrip}
    ${movie.status === 'watched' ? `<div>${renderStarsHtml(movie.rating)}</div>` : ''}
    <div class="detail-review-box">${escapeHtml(movie.review || 'Sem anotações ainda.')}</div>
  `;

  detailDialogActions.innerHTML = `
    <md-text-button id="detail-delete-btn" type="button" style="--md-text-button-label-text-color: var(--md-sys-color-error);">Excluir</md-text-button>
    ${
      state.config.appsScriptUrl
        ? `<md-outlined-button id="detail-refresh-watch-btn" type="button">
            <md-icon slot="icon">live_tv</md-icon>
            Atualizar onde assistir
          </md-outlined-button>`
        : ''
    }
    <md-filled-tonal-button id="detail-edit-btn" type="button">Editar</md-filled-tonal-button>
    <md-text-button id="detail-close-btn" type="button">Fechar</md-text-button>
  `;

  document.getElementById('detail-close-btn').addEventListener('click', () => detailDialog.close());
  document.getElementById('detail-refresh-watch-btn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    showSnackbar(`Buscando onde assistir "${movie.title}"…`, 3000);
    const updated = await persistUpsert('movies', movie, { refreshPlatform: true });
    if (detailDialog.open && updated) {
      openMovieDetail(updated);
    }
  });
  document.getElementById('detail-edit-btn').addEventListener('click', () => {
    detailDialog.close();
    openMovieEditor(movie);
  });
  document.getElementById('detail-delete-btn').addEventListener('click', () => {
    detailDialog.close();
    askDelete('movies', movie.id, movie.title);
  });

  if (!detailDialog.open) detailDialog.show();
}

function openGiftDetail(gift) {
  const meta = giftStatusMeta(gift.status);
  const safeLink = normalizeExternalUrl(gift.link);

  detailDialogTitle.textContent = gift.item;
  detailDialogBody.innerHTML = `
    <div class="card-badges-row">
      <span class="m3-badge badge-tertiary">
        <span class="material-symbols-rounded">person_heart</span>
        ${escapeHtml(gift.recipient || 'Para Nós')}
      </span>
      <span class="m3-badge ${meta.badgeClass}">
        <span class="material-symbols-rounded">${meta.icon}</span>
        ${meta.label}
      </span>
      ${
        gift.priority
          ? `<span class="m3-badge ${gift.priority === 'Alta' ? 'badge-primary' : ''}"><span class="material-symbols-rounded">flag</span>${escapeHtml(gift.priority)}</span>`
          : ''
      }
    </div>

    ${
      safeLink
        ? `<div><a class="inline-note-link" href="${escapeHtml(safeLink)}" target="_blank" rel="noopener noreferrer"><span class="material-symbols-rounded" aria-hidden="true">open_in_new</span><span>${escapeHtml(formatPrettyUrlLabel(safeLink))}</span></a></div>`
        : ''
    }

    <div class="detail-review-box">${gift.notes ? renderNotesWithLinksHtml(gift.notes) : 'Sem anotações adicionais.'}</div>

    <div class="detail-meta-grid">
      <div class="detail-meta-item">
        <span>Ocasião</span>
        <strong>${escapeHtml(gift.occasion || 'Não informada')}</strong>
      </div>
      <div class="detail-meta-item">
        <span>Valor estimado</span>
        <strong>${escapeHtml(gift.priceEstimate || 'Não informado')}</strong>
      </div>
    </div>
  `;

  detailDialogActions.innerHTML = `
    <md-text-button id="detail-delete-btn" type="button" style="--md-text-button-label-text-color: var(--md-sys-color-error);">Excluir</md-text-button>
    ${
      safeLink
        ? `<a href="${escapeHtml(safeLink)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">
            <md-outlined-button type="button">
              <md-icon slot="icon">open_in_new</md-icon>
              Abrir link
            </md-outlined-button>
          </a>`
        : ''
    }
    <md-filled-tonal-button id="detail-edit-btn" type="button">Editar</md-filled-tonal-button>
    <md-text-button id="detail-close-btn" type="button">Fechar</md-text-button>
  `;

  document.getElementById('detail-close-btn').addEventListener('click', () => detailDialog.close());
  document.getElementById('detail-edit-btn').addEventListener('click', () => {
    detailDialog.close();
    openGiftEditor(gift);
  });
  document.getElementById('detail-delete-btn').addEventListener('click', () => {
    detailDialog.close();
    askDelete('gifts', gift.id, gift.item);
  });

  if (!detailDialog.open) detailDialog.show();
}

// ==========================================================================
// Editor Dialogs (Food, Movies, Gifts)
// ==========================================================================

function openFoodEditor(existing = null, { promotingToVisited = false } = {}) {
  const isEdit = Boolean(existing && existing.id);
  const item = existing || {
    name: '',
    category: 'Restaurante',
    status: 'wishlist',
    rating: 0,
    review: '',
    favorite: false,
    tags: '',
    wouldReturn: '',
    neighborhood: '',
    priceRange: '',
    googleRating: 0,
    googleReviews: '',
    duoGourmet: false,
    duoGourmetSchedule: '',
    duoGourmetUrl: '',
    addedBy: 'JoRa',
    visitedDate: '',
  };

  let currentStatus = item.status || 'wishlist';
  let currentReturn = item.wouldReturn || '';

  editorDialogTitle.textContent = promotingToVisited
    ? `Avaliar ${item.name}`
    : isEdit
      ? `Editar ${item.name}`
      : 'Novo lugar em BH';

  editorForm.innerHTML = `
    <div>
      <span class="field-label">Status</span>
      <div class="segmented-control" id="food-status-seg">
        <button type="button" class="segmented-option ${currentStatus !== 'visited' ? 'active' : ''}" data-val="wishlist">
          <span class="material-symbols-rounded">bookmark</span>
          Quero Ir
        </button>
        <button type="button" class="segmented-option ${currentStatus === 'visited' ? 'active' : ''}" data-val="visited">
          <span class="material-symbols-rounded">check_circle</span>
          Já Fomos
        </button>
      </div>
    </div>

    <md-outlined-text-field
      id="field-food-name"
      label="Nome do lugar *"
      value="${escapeHtml(item.name)}"
      required
    ></md-outlined-text-field>

    <div class="form-row-2">
      <md-outlined-select id="field-food-category" label="Tipo / Categoria">
        ${FOOD_CATEGORIES.map(
          (cat) => `<md-select-option value="${escapeHtml(cat)}" ${item.category === cat ? 'selected' : ''}><div slot="headline">${escapeHtml(cat)}</div></md-select-option>`
        ).join('')}
      </md-outlined-select>

      <md-outlined-select id="field-food-price" label="Faixa de preço">
        <md-select-option value="" ${!item.priceRange ? 'selected' : ''}><div slot="headline">Não informar</div></md-select-option>
        ${['$', '$$', '$$$', '$$$$']
          .map(
            (p) => `<md-select-option value="${p}" ${item.priceRange === p ? 'selected' : ''}><div slot="headline">${p}</div></md-select-option>`
          )
          .join('')}
      </md-outlined-select>
    </div>

    <div id="food-visited-fields" style="display:${currentStatus === 'visited' ? 'flex' : 'none'}; flex-direction:column; gap:14px;">
      <div>
        <span class="field-label">Nota do casal (toque 2x na estrela para meia estrela)</span>
        <div class="star-picker" id="food-star-picker"></div>
      </div>

      <div>
        <span class="field-label">Voltaríamos?</span>
        <div class="segmented-control" id="food-return-seg">
          <button type="button" class="segmented-option ${currentReturn === 'Com certeza' ? 'active' : ''}" data-val="Com certeza">Com certeza</button>
          <button type="button" class="segmented-option ${currentReturn === 'Talvez' ? 'active' : ''}" data-val="Talvez">Talvez</button>
          <button type="button" class="segmented-option ${currentReturn === 'Passo' ? 'active' : ''}" data-val="Passo">Passo</button>
        </div>
      </div>

      <md-outlined-text-field
        id="field-food-review"
        label="Nossa avaliação / review"
        type="textarea"
        rows="4"
        value="${escapeHtml(item.review)}"
        placeholder="Como foram as entradas, pratos principais, sobremesa e o clima?"
      ></md-outlined-text-field>
    </div>

    <div class="form-row-2">
      <md-outlined-text-field
        id="field-food-neighborhood"
        label="Bairro (opcional)"
        value="${escapeHtml(item.neighborhood)}"
        placeholder="Ex: Lourdes, Savassi…"
      ></md-outlined-text-field>

      <md-outlined-text-field
        id="field-food-tags"
        label="Tags (separadas por vírgula)"
        value="${escapeHtml(item.tags)}"
        placeholder="Ex: Romântico, Fondue"
      ></md-outlined-text-field>
    </div>

    ${
      formatGoogleRating(item.googleRating) || item.googleReviews
        ? `
          <div class="gmaps-score-row" aria-label="Avaliação somente leitura do Google Maps">
            <span class="gmaps-score-left">
              <span class="material-symbols-rounded" aria-hidden="true">${formatGoogleRating(item.googleRating) ? 'star' : 'new_releases'}</span>
              ${
                formatGoogleRating(item.googleRating)
                  ? `Google Maps ${formatGoogleRating(item.googleRating)}`
                  : escapeHtml(item.googleReviews)
              }
            </span>
            ${
              formatGoogleRating(item.googleRating) && item.googleReviews
                ? `<span class="gmaps-reviews-count">${escapeHtml(item.googleReviews)} avaliações · somente leitura</span>`
                : `<span class="gmaps-reviews-count">Somente leitura</span>`
            }
          </div>
        `
        : ''
    }

    <div class="switch-row">
      <div class="switch-row-label">
        <strong>Aceita Duo Gourmet</strong>
        <span>Exibe o selo e os horários do benefício no card</span>
      </div>
      <md-switch id="field-food-duo" ${item.duoGourmet ? 'selected' : ''}></md-switch>
    </div>

    <div id="food-duo-fields" style="display:${item.duoGourmet ? 'flex' : 'none'}; flex-direction:column; gap:12px;">
      <md-outlined-text-field
        id="field-food-duo-schedule"
        label="Dias e horários Duo Gourmet"
        value="${escapeHtml(item.duoGourmetSchedule || '')}"
        placeholder="Ex: Ter a Qui: 19h–23h · Sáb: 12h–15h"
      ></md-outlined-text-field>

      <md-outlined-text-field
        id="field-food-duo-url"
        label="Link da página no Duo Gourmet (opcional)"
        type="url"
        value="${escapeHtml(item.duoGourmetUrl || '')}"
        placeholder="https://www.duogourmet.com.br/..."
      ></md-outlined-text-field>
    </div>

    <div class="switch-row">
      <div class="switch-row-label">
        <strong>Marcar como Favorito</strong>
        <span>Destaca este lugar no topo do nosso guia</span>
      </div>
      <md-switch id="field-food-fav" ${item.favorite ? 'selected' : ''}></md-switch>
    </div>
  `;

  const starCtrl = mountStarPicker(document.getElementById('food-star-picker'), item.rating || 0);

  document.getElementById('field-food-duo')?.addEventListener('change', (e) => {
    document.getElementById('food-duo-fields').style.display = e.target.selected ? 'flex' : 'none';
  });

  document.querySelectorAll('#food-status-seg .segmented-option').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentStatus = btn.dataset.val;
      document.querySelectorAll('#food-status-seg .segmented-option').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
      document.getElementById('food-visited-fields').style.display = currentStatus === 'visited' ? 'flex' : 'none';
    });
  });

  document.querySelectorAll('#food-return-seg .segmented-option').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentReturn = currentReturn === btn.dataset.val ? '' : btn.dataset.val;
      document.querySelectorAll('#food-return-seg .segmented-option').forEach((b) =>
        b.classList.toggle('active', b.dataset.val === currentReturn)
      );
    });
  });

  activeEditorSubmit = () => {
    const nameEl = document.getElementById('field-food-name');
    const name = nameEl.value.trim();
    if (!name) {
      nameEl.error = true;
      nameEl.errorText = 'Digite o nome do lugar';
      return;
    }

    const duoEnabled = Boolean(document.getElementById('field-food-duo').selected);

    const payload = {
      id: isEdit ? item.id : generateId('fp'),
      name,
      category: document.getElementById('field-food-category').value || 'Restaurante',
      status: currentStatus,
      rating: currentStatus === 'visited' ? starCtrl.getValue() : 0,
      review: currentStatus === 'visited' ? document.getElementById('field-food-review').value.trim() : '',
      favorite: Boolean(document.getElementById('field-food-fav').selected),
      tags: document.getElementById('field-food-tags').value.trim(),
      wouldReturn: currentStatus === 'visited' ? currentReturn : '',
      neighborhood: document.getElementById('field-food-neighborhood').value.trim(),
      priceRange: document.getElementById('field-food-price').value || '',
      googleRating: Number(item.googleRating) || 0,
      googleReviews: item.googleReviews || '',
      duoGourmet: duoEnabled,
      duoGourmetSchedule: duoEnabled ? document.getElementById('field-food-duo-schedule').value.trim() : '',
      duoGourmetUrl: duoEnabled ? document.getElementById('field-food-duo-url').value.trim() : '',
      addedBy: item.addedBy || 'JoRa',
      visitedDate:
        currentStatus === 'visited'
          ? item.visitedDate || new Date().toISOString().slice(0, 10)
          : '',
    };

    editorDialog.close();
    persistUpsert('food', payload);
    showSnackbar(isEdit ? `"${payload.name}" atualizado!` : `"${payload.name}" adicionado ao guia!`);
  };

  editorDialog.show();
}

function openMovieEditor(existing = null) {
  const isEdit = Boolean(existing && existing.id);
  const item = existing || {
    title: '',
    type: 'Filme',
    status: 'wishlist',
    rating: 0,
    review: '',
    platform: '',
    genre: '',
    favorite: false,
    addedBy: 'JoRa',
    watchedDate: '',
  };

  let currentStatus = item.status || 'wishlist';
  editorDialogTitle.textContent = isEdit ? `Editar ${item.title}` : 'Novo filme ou série';

  editorForm.innerHTML = `
    <div>
      <span class="field-label">Status</span>
      <div class="segmented-control" id="movie-status-seg">
        <button type="button" class="segmented-option ${currentStatus !== 'watched' ? 'active' : ''}" data-val="wishlist">
          <span class="material-symbols-rounded">bookmark</span>
          Para Assistir
        </button>
        <button type="button" class="segmented-option ${currentStatus === 'watched' ? 'active' : ''}" data-val="watched">
          <span class="material-symbols-rounded">check_circle</span>
          Já Assistimos
        </button>
      </div>
    </div>

    <md-outlined-text-field
      id="field-movie-title"
      label="Título *"
      value="${escapeHtml(item.title)}"
      required
    ></md-outlined-text-field>

    <div class="form-row-2">
      <md-outlined-select id="field-movie-type" label="Tipo">
        ${MOVIE_TYPES.map(
          (t) => `<md-select-option value="${escapeHtml(t)}" ${item.type === t ? 'selected' : ''}><div slot="headline">${escapeHtml(t)}</div></md-select-option>`
        ).join('')}
      </md-outlined-select>

      <md-outlined-text-field
        id="field-movie-genre"
        label="Gênero (opcional)"
        value="${escapeHtml(item.genre)}"
        placeholder="Ex: Romance, Suspense…"
      ></md-outlined-text-field>
    </div>

    ${renderWatchStripHtml(item.platform, { inEditor: true })}

    <div id="movie-watched-fields" style="display:${currentStatus === 'watched' ? 'flex' : 'none'}; flex-direction:column; gap:14px;">
      <div>
        <span class="field-label">Nossa nota</span>
        <div class="star-picker" id="movie-star-picker"></div>
      </div>

      <md-outlined-text-field
        id="field-movie-review"
        label="O que achamos?"
        type="textarea"
        rows="3"
        value="${escapeHtml(item.review)}"
      ></md-outlined-text-field>
    </div>

    <div class="switch-row">
      <div class="switch-row-label">
        <strong>Favorito do casal</strong>
        <span>Para rever num domingo chuvoso</span>
      </div>
      <md-switch id="field-movie-fav" ${item.favorite ? 'selected' : ''}></md-switch>
    </div>
  `;

  const starCtrl = mountStarPicker(document.getElementById('movie-star-picker'), item.rating || 0);

  document.querySelectorAll('#movie-status-seg .segmented-option').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentStatus = btn.dataset.val;
      document.querySelectorAll('#movie-status-seg .segmented-option').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
      document.getElementById('movie-watched-fields').style.display = currentStatus === 'watched' ? 'flex' : 'none';
    });
  });

  activeEditorSubmit = () => {
    const titleEl = document.getElementById('field-movie-title');
    const title = titleEl.value.trim();
    if (!title) {
      titleEl.error = true;
      titleEl.errorText = 'Digite o título';
      return;
    }

    const selectedType = document.getElementById('field-movie-type').value || 'Filme';
    const titleOrTypeChanged = !isEdit || title !== item.title || selectedType !== item.type;
    const shouldRefreshPlatform = titleOrTypeChanged || !item.platform;

    const payload = {
      id: isEdit ? item.id : generateId('mv'),
      title,
      type: selectedType,
      status: currentStatus,
      rating: currentStatus === 'watched' ? starCtrl.getValue() : 0,
      review: currentStatus === 'watched' ? document.getElementById('field-movie-review').value.trim() : '',
      platform: titleOrTypeChanged ? '' : (item.platform || ''),
      genre: document.getElementById('field-movie-genre').value.trim(),
      favorite: Boolean(document.getElementById('field-movie-fav').selected),
      addedBy: item.addedBy || 'JoRa',
      watchedDate: currentStatus === 'watched' ? item.watchedDate || new Date().toISOString().slice(0, 10) : '',
    };

    editorDialog.close();
    persistUpsert('movies', payload, { refreshPlatform: shouldRefreshPlatform });
    if (state.config.appsScriptUrl && shouldRefreshPlatform) {
      showSnackbar(`"${payload.title}" salvo! Buscando onde assistir…`, 3200);
    } else {
      showSnackbar(isEdit ? `"${payload.title}" atualizado!` : `"${payload.title}" salvo na lista!`);
    }
  };

  editorDialog.show();
}

function openGiftEditor(existing = null) {
  const isEdit = Boolean(existing && existing.id);
  const item = existing || {
    item: '',
    recipient: 'Para Ela',
    occasion: 'Aniversário',
    status: 'idea',
    priority: 'Média',
    priceEstimate: '',
    link: '',
    notes: '',
    addedBy: 'JoRa',
  };

  let currentStatus = item.status || 'idea';
  editorDialogTitle.textContent = isEdit ? `Editar presente` : 'Nova ideia de presente';

  editorForm.innerHTML = `
    <md-outlined-text-field
      id="field-gift-item"
      label="Presente / Ideia"
      value="${escapeHtml(item.item)}"
      required
    ></md-outlined-text-field>

    <div class="form-row-2">
      <md-outlined-select id="field-gift-recipient" label="Para quem?">
        ${GIFT_RECIPIENTS.map(
          (r) => `<md-select-option value="${escapeHtml(r)}" ${item.recipient === r ? 'selected' : ''}><div slot="headline">${escapeHtml(r)}</div></md-select-option>`
        ).join('')}
      </md-outlined-select>

      <md-outlined-select id="field-gift-occasion" label="Ocasião">
        ${GIFT_OCCASIONS.map(
          (o) => `<md-select-option value="${escapeHtml(o)}" ${item.occasion === o ? 'selected' : ''}><div slot="headline">${escapeHtml(o)}</div></md-select-option>`
        ).join('')}
      </md-outlined-select>
    </div>

    <div>
      <span class="field-label">Status</span>
      <div class="segmented-control" id="gift-status-seg">
        <button type="button" class="segmented-option ${currentStatus === 'idea' ? 'active' : ''}" data-val="idea">Ideia</button>
        <button type="button" class="segmented-option ${currentStatus === 'bought' ? 'active' : ''}" data-val="bought">Comprado</button>
        <button type="button" class="segmented-option ${currentStatus === 'gifted' ? 'active' : ''}" data-val="gifted">Entregue</button>
      </div>
    </div>

    <div class="form-row-2">
      <md-outlined-select id="field-gift-priority" label="Prioridade">
        ${GIFT_PRIORITIES.map(
          (p) => `<md-select-option value="${escapeHtml(p)}" ${item.priority === p ? 'selected' : ''}><div slot="headline">${escapeHtml(p)}</div></md-select-option>`
        ).join('')}
      </md-outlined-select>

      <md-outlined-text-field
        id="field-gift-price"
        label="Valor estimado"
        value="${escapeHtml(item.priceEstimate)}"
        placeholder="Ex: R$ 250"
      ></md-outlined-text-field>
    </div>

    <md-outlined-text-field
      id="field-gift-link"
      label="Link da loja (opcional)"
      inputmode="url"
      value="${escapeHtml(item.link)}"
      placeholder="https://... ou loja.com.br"
    ></md-outlined-text-field>

    <md-outlined-text-field
      id="field-gift-notes"
      label="Detalhes, tamanho, cor ou dica"
      type="textarea"
      rows="3"
      value="${escapeHtml(item.notes)}"
    ></md-outlined-text-field>
  `;

  document.querySelectorAll('#gift-status-seg .segmented-option').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentStatus = btn.dataset.val;
      document.querySelectorAll('#gift-status-seg .segmented-option').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
    });
  });

  activeEditorSubmit = () => {
    const nameEl = document.getElementById('field-gift-item');
    const giftName = nameEl.value.trim();
    if (!giftName) {
      nameEl.error = true;
      nameEl.errorText = 'Digite o nome do presente';
      return;
    }

    const rawLink = document.getElementById('field-gift-link').value.trim();
    const payload = {
      id: isEdit ? item.id : generateId('gf'),
      item: giftName,
      recipient: document.getElementById('field-gift-recipient').value || 'Para Ela',
      occasion: document.getElementById('field-gift-occasion').value || 'Aniversário',
      status: currentStatus,
      priority: document.getElementById('field-gift-priority').value || 'Média',
      priceEstimate: document.getElementById('field-gift-price').value.trim(),
      link: normalizeExternalUrl(rawLink) || rawLink,
      notes: document.getElementById('field-gift-notes').value.trim(),
      addedBy: item.addedBy || 'JoRa',
    };

    editorDialog.close();
    persistUpsert('gifts', payload);
    showSnackbar(isEdit ? 'Presente atualizado!' : 'Ideia de presente salva!');
  };

  editorDialog.show();
}

// ==========================================================================
// Date / Movie Roulette Modal ("Onde vamos hoje?")
// ==========================================================================

let rouletteMode = 'food';
let rouletteCategory = 'ALL';
let roulettePoolMode = 'wishlist'; // 'wishlist' | 'favorites' | 'all'
let rouletteDay = 'ALL'; // 'ALL' | '0'..'6'
let rouletteDuoOnly = false;
let rouletteTimer = null;

function getFoodBaseCandidates() {
  let list = [...state.data.food];
  if (roulettePoolMode === 'wishlist') list = list.filter((x) => x.status !== 'visited');
  else if (roulettePoolMode === 'favorites') list = list.filter((x) => Boolean(x.favorite));
  if (rouletteCategory !== 'ALL') list = list.filter((x) => x.category === rouletteCategory);
  return list;
}

function updateRouletteDuoCopy() {
  const titleEl = document.getElementById('roulette-duo-title');
  const subEl = document.getElementById('roulette-duo-sub');
  if (!titleEl || !subEl) return;

  const dayMeta = getWeekdayMeta(rouletteDay);
  const matchingDuo = getFoodBaseCandidates().filter((x) => hasDuoGourmetOnDay(x, rouletteDay));
  const count = matchingDuo.length;
  const optWord = count === 1 ? 'opção' : 'opções';

  if (dayMeta) {
    titleEl.textContent = `Só Duo Gourmet (${dayMeta.short})`;
    subEl.textContent =
      count > 0
        ? `${count} ${optWord} com Duo Gourmet ${dayMeta.prep}`
        : `Nenhuma opção com Duo Gourmet ${dayMeta.prep} neste filtro`;
  } else {
    titleEl.textContent = 'Só Duo Gourmet';
    subEl.textContent =
      count > 0
        ? `${count} ${optWord} com 2 pratos pelo preço de 1`
        : 'Nenhuma opção com Duo Gourmet neste filtro';
  }
}

function openRouletteDialog(mode = 'food') {
  rouletteMode = mode;
  rouletteCategory = 'ALL';
  roulettePoolMode = 'wishlist';
  rouletteDuoOnly = false;
  const todayIdx = String(new Date().getDay());
  rouletteDay = mode === 'food' ? todayIdx : 'ALL';
  rouletteDialogTitle.textContent = mode === 'food' ? 'Onde vamos hoje?' : 'O que vamos assistir?';

  const cats = mode === 'food' ? FOOD_CATEGORIES : MOVIE_TYPES;

  rouletteDialogBody.innerHTML = `
    <div>
      <span class="field-label">Sortear de onde?</span>
      <div class="segmented-control" id="roulette-pool-seg">
        <button type="button" class="segmented-option active" data-val="wishlist">
          ${mode === 'food' ? 'Wishlist (Novos!)' : 'Para Assistir'}
        </button>
        <button type="button" class="segmented-option" data-val="favorites">Favoritos</button>
        <button type="button" class="segmented-option" data-val="all">Todos</button>
      </div>
    </div>

    <div class="chips-scroll">
      <md-chip-set id="roulette-cat-chips">
        <md-filter-chip label="Qualquer" data-cat="ALL" selected></md-filter-chip>
        ${cats.map((c) => `<md-filter-chip label="${escapeHtml(c)}" data-cat="${escapeHtml(c)}"></md-filter-chip>`).join('')}
      </md-chip-set>
    </div>

    ${
      mode === 'food'
        ? `
          <div class="roulette-day-duo-row">
            <label class="roulette-day-field" for="roulette-day-select">
              <span class="roulette-day-label">
                <span class="material-symbols-rounded" aria-hidden="true">calendar_today</span>
                Dia da semana
              </span>
              <select id="roulette-day-select" class="roulette-day-select" aria-label="Dia da semana">
                <option value="ALL">Qualquer dia</option>
                ${WEEKDAYS.map(
                  (d) =>
                    `<option value="${d.value}" ${d.value === todayIdx ? 'selected' : ''}>${d.label}${
                      d.value === todayIdx ? ' (Hoje)' : ''
                    }</option>`
                ).join('')}
              </select>
            </label>

            <div class="switch-row">
              <div class="switch-row-label">
                <strong id="roulette-duo-title">Só Duo Gourmet</strong>
                <span id="roulette-duo-sub"></span>
              </div>
              <md-switch id="roulette-duo-switch" aria-label="Filtrar apenas Duo Gourmet para o dia selecionado"></md-switch>
            </div>
          </div>
        `
        : ''
    }

    <div class="roulette-stage" id="roulette-stage">
      <span class="roulette-winner-cat" id="roulette-cat-label">Sorteando…</span>
      <h3 class="roulette-winner-name" id="roulette-name-label">—</h3>
      <p class="roulette-winner-note" id="roulette-note-label"></p>
      <div class="roulette-actions-inline" id="roulette-winner-actions"></div>
      <span class="roulette-pool-count" id="roulette-pool-count"></span>
    </div>
  `;

  document.querySelectorAll('#roulette-pool-seg .segmented-option').forEach((btn) => {
    btn.addEventListener('click', () => {
      roulettePoolMode = btn.dataset.val;
      document.querySelectorAll('#roulette-pool-seg .segmented-option').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
      if (rouletteMode === 'food') updateRouletteDuoCopy();
      spinRoulette();
    });
  });

  document.querySelectorAll('#roulette-cat-chips md-filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      rouletteCategory = chip.dataset.cat;
      document.querySelectorAll('#roulette-cat-chips md-filter-chip').forEach((c) => {
        c.selected = c.dataset.cat === rouletteCategory;
      });
      if (rouletteMode === 'food') updateRouletteDuoCopy();
      spinRoulette();
    });
  });

  document.getElementById('roulette-day-select')?.addEventListener('change', (e) => {
    rouletteDay = e.target.value;
    updateRouletteDuoCopy();
    if (rouletteDuoOnly) {
      spinRoulette();
    } else {
      // Refresh stage note if current winner has Duo Gourmet hours for the newly chosen day
      spinRoulette();
    }
  });

  document.getElementById('roulette-duo-switch')?.addEventListener('change', (e) => {
    rouletteDuoOnly = e.target.selected;
    updateRouletteDuoCopy();
    spinRoulette();
  });

  if (mode === 'food') updateRouletteDuoCopy();
  rouletteDialog.show();
  spinRoulette();
}

function getRouletteCandidates() {
  if (rouletteMode === 'food') {
    let list = getFoodBaseCandidates();
    if (rouletteDuoOnly) {
      list = list.filter((x) => hasDuoGourmetOnDay(x, rouletteDay));
    }
    return list;
  } else {
    let list = [...state.data.movies];
    if (roulettePoolMode === 'wishlist') list = list.filter((x) => x.status !== 'watched');
    else if (roulettePoolMode === 'favorites') list = list.filter((x) => Boolean(x.favorite));
    if (rouletteCategory !== 'ALL') list = list.filter((x) => x.type === rouletteCategory);
    return list;
  }
}

function spinRoulette() {
  clearInterval(rouletteTimer);
  const candidates = getRouletteCandidates();
  const stage = document.getElementById('roulette-stage');
  const catLabel = document.getElementById('roulette-cat-label');
  const nameLabel = document.getElementById('roulette-name-label');
  const noteLabel = document.getElementById('roulette-note-label');
  const actionsWrap = document.getElementById('roulette-winner-actions');
  const countLabel = document.getElementById('roulette-pool-count');

  if (!candidates.length) {
    stage.classList.remove('spinning');
    const dayMeta = getWeekdayMeta(rouletteDay);
    catLabel.textContent = 'Ops!';
    nameLabel.textContent =
      rouletteMode === 'food' && rouletteDuoOnly && dayMeta
        ? `Sem Duo Gourmet ${dayMeta.prep}`
        : 'Nenhuma opção neste filtro';
    noteLabel.textContent =
      rouletteMode === 'food' && rouletteDuoOnly
        ? 'Tente mudar para "Todos" acima, escolher outro dia da semana ou desativar "Só Duo Gourmet".'
        : 'Tente escolher "Qualquer" categoria ou ajustar os filtros acima.';
    actionsWrap.innerHTML = '';
    if (countLabel) countLabel.textContent = '';
    return;
  }

  stage.classList.add('spinning');
  actionsWrap.innerHTML = '';
  noteLabel.textContent = 'Escolhendo o date perfeito…';
  if (countLabel) {
    countLabel.textContent =
      candidates.length === 1
        ? '1 opção neste filtro'
        : `Sorteando entre ${candidates.length} opções`;
  }

  let ticks = 0;
  const totalTicks = candidates.length === 1 ? 4 : 14;
  rouletteTimer = setInterval(() => {
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    catLabel.textContent = rouletteMode === 'food' ? pick.category : pick.type;
    nameLabel.textContent = rouletteMode === 'food' ? pick.name : pick.title;
    ticks++;

    if (ticks >= totalTicks) {
      clearInterval(rouletteTimer);
      stage.classList.remove('spinning');
      const winner = candidates[Math.floor(Math.random() * candidates.length)];
      if (rouletteMode === 'food') {
        const gScore = formatGoogleRating(winner.googleRating);
        const metaParts = [
          winner.category,
          winner.neighborhood,
          gScore ? `Google ★ ${gScore}` : '',
        ].filter(Boolean);
        catLabel.textContent = metaParts.join(' · ');
        nameLabel.textContent = winner.name;

        const dayMeta = getWeekdayMeta(rouletteDay);
        let duoNote = '';
        if (winner.duoGourmet) {
          if (dayMeta && hasDuoGourmetOnDay(winner, rouletteDay)) {
            duoNote = `Duo Gourmet ${dayMeta.prep}: ${getDuoHoursForDay(winner, rouletteDay)}`;
          } else if (dayMeta && !hasDuoGourmetOnDay(winner, rouletteDay)) {
            duoNote = `Duo Gourmet indisponível ${dayMeta.prep} (${winner.duoGourmetSchedule})`;
          } else {
            duoNote = `Duo Gourmet: ${winner.duoGourmetSchedule || 'Disponível'}`;
          }
        }

        noteLabel.textContent =
          duoNote ||
          (winner.review
            ? winner.review.slice(0, 140) + (winner.review.length > 140 ? '…' : '')
            : 'Bora conhecer esse lugar juntos hoje em BH?');

        actionsWrap.innerHTML = `
          <a href="${googleMapsUrl(winner.name)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">
            <md-filled-tonal-button type="button">
              <md-icon slot="icon">map</md-icon>
              Abrir no Maps
            </md-filled-tonal-button>
          </a>
          ${
            winner.duoGourmet && winner.duoGourmetUrl
              ? `<a href="${escapeHtml(winner.duoGourmetUrl)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">
                  <md-outlined-button type="button">
                    <md-icon slot="icon">confirmation_number</md-icon>
                    Duo Gourmet
                  </md-outlined-button>
                </a>`
              : ''
          }
        `;
      } else {
        catLabel.textContent = [winner.type, winner.platform].filter(Boolean).join(' · ');
        nameLabel.textContent = winner.title;
        noteLabel.textContent = winner.genre || 'Prepara a pipoca!';
      }
    }
  }, 75);
}

// ==========================================================================
// Settings & Google Sheets Sync Dialog
// ==========================================================================

function openSettingsDialog() {
  const isConnected = Boolean(state.config.appsScriptUrl);
  const lastSyncStr = state.config.lastSyncedAt
    ? new Date(state.config.lastSyncedAt).toLocaleString('pt-BR')
    : 'Nunca sincronizado';

  settingsDialogBody.innerHTML = `
    <div class="settings-card">
      <h4>
        <span class="material-symbols-rounded">table_view</span>
        Nossa Planilha no Google Sheets
      </h4>
      <p>
        Criamos a planilha <strong>The JoRa Ultimate Guide - Database</strong> no seu Google Drive com as abas
        <code>FoodPlaces</code>, <code>Movies</code> e <code>Gifts</code> já preenchidas com os 35 lugares de BH.
      </p>
      <div class="settings-btn-row">
        <a href="${GOOGLE_SHEET_URL}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">
          <md-filled-tonal-button type="button">
            <md-icon slot="icon">open_in_new</md-icon>
            Abrir Planilha
          </md-filled-tonal-button>
        </a>
        <md-outlined-button id="copy-apps-script-btn" type="button">
          <md-icon slot="icon">content_copy</md-icon>
          Copiar Apps Script
        </md-outlined-button>
      </div>
    </div>

    <div class="settings-card">
      <h4>
        <span class="material-symbols-rounded">cloud_sync</span>
        Sincronização em Tempo Real (Android, iOS &amp; Web)
      </h4>
      <p>
        Status: <strong>${isConnected ? 'Conectado' : 'Modo Local'}</strong> · Última sincronização: ${escapeHtml(lastSyncStr)}
      </p>
      <md-outlined-text-field
        id="field-apps-script-url"
        label="URL do App da Web (Google Apps Script)"
        value="${escapeHtml(state.config.appsScriptUrl)}"
        placeholder="https://script.google.com/macros/s/.../exec"
      ></md-outlined-text-field>

      <div class="settings-btn-row">
        <md-filled-button id="save-sync-url-btn" type="button">
          <md-icon slot="icon">sync</md-icon>
          Salvar &amp; Puxar
        </md-filled-button>
        <md-outlined-button id="push-all-sheet-btn" type="button" ${isConnected ? '' : 'disabled'}>
          <md-icon slot="icon">cloud_upload</md-icon>
          Enviar tudo p/ Planilha
        </md-outlined-button>
      </div>

      <details style="margin-top:4px;">
        <summary style="cursor:pointer; font-size:0.84rem; font-weight:600; color:var(--md-sys-color-primary);">
          Como ativar a sincronização em 60 segundos (3 passos)
        </summary>
        <ol class="settings-steps" style="margin-top:8px;">
          <li>Abra a planilha acima e vá em <strong>Extensões → Apps Script</strong>.</li>
          <li>Clique em <strong>Copiar Apps Script</strong> acima, cole no editor substituindo tudo e salve.</li>
          <li>Clique em <strong>Implantar → Nova implantação → App da Web</strong> (Executar como: <em>Eu</em> · Acesso: <em>Qualquer pessoa</em>), copie a URL <code>/exec</code> e cole aqui!</li>
        </ol>
      </details>
    </div>

    <div class="settings-card">
      <h4>
        <span class="material-symbols-rounded">favorite</span>
        Compartilhar com meu amor
      </h4>
      <p>
        Envia um link mágico já conectado na planilha de vocês — basta abrir no Safari (iOS) ou Chrome (Android) e usar!
      </p>
      <div class="settings-btn-row">
        <md-filled-tonal-button id="share-couple-link-btn" type="button">
          <md-icon slot="icon">share</md-icon>
          Copiar link do casal
        </md-filled-tonal-button>
      </div>
    </div>

    <div class="settings-card">
      <h4>
        <span class="material-symbols-rounded">backup</span>
        Backup &amp; Dados Locais
      </h4>
      <div class="settings-btn-row">
        <md-outlined-button id="export-json-btn" type="button">
          <md-icon slot="icon">download</md-icon>
          Exportar JSON
        </md-outlined-button>
        <md-text-button id="reset-seed-btn" type="button">Restaurar lista inicial de BH</md-text-button>
      </div>
    </div>
  `;

  document.getElementById('copy-apps-script-btn').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_CODE);
      showSnackbar('Código Apps Script copiado! Cole em Extensões > Apps Script.');
    } catch {
      showSnackbar('Não foi possível copiar automaticamente.');
    }
  });

  document.getElementById('save-sync-url-btn').addEventListener('click', async () => {
    const url = document.getElementById('field-apps-script-url').value.trim();
    state.config.appsScriptUrl = url;
    saveConfig(state.config);
    if (!url) {
      setSyncStatus('local');
      showSnackbar('Sincronização desativada (Modo Local).');
      openSettingsDialog();
      return;
    }
    const ok = await syncFromCloud();
    if (ok) openSettingsDialog();
  });

  document.getElementById('push-all-sheet-btn').addEventListener('click', async () => {
    if (!state.config.appsScriptUrl) return;
    setSyncStatus('syncing');
    try {
      await pushFullSyncToSheet(state.config.appsScriptUrl, state.data);
      state.config.lastSyncedAt = new Date().toISOString();
      saveConfig(state.config);
      setSyncStatus('synced');
      showSnackbar('Todos os dados foram enviados para a planilha!');
      openSettingsDialog();
    } catch (err) {
      setSyncStatus('error');
      showSnackbar(`Erro ao enviar: ${err.message}`, 4200);
    }
  });

  document.getElementById('share-couple-link-btn').addEventListener('click', async () => {
    const shareUrl = buildCoupleShareUrl(state.config.appsScriptUrl);
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'The JoRa Ultimate Guide',
          text: 'Nosso guia de restaurantes de BH, filmes e presentes!',
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showSnackbar('Link do casal copiado! É só mandar no WhatsApp.');
    } catch {
      showSnackbar(shareUrl, 5000);
    }
  });

  document.getElementById('export-json-btn').addEventListener('click', () => {
    downloadJsonBackup(state.data);
    showSnackbar('Backup JSON baixado!');
  });

  document.getElementById('reset-seed-btn').addEventListener('click', () => {
    settingsDialog.close();
    confirmDialogTitle.textContent = 'Restaurar lista inicial?';
    confirmDialogBody.textContent =
      'Isso restaura os 35 restaurantes iniciais de BH neste dispositivo (não apaga sua planilha no Google Sheets).';
    activeConfirmCallback = () => {
      state.data = resetToSeedData();
      renderCurrentTab();
      showSnackbar('Lista inicial de BH restaurada!');
    };
    confirmDialog.show();
  });

  settingsDialog.show();
}

// ==========================================================================
// Delete Confirmation
// ==========================================================================

function askDelete(collection, id, label) {
  confirmDialogTitle.textContent = `Excluir "${label}"?`;
  confirmDialogBody.textContent = 'Tem certeza que deseja remover este item do guia?';
  activeConfirmCallback = () => {
    persistDelete(collection, id);
    showSnackbar(`"${label}" removido.`);
  };
  confirmDialog.show();
}

// ==========================================================================
// Bootstrap & Global Listeners
// ==========================================================================

function init() {
  applyTheme(state.config.theme);

  // Navigation buttons (Mobile Bottom Bar + Desktop Rail)
  document.querySelectorAll('[data-nav-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.navTab));
  });

  // Theme toggles
  const toggleTheme = () => applyTheme(state.config.theme === 'dark' ? 'light' : 'dark');
  document.getElementById('top-theme-btn')?.addEventListener('click', toggleTheme);
  document.getElementById('rail-theme-btn')?.addEventListener('click', toggleTheme);

  // Settings / Sync buttons
  syncStatusBtn?.addEventListener('click', () => {
    if (state.config.appsScriptUrl) syncFromCloud();
    else openSettingsDialog();
  });
  document.getElementById('top-settings-btn')?.addEventListener('click', openSettingsDialog);
  document.getElementById('rail-settings-btn')?.addEventListener('click', openSettingsDialog);

  // Primary FABs (Mobile bottom-right + Desktop Navigation Rail)
  const openActiveEditor = () => {
    if (state.activeTab === 'food') openFoodEditor();
    else if (state.activeTab === 'movies') openMovieEditor();
    else openGiftEditor();
  };
  mainFab?.addEventListener('click', openActiveEditor);
  document.getElementById('rail-fab')?.addEventListener('click', openActiveEditor);

  // Dialog buttons
  document.getElementById('editor-cancel-btn')?.addEventListener('click', () => editorDialog.close());
  document.getElementById('editor-save-btn')?.addEventListener('click', () => {
    if (typeof activeEditorSubmit === 'function') activeEditorSubmit();
  });

  document.getElementById('roulette-close-btn')?.addEventListener('click', () => {
    clearInterval(rouletteTimer);
    rouletteDialog.close();
  });
  document.getElementById('roulette-spin-btn')?.addEventListener('click', spinRoulette);

  document.getElementById('settings-close-btn')?.addEventListener('click', () => settingsDialog.close());

  document.getElementById('confirm-cancel-btn')?.addEventListener('click', () => confirmDialog.close());
  document.getElementById('confirm-ok-btn')?.addEventListener('click', () => {
    confirmDialog.close();
    if (typeof activeConfirmCallback === 'function') activeConfirmCallback();
  });

  // Scroll elevation for Top App Bar
  window.addEventListener(
    'scroll',
    () => {
      topAppBar.classList.toggle('scrolled', window.scrollY > 8);
    },
    { passive: true }
  );

  // Initial render
  setActiveTab('food');

  // If Apps Script URL already configured (or came from magic #sync= link), sync immediately!
  if (state.config.appsScriptUrl) {
    syncFromCloud({ silent: true });
  } else {
    setSyncStatus('local');
  }
}

init();
