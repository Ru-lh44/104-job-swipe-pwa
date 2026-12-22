/**
 * 104 職缺滑卡瀏覽工具（PWA）- Google Apps Script 後端 API
 *
 * 使用前設定（選填但強烈建議）：
 * 在「專案設定 -> 指令碼屬性」新增：
 *   - API_TOKEN: 自訂高強度密鑰（與前端 PWA 設定相同）
 *   - SPREADSHEET_ID: 若此腳本為獨立專案（非綁定試算表），填入目標試算表 ID
 */

const SHEET_NAMES = {
  JOBS: 'Jobs',
  SEARCH_CONFIGS: 'SearchConfigs',
  EXPORT_LOGS: 'ExportLogs',
  SETTINGS: 'Settings',
};

const JOB_HEADERS = [
  'jobNo',
  'title',
  'company',
  'salary',
  'location',
  'experience',
  'education',
  'updatedDate',
  'summary',
  'url',
  'status',
  'searchKey',
  'fetchedAt',
  'decidedAt',
  'emailedAt',
];

const SEARCH_CONFIG_HEADERS = [
  'configId',
  'name',
  'keyword',
  'area',
  'exp',
  'salary',
  'updateDays',
  'sortBy',
  'updatedAt',
];

const EXPORT_LOG_HEADERS = [
  'logId',
  'sentAt',
  'recipient',
  'count',
  'jobNos',
  'result',
  'errorMessage',
];

const SETTINGS_HEADERS = ['key', 'value'];

const DEFAULT_SETTINGS = {
  recipientEmail: '',
  fetchDelayMs: '1000',
  batchPageSize: '40',
};

/**
 * 取得目標試算表並確保 4 張工作表存在
 */
function getSpreadsheet_() {
  const props = PropertiesService.getScriptProperties();
  const sheetId = props.getProperty('SPREADSHEET_ID');
  const ss = sheetId ? SpreadsheetApp.openById(sheetId) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('找不到試算表。請將此腳本綁定至 Google 試算表，或在指令碼屬性設定 SPREADSHEET_ID。');
  }
  ensureSheet_(ss, SHEET_NAMES.JOBS, JOB_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.SEARCH_CONFIGS, SEARCH_CONFIG_HEADERS);
  ensureSheet_(ss, SHEET_NAMES.EXPORT_LOGS, EXPORT_LOG_HEADERS);
  const settingsSheet = ensureSheet_(ss, SHEET_NAMES.SETTINGS, SETTINGS_HEADERS);
  if (settingsSheet.getLastRow() === 1) {
    const rows = Object.keys(DEFAULT_SETTINGS).map(function (k) {
      return [k, DEFAULT_SETTINGS[k]];
    });
    settingsSheet.getRange(2, 1, rows.length, 2).setValues(rows);
  }
  return ss;
}

function ensureSheet_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/**
 * 驗證存取權杖（若指令碼屬性有設定 API_TOKEN）
 */
function verifyToken_(providedToken) {
  const expected = PropertiesService.getScriptProperties().getProperty('API_TOKEN');
  if (!expected) return true; // 未設定時不阻擋（建議部署前設定）
  return typeof providedToken === 'string' && providedToken.trim() === expected.trim();
}

/**
 * 統一 JSON 回應
 */
