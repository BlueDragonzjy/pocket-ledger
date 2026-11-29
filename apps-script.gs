/**
 * 口袋記帳：Google 試算表同步服務
 *
 * 用法：在 Google 試算表選「擴充功能 → Apps Script」，貼上這份程式，
 * 把下面的 TOKEN 改成你自己的密碼，再部署為網頁應用程式。
 * 詳細步驟請看 README.md。
 */

// 同步密碼：請改成你自己的一串字，並在 App 內填入相同的密碼。
var TOKEN = '請改成你自己的密碼';

var SHEET_NAME = '紀錄';
var HEADERS = ['id', '日期', '類型', '分類', '備註', '金額', '建立時間'];

var TYPE_LABEL = { expense: '支出', income: '收入' };
var CAT_LABEL = {
  food: '餐飲', drink: '飲料', transport: '交通', shop: '購物', daily: '日用品',
  fun: '娛樂', home: '居住', health: '醫療', learn: '學習', other: '其他',
  salary: '薪資', bonus: '獎金', invest: '投資', allowance: '零用錢', in_other: '其他收入'
};

function doGet() {
  return ContentService.createTextOutput('口袋記帳同步服務運作中');
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    var req = JSON.parse(e.postData.contents);
    if (!TOKEN || TOKEN === '請改成你自己的密碼') return json_({ ok: false, error: 'token_not_set' });
    if (req.token !== TOKEN) return json_({ ok: false, error: 'bad_token' });

    lock.waitLock(20000);
    locked = true;

    var sh = sheet_();
    var rows = readRows_(sh);
    var index = {};
    rows.forEach(function (r, i) { index[r[0]] = i; });

    (req.upserts || []).slice(0, 2000).forEach(function (u) {
      var r = clean_(u);
      if (!r) return;
      if (Object.prototype.hasOwnProperty.call(index, r[0])) {
        rows[index[r[0]]] = r;
      } else {
        index[r[0]] = rows.length;
        rows.push(r);
      }
    });

    var del = {};
    (req.deletes || []).slice(0, 2000).forEach(function (id) { del[String(id)] = true; });
    rows = rows.filter(function (r) { return !del[r[0]]; });

    rows.sort(function (a, b) {
      if (a[1] !== b[1]) return a[1] < b[1] ? -1 : 1;
      return a[6] - b[6];
    });
    writeRows_(sh, rows);

    return json_({ ok: true, entries: rows.map(toEntry_) });
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  } finally {
    if (locked) lock.releaseLock();
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.getRange('A:E').setNumberFormat('@');
    sh.getRange('G:G').setNumberFormat('yyyy-mm-dd hh:mm');
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

// 內部格式：[id, 日期, 類型代碼, 分類代碼, 備註, 金額, 時間(ms)]
function clean_(u) {
  if (!u || typeof u.id !== 'string' || !/^[A-Za-z0-9_.-]{1,40}$/.test(u.id)) return null;
  if (typeof u.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(u.date)) return null;
  if (u.type !== 'expense' && u.type !== 'income') return null;
  var amt = Number(u.amount);
  if (!(amt > 0) || amt > 1e9) return null;
  return [u.id, u.date, u.type, String(u.cat || 'other').slice(0, 20),
    String(u.note || '').slice(0, 60), amt, Number(u.ts) || 0];
}

function reverse_(map) {
  var out = {};
  Object.keys(map).forEach(function (k) { out[map[k]] = k; });
  return out;
}

function readRows_(sh) {
  var last = sh.getLastRow();
  if (last < 2) return [];
  var tz = Session.getScriptTimeZone();
  var typeBack = reverse_(TYPE_LABEL);
  var catBack = reverse_(CAT_LABEL);
  return sh.getRange(2, 1, last - 1, 7).getValues()
    .filter(function (r) { return r[0] !== ''; })
    .map(function (r) {
      var date = r[1] instanceof Date ? Utilities.formatDate(r[1], tz, 'yyyy-MM-dd') : String(r[1]);
      var ts = r[6] instanceof Date ? r[6].getTime() : Number(r[6]) || 0;
      var type = String(r[2]);
      var cat = String(r[3]);
      return [String(r[0]), date, typeBack[type] || type, catBack[cat] || cat, String(r[4]), Number(r[5]), ts];
    });
}

function writeRows_(sh, rows) {
  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, 7).clearContent();
  if (!rows.length) return;
  var out = rows.map(function (r) {
    return [r[0], r[1], TYPE_LABEL[r[2]] || r[2], CAT_LABEL[r[3]] || r[3], r[4], r[5], r[6] ? new Date(r[6]) : ''];
  });
  sh.getRange(2, 1, out.length, 7).setValues(out);
}

function toEntry_(r) {
  return { id: r[0], date: r[1], type: r[2], cat: r[3], note: r[4], amount: r[5], ts: r[6] };
}
