/**
 * 數理閱卷室 · 學校 Google Drive / Google Sheets 統計紀錄與帳戶備份腳本 (v3)
 *
 * 支援：
 * - 作答明細（含三級掌握程度：完全正確／部分正確／需要跟進）
 * - 全班錯題統計（自動公式彙總）
 * - 帳戶備份（含管理員、老師、學生及建立者欄位 createdBy）
 */

const SECRET_TOKEN = '';
const ARCHIVE_FOLDER_ID = '';

const SHEET_RECORDS = '作答明細';
const SHEET_SUMMARY = '全班錯題統計';
const SHEET_USERS = '學生帳戶備份';

const RECORD_HEADERS = [
  '紀錄ID',
  '提交時間',
  '班別',
  '學號',
  '學生姓名',
  '年級/課題',
  '題目名稱',
  '練習輪次',
  '評改方式',
  '得分',
  '滿分',
  '得分率(%)',
  '錯因標籤',
  '錯處診斷',
  '下步重點',
  '題目摘要',
  '手寫圖連結',
  '登入帳號',
  '掌握程度'
];

const USER_HEADERS = [
  '用戶ID',
  '角色',
  '登入帳號',
  '班別',
  '學號',
  '姓名',
  '密碼雜湊',
  '狀態',
  '建立時間',
  '建立者'
];

function ensureSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  let recSheet = ss.getSheetByName(SHEET_RECORDS);
  if (!recSheet) {
    recSheet = ss.insertSheet(SHEET_RECORDS);
    recSheet.appendRow(RECORD_HEADERS);
    recSheet.setFrozenRows(1);
    recSheet.getRange(1, 1, 1, RECORD_HEADERS.length)
      .setFontWeight('bold')
      .setBackground('#1e40af')
      .setFontColor('#ffffff');
  } else if (recSheet.getLastRow() === 0) {
    recSheet.appendRow(RECORD_HEADERS);
    recSheet.setFrozenRows(1);
  }

  let sumSheet = ss.getSheetByName(SHEET_SUMMARY);
  if (!sumSheet) {
    sumSheet = ss.insertSheet(SHEET_SUMMARY);
    setupSummarySheet(sumSheet);
  }

  let userSheet = ss.getSheetByName(SHEET_USERS);
  if (!userSheet) {
    userSheet = ss.insertSheet(SHEET_USERS);
    userSheet.appendRow(USER_HEADERS);
    userSheet.setFrozenRows(1);
    userSheet.getRange(1, 1, 1, USER_HEADERS.length)
      .setFontWeight('bold')
      .setBackground('#17202a')
      .setFontColor('#ffffff');
  }

  return { ss, recSheet, sumSheet, userSheet };
}

