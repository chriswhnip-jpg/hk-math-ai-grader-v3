const STORAGE_TOKEN_KEY = 'hk_math_ai_grader_token_v3';
const STORAGE_HISTORY_PREFIX = 'hk_math_ai_grader_history_v3_';

// ================= APPLICATION STATE =================
const state = {
  token: localStorage.getItem(STORAGE_TOKEN_KEY) || '',
  user: null, // { id, role: 'admin'|'teacher'|'student', username, className, studentNo, studentName, createdBy }
  schoolName: '',
  aiReady: false,
  aiModel: '',
  hasGdriveWebhook: false,
  loginRole: 'student', // 'student' | 'staff'

  gradingTab: 'single', // 'single' | 'batch'
  activeFollowUpQuestion: null, // populated when doing an auto/manual follow-up similar question
  singleFiles: [], // [{ name, mimeType, size, dataUrl }]
  batchFiles: [],  // [{ name, mimeType, size, dataUrl }]
  lastFocusedInput: null,

  isGrading: false,
  isGenerating: false,
  serverStatus: null,
  history: [],
  historyFilter: 'all', // 'all' | 'followup' | 'partial' | 'full'
  historyTopic: 'all',
  historyDifficulty: 'all', // 'all' | 'easy' | 'medium' | 'hard'

  // Current batch or single report display state
  currentBatchItems: [], // [{ question, result, driveSynced }]
  activeBatchIndex: 0,

  // Practice chain (for follow-up retries)
  chain: [],
  activeChainIndex: -1,
  gasScriptCode: '',

  // Admin & Teacher managers
  teachersRoster: [],
  studentsRoster: [],
  lastBulkCreated: []
};

// ================= DOM REFERENCES =================
const $ = id => document.getElementById(id);

const els = {
  // Login
  loginScreen: $('login-screen'),
  appMain: $('app-main'),
  loginBrandTitle: $('login-brand-title'),
  headerBrandTitle: $('header-brand-title'),
  loginTabStudent: $('login-tab-student'),
  loginTabStaff: $('login-tab-staff'),
  loginUserLabel: $('login-user-label'),
  loginForm: $('login-form'),
  loginUsername: $('login-username'),
  loginPassword: $('login-password'),
  loginError: $('login-error'),
  btnLoginSubmit: $('btn-login-submit'),

  // Header & User bar
  btnOpenTeachers: $('btn-open-teachers'),
  btnOpenStudents: $('btn-open-students'),
  btnOpenAnalytics: $('btn-open-analytics'),
  btnOpenSettings: $('btn-open-settings'),
  aiStatusText: $('ai-status-text'),
  btnOpenHistory: $('btn-open-history'),
  historyCount: $('history-count'),
  btnOpenPassword: $('btn-open-password'),
  btnLogout: $('btn-logout'),

  userRoleChip: $('user-role-chip'),
  userIdentityText: $('user-identity-text'),
  userUsernameTag: $('user-username-tag'),
  nonadminAiStatus: $('nonadmin-ai-status'),
  driveBarStatus: $('drive-bar-status'),

  chainBar: $('chain-bar'),
  chainNodes: $('chain-nodes'),
  btnResetChain: $('btn-reset-chain'),

  // Left pane: Follow-up active question box
  followupQuestionBox: $('followup-question-box'),
  followupQMeta: $('followup-q-meta'),
  followupQPrompt: $('followup-q-prompt'),
  followupQWeakness: $('followup-q-weakness'),
  followupQHintWrap: $('followup-q-hint-wrap'),
  btnToggleHint: $('btn-toggle-hint'),
  followupQHintContent: $('followup-q-hint-content'),
  btnExitFollowup: $('btn-exit-followup'),

  // Left pane: Single vs Batch tabs
  tabModeSingle: $('tab-mode-single'),
  tabModeBatch: $('tab-mode-batch'),
  panelModeSingle: $('panel-mode-single'),
  panelModeBatch: $('panel-mode-batch'),

  // Single mode inputs
  dropzoneAnswer: $('dropzone-answer'),
  inputAnswerFiles: $('input-answer-files'),
  thumbsAnswer: $('thumbs-answer'),
  symbolBar: $('symbol-bar'),
  studentSteps: $('student-steps'),
  studentFinalAnswer: $('student-final-answer'),
  optLang: $('opt-lang'),
  optMarks: $('opt-marks'),
  optMarkingScheme: $('opt-marking-scheme'),
  submitError: $('submit-error'),
  btnGrade: $('btn-grade'),
  btnGradeLabel: $('btn-grade-label'),

  // Batch mode inputs
  dropzoneBatch: $('dropzone-batch'),
  inputBatchFiles: $('input-batch-files'),
  batchFileList: $('batch-file-list'),
  batchLang: $('batch-lang'),
  batchError: $('batch-error'),
  btnGradeBatch: $('btn-grade-batch'),
  btnGradeBatchLabel: $('btn-grade-batch-label'),

  // Right pane: Report
  reportEmpty: $('report-empty'),
  reportLoading: $('report-loading'),
  reportLoadingText: $('report-loading-text'),
  reportLoadingSub: $('report-loading-sub'),
  reportResult: $('report-result'),
  batchSummaryBox: $('batch-summary-box'),
  batchSummaryTitle: $('batch-summary-title'),
  batchSummaryCounts: $('batch-summary-counts'),
  batchQTabs: $('batch-q-tabs'),
  reportDriveBadge: $('report-drive-badge'),
  btnExportCurrentPdf: $('btn-export-current-pdf'),
  reportNotice: $('report-notice'),
  scoreRingFg: $('score-ring-fg'),
  scorePctText: $('score-pct-text'),
  scoreFraction: $('score-fraction'),
  scoreMasteryPill: $('score-mastery-pill'),
  scoreMarkSource: $('score-mark-source'),
  scoreCaption: $('score-caption'),
  scoreTags: $('score-tags'),
  autoFollowupBox: $('auto-followup-box'),
  autoFollowupStatus: $('auto-followup-status'),
  autoFollowupBody: $('auto-followup-body'),
  btnStartAutoFollowup: $('btn-start-auto-followup'),
  stepMarksList: $('step-marks-list'),
  diagStrength: $('diag-strength'),
  diagError: $('diag-error'),
  solutionDetails: $('solution-details'),
  workedSolution: $('worked-solution'),
  finalAnswerBar: $('final-answer-bar'),
  similarFocusText: $('similar-focus-text'),

  // Admin: Teachers modal
  teachersModal: $('teachers-modal'),
  btnCloseTeachers: $('btn-close-teachers'),
  btnDoneTeachers: $('btn-done-teachers'),
  teacherNotice: $('teacher-notice'),
  formAddTeacher: $('form-add-teacher'),
  newTName: $('new-t-name'),
  newTUser: $('new-t-user'),
  newTPass: $('new-t-pass'),
  teachersTbody: $('teachers-tbody'),

  // Staff: Students modal
  studentsModal: $('students-modal'),
  btnCloseStudents: $('btn-close-students'),
  btnDoneStudents: $('btn-done-students'),
  tabStuSingle: $('tab-stu-single'),
  tabStuBulk: $('tab-stu-bulk'),
  panelStuSingle: $('panel-stu-single'),
  panelStuBulk: $('panel-stu-bulk'),
  stuNotice: $('stu-notice'),
  formAddStudent: $('form-add-student'),
  newStuClass: $('new-stu-class'),
  newStuNo: $('new-stu-no'),
  newStuName: $('new-stu-name'),
  newStuUser: $('new-stu-user'),
  newStuPass: $('new-stu-pass'),
  stuFilterOwner: $('stu-filter-owner'),
  stuFilterClass: $('stu-filter-class'),
  stuSearchInput: $('stu-search-input'),
  btnBackupUsersDrive: $('btn-backup-users-drive'),
  btnRestoreUsersDrive: $('btn-restore-users-drive'),
  studentsTbody: $('students-tbody'),
  bulkStuText: $('bulk-stu-text'),
  bulkDefaultPass: $('bulk-default-pass'),
  btnDownloadBulkCsv: $('btn-download-bulk-csv'),
  btnRunBulkImport: $('btn-run-bulk-import'),
  formBatchGenStudent: $('form-batch-gen-student'),
  genStuClass: $('gen-stu-class'),
  genStuCount: $('gen-stu-count'),
  genStuStartNo: $('gen-stu-start-no'),
  genStuPreview: $('gen-stu-preview'),
  btnRunBatchGen: $('btn-run-batch-gen'),

  // Admin: Settings modal
  settingsModal: $('settings-modal'),
  btnCloseSettings: $('btn-close-settings'),
  btnCancelSettings: $('btn-cancel-settings'),
  btnSaveSettings: $('btn-save-settings'),
  tabCfgAi: $('tab-cfg-ai'),
  tabCfgGdrive: $('tab-cfg-gdrive'),
  panelCfgAi: $('panel-cfg-ai'),
  panelCfgGdrive: $('panel-cfg-gdrive'),
  cfgSchoolName: $('cfg-school-name'),
  cfgGeminiFields: $('cfg-gemini-fields'),
  cfgOpenaiFields: $('cfg-openai-fields'),
  cfgGeminiKey: $('cfg-gemini-key'),
  cfgGeminiModel: $('cfg-gemini-model'),
  cfgOpenaiBase: $('cfg-openai-base'),
  cfgOpenaiKey: $('cfg-openai-key'),
  cfgOpenaiModel: $('cfg-openai-model'),
  cfgGdriveUrl: $('cfg-gdrive-url'),
  cfgGdriveSecret: $('cfg-gdrive-secret'),
  cfgGdriveAutoSync: $('cfg-gdrive-autosync'),
  btnTestGdrive: $('btn-test-gdrive'),
  btnCopyGas: $('btn-copy-gas'),
  gdriveTestResult: $('gdrive-test-result'),
  gasCodePreview: $('gas-code-preview'),
  serverGeminiHint: $('server-gemini-hint'),
  serverOpenaiHint: $('server-openai-hint'),

  // Staff: Analytics modal
  analyticsModal: $('analytics-modal'),
  btnCloseAnalytics: $('btn-close-analytics'),
  btnDoneAnalytics: $('btn-done-analytics'),
  analyticsScopeFilter: $('analytics-scope-filter'),
  analyticsClassFilter: $('analytics-class-filter'),
  analyticsStudentSelect: $('analytics-student-select'),
  analyticsStudentSearch: $('analytics-student-search'),
  analyticsTopicFilter: $('analytics-topic-filter'),
  analyticsDiffFilter: $('analytics-diff-filter'),
  analyticsMasteryFilter: $('analytics-mastery-filter'),
  analyticsDateFrom: $('analytics-date-from'),
  analyticsDateTo: $('analytics-date-to'),
  btnResetAnalyticsQuery: $('btn-reset-analytics-query'),
  analyticsActiveQuery: $('analytics-active-query'),
  btnSyncAllDrive: $('btn-sync-all-drive'),
  btnExportCsv: $('btn-export-csv'),
  analyticsSyncBanner: $('analytics-sync-banner'),
  kpiTotal: $('kpi-total'),
  kpiAvg: $('kpi-avg'),
  kpiFull: $('kpi-full'),
  kpiPartial: $('kpi-partial'),
  kpiFollowup: $('kpi-followup'),
  analyticsErrorBars: $('analytics-error-bars'),
  analyticsTopicTbody: $('analytics-topic-tbody'),
  analyticsStudentTbody: $('analytics-student-tbody'),
  analyticsRecordsTbody: $('analytics-records-tbody'),

  // Password modal
  passwordModal: $('password-modal'),
  btnClosePwd: $('btn-close-pwd'),
  btnCancelPwd: $('btn-cancel-pwd'),
  formChangePwd: $('form-change-pwd'),
  pwdOld: $('pwd-old'),
  pwdNew: $('pwd-new'),
  pwdConfirm: $('pwd-confirm'),
  pwdMsg: $('pwd-msg'),

  // 3-Tier History drawer
  historyDrawer: $('history-drawer'),
  historyTabs: $('history-tabs'),
  hcountAll: $('hcount-all'),
  hcountFollowup: $('hcount-followup'),
  hcountPartial: $('hcount-partial'),
  hcountFull: $('hcount-full'),
  historyTopicFilter: $('history-topic-filter'),
  historyDiffTabs: $('history-diff-tabs'),
  hdcountEasy: $('hdcount-easy'),
  hdcountMedium: $('hdcount-medium'),
  hdcountHard: $('hdcount-hard'),
  historyMistakeSummary: $('history-mistake-summary'),
  historyFilterDesc: $('history-filter-desc'),
  btnExportHistoryPdf: $('btn-export-history-pdf'),
  btnCloseHistory: $('btn-close-history'),
  btnDoneHistory: $('btn-done-history'),
  btnClearHistory: $('btn-clear-history'),
  historyList: $('history-list'),

  printNotebook: $('print-notebook')
};

// ================= HELPERS =================
function isAdminUser() {
  return state.user?.role === 'admin';
}

function isStaffUser() {
  return state.user?.role === 'admin' || state.user?.role === 'teacher';
}

function classifyMasteryClient(percentage) {
  const pct = Number(percentage || 0);
  if (pct >= 100) {
    return { level: 'full', label: '完全正確（滿分）', short: '完全正確', cls: 'is-full', icon: '✓' };
  }
  if (pct >= 50) {
    return { level: 'partial', label: '部分正確（50%–99%）', short: '部分正確', cls: 'is-partial', icon: '◐' };
  }
  return { level: 'followup', label: '需要跟進（<50%）', short: '需要跟進', cls: 'is-followup', icon: '⚠' };
}

function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function parseJsonSafe(resp) {
  const text = await resp.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`伺服器回應格式異常（HTTP ${resp.status}），請稍後再試。`);
  }
}

async function apiFetch(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }
  const resp = await fetch(url, { ...options, headers });
  if (resp.status === 401 && !url.startsWith('/api/auth/login')) {
    handleLogout('登入已逾時，請重新登入。');
    throw new Error('登入已逾時，請重新登入。');
  }
  return resp;
}

function getHistoryStorageKey() {
  return STORAGE_HISTORY_PREFIX + (state.user?.username || 'anon');
}

function loadUserHistory() {
  try {
    const raw = localStorage.getItem(getHistoryStorageKey());
    state.history = raw ? JSON.parse(raw) : [];
  } catch {
    state.history = [];
  }
  els.historyCount.textContent = String(state.history.length);
}

function persistUserHistory() {
  try {
    localStorage.setItem(getHistoryStorageKey(), JSON.stringify(state.history.slice(0, 80)));
  } catch {
    // ignore quota
  }
  els.historyCount.textContent = String(state.history.length);
}