function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    if (params.action === 'health') {
      return jsonResponse_({ ok: true, service: '104-job-swipe-gas', timestamp: new Date().toISOString() });
    }
    if (!verifyToken_(params.token)) {
      return jsonResponse_({ ok: false, error: '未授權：API_TOKEN 驗證失敗' });
    }
    const ss = getSpreadsheet_();
    const action = params.action || '';
    if (action === 'bootstrap') {
      return jsonResponse_({
        ok: true,
        counts: getJobCounts_(ss),
        pending: listJobs_(ss, 'pending', Number(params.limit) || 100),
        saved: listJobs_(ss, 'saved', 500),
        skipped: listJobs_(ss, 'skipped', 500),
        configs: getSearchConfigs_(ss),
        settings: getSettingsMap_(ss),
        logs: getExportLogs_(ss, 20),
      });
    }
    if (action === 'listJobs') {
      return jsonResponse_({
        ok: true,
        jobs: listJobs_(ss, params.status || 'pending', Number(params.limit) || 200),
        counts: getJobCounts_(ss),
      });
    }
    if (action === 'getConfigs') {
      return jsonResponse_({ ok: true, configs: getSearchConfigs_(ss) });
    }
    if (action === 'getSettings') {
      return jsonResponse_({ ok: true, settings: getSettingsMap_(ss) });
    }
    return jsonResponse_({ ok: false, error: '不支援的 GET action: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err.message || err) });
  }
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) || '{}';
    const body = JSON.parse(raw);
    if (!verifyToken_(body.token)) {
      return jsonResponse_({ ok: false, error: '未授權：API_TOKEN 驗證失敗' });
    }
    const ss = getSpreadsheet_();
    const action = body.action || '';

    switch (action) {
      case 'fetchPage':
        return jsonResponse_(handleFetchPage_(ss, body));
      case 'updateStatus':
        return jsonResponse_(handleUpdateStatus_(ss, body));
      case 'saveConfig':
        return jsonResponse_(handleSaveConfig_(ss, body.config || {}));
      case 'deleteConfig':
        return jsonResponse_(handleDeleteConfig_(ss, body.configId));
      case 'saveSettings':
        return jsonResponse_(handleSaveSettings_(ss, body.settings || {}));
      case 'exportGmail':
        return jsonResponse_(handleExportGmail_(ss, body));
      default:
        return jsonResponse_({ ok: false, error: '不支援的 POST action: ' + action });
    }
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err.message || err) });
  }
}

/**
 * 讀取 Jobs 資料為物件陣列
 */
function readSheetRows_(sheet, headers) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  const values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  return values.map(function (row, idx) {
    const obj = { _rowIndex: idx + 2 };
    headers.forEach(function (h, i) {
      obj[h] = row[i] === null || row[i] === undefined ? '' : String(row[i]);
    });
    return obj;
  });
}

function getJobCounts_(ss) {
  const sheet = ss.getSheetByName(SHEET_NAMES.JOBS);
  const rows = readSheetRows_(sheet, JOB_HEADERS);
  const counts = { pending: 0, saved: 0, skipped: 0, unemailedSaved: 0, total: rows.length };
  rows.forEach(function (r) {
    if (r.status === 'pending') counts.pending++;
    else if (r.status === 'saved') {
      counts.saved++;
      if (!r.emailedAt) counts.unemailedSaved++;
    } else if (r.status === 'skipped') counts.skipped++;
  });
  return counts;
}

function listJobs_(ss, status, limit) {
  const sheet = ss.getSheetByName(SHEET_NAMES.JOBS);
  const rows = readSheetRows_(sheet, JOB_HEADERS);
  const filtered = status ? rows.filter(function (r) { return r.status === status; }) : rows;
  if (status === 'saved' || status === 'skipped') {
    filtered.sort(function (a, b) {
      return String(b.decidedAt || b.fetchedAt).localeCompare(String(a.decidedAt || a.fetchedAt));
    });
  } else {
    filtered.sort(function (a, b) {
      return String(b.fetchedAt).localeCompare(String(a.fetchedAt));
    });
  }
  return filtered.slice(0, limit).map(stripInternal_);
}

function stripInternal_(obj) {
  const copy = Object.assign({}, obj);
  delete copy._rowIndex;
  return copy;
}

function getSearchConfigs_(ss) {
  const sheet = ss.getSheetByName(SHEET_NAMES.SEARCH_CONFIGS);
  return readSheetRows_(sheet, SEARCH_CONFIG_HEADERS).map(stripInternal_);
}

