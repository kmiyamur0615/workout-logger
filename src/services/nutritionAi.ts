import { GasApiService } from './gasApi';

export interface AiEstimatedFoodItem {
  name: string;
  amountLabel?: string;
  calories: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  saltG: number;
  fiberG?: number;
}

export interface AiEstimationResult {
  items: AiEstimatedFoodItem[];
  provider: 'local_key' | 'gas_proxy';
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

export function normalizeAiItemsResponse(rawPayload: unknown): AiEstimatedFoodItem[] {
  let obj: any = rawPayload;
  if (typeof rawPayload === 'string') {
    const cleaned = rawPayload
      .trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    obj = JSON.parse(cleaned);
  }

  const rawItems = Array.isArray(obj) ? obj : Array.isArray(obj?.items) ? obj.items : [];
  return rawItems
    .filter((it: any) => it && (it.name || it.calories !== undefined))
    .map((it: any) => {
      const p = round1(it.proteinG ?? it.protein);
      const f = round1(it.fatG ?? it.fat);
      const c = round1(it.carbsG ?? it.carbs);
      const calRaw = Number(it.calories);
      const calories =
        Number.isFinite(calRaw) && calRaw >= 0 ? Math.round(calRaw) : Math.round(p * 4 + f * 9 + c * 4);
      return {
        name: String(it.name || '食品').trim(),
        amountLabel: it.amountLabel ? String(it.amountLabel).trim() : undefined,
        calories,
        proteinG: p,
        fatG: f,
        carbsG: c,
        saltG: round1(it.saltG ?? it.salt),
        fiberG: round1(it.fiberG ?? it.fiber),
      };
    });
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
  const model = (params.model || 'gemini-2.5-flash').trim();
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

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(localApiKey)}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new Error(`Gemini APIエラー (${response.status}): ${errBody.slice(0, 180)}`);
    }

    const data = await response.json();
    const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!candidateText) {
      throw new Error('Gemini APIから有効な推定結果が返されませんでした');
    }

    const items = normalizeAiItemsResponse(candidateText);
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
    const items = normalizeAiItemsResponse(gasRes);
    if (items.length === 0) {
      throw new Error('食品を認識できませんでした。テキスト補足を添えて再試行してください。');
    }
    return { items, provider: 'gas_proxy' };
  }

  throw new Error(
    'Gemini APIキーが未設定です。「設定」タブでAPIキーを入力するか、GASのスクリプトプロパティに GEMINI_API_KEY を設定してください。'
  );
}