function renderMath(el) {
  if (!el) return;
  const doRender = () => {
    if (typeof window.renderMathInElement === 'function') {
      try {
        window.renderMathInElement(el, {
          delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '$', right: '$', display: false },
            { left: '\\(', right: '\\)', display: false },
            { left: '\\[', right: '\\]', display: true }
          ],
          throwOnError: false,
          strict: false
        });
      } catch {
        // ignore
      }
    }
  };
  if (typeof window.renderMathInElement === 'function') doRender();
  else setTimeout(doRender, 450);
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeCsvCell(val) {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  if (/[",]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ================= LOGIN & 3-TIER ROLE UI =================
function applyBrandName(schoolName) {
  state.schoolName = schoolName || '';
  const title = state.schoolName ? `${state.schoolName} · 數理閱卷室` : '數理閱卷室';
  els.loginBrandTitle.textContent = title;
  els.headerBrandTitle.textContent = title;
  document.title = `${title} · 中學數學（必修部分）AI 改卷與類題練習工具`;
}

function setLoginRoleTab(role) {
  state.loginRole = role;
  const isStaff = role === 'staff';
  els.loginTabStudent.classList.toggle('is-active', !isStaff);
  els.loginTabStudent.setAttribute('aria-selected', String(!isStaff));
  els.loginTabStaff.classList.toggle('is-active', isStaff);
  els.loginTabStaff.setAttribute('aria-selected', String(isStaff));
  els.loginUserLabel.textContent = '登入帳號';
  els.loginUsername.placeholder = '輸入帳號';
  els.loginPassword.placeholder = '輸入密碼';
  els.btnLoginSubmit.textContent = isStaff ? '登入教師／管理員工作台' : '登入開始練習';
  els.loginError.hidden = true;
}

function applyAuthenticatedUI() {
  const u = state.user;
  if (!u) {
    els.loginScreen.hidden = false;
    els.appMain.hidden = true;
    return;
  }

  const admin = isAdminUser();
  const staff = isStaffUser();
  els.loginScreen.hidden = true;
  els.appMain.hidden = false;

  document.querySelectorAll('[data-admin-only]').forEach(el => {
    el.hidden = !admin;
  });
  document.querySelectorAll('[data-staff-only]').forEach(el => {
    el.hidden = !staff;
  });

  els.userRoleChip.classList.remove('is-admin', 'is-teacher');
  if (admin) {
    els.userRoleChip.textContent = '管理員帳戶';
    els.userRoleChip.classList.add('is-admin');
    els.userIdentityText.textContent = u.studentName || '系統管理員';
  } else if (u.role === 'teacher') {
    els.userRoleChip.textContent = '教師帳戶';
    els.userRoleChip.classList.add('is-teacher');
    els.userIdentityText.textContent = u.studentName || u.username;
  } else {
    els.userRoleChip.textContent = '學生帳戶';
    els.userIdentityText.textContent = `${u.className || ''}${u.studentNo ? ` (${u.studentNo})` : ''} ${u.studentName || u.username}`;
  }
  els.userUsernameTag.textContent = `@${u.username}`;

  els.nonadminAiStatus.hidden = admin;
  if (!admin) {
    els.nonadminAiStatus.className = `drive-sync-pill ${state.aiReady ? 'is-synced' : ''}`;
    els.nonadminAiStatus.textContent = state.aiReady
      ? '✓ AI 改卷與批量批改已就緒'
      : '示範評分模式（待管理員設定 AI Key）';
  }

  updateAdminStatusBadges();
  loadUserHistory();
  renderHistoryDrawer();

  if (admin) {
    fetchAdminServerStatus();
  }
}

function updateAdminStatusBadges() {
  if (!isAdminUser()) return;
  const live = state.serverStatus
    ? (state.serverStatus.provider === 'openai' ? state.serverStatus.hasServerOpenaiKey : state.serverStatus.hasServerGeminiKey)
    : state.aiReady;
  const model = state.serverStatus
    ? (state.serverStatus.provider === 'openai' ? state.serverStatus.openaiModel : state.serverStatus.geminiModel)
    : (state.aiModel || 'gemini-3.5-flash-lite');

  els.btnOpenSettings.classList.toggle('is-live', Boolean(live));
  els.aiStatusText.textContent = live ? `⚙ 系統設定（${model}）` : '⚙ 系統設定（AI / Drive）';

  const hasDrive = state.serverStatus ? state.serverStatus.hasGdriveWebhook : state.hasGdriveWebhook;
  els.driveBarStatus.classList.toggle('is-synced', Boolean(hasDrive));
  els.driveBarStatus.innerHTML = hasDrive
    ? '<span>✓ 學校 Google Drive 已連結 · 管理設定</span>'
    : '<span>學校 Google Drive：未連結 · 點此設定</span>';
}

async function fetchAdminServerStatus() {
  try {
    const resp = await apiFetch('/api/status');
    if (resp.ok) {
      state.serverStatus = await parseJsonSafe(resp);
      if (state.serverStatus.schoolName !== undefined) {
        applyBrandName(state.serverStatus.schoolName);
      }
      updateAdminStatusBadges();
    }
  } catch {
    // ignore
  }
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  els.loginError.hidden = true;
  els.btnLoginSubmit.disabled = true;

  try {
    const resp = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: els.loginUsername.value.trim(),
        password: els.loginPassword.value,
        role: state.loginRole
      })
    });
    const data = await parseJsonSafe(resp);
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || '登入失敗，請檢查帳號與密碼。');
    }

    state.token = data.token;
    state.user = data.user;
    state.aiReady = Boolean(data.aiReady);
    state.aiModel = data.aiModel || '';
    state.hasGdriveWebhook = Boolean(data.hasGdriveWebhook);
    localStorage.setItem(STORAGE_TOKEN_KEY, state.token);
    applyBrandName(data.schoolName || '');
    els.loginPassword.value = '';
    applyAuthenticatedUI();
  } catch (err) {
    els.loginError.hidden = false;
    els.loginError.textContent = err.message;
  } finally {
    els.btnLoginSubmit.disabled = false;
  }
}

function handleLogout(optionalMessage = '') {
  state.token = '';
  state.user = null;
  state.serverStatus = null;
  state.chain = [];
  state.activeChainIndex = -1;
  state.activeFollowUpQuestion = null;
  state.currentBatchItems = [];
  localStorage.removeItem(STORAGE_TOKEN_KEY);

  [els.teachersModal, els.studentsModal, els.settingsModal, els.analyticsModal, els.passwordModal, els.historyDrawer].forEach(m => {
    if (m) m.hidden = true;
  });

  clearAllUploadsAndInputs();
  renderFollowupQuestionBox();
  renderChainBar();
  showEmptyReport();
  els.loginUsername.value = '';
  els.loginPassword.value = '';
  applyAuthenticatedUI();

  if (optionalMessage) {
    els.loginError.hidden = false;
    els.loginError.textContent = optionalMessage;
  }
}

// ================= FILE HANDLING (IMAGES + PDF) =================
function compressImageFile(file, maxDim = 1080, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('圖片載入失敗'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('讀取圖片失敗'));
    reader.readAsDataURL(file);
  });
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('讀取檔案失敗'));
    reader.readAsDataURL(file);
  });
}

async function prepareUploadedFiles(fileList, targetArray, maxCount, errorEl) {
  if (errorEl) errorEl.hidden = true;
  const files = Array.from(fileList || []).filter(
    f => f.type.startsWith('image/') || f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
  );
  if (!files.length) return;

  for (const file of files) {
    if (targetArray.length >= maxCount) break;
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (isPdf) {
      if (file.size > 3.2 * 1024 * 1024) {
        if (errorEl) {
          errorEl.hidden = false;
          errorEl.textContent = `檔案「${file.name}」大小為 ${formatBytes(file.size)}，超出免費伺服器單次上限（3.2 MB）。建議先壓縮 PDF 或改用手機拍多張相片批量上載。`;
        }
        continue;
      }
      try {
        const dataUrl = await readFileAsDataUrl(file);
        targetArray.push({ name: file.name, mimeType: 'application/pdf', size: file.size, dataUrl });
      } catch {
        // skip
      }
    } else {
      try {
        const dataUrl = await compressImageFile(file);
        const approxBytes = Math.round((dataUrl.length * 3) / 4);
        targetArray.push({ name: file.name || '手寫相片.jpg', mimeType: 'image/jpeg', size: approxBytes, dataUrl });
      } catch {
        // skip
      }
    }
  }
}

function renderSingleThumbs() {
  els.thumbsAnswer.innerHTML = '';
  state.singleFiles.forEach((f, idx) => {
    const item = document.createElement('div');
    item.className = 'thumb-item';
    if (f.mimeType === 'application/pdf') {
      item.innerHTML = `<div class="thumb-pdf">PDF<br/>${escapeHtml(f.name.slice(0, 14))}</div><button type="button" class="thumb-remove" aria-label="移除檔案">&times;</button>`;
    } else {
      item.innerHTML = `<img src="${f.dataUrl}" alt="上傳相片 ${idx + 1}" /><button type="button" class="thumb-remove" aria-label="移除圖片">&times;</button>`;
    }
    item.querySelector('.thumb-remove').addEventListener('click', () => {
      state.singleFiles.splice(idx, 1);
      renderSingleThumbs();
    });
    els.thumbsAnswer.appendChild(item);
  });
}

function renderBatchFileList() {
  els.batchFileList.innerHTML = '';
  state.batchFiles.forEach((f, idx) => {
    const isPdf = f.mimeType === 'application/pdf';
    const row = document.createElement('div');
    row.className = 'batch-file-row';
    row.innerHTML = `
      <div class="batch-file-info">
        <span class="batch-file-badge ${isPdf ? 'is-pdf' : ''}">${isPdf ? 'PDF' : 'IMG'}</span>
        <span class="batch-file-name">${escapeHtml(f.name)}</span>
      </div>
      <div style="display:flex; align-items:center; gap:8px;">
        <span class="batch-file-size">${formatBytes(f.size)}</span>
        <button type="button" class="btn-xs is-danger" aria-label="移除檔案">移除</button>
      </div>
    `;
    row.querySelector('button').addEventListener('click', () => {
      state.batchFiles.splice(idx, 1);
      renderBatchFileList();
    });
    els.batchFileList.appendChild(row);
  });
}

// Requirement 3: Always clear uploaded photos/PDFs after grading completes (do not retain photos)
function clearSingleUploadsAndInputs() {
  state.singleFiles = [];
  els.inputAnswerFiles.value = '';
  els.studentSteps.value = '';
  els.studentFinalAnswer.value = '';
  renderSingleThumbs();
  els.submitError.hidden = true;
}

function clearBatchUploads() {
  state.batchFiles = [];
  els.inputBatchFiles.value = '';
  renderBatchFileList();
  els.batchError.hidden = true;
}

function clearAllUploadsAndInputs() {
  clearSingleUploadsAndInputs();
  clearBatchUploads();
}

// ================= GRADING TABS & FOLLOW-UP QUESTION BOX =================
function setGradingTab(tab) {
  state.gradingTab = tab;
  const isBatch = tab === 'batch';
  els.tabModeSingle.classList.toggle('is-active', !isBatch);
  els.tabModeSingle.setAttribute('aria-selected', String(!isBatch));
  els.tabModeBatch.classList.toggle('is-active', isBatch);
  els.tabModeBatch.setAttribute('aria-selected', String(isBatch));
  els.panelModeSingle.hidden = isBatch;
  els.panelModeBatch.hidden = !isBatch;
}

function renderFollowupQuestionBox() {
  const q = state.activeFollowUpQuestion;
  if (!q) {
    els.followupQuestionBox.hidden = true;
    return;
  }
  els.followupQuestionBox.hidden = false;

  const tags = [
    `<span class="meta-tag is-generated">跟進類似題 · ${escapeHtml(q.difficultyLabel || '即時跟進')}</span>`
  ];
  if (q.verified) tags.push(`<span class="meta-tag is-verified">已雙重驗算 ✓</span>`);
  if (q.topicName) tags.push(`<span class="meta-tag">${escapeHtml(q.topicName)}</span>`);
  if (q.marks) tags.push(`<span class="meta-tag">滿分 ${q.marks} 分</span>`);
  els.followupQMeta.innerHTML = tags.join('');

  els.followupQPrompt.textContent = q.prompt || '';
  renderMath(els.followupQPrompt);

  if (q.targetWeakness) {
    els.followupQWeakness.hidden = false;
    els.followupQWeakness.textContent = `針對弱點補強：${q.targetWeakness}`;
  } else {
    els.followupQWeakness.hidden = true;
  }

  if (q.hints) {
    els.followupQHintWrap.hidden = false;
    els.followupQHintContent.hidden = true;
    els.btnToggleHint.textContent = '顯示解題提示';
    els.followupQHintContent.textContent = q.hints;
    renderMath(els.followupQHintContent);
  } else {
    els.followupQHintWrap.hidden = true;
  }
}

function startPracticingFollowUpQuestion(followUpQ, sourceQuestion = null, sourceResult = null) {
  if (!followUpQ || !followUpQ.prompt) return;
  const newQ = { ...followUpQ, isGenerated: true };

  if (state.chain.length === 0 && sourceQuestion && sourceResult) {
    state.chain = [{ label: '原題', question: sourceQuestion, result: sourceResult, driveSynced: false }];
  }
  state.chain.push({ label: `跟進類題 #${state.chain.length}`, question: newQ, result: null, driveSynced: false });
  state.activeChainIndex = state.chain.length - 1;
  state.activeFollowUpQuestion = newQ;
  state.currentBatchItems = [];

  setGradingTab('single');
  clearSingleUploadsAndInputs();
  renderFollowupQuestionBox();
  renderChainBar();
  showEmptyReport();
  els.followupQuestionBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ================= PRACTICE CHAIN BAR =================
function renderChainBar() {
  if (state.chain.length === 0) {
    els.chainBar.hidden = true;
    return;
  }
  els.chainBar.hidden = false;
  els.chainNodes.innerHTML = '';

  state.chain.forEach((node, idx) => {
    if (idx > 0) {
      const arrow = document.createElement('span');
      arrow.className = 'chain-arrow';
      arrow.textContent = '→';
      els.chainNodes.appendChild(arrow);
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    const isActive = idx === state.activeChainIndex;
    const isFull = node.result && Number(node.result.percentage) >= 100;
    btn.className = `chain-node ${isActive ? 'is-active' : ''} ${isFull ? 'is-passed' : ''}`;
    const scoreBadge = node.result
      ? `<span class="node-score">${node.result.scoreEarned}/${node.result.maxMarks}</span>`
      : `<span class="node-score">作答中</span>`;
    btn.innerHTML = `<span>${escapeHtml(node.label)}</span>${scoreBadge}`;
    btn.addEventListener('click', () => {
      state.activeChainIndex = idx;
      state.activeFollowUpQuestion = node.question?.isGenerated ? node.question : null;
      state.currentBatchItems = [];
      renderFollowupQuestionBox();
      renderChainBar();
      if (node.result) {
        renderGradingReport(node.result, { ok: node.driveSynced, skipped: !node.driveSynced }, node.question);
      } else {
        showEmptyReport();
      }
    });
    els.chainNodes.appendChild(btn);
  });
}

// ================= REPORT & AUTO FOLLOW-UP RENDERING =================
function showEmptyReport() {
  els.reportEmpty.hidden = false;
  els.reportLoading.hidden = true;
  els.reportResult.hidden = true;
}

function showLoadingReport(title, subtitle = '正在判斷題目分數、核對 M/A 步驟分及檢查掌握程度') {
  els.reportEmpty.hidden = true;
  els.reportLoading.hidden = false;
  els.reportResult.hidden = true;
  els.reportLoadingText.textContent = title;
  els.reportLoadingSub.textContent = subtitle;
}

function updateReportDriveBadge(driveSync) {
  const admin = isAdminUser();
  if (!driveSync) {
    els.reportDriveBadge.className = 'drive-sync-pill';
    els.reportDriveBadge.textContent = '正在儲存練習紀錄...';
    return;
  }
  if (driveSync.ok) {
    els.reportDriveBadge.className = 'drive-sync-pill is-synced';
    els.reportDriveBadge.textContent = admin
      ? `✓ 已自動同步至學校 Google Drive${driveSync.spreadsheetName ? `（${driveSync.spreadsheetName}）` : ''}`
      : '✓ 成績已自動上傳並分類保存（相片已清除）';
  } else {
    els.reportDriveBadge.className = 'drive-sync-pill';
    els.reportDriveBadge.textContent = admin
      ? '✓ 已記入系統統計（可於設定連結學校 Google Drive）'
      : '✓ 成績已分類保存於錯題本（相片已清除）';
  }
}

function renderBatchSummaryBar() {
  if (!state.currentBatchItems || state.currentBatchItems.length <= 1) {
    els.batchSummaryBox.hidden = true;
    return;
  }
  els.batchSummaryBox.hidden = false;
  const items = state.currentBatchItems;
  let fullC = 0, partC = 0, followC = 0;
  for (const it of items) {
    const m = classifyMasteryClient(it.result.percentage);
    if (m.level === 'full') fullC++;
    else if (m.level === 'partial') partC++;
    else followC++;
  }

  els.batchSummaryTitle.textContent = `批量批改完成（共 ${items.length} 題）· 點擊切換檢視每題報告`;
  els.batchSummaryCounts.innerHTML = `
    <span class="mastery-pill is-full">✓ 完全正確 ${fullC}</span>
    <span class="mastery-pill is-partial">◐ 部分正確 ${partC}</span>
    <span class="mastery-pill is-followup">⚠ 需要跟進 ${followC}</span>
  `;

  els.batchQTabs.innerHTML = items
    .map((it, idx) => {
      const m = classifyMasteryClient(it.result.percentage);
      const active = idx === state.activeBatchIndex;
      const lbl = it.result.questionLabel || `第 ${idx + 1} 題`;
      return `
        <button type="button" class="batch-q-tab ${active ? 'is-active' : ''}" data-bidx="${idx}">
          <span class="batch-q-dot ${m.cls}"></span>
          <span>${escapeHtml(lbl)}</span>
          <span style="font-family:var(--font-mono); font-size:11.5px;">${it.result.scoreEarned}/${it.result.maxMarks}</span>
        </button>
      `;
    })
    .join('');

  els.batchQTabs.querySelectorAll('.batch-q-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.bidx);
      state.activeBatchIndex = idx;
      const picked = state.currentBatchItems[idx];
      if (!picked) return;
      renderBatchSummaryBar();
      renderGradingReport(picked.result, { ok: picked.driveSynced, skipped: !picked.driveSynced }, picked.question);
    });
  });
}

