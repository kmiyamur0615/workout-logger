import { GasApiService } from './gasApi';

export interface AiEstimatedFoodItem {
  name: string;
  brand?: string;
  amountLabel?: string;
  calories: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  saltG: number;
  fiberG?: number;
  sourceUrl?: string;
  sourceTitle?: string;
  fiberNote?: string;
}

export interface GroundingSource {
  uri: string;
  title?: string;
}

export interface AiEstimationResult {
  items: AiEstimatedFoodItem[];
  provider: 'local_key' | 'gas_proxy';
}

export interface WebNutritionSearchResult {
  items: AiEstimatedFoodItem[];
  provider: 'local_key' | 'gas_proxy';
  usedWebSearch: boolean;
  groundingSources: GroundingSource[];
  fallbackNotice?: string;
}

const NUTRITION_AI_PROMPT = `あなたは日本の栄養管理・筋トレ専門の管理栄養士です。
ユーザーから提供された食事のテキスト説明または写真（料理写真または栄養成分表示ラベル）を解析し、含まれる食品・品目ごとに分割して栄養成分を推定してください。

必ず以下のJSONスキーマに厳密に従って出力してください:
{
  "items": [
    {
      "name": "食品名（例: 鶏むね肉 皮なし 200g）",
      "amountLabel": "分量の目安（例: 200g / 1杯 / 1個）",
      "calories": 226,
      "proteinG": 46.6,
      "fatG": 3.8,
      "carbsG": 0.0,
      "saltG": 0.2,
      "fiberG": 0.0
    }
  ]
}

ルール:
- 日本食品標準成分表および一般的な日本の外食・コンビニ食品基準で現実的に推定すること。
- パッケージの栄養成分表示が写っている場合は、記載の数値を正確に読み取ること（ナトリウム表記の場合は「食塩相当量(g) = ナトリウム(mg) * 2.54 / 1000」で換算）。
- 塩分は「食塩相当量 (g)」として小数第1位まで推定すること（醤油・味噌汁・調味料も考慮）。
- 食物繊維 (fiberG) が分からない場合でも推定値または 0 を数値で入れること。
- 数値はすべて 0 以上の数値型にすること。`;

/**
 * ブラウザ内 Canvas で画像を長辺最大 800px・JPEG にリサイズ圧縮し Base64 (プレフィックスなし) を返す
 * （モバイル回線・GAS経由でのアップロード遅延を防ぐため、220KB超の場合は品質を自動調整）
 */
export async function compressImageForGemini(
  file: File,
  maxDimension: number = 800,
  quality: number = 0.72
): Promise<{ base64: string; mimeType: string; previewDataUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('画像のデコードに失敗しました'));
    };
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvasコンテキストの初期化に失敗しました'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let previewDataUrl = canvas.toDataURL('image/jpeg', quality);
        let base64 = previewDataUrl.split(',')[1] || '';
        if (base64.length > 220 * 1024 && quality > 0.6) {
          previewDataUrl = canvas.toDataURL('image/jpeg', 0.6);
          base64 = previewDataUrl.split(',')[1] || '';
        }
        resolve({
          base64,
          mimeType: 'image/jpeg',
          previewDataUrl,
        });
      } catch (err) {
        reject(err instanceof Error ? err : new Error('画像の圧縮処理に失敗しました'));
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.src = objectUrl;
  });
}

function round1(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 10) / 10;
}

function round2(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100) / 100;
}

function extractCandidateText(data: any): string {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .filter((p: any) => p && typeof p.text === 'string' && !p.thought)
    .map((p: any) => p.text)
    .join('\n')
    .trim();
}

function extractGroundingSources(data: any): GroundingSource[] {
  const chunks = data?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const out: GroundingSource[] = [];
  for (const ch of chunks) {
    const uri = ch?.web?.uri;
    if (typeof uri === 'string' && uri.startsWith('http') && !seen.has(uri)) {
      seen.add(uri);
      out.push({
        uri,
        title: typeof ch?.web?.title === 'string' ? ch.web.title.trim() : undefined,
      });
    }
  }
  return out;
}

export function extractJsonFromText(raw: string): any {
  const trimmed = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(trimmed);
  } catch (_) {
    // テキスト内に ```json ... ``` ブロックがある場合はそれを抽出
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced && fenced[1]) {
      try {
        return JSON.parse(fenced[1].trim());
      } catch (_) {}
    }
    // 最外の { ... } または [ ... ] を抽出
    const firstBrace = raw.indexOf('{');
    const lastBrace = raw.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(raw.slice(firstBrace, lastBrace + 1));
    }
    const firstBracket = raw.indexOf('[');
    const lastBracket = raw.lastIndexOf(']');
    if (firstBracket >= 0 && lastBracket > firstBracket) {
      return JSON.parse(raw.slice(firstBracket, lastBracket + 1));
    }
    throw new Error('AIの応答からJSONデータを読み取れませんでした');
  }
}