function getExportLogs_(ss, limit) {
  const sheet = ss.getSheetByName(SHEET_NAMES.EXPORT_LOGS);
  const rows = readSheetRows_(sheet, EXPORT_LOG_HEADERS).map(stripInternal_);
  rows.sort(function (a, b) { return String(b.sentAt).localeCompare(String(a.sentAt)); });
  return rows.slice(0, limit);
}

function getSettingsMap_(ss) {
  const sheet = ss.getSheetByName(SHEET_NAMES.SETTINGS);
  const rows = readSheetRows_(sheet, SETTINGS_HEADERS);
  const map = Object.assign({}, DEFAULT_SETTINGS);
  rows.forEach(function (r) {
    if (r.key) map[r.key] = r.value;
  });
  return map;
}

function handleSaveSettings_(ss, incoming) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = ss.getSheetByName(SHEET_NAMES.SETTINGS);
    const current = getSettingsMap_(ss);
    Object.keys(DEFAULT_SETTINGS).forEach(function (k) {
      if (Object.prototype.hasOwnProperty.call(incoming, k)) {
        current[k] = String(incoming[k] || '').trim();
      }
    });
    const rows = Object.keys(current).map(function (k) { return [k, current[k]]; });
    if (sheet.getLastRow() > 1) {
      sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).clearContent();
    }
    sheet.getRange(2, 1, rows.length, 2).setValues(rows);
    return { ok: true, settings: current };
  } finally {
    lock.releaseLock();
  }
}

function handleSaveConfig_(ss, cfg) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = ss.getSheetByName(SHEET_NAMES.SEARCH_CONFIGS);
    const rows = readSheetRows_(sheet, SEARCH_CONFIG_HEADERS);
    const configId = String(cfg.configId || '').trim() || ('cfg_' + Date.now());
    const record = [
      configId,
      String(cfg.name || cfg.keyword || '未命名搜尋').trim(),
      String(cfg.keyword || '').trim(),
      String(cfg.area || '').trim(),
      String(cfg.exp || '').trim(),
      String(cfg.salary || '').trim(),
      String(cfg.updateDays || '').trim(),
      String(cfg.sortBy || '15').trim(),
      new Date().toISOString(),
    ];
    const existing = rows.find(function (r) { return r.configId === configId; });
    if (existing) {
      sheet.getRange(existing._rowIndex, 1, 1, SEARCH_CONFIG_HEADERS.length).setValues([record]);
    } else {
      sheet.appendRow(record);
    }
    return { ok: true, configs: getSearchConfigs_(ss), configId: configId };
  } finally {
    lock.releaseLock();
  }
}

function handleDeleteConfig_(ss, configId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = ss.getSheetByName(SHEET_NAMES.SEARCH_CONFIGS);
    const rows = readSheetRows_(sheet, SEARCH_CONFIG_HEADERS);
    const target = rows.find(function (r) { return r.configId === String(configId); });
    if (target) sheet.deleteRow(target._rowIndex);
    return { ok: true, configs: getSearchConfigs_(ss) };
  } finally {
    lock.releaseLock();
  }
}

/**
 * 單頁/分頁抓取 104 職缺列表（前端循環呼叫，避免 GAS 6 分鐘逾時並即時回報進度）
 */
