/**
 * The JoRa Ultimate Guide — Google Apps Script Backend
 *
 * Como publicar / atualizar (30 segundos):
 * 1. Abra a planilha "The JoRa Ultimate Guide - Database" no Google Sheets
 * 2. Vá em Extensões > Apps Script
 * 3. Substitua todo o código por este arquivo e salve
 * 4. Se for a primeira vez: "Implantar" > "Nova implantação" > Tipo: "App da Web"
 *    - Executar como: "Eu" | Quem pode acessar: "Qualquer pessoa"
 *    Se estiver atualizando: "Implantar" > "Gerenciar implantações" > Editar (lápis)
 *    - Versão: "Nova versão" > "Implantar" (mantém a mesma URL!)
 */

const SHEETS_CONFIG = {
  food: {
    name: 'FoodPlaces',
    headers: [
      'id', 'name', 'category', 'status', 'rating', 'review',
      'favorite', 'tags', 'wouldReturn', 'neighborhood', 'priceRange',
      'googleRating', 'googleReviews', 'duoGourmet', 'duoGourmetSchedule', 'duoGourmetUrl',
      'addedBy', 'visitedDate', 'updatedAt'
    ]
  },
  movies: {
    name: 'Movies',
    headers: [
      'id', 'title', 'type', 'status', 'rating', 'review',
      'platform', 'genre', 'favorite', 'addedBy', 'watchedDate', 'updatedAt'
    ]
  },
  gifts: {
    name: 'Gifts',
    headers: [
      'id', 'item', 'recipient', 'occasion', 'status', 'priority',
      'priceEstimate', 'link', 'notes', 'addedBy', 'updatedAt'
    ]
  }
};