export function normalizeAiItemsResponse(
  rawPayload: unknown,
  fallbackBrand?: string,
  groundingSources?: GroundingSource[]
): AiEstimatedFoodItem[] {
  let obj: any = rawPayload;
  if (typeof rawPayload === 'string') {
    obj = extractJsonFromText(rawPayload);
  }

  const rawItems = Array.isArray(obj) ? obj : Array.isArray(obj?.items) ? obj.items : [];
  const defaultSource = groundingSources && groundingSources.length > 0 ? groundingSources[0] : undefined;

  return rawItems
    .filter((it: any) => it && (it.name || it.calories !== undefined))
    .map((it: any) => {
      const p = round1(it.proteinG ?? it.protein);
      const f = round1(it.fatG ?? it.fat);
      const c = round1(it.carbsG ?? it.carbs);
      const calRaw = Number(it.calories);
      const calories =
        Number.isFinite(calRaw) && calRaw >= 0 ? Math.round(calRaw) : Math.round(p * 4 + f * 9 + c * 4);
      const explicitUrl =
        typeof it.officialUrl === 'string' && it.officialUrl.startsWith('http')
          ? it.officialUrl.trim()
          : typeof it.sourceUrl === 'string' && it.sourceUrl.startsWith('http')
          ? it.sourceUrl.trim()
          : undefined;
      const brandVal =
        typeof it.brand === 'string' && it.brand.trim()
          ? it.brand.trim()
          : fallbackBrand?.trim() || undefined;
      return {
        name: String(it.name || '食品').trim(),
        brand: brandVal,
        amountLabel: it.amountLabel ? String(it.amountLabel).trim() : undefined,
        calories,
        proteinG: p,
        fatG: f,
        carbsG: c,
        saltG: round2(it.saltG ?? it.salt),
        fiberG: round1(it.fiberG ?? it.fiber),
        sourceUrl: explicitUrl || defaultSource?.uri,
        sourceTitle: it.sourceTitle
          ? String(it.sourceTitle).trim()
          : defaultSource?.title,
        fiberNote: it.fiberNote ? String(it.fiberNote).trim() : undefined,
      };
    });
}

const WEB_NUTRITION_SEARCH_PROMPT = `あなたは日本の市販食品・外食チェーンの公式栄養成分を調査する専門リサーチャーです。
Google検索ツールを使って、ユーザーが指定した「店名・メーカー名」と「商品名・メニュー名」の公式栄養成分表（公式サイト・商品ページ・公称栄養成分PDF等）を正確に調べ、以下のJSON形式のみを出力してください（前置き・説明文・マークダウンは不要です）。

{
  "items": [
    {
      "brand": "店名・メーカー名（例: 吉野家 / セブンイレブン / 大戸屋 / ザバス）",
      "name": "正式な商品名・メニュー名（例: 牛丼 並盛）",
      "amountLabel": "1食 / 並盛 / 1袋(110g) などの基準量",
      "calories": 635,
      "proteinG": 20.0,
      "fatG": 20.4,
      "carbsG": 92.8,
      "saltG": 2.7,
      "fiberG": 2.0,
      "fiberNote": "公式非公開のため推定 / 公式記載あり 等（任意）",
      "officialUrl": "参照した公式ページのURL（見つかった場合のみ）"
    }
  ]
}

厳守ルール:
- 必ず公式サイト・メーカー公表値を最優先で採用すること。
- サイズ違いや定番バリエーションが明確に指定されていない場合（例:「牛丼」だけ入力された場合）は、最も標準的なサイズを先頭にし、必要なら最大3件まで候補を items 配列に並べてよい。具体的なサイズ・商品名が指定されている場合は1件に絞ること。
- 塩分は「食塩相当量 (g)」として小数第2位まで正確に記載すること（ナトリウムmg表記のみの場合は ナトリウム(mg) * 2.54 / 1000 で換算）。
- 公式サイトに食物繊維の記載がない場合は 0 または妥当な数値を入れ、fiberNote に「公式非公開」等と記載すること。
- 数値フィールドは必ず 0 以上の数値型にすること。`;

export const DEFAULT_GEMINI_MODEL = 'gemini-flash-lite-latest';

const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-2.0-flash',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
]);

const FALLBACK_GEMINI_MODELS = [
  'gemini-flash-lite-latest',
  'gemini-3.5-flash-lite',
  'gemini-flash-latest',
  'gemini-3.8-flash',
];

const SESSION_HEALTH_KEYS = {
  LAST_GOOD: 'wl_gemini_last_good_model',
  BAD_PREFIX: 'wl_gemini_bad_model_',
  SEARCH_BLOCKED_UNTIL: 'wl_gemini_search_blocked_until',
};

function readSessionValue(key: string): string | null {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeSessionValue(key: string, val: string): void {
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(key, val);
  } catch {}
}

function isModelCooledDownLocal(modelName: string): boolean {
  const until = Number(readSessionValue(SESSION_HEALTH_KEYS.BAD_PREFIX + modelName) || '0');
  return until > Date.now();
}

function markModelCooldownLocal(modelName: string, ttlMs: number): void {
  writeSessionValue(SESSION_HEALTH_KEYS.BAD_PREFIX + modelName, String(Date.now() + ttlMs));
}