// Requirement 7: Automatically trigger & render immediate similar follow-up question when < 50%
async function ensureAutoFollowUpForResult(result, resolvedQuestion) {
  const pct = Number(result.percentage || 0);
  if (pct >= 50) {
    els.autoFollowupBox.hidden = true;
    return;
  }

  els.autoFollowupBox.hidden = false;

  const displayFollowUp = fq => {
    els.autoFollowupStatus.textContent = fq.verified ? '已即時生成並雙重驗算 ✓' : '已即時生成 ✓';
    els.autoFollowupBody.textContent = fq.prompt || '';
    els.btnStartAutoFollowup.hidden = false;
    els.btnStartAutoFollowup.onclick = () => startPracticingFollowUpQuestion(fq, resolvedQuestion, result);
    renderMath(els.autoFollowupBox);
  };

  if (result.followUpQuestion && result.followUpQuestion.prompt) {
    displayFollowUp(result.followUpQuestion);
    return;
  }

  // Trigger immediate background generation via /api/generate-similar
  els.autoFollowupStatus.textContent = '即時生成類似跟進題中...';
  els.autoFollowupBody.innerHTML = '<div style="display:flex; align-items:center; gap:8px; color:var(--ink-secondary);"><span class="spinner is-dark" style="width:16px; height:16px;"></span><span>系統偵測到此題低於 50%（需要跟進），正在即時生成類似題目...</span></div>';
  els.btnStartAutoFollowup.hidden = true;

  try {
    const resp = await apiFetch('/api/generate-similar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        originalQuestion: resolvedQuestion?.prompt || result.detectedQuestion || result.detectedTopic || '中學數學題',
        topicName: result.detectedTopic || resolvedQuestion?.topicName || '中學數學（必修部分）',
        maxMarks: result.maxMarks || 5,
        language: els.optLang.value || 'zh',
        difficultyMode: 'same',
        errorDiagnosis: result.errorDiagnosis || '',
        nextPracticeFocus: result.nextPracticeFocus || '',
        previousGeneratedPrompts: state.chain.map(n => n.question?.prompt).filter(Boolean)
      })
    });
    const data = await parseJsonSafe(resp);
    if (!resp.ok || !data.ok || !data.question) {
      throw new Error(data.error || '生成類似題失敗');
    }
    const fq = {
      ...data.question,
      isGenerated: true,
      verified: Boolean(data.verified)
    };
    result.followUpQuestion = fq;
    persistUserHistory();
    displayFollowUp(fq);
  } catch (err) {
    els.autoFollowupStatus.textContent = '生成失敗，可按下方手動按鈕重試';
    els.autoFollowupBody.textContent = err.message || '暫時未能自動生成跟進題，請按下方「同級類題」按鈕重試。';
  }
}

function renderGradingReport(result, driveSync = null, resolvedQuestion = null) {
  els.reportEmpty.hidden = true;
  els.reportLoading.hidden = true;
  els.reportResult.hidden = false;
  renderBatchSummaryBar();
  if (driveSync !== undefined) updateReportDriveBadge(driveSync);

  const admin = isAdminUser();
  if (result.aiWarning) {
    els.reportNotice.hidden = false;
    els.reportNotice.innerHTML = `<span>${escapeHtml(result.aiWarning)}</span>${admin ? '<button type="button" class="notice-link" id="inline-open-settings">檢查 AI 設定</button>' : ''}`;
  } else if (result.mode === 'demo-fallback') {
    els.reportNotice.hidden = false;
    els.reportNotice.innerHTML = admin
      ? '<span>目前為<strong>示範評分模式</strong>。請於管理員「系統設定」填入 Gemini API Key 啟用真實 AI 視覺改卷。</span><button type="button" class="notice-link" id="inline-open-settings">立即設定</button>'
      : '<span>目前系統尚未設定 AI API Key，以示範模式展示流程；請聯絡系統管理員設定 Gemini API Key。</span>';
  } else {
    els.reportNotice.hidden = true;
  }

  const inlineSettingsBtn = $('inline-open-settings');
  if (inlineSettingsBtn) inlineSettingsBtn.addEventListener('click', () => openSettingsModal('ai'));

  const pct = Math.max(0, Math.min(100, Number(result.percentage || 0)));
  const mastery = classifyMasteryClient(pct);
  const offset = (2 * Math.PI * 35) * (1 - pct / 100);
  els.scoreRingFg.style.strokeDashoffset = String(offset);
  els.scoreRingFg.classList.remove('is-high', 'is-mid', 'is-low');
  els.scoreRingFg.classList.add(mastery.level === 'full' ? 'is-high' : mastery.level === 'partial' ? 'is-mid' : 'is-low');

  els.scorePctText.textContent = `${pct}%`;
  els.scoreFraction.textContent = `${result.scoreEarned} / ${result.maxMarks} 分`;

  els.scoreMasteryPill.className = `mastery-pill ${mastery.cls}`;
  els.scoreMasteryPill.textContent = `${mastery.icon} ${mastery.label}`;

  if (result.markSource) {
    els.scoreMarkSource.hidden = false;
    els.scoreMarkSource.textContent = result.markSource;
  } else {
    els.scoreMarkSource.hidden = true;
  }

  const qPrefix = result.questionLabel ? `${result.questionLabel} · ` : '';
  els.scoreCaption.textContent = `${qPrefix}${result.detectedTopic || '中學數學（必修部分）'} · ${result.gradedBy || 'AI 閱卷引擎'}`;

  const tags = Array.isArray(result.errorTags) ? result.errorTags : [];
  els.scoreTags.innerHTML = (tags.length === 0 && mastery.level === 'full')
    ? '<span class="ok-chip">滿分過關 · 步驟完整準確！</span>'
    : tags.map(t => `<span class="err-chip">${escapeHtml(t)}</span>`).join('');

  const steps = Array.isArray(result.stepMarks) ? result.stepMarks : [];
  els.stepMarksList.innerHTML = steps
    .map(st => {
      const ok = Boolean(st.awarded);
      const badgeTxt = st.marksPossible != null && st.marksAwarded != null
        ? `${st.marksAwarded}/${st.marksPossible} (${st.markType || 'M/A'})`
        : (st.markType || (ok ? '得分' : '失分'));
      return `
        <div class="step-row">
          <div class="step-icon ${ok ? 'is-ok' : 'is-miss'}">${ok ? '✓' : '✕'}</div>
          <div>
            <div class="step-criterion math-body">${escapeHtml(st.part ? `${st.part} ` : '')}${escapeHtml(st.criterion || '')}</div>
            ${st.studentLine ? `<div class="step-student-line">你的做法：${escapeHtml(st.studentLine)}</div>` : ''}
            ${st.comment ? `<div class="step-comment math-body">${escapeHtml(st.comment)}</div>` : ''}
          </div>
          <span class="step-mark-badge ${ok ? 'is-ok' : ''}">${escapeHtml(badgeTxt)}</span>
        </div>
      `;
    })
    .join('');

  els.diagStrength.textContent = result.strengths || '已完成作答提交。';
  els.diagError.textContent = result.errorDiagnosis || '請對照下方標準步驟檢查。';
  els.workedSolution.textContent = result.workedSolution || '（暫無詳細步驟）';
  els.finalAnswerBar.textContent = `標準答案：${result.finalAnswer || '見上方步驟'}`;
  els.solutionDetails.open = pct < 100;

  els.similarFocusText.textContent = result.nextPracticeFocus
    ? `本輪重點補強：${result.nextPracticeFocus}`
    : '系統會根據剛才的錯處，生成一題全新數值的同構題並作獨立驗算。';

  renderMath(els.reportResult);

  // Auto-generate or display immediate follow-up similar question if < 50%
  ensureAutoFollowUpForResult(result, resolvedQuestion || state.chain[state.activeChainIndex]?.question);
}

// ================= SINGLE AI GRADING =================
async function handleGradeSubmit() {
  if (state.isGrading) return;
  els.submitError.hidden = true;

  const studentSteps = els.studentSteps.value.trim();
  const studentAnswerText = els.studentFinalAnswer.value.trim();
  const uploadedDataUrls = state.singleFiles.map(f => f.dataUrl);
  const fq = state.activeFollowUpQuestion;

  if (!fq && uploadedDataUrls.length === 0) {
    els.submitError.hidden = false;
    els.submitError.textContent = '請先拍照或上傳「題目＋作答」相片或 PDF 檔案。';
    return;
  }
  if (fq && uploadedDataUrls.length === 0 && !studentSteps && !studentAnswerText) {
    els.submitError.hidden = false;
    els.submitError.textContent = '請上傳手寫作答相片，或於下方輸入你的解題步驟與答案。';
    return;
  }

  const optMarksVal = els.optMarks.value ? Number(els.optMarks.value) : null;
  const payload = {
    questionText: fq ? fq.prompt : '',
    questionImages: [],
    markingScheme: fq ? (fq.markingScheme || '') : els.optMarkingScheme.value.trim(),
    workedSolution: fq ? (fq.workedSolution || '') : '',
    finalAnswer: fq ? (fq.finalAnswer || '') : '',
    topicName: fq ? (fq.topicName || '') : '',
    maxMarks: optMarksVal || (fq?.marks || null),
    language: els.optLang.value || 'zh',
    studentSteps,
    studentAnswerText,
    studentImages: uploadedDataUrls
  };

  state.isGrading = true;
  els.btnGrade.disabled = true;
  els.btnGradeLabel.innerHTML = '<span class="spinner" aria-hidden="true"></span> AI 正在批改並判斷得分...';
  showLoadingReport('AI 正在逐行批改步驟與算式...', '正在辨識題目分數（依題目寫明分數優先）並計算 M/A 步驟分');

  try {
    const resp = await apiFetch('/api/grade', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(resp);
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || '批改失敗，請稍後再試');
    }

    // Requirement 3: Immediately clear uploaded photos after grading!
    clearSingleUploadsAndInputs();

    const result = data.result;
    const resolvedQuestion = fq
      ? { ...fq, marks: result.maxMarks || fq.marks }
      : {
          id: `q-${Date.now()}`,
          title: result.detectedTopic || '數學練習題',
          topicName: result.detectedTopic || '中學數學（必修部分）',
          marks: result.maxMarks,
          prompt: result.detectedQuestion || '（圖片題目）',
          markingScheme: payload.markingScheme,
          workedSolution: result.workedSolution,
          finalAnswer: result.finalAnswer,
          isGenerated: false
        };

    state.currentBatchItems = [];
    if (state.chain.length === 0 || !fq) {
      state.chain = [{ label: '原題', question: resolvedQuestion, result, driveSynced: false }];
      state.activeChainIndex = 0;
    } else if (state.activeChainIndex >= 0 && state.chain[state.activeChainIndex]) {
      state.chain[state.activeChainIndex].question = resolvedQuestion;
      state.chain[state.activeChainIndex].result = result;
    }

    const roundLabel = state.chain[state.activeChainIndex]?.label || '原題';
    const gradingMethod = result.mode === 'ai-live' ? 'AI 改卷' : 'AI 示範改卷';
    const mastery = classifyMasteryClient(result.percentage);

    const histEntry = {
      id: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
      roundLabel,
      gradingMethod,
      masteryLevel: mastery.level,
      masteryLabel: mastery.short,
      question: resolvedQuestion,
      result
    };
    state.history.unshift(histEntry);
    persistUserHistory();
    renderHistoryDrawer();
    renderChainBar();
    renderGradingReport(result, null, resolvedQuestion);

    try {
      const recResp = await apiFetch('/api/records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: histEntry.id,
          createdAt: histEntry.createdAt,
          topicName: result.detectedTopic || resolvedQuestion.topicName || '中學數學（必修部分）',
          difficultyLevel: result.difficultyLevel || '',
          difficultyName: result.difficultyName || '',
          questionTitle: resolvedQuestion.title || result.detectedTopic || '數學練習',
          roundLabel,
          gradingMethod,
          scoreEarned: result.scoreEarned,
          maxMarks: result.maxMarks,
          percentage: result.percentage,
          errorTags: result.errorTags || [],
          errorDiagnosis: result.errorDiagnosis || '',
          nextPracticeFocus: result.nextPracticeFocus || '',
          questionSnippet: String(resolvedQuestion.prompt || '').replace(/\$/g, '').slice(0, 180)
        })
      });
      const saved = await parseJsonSafe(recResp);
      if (saved.ok && state.chain[state.activeChainIndex]) {
        state.chain[state.activeChainIndex].driveSynced = Boolean(saved.driveSync?.ok);
        updateReportDriveBadge(saved.driveSync);
      }
    } catch {
      updateReportDriveBadge({ ok: false, skipped: true });
    }
  } catch (err) {
    els.submitError.hidden = false;
    els.submitError.textContent = err.message || '改卷過程發生錯誤';
    showEmptyReport();
  } finally {
    state.isGrading = false;
    els.btnGrade.disabled = false;
    els.btnGradeLabel.textContent = '交給 AI 改卷並核對得分';
  }
}

