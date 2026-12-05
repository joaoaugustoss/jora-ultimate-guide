import { getInitialSeedData } from '../data/seedData.js';

const DATA_STORAGE_KEY = 'jora_ultimate_guide_data_v1';
const CONFIG_STORAGE_KEY = 'jora_ultimate_guide_config_v1';

export function loadConfig() {
  const defaults = {
    theme: window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    appsScriptUrl: '',
    lastSyncedAt: '',
    surpriseMode: false,
  };
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    const saved = raw ? JSON.parse(raw) : {};
    const merged = { ...defaults, ...saved };

    // Support magic couple link: #sync=<encoded_apps_script_url> or ?sync=<url>
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const queryParams = new URLSearchParams(window.location.search);
    const incomingSync = hashParams.get('sync') || queryParams.get('sync');
    if (incomingSync && /^https:\/\/script\.google\.com\//.test(incomingSync)) {
      merged.appsScriptUrl = incomingSync.trim();
      saveConfig(merged);
      // Clean URL hash so it stays neat
      if (window.history?.replaceState) {
        const cleanUrl = window.location.pathname;
        window.history.replaceState(null, '', cleanUrl);
      }
    }
    return merged;
  } catch {
    return defaults;
  }
}

export function saveConfig(config) {
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalData() {
  try {
    const raw = localStorage.getItem(DATA_STORAGE_KEY);
    if (!raw) {
      const seed = getInitialSeedData();
      saveLocalData(seed);
      return seed;
    }
    const parsed = JSON.parse(raw);
    const seed = getInitialSeedData();
    const seedById = new Map(seed.food.map((item) => [item.id, item]));
    let changed = false;

    const food = (Array.isArray(parsed.food) ? parsed.food : []).map((item) => {
      const normalizedId = item.id === 'fp-adega-steakehouse' ? 'fp-adega-steakhouse' : item.id;
      const seedMatch = seedById.get(normalizedId);
      const next = { ...item, id: normalizedId };

      if (next.category === 'Café / Lanche') {
        next.category = 'Café';
        changed = true;
      }

      if (seedMatch) {
        if (next.googleRating === undefined) {
          next.googleRating = seedMatch.googleRating;
          next.googleReviews = seedMatch.googleReviews;
          changed = true;
        }
        if (next.duoGourmet === undefined) {
          next.duoGourmet = seedMatch.duoGourmet;
          next.duoGourmetSchedule = seedMatch.duoGourmetSchedule;
          next.duoGourmetUrl = seedMatch.duoGourmetUrl;
          changed = true;
        }
        if (!next.neighborhood && seedMatch.neighborhood) {
          next.neighborhood = seedMatch.neighborhood;
          changed = true;
        }
        if (next.id === 'fp-babel' && next.category === 'Restaurante') {
          next.category = 'Bar';
          changed = true;
        }
      }
      return next;
    });

    const result = {
      food,
      movies: Array.isArray(parsed.movies) ? parsed.movies : [],
      gifts: Array.isArray(parsed.gifts) ? parsed.gifts : [],
    };
    if (changed) saveLocalData(result);
    return result;
  } catch {
    return getInitialSeedData();
  }
}

export function saveLocalData(data) {
  try {
    localStorage.setItem(DATA_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetToSeedData() {
  const seed = getInitialSeedData();
  saveLocalData(seed);
  return seed;
}

export function generateId(prefix) {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

// ==========================================================================
// 2-Way Google Sheets Sync (via Google Apps Script Web App)
// ==========================================================================

export async function pullFromGoogleSheets(appsScriptUrl) {
  if (!appsScriptUrl) throw new Error('URL do Apps Script não configurada.');
  const res = await fetch(appsScriptUrl, {
    method: 'GET',
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`Erro HTTP ${res.status}`);
  const payload = await res.json();
  if (!payload || !payload.ok || !payload.data) {
    throw new Error(payload?.error || 'Resposta inválida da planilha.');
  }
  return {
    food: Array.isArray(payload.data.food) ? payload.data.food : [],
    movies: Array.isArray(payload.data.movies) ? payload.data.movies : [],
    gifts: Array.isArray(payload.data.gifts) ? payload.data.gifts : [],
  };
}

async function postToAppsScript(appsScriptUrl, body) {
  // Using text/plain avoids CORS preflight issues with Google Apps Script Web Apps
  const res = await fetch(appsScriptUrl, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Erro HTTP ${res.status}`);
  const payload = await res.json();
  if (!payload || !payload.ok) {
    throw new Error(payload?.error || 'Falha ao salvar na planilha.');
  }
  return payload;
}

export async function pushUpsertToSheet(appsScriptUrl, collection, item, options = {}) {
  if (!appsScriptUrl) return null;
  return postToAppsScript(appsScriptUrl, { action: 'upsert', collection, item, ...options });
}

export async function refreshMoviePlatformsInSheet(appsScriptUrl) {
  if (!appsScriptUrl) throw new Error('URL do Apps Script não configurada.');
  return postToAppsScript(appsScriptUrl, { action: 'refreshMoviePlatforms' });
}

export async function pushDeleteToSheet(appsScriptUrl, collection, id) {
  if (!appsScriptUrl) return null;
  return postToAppsScript(appsScriptUrl, { action: 'delete', collection, id });
}

export async function pushFullSyncToSheet(appsScriptUrl, data) {
  if (!appsScriptUrl) throw new Error('URL do Apps Script não configurada.');
  return postToAppsScript(appsScriptUrl, { action: 'syncAll', data });
}

export function buildCoupleShareUrl(appsScriptUrl) {
  const base = `${window.location.origin}${window.location.pathname}`;
  if (!appsScriptUrl) return base;
  return `${base}#sync=${encodeURIComponent(appsScriptUrl)}`;
}

export function downloadJsonBackup(data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `jora-ultimate-guide-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
