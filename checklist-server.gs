/* 도로시와 스토어 허브 · 저장 서버 (체크리스트 + 매장 기록)
   이 코드를 새 Apps Script 프로젝트에 통째로 붙여넣고 "웹 앱"으로 배포하면 끝입니다. (고칠 곳 없음)
   - 체크리스트·한가할 때 할 일: 날짜별로 누가 어떤 항목을 언제 체크했는지 저장 (사이트 화면은 최근 60일)
     + 모든 체크·해제 기록을 구글 시트 '체크 기록' 탭에 계속 남김
   - 해야 할 일: 할 일마다 완료 체크(누가·언제)와 직원 댓글 저장 (계속 보관)
   - 영수증 차감: 영수증 사진 글자 인식(구글 드라이브 OCR — Apps Script 왼쪽 '서비스'에서 Drive API 추가 필요) → 확인 후 여러 상품 한 번에 차감, 같은 영수증 두 번 차감 방지
   - 재고 수량: 직원이 고친 수량을 시트 '재고 수량' 탭에, 수정 기록(누가·언제·이전→변경)을 '재고 수정 기록' 탭에 저장 (기록은 90일 보관)
   - 도난·불량: 직원 신고(날짜·유형·DP/판매·제품·컬러·사이즈·수량·메모)와 관리자 최종 확인을 시트 '도난·불량' 탭에 저장 (계속 보관)
   - DP 재고·DP 제외: 전 직원이 등록·수정·삭제·제외 (시트 'DP 재고'·'DP 제외' 탭, 수정 기록은 'DP 수정 기록' 탭, 계속 보관)
   - 체험단 방문 명단: 본사 공유 시트(링크)를 읽어 방문 예약에 자동 표시 (전화번호·건강 정보는 보내지 않음, 5분 캐시)
   - 다울포스 연동 (11/30): 현재고 · 입고 · 판매 TOP(수량만) · 매출(관리자 키 필요) · 판매단가(소비자가, 12/13). 원가(매입 단가)는 앱으로 보내지 않음
     스크립트 속성(프로젝트 설정 → 스크립트 속성)에 DAOL_ID · DAOL_SECRET · SALES_KEY 를 넣어야 동작
   - 매장 기록: 유동인구·외국인 고객 기록을 구글 시트 "도로시와 가로수길점 매장 기록"에 저장 (계속 보관)
     시트는 처음 기록할 때 내 구글 드라이브에 자동으로 만들어집니다.
*/
const P = PropertiesService.getScriptProperties();
const T_HEAD = ['날짜', '요일', '매장 밖 유동인구', '1층 인입', '2층 인입', '날씨', '기온', '메모', '작성자', '수정 시각'];
const F_HEAD = ['ID', '날짜', '방문 시간', '국적', '관심 제품', '동선', '구매 제품', '기타 사항', '추가 사항', '작성자', '작성 시각'];
const F_KEYS = ['id', 'date', 'time', 'nat', 'interest', 'route', 'bought', 'etc', 'extra', 'by', 'at'];
const WD = ['일', '월', '화', '수', '목', '금', '토'];

function doGet(e) {
  try {
    const q = (e && e.parameter) || {};
    if (q.history) return out_(history_());
    if (q.log) return out_({ok: true, log: dayLog_(date_(q.log))});
    if (q.todos) return out_(todos_());
    if (q.qty) return out_(qtyAll_());
    if (q.qtylog) return out_(qtyLog_());
    if (q.loss) return out_(lossAll_());
    if (q.dp) return out_(dpAll_());
    if (q.visits) return out_(visits_(String(q.visits)));
    if (q.naver) return out_(naver_());
    if (q.inb) return out_(inbAll_());
    if (q.logs) return out_(rangeLog_(date_(q.from), date_(q.to)));
    if (q.pos) return out_(pos_(q));
    if (q.qdiff) return out_(qdAll_());
    return out_(read_(q.date));
  }
  catch (err) { return out_({ok: false, error: String(err.message || err)}); }
}

function doPost(e) {
  try {
    const raw = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (raw.kind === 'ocr') return out_(ocr_(raw));
  } catch (err) { return out_({ok: false, error: String(err.message || err)}); }
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const b = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (b.kind === 'traffic') return out_(saveTraffic_(b));
    if (b.kind === 'foreign') return out_(saveForeign_(b));
    if (b.kind === 'todo') return out_(saveTodo_(b));
    if (b.kind === 'qty') return out_(saveQty_(b));
    if (b.kind === 'qtybatch') return out_(saveQtyBatch_(b));
    if (b.kind === 'loss') return out_(saveLoss_(b));
    if (b.kind === 'qdiff') return out_(saveQd_(b));
    if (b.kind === 'dp') return out_(saveDp_(b));
    if (b.kind === 'inb') return out_(saveInb_(b));
    const date = date_(b.date), key = 'CK_' + date;
    const id = String(b.id || '');
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) throw Error('항목 오류');
    const d = JSON.parse(P.getProperty(key) || '{}');
    if (b.checked) d[id] = {by: s_(b.by, 20), at: new Date().toISOString(), t: s_(b.t, 60)};
    else delete d[id];
    P.setProperty(key, JSON.stringify(d));
    cleanup_();
    try { logCheck_(date, b); } catch (e) {}
    return out_({ok: true, date: date, checks: d});
  } catch (err) {
    return out_({ok: false, error: String(err.message || err)});
  } finally {
    lock.releaseLock();
  }
}

/* ── 체크리스트 ── */
function read_(date) { date = date_(date); return {ok: true, date: date, checks: JSON.parse(P.getProperty('CK_' + date) || '{}')}; }
function history_() {
  const days = {};
  P.getKeys().forEach(function (k) { if (k.indexOf('CK_') === 0) days[k.slice(3)] = JSON.parse(P.getProperty(k) || '{}'); });
  return {ok: true, days: days};
}
function cleanup_() {
  const limit = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  P.getKeys().forEach(function (k) { if (k.indexOf('CK_') === 0 && k.slice(3) < limit) P.deleteProperty(k); });
}

/* ── 해야 할 일 (완료 체크 · 댓글) ── */
function todos_() {
  const t = {};
  P.getKeys().forEach(function (k) { if (k.indexOf('TD_') === 0) t[k.slice(3)] = JSON.parse(P.getProperty(k) || '{}'); });
  return {ok: true, todos: t};
}
function saveTodo_(b) {
  const id = String(b.id || '');
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) throw Error('항목 오류');
  const key = 'TD_' + id, d = JSON.parse(P.getProperty(key) || '{}');
  d.comments = d.comments || [];
  const now = new Date().toISOString();
  if (b.op === 'done') d.done = {by: s_(b.by, 20), at: now};
  else if (b.op === 'undone') delete d.done;
  else if (b.op === 'comment') { const text = s_(b.text, 1000).trim(); if (!text) throw Error('내용 없음'); d.comments.push({id: Utilities.getUuid().slice(0, 8), by: s_(b.by, 20), at: now, text: text}); }
  else if (b.op === 'delc') d.comments = d.comments.filter(function (c) { return c.id !== String(b.cid); });
  else if (b.op === 'clear') { P.deleteProperty(key); return todos_(); }
  else throw Error('동작 오류');
  P.setProperty(key, JSON.stringify(d));
  return todos_();
}