function isWebSearchBlockedLocal(): boolean {
  const until = Number(readSessionValue(SESSION_HEALTH_KEYS.SEARCH_BLOCKED_UNTIL) || '0');
  return until > Date.now();
}

function markWebSearchBlockedLocal(ttlMs: number = 15 * 60 * 1000): void {
  writeSessionValue(SESSION_HEALTH_KEYS.SEARCH_BLOCKED_UNTIL, String(Date.now() + ttlMs));
}

export function normalizeGeminiModel(model?: string): string {
  const m = (model || '').trim();
  if (!m || DEPRECATED_GEMINI_MODELS.has(m)) {
    return DEFAULT_GEMINI_MODEL;
  }
  return m;
}

export function isToolSpecificError(httpCode?: number, msg?: string, useWebSearch?: boolean): boolean {
  if (!useWebSearch) return false;
  const text = (msg || '').toLowerCase();
  if (
    text.includes('google_search') ||
    text.includes('search grounding') ||
    text.includes('grounding') ||
    text.includes('tool use') ||
    text.includes('tools is not supported')
  ) {
    return true;
  }
  return httpCode === 400 && text.includes('tool');
}

export function isModelOverloadedError(httpCode?: number, msg?: string, useWebSearch?: boolean): boolean {
  if (isToolSpecificError(httpCode, msg, useWebSearch)) return false;
  if (httpCode === 503 || httpCode === 500 || httpCode === 502 || httpCode === 504) return true;
  const text = (msg || '').toLowerCase();
  return (
    text.includes('high demand') ||
    text.includes('overloaded') ||
    text.includes('temporarily unavailable') ||
    text.includes('service unavailable') ||
    text.includes('try again later') ||
    (httpCode === 429 && !text.includes('limit: 0'))
  );
}

export function isModelUnavailableError(httpCode?: number, msg?: string, useWebSearch?: boolean): boolean {
  if (httpCode === 404) return true;
  if (isToolSpecificError(httpCode, msg, useWebSearch)) return false;
  const text = (msg || '').toLowerCase();
  if (!useWebSearch && httpCode === 429 && text.includes('limit: 0')) {
    return true;
  }
  return (
    text.includes('not found') ||
    text.includes('not available') ||
    text.includes('no longer available') ||
    text.includes('deprecated') ||
    text.includes('not supported for generatecontent') ||
    text.includes('invalid model')
  );
}

const EXCLUDED_DISCOVERY_KEYWORDS = [
  'embedding',
  'tts',
  'image',
  'audio',
  'veo',
  'imagen',
  'robotics',
  'computer-use',
  'learnlm',
  'gemma',
  'live',
  'aqa',
];

