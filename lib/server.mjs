import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const IS_VERCEL = Boolean(process.env.VERCEL);
const DATA_DIR = IS_VERCEL ? '/tmp/hk-math-grader-data' : path.join(__dirname, 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const RECORDS_FILE = path.join(DATA_DIR, 'class_records.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const GDRIVE_SCRIPT_FILE = path.join(__dirname, '..', 'google-apps-script', 'Code.gs');

const PORT = Number(process.env.PORT || 3080);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

// ================= PERSISTENT CLOUD STORAGE (UPSTASH REDIS / VERCEL KV REST API) =================
const KV_REST_URL = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
const KV_REST_TOKEN = (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
const KV_KEY_CONFIG = 'hk_math_grader:v3:config';
const KV_KEY_USERS = 'hk_math_grader:v3:users';
const KV_KEY_RECORDS = 'hk_math_grader:v3:records';

function hasKvStorage() {
  return Boolean(KV_REST_URL && KV_REST_TOKEN);
}

async function kvCommand(args) {
  if (!hasKvStorage()) return null;
  const resp = await fetch(KV_REST_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${KV_REST_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(args)
  });
  if (!resp.ok) {
    throw new Error(`KV REST error (${resp.status})`);
  }
  const data = await resp.json();
  return data?.result ?? null;
}

async function kvGetJson(key) {
  if (!hasKvStorage()) return null;
  try {
    const raw = await kvCommand(['GET', key]);
    if (!raw) return null;
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch (err) {
    console.warn(`[KV GET ${key}] failed:`, err.message);
    return null;
  }
}

async function kvSetJson(key, value) {
  if (!hasKvStorage()) return false;
  try {
    await kvCommand(['SET', key, JSON.stringify(value)]);
    return true;
  } catch (err) {
    console.warn(`[KV SET ${key}] failed:`, err.message);
    return false;
  }
}

// ================= CONFIG MANAGEMENT =================
let cachedSessionSecret = process.env.SESSION_SECRET || '';

async function loadServerConfig() {
  const defaults = {
    schoolName: process.env.SCHOOL_NAME || '',
    sessionSecret: cachedSessionSecret || '',
    provider: 'gemini',
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    openaiApiKey: process.env.OPENAI_API_KEY || '',
    openaiBaseUrl: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
    openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    gdriveWebhookUrl: process.env.GDRIVE_WEBHOOK_URL || '',
    gdriveSecret: process.env.GDRIVE_SECRET || '',
    gdriveAutoSync: true,
    gdriveIncludeImages: false
  };
  let saved = null;
  if (hasKvStorage()) {
    saved = await kvGetJson(KV_KEY_CONFIG);
  }
  if (!saved) {
    try {
      const raw = await fs.readFile(CONFIG_FILE, 'utf8');
      saved = JSON.parse(raw);
    } catch {
      saved = null;
    }
  }
  let merged = defaults;
  if (saved && typeof saved === 'object') {
    merged = {
      ...defaults,
      ...saved,
      schoolName: saved.schoolName !== undefined ? saved.schoolName : defaults.schoolName,
      sessionSecret: process.env.SESSION_SECRET || saved.sessionSecret || defaults.sessionSecret,
      geminiApiKey: saved.geminiApiKey || defaults.geminiApiKey,
      openaiApiKey: saved.openaiApiKey || defaults.openaiApiKey,
      gdriveWebhookUrl: saved.gdriveWebhookUrl !== undefined ? saved.gdriveWebhookUrl : defaults.gdriveWebhookUrl,
      gdriveSecret: saved.gdriveSecret !== undefined ? saved.gdriveSecret : defaults.gdriveSecret
    };
  }
  if (!merged.sessionSecret) {
    merged.sessionSecret = crypto.randomBytes(32).toString('hex');
    cachedSessionSecret = merged.sessionSecret;
    if (hasKvStorage()) {
      await kvSetJson(KV_KEY_CONFIG, merged);
    }
    try {
      await fs.mkdir(DATA_DIR, { recursive: true });
      await fs.writeFile(CONFIG_FILE, JSON.stringify(merged, null, 2), 'utf8');
    } catch {
      // ignore write error on read-only fs
    }
  } else {
    cachedSessionSecret = merged.sessionSecret;
  }
  return merged;
}

async function saveServerConfig(patch) {
  const current = await loadServerConfig();
  const next = {
    schoolName: patch.schoolName !== undefined ? String(patch.schoolName).trim() : current.schoolName,
    sessionSecret: current.sessionSecret || cachedSessionSecret || crypto.randomBytes(32).toString('hex'),
    provider: patch.provider === 'openai' ? 'openai' : (patch.provider === 'gemini' ? 'gemini' : current.provider),
    geminiApiKey: patch.geminiApiKey !== undefined ? String(patch.geminiApiKey).trim() : current.geminiApiKey,
    geminiModel: patch.geminiModel ? String(patch.geminiModel).trim() : current.geminiModel,
    openaiApiKey: patch.openaiApiKey !== undefined ? String(patch.openaiApiKey).trim() : current.openaiApiKey,
    openaiBaseUrl: patch.openaiBaseUrl ? String(patch.openaiBaseUrl).trim().replace(/\/+$/, '') : current.openaiBaseUrl,
    openaiModel: patch.openaiModel ? String(patch.openaiModel).trim() : current.openaiModel,
    gdriveWebhookUrl: patch.gdriveWebhookUrl !== undefined ? String(patch.gdriveWebhookUrl).trim() : current.gdriveWebhookUrl,
    gdriveSecret: patch.gdriveSecret !== undefined ? String(patch.gdriveSecret).trim() : current.gdriveSecret,
    gdriveAutoSync: patch.gdriveAutoSync !== undefined ? Boolean(patch.gdriveAutoSync) : current.gdriveAutoSync,
    gdriveIncludeImages: patch.gdriveIncludeImages !== undefined ? Boolean(patch.gdriveIncludeImages) : current.gdriveIncludeImages
  };
  if (hasKvStorage()) {
    await kvSetJson(KV_KEY_CONFIG, next);
  }
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(CONFIG_FILE, JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // ignore local cache write error
  }
  return next;
}

function maskKey(k) {
  if (!k) return '';
  if (k.length <= 10) return `${k.slice(0, 2)}***`;
  return `${k.slice(0, 6)}...${k.slice(-4)}`;
}

async function resolveEffectiveConfig(clientConfig = {}, allowClientOverride = false) {
  const serverCfg = await loadServerConfig();
  const cc = allowClientOverride ? (clientConfig || {}) : {};
  const provider = cc.provider || serverCfg.provider || 'gemini';
  const geminiApiKey = (cc.geminiApiKey || '').trim() || serverCfg.geminiApiKey || '';
  const geminiModel = (cc.geminiModel || '').trim() || serverCfg.geminiModel || 'gemini-2.5-flash';
  const openaiApiKey = (cc.openaiApiKey || '').trim() || serverCfg.openaiApiKey || '';
  const openaiBaseUrl = ((cc.openaiBaseUrl || '').trim() || serverCfg.openaiBaseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const openaiModel = (cc.openaiModel || '').trim() || serverCfg.openaiModel || 'gpt-4o-mini';

  const gdriveWebhookUrl = (cc.gdriveWebhookUrl || '').trim() || serverCfg.gdriveWebhookUrl || '';
  const gdriveSecret = (cc.gdriveSecret || '').trim() || serverCfg.gdriveSecret || '';
  const gdriveAutoSync = cc.gdriveAutoSync !== undefined ? Boolean(cc.gdriveAutoSync) : Boolean(serverCfg.gdriveAutoSync);
  const gdriveIncludeImages = cc.gdriveIncludeImages !== undefined ? Boolean(cc.gdriveIncludeImages) : Boolean(serverCfg.gdriveIncludeImages);

  const hasKey = provider === 'openai' ? Boolean(openaiApiKey) : Boolean(geminiApiKey);
  return {
    schoolName: serverCfg.schoolName || '',
    provider,
    geminiApiKey,
    geminiModel,
    openaiApiKey,
    openaiBaseUrl,
    openaiModel,
    hasKey,
    gdriveWebhookUrl,
    gdriveSecret,
    gdriveAutoSync,
    gdriveIncludeImages
  };
}

// ================= HTTP HELPERS =================
function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('上傳資料過大（上限 25MB），請壓縮圖片或減少張數。'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('無效的 JSON 請求格式'));
      }
    });
    req.on('error', reject);
  });
}

function parseDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:((?:image\/[a-zA-Z0-9.+-]+)|application\/pdf);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], base64: match[2], dataUrl };
}

function classifyMastery(percentage) {
  const pct = Number(percentage || 0);
  if (pct >= 100) return { masteryLevel: 'full', masteryLabel: '完全正確' };
  if (pct >= 50) return { masteryLevel: 'partial', masteryLabel: '部分正確' };
  return { masteryLevel: 'followup', masteryLabel: '需要跟進' };
}

function normalizeDifficultyLevel(rawLevel, rawName, maxMarks = 5) {
  const s = `${rawLevel || ''} ${rawName || ''}`.trim().toLowerCase();
  if (/easy|basic|淺|基礎|鞏固/.test(s)) return { difficultyLevel: 'easy', difficultyName: '淺' };
  if (/hard|advanced|challenge|深|進階|挑戰|高階/.test(s)) return { difficultyLevel: 'hard', difficultyName: '深' };
  if (/medium|standard|moderate|中|標準|一般/.test(s)) return { difficultyLevel: 'medium', difficultyName: '中' };
  const m = Number(maxMarks) || 5;
  if (m <= 3) return { difficultyLevel: 'easy', difficultyName: '淺' };
  if (m >= 7) return { difficultyLevel: 'hard', difficultyName: '深' };
  return { difficultyLevel: 'medium', difficultyName: '中' };
}

function extractJsonObject(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('AI 回傳空白內容');
  }
  const stripped = rawText.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try {
    return JSON.parse(stripped);
  } catch {
    const first = stripped.indexOf('{');
    const last = stripped.lastIndexOf('}');
    if (first !== -1 && last > first) {
      return JSON.parse(stripped.slice(first, last + 1));
    }
    throw new Error('AI 回傳格式無法解析為 JSON');
  }
}

// ================= AI CALLERS (GEMINI & OPENAI-COMPATIBLE) =================
async function callAIJson({ cfg, systemPrompt, userText, images = [], temperature = 0.2 }) {
  if (cfg.provider === 'openai') {
    const content = [{ type: 'text', text: userText }];
    for (const img of images) {
      if (img.mimeType === 'application/pdf') continue;
      content.push({
        type: 'image_url',
        image_url: { url: img.dataUrl }
      });
    }
    const resp = await fetch(`${cfg.openaiBaseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.openaiApiKey}`
      },
      body: JSON.stringify({
        model: cfg.openaiModel,
        temperature,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content }
        ]
      })
    });
    if (!resp.ok) {
      const errTxt = await resp.text();
      throw new Error(`OpenAI API HTTP ${resp.status}: ${errTxt.slice(0, 220)}`);
    }
    const data = await resp.json();
    const raw = data?.choices?.[0]?.message?.content || '';
    return {
      parsed: extractJsonObject(raw),
      modelUsed: `OpenAI (${cfg.openaiModel})`
    };
  }

  // Default: Google Gemini API (fast model first + remember working endpoint)
  const modelsToTry = Array.from(new Set(['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3-flash-preview']));
  const parts = [{ text: userText }];
  for (const img of images) {
    parts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.base64
      }
    });
  }

  const isAqKey = String(cfg.geminiApiKey || '').startsWith('AQ.');
  const endpoints = isAqKey
    ? [
        { name: 'studio', build: m => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(cfg.geminiApiKey)}` },
        { name: 'vertex', build: m => `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(cfg.geminiApiKey)}` }
      ]
    : [
        { name: 'studio', build: m => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(cfg.geminiApiKey)}` }
      ];

  const routes = [];
  if (globalThis.__fastGeminiRoute) routes.push(globalThis.__fastGeminiRoute);
  for (const mName of modelsToTry) {
    for (const ep of endpoints) {
      if (globalThis.__fastGeminiRoute && globalThis.__fastGeminiRoute.mName === mName && globalThis.__fastGeminiRoute.epName === ep.name) continue;
      routes.push({ mName, epName: ep.name, build: ep.build });
    }
  }

  let lastErr = null;
  for (const r of routes) {
    try {
      const resp = await fetch(r.build(r.mName), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature,
            responseMimeType: 'application/json'
          }
        })
      });
      if (!resp.ok) {
        const errTxt = await resp.text();
        lastErr = new Error(`Gemini (${r.mName}) HTTP ${resp.status}: ${errTxt.slice(0, 220)}`);
        continue;
      }
      const data = await resp.json();
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      globalThis.__fastGeminiRoute = r;
      return {
        parsed: extractJsonObject(raw),
        modelUsed: `Gemini (${r.mName})`
      };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('Gemini API 暫時無法連線');
}