function jsonResponse(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function getOrCreateSheet(key) {
  const cfg = SHEETS_CONFIG[key];
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(cfg.name);
  if (!sheet) {
    sheet = ss.insertSheet(cfg.name);
    sheet.appendRow(cfg.headers);
  }
  return { sheet, headers: cfg.headers };
}

function readSheet(key) {
  const { sheet, headers } = getOrCreateSheet(key);
  const values = sheet.getDataRange().getValues();
  if (values.length <= 1) return [];

  const fileHeaders = values[0].map(String);
  return values.slice(1)
    .filter(row => row.some(cell => cell !== '' && cell !== null))
    .map(row => {
      const obj = {};
      headers.forEach((h) => {
        const idx = fileHeaders.indexOf(h);
        let val = idx >= 0 ? row[idx] : '';
        if (h === 'favorite' || h === 'duoGourmet') {
          val = val === true || String(val).toUpperCase() === 'TRUE';
        } else if (h === 'rating' || h === 'googleRating') {
          val = Number(val) || 0;
        } else {
          val = val === null || val === undefined ? '' : String(val);
        }
        obj[h] = val;
      });
      return obj;
    });
}

// ==========================================================================
// Automatic "Onde Assistir" Lookup (Brazil — JustWatch GraphQL)
// ==========================================================================

function normalizePlatformName(rawName) {
  if (!rawName) return '';
  let name = String(rawName)
    .replace(/\s+Standard with Ads$/i, '')
    .replace(/\s+Basic with Ads$/i, '')
    .replace(/\s+with Ads$/i, '')
    .replace(/\s+Amazon Channel$/i, '')
    .replace(/\s+Apple TV Channel$/i, '')
    .replace(/\s+Globoplay Channel$/i, '')
    .replace(/\s+Roku Premium Channel$/i, '')
    .trim();

  const aliases = {
    'Amazon Prime Video': 'Prime Video',
    'HBO Max': 'Max',
    'Disney Plus': 'Disney+',
    'Star Plus': 'Disney+',
    'Apple TV Plus': 'Apple TV+',
    'Paramount Plus': 'Paramount+',
    'Claro video': 'Claro tv+',
    'Claro Video': 'Claro tv+',
  };
  return aliases[name] || name;
}

function lookupWhereToWatchBR(title, type) {
  if (!title || !String(title).trim()) return '';
  try {
    const filter = { searchQuery: String(title).trim() };
    if (type === 'Série') filter.objectTypes = ['SHOW'];
    else if (type === 'Filme') filter.objectTypes = ['MOVIE'];

    const query =
      'query GetSuggestedTitles($country: Country!, $language: Language!, $first: Int!, $filter: TitleFilter) {' +
      '  popularTitles(country: $country, first: $first, filter: $filter) {' +
      '    edges {' +
      '      node {' +
      '        content(country: $country, language: $language) { title }' +
      '        offers(country: $country, platform: WEB) {' +
      '          monetizationType' +
      '          package { clearName }' +
      '        }' +
      '      }' +
      '    }' +
      '  }' +
      '}';

    const response = UrlFetchApp.fetch('https://apis.justwatch.com/graphql', {
      method: 'post',
      contentType: 'application/json',
      muteHttpExceptions: true,
      payload: JSON.stringify({
        query: query,
        variables: { country: 'BR', language: 'pt', first: 3, filter: filter }
      })
    });

    if (response.getResponseCode() !== 200) return '';
    const json = JSON.parse(response.getContentText());
    const edges =
      json &&
      json.data &&
      json.data.popularTitles &&
      Array.isArray(json.data.popularTitles.edges)
        ? json.data.popularTitles.edges
        : [];
    if (!edges.length) return '';

    const offers = (edges[0].node && edges[0].node.offers) || [];
    const seen = {};
    const streaming = [];
    let inCinema = false;
    let rentOrBuy = false;

    offers.forEach(function (offer) {
      const mType = offer && offer.monetizationType;
      const pkgName = offer && offer.package && offer.package.clearName;
      if (mType === 'FLATRATE' || mType === 'FREE' || mType === 'ADS') {
        const clean = normalizePlatformName(pkgName);
        if (clean && !seen[clean]) {
          seen[clean] = true;
          streaming.push(clean);
        }
      } else if (mType === 'CINEMA') {
        inCinema = true;
      } else if (mType === 'RENT' || mType === 'BUY') {
        rentOrBuy = true;
      }
    });

    if (streaming.length > 0) {
      return streaming.slice(0, 3).join(' · ');
    }
    if (inCinema) return 'Cinema';
    if (rentOrBuy) return 'Aluguel / Compra';
    return 'Indisponível no streaming BR';
  } catch (err) {
    return '';
  }
}

// ==========================================================================
// HTTP Handlers
// ==========================================================================

function doGet() {
  try {
    return jsonResponse({
      ok: true,
      updatedAt: new Date().toISOString(),
      data: {
        food: readSheet('food'),
        movies: readSheet('movies'),
        gifts: readSheet('gifts'),
      }
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const payload = JSON.parse(raw);
    const action = payload.action;

    if (action === 'upsert') {
      const { collection, item } = payload;
      if (!SHEETS_CONFIG[collection] || !item || !item.id) {
        return jsonResponse({ ok: false, error: 'Payload inválido' });
      }
      if (collection === 'movies' && (!item.platform || payload.refreshPlatform)) {
        const foundPlatform = lookupWhereToWatchBR(item.title, item.type);
        if (foundPlatform) {
          item.platform = foundPlatform;
        }
      }
      upsertRow(collection, item);
      return jsonResponse({ ok: true, id: item.id, item: item });
    }

    if (action === 'refreshMoviePlatforms') {
      const movies = readSheet('movies');
      const nowIso = new Date().toISOString();
      const updated = movies.map(function (m) {
        const found = lookupWhereToWatchBR(m.title, m.type);
        if (found) {
          m.platform = found;
          m.updatedAt = nowIso;
        }
        return m;
      });
      if (updated.length > 0) {
        replaceSheet('movies', updated);
      }
      return jsonResponse({ ok: true, movies: updated });
    }

    if (action === 'delete') {
      const { collection, id } = payload;
      if (!SHEETS_CONFIG[collection] || !id) {
        return jsonResponse({ ok: false, error: 'Payload inválido' });
      }
      deleteRow(collection, id);
      return jsonResponse({ ok: true, id });
    }

    if (action === 'syncAll') {
      const data = payload.data || {};
      ['food', 'movies', 'gifts'].forEach((col) => {
        if (Array.isArray(data[col])) {
          replaceSheet(col, data[col]);
        }
      });
      return jsonResponse({ ok: true, syncedAt: new Date().toISOString() });
    }

    return jsonResponse({ ok: false, error: 'Ação desconhecida: ' + action });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function rowFromItem(headers, item) {
  return headers.map((h) => {
    const val = item[h];
    if (h === 'favorite' || h === 'duoGourmet') return Boolean(val);
    if (h === 'rating' || h === 'googleRating') return Number(val) || 0;
    return val === undefined || val === null ? '' : String(val);
  });
}

function upsertRow(collection, item) {
  const { sheet, headers } = getOrCreateSheet(collection);
  const values = sheet.getDataRange().getValues();
  const rowData = rowFromItem(headers, item);

  for (let i = 1; i < values.length; i++) {
    if (String(values[i][0]) === String(item.id)) {
      sheet.getRange(i + 1, 1, 1, headers.length).setValues([rowData]);
      return;
    }
  }
  sheet.appendRow(rowData);
}

function deleteRow(collection, id) {
  const { sheet } = getOrCreateSheet(collection);
  const values = sheet.getDataRange().getValues();
  for (let i = values.length - 1; i >= 1; i--) {
    if (String(values[i][0]) === String(id)) {
      sheet.deleteRow(i + 1);
      return;
    }
  }
}

function replaceSheet(collection, items) {
  const { sheet, headers } = getOrCreateSheet(collection);
  sheet.clearContents();
  const rows = [headers, ...items.map((item) => rowFromItem(headers, item))];
  sheet.getRange(1, 1, rows.length, headers.length).setValues(rows);
}