async function discoverAvailableGeminiModels(
  apiKey: string,
  exclude: Set<string>,
  limit: number = 4
): Promise<string[]> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
    if (!res.ok) return [];
    const data = await res.json();
    const models: any[] = Array.isArray(data?.models) ? data.models : [];
    const usable = models
      .filter(
        (m) =>
          typeof m?.name === 'string' &&
          Array.isArray(m?.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent')
      )
      .map((m) => String(m.name).replace(/^models\//, ''))
      .filter(
        (name) =>
          name.startsWith('gemini-') &&
          !exclude.has(name) &&
          !DEPRECATED_GEMINI_MODELS.has(name) &&
          !EXCLUDED_DISCOVERY_KEYWORDS.some((kw) => name.includes(kw))
      );

    const score = (name: string): number => {
      if (name.includes('flash-lite')) return 300;
      if (name.includes('flash')) return 200;
      if (name.includes('hydrogen')) return 150;
      return 100;
    };

    usable.sort((a, b) => {
      const diff = score(b) - score(a);
      if (diff !== 0) return diff;
      return b.localeCompare(a);
    });

    return usable.slice(0, limit);
  } catch {
    return [];
  }
}

async function callDirectGeminiWithFallback(params: {
  apiKey: string;
  preferredModel?: string;
  parts: any[];
  useWebSearch: boolean;
  maxOutputTokens?: number;
}): Promise<{
  text: string;
  groundingSources: GroundingSource[];
  usedModel: string;
  usedWebSearch: boolean;
  fallbackNotice?: string;
}> {
  const primary = normalizeGeminiModel(params.preferredModel);
  const cachedGood = readSessionValue(SESSION_HEALTH_KEYS.LAST_GOOD) || '';

  const buildQueue = (preferGood: boolean): string[] => {
    const raw: string[] = [];
    if (cachedGood && !DEPRECATED_GEMINI_MODELS.has(cachedGood) && !isModelCooledDownLocal(cachedGood)) {
      if (preferGood || isModelCooledDownLocal(primary)) {
        raw.push(cachedGood);
      }
    }
    raw.push(primary);
    if (cachedGood && !DEPRECATED_GEMINI_MODELS.has(cachedGood)) {
      raw.push(cachedGood);
    }
    raw.push(...FALLBACK_GEMINI_MODELS);

    const healthy: string[] = [];
    const cooled: string[] = [];
    const seen = new Set<string>();
    for (const m of raw) {
      if (!m || seen.has(m)) continue;
      seen.add(m);
      if (isModelCooledDownLocal(m)) cooled.push(m);
      else healthy.push(m);
    }
    return [...healthy, ...cooled].slice(0, 3);
  };

  const invokeModel = async (modelName: string, withWebSearch: boolean) => {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      modelName
    )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

    const body: any = {
      contents: [{ parts: params.parts }],
      generationConfig: {
        temperature: withWebSearch ? 0.1 : 0.2,
      },
    };
    if (params.maxOutputTokens && params.maxOutputTokens > 0) {
      body.generationConfig.maxOutputTokens = params.maxOutputTokens;
    }
    if (withWebSearch) {
      body.tools = [{ google_search: {} }];
    } else {
      body.generationConfig.responseMimeType = 'application/json';
    }

    const controller = new AbortController();
    const timer = typeof window !== 'undefined' ? window.setTimeout(() => controller.abort(), 25000) : null;
    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        const timeoutErr: any = new Error('AI解析がタイムアウトしました（25秒）。通信環境を確認して再度お試しください。');
        timeoutErr.httpCode = 504;
        throw timeoutErr;
      }
      throw err;
    } finally {
      if (timer !== null) window.clearTimeout(timer);
    }

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      const err: any = new Error(`Gemini APIエラー (${modelName} / HTTP ${response.status}): ${errBody.slice(0, 180)}`);
      err.httpCode = response.status;
      err.rawBody = errBody;
      throw err;
    }

    const data = await response.json();
    const candidateText = extractCandidateText(data);
    if (!candidateText) {
      throw new Error('Gemini APIから有効な応答が返されませんでした');
    }
    writeSessionValue(SESSION_HEALTH_KEYS.LAST_GOOD, modelName);
    return {
      text: candidateText,
      groundingSources: extractGroundingSources(data),
      usedModel: modelName,
      usedWebSearch: withWebSearch,
    };
  };

  let fallbackNotice: string | undefined;

  // 1. Web検索モード時は最大1モデルのみ試行し、400/403/429制限なら15分キャッシュして即座に高速JSONモードへ切替
  if (params.useWebSearch) {
    if (isWebSearchBlockedLocal()) {
      fallbackNotice = '現在Web検索グラウンディングがAPIプラン/クォータ制限中のため、高速AIモードで取得しました。数値をご確認ください。';
    } else {
      const searchModel = buildQueue(true)[0] || DEFAULT_GEMINI_MODEL;
      try {
        return await invokeModel(searchModel, true);
      } catch (err: any) {
        if (err?.httpCode === 400 || err?.httpCode === 403 || err?.httpCode === 429) {
          markWebSearchBlockedLocal();
          fallbackNotice = 'Web検索ツールがAPIプラン/クォータ制限中のため、高速AIモードへ自動切替して取得しました。数値をご確認ください。';
        } else {
          markModelCooldownLocal(searchModel, err?.httpCode === 404 ? 60 * 60 * 1000 : 5 * 60 * 1000);
          fallbackNotice = 'Web検索が一時利用できなかったため、高速AIモードで取得しました。数値をご確認ください。';
        }
      }
    }
  }

  // 2. 高速JSONモード（最大3候補、全404時のみ動的モデル探索）
  const queue = buildQueue(false);
  const tried = new Set<string>();
  let lastError: any = null;
  let all404 = true;
  let retry503Model = '';

  for (const modelName of queue) {
    tried.add(modelName);
    try {
      const res = await invokeModel(modelName, false);
      return { ...res, fallbackNotice };
    } catch (err: any) {
      lastError = err;
      const msg = err?.rawBody || err?.message;
      if (isModelUnavailableError(err?.httpCode, msg, false)) {
        markModelCooldownLocal(modelName, 60 * 60 * 1000);
        continue;
      }
      all404 = false;
      if (isModelOverloadedError(err?.httpCode, msg, false)) {
        markModelCooldownLocal(modelName, 5 * 60 * 1000);
        if (err?.httpCode === 503 && !retry503Model) {
          retry503Model = modelName;
        }
        continue;
      }
      throw err;
    }
  }

  if (all404) {
    const discovered = await discoverAvailableGeminiModels(params.apiKey, tried, 1);
    if (discovered[0]) {
      const res = await invokeModel(discovered[0], false);
      return { ...res, fallbackNotice };
    }
  }

  if (retry503Model && lastError?.httpCode === 503) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    try {
      const res = await invokeModel(retry503Model, false);
      return { ...res, fallbackNotice };
    } catch (err: any) {
      lastError = err;
    }
  }

  if (lastError?.httpCode === 429) {
    const friendly: any = new Error(
      'Gemini APIの利用枠（リクエスト上限）に達しています。1分ほど待ってから再度お試しください。(HTTP 429)'
    );
    friendly.httpCode = 429;
    throw friendly;
  }

  if (lastError && isModelOverloadedError(lastError?.httpCode, lastError?.rawBody || lastError?.message, false)) {
    const friendly: any = new Error(
      `Geminiサーバーが一時的に混雑しています。数秒後にもう一度お試しください。(${lastError?.httpCode || '503'})`
    );
    friendly.httpCode = lastError?.httpCode;
    friendly.rawBody = lastError?.rawBody;
    throw friendly;
  }

  throw lastError || new Error('利用可能なGeminiモデルが見つかりませんでした');
}