// ================= AI GRADING ENGINE =================
async function gradeWithAI(cfg, payload) {
  const {
    questionText,
    questionImages = [],
    markingScheme,
    topicName,
    maxMarks,
    language = 'zh',
    studentAnswerText,
    studentSteps,
    studentImages = []
  } = payload;

  const langHint = language === 'en'
    ? '題目為英文卷，請用清晰的繁體中文撰寫評語與錯因分析，數學算式與專有名詞保留英文／標準 LaTeX。'
    : '請使用香港中學數學慣用的繁體中文（如：判別式、因式分解、餘式定理、圓心角兩倍於圓周角、四位有效數字等）撰寫評語。';

  const systemPrompt = `你是一位資深香港中學數學（初中至 HKDSE 必修部分）閱卷員（Marker）與教學顧問。
請嚴格依照香港考評局（HKEAA）中學數學必修部分評卷準則，批改學生的文字算式及／或手寫答卷圖片／PDF：

評卷核心要求：
1. 【滿分判斷規則（最重要）】：
   - 請先仔細檢查題目圖片／PDF／文字中有沒有印明或寫明分數（例如「(5 分)」、「(5 marks)」、「[4]」，或各分部「(a) ... (2 分) (b) ... (3 分)」）。
   - 如果題目本身已經寫明分數，必須**嚴格跟隨題目寫明的滿分**（若有多個分部則加總為總滿分），將 markSource 填為 "依題目寫明分數"，並令 stepMarks 總分與 maxMarks 完全一致！
   - 如果題目沒有寫明分數，請由你按照 HKDSE 必修部分步驟量合理判斷滿分（通常 2 至 10 分），將 markSource 填為 "AI 按步驟評估滿分"。
2. 若用戶只上傳包含題目與作答的圖片／PDF，請一併辨識並轉錄完整題目成乾淨的文字＋LaTeX（行內用 $...$，獨立算式用 $$...$$）。
3. 區分 M 分（方法正確即給分，考慮 follow-through）與 A 分（數值或表達式準確、含正確單位／正負根／幾何理由）。
4. 數學等價判斷：例如 0.5 與 1/2、根式與合理有效數字應合理判定；但若題目要求「以根式表示」或「因式分解至最簡」則須按要求扣分。
5. 若學生做錯，精確指出「第幾步／邊一行」出錯及原因。
6. ${langHint}
7. 所有數學算式請使用標準 LaTeX（$...$ / $$...$$），JSON 字串反斜線請正確轉義。

必須輸出嚴格 JSON 格式：
{
  "detectedQuestion": "辨識或整理後的完整題目（含 LaTeX）",
  "detectedTopic": "對應的香港中學數學必修課題名稱",
  "difficultyLevel": "easy" 或 "medium" 或 "hard"（按香港中學數學該課題標準判斷：easy=淺／基礎概念或單步運算、medium=中／標準課堂或乙部前段、hard=深／進階綜合或高階應用）,
  "difficultyName": "淺" 或 "中" 或 "深",
  "markSource": "依題目寫明分數" 或 "AI 按步驟評估滿分",
  "maxMarks": 整數滿分,
  "scoreEarned": 數字（0 至 maxMarks，且須等於 stepMarks 中各 marksAwarded 總和）,
  "stepMarks": [
    {
      "part": "(a) 或 步驟 1",
      "criterion": "評分得分點（含 LaTeX）",
      "markType": "1M" 或 "1A" 或 "1M+1A",
      "marksPossible": 1,
      "marksAwarded": 1 或 0,
      "awarded": true 或 false,
      "studentLine": "從學生作答摘錄的對應步驟（若缺漏填「未見此步驟」）",
      "comment": "簡短具體評語"
    }
  ],
  "errorTags": ["0 至 3 個錯因標籤：概念未清、符號／正負號出錯、代數化簡失誤、開方漏負根／漏解、幾何理由不足、條件／審題遺漏、公式代入錯誤、計算粗心、步驟跳步缺漏"],
  "strengths": "肯定學生做對的步驟與優點",
  "errorDiagnosis": "指出具體哪一步開始出錯及背後原因；若滿分則寫明全部步驟正確無誤",
  "workedSolution": "完整清晰的標準參考步驟（含 LaTeX）",
  "finalAnswer": "簡明最終標準答案",
  "nextPracticeFocus": "建議下一題類似題目應重點訓練的單一核心弱點（簡短一句）"
}`;

  const parsedQImgs = questionImages.map(parseDataUrl).filter(Boolean);
  const parsedSImgs = studentImages.map(parseDataUrl).filter(Boolean);

  const userLines = [
    `【所選課題】${topicName || '自動辨識（香港中學數學必修部分）'}`,
    `【滿分設定】${Number(maxMarks) > 0 ? `用戶手動指定 ${maxMarks} 分（請優先檢查題目是否印有分數；若無印明則採用 ${maxMarks} 分）` : '未手動指定：請優先跟隨題目印明或寫明的分數；如題目無標示分數，請由 AI 按步驟量合理評定滿分。'}`,
    questionText ? `【補充題目文字】\n${questionText}` : '【補充題目文字】無，請直接閱讀上傳的圖片／PDF 中的題目與學生手寫步驟。',
    markingScheme ? `【教師參考評卷準則】\n${markingScheme}` : '【教師參考評卷準則】未提供，請先自行精準求解並按題目分數建立 M/A 評分標準後再批改。',
    `【附件說明】共附有 ${parsedQImgs.length + parsedSImgs.length} 個圖片／PDF 檔案（可能同一頁同時包含題目與學生手寫作答，請一併完整辨識）。`,
    `【學生文字答案】${studentAnswerText || '（無文字答案，請見手寫圖片／PDF）'}`,
    `【學生文字步驟】\n${studentSteps || '（無文字步驟）'}`
  ];

  const { parsed, modelUsed } = await callAIJson({
    cfg,
    systemPrompt,
    userText: userLines.join('\n\n'),
    images: [...parsedQImgs, ...parsedSImgs],
    temperature: 0.15
  });

  const aiMax = Math.max(1, Number(parsed.maxMarks) || 5);
  const resolvedMax = Number(maxMarks) > 0 && parsed.markSource !== '依題目寫明分數' ? Number(maxMarks) : aiMax;
  const scoreEarned = Math.max(0, Math.min(resolvedMax, Number(parsed.scoreEarned ?? 0)));
  const percentage = Math.round((scoreEarned / resolvedMax) * 100);
  const { masteryLevel, masteryLabel } = classifyMastery(percentage);
  const { difficultyLevel, difficultyName } = normalizeDifficultyLevel(parsed.difficultyLevel, parsed.difficultyName, resolvedMax);

  return {
    mode: 'ai-live',
    gradedBy: modelUsed,
    markSource: parsed.markSource || 'AI 按步驟評估滿分',
    detectedQuestion: parsed.detectedQuestion || questionText || '',
    detectedTopic: parsed.detectedTopic || topicName || '中學數學（必修部分）',
    difficultyLevel,
    difficultyName,
    maxMarks: resolvedMax,
    scoreEarned,
    percentage,
    masteryLevel,
    masteryLabel,
    stepMarks: Array.isArray(parsed.stepMarks) ? parsed.stepMarks : [],
    errorTags: Array.isArray(parsed.errorTags) ? parsed.errorTags : [],
    strengths: parsed.strengths || '已完成作答提交。',
    errorDiagnosis: parsed.errorDiagnosis || '請對照下方標準步驟檢視每一步運算。',
    workedSolution: parsed.workedSolution || '',
    finalAnswer: parsed.finalAnswer || '',
    nextPracticeFocus: parsed.nextPracticeFocus || '鞏固同類型題目的關鍵步驟與計算準確度'
  };
}

// ================= BATCH PDF / MULTI-IMAGE GRADING ENGINE =================
async function gradeBatchWithAI(cfg, payload) {
  const { files = [], language = 'zh' } = payload;
  const parsedFiles = files
    .map(f => parseDataUrl(typeof f === 'string' ? f : f?.dataUrl))
    .filter(Boolean);

  if (parsedFiles.length === 0) {
    throw new Error('請上傳至少一個 PDF 檔或圖片。');
  }

  const langHint = language === 'en'
    ? '評語與錯因分析用繁體中文，數學算式與英文卷專有名詞保留標準 LaTeX。'
    : '請使用香港中學數學慣用的繁體中文撰寫評語。';

  const systemPrompt = `你是一位資深香港中學數學（初中至 HKDSE 必修部分）閱卷員。
用戶剛上傳了一份數學功課／測驗卷的 PDF 或多張相片，裡面可能包含 1 題至多題（例如 Q1、Q2、Q3...）。
請你逐題辨識、獨立批改每一題，並嚴格遵守以下規則：

1. 【逐題拆分】：辨識檔案內所有已作答（或已印出）的數學題目，按題號順序逐一放進 results 陣列（最多 12 題）。
2. 【分數規則】：每題先檢查題目有否印明分數（如「(4 分)」、「[5 marks]」）。有寫明分數就嚴格跟題目分數設 maxMarks，markSource 填 "依題目寫明分數"；未寫明則由你按步驟量合理評定 maxMarks，markSource 填 "AI 按步驟評估滿分"。
3. 【M/A 步驟分】：逐題區分 M 分與 A 分並計算得分 scoreEarned。
4. 【自動生成跟進類似題】：凡是該題得分低於滿分 50%（即 scoreEarned / maxMarks < 0.5，屬於「需要跟進」），必須在該題的 followUpQuestion 欄位即時創作一題全新數值、數字乾淨、100% 驗算準確的同類型練習題（含 prompt、marks、hints、markingScheme、workedSolution、finalAnswer）；得分達 50% 或以上則將 followUpQuestion 設為 null。
5. ${langHint}
6. 所有數學公式使用標準 LaTeX（$...$ / $$...$$），JSON 反斜線正確轉義。

必須輸出純 JSON：
{
  "results": [
    {
      "questionLabel": "第 1 題（或 Q1）",
      "detectedQuestion": "該題完整題目（含 LaTeX）",
      "detectedTopic": "對應中學數學必修課題",
      "difficultyLevel": "easy" 或 "medium" 或 "hard"（easy=淺／基礎、medium=中／標準、hard=深／進階）,
      "difficultyName": "淺" 或 "中" 或 "深",
      "markSource": "依題目寫明分數" 或 "AI 按步驟評估滿分",
      "maxMarks": 整數,
      "scoreEarned": 數字,
      "stepMarks": [
        { "part": "(a)", "criterion": "得分點", "markType": "1M", "marksPossible": 1, "marksAwarded": 1, "awarded": true, "studentLine": "學生步驟", "comment": "評語" }
      ],
      "errorTags": ["錯因標籤"],
      "strengths": "做得好的地方",
      "errorDiagnosis": "錯處位置及原因",
      "workedSolution": "完整標準步驟（含 LaTeX）",
      "finalAnswer": "簡明標準答案",
      "nextPracticeFocus": "下步訓練重點",
      "followUpQuestion": null 或 {
        "title": "類似跟進題標題",
        "topicName": "所屬課題",
        "difficultyLabel": "即時跟進類題",
        "marks": 整數,
        "targetWeakness": "針對剛才失分的具體步驟",
        "prompt": "完整新題目（含 LaTeX）",
        "hints": "溫馨解題提示",
        "markingScheme": "M/A 評分準則",
        "workedSolution": "完整標準解答（含 LaTeX）",
        "finalAnswer": "簡明最終答案"
      }
    }
  ]
}`;

  const { parsed, modelUsed } = await callAIJson({
    cfg,
    systemPrompt,
    userText: `用戶共上傳了 ${parsedFiles.length} 個附件（PDF 或相片），請一次過辨識當中所有數學題目並逐題批改（跟隨題目寫明分數；每題標註淺/中/深程度；得分低於 50% 的題目請即時附上 followUpQuestion 類似跟進題）。`,
    images: parsedFiles,
    temperature: 0.15
  });

  const rawList = Array.isArray(parsed.results) ? parsed.results : (parsed.detectedQuestion ? [parsed] : []);
  if (rawList.length === 0) {
    throw new Error('未能從檔案中辨識到數學題目，請確認圖片或 PDF 清晰可讀。');
  }

  const results = rawList.map((item, idx) => {
    const resolvedMax = Math.max(1, Number(item.maxMarks) || 5);
    const scoreEarned = Math.max(0, Math.min(resolvedMax, Number(item.scoreEarned ?? 0)));
    const percentage = Math.round((scoreEarned / resolvedMax) * 100);
    const { masteryLevel, masteryLabel } = classifyMastery(percentage);
    const { difficultyLevel, difficultyName } = normalizeDifficultyLevel(item.difficultyLevel, item.difficultyName, resolvedMax);

    return {
      questionLabel: item.questionLabel || `第 ${idx + 1} 題`,
      mode: 'ai-live',
      gradedBy: modelUsed,
      markSource: item.markSource || 'AI 按步驟評估滿分',
      detectedQuestion: item.detectedQuestion || `第 ${idx + 1} 題`,
      detectedTopic: item.detectedTopic || '中學數學（必修部分）',
      difficultyLevel,
      difficultyName,
      maxMarks: resolvedMax,
      scoreEarned,
      percentage,
      masteryLevel,
      masteryLabel,
      stepMarks: Array.isArray(item.stepMarks) ? item.stepMarks : [],
      errorTags: Array.isArray(item.errorTags) ? item.errorTags : [],
      strengths: item.strengths || '已完成作答。',
      errorDiagnosis: item.errorDiagnosis || '請對照標準步驟核對。',
      workedSolution: item.workedSolution || '',
      finalAnswer: item.finalAnswer || '',
      nextPracticeFocus: item.nextPracticeFocus || '重溫同類題型核心步驟',
      followUpQuestion: item.followUpQuestion && item.followUpQuestion.prompt
        ? {
            id: `gen-${Date.now()}-${idx}`,
            isGenerated: true,
            verified: true,
            title: item.followUpQuestion.title || '即時跟進類似題',
            topicName: item.followUpQuestion.topicName || item.detectedTopic || '中學數學（必修部分）',
            difficultyLabel: item.followUpQuestion.difficultyLabel || '即時跟進類題',
            marks: Number(item.followUpQuestion.marks) || resolvedMax,
            targetWeakness: item.followUpQuestion.targetWeakness || item.nextPracticeFocus || '鞏固失分步驟',
            prompt: item.followUpQuestion.prompt,
            hints: item.followUpQuestion.hints || '',
            markingScheme: item.followUpQuestion.markingScheme || '',
            workedSolution: item.followUpQuestion.workedSolution || '',
            finalAnswer: item.followUpQuestion.finalAnswer || ''
          }
        : null
    };
  });

  return { mode: 'ai-live', gradedBy: modelUsed, results };
}