/* ── 재고 수량 (직원 수정 · 90일 기록) ── */
const Q_HEAD = ['바코드', '수량', '직원', '수정 시각', '상품', '컬러-사이즈'];
const QL_HEAD = ['시각', 'ISO', '직원', '바코드', '상품', '컬러-사이즈', '이전', '변경', '메모'];
function sheet_(name, head, textCols) {
  const ss = book_(); let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); setup_(sh, head, textCols); }
  return sh;
}
function qtyAll_() {
  const v = sheet_('재고 수량', Q_HEAD, 'A:D').getDataRange().getValues().slice(1), q = {};
  v.forEach(function (r) { if (r[0] !== '') q[String(r[0])] = {qty: Number(r[1]), by: String(r[2] || ''), at: r[3] instanceof Date ? r[3].toISOString() : String(r[3] || '')}; });
  return {ok: true, q: q};
}
function ocr_(b) {
  if (typeof Drive === 'undefined') throw Error('DRIVE_API_OFF');
  const blob = Utilities.newBlob(Utilities.base64Decode(String(b.image || '')), String(b.mime || 'image/jpeg'), 'receipt.jpg');
  const f = Drive.Files.create({name: 'receipt-ocr-tmp', mimeType: 'application/vnd.google-apps.document'}, blob, {ocrLanguage: 'ko'});
  let text = '';
  try { text = DocumentApp.openById(f.id).getBody().getText(); } finally { try { Drive.Files.remove(f.id); } catch (e) {} }
  return {ok: true, text: text};
}
function saveQtyBatch_(b) {
  const rc = s_(b.receipt, 40).trim(), items = (b.items || []).slice(0, 60);
  if (!items.length) throw Error('상품 없음');
  const rs = sheet_('영수증 차감', ['영수증 번호', '시각', '직원', '상품 수'], 'A:B');
  if (rc) { const n = rs.getLastRow(); if (n > 1 && rs.getRange(2, 1, n - 1, 1).getValues().some(function (r) { return String(r[0]) === rc; })) throw Error('USED_RECEIPT'); }
  const sh = sheet_('재고 수량', Q_HEAD, 'A:D'), v = sh.getDataRange().getValues(), idx = {};
  v.forEach(function (r, k) { if (k > 0) idx[String(r[0])] = k; });
  const now = new Date(), iso = now.toISOString(), ts = Utilities.formatDate(now, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'), add = [], logs = [];
  items.forEach(function (it) {
    const bc = String(it.barcode || ''), qty = Number(it.qty);
    if (!/^[0-9A-Za-z-]{4,30}$/.test(bc) || !isFinite(qty) || Math.abs(qty) > 99999 || Math.floor(qty) !== qty) return;
    const row = [bc, qty, s_(b.by, 20), iso, s_(it.name, 80), s_(it.spec, 40)];
    if (idx[bc] != null) sh.getRange(idx[bc] + 1, 1, 1, 6).setValues([row]); else add.push(row);
    logs.push([ts, iso, s_(b.by, 20), bc, s_(it.name, 80), s_(it.spec, 40), it.prev === '' || it.prev == null ? '' : Number(it.prev), qty, s_(b.memo, 60)]);
  });
  if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, 6).setValues(add);
  const lg = sheet_('재고 수정 기록', QL_HEAD, 'A:B');
  if (logs.length) lg.getRange(lg.getLastRow() + 1, 1, logs.length, 9).setValues(logs);
  qtyCleanup_(lg);
  rs.appendRow([rc || '(번호 없음)', ts, s_(b.by, 20), items.length]);
  return qtyAll_();
}
function saveQty_(b, inBatch) {
  const bc = String(b.barcode || '');
  if (!/^[0-9A-Za-z-]{4,30}$/.test(bc)) throw Error('바코드 오류');
  const qty = Number(b.qty);
  if (!isFinite(qty) || Math.abs(qty) > 99999 || Math.floor(qty) !== qty) throw Error('수량 오류');
  const sh = sheet_('재고 수량', Q_HEAD, 'A:D'), v = sh.getDataRange().getValues();
  const now = new Date(), row = [bc, qty, s_(b.by, 20), now.toISOString(), s_(b.name, 80), s_(b.spec, 40)];
  const i = v.findIndex(function (r, k) { return k > 0 && String(r[0]) === bc; });
  if (i > 0) sh.getRange(i + 1, 1, 1, row.length).setValues([row]); else sh.appendRow(row);
  const lg = sheet_('재고 수정 기록', QL_HEAD, 'A:B');
  lg.appendRow([Utilities.formatDate(now, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'), now.toISOString(), s_(b.by, 20), bc, s_(b.name, 80), s_(b.spec, 40), b.prev === '' || b.prev == null ? '' : Number(b.prev), qty, s_(b.memo, 60)]);
  if (inBatch) return;
  qtyCleanup_(lg);
  return qtyAll_();
}
function qtyCleanup_(lg) {
  const today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  if (P.getProperty('QTY_CLEAN') === today) return;
  P.setProperty('QTY_CLEAN', today);
  const limit = new Date(Date.now() - 90 * 864e5).toISOString(), n = lg.getLastRow();
  if (n < 2) return;
  const iso = lg.getRange(2, 2, n - 1, 1).getValues();
  let k = 0; while (k < iso.length && String(iso[k][0]) < limit) k++;
  if (k > 0) lg.deleteRows(2, k);
}
function qtyLog_() {
  const v = sheet_('재고 수정 기록', QL_HEAD, 'A:B').getDataRange().getValues().slice(1);
  return {ok: true, log: v.map(function (r) { return {t: String(r[0]), at: String(r[1]), by: String(r[2]), b: String(r[3]), name: String(r[4]), spec: String(r[5]), prev: r[6], qty: r[7], memo: String(r[8] || '')}; }).reverse().slice(0, 2000)};
}

/* ── 매장 기록 (구글 시트) ── */
let BOOK_ = null;
function book_() {
  if (BOOK_) return BOOK_;
  const id = P.getProperty('LOG_SHEET');
  if (id) { try { return (BOOK_ = SpreadsheetApp.openById(id)); } catch (e) {} }
  const ss = SpreadsheetApp.create('도로시와 가로수길점 매장 기록');
  const t = ss.getSheets()[0]; t.setName('유동인구'); setup_(t, T_HEAD, 'A:B');
  setup_(ss.insertSheet('외국인 고객'), F_HEAD, 'A:K');
  P.setProperty('LOG_SHEET', ss.getId());
  return (BOOK_ = ss);
}
const C_HEAD = ['날짜', '시각', '구분', '항목', '체크/해제', '직원'];
function logCheck_(date, b) {
  const ss = book_(); let sh = ss.getSheetByName('체크 기록');
  if (!sh) { sh = ss.insertSheet('체크 기록'); setup_(sh, C_HEAD, 'A:F'); }
  sh.appendRow([date, Utilities.formatDate(new Date(), 'Asia/Seoul', 'HH:mm:ss'), s_(b.g, 20), s_(b.t, 60), b.checked ? '체크' : '해제', s_(b.by, 20)]);
}
function setup_(sh, head, textCols) {
  sh.getRange(textCols).setNumberFormat('@');
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#f1f1ef');
  sh.setFrozenRows(1);
}
function rows_(name) {
  const sh = book_().getSheetByName(name), v = sh.getDataRange().getValues();
  return {sh: sh, rows: v.slice(1)};
}
function tObj_(r) { return {date: d_(r[0]), out: num_(r[2]), in1: num_(r[3]), in2: num_(r[4]), weather: String(r[5] || ''), temp: String(r[6] || ''), memo: String(r[7] || ''), by: String(r[8] || ''), at: String(r[9] || '')}; }
function fObj_(r) { const o = {}; F_KEYS.forEach(function (k, i) { o[k] = k === 'date' ? d_(r[i]) : k === 'time' ? t_(r[i]) : k === 'at' && r[i] instanceof Date ? r[i].toISOString() : String(r[i] == null ? '' : r[i]); }); return o; }
function dayLog_(date) {
  const t = rows_('유동인구').rows.filter(function (r) { return d_(r[0]) === date; })[0];
  const f = rows_('외국인 고객').rows.filter(function (r) { return d_(r[1]) === date; }).map(fObj_);
  f.sort(function (a, b) { return a.time.localeCompare(b.time); });
  return {date: date, traffic: t ? tObj_(t) : null, foreign: f};
}
function rangeLog_(from, to) {
  const ss = book_(), inR = function (d) { d = d_(d); return d >= from && d <= to; };
  const traffic = rows_('유동인구').rows.filter(function (r) { return inR(r[0]); }).map(tObj_).sort(function (a, b) { return a.date.localeCompare(b.date); });
  const foreign = rows_('외국인 고객').rows.filter(function (r) { return inR(r[1]); }).map(fObj_).sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); });
  return {ok: true, from: from, to: to, traffic: traffic, foreign: foreign, sheetUrl: ss.getUrl()};
}
function saveTraffic_(b) {
  const date = date_(b.date), x = rows_('유동인구');
  const row = [date, WD[new Date(date + 'T12:00:00Z').getUTCDay()], numIn_(b.out), numIn_(b.in1), numIn_(b.in2), s_(b.weather, 10), s_(b.temp, 10), s_(b.memo, 300), s_(b.by, 20), new Date().toISOString()];
  const i = x.rows.findIndex(function (r) { return d_(r[0]) === date; });
  if (i >= 0) x.sh.getRange(i + 2, 1, 1, row.length).setValues([row]);
  else x.sh.appendRow(row);
  return {ok: true, log: dayLog_(date)};
}
function saveForeign_(b) {
  const date = date_(b.date), x = rows_('외국인 고객');
  const i = b.id ? x.rows.findIndex(function (r) { return String(r[0]) === String(b.id); }) : -1;
  if (b.op === 'del') { if (i >= 0) x.sh.deleteRow(i + 2); return {ok: true, log: dayLog_(date)}; }
  const row = [b.id && i >= 0 ? String(b.id) : Utilities.getUuid().slice(0, 8), date, s_(b.time, 5), s_(b.nat, 60), s_(b.interest, 300), s_(b.route, 300), s_(b.bought, 300), s_(b.etc, 500), s_(b.extra, 500), s_(b.by, 20), i >= 0 ? String(x.rows[i][10]) : new Date().toISOString()];
  if (i >= 0) x.sh.getRange(i + 2, 1, 1, row.length).setValues([row]);
  else x.sh.appendRow(row);
  return {ok: true, log: dayLog_(date)};
}