export async function estimateNutritionWithAI(params: {
  text?: string;
  imageBase64?: string;
  imageMimeType?: string;
  localApiKey?: string;
  gasUrl?: string;
  model?: string;
}): Promise<AiEstimationResult> {
  const text = (params.text || '').trim();
  const imageBase64 = params.imageBase64;
  const imageMimeType = params.imageMimeType || 'image/jpeg';
  const model = normalizeGeminiModel(params.model);
  const localApiKey = (params.localApiKey || '').trim();
  const gasUrl = (params.gasUrl || '').trim();

  if (!text && !imageBase64) {
    throw new Error('食事の説明テキストまたは写真を入力してください');
  }

  // 1. 端末にローカルAPIキーが設定されている場合はブラウザから直接 Gemini REST API を呼び出す
  if (localApiKey) {
    const parts: any[] = [{ text: NUTRITION_AI_PROMPT }];
    if (text) {
      parts.push({ text: `食事のメモ・補足:\n${text}` });
    }
    if (imageBase64) {
      parts.push({
        inline_data: {
          mime_type: imageMimeType,
          data: imageBase64,
        },
      });
    }

    const res = await callDirectGeminiWithFallback({
      apiKey: localApiKey,
      preferredModel: model,
      parts,
      useWebSearch: false,
    });

    const items = normalizeAiItemsResponse(res.text);
    if (items.length === 0) {
      throw new Error('食品を認識できませんでした。テキスト補足を添えて再試行してください。');
    }

    return { items, provider: 'local_key' };
  }

  // 2. ローカルキー未設定時は GAS プロキシ (スクリプトプロパティ GEMINI_API_KEY) を呼び出す
  if (gasUrl) {
    const gasRes = await GasApiService.estimateNutritionViaGas(gasUrl, {
      text,
      imageBase64,
      imageMimeType,
      model,
      prompt: NUTRITION_AI_PROMPT,
    });
    const items = normalizeAiItemsResponse(gasRes.result);
    if (items.length === 0) {
      throw new Error('食品を認識できませんでした。テキスト補足を添えて再試行してください。');
    }
    return { items, provider: 'gas_proxy' };
  }

  throw new Error(
    'Gemini APIキーが未設定です。「設定」タブでAPIキーを入力するか、GASのスクリプトプロパティに GEMINI_API_KEY を設定してください。'
  );
}

/**
 * 市販食品・外食チェーンの公式栄養情報を Google検索グラウンディング経由で取得する。
 * 検索ツールが利用できないプラン・モデル時は通常AI推定へ自動フォールバックする。
 */