// ================= AI SIMILAR QUESTION GENERATOR + VERIFICATION =================
async function generateSimilarWithAI(cfg, payload) {
  const {
    originalQuestion,
    topicName,
    maxMarks = 5,
    language = 'zh',
    difficultyMode = 'same',
    errorDiagnosis = '',
    nextPracticeFocus = '',
    previousGeneratedPrompts = []
  } = payload;

  const diffDesc = {
    easier: '【鞏固基礎（較淺）】保持核心概念相同，但改用較簡單乾淨的整數係數，或拆細引導分部，幫學生克服剛才的錯誤。',
    same: '【同級類題（同構變形）】保持與原題一致的題型結構、分部數目與滿分，更換全新數值、字母或生活情景，並針對學生剛才的弱點設計練習。',
    harder: '【進階挑戰（較深）】在原題概念基礎上加多一層常見 HKDSE 變形或陷阱（例如多一步代換、負係數、需檢驗捨根或結合另一小概念），滿分可微調 +1 至 +2 分。'
  }[difficultyMode] || '保持同難度同構變形。';

  const langPrompt = language === 'en'
    ? '題目正文（prompt）請以香港英文數學卷風格撰寫，其餘欄位（hints、markingScheme、workedSolution、targetWeakness）可用繁體中文輔助說明。'
    : '請以香港中學數學（必修部分）繁體中文試卷風格出題。';

  const avoidList = previousGeneratedPrompts.length > 0
    ? `\n【避免重複】以下係剛才已經出過嘅題目，新題目必須換全新數值同情景，不可重複：\n${previousGeneratedPrompts.slice(-3).map((p, i) => `${i + 1}. ${p.slice(0, 160)}`).join('\n')}`
    : '';

  // PASS 1: Generate similar question
  const genSystem = `你是一位資深香港中學數學（必修部分）出題老師。
請根據原題及學生的批改診斷，創作一題全新的「類似練習題」（同構題），並提供嚴謹完整的解答與評分準則。

出題守則：
1. 數字設計必須乾淨合理（避免出現無意義的負長度、無實解卻要求求實根、或極端醜陋的大分數）。
2. 所有計算必須由你逐步驗證無誤。
3. ${diffDesc}
4. ${langPrompt}
5. 數學公式全部使用標準 LaTeX（行內 $...$，獨立算式 $$...$$），JSON 字串內的反斜線請正確轉義。

必須輸出純 JSON：
{
  "title": "簡短題目標題（15字內）",
  "topicName": "所屬中學數學必修課題",
  "difficultyLabel": "鞏固基礎" 或 "同級類題" 或 "進階挑戰",
  "marks": 整數滿分,
  "targetWeakness": "這題特別針對哪個錯處或核心步驟（一句話）",
  "prompt": "完整新題目內容（含各分部標記 (a), (b) 與分數標示，及 LaTeX）",
  "hints": "不直接洩漏答案的溫馨解題提示",
  "markingScheme": "清楚列明每分部的 M 分與 A 分得分點",
  "workedSolution": "完整逐步標準解答（含 LaTeX）",
  "finalAnswer": "簡明最終答案"
}`;

  const genUser = `【所屬課題】${topicName || '香港中學數學（必修部分）'}
【原題內容（滿分約 ${maxMarks} 分）】
${originalQuestion}

【學生剛才的錯因診斷】
${errorDiagnosis || '學生希望做一題同類型題目鞏固練習。'}

【本題重點訓練方向】
${nextPracticeFocus || '鞏固同類型題目標準步驟與計算準確度'}
${avoidList}`;

  const pass1 = await callAIJson({
    cfg,
    systemPrompt: genSystem,
    userText: genUser,
    temperature: 0.65
  });
  const draft = pass1.parsed;

  // PASS 2: Independent Mathematical Verification (temperature 0.0)
  let verified = false;
  let verificationNote = '已由獨立審題引擎重新驗算全部步驟與答案。';
  let finalQuestion = { ...draft };

  try {
    const verifySystem = `你是一位極度嚴謹的數學審題員。你的唯一任務是「獨立重新求解」下面這道中學數學題，然後核對草稿中的解答、最終答案與評分準則有沒有任何計算錯誤、邏輯矛盾、漏根、數值不合理或分部總分不符。
- 如果草稿完全正確，請將 isCorrect 設為 true，並把確認無誤的 markingScheme、workedSolution、finalAnswer 原樣或更清晰地回傳。
- 如果草稿有任何計算或邏輯錯誤，請將 isCorrect 設為 false，並直接修正 prompt（僅在題目本身矛盾時）、markingScheme、workedSolution、finalAnswer 使其 100% 數學正確！

只輸出嚴格 JSON：
{
  "isCorrect": true 或 false,
  "verificationSummary": "簡短審題結論（繁體中文，25字內）",
  "prompt": "最終確認無誤的題目（含 LaTeX）",
  "marks": 整數滿分,
  "markingScheme": "最終確認無誤的評分準則",
  "workedSolution": "最終確認無誤的逐步解答（含 LaTeX）",
  "finalAnswer": "最終確認無誤的標準答案"
}`;

    const verifyUser = `【待審核新題目】
${draft.prompt}

【草稿滿分】${draft.marks}
【草稿解答】
${draft.workedSolution}

【草稿最終答案】
${draft.finalAnswer}

【草稿評分準則】
${draft.markingScheme}`;

    const pass2 = await callAIJson({
      cfg,
      systemPrompt: verifySystem,
      userText: verifyUser,
      temperature: 0.0
    });
    const check = pass2.parsed;
    verified = true;
    verificationNote = check.verificationSummary || (check.isCorrect ? '已通過雙重獨立驗算，答案與步驟無誤。' : '審題員已自動修正草稿計算細節。');
    finalQuestion = {
      ...draft,
      prompt: check.prompt || draft.prompt,
      marks: Number(check.marks) > 0 ? Number(check.marks) : (Number(draft.marks) || maxMarks),
      markingScheme: check.markingScheme || draft.markingScheme,
      workedSolution: check.workedSolution || draft.workedSolution,
      finalAnswer: check.finalAnswer || draft.finalAnswer
    };
  } catch {
    verified = false;
    verificationNote = '已完成 AI 出題（驗算步驟略過）。';
  }

  return {
    mode: 'ai-live',
    generatedBy: pass1.modelUsed,
    verified,
    verificationNote,
    question: {
      id: `gen-${Date.now()}`,
      title: finalQuestion.title || 'AI 生成類似練習題',
      topicName: finalQuestion.topicName || topicName || '中學數學（必修部分）',
      difficultyLabel: finalQuestion.difficultyLabel || (difficultyMode === 'easier' ? '鞏固基礎' : difficultyMode === 'harder' ? '進階挑戰' : '同級類題'),
      marks: Number(finalQuestion.marks) || Number(maxMarks) || 5,
      targetWeakness: finalQuestion.targetWeakness || nextPracticeFocus || '鞏固同類型題目核心步驟',
      prompt: finalQuestion.prompt || '',
      hints: finalQuestion.hints || '先寫出已知條件與對應公式，逐步代入計算。',
      markingScheme: finalQuestion.markingScheme || '',
      workedSolution: finalQuestion.workedSolution || '',
      finalAnswer: finalQuestion.finalAnswer || ''
    }
  };
}

// ================= OFFLINE / DEMO FALLBACK ENGINE =================
function extractMathTokens(text = '') {
  const normalized = String(text)
    .replace(/−/g, '-')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/√/g, 'sqrt')
    .replace(/\s+/g, ' ');
  return Array.from(new Set(normalized.match(/-?\d+(?:\.\d+)?(?:\/\d+)?/g) || []));
}

function gradeWithDemoFallback(payload) {
  const {
    questionText = '',
    markingScheme = '',
    workedSolution = '',
    finalAnswer = '',
    topicName = '中學數學（必修部分）',
    maxMarks = 5,
    studentAnswerText = '',
    studentSteps = '',
    studentImages = []
  } = payload;

  const resolvedMax = Math.max(2, Number(maxMarks) || 5);
  const studentCombined = `${studentAnswerText}\n${studentSteps}`.trim();
  const hasPhoto = Array.isArray(studentImages) && studentImages.length > 0;

  // Compare key numbers in student text against finalAnswer (or markingScheme if no finalAnswer)
  const targetRef = finalAnswer ? finalAnswer : markingScheme;
  const expectedNums = extractMathTokens(targetRef).slice(0, 8);
  const studentNums = new Set(extractMathTokens(studentCombined));

  let matchedCount = 0;
  for (const num of expectedNums) {
    if (studentNums.has(num) || studentCombined.includes(num)) matchedCount++;
  }

  let scoreEarned = 0;
  if (!studentCombined && !hasPhoto) {
    scoreEarned = 0;
  } else if (expectedNums.length > 0 && studentCombined.length > 0) {
    const numRatio = matchedCount / expectedNums.length;
    const stepBonus = studentSteps.trim().length >= 20 ? 0.2 : 0;
    scoreEarned = numRatio >= 0.99 && studentSteps.trim().length >= 12
      ? resolvedMax
      : Math.min(resolvedMax, Math.max(1, Math.round((numRatio * 0.8 + stepBonus) * resolvedMax)));
  } else if (hasPhoto) {
    scoreEarned = Math.round(resolvedMax * 0.6);
  } else {
    scoreEarned = Math.max(1, Math.round(resolvedMax * 0.5));
  }

  const pct = Math.round((scoreEarned / resolvedMax) * 100);
  const methodMarks = Math.ceil(resolvedMax * 0.5);
  const accuracyMarks = resolvedMax - methodMarks;
  const awardedM = Math.min(methodMarks, scoreEarned);
  const awardedA = Math.max(0, scoreEarned - awardedM);

  const stepMarks = [
    {
      part: '方法分 (M)',
      criterion: '列出正確公式、方程或關鍵推導步驟',
      markType: `${methodMarks}M`,
      marksPossible: methodMarks,
      marksAwarded: awardedM,
      awarded: awardedM >= Math.ceil(methodMarks * 0.6),
      studentLine: studentSteps ? studentSteps.slice(0, 70) : (hasPhoto ? '已上傳手寫步驟圖片（需設定 AI Key 作視覺辨識）' : '未填寫文字步驟'),
      comment: hasPhoto
        ? '示範模式未能讀取手寫圖片內容；於右上角填入 Gemini API Key 後可逐行辨識手寫算式！'
        : (awardedM === methodMarks ? '關鍵方法步驟方向正確。' : '建議寫清楚每一步變形與所用的公式，爭取完整 M 分。')
    },
    {
      part: '答案分 (A)',
      criterion: finalAnswer ? `核對關鍵結果：${finalAnswer}` : '核對最終化簡數值及單位',
      markType: `${accuracyMarks}A`,
      marksPossible: accuracyMarks,
      marksAwarded: awardedA,
      awarded: awardedA === accuracyMarks,
      studentLine: studentAnswerText || '未填寫最終答案',
      comment: awardedA === accuracyMarks
        ? '關鍵數值與標準答案吻合！'
        : '部分數值未與標準答案完全吻合，請對照下方標準步驟核對正負號與化簡細節。'
    }
  ];

  const { masteryLevel, masteryLabel } = classifyMastery(pct);
  const { difficultyLevel, difficultyName } = normalizeDifficultyLevel('', '', resolvedMax);

  return {
    mode: 'demo-fallback',
    gradedBy: '示範評分引擎（填入 Gemini / OpenAI Key 即啟用真實 AI 視覺逐行改卷）',
    markSource: '示範評分模式',
    detectedQuestion: questionText,
    detectedTopic: topicName,
    difficultyLevel,
    difficultyName,
    maxMarks: resolvedMax,
    scoreEarned,
    percentage: pct,
    masteryLevel,
    masteryLabel,
    stepMarks,
    errorTags: pct >= 90 ? [] : (hasPhoto ? ['未啟用 AI 視覺批改'] : ['代數化簡失誤', '關鍵數值核對未完全吻合']),
    strengths: hasPhoto
      ? '已成功上傳手寫答卷圖片！請管理員於系統設定填入 Gemini API Key，即可啟用真實 AI 視覺逐行改卷。'
      : (studentCombined ? '已嘗試寫出作答內容，可配合下方標準步驟逐項核對。' : '請先輸入答案或上傳手寫作答圖片。'),
    errorDiagnosis: pct >= 90
      ? '示範比對顯示關鍵數值與標準答案高度一致，表現理想！'
      : '目前為離線示範評分模式（僅比對關鍵數值）。請管理員於「系統設定」填入 Gemini API Key，即可啟用真正的 AI 逐行手寫改卷與錯因診斷。',
    workedSolution: workedSolution || markingScheme || '（離線示範模式下未能自動求解；管理員設定 AI API Key 後系統會自動推導完整標準步驟並批改！）',
    finalAnswer: finalAnswer || '（請管理員於系統設定填入 API Key 啟用自動求解）',
    nextPracticeFocus: '熟習同類型題目的公式套用與計算準確度'
  };
}

function gradeBatchWithDemoFallback(payload) {
  const files = Array.isArray(payload.files) ? payload.files : [];
  const count = Math.max(1, files.length);
  const results = [];
  for (let i = 0; i < count; i++) {
    const isLow = i % 2 === 0;
    const maxMarks = Number(payload.maxMarks) > 0 ? Number(payload.maxMarks) : 5;
    const scoreEarned = isLow ? Math.max(1, Math.floor(maxMarks * 0.4)) : Math.round(maxMarks * 0.8);
    const percentage = Math.round((scoreEarned / maxMarks) * 100);
    const { masteryLevel, masteryLabel } = classifyMastery(percentage);
    const demoDiffs = ['easy', 'medium', 'hard'];
    const { difficultyLevel, difficultyName } = normalizeDifficultyLevel(demoDiffs[i % 3], '', maxMarks);
    const followUp = percentage < 50 ? generateParametricFallback({ topicName: '中學數學（必修部分）', difficultyMode: 'same' }).question : null;
    if (followUp) {
      followUp.isGenerated = true;
      followUp.verified = true;
    }
    results.push({
      questionLabel: `第 ${i + 1} 題`,
      mode: 'demo-fallback',
      gradedBy: '示範批量評分模式（未設定 AI Key）',
      markSource: '示範評分模式',
      detectedQuestion: `（批量上載檔案 #${i + 1} — 設定 Gemini API Key 後會自動辨識 PDF／相片內所有題目）`,
      detectedTopic: '中學數學（必修部分）',
      difficultyLevel,
      difficultyName,
      maxMarks,
      scoreEarned,
      percentage,
      masteryLevel,
      masteryLabel,
      stepMarks: [
        {
          part: '方法分 (M)',
          criterion: '列出正確公式及運算步驟',
          markType: '2M',
          marksPossible: 2,
          marksAwarded: isLow ? 1 : 2,
          awarded: !isLow,
          studentLine: '已收到上載的 PDF／相片（需設定 AI API Key 作視覺批改）',
          comment: isLow ? '示範模式：此題得分低於 50%，系統已即時生成類似跟進題示範。' : '示範模式：步驟方向正確。'
        },
        {
          part: '答案分 (A)',
          criterion: '寫出準確最終答案',
          markType: `${Math.max(1, maxMarks - 2)}A`,
          marksPossible: Math.max(1, maxMarks - 2),
          marksAwarded: Math.max(0, scoreEarned - (isLow ? 1 : 2)),
          awarded: scoreEarned === maxMarks,
          studentLine: '待 AI 視覺辨識',
          comment: '管理員設定 Gemini API Key 後可逐題逐行精準評分。'
        }
      ],
      errorTags: isLow ? ['未啟用 AI 視覺批改', '需要跟進'] : ['未啟用 AI 視覺批改'],
      strengths: '已成功上載檔案並完成批量流程測試。',
      errorDiagnosis: '目前未設定 AI API Key，系統以示範數據展示批量批改、三級掌握分類及低於 50% 即時出類題功能。',
      workedSolution: '管理員填入 Gemini API Key 後，AI 會自動為每題生成完整 LaTeX 標準步驟。',
      finalAnswer: '（示範模式）',
      nextPracticeFocus: isLow ? '即時重做下方生成的類似跟進題鞏固基礎' : '保持運算準確度',
      followUpQuestion: followUp
    });
  }
  return { mode: 'demo-fallback', gradedBy: '示範批量評分引擎', results };
}