function handleFetchPage_(ss, body) {
  const criteria = body.criteria || {};
  const page = Math.max(1, Number(body.page) || 1);
  const searchKey = String(criteria.name || criteria.keyword || 'default').trim();
  const settings = getSettingsMap_(ss);

  // 禮貌性請求間隔（包含隨機抖動）
  const baseDelay = Math.max(500, Number(settings.fetchDelayMs) || 1000);
  if (page > 1) {
    Utilities.sleep(baseDelay + Math.floor(Math.random() * 400));
  }

  const query = build104Query_(criteria, page);
  const url = 'https://www.104.com.tw/jobs/search/list?' + query;
  const resp = UrlFetchApp.fetch(url, {
    method: 'get',
    muteHttpExceptions: true,
    headers: {
      'Referer': 'https://www.104.com.tw/jobs/search/',
      'User-Agent': 'Mozilla/5.0 (compatible; PersonalJobReader/1.0)',
      'Accept': 'application/json, text/plain, */*',
    },
  });

  const code = resp.getResponseCode();
  if (code === 429 || code === 403) {
    return {
      ok: false,
      aborted: true,
      httpCode: code,
      error: '來源網站回應 HTTP ' + code + '（請求受限或需驗證），已立即停止抓取。',
    };
  }
  if (code < 200 || code >= 300) {
    return {
      ok: false,
      httpCode: code,
      error: '抓取第 ' + page + ' 頁失敗（HTTP ' + code + '），先前已寫入的職缺皆已保留。',
    };
  }

  const parsed = JSON.parse(resp.getContentText());
  const data = parsed && parsed.data;
  const items = (data && Array.isArray(data.list) ? data.list : []);
  const totalPage = (data && Number(data.totalPage)) || page;

  if (!items.length) {
    return {
      ok: true,
      page: page,
      totalPage: totalPage,
      hasMore: false,
      fetchedCount: 0,
      addedCount: 0,
      skippedDupCount: 0,
      addedJobs: [],
      counts: getJobCounts_(ss),
    };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sheet = ss.getSheetByName(SHEET_NAMES.JOBS);
    const existingRows = readSheetRows_(sheet, JOB_HEADERS);
    const existingIds = new Set(existingRows.map(function (r) { return String(r.jobNo).trim(); }));
    const now = new Date().toISOString();
    const newRows = [];
    const addedJobs = [];
    let skippedDupCount = 0;

    items.forEach(function (item) {
      const jobNo = String(item.jobNo || '').trim();
      if (!jobNo) return;
      if (existingIds.has(jobNo)) {
        skippedDupCount++;
        return;
      }
      existingIds.add(jobNo);
      const rawUrl = item.link && item.link.job ? String(item.link.job) : ('https://www.104.com.tw/job/' + encodeURIComponent(jobNo));
      const safeUrl = sanitize104Url_(rawUrl);
      const jobObj = {
        jobNo: jobNo,
        title: String(item.jobName || '').trim(),
        company: String(item.custName || '').trim(),
        salary: String(item.salaryDesc || '待遇面議').trim(),
        location: String(item.jobAddrNoDesc || '').trim(),
        experience: String(item.periodDesc || '').trim(),
        education: String(item.optionEdu || '').trim(),
        updatedDate: String(item.appearDateDesc || item.appearDate || '').trim(),
        summary: String(item.description || '').replace(/\s+/g, ' ').trim().slice(0, 180),
        url: safeUrl,
        status: 'pending',
        searchKey: searchKey,
        fetchedAt: now,
        decidedAt: '',
        emailedAt: '',
      };
      newRows.push(JOB_HEADERS.map(function (h) { return jobObj[h]; }));
      addedJobs.push(jobObj);
    });

    if (newRows.length > 0) {
      sheet.getRange(sheet.getLastRow() + 1, 1, newRows.length, JOB_HEADERS.length).setValues(newRows);
    }

    return {
      ok: true,
      page: page,
      totalPage: totalPage,
      hasMore: page < totalPage,
      fetchedCount: items.length,
      addedCount: newRows.length,
      skippedDupCount: skippedDupCount,
      addedJobs: addedJobs,
      counts: getJobCounts_(ss),
    };
  } finally {
    lock.releaseLock();
  }
}

function build104Query_(criteria, page) {
  const params = {
    ro: '0',
    kwop: '7',
    keyword: String(criteria.keyword || '').trim(),
    order: String(criteria.sortBy || '15').trim(),
    asc: '0',
    page: String(page),
    mode: 's',
    jobsource: '2018indexpoc',
  };
  if (criteria.area) params.area = String(criteria.area).trim();
  if (criteria.exp) params.jobexp = String(criteria.exp).trim();
  if (criteria.updateDays) params.isnew = String(criteria.updateDays).trim();
  if (criteria.salary) {
    const parts = String(criteria.salary).split('-');
    if (parts[0]) params.scmin = parts[0];
    if (parts[1]) params.scmax = parts[1];
    params.sctp = 'M';
  }
  return Object.keys(params)
    .filter(function (k) { return params[k] !== ''; })
    .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); })
    .join('&');
}