export async function searchWebNutritionWithAI(params: {
  storeOrBrand?: string;
  productName: string;
  localApiKey?: string;
  gasUrl?: string;
  model?: string;
}): Promise<WebNutritionSearchResult> {
  const brand = (params.storeOrBrand || '').trim();
  const productName = (params.productName || '').trim();
  const model = normalizeGeminiModel(params.model);
  const localApiKey = (params.localApiKey || '').trim();
  const gasUrl = (params.gasUrl || '').trim();

  if (!productName && !brand) {
    throw new Error('店名または商品名を入力してください');
  }

  const queryText = [
    brand ? `店名・メーカー名: ${brand}` : '',
    productName ? `商品名・メニュー名: ${productName}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const searchParts = [
    { text: WEB_NUTRITION_SEARCH_PROMPT },
    { text: `検索対象:\n${queryText}` },
  ];

  if (localApiKey) {
    const res = await callDirectGeminiWithFallback({
      apiKey: localApiKey,
      preferredModel: model,
      parts: searchParts,
      useWebSearch: true,
    });
    const items = normalizeAiItemsResponse(res.text, brand, res.groundingSources);
    if (items.length === 0) {
      throw new Error('該当する商品の栄養情報が見つかりませんでした。商品名を具体的にして再試行してください。');
    }
    return {
      items,
      provider: 'local_key',
      usedWebSearch: res.usedWebSearch,
      groundingSources: res.groundingSources,
      fallbackNotice: res.fallbackNotice,
    };
  }

  if (gasUrl) {
    const gasRes = await GasApiService.estimateNutritionViaGas(gasUrl, {
      text: `検索対象:\n${queryText}`,
      model,
      prompt: WEB_NUTRITION_SEARCH_PROMPT,
      useWebSearch: true,
    });
    const groundingSources = gasRes.groundingSources || [];
    const items = normalizeAiItemsResponse(gasRes.result, brand, groundingSources);
    if (items.length === 0) {
      throw new Error('該当する商品の栄養情報が見つかりませんでした。');
    }
    return {
      items,
      provider: 'gas_proxy',
      usedWebSearch: gasRes.usedWebSearch ?? groundingSources.length > 0,
      groundingSources,
      fallbackNotice: gasRes.fallbackNotice,
    };
  }

  throw new Error(
    'Gemini APIキーが未設定です。「設定」タブでAPIキーを入力するか、GASのスクリプトプロパティに GEMINI_API_KEY を設定してください。'
  );
}

const STORE_BULK_MENU_PROMPT = `あなたは日本の外食チェーン・市販ブランドの公式栄養成分リサーチャーです。
ユーザーが指定した「店名・ブランド名」（および任意でカテゴリ）について、Google検索ツールを使い公式サイト・公称栄養成分表（PDF・商品一覧ページ等）を調査し、定番・人気レギュラーメニューを15〜22品程度まとめて以下のJSON形式のみで出力してください（前置き・説明文・マークダウン記号は不要）。

{
  "items": [
    {
      "brand": "店名・メーカー名",
      "name": "正式な商品名・メニュー名（サイズ名含む）",
      "amountLabel": "1食 / 並盛 / 1個 / Tall などの基準量",
      "calories": 635,
      "proteinG": 20.0,
      "fatG": 20.4,
      "carbsG": 92.8,
      "saltG": 2.7,
      "fiberG": 2.0,
      "officialUrl": "参照した公式栄養成分ページのURL（任意）"
    }
  ]
}

厳守ルール:
- 必ず公式サイト公表値を最優先で採用し、主力・定番メニューをバランスよく網羅すること。
- 塩分は「食塩相当量 (g)」として小数第2位まで正確に記載（ナトリウムmg表記のみの場合は ナトリウム(mg) * 2.54 / 1000 で換算）。
- 食物繊維 (fiberG) が公式非公開の場合は 0 を入れること。
- 数値はすべて 0 以上の数値型にすること。`;

const BULK_DOCUMENT_PARSE_PROMPT = `あなたは日本の食品・外食チェーンの公式栄養成分表（PDF・Webページ・画像・表テキスト）を高精度に構造化する専門アナリストです。
提供された資料（PDF / HTML本文 / 画像 / 表テキスト / URL）に記載されているメニュー・商品の栄養成分を漏れなく抽出し、以下のJSON形式のみを出力してください（前置き・説明文・マークダウン記号は不要）。

{
  "items": [
    {
      "brand": "店名・メーカー名（資料から判明する正式名称または指定された店名）",
      "name": "商品名・メニュー名（サイズ・味の違いがあれば含める）",
      "amountLabel": "1食 / 1個 / 並盛 / Mサイズ 等の基準量",
      "calories": 525,
      "proteinG": 26.0,
      "fatG": 28.3,
      "carbsG": 41.8,
      "saltG": 2.6,
      "fiberG": 2.0
    }
  ]
}

厳守ルール:
- 資料に実際に記載されている数値を忠実に読み取ること（創作しないこと）。
- 商品数が多い場合でも可能な限り多く（最大60品程度まで）主要メニューを優先して抽出すること。
- ナトリウム(mg)表記のみの場合は「食塩相当量(g) = ナトリウム(mg) * 2.54 / 1000」で小数第2位まで換算すること。
- 炭水化物のみ記載で食物繊維が非記載の場合は fiberG を 0 にすること。糖質＋食物繊維が分かれている場合は carbsG に合計（炭水化物）を入れること。
- 数値フィールドは必ず 0 以上の数値型にすること。`;

function deduplicateEstimatedItems(items: AiEstimatedFoodItem[]): AiEstimatedFoodItem[] {
  const seen = new Set<string>();
  return items.filter((it) => {
    const key = `${(it.brand || '').trim().toLowerCase()}__${it.name
      .trim()
      .replace(/[\s　]+/g, '')
      .toLowerCase()}`;
    if (!it.name.trim() || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * PDF等のファイルを Base64 (プレフィックスなし) に変換（最大 12MB）
 */
export async function readFileAsBase64(
  file: File,
  maxBytes: number = 12 * 1024 * 1024
): Promise<{ base64: string; mimeType: string }> {
  if (file.size > maxBytes) {
    throw new Error('ファイルサイズが大きすぎます（12MB以下のPDFまたは画像を指定してください）');
  }
  if (file.type.startsWith('image/')) {
    const compressed = await compressImageForGemini(file, 1600, 0.85);
    return { base64: compressed.base64, mimeType: compressed.mimeType };
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ファイルの読み込みに失敗しました'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      if (!base64) {
        reject(new Error('ファイルの内容が空です'));
        return;
      }
      resolve({
        base64,
        mimeType: file.type || 'application/pdf',
      });
    };
    reader.readAsDataURL(file);
  });
}

/**
 * 案1用：指定した店名・ブランドの定番メニュー（15〜22品）をまとめてWeb取得
 */
export async function fetchStoreMenuBulkWithAI(params: {
  storeOrBrand: string;
  categoryHint?: string;
  localApiKey?: string;
  gasUrl?: string;
  model?: string;
}): Promise<WebNutritionSearchResult> {
  const brand = (params.storeOrBrand || '').trim();
  const categoryHint = (params.categoryHint || '').trim();
  const model = normalizeGeminiModel(params.model);
  const localApiKey = (params.localApiKey || '').trim();
  const gasUrl = (params.gasUrl || '').trim();

  if (!brand) {
    throw new Error('店名・ブランド名を入力してください');
  }

  const queryLines = [`店名・ブランド名: ${brand}`];
  if (categoryHint) {
    queryLines.push(`重点カテゴリ: ${categoryHint}`);
  }
  const queryText = queryLines.join('\n');
  const parts = [
    { text: STORE_BULK_MENU_PROMPT },
    { text: `調査対象:\n${queryText}` },
  ];

  if (localApiKey) {
    const res = await callDirectGeminiWithFallback({
      apiKey: localApiKey,
      preferredModel: model,
      parts,
      useWebSearch: true,
      maxOutputTokens: 8192,
    });
    const items = deduplicateEstimatedItems(
      normalizeAiItemsResponse(res.text, brand, res.groundingSources)
    );
    if (items.length === 0) {
      throw new Error(`「${brand}」のメニュー情報を取得できませんでした`);
    }
    return {
      items,
      provider: 'local_key',
      usedWebSearch: res.usedWebSearch,
      groundingSources: res.groundingSources,
      fallbackNotice: res.fallbackNotice,
    };
  }

  if (gasUrl) {
    const gasRes = await GasApiService.estimateNutritionViaGas(gasUrl, {
      text: `調査対象:\n${queryText}`,
      model,
      prompt: STORE_BULK_MENU_PROMPT,
      useWebSearch: true,
      maxOutputTokens: 8192,
    });
    const groundingSources = gasRes.groundingSources || [];
    const items = deduplicateEstimatedItems(
      normalizeAiItemsResponse(gasRes.result, brand, groundingSources)
    );
    if (items.length === 0) {
      throw new Error(`「${brand}」のメニュー情報を取得できませんでした`);
    }
    return {
      items,
      provider: 'gas_proxy',
      usedWebSearch: gasRes.usedWebSearch ?? groundingSources.length > 0,
      groundingSources,
      fallbackNotice: gasRes.fallbackNotice,
    };
  }

  throw new Error(
    'Gemini APIキーが未設定です。「設定」タブでAPIキーを入力するか、GASのスクリプトプロパティに GEMINI_API_KEY を設定してください。'
  );
}

/**
 * 案3用：公式栄養成分ページ URL / PDF / 画像 / 表テキスト / 店名から一括取り込み
 */
export async function importNutritionBulkFromSource(params: {
  mode: 'url' | 'file' | 'text' | 'store';
  brand?: string;
  categoryHint?: string;
  url?: string;
  fileBase64?: string;
  fileMimeType?: string;
  rawText?: string;
  localApiKey?: string;
  gasUrl?: string;
  model?: string;
}): Promise<WebNutritionSearchResult & { fetchMode?: string }> {
  const brand = (params.brand || '').trim();
  const categoryHint = (params.categoryHint || '').trim();
  const url = (params.url || '').trim();
  const rawText = (params.rawText || '').trim();
  const fileBase64 = (params.fileBase64 || '').trim();
  const fileMimeType = params.fileMimeType || 'application/pdf';
  const model = normalizeGeminiModel(params.model);
  const localApiKey = (params.localApiKey || '').trim();
  const gasUrl = (params.gasUrl || '').trim();

  if (params.mode === 'store') {
    const res = await fetchStoreMenuBulkWithAI({
      storeOrBrand: brand,
      categoryHint,
      localApiKey,
      gasUrl,
      model,
    });
    return { ...res, fetchMode: 'store_web_search' };
  }

  if (params.mode === 'url') {
    if (!url || !/^https?:\/\//i.test(url)) {
      throw new Error('http:// または https:// で始まる公式ページ / PDF のURLを入力してください');
    }
    // URL直接取得はブラウザのCORS制限を避けるためGAS経由を最優先する
    if (gasUrl) {
      const gasRes = await GasApiService.importNutritionBulkViaGas(gasUrl, {
        url,
        brand,
        categoryHint,
        model,
        prompt: BULK_DOCUMENT_PARSE_PROMPT,
      });
      const sources = gasRes.groundingSources || [{ uri: url, title: brand ? `${brand} 公式栄養成分` : '公式ページ' }];
      const items = deduplicateEstimatedItems(normalizeAiItemsResponse(gasRes.result, brand, sources));
      if (items.length === 0) {
        throw new Error('指定されたURLから栄養成分データを抽出できませんでした。PDFの直接アップロードまたは表テキストの貼り付けもお試しください。');
      }
      return {
        items,
        provider: 'gas_proxy',
        usedWebSearch: true,
        groundingSources: sources,
        fetchMode: gasRes.fetchMode,
      };
    }

    if (localApiKey) {
      const parts = [
        { text: BULK_DOCUMENT_PARSE_PROMPT },
        {
          text: [
            brand ? `対象店舗・ブランド: ${brand}` : '',
            categoryHint ? `対象カテゴリ: ${categoryHint}` : '',
            `参照URL: ${url}`,
            '上記URLの公式栄養成分ページをGoogle検索で調査し、掲載されているメニューの栄養成分を抽出してください。',
          ]
            .filter(Boolean)
            .join('\n'),
        },
      ];
      const res = await callDirectGeminiWithFallback({
        apiKey: localApiKey,
        preferredModel: model,
        parts,
        useWebSearch: true,
        maxOutputTokens: 8192,
      });
      const sources = res.groundingSources.length > 0 ? res.groundingSources : [{ uri: url, title: brand || '公式ページ' }];
      const items = deduplicateEstimatedItems(normalizeAiItemsResponse(res.text, brand, sources));
      if (items.length === 0) {
        throw new Error('指定されたURLから栄養成分データを抽出できませんでした。');
      }
      return {
        items,
        provider: 'local_key',
        usedWebSearch: true,
        groundingSources: sources,
        fetchMode: 'web_search',
      };
    }
  }

  if (params.mode === 'file') {
    if (!fileBase64) {
      throw new Error('公式栄養成分PDFまたは画像ファイルを選択してください');
    }
    const parts: any[] = [
      { text: BULK_DOCUMENT_PARSE_PROMPT },
      {
        text: [
          brand ? `対象店舗・ブランド: ${brand}` : '',
          categoryHint ? `対象カテゴリ: ${categoryHint}` : '',
          '添付の栄養成分表（PDF/画像）に記載された全メニューの栄養成分を抽出してください。',
        ]
          .filter(Boolean)
          .join('\n'),
      },
      {
        inline_data: {
          mime_type: fileMimeType,
          data: fileBase64,
        },
      },
    ];

    if (localApiKey) {
      const res = await callDirectGeminiWithFallback({
        apiKey: localApiKey,
        preferredModel: model,
        parts,
        useWebSearch: false,
        maxOutputTokens: 8192,
      });
      const items = deduplicateEstimatedItems(normalizeAiItemsResponse(res.text, brand, []));
      if (items.length === 0) {
        throw new Error('ファイルから栄養成分表を読み取れませんでした。');
      }
      return {
        items,
        provider: 'local_key',
        usedWebSearch: true,
        groundingSources: [],
        fetchMode: 'file',
      };
    }

    if (gasUrl) {
      const gasRes = await GasApiService.importNutritionBulkViaGas(gasUrl, {
        fileBase64,
        fileMimeType,
        brand,
        categoryHint,
        model,
        prompt: BULK_DOCUMENT_PARSE_PROMPT,
      });
      const items = deduplicateEstimatedItems(normalizeAiItemsResponse(gasRes.result, brand, []));
      if (items.length === 0) {
        throw new Error('ファイルから栄養成分表を読み取れませんでした。');
      }
      return {
        items,
        provider: 'gas_proxy',
        usedWebSearch: true,
        groundingSources: [],
        fetchMode: 'file',
      };
    }
  }

  if (params.mode === 'text') {
    if (!rawText) {
      throw new Error('栄養成分表のテキストを貼り付けてください');
    }
    const parts: any[] = [
      { text: BULK_DOCUMENT_PARSE_PROMPT },
      {
        text: [
          brand ? `対象店舗・ブランド: ${brand}` : '',
          categoryHint ? `対象カテゴリ: ${categoryHint}` : '',
          `栄養成分表テキスト:\n${rawText.slice(0, 90000)}`,
        ]
          .filter(Boolean)
          .join('\n'),
      },
    ];

    if (localApiKey) {
      const res = await callDirectGeminiWithFallback({
        apiKey: localApiKey,
        preferredModel: model,
        parts,
        useWebSearch: false,
        maxOutputTokens: 8192,
      });
      const items = deduplicateEstimatedItems(normalizeAiItemsResponse(res.text, brand, []));
      if (items.length === 0) {
        throw new Error('テキストから栄養成分を読み取れませんでした。');
      }
      return {
        items,
        provider: 'local_key',
        usedWebSearch: true,
        groundingSources: [],
        fetchMode: 'text',
      };
    }

    if (gasUrl) {
      const gasRes = await GasApiService.importNutritionBulkViaGas(gasUrl, {
        rawText,
        brand,
        categoryHint,
        model,
        prompt: BULK_DOCUMENT_PARSE_PROMPT,
      });
      const items = deduplicateEstimatedItems(normalizeAiItemsResponse(gasRes.result, brand, []));
      if (items.length === 0) {
        throw new Error('テキストから栄養成分を読み取れませんでした。');
      }
      return {
        items,
        provider: 'gas_proxy',
        usedWebSearch: true,
        groundingSources: [],
        fetchMode: 'text',
      };
    }
  }

  throw new Error(
    'Gemini APIキーが未設定です。「設定」タブでAPIキーを入力するか、GASのスクリプトプロパティに GEMINI_API_KEY を設定してください。'
  );
}