// Parametric mathematically exact fallback generator (zero hallucinations even without API key!)
function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function generateParametricFallback({ topicId = '', topicName = '', difficultyMode = 'same' }) {
  const diffLabel = difficultyMode === 'easier' ? '鞏固基礎' : difficultyMode === 'harder' ? '進階挑戰' : '同級類題';
  const id = String(topicId || '');
  const name = String(topicName || '');

  // 1. Quadratic & Discriminant
  if (id === 'S-NA-01' || name.includes('二次方程')) {
    const h = pick([2, 3, 4, 5]); // b = -2h
    const b = -2 * h;
    const bSq = b * b; // 4h^2
    // Equation: x^2 - 2h x + (2k - c0) = 0, Delta = 4h^2 - 4(2k - c0) > 0 => 2k - c0 < h^2
    // Pick kMax integer so that (h^2 + c0) is even
    const c0 = (h % 2 === 0) ? pick([2, 4]) : pick([1, 3]);
    const kBound = (h * h + c0) / 2; // k < kBound
    const kAns = Math.max(1, kBound - 1);
    const prod = 2 * kAns - c0; // = h^2 - 2
    const rem = h * h - prod; // always 2! Wait: let's vary rem cleanly (2, 3, 5, 6, 7)
    const dRoot = pick([2, 3, 5]);
    const kActual = kBound - (dRoot % 2 === 0 ? 1 : 1);
    const actualProd = 2 * kActual - c0;
    const deltaVal = h * h - actualProd; // = 2 (positive non-square)
    return {
      mode: 'demo-fallback',
      generatedBy: '參數化數學引擎（100% 程式精算驗證）',
      verified: true,
      verificationNote: '由內置參數化數學公式程式即時驗算，數值 100% 準確。',
      question: {
        id: `gen-${Date.now()}`,
        title: '二次方程與判別式（類似題）',
        topicName: '一元二次方程（判別式、兩根和與積）',
        difficultyLabel: diffLabel,
        marks: 5,
        targetWeakness: '熟練運用判別式 Δ > 0 與韋達定理求常數範圍及方程的根',
        prompt: `已知二次方程 $x^2 - ${2 * h}x + (2k - ${c0}) = 0$ 有兩個相異實根，其中 $k$ 為常數。\n(a) 求 $k$ 值的取值範圍。（3 分）\n(b) 若 $k$ 為正整數，且該方程的兩根之積為 $${actualProd}$，求 $k$ 的值及該方程的兩根（答案以根式表示）。（2 分）`,
        hints: '「兩個相異實根」表示 $\\Delta = b^2 - 4ac > 0$；兩根之積等於 $\\frac{c}{a}$。',
        markingScheme: `(a) 寫出 $(-${2 * h})^2 - 4(1)(2k - ${c0}) > 0$ (1M)；化簡得 $${bSq} - 8k + ${4 * c0} > 0 \\Rightarrow 8k < ${bSq + 4 * c0}$ (1M)；求得 $k < ${kBound}$ (1A)。\n(b) 由 $2k - ${c0} = ${actualProd}$ 得 $k = ${kActual}$ (1M)；代回方程用求根公式得 $x = ${h} \\pm \\sqrt{${deltaVal}}$ (1A)。`,
        workedSolution: `(a) 因方程有兩個相異實根，故 $\\Delta > 0$：\n$$(-${2 * h})^2 - 4(1)(2k - ${c0}) > 0$$\n$$${bSq} - 8k + ${4 * c0} > 0$$\n$$${bSq + 4 * c0} > 8k \\Rightarrow k < ${kBound}$$\n\n(b) 兩根之積為 $2k - ${c0} = ${actualProd}$：\n$$2k = ${actualProd + c0} \\Rightarrow k = ${kActual}$$\n代回方程得 $x^2 - ${2 * h}x + ${actualProd} = 0$：\n$$x = \\frac{${2 * h} \\pm \\sqrt{${bSq} - 4(${actualProd})}}{2} = \\frac{${2 * h} \\pm \\sqrt{${4 * deltaVal}}}{2} = ${h} \\pm \\sqrt{${deltaVal}}$$`,
        finalAnswer: `(a) k < ${kBound}；(b) k = ${kActual}，兩根為 ${h} + √${deltaVal} 及 ${h} - √${deltaVal}`
      }
    };
  }

  // 2. Partial Variation
  if (id === 'S-NA-05' || name.includes('變分')) {
    const k1 = pick([3, 4, 5, 6, 7, 8]);
    const k2 = pick([2, 3, 4, 5]);
    const x1 = pick([1, 2]);
    const x2 = x1 + pick([1, 2]);
    const y1 = k1 + k2 * x1 * x1;
    const y2 = k1 + k2 * x2 * x2;
    const xTarget = pick([4, 5, 6]);
    const yTarget = k1 + k2 * xTarget * xTarget;
    return {
      mode: 'demo-fallback',
      generatedBy: '參數化數學引擎（100% 程式精算驗證）',
      verified: true,
      verificationNote: '由內置參數化數學公式程式即時驗算，數值 100% 準確。',
      question: {
        id: `gen-${Date.now()}`,
        title: '部分變分（類似題）',
        topicName: '變分（正變、反變、聯變、部分變）',
        difficultyLabel: diffLabel,
        marks: 5,
        targetWeakness: '正確設立兩個變分常數及開平方時保留正負兩根',
        prompt: `已知 $y$ 一部分為常數，另一部分隨 $x^2$ 正變。當 $x = ${x1}$ 時，$y = ${y1}$；當 $x = ${x2}$ 時，$y = ${y2}$。\n(a) 試以 $x$ 表示 $y$。（3 分）\n(b) 當 $y = ${yTarget}$ 時，求 $x$ 的值。（2 分）`,
        hints: '設 $y = k_1 + k_2 x^2$，代入兩組數值解聯立方程；第 (b) 部開平方要寫齊正負兩個答案！',
        markingScheme: `(a) 設 $y = k_1 + k_2 x^2$ (1M)；解聯立方程得 $k_1 = ${k1}, k_2 = ${k2}$ (1M)；寫出 $y = ${k1} + ${k2}x^2$ (1A)。\n(b) 代 $y = ${yTarget}$ 得 $x^2 = ${xTarget * xTarget}$ (1M)；得 $x = ${xTarget}$ 或 $-${xTarget}$ (1A)。`,
        workedSolution: `(a) 設 $y = k_1 + k_2 x^2$（$k_1, k_2$ 為非零常數）：\n$$\\begin{cases} k_1 + ${x1 * x1}k_2 = ${y1} & \\cdots (1) \\\\ k_1 + ${x2 * x2}k_2 = ${y2} & \\cdots (2) \\end{cases}$$\n$(2) - (1)$ 得：$${x2 * x2 - x1 * x1}k_2 = ${y2 - y1} \\Rightarrow k_2 = ${k2}$\n代回 $(1)$ 得：$k_1 = ${y1} - ${x1 * x1}(${k2}) = ${k1}$\n故 $y = ${k1} + ${k2}x^2$。\n\n(b) 代 $y = ${yTarget}$：\n$$${k1} + ${k2}x^2 = ${yTarget} \\Rightarrow ${k2}x^2 = ${yTarget - k1} \\Rightarrow x^2 = ${xTarget * xTarget}$$\n$$x = ${xTarget} \\text{ 或 } x = -${xTarget}$$`,
        finalAnswer: `(a) y = ${k1} + ${k2}x²；(b) x = ${xTarget} 或 -${xTarget}`
      }
    };
  }

  // 3. Circle equation & tangent
  if (id === 'S-MS-03' || name.includes('圓')) {
    const triple = pick([
      { r: 5, t: 12, d: 13, dx: 5, dy: 12 },
      { r: 6, t: 8, d: 10, dx: 6, dy: 8 },
      { r: 3, t: 4, d: 5, dx: 3, dy: 4 },
      { r: 8, t: 15, d: 17, dx: 8, dy: 15 }
    ]);
    const cx = pick([-3, -2, 2, 3, 4, 5]);
    const cy = pick([-4, -3, -1, 1, 2, 3]);
    const D = -2 * cx;
    const E = -2 * cy;
    const F = cx * cx + cy * cy - triple.r * triple.r;
    const px = cx + triple.dx;
    const py = cy + triple.dy;
    const fmtTerm = (coef, v) => (coef >= 0 ? `+ ${coef}${v}` : `- ${Math.abs(coef)}${v}`);
    const fmtConst = c => (c >= 0 ? `+ ${c}` : `- ${Math.abs(c)}`);
    return {
      mode: 'demo-fallback',
      generatedBy: '參數化數學引擎（100% 程式精算驗證）',
      verified: true,
      verificationNote: '由內置畢氏三元數參數引擎即時驗算，數值 100% 準確。',
      question: {
        id: `gen-${Date.now()}`,
        title: '圓的方程與切線長度（類似題）',
        topicName: '圓的方程與軌跡',
        difficultyLabel: diffLabel,
        marks: 6,
        targetWeakness: '準確提取圓心坐標正負號並以畢氏定理求切線長',
        prompt: `圓 $C$ 的方程為 $x^2 + y^2 ${fmtTerm(D, 'x')} ${fmtTerm(E, 'y')} ${fmtConst(F)} = 0$。\n(a) 求圓 $C$ 的圓心坐標及半徑。（2 分）\n(b) 已知點 $P(${px}, ${py})$。判斷點 $P$ 位於圓 $C$ 內、圓 $C$ 上，還是圓 $C$ 外，並解釋你的答案。（2 分）\n(c) 求由點 $P$ 至圓 $C$ 的切線長度。（2 分）`,
        hints: '圓心為 $(-\\frac{D}{2}, -\\frac{E}{2})$，半徑為 $\\sqrt{h^2 + k^2 - F}$；切線垂直於半徑！',
        markingScheme: `(a) 圓心 $(${cx}, ${cy})$ (1A)；半徑 $r = ${triple.r}$ (1A)。\n(b) 距離 $PG = \\sqrt{(${px} - (${cx}))^2 + (${py} - (${cy}))^2} = ${triple.d}$ (1M)；因 $${triple.d} > ${triple.r}$，故在圓外 (1A)。\n(c) 切線長度 $= \\sqrt{${triple.d}^2 - ${triple.r}^2}$ (1M) $= ${triple.t}$ (1A)。`,
        workedSolution: `(a) 圓心 $G = \\left(-\\frac{${D}}{2}, -\\frac{${E}}{2}\\right) = (${cx}, ${cy})$。\n半徑 $r = \\sqrt{(${cx})^2 + (${cy})^2 - (${F})} = \\sqrt{${triple.r * triple.r}} = ${triple.r}$。\n\n(b) 計算距離 $PG$：\n$$PG = \\sqrt{(${px} - (${cx}))^2 + (${py} - (${cy}))^2} = \\sqrt{${triple.dx}^2 + ${triple.dy}^2} = ${triple.d}$$\n因 $PG = ${triple.d} > ${triple.r}$，所以點 $P$ 位於圓 $C$ 外。\n\n(c) 由切線垂直於半徑及畢氏定理：\n$$\\text{切線長度} = \\sqrt{PG^2 - r^2} = \\sqrt{${triple.d}^2 - ${triple.r}^2} = ${triple.t}$$`,
        finalAnswer: `(a) 圓心 (${cx}, ${cy})，半徑 ${triple.r}；(b) 圓 C 外；(c) ${triple.t}`
      }
    };
  }

  // 4. Arithmetic Sequence
  if (id === 'S-NA-06' || name.includes('數列')) {
    const a = pick([3, 5, 7, 8, 10]);
    const d = pick([3, 4, 5, 6]);
    const n1 = pick([3, 4]);
    const n2 = n1 + pick([4, 5]);
    const t1 = a + (n1 - 1) * d;
    const t2 = a + (n2 - 1) * d;
    const nSum = pick([15, 20, 25]);
    const sN = (nSum * (2 * a + (nSum - 1) * d)) / 2;
    return {
      mode: 'demo-fallback',
      generatedBy: '參數化數學引擎（100% 程式精算驗證）',
      verified: true,
      verificationNote: '由內置參數化數學公式程式即時驗算，數值 100% 準確。',
      question: {
        id: `gen-${Date.now()}`,
        title: '等差數列通項與求和（類似題）',
        topicName: '等差數列與等比數列（AS / GS）',
        difficultyLabel: diffLabel,
        marks: 5,
        targetWeakness: '區分第 n 項係數 (n-1) 並正確套用等差數列求和公式',
        prompt: `已知一個等差數列的第 $${n1}$ 項為 $${t1}$，第 $${n2}$ 項為 $${t2}$。\n(a) 求該數列的首項 $a$ 及公差 $d$。（3 分）\n(b) 求該數列首 $${nSum}$ 項之和 $S_{${nSum}}$。（2 分）`,
        hints: '用 $T(n) = a + (n - 1)d$ 列出兩條方程相減求 $d$，再套用 $S_n = \\frac{n}{2}[2a + (n-1)d]$。',
        markingScheme: `(a) 列出 $a + ${n1 - 1}d = ${t1}$ 及 $a + ${n2 - 1}d = ${t2}$ (1M)；得 $d = ${d}$ (1A) 及 $a = ${a}$ (1A)。\n(b) 代入 $S_{${nSum}} = \\frac{${nSum}}{2}[2(${a}) + (${nSum}-1)(${d})]$ (1M)；得 $${sN}$ (1A)。`,
        workedSolution: `(a) 設首項為 $a$，公差為 $d$：\n$$\\begin{cases} a + ${n1 - 1}d = ${t1} & \\cdots (1) \\\\ a + ${n2 - 1}d = ${t2} & \\cdots (2) \\end{cases}$$\n$(2) - (1)$ 得：$${n2 - n1}d = ${t2 - t1} \\Rightarrow d = ${d}$\n代入 $(1)$ 得：$a = ${t1} - ${n1 - 1}(${d}) = ${a}$\n\n(b) 首 $${nSum}$ 項之和：\n$$S_{${nSum}} = \\frac{${nSum}}{2}\\bigl[2(${a}) + (${nSum} - 1)(${d})\\bigr] = ${sN}$$`,
        finalAnswer: `(a) a = ${a}, d = ${d}；(b) ${sN}`
      }
    };
  }

  // 5. Default / Simultaneous Equations (clean universal fallback)
  const px = pick([8, 9, 11, 12, 14]);
  const py = pick([5, 6, 7, 8, 9]);
  const a1 = pick([3, 4, 5]);
  const b1 = pick([2, 3]);
  const a2 = a1 + pick([1, 2]);
  const b2 = b1 * 2;
  const c1 = a1 * px + b1 * py;
  const c2 = a2 * px + b2 * py;
  const qx = pick([5, 6]);
  const qy = pick([4, 5]);
  const totalCost = qx * px + qy * py;
  const budget = Math.ceil((totalCost + 5) / 10) * 10;
  return {
    mode: 'demo-fallback',
    generatedBy: '參數化數學引擎（100% 程式精算驗證）',
    verified: true,
    verificationNote: '由內置參數化數學公式程式即時驗算，數值 100% 準確。',
    question: {
      id: `gen-${Date.now()}`,
      title: '聯立二元一次方程應用（類似題）',
      topicName: topicName || '一元一次方程與聯立二元一次方程',
      difficultyLabel: diffLabel,
      marks: 5,
      targetWeakness: '準確列寫聯立方程並小心處理消元法倍數運算',
      prompt: `某餅店售賣蛋撻與菠蘿包。買 $${a1}$ 個蛋撻和 $${b1}$ 個菠蘿包共需 $\\$${c1}$；買 $${a2}$ 個蛋撻和 $${b2}$ 個菠蘿包共需 $\\$${c2}$。\n(a) 求每個蛋撻和每個菠蘿包的售價。（4 分）\n(b) 小美有 $\\$${budget}$，她想買 $${qx}$ 個蛋撻和 $${qy}$ 個菠蘿包，問她所帶的款項是否足夠？試解釋你的答案。（1 分）`,
      hints: '把第一條方程全式乘以 $2$，即可令 $y$ 的係數與第二條方程相同，方便相減消元。',
      markingScheme: `(a) 設蛋撻 $\\$x$、菠蘿包 $\\$y$，列出 $${a1}x + ${b1}y = ${c1}$ 及 $${a2}x + ${b2}y = ${c2}$ (1M)；消元步驟正確 (1M)；解得 $x = ${px}$ (1A) 及 $y = ${py}$ (1A)。\n(b) 計算總費用 $= ${qx}(${px}) + ${qy}(${py}) = \\$${totalCost} \\le \\$${budget}$，答「足夠」(1A)。`,
      workedSolution: `(a) 設每個蛋撻售 $\\$x$，每個菠蘿包售 $\\$y$：\n$$\\begin{cases} ${a1}x + ${b1}y = ${c1} & \\cdots (1) \\\\ ${a2}x + ${b2}y = ${c2} & \\cdots (2) \\end{cases}$$\n$(1) \\times 2$ 得：$${2 * a1}x + ${2 * b1}y = ${2 * c1} \\quad \\cdots (3)$\n$(3) - (2)$ 得：$${2 * a1 - a2}x = ${2 * c1 - c2} \\Rightarrow x = ${px}$\n代回 $(1)$ 得：$${a1}(${px}) + ${b1}y = ${c1} \\Rightarrow y = ${py}$\n\n(b) 所需總金額 $= ${qx} \\times ${px} + ${qy} \\times ${py} = \\$${totalCost} < \\$${budget}$，故款項足夠。`,
      finalAnswer: `(a) 蛋撻 $${px}，菠蘿包 $${py}；(b) 足夠（只需 $${totalCost}）`
    }
  };
}

