/**
 * The JoRa Ultimate Guide — Google Apps Script Backend
 *
 * Como publicar (1 minuto):
 * 1. Abra a planilha "The JoRa Ultimate Guide - Database" no Google Sheets
 * 2. Vá em Extensões > Apps Script
 * 3. Apague o conteúdo padrão e cole este código completo
 * 4. Clique em "Implantar" > "Nova implantação" > Tipo: "App da Web"
 *    - Executar como: "Eu"
 *    - Quem pode acessar: "Qualquer pessoa"
 * 5. Copie a URL gerada e cole nas Configurações do app!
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
      upsertRow(collection, item);
      return jsonResponse({ ok: true, id: item.id });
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