/* ── 공통 ── */
function d_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd') : String(v == null ? '' : v).trim(); }
function t_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Seoul', 'HH:mm') : String(v == null ? '' : v).trim(); }
function s_(v, n) { return String(v == null ? '' : v).slice(0, n); }
function num_(v) { return v === '' || v == null ? '' : Number(v); }
function numIn_(v) { v = String(v == null ? '' : v).trim(); return /^\d{1,6}$/.test(v) ? Number(v) : ''; }
function date_(s) { s = String(s || ''); if (!/^20\d\d-\d\d-\d\d$/.test(s)) throw Error('날짜 오류'); return s; }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* 권한 확인용: 편집기에서 이 함수(authorize)를 골라 ▷ 실행 → 승인 창에서 허용 */
function authorize() {
  const r = Drive.Files.list({pageSize: 1});
  Logger.log('드라이브 권한 OK (' + ((r.files || []).length) + ')');
  Logger.log('문서 권한 OK: ' + typeof DocumentApp.openById);
}

/* ── 도난 · 불량 (시트 '도난·불량' 탭, 계속 보관) ── */
const L_HEAD = ['ID', '날짜', '유형', '구분', '제품', '컬러', '사이즈', '수량', '메모', '신고자', '신고 시각', '최종 확인', '확인 시각', 'pid', '처리 메모'];
function lossSheet_() { const sh = sheet_('도난·불량', L_HEAD, 'A:O'); if (sh.getLastColumn() < 15) sh.getRange(1, 15).setValue('처리 메모').setFontWeight('bold').setBackground('#f1f1ef'); return sh; }
function lossObj_(r) { return {id: String(r[0]), date: d_(r[1]), type: String(r[2]), src: String(r[3]), name: String(r[4]), color: String(r[5]), size: String(r[6]), qty: Number(r[7]) || 1, memo: String(r[8] || ''), by: String(r[9] || ''), at: r[10] instanceof Date ? r[10].toISOString() : String(r[10] || ''), okBy: String(r[11] || ''), okAt: r[12] instanceof Date ? r[12].toISOString() : String(r[12] || ''), pid: String(r[13] || ''), fix: String(r[14] || '')}; }
function lossAll_() {
  const v = lossSheet_().getDataRange().getValues().slice(1).filter(function (r) { return r[0] !== ''; });
  return {ok: true, loss: v.map(lossObj_)};
}
function saveLoss_(b) {
  const sh = lossSheet_(), v = sh.getDataRange().getValues();
  const find = function (id) { return v.findIndex(function (r, k) { return k > 0 && String(r[0]) === String(id); }); };
  if (b.act === 'add') {
    const qty = Number(b.qty);
    if (!b.name || !isFinite(qty) || qty < 1 || qty > 9999) throw Error('입력 오류');
    sh.appendRow(['L' + Date.now().toString(36), date_(b.date), s_(b.type, 10), s_(b.src, 10), s_(b.name, 80), s_(b.color, 30), s_(b.size, 30), qty, s_(b.memo, 300), s_(b.by, 20), new Date().toISOString(), '', '', s_(b.pid, 10)]);
  } else if (b.act === 'ok' || b.act === 'unok') {
    const i = find(b.id); if (i < 1) throw Error('없는 기록');
    sh.getRange(i + 1, 12, 1, 2).setValues([b.act === 'ok' ? [s_(b.by, 20), new Date().toISOString()] : ['', '']]);
  } else if (b.act === 'note') {
    const i = find(b.id); if (i < 1) throw Error('없는 기록');
    sh.getRange(i + 1, 15).setValue(s_(b.fix, 300));
  } else if (b.act === 'del') {
    const i = find(b.id); if (i < 1) throw Error('없는 기록');
    sh.deleteRow(i + 1);
  } else throw Error('알 수 없는 요청');
  return lossAll_();
}