function sanitize104Url_(rawUrl) {
  let u = String(rawUrl || '').trim();
  if (u.indexOf('//') === 0) u = 'https:' + u;
  const match = /^https:\/\/([a-z0-9-]+\.)?104\.com\.tw(\/[^\s]*)?$/i.test(u);
  return match ? u : 'https://www.104.com.tw/jobs/search/';
}

/**
 * 更新單筆或多筆職缺狀態（支援離線佇列批次補送）
 */
function handleUpdateStatus_(ss, body) {
  const updates = Array.isArray(body.updates)
    ? body.updates
    : body.jobNo
    ? [{ jobNo: body.jobNo, status: body.status }]
    : [];

  if (!updates.length) {
    return { ok: false, error: '缺少欲更新的職缺資料' };
  }

  const allowed = { pending: true, saved: true, skipped: true };
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = ss.getSheetByName(SHEET_NAMES.JOBS);
    const rows = readSheetRows_(sheet, JOB_HEADERS);
    const rowByJobNo = {};
    rows.forEach(function (r) { rowByJobNo[String(r.jobNo).trim()] = r; });

    const statusCol = JOB_HEADERS.indexOf('status') + 1;
    const decidedCol = JOB_HEADERS.indexOf('decidedAt') + 1;
    const now = new Date().toISOString();
    let updatedCount = 0;

    updates.forEach(function (u) {
      const id = String(u.jobNo || '').trim();
      const status = String(u.status || '').trim();
      if (!allowed[status] || !rowByJobNo[id]) return;
      const target = rowByJobNo[id];
      sheet.getRange(target._rowIndex, statusCol).setValue(status);
      sheet.getRange(target._rowIndex, decidedCol).setValue(status === 'pending' ? '' : (u.decidedAt || now));
      updatedCount++;
    });

    return { ok: true, updatedCount: updatedCount, counts: getJobCounts_(ss) };
  } finally {
    lock.releaseLock();
  }
}

/**
 * 匯出「已收藏」職缺至 Gmail（僅寄出未寄出或指定 jobNos，防重複寄送）
 */
function handleExportGmail_(ss, body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const settings = getSettingsMap_(ss);
    const recipient = String(body.recipient || settings.recipientEmail || '').trim();
    if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      return { ok: false, error: '請先設定有效的 Gmail 收件地址' };
    }

    const jobSheet = ss.getSheetByName(SHEET_NAMES.JOBS);
    const rows = readSheetRows_(jobSheet, JOB_HEADERS);
    const selectedIds = Array.isArray(body.jobNos) && body.jobNos.length > 0
      ? new Set(body.jobNos.map(function (id) { return String(id).trim(); }))
      : null;

    const targets = rows.filter(function (r) {
      if (r.status !== 'saved') return false;
      if (selectedIds) return selectedIds.has(String(r.jobNo).trim());
      return !r.emailedAt;
    });

    if (!targets.length) {
      return { ok: false, error: '目前沒有符合條件的收藏職缺可供寄出' };
    }

    const dateStr = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
    const subject = '[104 職缺精選] ' + dateStr + ' 共 ' + targets.length + ' 筆收藏';
    const htmlBody = buildEmailHtml_(targets, dateStr);
    const plainBody = buildEmailText_(targets, dateStr);
    const sentAt = new Date().toISOString();
    const logSheet = ss.getSheetByName(SHEET_NAMES.EXPORT_LOGS);

    try {
      MailApp.sendEmail({
        to: recipient,
        subject: subject,
        body: plainBody,
        htmlBody: htmlBody,
      });
    } catch (mailErr) {
      logSheet.appendRow([
        'log_' + Date.now(),
        sentAt,
        recipient,
        targets.length,
        targets.map(function (t) { return t.jobNo; }).join(','),
        'failed',
        String(mailErr.message || mailErr),
      ]);
      return { ok: false, error: '寄信失敗：' + String(mailErr.message || mailErr) };
    }

    const emailedCol = JOB_HEADERS.indexOf('emailedAt') + 1;
    targets.forEach(function (t) {
      jobSheet.getRange(t._rowIndex, emailedCol).setValue(sentAt);
    });

    logSheet.appendRow([
      'log_' + Date.now(),
      sentAt,
      recipient,
      targets.length,
      targets.map(function (t) { return t.jobNo; }).join(','),
      'success',
      '',
    ]);

    return {
      ok: true,
      sentCount: targets.length,
      sentAt: sentAt,
      recipient: recipient,
      jobNos: targets.map(function (t) { return t.jobNo; }),
      counts: getJobCounts_(ss),
    };
  } finally {
    lock.releaseLock();
  }
}