// ================= REQUIREMENT 4: BATCH GRADING (PDF / MULTI-PHOTO) =================
function buildSafeBatchChunks(files) {
  const MAX_CHUNK_BYTES = 3.0 * 1024 * 1024;
  const MAX_FILES_PER_CHUNK = 4;
  const chunks = [];
  let cur = [];
  let curBytes = 0;

  for (const f of files) {
    const isPdf = f.mimeType === 'application/pdf';
    const bSize = f.dataUrl.length;
    if (isPdf) {
      if (cur.length) { chunks.push(cur); cur = []; curBytes = 0; }
      chunks.push([f]);
      continue;
    }
    if (cur.length >= MAX_FILES_PER_CHUNK || (cur.length > 0 && curBytes + bSize > MAX_CHUNK_BYTES)) {
      chunks.push(cur);
      cur = [];
      curBytes = 0;
    }
    cur.push(f);
    curBytes += bSize;
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

async function handleBatchGradeSubmit() {
  if (state.isGrading) return;
  els.batchError.hidden = true;

  if (state.batchFiles.length === 0) {
    els.batchError.hidden = false;
    els.batchError.textContent = '請先選擇一個 PDF 檔案或多張答卷相片再開始批量批改。';
    return;
  }

  const chunks = buildSafeBatchChunks(state.batchFiles);
  const language = els.batchLang.value || 'zh';

  state.isGrading = true;
  els.btnGradeBatch.disabled = true;
  els.btnGradeBatchLabel.innerHTML = '<span class="spinner" aria-hidden="true"></span> AI 正在批量批改中...';
  showLoadingReport(
    `AI 正在批量批改（共 ${state.batchFiles.length} 個檔案，分 ${chunks.length} 批處理）...`,
    '逐題識別題目寫明分數、評核 M/A 步驟分，並即時為低於 50% 的題目生成跟進類似題'
  );

  try {
    const allResults = [];
    for (let i = 0; i < chunks.length; i++) {
      if (chunks.length > 1) {
        els.reportLoadingText.textContent = `AI 正在批量批改第 ${i + 1} / ${chunks.length} 批檔案...`;
      }
      const resp = await apiFetch('/api/grade-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: chunks[i].map(f => f.dataUrl),
          language
        })
      });
      const data = await parseJsonSafe(resp);
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || `第 ${i + 1} 批批改失敗`);
      }
      const items = Array.isArray(data.results) ? data.results : [];
      for (const r of items) {
        if (data.aiWarning && !r.aiWarning) r.aiWarning = data.aiWarning;
        allResults.push(r);
      }
    }

    if (allResults.length === 0) {
      throw new Error('未能從上載的檔案中辨識到數學題目，請確認圖片或 PDF 清晰可讀。');
    }

    // Requirement 3: Immediately clear uploaded batch files after grading!
    clearBatchUploads();

    const nowIso = new Date().toISOString();
    const batchItems = [];
    const recordsToSave = [];

    allResults.forEach((result, idx) => {
      if (!result.questionLabel) result.questionLabel = `第 ${idx + 1} 題`;
      const mastery = classifyMasteryClient(result.percentage);
      const qObj = {
        id: `batch-q-${Date.now()}-${idx}`,
        title: `${result.questionLabel} · ${result.detectedTopic || '數學練習'}`,
        topicName: result.detectedTopic || '中學數學（必修部分）',
        marks: result.maxMarks,
        prompt: result.detectedQuestion || result.questionLabel,
        workedSolution: result.workedSolution,
        finalAnswer: result.finalAnswer,
        isGenerated: false
      };
      const recId = `rec-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
      const gradingMethod = result.mode === 'ai-live' ? 'AI 批量改卷' : 'AI 示範批量改卷';

      batchItems.push({ id: recId, question: qObj, result, driveSynced: false });

      state.history.unshift({
        id: recId,
        createdAt: nowIso,
        roundLabel: `批量・${result.questionLabel}`,
        gradingMethod,
        masteryLevel: mastery.level,
        masteryLabel: mastery.short,
        question: qObj,
        result
      });

      recordsToSave.push({
        id: recId,
        createdAt: nowIso,
        topicName: result.detectedTopic || '中學數學（必修部分）',
        questionTitle: qObj.title,
        difficultyLevel: result.difficultyLevel || '',
        difficultyName: result.difficultyName || '',
        roundLabel: `批量・${result.questionLabel}`,
        gradingMethod,
        scoreEarned: result.scoreEarned,
        maxMarks: result.maxMarks,
        percentage: result.percentage,
        errorTags: result.errorTags || [],
        errorDiagnosis: result.errorDiagnosis || '',
        nextPracticeFocus: result.nextPracticeFocus || '',
        questionSnippet: String(qObj.prompt || '').replace(/\$/g, '').slice(0, 180)
      });
    });

    persistUserHistory();
    renderHistoryDrawer();

    state.activeFollowUpQuestion = null;
    state.chain = [];
    state.activeChainIndex = -1;
    state.currentBatchItems = batchItems;
    // Automatically jump to the first "需要跟進" question if any, else index 0
    const firstFollowIdx = batchItems.findIndex(it => Number(it.result.percentage || 0) < 50);
    state.activeBatchIndex = firstFollowIdx >= 0 ? firstFollowIdx : 0;

    renderFollowupQuestionBox();
    renderChainBar();
    const initial = batchItems[state.activeBatchIndex];
    renderGradingReport(initial.result, null, initial.question);

    try {
      const recResp = await apiFetch('/api/records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: recordsToSave })
      });
      const saved = await parseJsonSafe(recResp);
      if (saved.ok) {
        const synced = Boolean(saved.driveSync?.ok);
        batchItems.forEach(it => (it.driveSynced = synced));
        updateReportDriveBadge(saved.driveSync);
      }
    } catch {
      updateReportDriveBadge({ ok: false, skipped: true });
    }
  } catch (err) {
    els.batchError.hidden = false;
    els.batchError.textContent = err.message || '批量批改發生錯誤';
    showEmptyReport();
  } finally {
    state.isGrading = false;
    els.btnGradeBatch.disabled = false;
    els.btnGradeBatchLabel.textContent = '開始批量 AI 批改';
  }
}

// ================= MANUAL SIMILAR QUESTION GENERATOR =================
async function handleManualGenerateSimilar(difficultyMode) {
  if (state.isGenerating) return;
  const activeItem = state.currentBatchItems.length > 0
    ? state.currentBatchItems[state.activeBatchIndex]
    : state.chain[state.activeChainIndex];

  const baseQuestion = activeItem?.question || state.activeFollowUpQuestion;
  const lastResult = activeItem?.result || null;
  if (!baseQuestion || !baseQuestion.prompt) return;

  state.isGenerating = true;
  document.querySelectorAll('.similar-btn').forEach(b => (b.disabled = true));
  showLoadingReport('正在根據錯因創作類似題目，並進行獨立數學雙重驗算...');

  try {
    const previousGeneratedPrompts = state.chain.map(n => n.question?.prompt).filter(Boolean);
    const resp = await apiFetch('/api/generate-similar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        originalQuestion: baseQuestion.prompt,
        topicName: lastResult?.detectedTopic || baseQuestion.topicName || '中學數學（必修部分）',
        maxMarks: lastResult?.maxMarks || baseQuestion.marks || 5,
        language: els.optLang.value || 'zh',
        difficultyMode,
        errorDiagnosis: lastResult?.errorDiagnosis || '',
        nextPracticeFocus: lastResult?.nextPracticeFocus || '',
        previousGeneratedPrompts
      })
    });
    const data = await parseJsonSafe(resp);
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || '生成類似題目失敗');
    }

    const newQ = {
      ...data.question,
      isGenerated: true,
      verified: Boolean(data.verified)
    };
    startPracticingFollowUpQuestion(newQ, baseQuestion, lastResult);
  } catch (err) {
    if (lastResult) renderGradingReport(lastResult, undefined, baseQuestion);
    els.submitError.hidden = false;
    els.submitError.textContent = err.message || '生成類似題目時發生錯誤';
  } finally {
    state.isGenerating = false;
    document.querySelectorAll('.similar-btn').forEach(b => (b.disabled = false));
  }
}

// ================= PDF MISTAKE NOTEBOOK EXPORT =================
function exportPdfMistakeNotebook(entries, subtitle = '個人數學錯題訂正本') {
  if (!entries || entries.length === 0) {
    alert('目前分類沒有可匯出的紀錄。');
    return;
  }
  const u = state.user || {};
  const studentLabel = isStaffUser()
    ? (u.studentName || u.username)
    : [u.className, u.studentNo ? `(${u.studentNo})` : '', u.studentName || u.username].filter(Boolean).join(' ');
  const dateStr = new Date().toLocaleDateString('zh-HK', { year: 'numeric', month: 'long', day: 'numeric' });
  const brand = state.schoolName ? `${state.schoolName} · 數理閱卷室` : '數理閱卷室';

  const summary = summarizeCommonMistakes(entries);
  const summaryHtml = summary.mistakeCount > 0
    ? `
      <div class="pn-card" style="background:#f8fafc; border-color:#cbd5e1;">
        <div class="pn-card-head"><span>📊 常犯錯誤總結（共 ${summary.mistakeCount} 題未滿分）</span><span>淺 ${summary.byDiff.easy.count} 題 · 中 ${summary.byDiff.medium.count} 題 · 深 ${summary.byDiff.hard.count} 題</span></div>
        ${summary.topTags.length ? `<div class="pn-section-label">【高頻常犯錯因】</div><div class="pn-box">${summary.topTags.map(t => `${escapeHtml(t.tag)}（${t.count} 次）`).join('、')}</div>` : ''}
        ${summary.focusList.length ? `<div class="pn-section-label">【重點改進建議】</div><div class="pn-box">${summary.focusList.map((f, i) => `${i + 1}. ${escapeHtml(f)}`).join('\n')}</div>` : ''}
      </div>
    `
    : '';

  const cardsHtml = entries
    .map((entry, idx) => {
      const q = entry.question || {};
      const r = entry.result || {};
      const mastery = classifyMasteryClient(r.percentage);
      const diff = classifyDifficultyClient(entry);
      const errTags = Array.isArray(r.errorTags) && r.errorTags.length > 0 ? r.errorTags.join('、') : '無明顯錯因';
      return `
        <article class="pn-card">
          <div class="pn-card-head">
            <span>第 ${idx + 1} 題 · ${escapeHtml(getHistoryTopicName(entry))} · 程度：${escapeHtml(diff.fullLabel)}</span>
            <span>${r.scoreEarned ?? 0} / ${r.maxMarks ?? q.marks ?? 5} 分（${r.percentage ?? 0}% · ${escapeHtml(mastery.short)}）</span>
          </div>
          <div class="pn-section-label">【題目】</div>
          <div class="pn-box">${escapeHtml(q.prompt || r.detectedQuestion || '')}</div>
          <div class="pn-section-label">【錯因與診斷】（標籤：${escapeHtml(errTags)}）</div>
          <div class="pn-box">${escapeHtml(r.errorDiagnosis || '')}</div>
          <div class="pn-section-label">【標準參考步驟與答案】</div>
          <div class="pn-box">${escapeHtml(r.workedSolution || q.workedSolution || '')}${r.finalAnswer ? `\n標準答案：${escapeHtml(r.finalAnswer)}` : ''}</div>
          ${r.followUpQuestion?.prompt ? `<div class="pn-section-label">【即時跟進類似題】</div><div class="pn-box">${escapeHtml(r.followUpQuestion.prompt)}</div>` : ''}
          <div class="pn-notes-lines">
            <div class="pn-section-label" style="color:#475569;">【學生訂正與重做欄】</div>
            <div class="pn-line"></div>
            <div class="pn-line"></div>
            <div class="pn-line"></div>
          </div>
        </article>
      `;
    })
    .join('');

  els.printNotebook.innerHTML = `
    <div class="pn-header">
      <div>
        <h1 class="pn-title">${escapeHtml(brand)} · ${escapeHtml(subtitle)}</h1>
        <div class="pn-meta">帳戶：${escapeHtml(studentLabel)} ｜ 共 ${entries.length} 題 ｜ 列印日期：${escapeHtml(dateStr)}</div>
      </div>
      <div class="pn-meta">香港中學數學（必修部分）</div>
    </div>
    ${summaryHtml}
    ${cardsHtml}
  `;

  renderMath(els.printNotebook);
  setTimeout(() => window.print(), 180);
}

// ================= ADMIN: TEACHER ACCOUNT MANAGER =================
async function loadTeachersRoster() {
  try {
    const resp = await apiFetch('/api/admin/teachers');
    const data = await parseJsonSafe(resp);
    if (!resp.ok || !data.ok) throw new Error(data.error || '載入教師名單失敗');
    state.teachersRoster = data.teachers || [];
    renderTeachersTable();
  } catch (err) {
    els.teacherNotice.hidden = false;
    els.teacherNotice.textContent = err.message;
  }
}

function renderTeachersTable() {
  if (!state.teachersRoster.length) {
    els.teachersTbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:var(--ink-muted);">暫無教師帳戶。</td></tr>';
    return;
  }
  els.teachersTbody.innerHTML = state.teachersRoster
    .map(t => `
      <tr>
        <td style="font-weight:700;">${escapeHtml(t.studentName)}</td>
        <td style="font-family:var(--font-mono);">${escapeHtml(t.username)}</td>
        <td style="font-family:var(--font-mono);">${t.studentCount ?? 0} 位學生</td>
        <td><span class="status-badge-sm ${t.active ? 'is-active' : 'is-disabled'}">${t.active ? '正常' : '已停用'}</span></td>
        <td>
          <div class="action-cell">
            <button type="button" class="btn-xs" data-t-act="reset" data-tid="${escapeHtml(t.id)}" data-tname="${escapeHtml(t.studentName)}">重設密碼</button>
            <button type="button" class="btn-xs" data-t-act="toggle" data-tid="${escapeHtml(t.id)}">${t.active ? '停用' : '啟用'}</button>
            <button type="button" class="btn-xs is-danger" data-t-act="delete" data-tid="${escapeHtml(t.id)}" data-tname="${escapeHtml(t.studentName)}">刪除</button>
          </div>
        </td>
      </tr>
    `)
    .join('');

  els.teachersTbody.querySelectorAll('[data-t-act]').forEach(btn => {
    btn.addEventListener('click', () => handleTeacherRowAction(btn.dataset.tAct, btn.dataset.tid, btn.dataset.tname));
  });
}

async function handleAddTeacher(e) {
  e.preventDefault();
  els.teacherNotice.hidden = true;
  try {
    const resp = await apiFetch('/api/admin/teachers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentName: els.newTName.value.trim(),
        username: els.newTUser.value.trim(),
        password: els.newTPass.value.trim() || 'yckmc2026'
      })
    });
    const data = await parseJsonSafe(resp);
    if (!resp.ok || !data.ok) throw new Error(data.error || '新增教師失敗');
    els.teacherNotice.hidden = false;
    els.teacherNotice.textContent = `✓ 已建立教師帳戶「${data.teacher.studentName}」（帳號：${data.teacher.username}，初始密碼：${data.initialPassword}）。`;
    els.newTName.value = '';
    els.newTUser.value = '';
    await loadTeachersRoster();
  } catch (err) {
    els.teacherNotice.hidden = false;
    els.teacherNotice.textContent = `✕ ${err.message}`;
  }
}

async function handleTeacherRowAction(act, id, name) {
  els.teacherNotice.hidden = true;
  try {
    const payload = { id };
    if (act === 'delete') {
      if (!confirm(`確定要刪除教師「${name}」的帳戶嗎？`)) return;
      payload.action = 'delete';
    } else if (act === 'reset') {
      const newPass = prompt(`請輸入教師「${name}」的新密碼（至少 4 位字元）：`, 'yckmc2026');
      if (!newPass) return;
      payload.action = 'reset-password';
      payload.newPassword = newPass.trim();
    } else if (act === 'toggle') {
      payload.action = 'toggle-active';
    }
    const resp = await apiFetch('/api/admin/teachers/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(resp);
    if (!resp.ok || !data.ok) throw new Error(data.error || '操作失敗');
    els.teacherNotice.hidden = false;
    els.teacherNotice.textContent = act === 'delete'
      ? `✓ 已刪除教師「${name}」帳戶。`
      : act === 'reset'
      ? `✓ 已重設教師「${name}」的登入密碼。`
      : `✓ 已更新教師帳戶狀態。`;
    await loadTeachersRoster();
  } catch (err) {
    els.teacherNotice.hidden = false;
    els.teacherNotice.textContent = `✕ ${err.message}`;
  }
}

// ================= STAFF: STUDENT ACCOUNT MANAGER =================
function setStudentsTab(tab) {
  const isBulk = tab === 'bulk';
  els.tabStuSingle.classList.toggle('is-active', !isBulk);
  els.tabStuBulk.classList.toggle('is-active', isBulk);
  els.panelStuSingle.hidden = isBulk;
  els.panelStuBulk.hidden = !isBulk;
}

async function loadStudentsRoster() {
  try {
    const resp = await apiFetch('/api/teacher/students');
    const data = await parseJsonSafe(resp);
    if (!resp.ok || !data.ok) throw new Error(data.error || '載入學生名單失敗');
    state.studentsRoster = data.students || [];

    const classes = Array.from(new Set(state.studentsRoster.map(s => s.className || '未填班別'))).sort();
    const prev = els.stuFilterClass.value || 'all';
    els.stuFilterClass.innerHTML = '<option value="all">全部班別</option>' + classes.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    if ([...els.stuFilterClass.options].some(o => o.value === prev)) els.stuFilterClass.value = prev;

    renderStudentsTable();
  } catch (err) {
    els.stuNotice.hidden = false;
    els.stuNotice.textContent = err.message;
  }
}

function buildStudentDefaultCode(className, studentNo) {
  const cls = String(className || '').trim().toUpperCase().replace(/\s+/g, '');
  const noStr = String(studentNo || '').trim();
  const paddedNo = /^\d+$/.test(noStr) ? noStr.padStart(2, '0') : noStr.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return `${cls}${paddedNo}`;
}

function buildStudentDefaultPassword(className, studentNo, fallbackUsername = '') {
  const code = buildStudentDefaultCode(className, studentNo) || String(fallbackUsername || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return code ? `YCK${code}` : 'YCK2026';
}

function updateNewStudentDefaultPreview() {
  const code = buildStudentDefaultCode(els.newStuClass?.value, els.newStuNo?.value);
  if (els.newStuUser) {
    els.newStuUser.placeholder = code ? `自動：${code}` : '自動：如 5C01';
  }
  if (els.newStuPass) {
    els.newStuPass.placeholder = code ? `自動：YCK${code}` : '自動：如 YCK5C01';
  }
}

function renderStudentsTable() {
  const ownerFilter = els.stuFilterOwner.value || 'all';
  const cls = els.stuFilterClass.value || 'all';
  const q = els.stuSearchInput.value.trim().toLowerCase();
  const myUser = state.user?.username || '';

  const rows = state.studentsRoster.filter(s => {
    const okOwner = ownerFilter === 'all' || s.createdBy === myUser;
    const okCls = cls === 'all' || (s.className || '未填班別') === cls;
    const okQ = !q || s.studentName.toLowerCase().includes(q) || s.username.toLowerCase().includes(q) || String(s.studentNo || '').includes(q);
    return okOwner && okCls && okQ;
  });

  if (!rows.length) {
    els.studentsTbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:var(--ink-muted);">暫無符合條件的學生帳戶，可於上方新增或批量匯入。</td></tr>';
    return;
  }

  els.studentsTbody.innerHTML = rows
    .map(s => {
      const displayUser = String(s.username || '').toUpperCase();
      const defaultPass = buildStudentDefaultPassword(s.className, s.studentNo, s.username);
      const actionsHtml = s.canManage
        ? `<div class="action-cell">
            <button type="button" class="btn-xs" data-stu-act="reset" data-sid="${escapeHtml(s.id)}" data-sname="${escapeHtml(s.studentName)}" data-defpass="${escapeHtml(defaultPass)}">重設密碼</button>
            <button type="button" class="btn-xs" data-stu-act="toggle" data-sid="${escapeHtml(s.id)}">${s.active ? '停用' : '啟用'}</button>
            <button type="button" class="btn-xs is-danger" data-stu-act="delete" data-sid="${escapeHtml(s.id)}" data-sname="${escapeHtml(s.studentName)}">刪除</button>
          </div>`
        : `<div class="action-cell">
            <button type="button" class="btn-xs" data-stu-act="reset" data-sid="${escapeHtml(s.id)}" data-sname="${escapeHtml(s.studentName)}" data-defpass="${escapeHtml(defaultPass)}">重設密碼</button>
          </div>`;

      return `
        <tr>
          <td style="font-weight:700;">${escapeHtml(s.className)}</td>
          <td style="font-family:var(--font-mono);">${escapeHtml(s.studentNo || '—')}</td>
          <td style="font-weight:600;">${escapeHtml(s.studentName)}</td>
          <td style="font-family:var(--font-mono);">${escapeHtml(displayUser)}</td>
          <td>${escapeHtml(s.createdByName || s.createdBy || '—')}</td>
          <td style="font-family:var(--font-mono);">${s.attempts} 題 / ${s.avgPct !== null ? `${s.avgPct}%` : '—'}</td>
          <td><span class="status-badge-sm ${s.active ? 'is-active' : 'is-disabled'}">${s.active ? '正常' : '已停用'}</span></td>
          <td>${actionsHtml}</td>
        </tr>
      `;
    })
    .join('');

  els.studentsTbody.querySelectorAll('[data-stu-act]').forEach(btn => {
    btn.addEventListener('click', () => handleStudentRowAction(btn.dataset.stuAct, btn.dataset.sid, btn.dataset.sname, btn.dataset.defpass));
  });
}

async function handleAddSingleStudent(e) {
  e.preventDefault();
  els.stuNotice.hidden = true;
  try {
    const resp = await apiFetch('/api/teacher/students', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        className: els.newStuClass.value.trim(),
        studentNo: els.newStuNo.value.trim(),
        studentName: els.newStuName.value.trim(),
        username: els.newStuUser.value.trim(),
        password: els.newStuPass.value.trim()
      })
    });
    const data = await parseJsonSafe(resp);
    if (!resp.ok || !data.ok) throw new Error(data.error || '新增學生失敗');

    els.stuNotice.hidden = false;
    els.stuNotice.textContent = `✓ 已建立學生「${data.student.className} ${data.student.studentName}」（帳號：${String(data.student.username || '').toUpperCase()}，初始密碼：${data.initialPassword}）。`;
    els.newStuNo.value = '';
    els.newStuName.value = '';
    els.newStuUser.value = '';
    els.newStuPass.value = '';
    updateNewStudentDefaultPreview();
    await loadStudentsRoster();
  } catch (err) {
    els.stuNotice.hidden = false;
    els.stuNotice.textContent = `✕ ${err.message}`;
  }
}

async function handleBulkImportStudents() {
  els.stuNotice.hidden = true;
  els.btnRunBulkImport.disabled = true;
  try {
    const resp = await apiFetch('/api/teacher/students/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        linesText: els.bulkStuText.value,
        defaultPassword: els.bulkDefaultPass.value.trim()
      })
    });
    const data = await parseJsonSafe(resp);
    if (!resp.ok || !data.ok) throw new Error(data.error || '批量匯入失敗');

    state.lastBulkCreated = data.created || [];
    els.btnDownloadBulkCsv.hidden = state.lastBulkCreated.length === 0;
    els.stuNotice.hidden = false;
    els.stuNotice.textContent = `✓ 成功建立 ${state.lastBulkCreated.length} 個學生帳戶${data.skipped?.length ? `（略過 ${data.skipped.length} 筆重複或格式異常）` : ''}！可點擊「下載剛建立帳號密碼表」派發給學生。`;
    els.bulkStuText.value = '';
    await loadStudentsRoster();
  } catch (err) {
    els.stuNotice.hidden = false;
    els.stuNotice.textContent = `✕ ${err.message}`;
  } finally {
    els.btnRunBulkImport.disabled = false;
  }
}

function updateBatchGenPreview() {
  if (!els.genStuPreview) return;
  const cls = String(els.genStuClass?.value || '').trim().toUpperCase().replace(/\s+/g, '');
  const count = Number.parseInt(String(els.genStuCount?.value || ''), 10);
  const startNo = Number.parseInt(String(els.genStuStartNo?.value || '1'), 10) || 1;
  if (!cls) {
    els.genStuPreview.textContent = '預設帳號為「班別＋班號」、預設密碼為「YCK＋班別＋班號」（例如：5C01 / YCK5C01）。';
    return;
  }
  if (!Number.isInteger(count) || count < 1 || count > 40) {
    els.genStuPreview.textContent = '⚠ 生成數量必須為 1 至 40 之間（每次上限不多於 40 個）。';
    return;
  }
  const firstCode = buildStudentDefaultCode(cls, String(startNo));
  const lastCode = buildStudentDefaultCode(cls, String(startNo + count - 1));
  const customPass = els.bulkDefaultPass?.value.trim();
  const passText = customPass ? `統一密碼 ${customPass}` : `密碼 YCK${firstCode} 至 YCK${lastCode}`;
  els.genStuPreview.textContent = count === 1
    ? `將生成：${firstCode}（${customPass ? `密碼 ${customPass}` : `密碼 YCK${firstCode}`}），共 1 個帳戶。`
    : `將生成：${firstCode} 至 ${lastCode}（${passText}），共 ${count} 個帳戶。`;
}

async function handleBatchGenerateStudents(e) {
  e.preventDefault();
  els.stuNotice.hidden = true;
  const className = els.genStuClass.value.trim();
  const count = Number.parseInt(els.genStuCount.value, 10);
  const startNo = Number.parseInt(els.genStuStartNo.value || '1', 10) || 1;

  if (!className) {
    els.stuNotice.hidden = false;
    els.stuNotice.textContent = '✕ 請輸入班別（例如：5C）。';
    return;
  }
  if (!Number.isInteger(count) || count < 1 || count > 40) {
    els.stuNotice.hidden = false;
    els.stuNotice.textContent = '✕ 每次批量生成數量上限為 40 個，請輸入 1 至 40 之間的整數。';
    return;
  }

  els.btnRunBatchGen.disabled = true;
  try {
    const resp = await apiFetch('/api/teacher/students/batch-generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        className,
        count,
        startNo,
        defaultPassword: els.bulkDefaultPass.value.trim()
      })
    });
    const data = await parseJsonSafe(resp);
    if (!resp.ok || !data.ok) throw new Error(data.error || '批量生成失敗');

    state.lastBulkCreated = data.created || [];
    els.btnDownloadBulkCsv.hidden = state.lastBulkCreated.length === 0;
    els.stuNotice.hidden = false;
    els.stuNotice.textContent = `✓ 成功批量生成 ${state.lastBulkCreated.length} 個學生帳戶${data.skipped?.length ? `（略過 ${data.skipped.length} 個已存在帳號）` : ''}！可點擊「下載剛建立帳號密碼表 (CSV)」派發給學生。`;
    await loadStudentsRoster();
  } catch (err) {
    els.stuNotice.hidden = false;
    els.stuNotice.textContent = `✕ ${err.message}`;
  } finally {
    els.btnRunBatchGen.disabled = false;
  }
}

function downloadBulkCredentialsCsv() {
  if (!state.lastBulkCreated.length) return;
  const headers = ['班別', '班號', '姓名', '登入帳號', '初始密碼'];
  const rows = state.lastBulkCreated.map(s => [s.className, s.studentNo, s.studentName, String(s.username || '').toUpperCase(), s.initialPassword]);
  const csv = '\uFEFF' + [headers, ...rows].map(r => r.map(escapeCsvCell).join(',')).join('\r\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `student-accounts-${new Date().toISOString().slice(0, 10)}.csv`);
}

async function handleStudentRowAction(act, id, name, defaultPass = '') {
  els.stuNotice.hidden = true;
  try {
    const payload = { id };
    if (act === 'delete') {
      if (!confirm(`確定要刪除學生「${name}」的帳戶嗎？（過往作答統計紀錄會保留）`)) return;
      payload.action = 'delete';
    } else if (act === 'reset') {
      const suggested = defaultPass || 'YCK2026';
      const newPass = prompt(`請輸入學生「${name}」的新密碼（預設為 ${suggested}，至少 4 位字元）：`, suggested);
      if (!newPass) return;
      payload.action = 'reset-password';
      payload.newPassword = newPass.trim();
    } else if (act === 'toggle') {
      payload.action = 'toggle-active';
    }

    const resp = await apiFetch('/api/teacher/students/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(resp);
    if (!resp.ok || !data.ok) throw new Error(data.error || '操作失敗');

    els.stuNotice.hidden = false;
    els.stuNotice.textContent = act === 'delete'
      ? `✓ 已刪除學生「${name}」帳戶。`
      : act === 'reset'
      ? `✓ 已重設學生「${name}」的登入密碼${data.newPassword ? `為 ${data.newPassword}` : ''}。`
      : `✓ 已更新學生帳戶狀態。`;
    await loadStudentsRoster();
  } catch (err) {
    els.stuNotice.hidden = false;
    els.stuNotice.textContent = `✕ ${err.message}`;
  }
}

async function handleDriveRosterSync(direction) {
  els.stuNotice.hidden = false;
  els.stuNotice.textContent = direction === 'restore' ? '正在從學校 Google Drive 還原帳戶與紀錄...' : '正在將全部帳戶備份至學校 Google Drive...';
  try {
    const resp = await apiFetch('/api/teacher/students/sync-drive', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ direction })
    });
    const data = await parseJsonSafe(resp);
    if (!resp.ok || !data.ok) throw new Error(data.error || 'Google Drive 同步失敗');
    els.stuNotice.textContent = direction === 'restore'
      ? `✓ 已從學校 Google Drive 還原 ${data.restoredUsers} 個帳戶及 ${data.restoredRecords} 筆作答紀錄！`
      : `✓ 已成功備份 ${data.savedUsers} 個帳戶至學校 Google Drive「學生帳戶備份」工作表！`;
    await loadStudentsRoster();
  } catch (err) {
    els.stuNotice.textContent = `✕ ${err.message}`;
  }
}

// ================= STAFF: CLASS & STUDENT ANALYTICS (MULTI-DIMENSION INDIVIDUAL QUERY) =================
function buildAnalyticsQueryParams() {
  const params = new URLSearchParams();
  params.set('scope', els.analyticsScopeFilter?.value || 'all');
  params.set('className', els.analyticsClassFilter?.value || 'all');
  params.set('username', els.analyticsStudentSelect?.value || 'all');
  const stuQ = els.analyticsStudentSearch?.value.trim() || '';
  if (stuQ) params.set('student', stuQ);
  params.set('topic', els.analyticsTopicFilter?.value || 'all');
  params.set('difficulty', els.analyticsDiffFilter?.value || 'all');
  params.set('mastery', els.analyticsMasteryFilter?.value || 'all');
  const df = els.analyticsDateFrom?.value || '';
  const dt = els.analyticsDateTo?.value || '';
  if (df) params.set('dateFrom', df);
  if (dt) params.set('dateTo', dt);
  return params;
}

function resetAnalyticsFilters() {
  if (els.analyticsScopeFilter) els.analyticsScopeFilter.value = 'all';
  if (els.analyticsClassFilter) els.analyticsClassFilter.value = 'all';
  if (els.analyticsStudentSelect) els.analyticsStudentSelect.value = 'all';
  if (els.analyticsStudentSearch) els.analyticsStudentSearch.value = '';
  if (els.analyticsTopicFilter) els.analyticsTopicFilter.value = 'all';
  if (els.analyticsDiffFilter) els.analyticsDiffFilter.value = 'all';
  if (els.analyticsMasteryFilter) els.analyticsMasteryFilter.value = 'all';
  if (els.analyticsDateFrom) els.analyticsDateFrom.value = '';
  if (els.analyticsDateTo) els.analyticsDateTo.value = '';
  loadAndRenderAnalytics();
}

function renderActiveAnalyticsQueryBanner(studentOptions = []) {
  if (!els.analyticsActiveQuery) return;
  const parts = [];
  if (els.analyticsScopeFilter?.value === 'mine') parts.push('範圍：我新增的學生');
  if (els.analyticsClassFilter?.value && els.analyticsClassFilter.value !== 'all') {
    parts.push(`班別：${els.analyticsClassFilter.value}`);
  }
  const selUser = els.analyticsStudentSelect?.value || 'all';
  if (selUser !== 'all') {
    const found = studentOptions.find(s => s.username === selUser);
    parts.push(`個別學生：${found ? `${found.className} ${found.studentNo ? `(${found.studentNo}) ` : ''}${found.studentName} (${found.username.toUpperCase()})` : selUser.toUpperCase()}`);
  }
  const q = els.analyticsStudentSearch?.value.trim() || '';
  if (q) parts.push(`關鍵字：${q}`);
  if (els.analyticsTopicFilter?.value && els.analyticsTopicFilter.value !== 'all') {
    parts.push(`課題：${els.analyticsTopicFilter.value}`);
  }
  const diffMap = { easy: '淺（基礎）', medium: '中（標準）', hard: '深（進階）' };
  if (els.analyticsDiffFilter?.value && els.analyticsDiffFilter.value !== 'all') {
    parts.push(`程度：${diffMap[els.analyticsDiffFilter.value] || els.analyticsDiffFilter.value}`);
  }
  const masteryMap = { followup: '需要跟進 (<50%)', partial: '部分正確 (50%+)', full: '完全正確 (滿分)' };
  if (els.analyticsMasteryFilter?.value && els.analyticsMasteryFilter.value !== 'all') {
    parts.push(`掌握度：${masteryMap[els.analyticsMasteryFilter.value] || els.analyticsMasteryFilter.value}`);
  }
  const df = els.analyticsDateFrom?.value || '';
  const dt = els.analyticsDateTo?.value || '';
  if (df || dt) parts.push(`日期：${df || '不限'} 至 ${dt || '不限'}`);

  if (parts.length === 0) {
    els.analyticsActiveQuery.hidden = true;
    return;
  }
  els.analyticsActiveQuery.hidden = false;
  els.analyticsActiveQuery.innerHTML = `
    <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
      <span>🔎 正分別查詢：${parts.map(p => `<span class="query-pill">${escapeHtml(p)}</span>`).join(' ')}</span>
      <button type="button" class="btn-xs" id="btn-clear-active-query">返回全部數據</button>
    </div>
  `;
  const clearBtn = document.getElementById('btn-clear-active-query');
  if (clearBtn) clearBtn.addEventListener('click', resetAnalyticsFilters);
}

async function loadAndRenderAnalytics() {
  const prevClass = els.analyticsClassFilter?.value || 'all';
  const prevStu = els.analyticsStudentSelect?.value || 'all';
  const prevTopic = els.analyticsTopicFilter?.value || 'all';
  els.analyticsSyncBanner.hidden = true;

  try {
    const qs = buildAnalyticsQueryParams().toString();
    const resp = await apiFetch(`/api/analytics?${qs}`);
    const data = await parseJsonSafe(resp);
    if (!resp.ok || !data.ok) throw new Error(data.error || '載入統計失敗');

    const a = data.analytics;
    els.analyticsClassFilter.innerHTML =
      '<option value="all">全部班別</option>' +
      (a.classes || []).map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    if ([...els.analyticsClassFilter.options].some(o => o.value === prevClass)) {
      els.analyticsClassFilter.value = prevClass;
    }

    if (els.analyticsStudentSelect) {
      const sOpts = a.studentOptions || [];
      els.analyticsStudentSelect.innerHTML =
        '<option value="all">全部個別學生</option>' +
        sOpts
          .map(s => `<option value="${escapeHtml(s.username)}">${escapeHtml(s.className)} ${escapeHtml(s.studentNo ? `(${s.studentNo}) ` : '')}${escapeHtml(s.studentName)} (${escapeHtml(s.username.toUpperCase())})</option>`)
          .join('');
      if ([...els.analyticsStudentSelect.options].some(o => o.value === prevStu)) {
        els.analyticsStudentSelect.value = prevStu;
      }
    }

    if (els.analyticsTopicFilter) {
      els.analyticsTopicFilter.innerHTML =
        '<option value="all">全部課題</option>' +
        (a.topics || []).map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('');
      if ([...els.analyticsTopicFilter.options].some(o => o.value === prevTopic)) {
        els.analyticsTopicFilter.value = prevTopic;
      }
    }

    renderActiveAnalyticsQueryBanner(a.studentOptions || []);

    els.kpiTotal.textContent = String(a.totalSubmissions);
    els.kpiAvg.textContent = `${a.avgPct}%`;
    els.kpiFull.textContent = String(a.fullCount ?? 0);
    els.kpiPartial.textContent = String(a.partialCount ?? 0);
    els.kpiFollowup.textContent = String(a.followupCount ?? 0);

    if (!a.errorStats.length) {
      els.analyticsErrorBars.innerHTML = '<div style="font-size:13px; color:var(--ink-muted); padding:10px 0;">暫無錯因紀錄。</div>';
    } else {
      const maxC = a.errorStats[0].count || 1;
      els.analyticsErrorBars.innerHTML = a.errorStats
        .map(item => `
          <div class="bar-row">
            <div>
              <div style="font-weight:600; color:var(--ink-primary);">${escapeHtml(item.tag)}</div>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.round((item.count / maxC) * 100)}%;"></div></div>
            </div>
            <div style="text-align:right; font-family:var(--font-mono); font-weight:700;">${item.count} 次</div>
          </div>
        `)
        .join('');
    }

    if (!a.topicStats.length) {
      els.analyticsTopicTbody.innerHTML = '<tr><td colspan="4" style="text-align:center; color:var(--ink-muted);">暫無符合條件的作答資料</td></tr>';
    } else {
      els.analyticsTopicTbody.innerHTML = a.topicStats
        .map(t => `
          <tr>
            <td>
              <button type="button" class="link-btn-inline" data-drill-topic="${escapeHtml(t.topicName)}" title="點擊只查此課題">${escapeHtml(t.topicName)}</button>
            </td>
            <td style="font-family:var(--font-mono);">${t.attempts}</td>
            <td style="font-family:var(--font-mono); font-weight:700; color:${t.avgPct >= 80 ? 'var(--success-ink)' : t.avgPct < 50 ? 'var(--danger-ink)' : 'var(--warn-ink)'};">${t.avgPct}%</td>
            <td>${escapeHtml(t.topError)}</td>
          </tr>
        `)
        .join('');
      els.analyticsTopicTbody.querySelectorAll('[data-drill-topic]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (els.analyticsTopicFilter) {
            els.analyticsTopicFilter.value = btn.dataset.drillTopic;
            loadAndRenderAnalytics();
          }
        });
      });
    }

    if (!a.studentStats || !a.studentStats.length) {
      els.analyticsStudentTbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:var(--ink-muted);">暫無符合條件的學生練習紀錄。</td></tr>';
    } else {
      const currentSelectedUser = els.analyticsStudentSelect?.value || 'all';
      els.analyticsStudentTbody.innerHTML = a.studentStats
        .map(s => {
          const isSelected = s.username && currentSelectedUser === s.username;
          return `
            <tr>
              <td style="font-weight:700;">${escapeHtml(s.className)} ${escapeHtml(s.studentNo ? `(${s.studentNo})` : '')}</td>
              <td><strong>${escapeHtml(s.studentName)}</strong> <span style="font-family:var(--font-mono); color:var(--ink-muted); font-size:11.5px;">${escapeHtml(s.username ? s.username.toUpperCase() : '')}</span></td>
              <td style="font-family:var(--font-mono);">${s.attempts}</td>
              <td style="font-family:var(--font-mono); font-weight:700; color:${s.avgPct >= 80 ? 'var(--success-ink)' : s.avgPct < 50 ? 'var(--danger-ink)' : 'var(--warn-ink)'};">${s.avgPct}%</td>
              <td style="font-family:var(--font-mono); font-size:12px;">
                <span style="color:var(--success-ink); font-weight:700;">✓${s.fullCount ?? 0}</span> /
                <span style="color:var(--warn-ink); font-weight:700;">◐${s.partialCount ?? 0}</span> /
                <span style="color:var(--danger-ink); font-weight:700;">⚠${s.followupCount ?? 0}</span>
              </td>
              <td>${escapeHtml(s.weakestTopic)}</td>
              <td>
                ${s.username
                  ? `<button type="button" class="btn-xs" data-drill-student="${escapeHtml(s.username)}">${isSelected ? '查看全部' : '單獨查詢'}</button>`
                  : '—'}
              </td>
            </tr>
          `;
        })
        .join('');
      els.analyticsStudentTbody.querySelectorAll('[data-drill-student]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (!els.analyticsStudentSelect) return;
          const target = btn.dataset.drillStudent;
          els.analyticsStudentSelect.value = els.analyticsStudentSelect.value === target ? 'all' : target;
          loadAndRenderAnalytics();
        });
      });
    }

    if (!a.recentRecords.length) {
      els.analyticsRecordsTbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:var(--ink-muted);">暫無符合條件的提交紀錄。</td></tr>';
    } else {
      els.analyticsRecordsTbody.innerHTML = a.recentRecords
        .map(r => {
          const dt = new Date(r.createdAt).toLocaleString('zh-HK', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
          const tags = Array.isArray(r.errorTags) && r.errorTags.length ? r.errorTags.join('、') : '—';
          const m = classifyMasteryClient(r.percentage);
          const diffCls = r.difficultyLevel === 'easy' ? 'is-easy' : r.difficultyLevel === 'hard' ? 'is-hard' : 'is-medium';
          const diffText = r.difficultyName || (r.difficultyLevel === 'easy' ? '淺' : r.difficultyLevel === 'hard' ? '深' : '中');
          return `
            <tr>
              <td style="white-space:nowrap; font-family:var(--font-mono);">${escapeHtml(dt)}</td>
              <td>${escapeHtml(r.className)} ${escapeHtml(r.studentNo ? `(${r.studentNo})` : '')} ${escapeHtml(r.studentName)}</td>
              <td>${escapeHtml(r.topicName)}</td>
              <td><span class="diff-badge ${diffCls}">${escapeHtml(diffText)}</span></td>
              <td style="font-family:var(--font-mono); font-weight:700;">${r.scoreEarned}/${r.maxMarks} (${r.percentage}%)</td>
              <td><span class="mastery-pill ${m.cls}">${m.icon} ${m.short}</span></td>
              <td>${escapeHtml(tags)}</td>
              <td style="font-weight:700; color:${r.syncedToDrive ? 'var(--success-ink)' : 'var(--ink-muted)'};">${r.syncedToDrive ? '✓ 已同步' : '待同步'}</td>
            </tr>
          `;
        })
        .join('');
    }
  } catch (err) {
    els.analyticsSyncBanner.hidden = false;
    els.analyticsSyncBanner.textContent = err.message || '載入統計失敗';
  }
}

async function handleExportCsvAuthenticated() {
  try {
    const qs = buildAnalyticsQueryParams().toString();
    const resp = await apiFetch(`/api/analytics/export.csv?${qs}`);
    if (!resp.ok) throw new Error('匯出 CSV 失敗');
    const blob = await resp.blob();
    downloadBlob(blob, `math-class-analytics-${new Date().toISOString().slice(0, 10)}.csv`);
  } catch (err) {
    els.analyticsSyncBanner.hidden = false;
    els.analyticsSyncBanner.textContent = err.message;
  }
}

async function handleSyncAllToDrive() {
  els.btnSyncAllDrive.disabled = true;
  els.analyticsSyncBanner.hidden = false;
  els.analyticsSyncBanner.textContent = '正在將本地統計紀錄同步至學校 Google Drive...';
  try {
    const resp = await apiFetch('/api/gdrive/sync-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    const data = await parseJsonSafe(resp);
    if (!resp.ok || !data.ok) throw new Error(data.error || '同步失敗，請先於設定連結學校 Google Drive');
    els.analyticsSyncBanner.textContent = `✓ 同步成功！新增寫入 ${data.appended ?? 0} 筆紀錄至學校 Google Drive${data.spreadsheetName ? `「${data.spreadsheetName}」` : ''}。`;
    await loadAndRenderAnalytics();
  } catch (err) {
    els.analyticsSyncBanner.textContent = err.message;
  } finally {
    els.btnSyncAllDrive.disabled = false;
  }
}

// ================= ADMIN: SETTINGS MODAL =================
function setSettingsTab(tab) {
  const isDrive = tab === 'gdrive';
  els.tabCfgAi.classList.toggle('is-active', !isDrive);
  els.tabCfgGdrive.classList.toggle('is-active', isDrive);
  els.panelCfgAi.hidden = isDrive;
  els.panelCfgGdrive.hidden = !isDrive;
  if (isDrive && !state.gasScriptCode) loadGasScriptPreview();
}

async function loadGasScriptPreview() {
  try {
    const resp = await apiFetch('/api/gdrive/script');
    const data = await parseJsonSafe(resp);
    if (data.ok && data.code) {
      state.gasScriptCode = data.code;
      els.gasCodePreview.textContent = data.code;
    }
  } catch {
    els.gasCodePreview.textContent = '無法載入 Code.gs。';
  }
}

function syncProviderFields(provider) {
  const isOpenai = provider === 'openai';
  els.cfgGeminiFields.hidden = isOpenai;
  els.cfgOpenaiFields.hidden = !isOpenai;
}

async function openSettingsModal(initialTab = 'ai') {
  if (!isAdminUser()) return;
  await fetchAdminServerStatus();
  const s = state.serverStatus || {};
  const provider = s.provider || 'gemini';
  const radio = document.querySelector(`input[name="ai-provider"][value="${provider}"]`);
  if (radio) radio.checked = true;
  syncProviderFields(provider);

  els.cfgSchoolName.value = s.schoolName || state.schoolName || '';
  els.cfgGeminiKey.value = '';
  const modelVal = s.geminiModel || 'gemini-3.5-flash-lite';
  if ([...els.cfgGeminiModel.options].some(o => o.value === modelVal)) {
    els.cfgGeminiModel.value = modelVal;
  }
  els.cfgOpenaiBase.value = s.openaiBaseUrl || 'https://api.openai.com/v1';
  els.cfgOpenaiKey.value = '';
  els.cfgOpenaiModel.value = s.openaiModel || 'gpt-4o-mini';

  els.cfgGdriveUrl.value = s.gdriveWebhookUrl || '';
  els.cfgGdriveSecret.value = '';
  els.cfgGdriveAutoSync.checked = s.gdriveAutoSync !== false;
  els.gdriveTestResult.hidden = true;

  els.serverGeminiHint.textContent = s.hasServerGeminiKey
    ? `伺服器已保存 Gemini Key（${s.geminiKeyMasked}）；如無需更改可留空。`
    : '建議同時設於 Vercel 環境變數 GEMINI_API_KEY，確保重新部署後永不遺失。';
  els.serverOpenaiHint.textContent = s.hasServerOpenaiKey
    ? `伺服器已保存 OpenAI Key（${s.openaiKeyMasked}）；如無需更改可留空。`
    : '支援 OpenAI、OpenRouter、DeepSeek 等相容介面。';

  setSettingsTab(initialTab);
  els.settingsModal.hidden = false;
}

async function handleTestGdrive() {
  els.gdriveTestResult.hidden = false;
  els.gdriveTestResult.textContent = '正在連線至學校 Google Drive Apps Script 測試...';
  try {
    const resp = await apiFetch('/api/gdrive/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gdriveWebhookUrl: els.cfgGdriveUrl.value.trim(),
        gdriveSecret: els.cfgGdriveSecret.value.trim() || undefined
      })
    });
    const data = await parseJsonSafe(resp);
    if (!resp.ok || !data.ok) throw new Error(data.error || '測試連線失敗');
    els.gdriveTestResult.textContent = `✓ 連線成功！試算表：「${data.spreadsheetName}」（現有 ${data.existingRows ?? 0} 筆作答紀錄、${data.existingUsers ?? 0} 筆備份帳戶）。`;
  } catch (err) {
    els.gdriveTestResult.textContent = `✕ ${err.message}`;
  }
}

async function handleCopyGasScript() {
  if (!state.gasScriptCode) await loadGasScriptPreview();
  if (!state.gasScriptCode) return;
  try {
    await navigator.clipboard.writeText(state.gasScriptCode);
    els.gdriveTestResult.hidden = false;
    els.gdriveTestResult.textContent = '✓ 已複製最新 v3 Code.gs 完整腳本！';
  } catch {
    els.gdriveTestResult.hidden = false;
    els.gdriveTestResult.textContent = '請展開下方預覽手動複製程式碼。';
  }
}

async function handleSaveSettings() {
  const provider = document.querySelector('input[name="ai-provider"]:checked')?.value || 'gemini';
  const payload = {
    schoolName: els.cfgSchoolName.value.trim(),
    provider,
    geminiModel: els.cfgGeminiModel.value,
    openaiBaseUrl: els.cfgOpenaiBase.value.trim() || 'https://api.openai.com/v1',
    openaiModel: els.cfgOpenaiModel.value.trim() || 'gpt-4o-mini',
    gdriveWebhookUrl: els.cfgGdriveUrl.value.trim(),
    gdriveAutoSync: els.cfgGdriveAutoSync.checked,
    gdriveIncludeImages: false
  };
  if (els.cfgGeminiKey.value.trim()) payload.geminiApiKey = els.cfgGeminiKey.value.trim();
  if (els.cfgOpenaiKey.value.trim()) payload.openaiApiKey = els.cfgOpenaiKey.value.trim();
  if (els.cfgGdriveSecret.value.trim()) payload.gdriveSecret = els.cfgGdriveSecret.value.trim();

  try {
    const resp = await apiFetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const saved = await parseJsonSafe(resp);
    if (!resp.ok || !saved.ok) throw new Error(saved.error || '儲存設定失敗');
    state.serverStatus = saved;
    applyBrandName(saved.schoolName || '');
    updateAdminStatusBadges();
    els.settingsModal.hidden = true;
  } catch (err) {
    alert(err.message);
  }
}

// ================= CHANGE PASSWORD =================
async function handleChangePassword(e) {
  e.preventDefault();
  els.pwdMsg.hidden = true;
  const oldPassword = els.pwdOld.value;
  const newPassword = els.pwdNew.value.trim();
  const confirmPwd = els.pwdConfirm.value.trim();

  if (newPassword !== confirmPwd) {
    els.pwdMsg.hidden = false;
    els.pwdMsg.textContent = '兩次輸入的新密碼不一致，請重新檢查。';
    return;
  }

  try {
    const resp = await apiFetch('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ oldPassword, newPassword })
    });
    const data = await parseJsonSafe(resp);
    if (!resp.ok || !data.ok) throw new Error(data.error || '更改密碼失敗');
    els.pwdMsg.hidden = false;
    els.pwdMsg.textContent = '✓ 密碼已成功更新！';
    els.pwdOld.value = '';
    els.pwdNew.value = '';
    els.pwdConfirm.value = '';
  } catch (err) {
    els.pwdMsg.hidden = false;
    els.pwdMsg.textContent = `✕ ${err.message}`;
  }
}

// ================= REQUIREMENT 6: 3-TIER PERSONAL MISTAKE NOTEBOOK DRAWER (BY TOPIC + 淺中深 + COMMON MISTAKES) =================
function getHistoryTopicName(item) {
  return String(item?.result?.detectedTopic || item?.question?.topicName || item?.question?.title || '中學數學（必修部分）').trim() || '中學數學（必修部分）';
}

function classifyDifficultyClient(item) {
  const r = item?.result || {};
  const q = item?.question || {};
  const raw = `${r.difficultyLevel || ''} ${r.difficultyName || ''} ${q.difficultyLabel || ''}`.trim().toLowerCase();
  if (/easy|basic|淺|基礎|鞏固/.test(raw)) {
    return { level: 'easy', short: '淺', fullLabel: '淺（基礎）', cls: 'is-easy', order: 0 };
  }
  if (/hard|advanced|challenge|深|進階|挑戰|高階/.test(raw)) {
    return { level: 'hard', short: '深', fullLabel: '深（進階）', cls: 'is-hard', order: 2 };
  }
  if (/medium|standard|moderate|中|標準|同級/.test(raw)) {
    return { level: 'medium', short: '中', fullLabel: '中（標準）', cls: 'is-medium', order: 1 };
  }
  const m = Number(r.maxMarks ?? q.marks ?? 5);
  if (m <= 3) return { level: 'easy', short: '淺', fullLabel: '淺（基礎）', cls: 'is-easy', order: 0 };
  if (m >= 7) return { level: 'hard', short: '深', fullLabel: '深（進階）', cls: 'is-hard', order: 2 };
  return { level: 'medium', short: '中', fullLabel: '中（標準）', cls: 'is-medium', order: 1 };
}

function summarizeCommonMistakes(items) {
  const byDiff = {
    easy: { count: 0, totalPct: 0, mistakes: 0 },
    medium: { count: 0, totalPct: 0, mistakes: 0 },
    hard: { count: 0, totalPct: 0, mistakes: 0 }
  };
  const tagCounts = new Map();
  const focusSeen = new Set();
  const focusList = [];
  let mistakeCount = 0;

  for (const item of items || []) {
    const r = item?.result || {};
    const pct = Number(r.percentage ?? 0);
    const diff = classifyDifficultyClient(item);
    const bucket = byDiff[diff.level] || byDiff.medium;
    bucket.count++;
    bucket.totalPct += pct;

    if (pct < 100) {
      mistakeCount++;
      bucket.mistakes++;
      const tags = Array.isArray(r.errorTags) ? r.errorTags : [];
      for (const rawTag of tags) {
        const tag = String(rawTag || '').trim();
        if (!tag || /未啟用 AI|無明顯錯因/.test(tag)) continue;
        tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
      }
      const focus = String(r.nextPracticeFocus || '').trim();
      if (focus && !focusSeen.has(focus) && focusList.length < 3) {
        focusSeen.add(focus);
        focusList.push(focus);
      }
    }
  }

  const topTags = Array.from(tagCounts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, 5);

  for (const key of ['easy', 'medium', 'hard']) {
    const b = byDiff[key];
    b.avgPct = b.count > 0 ? Math.round(b.totalPct / b.count) : null;
  }

  return { totalCount: (items || []).length, mistakeCount, topTags, byDiff, focusList };
}

function getMasteryAndTopicFilteredHistory() {
  const f = state.historyFilter || 'all';
  const topic = state.historyTopic || 'all';
  return state.history.filter(item => {
    const okMastery = f === 'all' || classifyMasteryClient(item.result?.percentage).level === f;
    const okTopic = topic === 'all' || getHistoryTopicName(item) === topic;
    return okMastery && okTopic;
  });
}

function getFilteredHistory() {
  const diffFilter = state.historyDifficulty || 'all';
  return getMasteryAndTopicFilteredHistory().filter(item => {
    return diffFilter === 'all' || classifyDifficultyClient(item).level === diffFilter;
  });
}

function renderMistakeSummaryCard(scopeItems) {
  if (!els.historyMistakeSummary) return;
  if (!scopeItems || scopeItems.length === 0) {
    els.historyMistakeSummary.hidden = true;
    return;
  }

  const summary = summarizeCommonMistakes(scopeItems);
  const scopeLabel = state.historyTopic === 'all' ? '全部課題' : state.historyTopic;
  const maxTagCount = summary.topTags[0]?.count || 1;

  const tagsHtml = summary.topTags.length > 0
    ? `<div class="mistake-tag-bars">
        ${summary.topTags
          .map(t => {
            const w = Math.max(18, Math.round((t.count / maxTagCount) * 100));
            return `
              <div class="mistake-tag-row">
                <span class="mistake-tag-name">${escapeHtml(t.tag)}</span>
                <div class="mistake-tag-track"><div class="mistake-tag-fill" style="width:${w}%;"></div></div>
                <span class="mistake-tag-count">${t.count} 次</span>
              </div>
            `;
          })
          .join('')}
      </div>`
    : summary.mistakeCount === 0
    ? '<div class="mistake-summary-ok">🎉 此範圍暫無失分紀錄，繼續保持！</div>'
    : '<div style="font-size:12px; color:var(--ink-secondary);">暫無足夠錯因標籤，請參閱下方各題評語與改進重點。</div>';

  const diffGridHtml = `
    <div class="mistake-diff-grid">
      ${[
        { key: 'easy', label: '淺（基礎）', cls: 'is-easy' },
        { key: 'medium', label: '中（標準）', cls: 'is-medium' },
        { key: 'hard', label: '深（進階）', cls: 'is-hard' }
      ]
        .map(d => {
          const b = summary.byDiff[d.key];
          return `
            <div class="mistake-diff-cell ${d.cls}">
              <div class="mistake-diff-title">${d.label}</div>
              <div class="mistake-diff-val">${b.count} 題 · ${b.avgPct !== null ? `${b.avgPct}%` : '—'}</div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;

  const focusHtml = summary.focusList.length > 0
    ? `<ul class="mistake-focus-list">${summary.focusList.map(f => `<li>${escapeHtml(f)}</li>`).join('')}</ul>`
    : '';

  els.historyMistakeSummary.hidden = false;
  els.historyMistakeSummary.innerHTML = `
    <div class="mistake-summary-head">
      <span>📊 常犯錯誤總結 · ${escapeHtml(scopeLabel)}</span>
      <span class="mistake-summary-stat">${summary.mistakeCount > 0 ? `${summary.mistakeCount} / ${summary.totalCount} 題需訂正` : `共 ${summary.totalCount} 題滿分`}</span>
    </div>
    ${tagsHtml}
    ${diffGridHtml}
    ${focusHtml}
  `;
}

function renderHistoryDrawer() {
  els.historyCount.textContent = String(state.history.length);

  let cFull = 0, cPartial = 0, cFollowup = 0;
  const topicCounts = new Map();
  for (const item of state.history) {
    const m = classifyMasteryClient(item.result?.percentage);
    if (m.level === 'full') cFull++;
    else if (m.level === 'partial') cPartial++;
    else cFollowup++;
    const tName = getHistoryTopicName(item);
    topicCounts.set(tName, (topicCounts.get(tName) || 0) + 1);
  }
  els.hcountAll.textContent = String(state.history.length);
  els.hcountFollowup.textContent = String(cFollowup);
  els.hcountPartial.textContent = String(cPartial);
  els.hcountFull.textContent = String(cFull);

  // Sync topic dropdown options
  if (els.historyTopicFilter) {
    const sortedTopics = Array.from(topicCounts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (state.historyTopic !== 'all' && !topicCounts.has(state.historyTopic)) {
      state.historyTopic = 'all';
    }
    els.historyTopicFilter.innerHTML = [
      `<option value="all">全部課題（${state.history.length}）</option>`,
      ...sortedTopics.map(([t, cnt]) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}（${cnt}）</option>`)
    ].join('');
    els.historyTopicFilter.value = state.historyTopic;
  }

  // Update difficulty counts within current mastery + topic scope
  const scopeItems = getMasteryAndTopicFilteredHistory();
  let dEasy = 0, dMed = 0, dHard = 0;
  for (const item of scopeItems) {
    const d = classifyDifficultyClient(item).level;
    if (d === 'easy') dEasy++;
    else if (d === 'hard') dHard++;
    else dMed++;
  }
  if (els.hdcountEasy) els.hdcountEasy.textContent = String(dEasy);
  if (els.hdcountMedium) els.hdcountMedium.textContent = String(dMed);
  if (els.hdcountHard) els.hdcountHard.textContent = String(dHard);

  const descMap = {
    all: '全部作答紀錄',
    followup: '需要跟進（低於 50%）',
    partial: '部分正確（50%–99%）',
    full: '完全正確（滿分 100%）'
  };
  const diffDescMap = { all: '', easy: ' · 淺（基礎）', medium: ' · 中（標準）', hard: ' · 深（進階）' };
  const topicDesc = state.historyTopic === 'all' ? '' : ` · ${state.historyTopic}`;
  els.historyFilterDesc.textContent = `${descMap[state.historyFilter] || descMap.all}${topicDesc}${diffDescMap[state.historyDifficulty] || ''}`;

  els.historyTabs.querySelectorAll('.drawer-tab').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.hfilter === state.historyFilter);
  });
  if (els.historyDiffTabs) {
    els.historyDiffTabs.querySelectorAll('.diff-chip').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.hdiff === state.historyDifficulty);
    });
  }

  const items = getFilteredHistory();
  renderMistakeSummaryCard(items);

  if (items.length === 0) {
    els.historyList.innerHTML = '<div style="padding:32px 12px; text-align:center; color:var(--ink-muted); font-size:13.5px;">此分類暫無紀錄。完成單題或批量批改後，系統會自動按課題、淺中深程度及常犯錯誤整理保存。</div>';
    return;
  }

  // Group items by Topic -> then by Difficulty (淺 / 中 / 深)
  const topicGroups = new Map();
  for (const item of items) {
    const tName = getHistoryTopicName(item);
    if (!topicGroups.has(tName)) topicGroups.set(tName, []);
    topicGroups.get(tName).push(item);
  }

  const diffTiers = [
    { level: 'easy', label: '淺（基礎）', cls: 'is-easy' },
    { level: 'medium', label: '中（標準）', cls: 'is-medium' },
    { level: 'hard', label: '深（進階）', cls: 'is-hard' }
  ];

  els.historyList.innerHTML = Array.from(topicGroups.entries())
    .map(([topicName, tItems]) => {
      const tSummary = summarizeCommonMistakes(tItems);
      const tAvg = Math.round(tItems.reduce((acc, it) => acc + Number(it.result?.percentage ?? 0), 0) / tItems.length);
      const topErrText = tSummary.topTags.length > 0
        ? `常犯錯誤：${tSummary.topTags.slice(0, 2).map(x => `${x.tag}(${x.count})`).join('、')}`
        : (tSummary.mistakeCount === 0 ? '全部滿分' : '點擊題目查看詳情');

      const tiersHtml = diffTiers
        .map(tier => {
          const tierItems = tItems.filter(it => classifyDifficultyClient(it).level === tier.level);
          if (tierItems.length === 0) return '';

          const cardsHtml = tierItems
            .map(item => {
              const m = classifyMasteryClient(item.result?.percentage);
              const timeStr = new Date(item.createdAt).toLocaleString('zh-HK', {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
              });
              const errTags = Array.isArray(item.result?.errorTags)
                ? item.result.errorTags.filter(t => t && !/未啟用 AI/.test(t)).slice(0, 2)
                : [];
              const errHtml = errTags.length > 0
                ? `<div class="history-err-tags">${errTags.map(t => `<span class="history-err-chip">${escapeHtml(t)}</span>`).join('')}</div>`
                : '';

              return `
                <button type="button" class="history-item" data-hid="${escapeHtml(item.id)}">
                  <div class="history-top">
                    <span class="diff-badge ${tier.cls}">${tier.label}</span>
                    <span class="mastery-pill ${m.cls}">${m.icon} ${item.result?.scoreEarned ?? 0}/${item.result?.maxMarks ?? 5} (${item.result?.percentage ?? 0}%)</span>
                  </div>
                  <div class="history-snippet">${escapeHtml((item.question?.prompt || item.result?.detectedQuestion || '').replace(/\$/g, ''))}</div>
                  ${errHtml}
                  <div class="history-time">${escapeHtml(timeStr)} · ${escapeHtml(item.gradingMethod || 'AI 改卷')} · ${escapeHtml(m.short)}</div>
                </button>
              `;
            })
            .join('');

          return `
            <div class="history-diff-section">
              <div class="history-diff-heading">
                <span class="diff-dot ${tier.cls}"></span>
                <span>${tier.label}</span>
                <span class="history-diff-count">${tierItems.length} 題</span>
              </div>
              <div class="history-diff-items">${cardsHtml}</div>
            </div>
          `;
        })
        .join('');

      return `
        <section class="history-topic-group">
          <div class="history-topic-head">
            <div class="history-topic-title-row">
              <span class="history-topic-name">${escapeHtml(topicName)}</span>
              <span class="history-topic-meta">${tItems.length} 題 · 平均 ${tAvg}%</span>
            </div>
            <div class="history-topic-err">${escapeHtml(topErrText)}</div>
          </div>
          <div class="history-topic-body">${tiersHtml}</div>
        </section>
      `;
    })
    .join('');

  els.historyList.querySelectorAll('.history-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const item = state.history.find(h => h.id === btn.dataset.hid);
      if (!item) return;
      state.currentBatchItems = [];
      state.activeFollowUpQuestion = item.question?.isGenerated ? item.question : null;
      state.chain = [{ label: item.roundLabel || '歷史題目', question: item.question, result: item.result, driveSynced: false }];
      state.activeChainIndex = 0;
      renderFollowupQuestionBox();
      renderChainBar();
      renderGradingReport(item.result, { ok: false, skipped: true }, item.question);
      els.historyDrawer.hidden = true;
    });
  });
}