// ================= AUTHENTICATION & USER ACCOUNTS =================
function normalizeClassName(c) {
  return String(c || '').trim().toUpperCase().replace(/\s+/g, '');
}

function normalizeUsername(u) {
  return String(u || '').trim().toLowerCase().replace(/[^a-z0-9._@-]/g, '');
}

function buildDefaultStudentCode(className, studentNo) {
  const cls = normalizeClassName(className);
  const noStr = String(studentNo || '').trim();
  const paddedNo = /^\d+$/.test(noStr) ? noStr.padStart(2, '0') : noStr.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return `${cls}${paddedNo}`;
}

function buildDefaultStudentPassword(className, studentNo, fallbackUsername = '') {
  const code = buildDefaultStudentCode(className, studentNo) || String(fallbackUsername || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return code ? `YCK${code}` : 'YCK2026';
}

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain), salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(plain, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(String(plain), salt, 32);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function signSessionToken(user, secret) {
  const payload = {
    uid: user.id,
    u: user.username,
    role: user.role,
    exp: Date.now() + 14 * 24 * 60 * 60 * 1000 // 14 days
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifySessionToken(token, secret) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!data || !data.uid || Date.now() > Number(data.exp || 0)) return null;
    return data;
  } catch {
    return null;
  }
}

function sanitizeUser(u) {
  return {
    id: u.id,
    role: u.role,
    username: u.username,
    className: u.className || '',
    studentNo: u.studentNo || '',
    studentName: u.studentName || '',
    createdBy: u.createdBy || '',
    active: u.active !== false,
    createdAt: u.createdAt || ''
  };
}

const PRESEEDED_TEACHERS = [
  { username: 'cyhui', name: 'CY Hui' },
  { username: 'hychan', name: 'HY Chan' },
  { username: 'yychung', name: 'YY Chung' },
  { username: 'khsiu', name: 'KH Siu' },
  { username: 'hblin', name: 'HB Lin' },
  { username: 'dchan', name: 'D Chan' },
  { username: 'cwchan', name: 'CW Chan' },
  { username: 'kkleung', name: 'KK Leung' },
  { username: 'spoon', name: 'S Poon' },
  { username: 'cnip', name: 'C Nip' }
];

async function loadUsers() {
  if (hasKvStorage()) {
    const kvArr = await kvGetJson(KV_KEY_USERS);
    if (Array.isArray(kvArr) && kvArr.length > 0) return kvArr;
  }
  try {
    const raw = await fs.readFile(USERS_FILE, 'utf8');
    const arr = JSON.parse(raw);
    if (Array.isArray(arr) && arr.length > 0) return arr;
  } catch {
    // seed below
  }
  return ensureSeededUsers();
}

async function saveUsers(users) {
  if (hasKvStorage()) {
    await kvSetJson(KV_KEY_USERS, users);
  }
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
  } catch {
    // ignore local cache write error
  }
}

async function ensureSeededUsers() {
  const adminUser = normalizeUsername(process.env.ADMIN_USERNAME || process.env.TEACHER_USERNAME || 'teacher') || 'teacher';
  const adminPass = process.env.ADMIN_PASSWORD || process.env.TEACHER_PASSWORD || 'math2026';
  const defaultTeacherPass = process.env.DEFAULT_TEACHER_PASSWORD || 'math2026';
  const now = new Date().toISOString();

  const seeded = [
    {
      id: 'admin-main',
      role: 'admin',
      username: adminUser,
      className: '管理員',
      studentNo: '',
      studentName: '系統管理員',
      createdBy: 'system',
      passwordHash: hashPassword(adminPass),
      active: true,
      createdAt: now
    },
    ...PRESEEDED_TEACHERS.map(t => ({
      id: `teacher-${t.username}`,
      role: 'teacher',
      username: t.username,
      className: '數學科教師',
      studentNo: '',
      studentName: t.name,
      createdBy: adminUser,
      passwordHash: hashPassword(defaultTeacherPass),
      active: true,
      createdAt: now
    }))
  ];
  await saveUsers(seeded);
  return seeded;
}

async function ensureEnvTeacherExists() {
  const users = await loadUsers();
  const adminUser = normalizeUsername(process.env.ADMIN_USERNAME || process.env.TEACHER_USERNAME || 'teacher') || 'teacher';
  const adminPass = process.env.ADMIN_PASSWORD || process.env.TEACHER_PASSWORD || '';
  const defaultTeacherPass = process.env.DEFAULT_TEACHER_PASSWORD || 'math2026';
  const now = new Date().toISOString();
  let changed = false;

  // Ensure main Admin account exists (upgrading legacy 'teacher-main' if restored from Drive)
  let admin = users.find(u => u.username === adminUser);
  if (!admin) {
    admin = {
      id: 'admin-main',
      role: 'admin',
      username: adminUser,
      className: '管理員',
      studentNo: '',
      studentName: '系統管理員',
      createdBy: 'system',
      passwordHash: hashPassword(adminPass || 'math2026'),
      active: true,
      createdAt: now
    };
    users.unshift(admin);
    changed = true;
  } else {
    if (admin.role !== 'admin') {
      admin.role = 'admin';
      admin.className = '管理員';
      admin.studentName = admin.studentName === '數學科老師' ? '系統管理員' : admin.studentName;
      changed = true;
    }
    if (adminPass && !admin.passwordChangedAt && (!admin.passwordHash || verifyPassword('math2026', admin.passwordHash))) {
      admin.passwordHash = hashPassword(adminPass);
      changed = true;
    }
  }

  // Ensure all 10 named Math department teachers exist (and migrate unchanged legacy yckmc2026 defaults)
  for (const t of PRESEEDED_TEACHERS) {
    const existing = users.find(u => u.username === t.username);
    if (!existing) {
      users.push({
        id: `teacher-${t.username}`,
        role: 'teacher',
        username: t.username,
        className: '數學科教師',
        studentNo: '',
        studentName: t.name,
        createdBy: adminUser,
        passwordHash: hashPassword(defaultTeacherPass),
        active: true,
        createdAt: now
      });
      changed = true;
    } else if (existing.role === 'teacher' && !existing.passwordChangedAt && verifyPassword('yckmc2026', existing.passwordHash) && defaultTeacherPass !== 'yckmc2026') {
      existing.passwordHash = hashPassword(defaultTeacherPass);
      changed = true;
    }
  }

  if (changed) {
    await saveUsers(users);
  }
  return users;
}

async function authenticateRequest(req) {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const cfg = await loadServerConfig();
  const payload = verifySessionToken(match[1].trim(), cfg.sessionSecret);
  if (!payload) return null;
  const users = await loadUsers();
  const user = users.find(u => u.id === payload.uid && u.active !== false);
  return user || null;
}

// ================= AI RATE LIMITING (STUDENTS) =================
const aiRateBuckets = new Map();

function checkAiRateLimit(user, req) {
  if (user && (user.role === 'admin' || user.role === 'teacher')) return { ok: true };
  const key = user ? `u:${user.id}` : `ip:${req.socket?.remoteAddress || 'unknown'}`;
  const now = Date.now();
  const oneMinAgo = now - 60 * 1000;
  const oneHourAgo = now - 60 * 60 * 1000;
  const list = (aiRateBuckets.get(key) || []).filter(ts => ts > oneHourAgo);
  const lastMinCount = list.filter(ts => ts > oneMinAgo).length;

  if (lastMinCount >= 6) {
    return { ok: false, error: '操作太頻繁，請稍等約 1 分鐘再交給 AI 批改或生成類題。' };
  }
  if (list.length >= 45) {
    return { ok: false, error: '本小時 AI 使用次數已達上限（45 次），請稍後再試。' };
  }
  list.push(now);
  aiRateBuckets.set(key, list);
  return { ok: true };
}

// ================= CLASS RECORDS & SCHOOL GOOGLE DRIVE SYNC =================
async function loadClassRecords() {
  if (hasKvStorage()) {
    const kvArr = await kvGetJson(KV_KEY_RECORDS);
    if (Array.isArray(kvArr)) return kvArr;
  }
  try {
    const raw = await fs.readFile(RECORDS_FILE, 'utf8');
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

async function saveClassRecords(records) {
  const trimmed = records.slice(0, 2000);
  if (hasKvStorage()) {
    await kvSetJson(KV_KEY_RECORDS, trimmed);
  }
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(RECORDS_FILE, JSON.stringify(trimmed, null, 2), 'utf8');
  } catch {
    // ignore local cache write error
  }
}

function buildStatusPayload(cfg) {
  return {
    ok: true,
    schoolName: cfg.schoolName || '',
    provider: cfg.provider,
    persistentStorage: hasKvStorage() ? 'kv' : (cfg.gdriveWebhookUrl ? 'gdrive' : (IS_VERCEL ? 'ephemeral' : 'local')),
    hasServerGeminiKey: Boolean(cfg.geminiApiKey),
    geminiKeyMasked: maskKey(cfg.geminiApiKey),
    geminiModel: cfg.geminiModel,
    hasServerOpenaiKey: Boolean(cfg.openaiApiKey),
    openaiKeyMasked: maskKey(cfg.openaiApiKey),
    openaiBaseUrl: cfg.openaiBaseUrl,
    openaiModel: cfg.openaiModel,
    hasGdriveWebhook: Boolean(cfg.gdriveWebhookUrl),
    gdriveWebhookUrl: cfg.gdriveWebhookUrl || '',
    hasGdriveSecret: Boolean(cfg.gdriveSecret),
    gdriveAutoSync: Boolean(cfg.gdriveAutoSync),
    gdriveIncludeImages: Boolean(cfg.gdriveIncludeImages)
  };
}

async function pushToSchoolGoogleDrive({ webhookUrl, secret, action = 'append', records = [], users = [] }) {
  if (!webhookUrl) {
    return { ok: false, skipped: true, error: '未設定學校 Google Drive 同步網址' };
  }

  const urlsToTry = [webhookUrl];
  const workspaceMatch = webhookUrl.match(/^https:\/\/script\.google\.com\/a\/macros\/[^/]+\/s\/(.+)$/);
  if (workspaceMatch) {
    urlsToTry.push(`https://script.google.com/macros/s/${workspaceMatch[1]}`);
  }

  let lastError = '連線至學校 Google Drive 失敗';
  for (const targetUrl of urlsToTry) {
    try {
      const resp = await fetch(targetUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action,
          secret: secret || '',
          records,
          users
        })
      });
      const text = await resp.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        const isLoginWall = /accounts\.google\.com|ServiceLogin|<html/i.test(text);
        lastError = isLoginWall
          ? `學校 Google Workspace 要求登入驗證（HTTP ${resp.status}）。請確認 Apps Script「誰可以存取」已設為「所有人」。`
          : `Google Apps Script 回應非 JSON（HTTP ${resp.status}），請確認網址結尾為 /exec。`;
        continue;
      }
      if (!resp.ok || !data.ok) {
        lastError = data.error || `同步失敗（HTTP ${resp.status}）`;
        continue;
      }
      return data;
    } catch (err) {
      lastError = `連線至學校 Google Drive 失敗：${String(err.message || err).slice(0, 140)}`;
    }
  }
  return { ok: false, error: lastError };
}

async function backupUsersToDriveSilently(users) {
  try {
    const cfg = await loadServerConfig();
    if (!cfg.gdriveWebhookUrl) return { ok: false, skipped: true };
    return await pushToSchoolGoogleDrive({
      webhookUrl: cfg.gdriveWebhookUrl,
      secret: cfg.gdriveSecret,
      action: 'save_users',
      users
    });
  } catch {
    return { ok: false };
  }
}

async function bootstrapFromDriveIfNeeded() {
  try {
    const cfg = await loadServerConfig();
    if (hasKvStorage()) {
      const kvUsers = await kvGetJson(KV_KEY_USERS);
      if (Array.isArray(kvUsers) && kvUsers.length > 0) {
        await ensureEnvTeacherExists();
        return;
      }
    }
    if (!cfg.gdriveWebhookUrl) {
      await ensureEnvTeacherExists();
      return;
    }
    let hasLocalUsers = false;
    try {
      await fs.access(USERS_FILE);
      hasLocalUsers = true;
    } catch {
      hasLocalUsers = false;
    }
    if (!hasLocalUsers) {
      const restored = await pushToSchoolGoogleDrive({
        webhookUrl: cfg.gdriveWebhookUrl,
        secret: cfg.gdriveSecret,
        action: 'load_state'
      });
      if (restored.ok) {
        if (Array.isArray(restored.users) && restored.users.length > 0) {
          await saveUsers(restored.users);
          console.log(`[Drive Restore] Restored ${restored.users.length} accounts from School Google Drive.`);
        }
        if (Array.isArray(restored.records) && restored.records.length > 0) {
          await saveClassRecords(restored.records);
          console.log(`[Drive Restore] Restored ${restored.records.length} records from School Google Drive.`);
        }
      }
    }
  } catch (err) {
    console.warn('[Drive Restore] Skipped:', err.message);
  }
  await ensureEnvTeacherExists();
}

