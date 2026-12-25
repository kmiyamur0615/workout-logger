import { FoodMasterItem } from '../types';

// ブランド・店名の表記ゆれを公式・統一表記へ正規化するルール一覧
// （Web検索・自動取込・既存GAS同期データ間のブランド分裂を防止）
const BRAND_ALIAS_RULES: Array<[RegExp, string]> = [
  [/^ステーキ屋?\s*松$/i, 'ステーキ屋松'],
  [/^(セブン[-・\s]?イレブン|セブン[&＆]アイ.*|セブンプレミアム|7[-・\s]?eleven)$/i, 'セブン-イレブン'],
  [/^(ファミリーマート|ファミマ|ファミマル|family\s?mart)$/i, 'ファミリーマート'],
  [/^(ローソン|lawson|ウチカフェ|ナチュラルローソン)$/i, 'ローソン'],
  [/^(マクドナルド|マック|mcdonald'?s)$/i, 'マクドナルド'],
  [/^(スターバックス(\s?コーヒー)?|スタバ|starbucks)$/i, 'スターバックス'],
  [/^(タリーズ(\s?コーヒー)?|tully'?s)$/i, 'タリーズ'],
  [/^(ドトール(\s?コーヒー(ショップ)?)?|doutor)$/i, 'ドトール'],
  [/^(エクセルシオール(\s?カフェ)?)$/i, 'エクセルシオールカフェ'],
  [/^(サンマルク(\s?カフェ)?)$/i, 'サンマルクカフェ'],
  [/^(カフェ[・\s]?ベローチェ|ベローチェ)$/i, 'カフェ・ベローチェ'],
  [/^(ケンタッキー(フライドチキン)?|kfc)$/i, 'ケンタッキーフライドチキン'],
  [/^(ミスタードーナツ|ミスド|mister\s?donut)$/i, 'ミスタードーナツ'],
  [/^(ウェンディーズ([・\s]?ファーストキッチン)?|wendy'?s)$/i, 'ウェンディーズ'],
  [/^(日本)?ケロッグ|kellogg'?s$/i, 'ケロッグ'],
  [/^(明治\s?)?(ザバス|savas)$/i, 'ザバス'],
  [/^(ダノン\s?)?(オイコス|oikos)$/i, 'オイコス'],
  [/^(ベースフード|base\s?food)$/i, 'BASE FOOD'],
  [/^(カレーハウス\s?)?(coco壱番屋|ココイチ|ここいち)$/i, 'CoCo壱番屋'],
  [/^いきなり[!！]?\s?ステーキ$/i, 'いきなり！ステーキ'],
  [/^(名代\s?)?富士そば$/i, '名代 富士そば'],
  [/^(サーティワン(\s?アイスクリーム)?|31アイスクリーム|baskin[\s-]?robbins)$/i, 'サーティワン'],
  [/^(無印良品|無印|良品計画|muji)$/i, '無印良品'],
  [/^(日清食品|日清)$/i, '日清食品'],
  [/^(バーガーキング|burger\s?king)$/i, 'バーガーキング'],
  [/^(サブウェイ|subway)$/i, 'サブウェイ'],
  [/^(モスバーガー|モス|mos\s?burger)$/i, 'モスバーガー'],
  [/^(フレッシュネス(\s?バーガー)?)$/i, 'フレッシュネスバーガー'],
  [/^(クリスピー[・\s]?クリーム[・\s]?ドーナツ|kkd)$/i, 'クリスピー・クリーム・ドーナツ'],
  [/^(スープストック(\s?トーキョー)?|soup\s?stock\s?tokyo)$/i, 'スープストックトーキョー'],
  [/^(コメダ珈琲(店)?|コメダ)$/i, 'コメダ珈琲店'],
  [/^(ほっともっと|ホットモット|hotto\s?motto)$/i, 'ほっともっと'],
  [/^(キッチンオリジン|オリジン弁当|オリジン)$/i, 'オリジン弁当'],
];

/**
 * 店名・ブランド名の表記ゆれを統一表記へ正規化する
 */
export function normalizeBrandName(brand?: string): string | undefined {
  if (!brand) return undefined;
  const trimmed = brand.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (!trimmed) return undefined;
  for (const [pattern, canonical] of BRAND_ALIAS_RULES) {
    if (pattern.test(trimmed)) {
      return canonical;
    }
  }
  return trimmed;
}

/**
 * 重複判定用の正規化食品名キーを生成（全角/半角・記号・空白・末尾の並盛/単品表記差を吸収）
 */
export function normalizeFoodNameForDedupe(name?: string): string {
  if (!name) return '';
  const cleaned = name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s　・\-_（）()「」『』/／,、.。!！?？～〜~]+/g, '');
  // 末尾の標準サイズ・単体修飾語のみを除去（味・明確なサイズ違い S/M/L/大盛/特盛 等は保持）
  const stripped = cleaned.replace(/(並盛|並|単品|1杯30g|wpc標準|wpc粉末)$/g, '');
  return stripped.length >= 2 ? stripped : cleaned;
}

/**
 * ブランド＋食品名の重複判定キー（一般食品・ブランド未指定同士も名寄せ）
 */
export function buildFoodDedupeKey(brand?: string, name?: string): string {
  const canonBrand = normalizeBrandName(brand);
  const brandBucket =
    !canonBrand || canonBrand.startsWith('一般・')
      ? '__general__'
      : canonBrand.toLowerCase().replace(/[\s　・\-_]+/g, '');
  return `${brandBucket}__${normalizeFoodNameForDedupe(name)}`;
}

// 初期サンプルID（一般食品カタログに統合済みのもの）
const LEGACY_INITIAL_PRESET_IDS = new Set([
  'food-preset-whey',
  'food-preset-chicken-100',
  'food-preset-rice-150',
  'food-preset-egg',
]);

function isPresetId(id: string): boolean {
  return id.startsWith('preset-chain-') || id.startsWith('preset-general-');
}

function isAutoImportedId(id: string): boolean {
  return id.startsWith('food-auto-');
}

/**
 * ユーザー保存分（localStorage / GAS同期分）のブランド名を正規化し、
 * 同一品目の重複や内蔵カタログと重複する未使用自動取込品目を自動名寄せする
 */
export function cleanupUserFoodMasters(
  userFoods: FoodMasterItem[],
  presetFoods: FoodMasterItem[]
): { items: FoodMasterItem[]; changed: boolean } {
  if (!Array.isArray(userFoods) || userFoods.length === 0) {
    return { items: [], changed: false };
  }

  // 内蔵カタログの正規化キーマップ（未使用の重複 auto-import / 旧初期サンプル判定用）
  const presetKeySet = new Set<string>();
  for (const p of presetFoods) {
    if (p && p.name) {
      presetKeySet.add(buildFoodDedupeKey(p.brand, p.name));
    }
  }

  let changed = false;
  const deduped: FoodMasterItem[] = [];
  const keyToIndex = new Map<string, number>();

  for (const raw of userFoods) {
    if (!raw || !raw.id || !raw.name) {
      changed = true;
      continue;
    }

    const canonBrand = normalizeBrandName(raw.brand);
    const brandChanged = (canonBrand || '') !== (raw.brand || '');
    if (brandChanged) {
      changed = true;
    }

    const normalized: FoodMasterItem = brandChanged
      ? { ...raw, brand: canonBrand }
      : raw;

    // 定番セットは個別に保持
    if (normalized.isMealSet) {
      deduped.push(normalized);
      continue;
    }

    const key = buildFoodDedupeKey(normalized.brand, normalized.name);
    const usage = normalized.usageCount || 0;

    // 未使用の自動取込品目（food-auto-*）や旧初期サンプル（food-preset-*）が
    // すでに内蔵カタログに含まれている場合は重複を省く
    if (
      usage === 0 &&
      (isAutoImportedId(normalized.id) || LEGACY_INITIAL_PRESET_IDS.has(normalized.id)) &&
      presetKeySet.has(key)
    ) {
      changed = true;
      continue;
    }

    const existingIdx = keyToIndex.get(key);
    if (existingIdx !== undefined) {
      changed = true;
      const prev = deduped[existingIdx];
      // プリセットID（上書き履歴）または使用回数が多い方・新しい方を優先しつつ使用回数を合算
      const prevIsPreset = isPresetId(prev.id);
      const currIsPreset = isPresetId(normalized.id);
      const prevTime = prev.updatedAt ? new Date(prev.updatedAt).getTime() : 0;
      const currTime = normalized.updatedAt ? new Date(normalized.updatedAt).getTime() : 0;
      const mergedUsage = (prev.usageCount || 0) + (normalized.usageCount || 0);

      let winner = prev;
      if (currIsPreset && !prevIsPreset) {
        winner = normalized;
      } else if (!currIsPreset && prevIsPreset) {
        winner = prev;
      } else if ((normalized.usageCount || 0) > (prev.usageCount || 0) || currTime > prevTime) {
        winner = normalized;
      }

      deduped[existingIdx] = {
        ...winner,
        usageCount: mergedUsage,
        lastUsedAt:
          prev.lastUsedAt && normalized.lastUsedAt
            ? prev.lastUsedAt > normalized.lastUsedAt
              ? prev.lastUsedAt
              : normalized.lastUsedAt
            : prev.lastUsedAt || normalized.lastUsedAt,
      };
      continue;
    }

    keyToIndex.set(key, deduped.length);
    deduped.push(normalized);
  }

  return { items: deduped, changed };
}