function escapeHtml_(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildEmailHtml_(jobs, dateStr) {
  const cards = jobs.map(function (j, idx) {
    const safeUrl = sanitize104Url_(j.url);
    return (
      '<div style="border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin-bottom:12px;background:#ffffff;">' +
      '<div style="font-size:12px;color:#64748b;margin-bottom:4px;">#' + (idx + 1) + ' · ' + escapeHtml_(j.updatedDate || '近期更新') + '</div>' +
      '<div style="font-size:16px;font-weight:700;margin-bottom:4px;">' +
      '<a href="' + escapeHtml_(safeUrl) + '" style="color:#0f172a;text-decoration:none;" target="_blank" rel="noopener noreferrer">' + escapeHtml_(j.title) + '</a>' +
      '</div>' +
      '<div style="font-size:14px;color:#334155;margin-bottom:8px;">' + escapeHtml_(j.company) + '</div>' +
      '<div style="font-size:13px;color:#0f766e;font-weight:600;margin-bottom:6px;">' + escapeHtml_(j.salary) + '</div>' +
      '<div style="font-size:12px;color:#475569;margin-bottom:8px;">' +
      escapeHtml_(j.location) + (j.experience ? ' · ' + escapeHtml_(j.experience) : '') + (j.education ? ' · ' + escapeHtml_(j.education) : '') +
      '</div>' +
      (j.summary ? '<div style="font-size:13px;color:#475569;line-height:1.5;margin-bottom:8px;">' + escapeHtml_(j.summary) + '</div>' : '') +
      '<a href="' + escapeHtml_(safeUrl) + '" style="display:inline-block;padding:6px 12px;border-radius:8px;background:#2563eb;color:#ffffff;font-size:12px;text-decoration:none;" target="_blank" rel="noopener noreferrer">開啟 104 原始職缺</a>' +
      '</div>'
    );
  }).join('');

  return (
    '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;max-width:600px;margin:0 auto;padding:16px;background:#f8fafc;color:#0f172a;">' +
    '<h2 style="margin:0 0 6px;font-size:20px;">104 職缺精選清單</h2>' +
    '<p style="margin:0 0 16px;font-size:13px;color:#64748b;">日期：' + escapeHtml_(dateStr) + '｜本次共整理 ' + jobs.length + ' 筆右滑收藏職缺</p>' +
    cards +
    '</div>'
  );
}

function buildEmailText_(jobs, dateStr) {
  const lines = ['104 職缺精選清單（' + dateStr + '，共 ' + jobs.length + ' 筆收藏）', ''];
  jobs.forEach(function (j, idx) {
    lines.push('#' + (idx + 1) + ' ' + j.title);
    lines.push('公司：' + j.company);
    lines.push('薪資：' + j.salary);
    lines.push('地點：' + j.location + (j.experience ? '｜經歷：' + j.experience : ''));
    lines.push('更新：' + (j.updatedDate || '近期更新'));
    if (j.summary) lines.push('摘要：' + j.summary);
    lines.push('連結：' + sanitize104Url_(j.url));
    lines.push('');
  });
  return lines.join('\n');
}