/* ── 재고 수량 상이 신고 (시트 '재고 상이', 계속 보관) — 포스 수량 ≠ 실제 수량 → 본사 수정 요청용 ── */
const QD_HEAD = ['ID', '바코드', '제품', '컬러', '사이즈', '포스 수량', '실제 수량', '차이', '메모', '신고자', '신고 시각', '처리', '처리자', '처리 시각'];
function qdSheet_() { return sheet_('재고 상이', QD_HEAD, 'A:B'); }
const isoV_ = v => v instanceof Date ? v.toISOString() : String(v || '');
function qdAll_() {
  const v = qdSheet_().getDataRange().getValues().slice(1).filter(function (r) { return r[0] !== ''; });
  return {ok: true, qd: v.map(function (r) { return {id: String(r[0]), b: String(r[1]).replace(/^'/, ''), name: String(r[2]), c: String(r[3]), s: String(r[4]), pos: Number(r[5]) || 0, real: Number(r[6]) || 0, diff: Number(r[7]) || 0, memo: String(r[8] || ''), by: String(r[9] || ''), at: isoV_(r[10]), done: String(r[11] || '') === '완료', doneBy: String(r[12] || ''), doneAt: isoV_(r[13])}; })};
}
function saveQd_(b) {
  const sh = qdSheet_();
  if (b.act === 'add') {
    const pos = Math.round(Number(b.pos)), real = Math.round(Number(b.real));
    if (!/^\d{6,20}$/.test(String(b.b)) || !isFinite(pos) || !isFinite(real) || real < 0 || real > 99999) throw Error('입력 오류');
    sh.appendRow(['Q' + Date.now().toString(36), String(b.b), s_(b.name, 80), s_(b.c, 40), s_(b.s, 20), pos, real, real - pos, s_(b.memo, 200), s_(b.by, 20), new Date().toISOString(), '', '', '']);
  } else if (b.act === 'done' || b.act === 'undone') {   // 같은 바코드의 미처리 기록 전부
    const v = sh.getDataRange().getValues();
    for (let i = 1; i < v.length; i++) if (String(v[i][1]).replace(/^'/, '') === String(b.b) && (b.act === 'done' ? String(v[i][11]) !== '완료' : String(v[i][11]) === '완료' && (!b.id || String(v[i][0]) === String(b.id))))
      sh.getRange(i + 1, 12, 1, 3).setValues([b.act === 'done' ? ['완료', s_(b.by, 20), new Date().toISOString()] : ['', '', '']]);
  } else if (b.act === 'del') {
    const v = sh.getDataRange().getValues(); for (let i = v.length - 1; i >= 1; i--) if (String(v[i][0]) === String(b.id)) { sh.deleteRow(i + 1); break; }
  } else throw Error('알 수 없는 요청');
  return qdAll_();
}

/* ── DP 재고 · DP 제외 (시트 'DP 재고' · 'DP 제외' · 'DP 수정 기록', 전 직원 수정) ── */
const DP_KEYS = ['id', 'fl', 'zone', 'pid', 'name', 'color', 'size', 'qty', 'tag', 'by', 'at'];
const DO_KEYS = ['id', 'date', 'pid', 'name', 'color', 'size', 'qty', 'status', 'from', 'doneDate', 'by', 'at'];
const DP_HEAD = ['ID', '층', '구역', 'pid', '제품', '컬러', '사이즈', '수량', '표시', '수정자', '수정 시각'];
const DO_HEAD = ['ID', '제외일', 'pid', '제품', '컬러', '사이즈', '수량', '상태', '빠진 위치', '반품 완료일', '수정자', '수정 시각'];
const DL_HEAD = ['시각', '직원', '작업', '내용'];
function dpObj_(keys, r) { const o = {}; keys.forEach(function (k, i) { const v = r[i]; o[k] = k === 'qty' ? (Number(v) || 0) : (v instanceof Date ? (k === 'at' ? v.toISOString() : d_(v)) : String(v == null ? '' : v)); }); return o; }
function dpRead_() {
  const a = sheet_('DP 재고', DP_HEAD, 'A:K').getDataRange().getValues().slice(1).filter(function (r) { return r[0] !== ''; }).map(function (r) { return dpObj_(DP_KEYS, r); });
  const o = sheet_('DP 제외', DO_HEAD, 'A:L').getDataRange().getValues().slice(1).filter(function (r) { return r[0] !== ''; }).map(function (r) { return dpObj_(DO_KEYS, r); });
  return {dp: a, dpOut: o};
}
function dpAll_() { const x = dpRead_(); return {ok: true, dp: x.dp, dpOut: x.dpOut, seeded: P.getProperty('DP_SEEDED') === '1', batches: JSON.parse(P.getProperty('DP_BATCHES') || '[]')}; }
function dpRow_(keys, o, by) { return keys.map(function (k) { return k === 'by' ? s_(by, 20) : k === 'at' ? new Date().toISOString() : k === 'qty' ? Math.max(0, Math.round(Number(o.qty) || 0)) : s_(o[k], 80); }); }
function dpFind_(sh, id) { const v = sh.getDataRange().getValues(); for (let i = 1; i < v.length; i++) if (String(v[i][0]) === String(id)) return {i: i + 1, r: v[i]}; return null; }
function dpLog_(by, act, txt) { sheet_('DP 수정 기록', DL_HEAD, 'A:D').appendRow([Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'), s_(by, 20), act, s_(txt, 300)]); }
function dpDesc_(o) { return [o.name, o.color, o.size].filter(String).join(' ') + ' ' + o.qty + '개'; }
function saveDp_(b) {
  const sa = sheet_('DP 재고', DP_HEAD, 'A:K'), so = sheet_('DP 제외', DO_HEAD, 'A:L'), by = b.by || '';
  if (b.act === 'seed') {
    if (P.getProperty('DP_SEEDED') === '1') return dpAll_();
    (b.dp || []).forEach(function (o) { sa.appendRow(dpRow_(DP_KEYS, o, o.by || '')); });
    (b.dpOut || []).forEach(function (o) { so.appendRow(dpRow_(DO_KEYS, o, o.by || '')); });
    P.setProperty('DP_SEEDED', '1');
    return dpAll_();
  }
  if (b.act === 'batch') {   // Claude가 사이트 파일(dp-pending.json)에 준비한 변경 묶음 — 한 번만 반영
    const done = JSON.parse(P.getProperty('DP_BATCHES') || '[]');
    if (!b.bid || done.indexOf(b.bid) >= 0) return dpAll_();
    (b.ops || []).forEach(function (op) { try { saveDp_(Object.assign({}, op, {by: s_(by, 12) + (b.via ? '(' + s_(b.via, 10) + ')' : '(Claude 준비)')})); } catch (e) {} });
    done.push(b.bid); P.setProperty('DP_BATCHES', JSON.stringify(done.slice(-200)));
    return dpAll_();
  }
  const it = b.item || {};
  if (b.act === 'add') {
    if (!it.id || !it.name) throw Error('입력 오류');
    sa.appendRow(dpRow_(DP_KEYS, it, by)); dpLog_(by, '등록', dpDesc_(it) + ' · ' + (b.where || ''));
  } else if (b.act === 'edit') {
    const f = dpFind_(sa, it.id); if (!f) throw Error('없는 DP예요 · 새로고침해 주세요');
    const old = dpObj_(DP_KEYS, f.r);
    sa.getRange(f.i, 1, 1, DP_KEYS.length).setValues([dpRow_(DP_KEYS, it, by)]);
    dpLog_(by, '수정', dpDesc_(old) + ' → ' + dpDesc_(it));
  } else if (b.act === 'del') {
    const f = dpFind_(sa, b.id); if (!f) throw Error('없는 DP예요 · 새로고침해 주세요');
    dpLog_(by, '삭제', dpDesc_(dpObj_(DP_KEYS, f.r))); sa.deleteRow(f.i);
  } else if (b.act === 'out') {
    const f = dpFind_(sa, b.id); if (!f) throw Error('없는 DP예요 · 새로고침해 주세요');
    const o = dpObj_(DP_KEYS, f.r), q = Math.min(o.qty, Math.max(1, Math.round(Number(b.qty) || 1)));
    const rec = {id: s_(b.oid, 30) || 'o' + Date.now().toString(36), date: date_(b.date), pid: o.pid, name: o.name, color: o.color, size: o.size, qty: q, status: s_(b.status || 'wait', 10), from: s_(b.from, 40), doneDate: b.status === 'done' ? date_(b.date) : ''};
    so.appendRow(dpRow_(DO_KEYS, rec, by));
    if (q >= o.qty) sa.deleteRow(f.i); else sa.getRange(f.i, 8, 1, 4).setValues([[o.qty - q, o.tag, s_(by, 20), new Date().toISOString()]]);
    dpLog_(by, 'DP 제외', dpDesc_(rec) + ' · ' + rec.status);
  } else if (b.act === 'ostat') {
    const f = dpFind_(so, b.id); if (!f) throw Error('없는 기록이에요');
    const o = dpObj_(DO_KEYS, f.r); o.status = s_(b.status, 10); if (o.status === 'done' && !o.doneDate) o.doneDate = date_(b.date);
    so.getRange(f.i, 1, 1, DO_KEYS.length).setValues([dpRow_(DO_KEYS, o, by)]); dpLog_(by, '반품 상태', dpDesc_(o) + ' → ' + o.status);
  } else if (b.act === 'odel') {
    const f = dpFind_(so, b.id); if (!f) throw Error('없는 기록이에요');
    dpLog_(by, '제외 기록 삭제', dpDesc_(dpObj_(DO_KEYS, f.r))); so.deleteRow(f.i);
  } else throw Error('알 수 없는 요청');
  return b.lite ? {ok: true} : dpAll_();
}

/* ── 입고 체크 (12/22): 직원이 박스 바코드를 찍어 발주 엑셀과 비교. 스크립트 속성 IB_<id> = gzip JSON {id,title,date,by,at,order:[[바코드,수량,상품명,규격]],scan:{바코드:수량},done} · 60일 보관 ── */
function ibGet_(id) {
  const v = P.getProperty('IB_' + id); if (!v) return null;
  return JSON.parse(Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(v), 'application/x-gzip')).getDataAsString('UTF-8'));
}
function ibPut_(o) {
  const v = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(o), 'application/json')).getBytes());
  if (v.length > 9000) throw Error('목록이 너무 길어요. 발주 엑셀을 나눠서 올려 주세요');
  P.setProperty('IB_' + o.id, v);
}
function ibOrder_(a) {
  return (a || []).slice(0, 400).map(function (r) { return [s_(r[0], 20).replace(/[^0-9A-Za-z-]/g, ''), Math.max(0, Math.min(9999, Math.round(Number(r[1]) || 0))), s_(r[2], 30), s_(r[3], 20)]; }).filter(function (r) { return r[0] && r[1]; });
}
function inbAll_() {
  const today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'), old = Utilities.formatDate(new Date(Date.now() - 60 * 864e5), 'Asia/Seoul', 'yyyy-MM-dd'), list = [];
  P.getKeys().filter(function (k) { return k.indexOf('IB_') === 0; }).forEach(function (k) {
    try { const o = ibGet_(k.slice(3)); if (!o || o.date < old) P.deleteProperty(k); else list.push(o); } catch (e) {}
  });
  list.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
  return {ok: true, list: list, today: today};
}
function saveInb_(b) {
  const id = String(b.id || ''), now = new Date().toISOString(), by = s_(b.by, 20);
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) throw Error('항목 오류');
  if (b.op === 'new') {
    if (P.getProperty('IB_' + id)) return {ok: true, item: ibGet_(id)};
    const o = {id: id, title: s_(b.title, 40), date: Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'), by: by, at: now, order: ibOrder_(b.order), oname: s_(b.oname, 60), scan: {}, done: null};
    ibPut_(o); return {ok: true, item: o};
  }
  const o = ibGet_(id); if (!o) throw Error('없는 입고 체크예요 (지워졌을 수 있어요)');
  if (b.op === 'del') { P.deleteProperty('IB_' + id); return {ok: true, del: id}; }
  if (b.op === 'scan') {
    Object.keys(b.d || {}).slice(0, 300).forEach(function (k) {
      const bc = s_(k, 20).replace(/[^0-9A-Za-z-]/g, ''); if (!bc) return;
      const n = (o.scan[bc] || 0) + Math.round(Number(b.d[k]) || 0);
      if (n > 0) o.scan[bc] = Math.min(9999, n); else delete o.scan[bc];
    });
    if (b.names) Object.keys(b.names).slice(0, 50).forEach(function (k) { if (o.scan[k] && !o.order.some(function (r) { return r[0] === k; })) { o.xn = o.xn || {}; o.xn[k] = s_(b.names[k], 40); } });
  }
  else if (b.op === 'order') { o.order = ibOrder_(b.order); o.oname = s_(b.oname, 60); }
  else if (b.op === 'title') o.title = s_(b.title, 40);
  else if (b.op === 'done') o.done = {by: by, at: now};
  else if (b.op === 'undone') o.done = null;
  else if (b.op === 'reset') o.scan = {};
  else throw Error('동작 오류');
  o.at = now; o.last = by;
  ibPut_(o); return {ok: true, item: o};
}

/* ── 네이버 예약 메일 (12/17) — 이 계정 Gmail의 [네이버 예약] 메일을 읽어 예약 목록으로 (확정·취소, 예약번호 기준 최신 상태) ── */
function naver_() {
  const cache = CacheService.getScriptCache(), hit = cache.get('NAVER_B');
  if (hit) return JSON.parse(hit);
  // 이미 읽은 메일은 다시 안 읽음 (NAVER_P: {메일id: 파싱 결과}) → 새 메일만 본문 읽기
  const props = PropertiesService.getScriptProperties();
  let seen = {}; try { seen = JSON.parse(props.getProperty('NAVER_P') || '{}'); } catch (e) {}
  const msgs = [], keep = {};
  GmailApp.search('subject:"[네이버 예약]" newer_than:60d', 0, 100).forEach(function (th) {
    th.getMessages().forEach(function (m) {
      const id = m.getId();
      if (!seen[id]) seen[id] = {r: naverParse_(m.getSubject(), m.getPlainBody() || ''), d: m.getDate().getTime()};
      keep[id] = seen[id]; msgs.push(keep[id]);
    });
  });
  try { props.setProperty('NAVER_P', JSON.stringify(keep)); } catch (e) {}
  msgs.sort(function (a, b) { return a.d - b.d; });
  const map = {};
  msgs.forEach(function (m) {
    const r = m.r;
    if (!r) return;
    const old = map[r.no] || {};
    map[r.no] = {no: r.no, who: r.who || old.who || '', date: r.date || old.date || '', time: r.time || old.time || '', prod: r.prod || old.prod || '', req: r.req != null ? r.req : (old.req || ''), st: r.st, at: new Date(m.d).toISOString()};
  });
  const from = Utilities.formatDate(new Date(Date.now() - 30 * 864e5), 'Asia/Seoul', 'yyyy-MM-dd');
  const list = Object.keys(map).map(function (k) { return map[k]; }).filter(function (x) { return x.date && x.date >= from; });
  list.sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); });
  const res = {ok: true, list: list, at: new Date().toISOString()};
  cache.put('NAVER_B', JSON.stringify(res), 300);
  return res;
}
function naverParse_(subj, body) {
  const t = String(body).replace(/\r/g, '').replace(/[ \t\u00a0]+/g, ' ');
  const no = (t.match(/예약번호\s*(\d{6,})/) || [])[1];
  if (!no) return null;
  const val = function (lb) { const m = t.match(new RegExp(lb + '\\s*\\n?\\s*([^\\n]*)')); return m ? m[1].trim() : ''; };
  let who = val('예약자명').replace(/\s*님$/, '');
  const w = t.match(/이용일시\s*(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?\s*(?:\([^)]*\))?\s*(오전|오후)?\s*(\d{1,2}):(\d{2})/);
  let date = '', time = '';
  if (w) {
    let h = +w[5]; if (w[4] === '오후' && h < 12) h += 12; if (w[4] === '오전' && h === 12) h = 0;
    date = w[1] + '-' + ('0' + w[2]).slice(-2) + '-' + ('0' + w[3]).slice(-2);
    time = ('0' + h).slice(-2) + ':' + w[6];
  }
  const req = val('요청사항');
  return {no: no, who: who, date: date, time: time, prod: val('예약상품'), req: req === '-' ? '' : req, st: /취소/.test(subj) ? 'cancel' : 'ok'};
}
function testNaver() {   // 처음 한 번 실행 → Gmail 권한 허용. 실행 로그에 읽은 예약 목록이 나옴
  CacheService.getScriptCache().remove('NAVER_B');
  Logger.log(JSON.stringify(naver_().list, null, 1));
}

/* ── 체험단 방문 명단 (본사 공유 시트 읽기 전용) ── */
function visits_(sid) {
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(sid)) throw Error('시트 주소 오류');
  const cache = CacheService.getScriptCache(), ck = 'VIS_' + sid, hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  const out = [];
  let found = 0;
  SpreadsheetApp.openById(sid).getSheets().forEach(function (sh) {   // 12/10: 탭마다(매장 방문형 · 컨설팅형) 다 읽음
    const v = sh.getDataRange().getValues();
    let hr = -1; for (let i = 0; i < Math.min(v.length, 10); i++) if (v[i].some(function (c) { return String(c).replace(/\s/g, '') === '방문일자'; })) { hr = i; break; }
    if (hr < 0) return;
    found++;
    visitRows_(v, hr, /컨설팅/.test(sh.getName()) ? '컨설팅' : '', out);
  });
  if (!found) throw Error('명단 형식을 못 찾았어요');
  out.sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); });
  const res = {ok: true, visits: out, at: new Date().toISOString()};
  cache.put(ck, JSON.stringify(res), 300);
  return res;
}
function visitRows_(v, hr, tabMode, out) {
  const H = v[hr].map(function (c) { return String(c).replace(/\s/g, ''); });
  const col = function (name) { return H.indexOf(name); };
  const C = {date: col('방문일자'), time: col('방문시간'), name: col('이름'), plat: col('플랫폼'), ch: col('채널'), mode: col('진행방식'), handle: col('활동명'), gift: col('지급품목'), opt: col('옵션'), n: col('수량'), size: col('기존사이즈'), ko: col('한국어가능여부'), note: col('비고')};
  const g = function (r, k) { return C[k] < 0 ? '' : r[C[k]]; };
  const now = new Date(), y = now.getFullYear(), m0 = now.getMonth() + 1, start = out.length;
  let lastD = '', lastT = '';   // 12/3: 날짜·시간 칸이 병합돼 첫 줄에만 있는 경우 → 위 줄 날짜·시간을 이어서 씀
  v.slice(hr + 1).forEach(function (r) {
    let d = g(r, 'date'), t = g(r, 'time'), ds = '';
    const str = function (k) { return String(g(r, k) == null ? '' : g(r, k)).trim(); };
    if (d instanceof Date) ds = Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd');
    else if (/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/.test(String(d))) { const q = String(d).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/); ds = q[1] + '-' + ('0' + q[2]).slice(-2) + '-' + ('0' + q[3]).slice(-2); }
    else { const mm = String(d).match(/(\d{1,2})\s*[\/.월-]\s*(\d{1,2})/); if (mm) { const mo = +mm[1], yy = mo < m0 - 3 ? y + 1 : y; ds = yy + '-' + ('0' + mo).slice(-2) + '-' + ('0' + mm[2]).slice(-2); } }
    let ts = t instanceof Date ? Utilities.formatDate(t, 'Asia/Seoul', 'HH:mm') : String(t || '').trim();
    const tm = ts.match(/^(\d{1,2}):(\d{2})/); if (tm) ts = ('0' + tm[1]).slice(-2) + ':' + tm[2];
    if (ds) { lastD = ds; lastT = ''; }
    else if (String(d || '').trim() === '' && lastD && ((str('name') && str('name') !== '-') || (str('handle') && str('handle') !== '-') || ts)) ds = lastD;   // '-'만 있는 빈 줄은 방문 아님
    if (!ds) {   // 날짜·이름·시간 다 비고 지급 품목만 있는 줄 = 바로 위 방문의 추가 품목
      const pv = out.length > start ? out[out.length - 1] : null, gx = [str('gift'), str('opt'), str('n') && str('n') !== '-' ? str('n') + '개' : ''].filter(function (x) { return x && x !== '-'; }).join(' ');
      if (pv && lastD && String(d || '').trim() === '' && str('gift') && str('gift') !== '-') pv.gift = pv.gift ? pv.gift + ', ' + gx : gx;
      return;
    }
    if (ts) lastT = ts; else ts = lastT;
    out.push({date: ds, time: ts, name: str('name') === '-' ? '' : str('name'), handle: str('handle'), plat: str('plat'), ch: str('ch'), mode: [tabMode, str('mode')].filter(Boolean).join(' · '),
      gift: [str('gift'), str('opt'), str('n') && str('n') !== '-' ? str('n') + '개' : ''].filter(function (x) { return x && x !== '-' && x.toUpperCase() !== 'X'; }).join(' '),
      size: str('size') === '-' ? '' : str('size'), ko: str('ko'), note: str('note')});
  });
}