function setupSummarySheet(sheet) {
  sheet.clear();
  sheet.getRange('A1').setValue('中學數學（必修部分）全班改卷與錯題統計總覽').setFontSize(14).setFontWeight('bold');
  sheet.getRange('A3:B8').setValues([
    ['總提交作答次數', `=COUNTA('${SHEET_RECORDS}'!A2:A)`],
    ['全班平均得分率 (%)', `=IFERROR(ROUND(AVERAGE('${SHEET_RECORDS}'!L2:L), 1), 0)`],
    ['完全正確（滿分）次數', `=COUNTIF('${SHEET_RECORDS}'!L2:L, "=100")`],
    ['部分正確（50%–99%）次數', `=COUNTIFS('${SHEET_RECORDS}'!L2:L, ">=50", '${SHEET_RECORDS}'!L2:L, "<100")`],
    ['需要跟進（<50%）次數', `=COUNTIF('${SHEET_RECORDS}'!L2:L, "<50")`],
    ['AI 批改次數', `=COUNTIF('${SHEET_RECORDS}'!I2:I, "*AI*")`]
  ]);
  sheet.getRange('A3:A8').setFontWeight('bold').setBackground('#f1eee7');

  sheet.getRange('A10').setValue('各課題得分表現（自動彙總）').setFontSize(12).setFontWeight('bold');
  sheet.getRange('A11').setFormula(
    `=IFERROR(QUERY('${SHEET_RECORDS}'!A2:L, "select F, count(A), round(avg(L),1), sum(J), sum(K) where F is not null group by F order by avg(L) asc label F '課題', count(A) '作答次數', round(avg(L),1) '平均得分率(%)', sum(J) '總得分', sum(K) '總滿分'", 0), "暫無資料")`
  );

  sheet.getRange('A25').setValue('各班別得分表現（自動彙總）').setFontSize(12).setFontWeight('bold');
  sheet.getRange('A26').setFormula(
    `=IFERROR(QUERY('${SHEET_RECORDS}'!A2:L, "select C, count(A), round(avg(L),1) where C is not null group by C order by C asc label C '班別', count(A) '作答次數', round(avg(L),1) '平均得分率(%)'", 0), "暫無資料")`
  );
  sheet.autoResizeColumns(1, 6);
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return jsonOut({ ok: true, service: 'HK Secondary Math AI Grader - School Google Drive Sync v3' });
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const payload = JSON.parse(raw);

    if (SECRET_TOKEN && String(payload.secret || '') !== SECRET_TOKEN) {
      return jsonOut({ ok: false, error: '同步密鑰（Secret Token）不符，請檢查設定。' });
    }

    const { ss, recSheet, userSheet } = ensureSheets();

    if (payload.action === 'ping') {
      return jsonOut({
        ok: true,
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        existingRows: Math.max(0, recSheet.getLastRow() - 1),
        existingUsers: Math.max(0, userSheet.getLastRow() - 1)
      });
    }

    if (payload.action === 'save_users') {
      const users = Array.isArray(payload.users) ? payload.users : [];
      userSheet.clear();
      userSheet.appendRow(USER_HEADERS);
      userSheet.setFrozenRows(1);
      userSheet.getRange(1, 1, 1, USER_HEADERS.length)
        .setFontWeight('bold')
        .setBackground('#17202a')
        .setFontColor('#ffffff');

      if (users.length > 0) {
        const rows = users.map(u => [
          String(u.id || ''),
          String(u.role || 'student'),
          String(u.username || ''),
          String(u.className || ''),
          String(u.studentNo || ''),
          String(u.studentName || ''),
          String(u.passwordHash || ''),
          u.active === false ? 'disabled' : 'active',
          String(u.createdAt || ''),
          String(u.createdBy || '')
        ]);
        userSheet.getRange(2, 1, rows.length, USER_HEADERS.length).setValues(rows);
      }
      return jsonOut({ ok: true, savedUsers: users.length, spreadsheetName: ss.getName() });
    }

    if (payload.action === 'load_state') {
      const users = [];
      const uLast = userSheet.getLastRow();
      if (uLast > 1) {
        const uCols = Math.min(userSheet.getLastColumn(), USER_HEADERS.length);
        const vals = userSheet.getRange(2, 1, uLast - 1, uCols).getValues();
        vals.forEach(r => {
          if (!r[2]) return;
          users.push({
            id: String(r[0]),
            role: String(r[1] || 'student'),
            username: String(r[2]),
            className: String(r[3] || ''),
            studentNo: String(r[4] || ''),
            studentName: String(r[5] || ''),
            passwordHash: String(r[6] || ''),
            active: String(r[7] || 'active') !== 'disabled',
            createdAt: String(r[8] || ''),
            createdBy: uCols >= 10 ? String(r[9] || '') : ''
          });
        });
      }

      const records = [];
      const rLast = recSheet.getLastRow();
      if (rLast > 1) {
        const maxCols = Math.min(recSheet.getLastColumn(), RECORD_HEADERS.length);
        const startRow = Math.max(2, rLast - 499);
        const vals = recSheet.getRange(startRow, 1, rLast - startRow + 1, maxCols).getValues();
        for (let i = vals.length - 1; i >= 0; i--) {
          const r = vals[i];
          if (!r[0]) continue;
          const pct = Number(r[11] || 0);
          records.push({
            id: String(r[0]),
            createdAt: r[1] instanceof Date ? r[1].toISOString() : String(r[1] || ''),
            className: String(r[2] || '未填班別'),
            studentNo: String(r[3] || ''),
            studentName: String(r[4] || '匿名學生'),
            topicName: String(r[5] || ''),
            questionTitle: String(r[6] || ''),
            roundLabel: String(r[7] || '原題'),
            gradingMethod: String(r[8] || 'AI 改卷'),
            scoreEarned: Number(r[9] || 0),
            maxMarks: Number(r[10] || 5),
            percentage: pct,
            errorTags: String(r[12] || '').split('、').filter(Boolean),
            errorDiagnosis: String(r[13] || ''),
            nextPracticeFocus: String(r[14] || ''),
            questionSnippet: String(r[15] || ''),
            username: maxCols >= 18 ? String(r[17] || '') : '',
            masteryLabel: maxCols >= 19 && r[18] ? String(r[18]) : (pct >= 100 ? '完全正確' : pct >= 50 ? '部分正確' : '需要跟進'),
            syncedToDrive: true
          });
        }
      }

      return jsonOut({ ok: true, users, records, spreadsheetName: ss.getName() });
    }

    const incoming = Array.isArray(payload.records)
      ? payload.records
      : (payload.record ? [payload.record] : []);

    if (incoming.length === 0) {
      return jsonOut({ ok: false, error: '沒有可寫入的紀錄資料。' });
    }

    const lastRow = recSheet.getLastRow();
    const existingIds = new Set();
    if (lastRow > 1) {
      const idValues = recSheet.getRange(2, 1, lastRow - 1, 1).getValues();
      idValues.forEach(r => { if (r[0]) existingIds.add(String(r[0])); });
    }

    let appended = 0;
    const rowsToAdd = [];
    for (const rec of incoming) {
      const recId = String(rec.id || `rec-${Date.now()}-${appended}`);
      if (existingIds.has(recId)) continue;
      existingIds.add(recId);

      const pct = Number(rec.percentage ?? 0);
      const mastery = rec.masteryLabel || (pct >= 100 ? '完全正確' : pct >= 50 ? '部分正確' : '需要跟進');
      rowsToAdd.push([
        recId,
        rec.createdAt || new Date().toISOString(),
        rec.className || '未填班別',
        rec.studentNo || '',
        rec.studentName || '匿名學生',
        rec.topicName || '中學數學（必修部分）',
        rec.questionTitle || '',
        rec.roundLabel || '原題',
        rec.gradingMethod || 'AI 改卷',
        Number(rec.scoreEarned ?? 0),
        Number(rec.maxMarks ?? 5),
        pct,
        Array.isArray(rec.errorTags) ? rec.errorTags.join('、') : String(rec.errorTags || ''),
        rec.errorDiagnosis || '',
        rec.nextPracticeFocus || '',
        String(rec.questionSnippet || '').slice(0, 180),
        '',
        rec.username || '',
        mastery
      ]);
      appended++;
    }

    if (rowsToAdd.length > 0) {
      if (recSheet.getLastColumn() < RECORD_HEADERS.length) {
        recSheet.getRange(1, 18, 1, 2).setValues([['登入帳號', '掌握程度']])
          .setFontWeight('bold').setBackground('#1e40af').setFontColor('#ffffff');
      }
      recSheet.getRange(recSheet.getLastRow() + 1, 1, rowsToAdd.length, RECORD_HEADERS.length)
        .setValues(rowsToAdd);
    }

    return jsonOut({
      ok: true,
      appended,
      skippedDuplicates: incoming.length - appended,
      spreadsheetName: ss.getName(),
      spreadsheetUrl: ss.getUrl()
    });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}
