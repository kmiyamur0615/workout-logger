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
 * ブラウザ内 Canvas で画像を長辺最大 1024px・JPEG にリサイズ圧縮し Base64 (プレフィックスなし) を返す
 */
export async function compressImageForGemini(
  file: File,
  maxDimension: number = 1024,
  quality: number = 0.82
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
        const previewDataUrl = canvas.toDataURL('image/jpeg', quality);
        const base64 = previewDataUrl.split(',')[1] || '';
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

export const DEFAULT_GEMINI_MODEL = 'gemini-flash-latest';

const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-2.0-flash',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
]);

const FALLBACK_GEMINI_MODELS = [
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
];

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
}): Promise<{ text: string; groundingSources: GroundingSource[]; usedModel: string }> {
  const primary = normalizeGeminiModel(params.preferredModel);
  const candidates = Array.from(new Set([primary, ...FALLBACK_GEMINI_MODELS]));
  const tried = new Set<string>();
  const overloadedModels: string[] = [];
  let lastError: any = null;

  const invokeModel = async (modelName: string) => {
    tried.add(modelName);
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      modelName
    )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

    const body: any = {
      contents: [{ parts: params.parts }],
      generationConfig: {
        temperature: params.useWebSearch ? 0.1 : 0.2,
      },
    };
    if (params.useWebSearch) {
      body.tools = [{ google_search: {} }];
    } else {
      body.generationConfig.responseMimeType = 'application/json';
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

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
    return {
      text: candidateText,
      groundingSources: extractGroundingSources(data),
      usedModel: modelName,
    };
  };

  const tryModelList = async (list: string[]) => {
    for (const modelName of list) {
      try {
        return await invokeModel(modelName);
      } catch (err: any) {
        lastError = err;
        const msg = err?.rawBody || err?.message;
        if (isToolSpecificError(err?.httpCode, msg, params.useWebSearch)) {
          throw err;
        }
        if (isModelOverloadedError(err?.httpCode, msg, params.useWebSearch)) {
          if (!overloadedModels.includes(modelName)) {
            overloadedModels.push(modelName);
          }
          continue;
        }
        if (isModelUnavailableError(err?.httpCode, msg, params.useWebSearch)) {
          continue;
        }
        throw err;
      }
    }
    return null;
  };

  const firstPass = await tryModelList(candidates);
  if (firstPass) return firstPass;

  // 静的候補がすべて404/高負荷だった場合、APIキーで利用可能なモデルを動的取得して順番に試行
  const discovered = await discoverAvailableGeminiModels(params.apiKey, tried, 4);
  if (discovered.length > 0) {
    const secondPass = await tryModelList(discovered);
    if (secondPass) return secondPass;
  }

  // 全モデルが高負荷(503等)だった場合のみ、1.2秒待って最優先モデルを1回リトライ
  if (overloadedModels.length > 0) {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    try {
      return await invokeModel(overloadedModels[0]);
    } catch (err: any) {
      lastError = err;
    }
  }

  if (lastError && isModelOverloadedError(lastError?.httpCode, lastError?.rawBody || lastError?.message, params.useWebSearch)) {
    const friendly: any = new Error(
      `Geminiサーバーが一時的に混雑しています（高負荷）。数秒後にもう一度お試しいただくか、「設定」タブで使用モデルを変更してください。(${lastError?.httpCode || '503'})`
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
    try {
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
        usedWebSearch: true,
        groundingSources: res.groundingSources,
      };
    } catch (err: any) {
      // Google検索グラウンディング非対応・制限時のみ通常推定へ自動フォールバック
      if (err?.httpCode === 400 || err?.httpCode === 403 || err?.httpCode === 429) {
        const res = await callDirectGeminiWithFallback({
          apiKey: localApiKey,
          preferredModel: model,
          parts: searchParts,
          useWebSearch: false,
        });
        const items = normalizeAiItemsResponse(res.text, brand, []);
        if (items.length === 0) {
          throw new Error('該当する商品の栄養情報が見つかりませんでした。商品名を具体的にして再試行してください。');
        }
        return {
          items,
          provider: 'local_key',
          usedWebSearch: false,
          groundingSources: [],
          fallbackNotice: 'Web検索ツールが一時利用できなかったため、AI知識ベースで推定しました。数値をご確認ください。',
        };
      }
      throw err;
    }
  }

  if (gasUrl) {
    try {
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
        usedWebSearch: true,
        groundingSources,
      };
    } catch (err: any) {
      if (err?.toolError || err?.httpCode === 400 || err?.httpCode === 403 || err?.httpCode === 429) {
        const gasRes = await GasApiService.estimateNutritionViaGas(gasUrl, {
          text: `検索対象:\n${queryText}`,
          model,
          prompt: WEB_NUTRITION_SEARCH_PROMPT,
          useWebSearch: false,
        });
        const items = normalizeAiItemsResponse(gasRes.result, brand, []);
        if (items.length === 0) {
          throw new Error('該当する商品の栄養情報が見つかりませんでした。');
        }
        return {
          items,
          provider: 'gas_proxy',
          usedWebSearch: false,
          groundingSources: [],
          fallbackNotice: 'Web検索ツールが一時利用できなかったため、AI知識ベースで推定しました。数値をご確認ください。',
        };
      }
      throw err;
    }
  }

  throw new Error(
    'Gemini APIキーが未設定です。「設定」タブでAPIキーを入力するか、GASのスクリプトプロパティに GEMINI_API_KEY を設定してください。'
  );
}