/* ── 다울포스 파트너 API (조회 전용) ──
   스크립트 속성: DAOL_ID(clientId) · DAOL_SECRET(clientSecret) · SALES_KEY(매출 조회 비밀번호, 관리자만 앎)
   앱으로 보내는 것: 재고 수량 · 입고 수량 · 판매 수량(TOP) · 상품명/규격 / 매출 금액은 SALES_KEY 맞을 때만 / 매입 단가는 절대 안 보냄 */
const DAOL = 'https://partner-api.daoldata.com';
const CC_ = () => CacheService.getScriptCache();
function bigPut_(key, obj, sec) {
  const s = JSON.stringify(obj), n = Math.ceil(s.length / 90000), m = {};
  for (let i = 0; i < n; i++) m[key + '_' + i] = s.slice(i * 90000, (i + 1) * 90000);
  m[key + '_n'] = String(n);
  try { CC_().putAll(m, sec); } catch (e) {}
}
function bigGet_(key) {
  const n = +(CC_().get(key + '_n') || 0); if (!n) return null;
  const ks = []; for (let i = 0; i < n; i++) ks.push(key + '_' + i);
  const g = CC_().getAll(ks); let s = '';
  for (let i = 0; i < n; i++) { if (g[ks[i]] == null) return null; s += g[ks[i]]; }
  try { return JSON.parse(s); } catch (e) { return null; }
}
function daolToken_(force) {
  if (!force) { const t = CC_().get('DAOL_TK'); if (t) return t; }
  const id = P.getProperty('DAOL_ID'), sec = P.getProperty('DAOL_SECRET');
  if (!id || !sec) throw Error('NO_DAOL_KEY');
  const r = UrlFetchApp.fetch(DAOL + '/v1/token', {method: 'post', headers: {Authorization: 'Basic ' + Utilities.base64Encode(id + ':' + sec)}, muteHttpExceptions: true});
  if (r.getResponseCode() !== 200) throw Error('다울포스 인증 실패 (' + r.getResponseCode() + ')');
  const j = JSON.parse(r.getContentText());
  CC_().put('DAOL_TK', j.access_token, Math.max(60, Math.min(21600, (+j.expires_in || 3600) - 120)));
  return j.access_token;
}
function daolUrl_(path, q) {
  const ks = Object.keys(q || {}).filter(function (k) { return q[k] != null && q[k] !== ''; });
  return DAOL + path + (ks.length ? '?' + ks.map(function (k) { return k + '=' + encodeURIComponent(q[k]); }).join('&') : '');
}
function daol_(path, q) {
  let force = false;
  for (let i = 0; i < 4; i++) {
    const r = UrlFetchApp.fetch(daolUrl_(path, q), {headers: {Authorization: 'Bearer ' + daolToken_(force)}, muteHttpExceptions: true}), c = r.getResponseCode();
    if (c === 200) return JSON.parse(r.getContentText());
    if (c === 401) { force = true; continue; }
    if (c === 429) { Utilities.sleep(Math.min(8000, (+(r.getHeaders()['Retry-After'] || 2)) * 1000)); continue; }
    throw Error('다울포스 오류 ' + c + ' ' + r.getContentText().slice(0, 120));
  }
  throw Error('다울포스 응답 지연 (잠시 후 다시)');
}
function daolMany_(paths) {   // 여러 건 동시에 (영수증 상세)
  const out = new Array(paths.length); let todo = paths.map(function (p, i) { return i; }), force = false;
  for (let round = 0; round < 4 && todo.length; round++) {
    const tk = daolToken_(force); force = false;
    const rs = UrlFetchApp.fetchAll(todo.map(function (i) { return {url: DAOL + paths[i], headers: {Authorization: 'Bearer ' + tk}, muteHttpExceptions: true}; }));
    const next = []; let wait = 0;
    rs.forEach(function (r, k) { const i = todo[k], c = r.getResponseCode();
      if (c === 200) out[i] = JSON.parse(r.getContentText());
      else if (c === 404 || c === 409) out[i] = null;
      else if (c === 401) { force = true; next.push(i); }
      else if (c === 429) { wait = Math.max(wait, +(r.getHeaders()['Retry-After'] || 2)); next.push(i); }
      else throw Error('다울포스 오류 ' + c); });
    todo = next; if (wait) Utilities.sleep(Math.min(10000, wait * 1000));
  }
  if (todo.length) throw Error('다울포스 조회 한도 — 잠시 후 다시');
  return out;
}
const dnum_ = v => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isNaN(n) ? 0 : n; };
const kdate_ = d => Utilities.formatDate(d || new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
function kshift_(ymd, n) { const d = new Date(ymd + 'T12:00:00+09:00'); d.setDate(d.getDate() + n); return kdate_(d); }
function daolProducts_() {   // 바코드 → [상품명, 규격, 판매단가(소비자가)] — 12/13 판매단가 추가 (원가 칸은 API에 없음)
  const hit = bigGet_('DAOL_PR2'); if (hit) return hit;
  const j = daol_('/v1/products'), m = {};
  (j.items || []).forEach(function (p) { if (p.barcode) m[p.barcode] = [s_(p.name, 80), s_(p.spec, 40), Math.round(dnum_(p.salePrice))]; });
  bigPut_('DAOL_PR2', m, 3600); return m;
}
function posPrice_() {   // 바코드 → 판매단가(소비자가). 0원·비활성 상품 제외
  const pr = daolProducts_(), p = {};
  Object.keys(pr).forEach(function (b) { if (pr[b][2] > 0) p[b] = pr[b][2]; });
  return {ok: true, p: p};
}
function posInv_() {
  const hit = bigGet_('DAOL_INV'); if (hit) return hit;
  const j = daol_('/v1/inventory'), pr = daolProducts_(), items = [];
  (j.items || []).forEach(function (x) { if (!x.barcode || x.amount == null) return; const n = pr[x.barcode] || ['', '']; items.push([x.barcode, x.amount, n[0], n[1]]); });
  const o = {ok: true, asof: j.asOf || new Date().toISOString(), items: items};
  bigPut_('DAOL_INV', o, 90); return o;
}
function posIn_(days) {   // 최근 입고 (매입 전표) — 단가·금액은 버림
  days = Math.max(1, Math.min(31, +days || 7));
  const ck = 'DAOL_IN_' + days, hit = bigGet_(ck); if (hit) return hit;
  const to = kdate_(), from = kshift_(to, -(days - 1)), pr = daolProducts_();
  const j = daol_('/v1/purchases', {from: from, to: to});
  const list = (j.items || []).map(function (st) { return {id: st.id, date: s_(st.purchaseDate, 10), refund: st.refundFlag === 1,
    lines: (st.lines || []).filter(function (l) { return l.barcode; }).map(function (l) { const n = pr[l.barcode] || ['', '']; return [l.barcode, dnum_(l.quantity) + dnum_(l.extraQuantity), n[0], n[1]]; })}; })
    .filter(function (x) { return x.lines.length; }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
  const o = {ok: true, from: from, to: to, list: list};
  bigPut_(ck, o, 300); return o;
}
function posDay_(date) {   // 하루 판매 집계 (지난 날은 스크립트 속성에 저장해 두고 다시 안 부름)
  const today = kdate_();
  if (date > today) return {q: {}, n: 0, net: 0, gross: 0, rn: 0, rf: 0, pay: {}};
  if (date < today) { const s = P.getProperty('PS_' + date); if (s) return JSON.parse(s); }
  else { const h = bigGet_('DAOL_TD'); if (h && h.date === date) return h.d; }
  let rc = [], cur = null;
  for (let i = 0; i < 30; i++) {
    const j = cur ? daol_('/v1/receipts', {cursor: cur, limit: 200}) : daol_('/v1/receipts', {from: date, to: date, limit: 200});
    rc = rc.concat(j.items || []); cur = j.nextCursor; if (!cur) break;
  }
  const d = {q: {}, n: 0, net: 0, gross: 0, rn: 0, rf: 0, pay: {}};
  const PAY = {card: '카드', cashIncludingCashReceipt: '현금', pay: '간편결제', bank: '계좌이체', points: '포인트', voucher: '상품권', externalPayment: '외부승인', employeePayment: '사내소비', credit: '외상', localCurrency: '지역화폐', onnuri: '온누리'};
  rc.forEach(function (r) {
    const rf = r.refundFlag === 1;
    if (rf) { d.rn++; d.rf += dnum_(r.net); } else d.n++;
    d.net += dnum_(r.net); d.gross += dnum_(r.gross);
    Object.keys(PAY).forEach(function (k) { const v = dnum_(r[k]); if (v) d.pay[PAY[k]] = (d.pay[PAY[k]] || 0) + v; });
  });
  // 상품별 수량: 영수증 상세 (영수증마다 6시간 캐시)
  const ids = rc.map(function (r) { return r.id; }), keys = ids.map(function (id) { return 'RL_' + id; });
  const got = keys.length ? CC_().getAll(keys) : {}, need = ids.filter(function (id) { return got['RL_' + id] == null; });
  const fetched = need.length ? daolMany_(need.map(function (id) { return '/v1/receipts/' + id; })) : [], put = {};
  need.forEach(function (id, i) { const it = fetched[i] && fetched[i].item, ls = {};
    if (it) (it.lines || []).forEach(function (l) { if (!l.barcode) return; let q = dnum_(l.quantity); if (it.refundFlag === 1 && q > 0) q = -q; ls[l.barcode] = (ls[l.barcode] || 0) + q; });
    got['RL_' + id] = JSON.stringify(ls); put['RL_' + id] = got['RL_' + id]; });
  try { if (Object.keys(put).length) CC_().putAll(put, 21600); } catch (e) {}
  ids.forEach(function (id) { const ls = JSON.parse(got['RL_' + id] || '{}'); Object.keys(ls).forEach(function (b) { d.q[b] = (d.q[b] || 0) + ls[b]; }); });
  Object.keys(d.q).forEach(function (b) { if (!d.q[b]) delete d.q[b]; });
  if (date < today) { let s = JSON.stringify(d); if (s.length > 8500) { const top = Object.keys(d.q).sort(function (a, b) { return d.q[b] - d.q[a]; }).slice(0, 250), q = {}; top.forEach(function (b) { q[b] = d.q[b]; }); d.q = q; s = JSON.stringify(d); } try { P.setProperty('PS_' + date, s); } catch (e) {} }
  else bigPut_('DAOL_TD', {date: date, d: d}, 180);
  return d;
}
function posRange_(q) {   // 한 번에 최대 5일씩 새로 집계 → 남으면 pending (앱이 다시 부름)
  const to = q.to ? date_(q.to) : kdate_(), from = q.from ? date_(q.from) : to;
  if (from > to || kshift_(from, 40) < to) throw Error('기간 오류 (최대 40일)');
  const days = [], out = [], t0 = Date.now(); let pend = 0;
  for (let d = from; d <= to; d = kshift_(d, 1)) days.push(d);
  days.forEach(function (d) {
    const ready = d === kdate_() || P.getProperty('PS_' + d) || Date.now() - t0 < 20000;
    if (!ready) { pend++; return; }
    out.push({date: d, d: posDay_(d)});
  });
  return {from: from, to: to, days: out, pending: pend};
}
function pos_(q) {
  const k = String(q.pos);
  try {
    if (k === 'inv') return posInv_();
    if (k === 'price') return posPrice_();
    if (k === 'in') return posIn_(q.days);
    if (k === 'mv') return posMv_(q);
    if (k === 'top' || k === 'sales') {
      if (k === 'sales') { const key = P.getProperty('SALES_KEY'); if (!key) throw Error('NO_SALES_KEY'); if (String(q.key || '') !== key) throw Error('BAD_SALES_KEY'); }
      const r = posRange_(q), pr = daolProducts_(), tot = {};
      r.days.forEach(function (x) { Object.keys(x.d.q).forEach(function (b) { tot[b] = (tot[b] || 0) + x.d.q[b]; }); });
      const items = Object.keys(tot).filter(function (b) { return tot[b] > 0; }).sort(function (a, b) { return tot[b] - tot[a]; }).slice(0, 300)
        .map(function (b) { const n = pr[b] || ['', '']; return [b, tot[b], n[0], n[1]]; });
      const o = {ok: true, from: r.from, to: r.to, pending: r.pending, items: items};
      if (k === 'sales') o.days = r.days.map(function (x) { return {date: x.date, n: x.d.n, net: x.d.net, gross: x.d.gross, rn: x.d.rn, rf: x.d.rf, pay: x.d.pay}; });
      return o;
    }
    throw Error('요청 오류');
  } catch (e) {
    const m = String(e.message || e);
    return {ok: false, error: m, code: /^(NO_DAOL_KEY|NO_SALES_KEY|BAD_SALES_KEY)$/.test(m) ? m : ''};
  }
}

function posMv_(q) {   // 바코드 여러 개의 재고 변동 내역 (판매·입고·조정 시각) — 수량 상이 신고 이후 변화 계산용
  const from = date_(q.from), to = kdate_(), bs = String(q.bs || '').split(',').filter(function (b) { return /^\d{6,20}$/.test(b); }).slice(0, 150);
  if (kshift_(from, 60) < to) throw Error('기간 오류 (최대 60일)');
  const ck = 'DAOL_MV_' + from + '_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, bs.join(','))), hit = bigGet_(ck); if (hit) return hit;
  const res = daolMany_(bs.map(function (b) { return '/v1/stock-movements?barcode=' + encodeURIComponent(b) + '&from=' + from + '&to=' + to; })), out = {};
  bs.forEach(function (b, i) { const j = res[i]; out[b] = ((j && j.items) || []).map(function (m) { return [String(m.occurredAt || ''), m.type, m.quantityChange == null ? null : dnum_(m.quantityChange)]; }); });
  const o = {ok: true, from: from, mv: out}; bigPut_(ck, o, 300); return o;
}
/* 연결 테스트: Apps Script 편집기에서 이 함수를 선택하고 ▶ 실행 → 아래 '실행 로그'에 결과 */
function testDaol() {
  const inv = posInv_(); Logger.log('현재고 ' + inv.items.length + '개 상품 · 예: ' + JSON.stringify(inv.items.slice(0, 3)));
  const inn = posIn_(7); Logger.log('최근 7일 입고 전표 ' + inn.list.length + '건');
  const td = posDay_(kdate_()); Logger.log('오늘 영수증 ' + td.n + '건 · 판매 상품 ' + Object.keys(td.q).length + '종');
}
function testDaolPrice() {   // 12/13 가격 칸 이름 확인용 — 실행 로그를 캡처해서 Claude에게 (값은 앞 2개 상품만, 앱으로는 안 보냄)
  const j = daol_('/v1/products'), it = (j.items || []).filter(function (p) { return p.barcode; }).slice(0, 2);
  Logger.log('상품 칸 이름: ' + Object.keys(it[0] || {}).join(', '));
  it.forEach(function (p) { Logger.log(JSON.stringify(p)); });
}