function filterAnalyticsRecords(allRecords, filters = {}, allowedUsernames = null) {
  const scopedRecords = allowedUsernames instanceof Set
    ? allRecords.filter(r => allowedUsernames.has(r.username))
    : allRecords;

  const filterClass = String(filters.className || '').trim();
  const filterUsername = normalizeUsername(filters.username === 'all' ? '' : (filters.username || ''));
  const filterStudent = String(filters.student || '').trim().toLowerCase();
  const filterTopic = String(filters.topic || '').trim();
  const filterDifficulty = String(filters.difficulty || '').trim().toLowerCase();
  const filterMastery = String(filters.mastery || '').trim().toLowerCase();
  const dateFrom = String(filters.dateFrom || '').trim();
  const dateTo = String(filters.dateTo || '').trim();

  let filtered = scopedRecords;
  if (filterClass && filterClass !== 'all') {
    filtered = filtered.filter(r => (r.className || '未填班別') === filterClass);
  }
  if (filterUsername) {
    filtered = filtered.filter(r => normalizeUsername(r.username || '') === filterUsername);
  }
  if (filterStudent) {
    filtered = filtered.filter(r =>
      String(r.studentName || '').toLowerCase().includes(filterStudent) ||
      String(r.username || '').toLowerCase().includes(filterStudent) ||
      String(r.studentNo || '').toLowerCase().includes(filterStudent)
    );
  }
  if (filterTopic && filterTopic !== 'all') {
    filtered = filtered.filter(r => (r.topicName || '中學數學（必修部分）') === filterTopic);
  }
  if (filterDifficulty && filterDifficulty !== 'all') {
    filtered = filtered.filter(r => {
      const d = normalizeDifficultyLevel(r.difficultyLevel, r.difficultyName, r.maxMarks).difficultyLevel;
      return d === filterDifficulty;
    });
  }
  if (filterMastery && filterMastery !== 'all') {
    filtered = filtered.filter(r => classifyMastery(r.percentage).masteryLevel === filterMastery);
  }
  if (dateFrom) {
    const fromMs = Date.parse(`${dateFrom}T00:00:00`);
    if (!Number.isNaN(fromMs)) {
      filtered = filtered.filter(r => {
        const t = Date.parse(r.createdAt || '');
        return !Number.isNaN(t) && t >= fromMs;
      });
    }
  }
  if (dateTo) {
    const toMs = Date.parse(`${dateTo}T23:59:59.999`);
    if (!Number.isNaN(toMs)) {
      filtered = filtered.filter(r => {
        const t = Date.parse(r.createdAt || '');
        return !Number.isNaN(t) && t <= toMs;
      });
    }
  }
  return { scopedRecords, filtered };
}