// ================= EVENT BINDINGS =================
function bindDropzone(zoneEl, inputEl, onFiles) {
  inputEl.addEventListener('change', async e => {
    await onFiles(e.target.files);
    inputEl.value = '';
  });
  zoneEl.addEventListener('dragover', e => {
    e.preventDefault();
    zoneEl.classList.add('is-dragover');
  });
  zoneEl.addEventListener('dragleave', () => zoneEl.classList.remove('is-dragover'));
  zoneEl.addEventListener('drop', async e => {
    e.preventDefault();
    zoneEl.classList.remove('is-dragover');
    await onFiles(e.dataTransfer?.files);
  });
}

function bindEvents() {
  // Login
  els.loginTabStudent.addEventListener('click', () => setLoginRoleTab('student'));
  els.loginTabStaff.addEventListener('click', () => setLoginRoleTab('staff'));
  els.loginForm.addEventListener('submit', handleLoginSubmit);
  els.btnLogout.addEventListener('click', () => handleLogout());

  // Single vs Batch grading tabs
  els.tabModeSingle.addEventListener('click', () => setGradingTab('single'));
  els.tabModeBatch.addEventListener('click', () => setGradingTab('batch'));

  // Follow-up box controls
  els.btnToggleHint.addEventListener('click', () => {
    const willShow = els.followupQHintContent.hidden;
    els.followupQHintContent.hidden = !willShow;
    els.btnToggleHint.textContent = willShow ? '隱藏解題提示' : '顯示解題提示';
  });
  els.btnExitFollowup.addEventListener('click', () => {
    state.activeFollowUpQuestion = null;
    state.chain = [];
    state.activeChainIndex = -1;
    clearSingleUploadsAndInputs();
    renderFollowupQuestionBox();
    renderChainBar();
    showEmptyReport();
  });
  els.btnResetChain.addEventListener('click', () => {
    state.activeFollowUpQuestion = null;
    state.chain = [];
    state.activeChainIndex = -1;
    state.currentBatchItems = [];
    clearAllUploadsAndInputs();
    renderFollowupQuestionBox();
    renderChainBar();
    showEmptyReport();
  });

  // Upload dropzones
  bindDropzone(els.dropzoneAnswer, els.inputAnswerFiles, async files => {
    await prepareUploadedFiles(files, state.singleFiles, 4, els.submitError);
    renderSingleThumbs();
  });
  bindDropzone(els.dropzoneBatch, els.inputBatchFiles, async files => {
    await prepareUploadedFiles(files, state.batchFiles, 16, els.batchError);
    renderBatchFileList();
  });

  // Paste screenshot directly into active tab
  document.addEventListener('paste', async e => {
    if (!state.user) return;
    const items = Array.from(e.clipboardData?.items || []);
    const imgFiles = items.filter(i => i.type.startsWith('image/')).map(i => i.getAsFile()).filter(Boolean);
    if (!imgFiles.length) return;
    if (state.gradingTab === 'batch') {
      await prepareUploadedFiles(imgFiles, state.batchFiles, 16, els.batchError);
      renderBatchFileList();
    } else {
      await prepareUploadedFiles(imgFiles, state.singleFiles, 4, els.submitError);
      renderSingleThumbs();
    }
  });

  [els.studentSteps, els.studentFinalAnswer].forEach(el => {
    el.addEventListener('focus', () => (state.lastFocusedInput = el));
  });

  els.symbolBar.querySelectorAll('.sym-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = state.lastFocusedInput || els.studentSteps;
      const sym = btn.dataset.sym || '';
      const start = target.selectionStart ?? target.value.length;
      const end = target.selectionEnd ?? target.value.length;
      target.value = target.value.slice(0, start) + sym + target.value.slice(end);
      target.focus();
      target.setSelectionRange(start + sym.length, start + sym.length);
    });
  });

  els.btnGrade.addEventListener('click', handleGradeSubmit);
  els.btnGradeBatch.addEventListener('click', handleBatchGradeSubmit);
  document.querySelectorAll('.similar-btn').forEach(btn => {
    btn.addEventListener('click', () => handleManualGenerateSimilar(btn.dataset.diff || 'same'));
  });

  els.btnExportCurrentPdf.addEventListener('click', () => {
    if (state.currentBatchItems.length > 0) {
      exportPdfMistakeNotebook(state.currentBatchItems, `批量批改與訂正報告（共 ${state.currentBatchItems.length} 題）`);
      return;
    }
    const gradedChain = state.chain.filter(n => n.result);
    if (gradedChain.length > 0) {
      exportPdfMistakeNotebook(gradedChain, gradedChain.length > 1 ? '跟進類題練習鏈報告' : '數學改卷與訂正報告');
    }
  });

  // Admin: Teachers Modal
  els.btnOpenTeachers.addEventListener('click', () => {
    els.teacherNotice.hidden = true;
    els.teachersModal.hidden = false;
    loadTeachersRoster();
  });
  els.btnCloseTeachers.addEventListener('click', () => (els.teachersModal.hidden = true));
  els.btnDoneTeachers.addEventListener('click', () => (els.teachersModal.hidden = true));
  els.teachersModal.addEventListener('click', e => { if (e.target === els.teachersModal) els.teachersModal.hidden = true; });
  els.formAddTeacher.addEventListener('submit', handleAddTeacher);

  // Staff: Students Modal
  els.btnOpenStudents.addEventListener('click', () => {
    els.stuNotice.hidden = true;
    setStudentsTab('single');
    els.studentsModal.hidden = false;
    loadStudentsRoster();
  });
  els.btnCloseStudents.addEventListener('click', () => (els.studentsModal.hidden = true));
  els.btnDoneStudents.addEventListener('click', () => (els.studentsModal.hidden = true));
  els.studentsModal.addEventListener('click', e => { if (e.target === els.studentsModal) els.studentsModal.hidden = true; });
  els.tabStuSingle.addEventListener('click', () => setStudentsTab('single'));
  els.tabStuBulk.addEventListener('click', () => setStudentsTab('bulk'));
  els.formAddStudent.addEventListener('submit', handleAddSingleStudent);
  els.newStuClass.addEventListener('input', updateNewStudentDefaultPreview);
  els.newStuNo.addEventListener('input', updateNewStudentDefaultPreview);
  els.stuFilterOwner.addEventListener('change', renderStudentsTable);
  els.stuFilterClass.addEventListener('change', renderStudentsTable);
  els.stuSearchInput.addEventListener('input', renderStudentsTable);
  els.btnRunBulkImport.addEventListener('click', handleBulkImportStudents);
  els.formBatchGenStudent.addEventListener('submit', handleBatchGenerateStudents);
  els.genStuClass.addEventListener('input', updateBatchGenPreview);
  els.genStuCount.addEventListener('input', updateBatchGenPreview);
  els.genStuStartNo.addEventListener('input', updateBatchGenPreview);
  els.bulkDefaultPass.addEventListener('input', updateBatchGenPreview);
  els.btnDownloadBulkCsv.addEventListener('click', downloadBulkCredentialsCsv);
  els.btnBackupUsersDrive.addEventListener('click', () => handleDriveRosterSync('backup'));
  els.btnRestoreUsersDrive.addEventListener('click', () => handleDriveRosterSync('restore'));

  // Admin: Settings Modal
  els.btnOpenSettings.addEventListener('click', () => openSettingsModal('ai'));
  els.driveBarStatus.addEventListener('click', () => openSettingsModal('gdrive'));
  els.tabCfgAi.addEventListener('click', () => setSettingsTab('ai'));
  els.tabCfgGdrive.addEventListener('click', () => setSettingsTab('gdrive'));
  els.btnCloseSettings.addEventListener('click', () => (els.settingsModal.hidden = true));
  els.btnCancelSettings.addEventListener('click', () => (els.settingsModal.hidden = true));
  els.btnSaveSettings.addEventListener('click', handleSaveSettings);
  els.btnTestGdrive.addEventListener('click', handleTestGdrive);
  els.btnCopyGas.addEventListener('click', handleCopyGasScript);
  els.settingsModal.addEventListener('click', e => { if (e.target === els.settingsModal) els.settingsModal.hidden = true; });
  document.querySelectorAll('input[name="ai-provider"]').forEach(r => {
    r.addEventListener('change', () => syncProviderFields(r.value));
  });

  // Staff: Analytics Modal
  els.btnOpenAnalytics.addEventListener('click', () => {
    els.analyticsModal.hidden = false;
    loadAndRenderAnalytics();
  });
  els.btnCloseAnalytics.addEventListener('click', () => (els.analyticsModal.hidden = true));
  els.btnDoneAnalytics.addEventListener('click', () => (els.analyticsModal.hidden = true));
  els.analyticsModal.addEventListener('click', e => { if (e.target === els.analyticsModal) els.analyticsModal.hidden = true; });
  els.analyticsScopeFilter.addEventListener('change', () => {
    if (els.analyticsStudentSelect) els.analyticsStudentSelect.value = 'all';
    loadAndRenderAnalytics();
  });
  els.analyticsClassFilter.addEventListener('change', () => {
    if (els.analyticsStudentSelect) els.analyticsStudentSelect.value = 'all';
    loadAndRenderAnalytics();
  });
  if (els.analyticsStudentSelect) els.analyticsStudentSelect.addEventListener('change', loadAndRenderAnalytics);
  els.analyticsStudentSearch.addEventListener('input', loadAndRenderAnalytics);
  if (els.analyticsTopicFilter) els.analyticsTopicFilter.addEventListener('change', loadAndRenderAnalytics);
  if (els.analyticsDiffFilter) els.analyticsDiffFilter.addEventListener('change', loadAndRenderAnalytics);
  if (els.analyticsMasteryFilter) els.analyticsMasteryFilter.addEventListener('change', loadAndRenderAnalytics);
  if (els.analyticsDateFrom) els.analyticsDateFrom.addEventListener('change', loadAndRenderAnalytics);
  if (els.analyticsDateTo) els.analyticsDateTo.addEventListener('change', loadAndRenderAnalytics);
  if (els.btnResetAnalyticsQuery) els.btnResetAnalyticsQuery.addEventListener('click', resetAnalyticsFilters);
  els.btnSyncAllDrive.addEventListener('click', handleSyncAllToDrive);
  els.btnExportCsv.addEventListener('click', handleExportCsvAuthenticated);

  // Change Password Modal
  els.btnOpenPassword.addEventListener('click', () => {
    els.pwdMsg.hidden = true;
    els.pwdOld.value = '';
    els.pwdNew.value = '';
    els.pwdConfirm.value = '';
    els.passwordModal.hidden = false;
  });
  els.btnClosePwd.addEventListener('click', () => (els.passwordModal.hidden = true));
  els.btnCancelPwd.addEventListener('click', () => (els.passwordModal.hidden = true));
  els.passwordModal.addEventListener('click', e => { if (e.target === els.passwordModal) els.passwordModal.hidden = true; });
  els.formChangePwd.addEventListener('submit', handleChangePassword);

  // 3-Tier History Drawer
  els.btnOpenHistory.addEventListener('click', () => {
    renderHistoryDrawer();
    els.historyDrawer.hidden = false;
  });
  els.historyTabs.querySelectorAll('.drawer-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      state.historyFilter = btn.dataset.hfilter || 'all';
      renderHistoryDrawer();
    });
  });
  if (els.historyTopicFilter) {
    els.historyTopicFilter.addEventListener('change', () => {
      state.historyTopic = els.historyTopicFilter.value || 'all';
      renderHistoryDrawer();
    });
  }
  if (els.historyDiffTabs) {
    els.historyDiffTabs.querySelectorAll('.diff-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        state.historyDifficulty = btn.dataset.hdiff || 'all';
        renderHistoryDrawer();
      });
    });
  }
  els.btnExportHistoryPdf.addEventListener('click', () => {
    const items = getFilteredHistory();
    const titles = {
      all: '全部數學練習與訂正本',
      followup: '需要跟進錯題本（低於 50%）',
      partial: '部分正確錯題本（50%–99%）',
      full: '完全正確滿分紀錄本'
    };
    const diffNames = { all: '', easy: '（淺）', medium: '（中）', hard: '（深）' };
    const topicPart = state.historyTopic === 'all' ? '' : ` · ${state.historyTopic}`;
    exportPdfMistakeNotebook(items, `${titles[state.historyFilter] || titles.all}${topicPart}${diffNames[state.historyDifficulty] || ''}`);
  });
  els.btnCloseHistory.addEventListener('click', () => (els.historyDrawer.hidden = true));
  els.btnDoneHistory.addEventListener('click', () => (els.historyDrawer.hidden = true));
  els.historyDrawer.addEventListener('click', e => { if (e.target === els.historyDrawer) els.historyDrawer.hidden = true; });
  els.btnClearHistory.addEventListener('click', () => {
    if (!confirm('確定要清除本地錯題本紀錄嗎？（已同步至學校 Google Drive 的紀錄不受影響）')) return;
    state.history = [];
    persistUserHistory();
    renderHistoryDrawer();
  });
}

// ================= BOOTSTRAP =================
async function bootstrap() {
  bindEvents();
  setLoginRoleTab('student');
  setGradingTab('single');
  renderFollowupQuestionBox();

  try {
    const pub = await parseJsonSafe(await fetch('/api/public-info'));
    if (pub.ok && pub.schoolName) applyBrandName(pub.schoolName);
  } catch {
    // ignore
  }

  if (state.token) {
    try {
      const resp = await apiFetch('/api/auth/me');
      const data = await parseJsonSafe(resp);
      if (resp.ok && data.ok && data.user) {
        state.user = data.user;
        state.aiReady = Boolean(data.aiReady);
        state.aiModel = data.aiModel || '';
        state.hasGdriveWebhook = Boolean(data.hasGdriveWebhook);
        applyBrandName(data.schoolName || state.schoolName);
        applyAuthenticatedUI();
        return;
      }
    } catch {
      // fall through
    }
    state.token = '';
    localStorage.removeItem(STORAGE_TOKEN_KEY);
  }

  applyAuthenticatedUI();
}

bootstrap();