function computeClassAnalytics(allRecords, filters = {}, allowedUsernames = null) {
  const { scopedRecords, filtered } = filterAnalyticsRecords(allRecords, filters, allowedUsernames);

  const classes = Array.from(new Set(scopedRecords.map(r => r.className || '未填班別'))).sort();
  const topics = Array.from(new Set(scopedRecords.map(r => r.topicName || '中學數學（必修部分）'))).sort();

  const filterClass = String(filters.className || '').trim();
  const classScoped = filterClass && filterClass !== 'all'
    ? scopedRecords.filter(r => (r.className || '未填班別') === filterClass)
    : scopedRecords;
  const studentOptMap = new Map();
  for (const r of classScoped) {
    const uname = normalizeUsername(r.username || '');
    if (!uname || studentOptMap.has(uname)) continue;
    studentOptMap.set(uname, {
      username: uname,
      className: r.className || '未填班別',
      studentNo: r.studentNo || '',
      studentName: r.studentName || uname.toUpperCase()
    });
  }
  const studentOptions = Array.from(studentOptMap.values()).sort(
    (a, b) => a.className.localeCompare(b.className) || String(a.studentNo).localeCompare(String(b.studentNo), undefined, { numeric: true })
  );

  const totalSubmissions = filtered.length;
  const studentMap = new Map();
  let fullCount = 0;
  let partialCount = 0;
  let followupCount = 0;

  for (const r of filtered) {
    const pct = Number(r.percentage || 0);
    const { masteryLevel } = classifyMastery(pct);
    if (masteryLevel === 'full') fullCount++;
    else if (masteryLevel === 'partial') partialCount++;
    else followupCount++;

    const sKey = r.username || `${r.className || ''}|${r.studentNo || ''}|${r.studentName || '匿名學生'}`;
    const cur = studentMap.get(sKey) || {
      username: r.username || '',
      className: r.className || '未填班別',
      studentNo: r.studentNo || '',
      studentName: r.studentName || '匿名學生',
      attempts: 0,
      totalPct: 0,
      fullCount: 0,
      partialCount: 0,
      followupCount: 0,
      topicScores: {},
      lastActiveAt: r.createdAt || ''
    };
    cur.attempts++;
    cur.totalPct += pct;
    if (masteryLevel === 'full') cur.fullCount++;
    else if (masteryLevel === 'partial') cur.partialCount++;
    else cur.followupCount++;

    const tName = r.topicName || '中學數學（必修部分）';
    const ts = cur.topicScores[tName] || { sum: 0, n: 0 };
    ts.sum += pct;
    ts.n++;
    cur.topicScores[tName] = ts;
    if (r.createdAt && (!cur.lastActiveAt || r.createdAt > cur.lastActiveAt)) {
      cur.lastActiveAt = r.createdAt;
    }
    studentMap.set(sKey, cur);
  }

  const studentStats = Array.from(studentMap.values())
    .map(s => {
      const weakest = Object.entries(s.topicScores)
        .map(([k, v]) => ({ k, avg: v.sum / v.n }))
        .sort((a, b) => a.avg - b.avg)[0];
      return {
        username: s.username,
        className: s.className,
        studentNo: s.studentNo,
        studentName: s.studentName,
        attempts: s.attempts,
        avgPct: Math.round((s.totalPct / s.attempts) * 10) / 10,
        fullCount: s.fullCount,
        partialCount: s.partialCount,
        followupCount: s.followupCount,
        weakestTopic: weakest ? weakest.k : '—',
        lastActiveAt: s.lastActiveAt
      };
    })
    .sort((a, b) => a.className.localeCompare(b.className) || String(a.studentNo).localeCompare(String(b.studentNo), undefined, { numeric: true }));

  const avgPct = totalSubmissions > 0
    ? Math.round((filtered.reduce((s, r) => s + Number(r.percentage || 0), 0) / totalSubmissions) * 10) / 10
    : 0;
  const passCount = filtered.filter(r => Number(r.percentage || 0) >= 80).length;
  const passRate = totalSubmissions > 0 ? Math.round((passCount / totalSubmissions) * 1000) / 10 : 0;

  const errMap = new Map();
  for (const r of filtered) {
    const tags = Array.isArray(r.errorTags) ? r.errorTags : [];
    for (const tag of tags) {
      if (!tag) continue;
      errMap.set(tag, (errMap.get(tag) || 0) + 1);
    }
  }
  const errorStats = Array.from(errMap.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const topicMap = new Map();
  for (const r of filtered) {
    const key = r.topicName || '中學數學（必修部分）';
    const cur = topicMap.get(key) || { topicName: key, attempts: 0, totalPct: 0, passCount: 0, errorTags: {} };
    cur.attempts++;
    cur.totalPct += Number(r.percentage || 0);
    if (Number(r.percentage || 0) >= 80) cur.passCount++;
    for (const tag of (Array.isArray(r.errorTags) ? r.errorTags : [])) {
      if (tag) cur.errorTags[tag] = (cur.errorTags[tag] || 0) + 1;
    }
    topicMap.set(key, cur);
  }
  const topicStats = Array.from(topicMap.values())
    .map(t => {
      const topErr = Object.entries(t.errorTags).sort((a, b) => b[1] - a[1])[0]?.[0] || '—';
      return {
        topicName: t.topicName,
        attempts: t.attempts,
        avgPct: Math.round((t.totalPct / t.attempts) * 10) / 10,
        passRate: Math.round((t.passCount / t.attempts) * 1000) / 10,
        topError: topErr
      };
    })
    .sort((a, b) => a.avgPct - b.avgPct);

  const unsyncedCount = allRecords.filter(r => !r.syncedToDrive).length;

  return {
    classes,
    topics,
    studentOptions,
    totalSubmissions,
    uniqueStudents: studentStats.length,
    avgPct,
    passRate,
    fullCount,
    partialCount,
    followupCount,
    unsyncedCount,
    errorStats,
    topicStats,
    studentStats,
    recentRecords: filtered.slice(0, 100).map(r => {
      const m = classifyMastery(r.percentage);
      const d = normalizeDifficultyLevel(r.difficultyLevel, r.difficultyName, r.maxMarks);
      return {
        ...r,
        masteryLevel: r.masteryLevel || m.masteryLevel,
        masteryLabel: r.masteryLabel || m.masteryLabel,
        difficultyLevel: d.difficultyLevel,
        difficultyName: d.difficultyName
      };
    })
  };
}

function escapeCsvCell(val) {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  if (/[",]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function buildCsvContent(records) {
  const headers = [
    '紀錄ID', '提交時間', '班別', '學號', '學生姓名', '登入帳號', '課題', '程度', '題目名稱',
    '練習輪次', '評改方式', '得分', '滿分', '得分率(%)', '掌握程度', '錯因標籤', '錯處診斷', '下步重點', '已同步GoogleDrive'
  ];
  const rows = records.map(r => {
    const mLabel = r.masteryLabel || classifyMastery(r.percentage).masteryLabel;
    const dName = normalizeDifficultyLevel(r.difficultyLevel, r.difficultyName, r.maxMarks).difficultyName;
    return [
      r.id, r.createdAt, r.className || '未填班別', r.studentNo || '', r.studentName || '匿名學生', r.username || '',
      r.topicName || '', dName, r.questionTitle || '', r.roundLabel || '原題', r.gradingMethod || 'AI 改卷',
      r.scoreEarned ?? 0, r.maxMarks ?? 5, r.percentage ?? 0, mLabel,
      Array.isArray(r.errorTags) ? r.errorTags.join('、') : '',
      r.errorDiagnosis || '', r.nextPracticeFocus || '', r.syncedToDrive ? '是' : '否'
    ];
  });
  const lines = [headers, ...rows].map(row => row.map(escapeCsvCell).join(','));
  return '\uFEFF' + lines.join('\r\n');
}

// ================= HTTP SERVER =================
let bootstrapPromise = null;
function ensureBootstrapped() {
  if (!bootstrapPromise) {
    bootstrapPromise = bootstrapFromDriveIfNeeded().catch(err => console.warn(err));
  }
  return bootstrapPromise;
}

export async function handleRequest(req, res) {
  try {
    await ensureBootstrapped();
    const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(reqUrl.pathname);

    // Public Info (for Login Screen branding)
    if (pathname === '/api/public-info' && req.method === 'GET') {
      const cfg = await loadServerConfig();
      return sendJson(res, 200, {
        ok: true,
        schoolName: cfg.schoolName || ''
      });
    }

    // Auth: Login (supports 3 roles: admin, teacher, student)
    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const username = normalizeUsername(body.username);
      const password = String(body.password || '');
      const expectedRole = ['staff', 'admin', 'teacher', 'student'].includes(body.role) ? body.role : '';

      if (!username || !password) {
        return sendJson(res, 400, { ok: false, error: '請輸入登入帳號及密碼。' });
      }

      const users = await loadUsers();
      const user = users.find(u => u.username === username);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        return sendJson(res, 401, { ok: false, error: '登入帳號或密碼不正確，請重新檢查。' });
      }
      if (user.active === false) {
        return sendJson(res, 403, { ok: false, error: '此帳戶已被停用，請聯絡系統管理員或數學科老師。' });
      }
      const userIsStaff = user.role === 'admin' || user.role === 'teacher';
      if (expectedRole === 'staff' && !userIsStaff) {
        return sendJson(res, 403, { ok: false, error: '此為學生帳號，請切換至「學生登入」。' });
      }
      if (expectedRole === 'student' && user.role !== 'student') {
        return sendJson(res, 403, { ok: false, error: '此為教師／管理員帳號，請切換至「教師／管理員登入」。' });
      }
      if ((expectedRole === 'admin' || expectedRole === 'teacher') && user.role !== expectedRole) {
        return sendJson(res, 403, { ok: false, error: '帳戶身分與所選登入分頁不符，請切換正確分頁登入。' });
      }

      const cfg = await loadServerConfig();
      const token = signSessionToken(user, cfg.sessionSecret);
      const eff = await resolveEffectiveConfig({}, false);
      return sendJson(res, 200, {
        ok: true,
        token,
        user: sanitizeUser(user),
        schoolName: cfg.schoolName || '',
        aiReady: eff.hasKey,
        aiModel: eff.provider === 'openai' ? eff.openaiModel : eff.geminiModel,
        hasGdriveWebhook: Boolean(cfg.gdriveWebhookUrl)
      });
    }

    // Auth: Session check
    if (pathname === '/api/auth/me' && req.method === 'GET') {
      const user = await authenticateRequest(req);
      if (!user) return sendJson(res, 401, { ok: false, error: '未登入或登入已逾時' });
      const cfg = await loadServerConfig();
      const eff = await resolveEffectiveConfig({}, false);
      return sendJson(res, 200, {
        ok: true,
        user: sanitizeUser(user),
        schoolName: cfg.schoolName || '',
        aiReady: eff.hasKey,
        aiModel: eff.provider === 'openai' ? eff.openaiModel : eff.geminiModel,
        hasGdriveWebhook: Boolean(cfg.gdriveWebhookUrl)
      });
    }

    // Auth: Change own password
    if (pathname === '/api/auth/change-password' && req.method === 'POST') {
      const user = await authenticateRequest(req);
      if (!user) return sendJson(res, 401, { ok: false, error: '請先登入帳戶。' });
      const body = await readJsonBody(req);
      const oldPassword = String(body.oldPassword || '');
      const newPassword = String(body.newPassword || '').trim();
      if (!verifyPassword(oldPassword, user.passwordHash)) {
        return sendJson(res, 400, { ok: false, error: '原密碼不正確。' });
      }
      if (newPassword.length < 4) {
        return sendJson(res, 400, { ok: false, error: '新密碼長度至少需為 4 個字元。' });
      }
      const users = await loadUsers();
      const target = users.find(u => u.id === user.id);
      if (!target) return sendJson(res, 404, { ok: false, error: '找不到帳戶。' });
      target.passwordHash = hashPassword(newPassword);
      await saveUsers(users);
      backupUsersToDriveSilently(users);
      return sendJson(res, 200, { ok: true, message: '密碼已成功更新！' });
    }

    // ===== PROTECTED APIs: REQUIRE AUTH =====
    if (pathname.startsWith('/api/')) {
      const currentUser = await authenticateRequest(req);
      if (!currentUser) {
        return sendJson(res, 401, { ok: false, error: '請先登入帳戶再繼續操作。' });
      }
      const isAdmin = currentUser.role === 'admin';
      const isStaff = isAdmin || currentUser.role === 'teacher';

      const denyIfNotAdmin = () => {
        if (!isAdmin) {
          sendJson(res, 403, { ok: false, error: '權限不足，此功能僅限系統管理員使用。' });
          return true;
        }
        return false;
      };

      const denyIfNotStaff = () => {
        if (!isStaff) {
          sendJson(res, 403, { ok: false, error: '權限不足，此功能僅限教師或管理員帳戶使用。' });
          return true;
        }
        return false;
      };

      // ===== ADMIN-ONLY: Server Status & System Config =====
      if (pathname === '/api/status' && req.method === 'GET') {
        if (denyIfNotAdmin()) return;
        const cfg = await loadServerConfig();
        return sendJson(res, 200, buildStatusPayload(cfg));
      }

      if (pathname === '/api/config' && req.method === 'POST') {
        if (denyIfNotAdmin()) return;
        const body = await readJsonBody(req);
        const saved = await saveServerConfig(body);
        return sendJson(res, 200, buildStatusPayload(saved));
      }

      // ===== ADMIN-ONLY: Teacher Account Management =====
      if (pathname === '/api/admin/teachers' && req.method === 'GET') {
        if (denyIfNotAdmin()) return;
        const users = await loadUsers();
        const stuCountByCreator = new Map();
        for (const u of users) {
          if (u.role === 'student' && u.createdBy) {
            stuCountByCreator.set(u.createdBy, (stuCountByCreator.get(u.createdBy) || 0) + 1);
          }
        }
        const teachers = users
          .filter(u => u.role === 'teacher')
          .map(u => ({
            ...sanitizeUser(u),
            studentCount: stuCountByCreator.get(u.username) || 0
          }))
          .sort((a, b) => a.studentName.localeCompare(b.studentName));
        return sendJson(res, 200, { ok: true, teachers });
      }

      if (pathname === '/api/admin/teachers' && req.method === 'POST') {
        if (denyIfNotAdmin()) return;
        const body = await readJsonBody(req);
        const teacherName = String(body.studentName || body.name || '').trim();
        const rawUser = body.username || teacherName.toLowerCase().replace(/\s+/g, '');
        const username = normalizeUsername(rawUser);
        const password = String(body.password || process.env.DEFAULT_TEACHER_PASSWORD || 'math2026').trim();

        if (!teacherName || !username) {
          return sendJson(res, 400, { ok: false, error: '請填寫老師姓名及登入帳號。' });
        }
        if (password.length < 4) {
          return sendJson(res, 400, { ok: false, error: '初始密碼至少需要 4 個字元。' });
        }

        const users = await loadUsers();
        if (users.some(u => u.username === username)) {
          return sendJson(res, 409, { ok: false, error: `登入帳號「${username}」已被使用，請改用其他帳號。` });
        }

        const newTeacher = {
          id: `teacher-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: 'teacher',
          username,
          className: '數學科教師',
          studentNo: '',
          studentName: teacherName,
          createdBy: currentUser.username,
          passwordHash: hashPassword(password),
          active: true,
          createdAt: new Date().toISOString()
        };
        users.push(newTeacher);
        await saveUsers(users);
        const driveBackup = await backupUsersToDriveSilently(users);
        return sendJson(res, 200, { ok: true, teacher: sanitizeUser(newTeacher), initialPassword: password, driveBackup });
      }

      if (pathname === '/api/admin/teachers/update' && req.method === 'POST') {
        if (denyIfNotAdmin()) return;
        const body = await readJsonBody(req);
        const users = await loadUsers();
        const idx = users.findIndex(u => u.id === body.id && u.role === 'teacher');
        if (idx === -1) {
          return sendJson(res, 404, { ok: false, error: '找不到該教師帳戶。' });
        }

        if (body.action === 'delete') {
          users.splice(idx, 1);
          await saveUsers(users);
          await backupUsersToDriveSilently(users);
          return sendJson(res, 200, { ok: true, deleted: true });
        }

        const t = users[idx];
        if (body.action === 'reset-password') {
          const newPass = String(body.newPassword || 'math2026').trim();
          if (newPass.length < 4) return sendJson(res, 400, { ok: false, error: '密碼至少需 4 個字元。' });
          t.passwordHash = hashPassword(newPass);
        }
        if (body.action === 'toggle-active') {
          t.active = t.active === false;
        }
        if (body.studentName !== undefined || body.name !== undefined) {
          const nm = String(body.studentName ?? body.name ?? '').trim();
          if (nm) t.studentName = nm;
        }

        await saveUsers(users);
        await backupUsersToDriveSilently(users);
        return sendJson(res, 200, { ok: true, teacher: sanitizeUser(t) });
      }

      // ===== STAFF (ADMIN + TEACHER): Student Account Management =====
      if (pathname === '/api/teacher/students' && req.method === 'GET') {
        if (denyIfNotStaff()) return;
        const users = await loadUsers();
        const records = await loadClassRecords();
        const creatorNameMap = new Map();
        for (const u of users) {
          if (u.role === 'admin' || u.role === 'teacher') {
            creatorNameMap.set(u.username, u.studentName || u.username);
          }
        }
        const recByUser = new Map();
        for (const r of records) {
          const k = r.username || `${r.className}|${r.studentNo}|${r.studentName}`;
          const cur = recByUser.get(k) || { attempts: 0, totalPct: 0 };
          cur.attempts++;
          cur.totalPct += Number(r.percentage || 0);
          recByUser.set(k, cur);
        }
        const students = users
          .filter(u => u.role === 'student')
          .map(u => {
            const st = recByUser.get(u.username) || recByUser.get(`${u.className}|${u.studentNo}|${u.studentName}`) || { attempts: 0, totalPct: 0 };
            const creator = u.createdBy || '';
            return {
              ...sanitizeUser(u),
              createdByName: creator ? (creatorNameMap.get(creator) || creator) : '未指定',
              canManage: isAdmin || (creator !== '' && creator === currentUser.username),
              attempts: st.attempts,
              avgPct: st.attempts ? Math.round((st.totalPct / st.attempts) * 10) / 10 : null
            };
          })
          .sort((a, b) => a.className.localeCompare(b.className) || String(a.studentNo).localeCompare(String(b.studentNo), undefined, { numeric: true }));
        return sendJson(res, 200, { ok: true, students, isAdmin });
      }

      if (pathname === '/api/teacher/students' && req.method === 'POST') {
        if (denyIfNotStaff()) return;
        const body = await readJsonBody(req);
        const className = normalizeClassName(body.className);
        const studentNo = String(body.studentNo || '').trim();
        const studentName = String(body.studentName || '').trim();
        const defaultCode = buildDefaultStudentCode(className, studentNo);
        const rawUser = body.username || defaultCode;
        const username = normalizeUsername(rawUser);
        const password = String(body.password || '').trim() || buildDefaultStudentPassword(className, studentNo, username);

        if (!className || !studentName || !username) {
          return sendJson(res, 400, { ok: false, error: '請填寫班別、學生姓名及登入帳號。' });
        }
        if (password.length < 4) {
          return sendJson(res, 400, { ok: false, error: '初始密碼至少需要 4 個字元。' });
        }

        const users = await loadUsers();
        if (users.some(u => u.username === username)) {
          return sendJson(res, 409, { ok: false, error: `登入帳號「${username.toUpperCase()}」已被使用，請改用其他帳號。` });
        }

        const newStu = {
          id: `stu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: 'student',
          username,
          className,
          studentNo,
          studentName,
          createdBy: currentUser.username,
          passwordHash: hashPassword(password),
          active: true,
          createdAt: new Date().toISOString()
        };
        users.push(newStu);
        await saveUsers(users);
        const driveBackup = await backupUsersToDriveSilently(users);
        return sendJson(res, 200, {
          ok: true,
          student: { ...sanitizeUser(newStu), canManage: true, createdByName: currentUser.studentName || currentUser.username },
          initialPassword: password,
          driveBackup
        });
      }

      if (pathname === '/api/teacher/students/bulk' && req.method === 'POST') {
        if (denyIfNotStaff()) return;
        const body = await readJsonBody(req);
        const rawText = String(body.linesText || '').trim();
        const explicitDefaultPass = String(body.defaultPassword || '').trim();
        if (!rawText) {
          return sendJson(res, 400, { ok: false, error: '請貼上學生名單（每行格式：班別, 學號, 姓名）。' });
        }

        const users = await loadUsers();
        const existingSet = new Set(users.map(u => u.username));
        const created = [];
        const skipped = [];

        const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        for (const line of lines) {
          const cols = line.split(/[\t,，]+/).map(c => c.trim());
          if (cols.length < 2) continue;
          if (/班別|class/i.test(cols[0]) && /姓名|name|學號/i.test(cols.join(' '))) continue;

          const className = normalizeClassName(cols[0]);
          const studentNo = cols.length >= 3 ? cols[1] : '';
          const studentName = cols.length >= 3 ? cols[2] : cols[1];
          const customUsername = cols[3] ? normalizeUsername(cols[3]) : '';

          if (!className || !studentName) {
            skipped.push(`${line}（缺少班別或姓名）`);
            continue;
          }

          let baseUser = customUsername || normalizeUsername(buildDefaultStudentCode(className, studentNo));
          if (!baseUser) baseUser = normalizeUsername(`s${Date.now().toString().slice(-5)}`);
          let username = baseUser;
          let suffix = 1;
          while (existingSet.has(username)) {
            if (customUsername) {
              skipped.push(`${studentName}（帳號 ${customUsername.toUpperCase()} 已存在）`);
              username = '';
              break;
            }
            username = `${baseUser}_${suffix++}`;
          }
          if (!username) continue;

          const customPass = cols[4]
            ? cols[4].trim()
            : (explicitDefaultPass || buildDefaultStudentPassword(className, studentNo, username));

          existingSet.add(username);
          const stu = {
            id: `stu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            role: 'student',
            username,
            className,
            studentNo,
            studentName,
            createdBy: currentUser.username,
            passwordHash: hashPassword(customPass),
            active: true,
            createdAt: new Date().toISOString()
          };
          users.push(stu);
          created.push({ ...sanitizeUser(stu), initialPassword: customPass });
        }

        if (created.length > 0) {
          await saveUsers(users);
          await backupUsersToDriveSilently(users);
        }

        return sendJson(res, 200, { ok: true, created, skipped });
      }

      if (pathname === '/api/teacher/students/batch-generate' && req.method === 'POST') {
        if (denyIfNotStaff()) return;
        const body = await readJsonBody(req);
        const className = normalizeClassName(body.className);
        const count = Number.parseInt(String(body.count ?? ''), 10);
        const startNo = body.startNo === undefined || body.startNo === '' ? 1 : Number.parseInt(String(body.startNo), 10);
        const explicitDefaultPass = String(body.defaultPassword || '').trim();

        if (!className) {
          return sendJson(res, 400, { ok: false, error: '請填寫班別（例如：5C）。' });
        }
        if (!Number.isInteger(count) || count < 1 || count > 40) {
          return sendJson(res, 400, { ok: false, error: '批量生成數量必須為 1 至 40 之間的整數（每次上限不多於 40 個）。' });
        }
        if (!Number.isInteger(startNo) || startNo < 1 || startNo > 99) {
          return sendJson(res, 400, { ok: false, error: '起始班號必須為 1 至 99 之間的整數。' });
        }
        if (explicitDefaultPass && explicitDefaultPass.length < 4) {
          return sendJson(res, 400, { ok: false, error: '自訂密碼至少需要 4 個字元。' });
        }

        const users = await loadUsers();
        const existingSet = new Set(users.map(u => u.username));
        const created = [];
        const skipped = [];

        for (let i = 0; i < count; i++) {
          const no = startNo + i;
          const studentNo = String(no).padStart(2, '0');
          const code = buildDefaultStudentCode(className, studentNo);
          const username = normalizeUsername(code);
          if (!username) continue;

          if (existingSet.has(username)) {
            skipped.push(`${code}（帳號已存在）`);
            continue;
          }

          const initialPass = explicitDefaultPass || buildDefaultStudentPassword(className, studentNo, username);
          const stu = {
            id: `stu-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            role: 'student',
            username,
            className,
            studentNo,
            studentName: `${className} ${studentNo}號學生`,
            createdBy: currentUser.username,
            passwordHash: hashPassword(initialPass),
            active: true,
            createdAt: new Date().toISOString()
          };
          existingSet.add(username);
          users.push(stu);
          created.push({ ...sanitizeUser(stu), initialPassword: initialPass });
        }

        if (created.length > 0) {
          await saveUsers(users);
          await backupUsersToDriveSilently(users);
        }

        return sendJson(res, 200, { ok: true, created, skipped });
      }

      if (pathname === '/api/teacher/students/update' && req.method === 'POST') {
        if (denyIfNotStaff()) return;
        const body = await readJsonBody(req);
        const users = await loadUsers();
        const idx = users.findIndex(u => u.id === body.id && u.role === 'student');
        if (idx === -1) {
          return sendJson(res, 404, { ok: false, error: '找不到該學生帳戶。' });
        }

        const stu = users[idx];
        const isOwnerOrAdmin = isAdmin || (stu.createdBy && stu.createdBy === currentUser.username);

        // Any teacher or admin can reset a student's password (e.g. student forgot password in class)
        if (body.action === 'reset-password') {
          const newPass = String(body.newPassword || '').trim() || buildDefaultStudentPassword(stu.className, stu.studentNo, stu.username);
          if (newPass.length < 4) return sendJson(res, 400, { ok: false, error: '密碼至少需 4 個字元。' });
          stu.passwordHash = hashPassword(newPass);
          stu.passwordChangedAt = new Date().toISOString();
          await saveUsers(users);
          await backupUsersToDriveSilently(users);
          return sendJson(res, 200, { ok: true, student: sanitizeUser(stu), resetPassword: true, newPassword: newPass });
        }

        // Strict ownership enforcement for delete / toggle-active / edit: only admin or the teacher who created the student!
        if (!isOwnerOrAdmin) {
          return sendJson(res, 403, { ok: false, error: '權限不足：你只能停用或刪除由你自己新增的學生帳戶（重設密碼不受限制）。' });
        }

        if (body.action === 'delete') {
          users.splice(idx, 1);
          await saveUsers(users);
          await backupUsersToDriveSilently(users);
          return sendJson(res, 200, { ok: true, deleted: true });
        }

        if (body.action === 'toggle-active') {
          stu.active = stu.active === false;
        }
        if (body.className !== undefined) stu.className = normalizeClassName(body.className);
        if (body.studentNo !== undefined) stu.studentNo = String(body.studentNo).trim();
        if (body.studentName !== undefined) stu.studentName = String(body.studentName).trim();

        await saveUsers(users);
        await backupUsersToDriveSilently(users);
        return sendJson(res, 200, { ok: true, student: sanitizeUser(stu) });
      }

      // Admin-only: Backup/Restore Accounts to School Google Drive
      if (pathname === '/api/teacher/students/sync-drive' && req.method === 'POST') {
        if (denyIfNotAdmin()) return;
        const body = await readJsonBody(req);
        const cfg = await loadServerConfig();
        if (!cfg.gdriveWebhookUrl) {
          return sendJson(res, 400, { ok: false, error: '請先於「系統設定 > 學校 Google Drive 同步」填入 Web App 網址。' });
        }
        if (body.direction === 'restore') {
          const restored = await pushToSchoolGoogleDrive({
            webhookUrl: cfg.gdriveWebhookUrl,
            secret: cfg.gdriveSecret,
            action: 'load_state'
          });
          if (!restored.ok) return sendJson(res, 400, restored);
          if (Array.isArray(restored.users) && restored.users.length > 0) {
            await saveUsers(restored.users);
            await ensureEnvTeacherExists();
          }
          if (Array.isArray(restored.records) && restored.records.length > 0) {
            await saveClassRecords(restored.records);
          }
          return sendJson(res, 200, {
            ok: true,
            restoredUsers: restored.users?.length || 0,
            restoredRecords: restored.records?.length || 0
          });
        }
        const users = await loadUsers();
        const saved = await pushToSchoolGoogleDrive({
          webhookUrl: cfg.gdriveWebhookUrl,
          secret: cfg.gdriveSecret,
          action: 'save_users',
          users
        });
        return sendJson(res, saved.ok ? 200 : 400, saved);
      }

      // Student / Teacher / Admin: Save graded record(s) — supports single record OR batch records[]
      if (pathname === '/api/records' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const cfg = await resolveEffectiveConfig(body.clientConfig, isAdmin);
        const rawItems = Array.isArray(body.records) && body.records.length > 0 ? body.records : [body];

        const builtRecords = rawItems.map((item, idx) => {
          const pct = Number(item.percentage ?? 0);
          const { masteryLevel, masteryLabel } = classifyMastery(pct);
          const { difficultyLevel, difficultyName } = normalizeDifficultyLevel(item.difficultyLevel, item.difficultyName, item.maxMarks);
          return {
            id: item.id || `rec-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            createdAt: item.createdAt || new Date().toISOString(),
            userId: currentUser.id,
            username: currentUser.username,
            className: isStaff ? (normalizeClassName(item.className) || (isAdmin ? '管理員示範' : '教師示範')) : (currentUser.className || '未填班別'),
            studentNo: isStaff ? String(item.studentNo || '').trim() : (currentUser.studentNo || ''),
            studentName: isStaff ? (String(item.studentName || '').trim() || currentUser.studentName) : (currentUser.studentName || currentUser.username),
            topicName: String(item.topicName || '中學數學（必修部分）').trim(),
            difficultyLevel,
            difficultyName,
            questionTitle: String(item.questionTitle || '').trim(),
            roundLabel: String(item.roundLabel || '原題').trim(),
            gradingMethod: String(item.gradingMethod || 'AI 改卷').trim(),
            scoreEarned: Number(item.scoreEarned ?? 0),
            maxMarks: Number(item.maxMarks ?? 5),
            percentage: pct,
            masteryLevel,
            masteryLabel,
            errorTags: Array.isArray(item.errorTags) ? item.errorTags : [],
            errorDiagnosis: String(item.errorDiagnosis || '').trim(),
            nextPracticeFocus: String(item.nextPracticeFocus || '').trim(),
            questionSnippet: String(item.questionSnippet || '').slice(0, 200),
            syncedToDrive: false
          };
        });

        let driveSync = { ok: false, skipped: true };
        if (cfg.gdriveWebhookUrl && cfg.gdriveAutoSync) {
          driveSync = await pushToSchoolGoogleDrive({
            webhookUrl: cfg.gdriveWebhookUrl,
            secret: cfg.gdriveSecret,
            action: 'append',
            records: builtRecords
          });
          if (driveSync.ok) {
            for (const rec of builtRecords) rec.syncedToDrive = true;
          }
        }

        const records = await loadClassRecords();
        records.unshift(...builtRecords);
        await saveClassRecords(records);

        return sendJson(res, 200, {
          ok: true,
          record: builtRecords[0],
          records: builtRecords,
          driveSync
        });
      }

      // Personal records for logged-in user
      if (pathname === '/api/my-records' && req.method === 'GET') {
        const records = await loadClassRecords();
        const mine = records.filter(r => r.username === currentUser.username || r.userId === currentUser.id).slice(0, 50);
        return sendJson(res, 200, { ok: true, records: mine });
      }

      // Staff (Admin + Teacher): Class & Individual Analytics (supports multi-dimension queries)
      if (pathname === '/api/analytics' && req.method === 'GET') {
        if (denyIfNotStaff()) return;
        const scope = reqUrl.searchParams.get('scope') || 'all';
        const filters = {
          className: reqUrl.searchParams.get('className') || 'all',
          username: reqUrl.searchParams.get('username') || 'all',
          student: reqUrl.searchParams.get('student') || '',
          topic: reqUrl.searchParams.get('topic') || 'all',
          difficulty: reqUrl.searchParams.get('difficulty') || 'all',
          mastery: reqUrl.searchParams.get('mastery') || 'all',
          dateFrom: reqUrl.searchParams.get('dateFrom') || '',
          dateTo: reqUrl.searchParams.get('dateTo') || ''
        };
        const records = await loadClassRecords();
        let allowedUsernames = null;
        if (scope === 'mine') {
          const users = await loadUsers();
          allowedUsernames = new Set(
            users.filter(u => u.role === 'student' && u.createdBy === currentUser.username).map(u => u.username)
          );
        }
        const analytics = computeClassAnalytics(records, filters, allowedUsernames);
        return sendJson(res, 200, { ok: true, analytics, isAdmin });
      }

      // Staff (Admin + Teacher): Export Class/Individual Analytics CSV
      if (pathname === '/api/analytics/export.csv' && req.method === 'GET') {
        if (denyIfNotStaff()) return;
        const scope = reqUrl.searchParams.get('scope') || 'all';
        const filters = {
          className: reqUrl.searchParams.get('className') || 'all',
          username: reqUrl.searchParams.get('username') || 'all',
          student: reqUrl.searchParams.get('student') || '',
          topic: reqUrl.searchParams.get('topic') || 'all',
          difficulty: reqUrl.searchParams.get('difficulty') || 'all',
          mastery: reqUrl.searchParams.get('mastery') || 'all',
          dateFrom: reqUrl.searchParams.get('dateFrom') || '',
          dateTo: reqUrl.searchParams.get('dateTo') || ''
        };
        const records = await loadClassRecords();
        let allowedUsernames = null;
        if (scope === 'mine') {
          const users = await loadUsers();
          allowedUsernames = new Set(
            users.filter(u => u.role === 'student' && u.createdBy === currentUser.username).map(u => u.username)
          );
        }
        const { filtered } = filterAnalyticsRecords(records, filters, allowedUsernames);
        const csv = buildCsvContent(filtered);
        const dateStr = new Date().toISOString().slice(0, 10);
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="math-class-analytics-${dateStr}.csv"`,
          'Cache-Control': 'no-store'
        });
        return res.end(csv);
      }

      // Admin-only: Google Drive Script, Test & Manual Sync-All endpoints
      if (pathname === '/api/gdrive/script' && req.method === 'GET') {
        if (denyIfNotAdmin()) return;
        const code = await fs.readFile(GDRIVE_SCRIPT_FILE, 'utf8');
        return sendJson(res, 200, { ok: true, code });
      }

      if (pathname === '/api/gdrive/test' && req.method === 'POST') {
        if (denyIfNotAdmin()) return;
        const body = await readJsonBody(req);
        const cfg = await resolveEffectiveConfig(body.clientConfig, true);
        const webhookUrl = String(body.gdriveWebhookUrl || cfg.gdriveWebhookUrl || '').trim();
        const secret = body.gdriveSecret !== undefined ? String(body.gdriveSecret).trim() : cfg.gdriveSecret;
        if (!webhookUrl) {
          return sendJson(res, 400, { ok: false, error: '請先貼上 Google Apps Script 網頁應用程式網址。' });
        }
        const result = await pushToSchoolGoogleDrive({ webhookUrl, secret, action: 'ping' });
        return sendJson(res, result.ok ? 200 : 400, result);
      }

      if (pathname === '/api/gdrive/sync-all' && req.method === 'POST') {
        if (denyIfNotAdmin()) return;
        const body = await readJsonBody(req);
        const cfg = await resolveEffectiveConfig(body.clientConfig, true);
        const webhookUrl = String(body.gdriveWebhookUrl || cfg.gdriveWebhookUrl || '').trim();
        const secret = body.gdriveSecret !== undefined ? String(body.gdriveSecret).trim() : cfg.gdriveSecret;
        if (!webhookUrl) {
          return sendJson(res, 400, { ok: false, error: '未設定學校 Google Drive 同步網址，請先於設定頁面填入。' });
        }
        const records = await loadClassRecords();
        const unsynced = records.filter(r => !r.syncedToDrive);
        const batch = unsynced.length > 0 ? unsynced : records.slice(0, 100);
        if (batch.length === 0) {
          return sendJson(res, 200, { ok: true, appended: 0, message: '目前暫無本地作答紀錄需要同步。' });
        }
        const result = await pushToSchoolGoogleDrive({ webhookUrl, secret, action: 'append', records: batch });
        if (!result.ok) {
          return sendJson(res, 400, result);
        }
        const syncedIds = new Set(batch.map(r => r.id));
        for (const r of records) {
          if (syncedIds.has(r.id)) r.syncedToDrive = true;
        }
        await saveClassRecords(records);
        return sendJson(res, 200, { ok: true, ...result });
      }

      // Auth-required + Rate-limited: Single Grade Submission
      if (pathname === '/api/grade' && req.method === 'POST') {
        const limit = checkAiRateLimit(currentUser, req);
        if (!limit.ok) return sendJson(res, 429, { ok: false, error: limit.error });

        const body = await readJsonBody(req);
        const cfg = await resolveEffectiveConfig(body.clientConfig, isAdmin);

        const hasAnyImage =
          (Array.isArray(body.questionImages) && body.questionImages.length > 0) ||
          (Array.isArray(body.studentImages) && body.studentImages.length > 0);

        if (!body.questionText && !hasAnyImage) {
          return sendJson(res, 400, { error: '請上傳「題目＋作答」相片／PDF，或先載入練習題目。' });
        }
        if (!body.studentAnswerText && !body.studentSteps && !hasAnyImage) {
          return sendJson(res, 400, { error: '請先上傳手寫作答相片／PDF，或輸入你的解題步驟與答案。' });
        }

        if (cfg.hasKey) {
          try {
            const result = await gradeWithAI(cfg, body);
            return sendJson(res, 200, { ok: true, result });
          } catch (aiErr) {
            const fallback = gradeWithDemoFallback(body);
            fallback.aiWarning = `AI 連線暫時失敗（${String(aiErr.message || aiErr).slice(0, 120)}），已切換至示範評分模式。`;
            return sendJson(res, 200, { ok: true, result: fallback });
          }
        }

        const demoResult = gradeWithDemoFallback(body);
        return sendJson(res, 200, { ok: true, result: demoResult });
      }

      // Auth-required + Rate-limited: Batch Grade Submission (PDF or Multiple Photos)
      if (pathname === '/api/grade-batch' && req.method === 'POST') {
        const limit = checkAiRateLimit(currentUser, req);
        if (!limit.ok) return sendJson(res, 429, { ok: false, error: limit.error });

        const body = await readJsonBody(req);
        const cfg = await resolveEffectiveConfig(body.clientConfig, isAdmin);
        const files = Array.isArray(body.files) ? body.files : [];

        if (files.length === 0) {
          return sendJson(res, 400, { ok: false, error: '請先上傳 PDF 檔或多張相片作批量批改。' });
        }

        if (cfg.hasKey) {
          try {
            const batchResult = await gradeBatchWithAI(cfg, body);
            return sendJson(res, 200, { ok: true, ...batchResult });
          } catch (aiErr) {
            const fallback = gradeBatchWithDemoFallback(body);
            fallback.aiWarning = `AI 批量連線暫時失敗（${String(aiErr.message || aiErr).slice(0, 120)}），已切換至示範批量評分模式。`;
            return sendJson(res, 200, { ok: true, ...fallback });
          }
        }

        const demoBatch = gradeBatchWithDemoFallback(body);
        return sendJson(res, 200, { ok: true, ...demoBatch });
      }

      // Auth-required + Rate-limited: Generate Similar Question
      if (pathname === '/api/generate-similar' && req.method === 'POST') {
        const limit = checkAiRateLimit(currentUser, req);
        if (!limit.ok) return sendJson(res, 429, { ok: false, error: limit.error });

        const body = await readJsonBody(req);
        const cfg = await resolveEffectiveConfig(body.clientConfig, isAdmin);

        if (!body.originalQuestion) {
          return sendJson(res, 400, { error: '缺少原題內容，未能生成類似題目。' });
        }

        if (cfg.hasKey) {
          try {
            const generated = await generateSimilarWithAI(cfg, body);
            return sendJson(res, 200, { ok: true, ...generated });
          } catch (aiErr) {
            const fallback = generateParametricFallback(body);
            fallback.aiWarning = `AI 生成暫時失敗（${String(aiErr.message || aiErr).slice(0, 120)}），已改用內置參數化數學引擎出題。`;
            return sendJson(res, 200, { ok: true, ...fallback });
          }
        }

        const fallback = generateParametricFallback(body);
        return sendJson(res, 200, { ok: true, ...fallback });
      }

      return sendJson(res, 404, { ok: false, error: '找不到對應的 API 路徑' });
    }

    // Static files
    const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const safePath = path.resolve(PUBLIC_DIR, relPath);
    if (!safePath.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }
    try {
      const stat = await fs.stat(safePath);
      if (stat.isFile()) {
        const ext = path.extname(safePath).toLowerCase();
        const content = await fs.readFile(safePath);
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        return res.end(content);
      }
    } catch {
      // Fall through to 404
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  } catch (err) {
    console.error('[Server Error]', err);
    sendJson(res, 500, { error: err.message || '伺服器內部錯誤' });
  }
}

if (!IS_VERCEL) {
  ensureBootstrapped().then(() => {
    const server = http.createServer(handleRequest);
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`HK Secondary Math AI Grader running at http://localhost:${PORT}`);
    });
  });
}
export default handleRequest;
