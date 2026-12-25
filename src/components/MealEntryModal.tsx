import React, { useState, useMemo, useRef } from 'react';
import {
  X,
  Sparkles,
  Star,
  Copy,
  Keyboard,
  Camera,
  Trash2,
  Check,
  Plus,
  RefreshCw,
  Search,
  Calculator,
  AlertCircle,
  Globe,
  ExternalLink,
  Database,
  FileText,
  Upload,
  Link2,
  Store,
  Edit3,
  RotateCcw,
  ChevronDown,
} from 'lucide-react';
import {
  FoodMasterItem,
  FoodSetSubItem,
  MealCategory,
  MealLogItem,
  MealUnitNutrition,
} from '../types';
import {
  estimateCaloriesFromPfc,
  MEAL_CATEGORY_META,
  round1,
  round2,
  summarizeMealItems,
} from '../services/nutritionCalculator';
import {
  AiEstimatedFoodItem,
  compressImageForGemini,
  estimateNutritionWithAI,
  GroundingSource,
  importNutritionBulkFromSource,
  readFileAsBase64,
  searchWebNutritionWithAI,
} from '../services/nutritionAi';
import { StorageService, isPresetFoodId } from '../services/storage';

export type EntryModalTab = 'ai' | 'myfood' | 'copy' | 'manual';

interface MealEntryModalProps {
  dateKey: string;
  initialCategory: MealCategory;
  initialTab?: EntryModalTab;
  editingItem?: MealLogItem | null;
  foodMasters: FoodMasterItem[];
  allMealLogs: MealLogItem[];
  localGeminiApiKey: string;
  gasUrl: string;
  geminiModel?: string;
  autoImportStoreMenu?: boolean;
  onToggleAutoImportStoreMenu?: (enabled: boolean) => void;
  onClose: () => void;
  onAddItems: (items: MealLogItem[]) => void;
  onUpdateItem: (item: MealLogItem) => void;
  onDeleteItem?: (itemId: string) => void;
  onRegisterItemAsMyFood?: (item: MealLogItem) => void;
  onUpsertFoodMaster: (item: FoodMasterItem) => void;
  onUpsertFoodMastersBatch: (items: FoodMasterItem[]) => void;
  onTriggerAutoImportStore: (brand: string) => void;
  onDeleteFoodMaster: (id: string) => void;
  onResetFoodMasterToPreset: (id: string) => void;
  onRecordFoodMasterUsage: (id: string) => void;
}

export const MealEntryModal: React.FC<MealEntryModalProps> = ({
  dateKey,
  initialCategory,
  initialTab = 'manual',
  editingItem,
  foodMasters,
  allMealLogs,
  localGeminiApiKey,
  gasUrl,
  geminiModel = 'gemini-flash-lite-latest',
  autoImportStoreMenu = true,
  onToggleAutoImportStoreMenu,
  onClose,
  onAddItems,
  onUpdateItem,
  onDeleteItem,
  onRegisterItemAsMyFood,
  onUpsertFoodMaster,
  onUpsertFoodMastersBatch,
  onTriggerAutoImportStore,
  onDeleteFoodMaster,
  onResetFoodMasterToPreset,
  onRecordFoodMasterUsage,
}) => {
  const isEditing = Boolean(editingItem);
  const submittingRef = useRef(false);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const [activeTab, setActiveTab] = useState<EntryModalTab>(isEditing ? 'manual' : initialTab);
  const [category, setCategory] = useState<MealCategory>(editingItem?.category || initialCategory);

  // 編集時の 1.0x 基準栄養素（編集モーダル内で分量倍率を変更した際に栄養素も連動スケーリングさせるため）
  const editUnitRef = useRef<MealUnitNutrition | null>(
    editingItem
      ? editingItem.unitNutrition || {
          calories: (editingItem.calories || 0) / (editingItem.servings > 0 ? editingItem.servings : 1),
          proteinG: (editingItem.proteinG || 0) / (editingItem.servings > 0 ? editingItem.servings : 1),
          fatG: (editingItem.fatG || 0) / (editingItem.servings > 0 ? editingItem.servings : 1),
          carbsG: (editingItem.carbsG || 0) / (editingItem.servings > 0 ? editingItem.servings : 1),
          saltG: (editingItem.saltG || 0) / (editingItem.servings > 0 ? editingItem.servings : 1),
          fiberG:
            editingItem.fiberG !== undefined
              ? editingItem.fiberG / (editingItem.servings > 0 ? editingItem.servings : 1)
              : undefined,
        }
      : null
  );

  // 手入力 / 編集用フォーム状態
  const [name, setName] = useState<string>(editingItem?.name || '');
  const [manualBrand, setManualBrand] = useState<string>(editingItem?.brand || '');
  const [servings, setServings] = useState<string>(editingItem?.servings ? String(editingItem.servings) : '1');
  const [calories, setCalories] = useState<string>(editingItem ? String(editingItem.calories) : '');
  const [isCaloriesManual, setIsCaloriesManual] = useState<boolean>(Boolean(editingItem));
  const [proteinG, setProteinG] = useState<string>(editingItem ? String(editingItem.proteinG) : '');
  const [fatG, setFatG] = useState<string>(editingItem ? String(editingItem.fatG) : '');
  const [carbsG, setCarbsG] = useState<string>(editingItem ? String(editingItem.carbsG) : '');
  const [saltG, setSaltG] = useState<string>(editingItem ? String(editingItem.saltG) : '');
  const [fiberG, setFiberG] = useState<string>(
    editingItem?.fiberG !== undefined ? String(editingItem.fiberG) : ''
  );
  const [note, setNote] = useState<string>(editingItem?.note || '');
  const [saveAsMyFood, setSaveAsMyFood] = useState<boolean>(false);

  // AI推定タブ状態
  const [aiText, setAiText] = useState<string>('');
  const [aiImageBase64, setAiImageBase64] = useState<string>('');
  const [aiImagePreview, setAiImagePreview] = useState<string>('');
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string>('');
  const [aiResults, setAiResults] = useState<
    (AiEstimatedFoodItem & { selected: boolean; multiplier: number; multiplierInput: string })[]
  >([]);
  const [aiSaveToMyFood, setAiSaveToMyFood] = useState<boolean>(false);

  // マイフード検索・フィルタ ＆ Web公式栄養検索状態
  const [foodSearch, setFoodSearch] = useState<string>('');
  const [foodFilter, setFoodFilter] = useState<'all' | 'general' | 'web' | 'myfood'>('all');
  const [selectedBrandFilter, setSelectedBrandFilter] = useState<string>('all');
  const [myFoodMultiplier, setMyFoodMultiplier] = useState<number>(1);
  const [myFoodMultiplierInput, setMyFoodMultiplierInput] = useState<string>('1');
  const [expandedFoodId, setExpandedFoodId] = useState<string | null>(null);
  const [isAddMenuOpen, setIsAddMenuOpen] = useState<boolean>(false);
  const [isWebSearchOpen, setIsWebSearchOpen] = useState<boolean>(false);
  const [webBrand, setWebBrand] = useState<string>('');
  const [webProduct, setWebProduct] = useState<string>('');
  const [webRefreshingFoodId, setWebRefreshingFoodId] = useState<string | null>(null);
  const [webLoading, setWebLoading] = useState<boolean>(false);
  const [webError, setWebError] = useState<string>('');
  const [webFallbackNotice, setWebFallbackNotice] = useState<string>('');
  const [webUsedSearch, setWebUsedSearch] = useState<boolean>(false);
  const [webSources, setWebSources] = useState<GroundingSource[]>([]);
  const [webSaveToDb, setWebSaveToDb] = useState<boolean>(true);
  const [webResults, setWebResults] = useState<
    (AiEstimatedFoodItem & { selected: boolean; multiplier: number; multiplierInput: string })[]
  >([]);

  // 案3: 公式URL / PDF / 表テキスト / 店名からの一括取り込み状態
  const [isBulkImportOpen, setIsBulkImportOpen] = useState<boolean>(false);
  const [bulkMode, setBulkMode] = useState<'url' | 'file' | 'text' | 'store'>('url');
  const [bulkBrand, setBulkBrand] = useState<string>('');
  const [bulkCategoryHint, setBulkCategoryHint] = useState<string>('');
  const [bulkUrl, setBulkUrl] = useState<string>('');
  const [bulkRawText, setBulkRawText] = useState<string>('');
  const [bulkFileBase64, setBulkFileBase64] = useState<string>('');
  const [bulkFileMimeType, setBulkFileMimeType] = useState<string>('application/pdf');
  const [bulkFileName, setBulkFileName] = useState<string>('');
  const [bulkLoading, setBulkLoading] = useState<boolean>(false);
  const [bulkError, setBulkError] = useState<string>('');
  const [bulkNotice, setBulkNotice] = useState<string>('');
  const [bulkSources, setBulkSources] = useState<GroundingSource[]>([]);
  const [bulkResults, setBulkResults] = useState<
    (AiEstimatedFoodItem & { selected: boolean })[]
  >([]);
  const [visibleFoodLimit, setVisibleFoodLimit] = useState<number>(40);

  // 食品DB 個別編集 / 新規作成フォーム状態
  const foodEditorRef = useRef<HTMLDivElement | null>(null);
  const [editingFoodMaster, setEditingFoodMaster] = useState<{
    id: string;
    isNew: boolean;
    isMealSet: boolean;
    isWebVerified?: boolean;
    usageCount: number;
    lastUsedAt?: string;
    sourceTitle?: string;
    name: string;
    brand: string;
    amountLabel: string;
    defaultCategory: MealCategory;
    calories: string;
    proteinG: string;
    fatG: string;
    carbsG: string;
    saltG: string;
    fiberG: string;
    sourceUrl: string;
    items: FoodSetSubItem[];
  } | null>(null);
  const [foodEditorError, setFoodEditorError] = useState<string>('');
  const [foodEditorNotice, setFoodEditorNotice] = useState<string>('');

  const syncEditUnitField = (field: keyof MealUnitNutrition, rawStr: string) => {
    if (!isEditing || !editUnitRef.current) return;
    const serv = Math.max(0.01, parseFloat(servings) || 1);
    if (field === 'fiberG' && rawStr.trim() === '') {
      editUnitRef.current = { ...editUnitRef.current, fiberG: undefined };
      return;
    }
    const val = Math.max(0, parseFloat(rawStr) || 0);
    editUnitRef.current = {
      ...editUnitRef.current,
      [field]: val / serv,
    };
  };

  const handleServingsInputChange = (nextServStr: string) => {
    setServings(nextServStr);
    if (isEditing && editUnitRef.current) {
      const nextServ = parseFloat(nextServStr);
      if (Number.isFinite(nextServ) && nextServ > 0) {
        const u = editUnitRef.current;
        setCalories(String(Math.round(u.calories * nextServ)));
        setProteinG(String(round1(u.proteinG * nextServ)));
        setFatG(String(round1(u.fatG * nextServ)));
        setCarbsG(String(round1(u.carbsG * nextServ)));
        setSaltG(String(round2(u.saltG * nextServ)));
        if (u.fiberG !== undefined) {
          setFiberG(String(round1(u.fiberG * nextServ)));
        }
      }
    }
  };

  const handlePfcInputChange = (
    setter: React.Dispatch<React.SetStateAction<string>>,
    nextVal: string,
    field: 'p' | 'f' | 'c'
  ) => {
    setter(nextVal);
    syncEditUnitField(
      field === 'p' ? 'proteinG' : field === 'f' ? 'fatG' : 'carbsG',
      nextVal
    );
    if (!isCaloriesManual) {
      const p = parseFloat(field === 'p' ? nextVal : proteinG) || 0;
      const f = parseFloat(field === 'f' ? nextVal : fatG) || 0;
      const c = parseFloat(field === 'c' ? nextVal : carbsG) || 0;
      if (p > 0 || f > 0 || c > 0) {
        const est = estimateCaloriesFromPfc(p, f, c);
        setCalories(String(est));
        syncEditUnitField('calories', String(est));
      }
    }
  };

  const handleApplyEstimatedCalories = () => {
    const p = parseFloat(proteinG) || 0;
    const f = parseFloat(fatG) || 0;
    const c = parseFloat(carbsG) || 0;
    const est = estimateCaloriesFromPfc(p, f, c);
    setCalories(String(est));
    syncEditUnitField('calories', String(est));
    setIsCaloriesManual(false);
  };

  const handleSaveManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;

    const trimmedName = name.trim() || '食事';
    const p = round1(parseFloat(proteinG) || 0);
    const f = round1(parseFloat(fatG) || 0);
    const c = round1(parseFloat(carbsG) || 0);
    const parsedCal = parseFloat(calories);
    const kcal =
      !isNaN(parsedCal) && parsedCal >= 0 ? Math.round(parsedCal) : estimateCaloriesFromPfc(p, f, c);
    const salt = round2(parseFloat(saltG) || 0);
    const parsedFiber = fiberG.trim() === '' ? undefined : round1(parseFloat(fiberG) || 0);
    const serv = Math.max(0.01, Math.min(999, round2(parseFloat(servings) || 1)));

    if (isEditing && editingItem) {
      // 編集モードでは入力欄の値がそのまま現在の倍率適用後の記録値
      const unit: MealUnitNutrition = {
        calories: kcal / serv,
        proteinG: p / serv,
        fatG: f / serv,
        carbsG: c / serv,
        saltG: salt / serv,
        fiberG: parsedFiber !== undefined ? parsedFiber / serv : undefined,
      };
      onUpdateItem({
        ...editingItem,
        category,
        name: trimmedName,
        brand: manualBrand.trim() || undefined,
        servings: serv,
        calories: kcal,
        proteinG: p,
        fatG: f,
        carbsG: c,
        saltG: salt,
        fiberG: parsedFiber,
        unitNutrition: unit,
        note: note.trim() || undefined,
        isSyncedWithHealth: false,
      });
      onClose();
      return;
    }

    // 新規手入力モードでは入力された栄養成分（1人前基準）に倍率 serv を掛けて記録する
    const unit: MealUnitNutrition = {
      calories: kcal,
      proteinG: p,
      fatG: f,
      carbsG: c,
      saltG: salt,
      fiberG: parsedFiber,
    };

    const newItem: MealLogItem = {
      id: `meal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: dateKey,
      category,
      name: trimmedName,
      brand: manualBrand.trim() || undefined,
      servings: serv,
      calories: Math.round(kcal * serv),
      proteinG: round1(p * serv),
      fatG: round1(f * serv),
      carbsG: round1(c * serv),
      saltG: round2(salt * serv),
      fiberG: parsedFiber !== undefined ? round1(parsedFiber * serv) : undefined,
      unitNutrition: unit,
      loggedAt: new Date().toISOString(),
      isSyncedWithHealth: false,
      note: note.trim() || undefined,
      source: 'manual',
    };

    if (saveAsMyFood) {
      onUpsertFoodMaster({
        id: `food-${Date.now()}`,
        name: trimmedName,
        brand: manualBrand.trim() || undefined,
        defaultCategory: category,
        calories: kcal,
        proteinG: p,
        fatG: f,
        carbsG: c,
        saltG: salt,
        fiberG: parsedFiber,
        usageCount: 1,
        lastUsedAt: new Date().toISOString(),
      });
    }

    onAddItems([newItem]);
    onClose();
  };

  // 画像選択と軽量化
  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAiError('');
    try {
      const compressed = await compressImageForGemini(file);
      setAiImageBase64(compressed.base64);
      setAiImagePreview(compressed.previewDataUrl);
    } catch (err: any) {
      setAiError(err?.message || '画像の処理に失敗しました');
    } finally {
      e.target.value = '';
    }
  };

  // AI推定実行
  const handleRunAiEstimate = async () => {
    setAiError('');
    setAiLoading(true);
    try {
      const res = await estimateNutritionWithAI({
        text: aiText,
        imageBase64: aiImageBase64 || undefined,
        imageMimeType: 'image/jpeg',
        localApiKey: localGeminiApiKey,
        gasUrl,
        model: geminiModel,
      });
      setAiResults(
        res.items.map((it) => ({
          ...it,
          selected: true,
          multiplier: 1,
          multiplierInput: '1',
        }))
      );
    } catch (err: any) {
      setAiError(err?.message || 'AI推定に失敗しました');
    } finally {
      setAiLoading(false);
    }
  };

  const handleConfirmAiItems = () => {
    if (submittingRef.current) return;
    const chosen = aiResults.filter((it) => it.selected);
    if (chosen.length === 0) return;
    submittingRef.current = true;

    const now = Date.now();
    const itemsToAdd: MealLogItem[] = chosen.map((it, idx) => {
      const mult = Math.max(0.01, Math.min(999, round2(it.multiplier > 0 ? it.multiplier : 1)));
      const kcal = Math.round(it.calories * mult);
      const p = round1(it.proteinG * mult);
      const f = round1(it.fatG * mult);
      const c = round1(it.carbsG * mult);
      const salt = round2(it.saltG * mult);
      const fiber = it.fiberG !== undefined ? round1(it.fiberG * mult) : undefined;
      const unit: MealUnitNutrition = {
        calories: Math.round(it.calories),
        proteinG: round1(it.proteinG),
        fatG: round1(it.fatG),
        carbsG: round1(it.carbsG),
        saltG: round2(it.saltG),
        fiberG: it.fiberG !== undefined ? round1(it.fiberG) : undefined,
      };

      if (aiSaveToMyFood) {
        onUpsertFoodMaster({
          id: `food-${now}-${idx}`,
          name: it.name,
          defaultCategory: category,
          ...unit,
          usageCount: 1,
          lastUsedAt: new Date().toISOString(),
        });
      }

      return {
        id: `meal-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        date: dateKey,
        category,
        name: it.name,
        servings: mult,
        calories: kcal,
        proteinG: p,
        fatG: f,
        carbsG: c,
        saltG: salt,
        fiberG: fiber,
        unitNutrition: unit,
        loggedAt: new Date().toISOString(),
        isSyncedWithHealth: false,
        note: it.amountLabel,
        source: aiImageBase64 ? 'ai_image' : 'ai_text',
      };
    });

    onAddItems(itemsToAdd);
    onClose();
  };

  // マイフード追加（overrideMultiplier 指定時はその倍率、未指定時は展開中のカスタム倍率を使用）
  const handleAddFromFoodMaster = (fm: FoodMasterItem, overrideMultiplier?: number) => {
    if (submittingRef.current) return;
    submittingRef.current = true;

    const rawMult =
      overrideMultiplier !== undefined
        ? overrideMultiplier
        : (() => {
            const parsed = parseFloat(myFoodMultiplierInput);
            return Number.isFinite(parsed) && parsed > 0 ? parsed : myFoodMultiplier;
          })();
    const mult = Math.max(0.01, Math.min(999, round2(rawMult > 0 ? rawMult : 1)));
    const now = Date.now();

    if (fm.isMealSet && fm.items && fm.items.length > 0) {
      const expanded: MealLogItem[] = fm.items.map((sub, idx) => ({
        id: `meal-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        date: dateKey,
        category,
        name: sub.name,
        servings: mult,
        calories: Math.round(sub.calories * mult),
        proteinG: round1(sub.proteinG * mult),
        fatG: round1(sub.fatG * mult),
        carbsG: round1(sub.carbsG * mult),
        saltG: round2(sub.saltG * mult),
        fiberG: sub.fiberG !== undefined ? round1(sub.fiberG * mult) : undefined,
        unitNutrition: {
          calories: sub.calories,
          proteinG: sub.proteinG,
          fatG: sub.fatG,
          carbsG: sub.carbsG,
          saltG: sub.saltG,
          fiberG: sub.fiberG,
        },
        loggedAt: new Date().toISOString(),
        isSyncedWithHealth: false,
        note: `セット: ${fm.name}`,
        source: 'myfood',
      }));
      onAddItems(expanded);
    } else {
      onAddItems([
        {
          id: `meal-${now}-${Math.random().toString(36).slice(2, 6)}`,
          date: dateKey,
          category,
          name: fm.name,
          brand: fm.brand,
          servings: mult,
          calories: Math.round(fm.calories * mult),
          proteinG: round1(fm.proteinG * mult),
          fatG: round1(fm.fatG * mult),
          carbsG: round1(fm.carbsG * mult),
          saltG: round2(fm.saltG * mult),
          fiberG: fm.fiberG !== undefined ? round1(fm.fiberG * mult) : undefined,
          unitNutrition: {
            calories: fm.calories,
            proteinG: fm.proteinG,
            fatG: fm.fatG,
            carbsG: fm.carbsG,
            saltG: fm.saltG,
            fiberG: fm.fiberG,
          },
          loggedAt: new Date().toISOString(),
          isSyncedWithHealth: false,
          note: fm.amountLabel,
          source: 'myfood',
        },
      ]);
    }
    onRecordFoodMasterUsage(fm.id);
    onClose();
  };

  // 過去日の食事履歴を日付×区分でグルーピング（現在表示中の日付以外）
  const pastMealGroups = useMemo(() => {
    const map = new Map<string, { date: string; category: MealCategory; items: MealLogItem[] }>();
    allMealLogs
      .filter((l) => l.date !== dateKey)
      .forEach((l) => {
        const key = `${l.date}__${l.category}`;
        if (!map.has(key)) {
          map.set(key, { date: l.date, category: l.category, items: [] });
        }
        map.get(key)!.items.push(l);
      });
    return Array.from(map.values())
      .sort((a, b) => {
        const catDiff = (a.category === category ? 0 : 1) - (b.category === category ? 0 : 1);
        if (catDiff !== 0) return catDiff;
        return b.date.localeCompare(a.date);
      })
      .slice(0, 12);
  }, [allMealLogs, dateKey, category]);

  const handleCopyGroup = (items: MealLogItem[]) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    const now = Date.now();
    const copied: MealLogItem[] = items.map((src, idx) => ({
      ...src,
      id: `meal-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      date: dateKey,
      category,
      loggedAt: new Date().toISOString(),
      isSyncedWithHealth: false,
      source: 'copy',
    }));
    onAddItems(copied);
    onClose();
  };

  // Web検索パネルを開く（検索欄のクエリや既存DBアイテムから自動補完）
  const openWebSearchPanel = (opts?: { brand?: string; product?: string; refreshId?: string }) => {
    setEditingFoodMaster(null);
    setIsBulkImportOpen(false);
    setIsWebSearchOpen(true);
    setWebError('');
    setWebFallbackNotice('');
    setWebResults([]);
    setWebSources([]);
    setWebRefreshingFoodId(opts?.refreshId || null);

    if (opts?.brand !== undefined || opts?.product !== undefined) {
      setWebBrand(opts.brand || '');
      setWebProduct(opts.product || '');
      return;
    }

    const q = foodSearch.trim();
    if (q) {
      const tokens = q.split(/[\s　]+/).filter(Boolean);
      if (tokens.length >= 2) {
        setWebBrand(tokens[0]);
        setWebProduct(tokens.slice(1).join(' '));
      } else {
        setWebBrand(selectedBrandFilter !== 'all' ? selectedBrandFilter : '');
        setWebProduct(q);
      }
    } else if (selectedBrandFilter !== 'all') {
      setWebBrand(selectedBrandFilter);
      setWebProduct('');
    }
  };

  // Web公式栄養検索の実行
  const handleRunWebSearch = async (overrideBrand?: string, overrideProduct?: string) => {
    const b = (overrideBrand !== undefined ? overrideBrand : webBrand).trim();
    const p = (overrideProduct !== undefined ? overrideProduct : webProduct).trim();
    if (!b && !p) {
      setWebError('店名・メーカー名または商品名を入力してください');
      return;
    }
    setWebError('');
    setWebFallbackNotice('');
    setWebLoading(true);
    try {
      const res = await searchWebNutritionWithAI({
        storeOrBrand: b,
        productName: p,
        localApiKey: localGeminiApiKey,
        gasUrl,
        model: geminiModel,
      });
      setWebUsedSearch(res.usedWebSearch);
      setWebSources(res.groundingSources);
      setWebFallbackNotice(res.fallbackNotice || '');
      setWebResults(
        res.items.map((it, idx) => ({
          ...it,
          selected: idx === 0 || res.items.length === 1,
          multiplier: 1,
          multiplierInput: '1',
        }))
      );

      // 案1: 初回検索された店名であれば、裏側で定番メニューを一括取得してDBへ自動追加
      const detectedBrand = b || (res.items[0]?.brand || '').trim();
      if (autoImportStoreMenu && detectedBrand && !webRefreshingFoodId) {
        onTriggerAutoImportStore(detectedBrand);
      }
    } catch (err: any) {
      setWebError(err?.message || 'Web栄養検索に失敗しました');
    } finally {
      setWebLoading(false);
    }
  };

  // 案3: 一括取り込みパネルを開く
  const openBulkImportPanel = (defaultMode: 'url' | 'file' | 'text' | 'store' = 'url') => {
    setEditingFoodMaster(null);
    setIsWebSearchOpen(false);
    setIsBulkImportOpen(true);
    setBulkMode(defaultMode);
    setBulkError('');
    setBulkNotice('');
    setBulkResults([]);
    setBulkSources([]);
    if (selectedBrandFilter !== 'all' && !bulkBrand) {
      setBulkBrand(selectedBrandFilter);
    }
  };

  const handleSelectBulkFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBulkError('');
    try {
      const { base64, mimeType } = await readFileAsBase64(file);
      setBulkFileBase64(base64);
      setBulkFileMimeType(mimeType);
      setBulkFileName(`${file.name} (${Math.round(file.size / 1024)}KB)`);
    } catch (err: any) {
      setBulkError(err?.message || 'ファイルの読み込みに失敗しました');
      setBulkFileBase64('');
      setBulkFileName('');
    }
  };

  const handleRunBulkImport = async () => {
    setBulkError('');
    setBulkNotice('');
    setBulkLoading(true);
    try {
      const res = await importNutritionBulkFromSource({
        mode: bulkMode,
        brand: bulkBrand,
        categoryHint: bulkCategoryHint,
        url: bulkUrl,
        fileBase64: bulkFileBase64,
        fileMimeType: bulkFileMimeType,
        rawText: bulkRawText,
        localApiKey: localGeminiApiKey,
        gasUrl,
        model: geminiModel,
      });
      setBulkSources(res.groundingSources || []);
      setBulkNotice(
        res.fallbackNotice ||
          (res.fetchMode === 'pdf_url'
            ? '公式PDFを直接読み取りました'
            : res.fetchMode === 'html_url'
            ? '公式ページの栄養成分表を直接読み取りました'
            : res.fetchMode === 'file'
            ? 'アップロードしたPDF/画像から読み取りました'
            : res.fetchMode === 'text'
            ? '貼り付けた表テキストから抽出しました'
            : 'Web公開情報から定番メニューを取得しました')
      );
      setBulkResults(res.items.map((it) => ({ ...it, selected: true })));
    } catch (err: any) {
      setBulkError(err?.message || '一括取り込みに失敗しました');
    } finally {
      setBulkLoading(false);
    }
  };

  const handleCommitBulkImport = () => {
    const chosen = bulkResults.filter((it) => it.selected);
    if (chosen.length === 0) return;

    const now = Date.now();
    const nowIso = new Date().toISOString();
    const fallbackBrand = bulkBrand.trim() || undefined;
    const defaultSourceUrl = bulkSources[0]?.uri || (bulkMode === 'url' ? bulkUrl.trim() : undefined);
    const defaultSourceTitle =
      bulkSources[0]?.title || (fallbackBrand ? `${fallbackBrand} 公式栄養成分` : undefined);

    const batchItems: FoodMasterItem[] = chosen.map((it, idx) => ({
      id: `food-bulk-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      name: (it.name || '食品').trim(),
      brand: (it.brand || fallbackBrand || '').trim() || undefined,
      amountLabel: it.amountLabel,
      sourceUrl: it.sourceUrl || defaultSourceUrl,
      sourceTitle: it.sourceTitle || defaultSourceTitle,
      isWebVerified: true,
      defaultCategory: category,
      calories: Math.round(it.calories),
      proteinG: round1(it.proteinG),
      fatG: round1(it.fatG),
      carbsG: round1(it.carbsG),
      saltG: round2(it.saltG),
      fiberG: it.fiberG !== undefined ? round1(it.fiberG) : undefined,
      usageCount: 0,
      updatedAt: nowIso,
    }));

    onUpsertFoodMastersBatch(batchItems);
    const importedBrand = batchItems[0]?.brand;
    setIsBulkImportOpen(false);
    setBulkResults([]);
    setBulkNotice('');
    setBulkError('');
    if (importedBrand) {
      setSelectedBrandFilter(importedBrand);
    }
  };

  // 既存DBアイテムの最新情報をWeb再検索
  const handleRefreshFoodMasterFromWeb = (fm: FoodMasterItem) => {
    openWebSearchPanel({
      brand: fm.brand || '',
      product: fm.name,
      refreshId: fm.id,
    });
    handleRunWebSearch(fm.brand || '', fm.name);
  };

  // Web検索結果の確定（DB保存 ＋ 任意で当日の食事ログに追加）
  const handleCommitWebResults = (alsoLogToMeal: boolean) => {
    if (submittingRef.current) return;
    const chosen = webResults.filter((it) => it.selected);
    if (chosen.length === 0) return;

    if (alsoLogToMeal) {
      submittingRef.current = true;
    }

    const now = Date.now();
    const nowIso = new Date().toISOString();
    const normKey = (s?: string) => (s || '').trim().replace(/[\s　]+/g, '').toLowerCase();

    const mealItemsToAdd: MealLogItem[] = [];

    chosen.forEach((it, idx) => {
      const mult = Math.max(0.01, Math.min(999, round2(it.multiplier > 0 ? it.multiplier : 1)));
      const cleanBrand = (it.brand || webBrand).trim() || undefined;
      const cleanName = (it.name || webProduct || '食品').trim();
      const unit: MealUnitNutrition = {
        calories: Math.round(it.calories),
        proteinG: round1(it.proteinG),
        fatG: round1(it.fatG),
        carbsG: round1(it.carbsG),
        saltG: round2(it.saltG),
        fiberG: it.fiberG !== undefined ? round1(it.fiberG) : undefined,
      };

      if (webSaveToDb || !alsoLogToMeal) {
        // 再検索対象ID、または同一ブランド＋商品名の既存DBがあれば上書き更新して重複登録を防ぐ
        const existingMatch =
          (webRefreshingFoodId && idx === 0
            ? foodMasters.find((f) => f.id === webRefreshingFoodId)
            : undefined) ||
          foodMasters.find(
            (f) =>
              !f.isMealSet &&
              normKey(f.name) === normKey(cleanName) &&
              normKey(f.brand) === normKey(cleanBrand)
          );

        onUpsertFoodMaster({
          id: existingMatch ? existingMatch.id : `food-web-${now}-${idx}`,
          name: cleanName,
          brand: cleanBrand,
          amountLabel: it.amountLabel,
          sourceUrl: it.sourceUrl || webSources[0]?.uri,
          sourceTitle: it.sourceTitle || webSources[0]?.title,
          isWebVerified: webUsedSearch,
          defaultCategory: existingMatch?.defaultCategory || category,
          ...unit,
          usageCount: (existingMatch?.usageCount || 0) + (alsoLogToMeal ? 1 : 0),
          lastUsedAt: nowIso,
          updatedAt: nowIso,
        });
      }

      if (alsoLogToMeal) {
        mealItemsToAdd.push({
          id: `meal-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          date: dateKey,
          category,
          name: cleanName,
          brand: cleanBrand,
          servings: mult,
          calories: Math.round(unit.calories * mult),
          proteinG: round1(unit.proteinG * mult),
          fatG: round1(unit.fatG * mult),
          carbsG: round1(unit.carbsG * mult),
          saltG: round2(unit.saltG * mult),
          fiberG: unit.fiberG !== undefined ? round1(unit.fiberG * mult) : undefined,
          unitNutrition: unit,
          loggedAt: nowIso,
          isSyncedWithHealth: false,
          note: it.amountLabel,
          source: 'web_search',
        });
      }
    });

    if (alsoLogToMeal && mealItemsToAdd.length > 0) {
      onAddItems(mealItemsToAdd);
      onClose();
      return;
    }

    // DBに保存のみの場合は検索パネルを閉じてDB一覧へ戻る
    setIsWebSearchOpen(false);
    setWebResults([]);
    setWebRefreshingFoodId(null);
    if (chosen[0]?.brand) {
      setSelectedBrandFilter(chosen[0].brand);
    }
  };

  // 食品DB 個別編集 / 新規作成フォームを開く
  const openFoodMasterEditor = (fm?: FoodMasterItem) => {
    setIsWebSearchOpen(false);
    setIsBulkImportOpen(false);
    setFoodEditorError('');
    setFoodEditorNotice('');
    if (fm) {
      setEditingFoodMaster({
        id: fm.id,
        isNew: false,
        isMealSet: Boolean(fm.isMealSet),
        isWebVerified: fm.isWebVerified,
        usageCount: fm.usageCount || 0,
        lastUsedAt: fm.lastUsedAt,
        sourceTitle: fm.sourceTitle,
        name: fm.name || '',
        brand: fm.brand || '',
        amountLabel: fm.amountLabel || '',
        defaultCategory: fm.defaultCategory || category,
        calories: String(fm.calories ?? 0),
        proteinG: String(fm.proteinG ?? 0),
        fatG: String(fm.fatG ?? 0),
        carbsG: String(fm.carbsG ?? 0),
        saltG: String(fm.saltG ?? 0),
        fiberG: fm.fiberG !== undefined ? String(fm.fiberG) : '',
        sourceUrl: fm.sourceUrl || '',
        items: fm.items ? fm.items.map((sub) => ({ ...sub })) : [],
      });
    } else {
      setEditingFoodMaster({
        id: `food-custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        isNew: true,
        isMealSet: false,
        usageCount: 0,
        name: foodSearch.trim(),
        brand: selectedBrandFilter !== 'all' ? selectedBrandFilter : '',
        amountLabel: '1食',
        defaultCategory: category,
        calories: '',
        proteinG: '',
        fatG: '',
        carbsG: '',
        saltG: '',
        fiberG: '',
        sourceUrl: '',
        items: [],
      });
    }
    window.setTimeout(() => {
      foodEditorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleSaveFoodMasterEditor = () => {
    if (!editingFoodMaster) return;
    const trimmedName = editingFoodMaster.name.trim();
    if (!trimmedName) {
      setFoodEditorError('食品名を入力してください');
      return;
    }

    let finalCalories: number;
    let finalProtein: number;
    let finalFat: number;
    let finalCarbs: number;
    let finalSalt: number;
    let finalFiber: number | undefined;
    let finalItems: FoodSetSubItem[] | undefined;

    if (editingFoodMaster.isMealSet && editingFoodMaster.items.length > 0) {
      finalItems = editingFoodMaster.items
        .filter((s) => s.name.trim())
        .map((s) => ({
          name: s.name.trim(),
          calories: Math.max(0, Math.round(Number(s.calories) || 0)),
          proteinG: round1(Math.max(0, Number(s.proteinG) || 0)),
          fatG: round1(Math.max(0, Number(s.fatG) || 0)),
          carbsG: round1(Math.max(0, Number(s.carbsG) || 0)),
          saltG: round2(Math.max(0, Number(s.saltG) || 0)),
          fiberG: s.fiberG !== undefined ? round1(Math.max(0, Number(s.fiberG) || 0)) : undefined,
        }));
      finalCalories = Math.round(finalItems.reduce((a, b) => a + b.calories, 0));
      finalProtein = round1(finalItems.reduce((a, b) => a + b.proteinG, 0));
      finalFat = round1(finalItems.reduce((a, b) => a + b.fatG, 0));
      finalCarbs = round1(finalItems.reduce((a, b) => a + b.carbsG, 0));
      finalSalt = round2(finalItems.reduce((a, b) => a + b.saltG, 0));
      finalFiber = round1(finalItems.reduce((a, b) => a + (b.fiberG || 0), 0));
    } else {
      finalProtein = round1(Math.max(0, parseFloat(editingFoodMaster.proteinG) || 0));
      finalFat = round1(Math.max(0, parseFloat(editingFoodMaster.fatG) || 0));
      finalCarbs = round1(Math.max(0, parseFloat(editingFoodMaster.carbsG) || 0));
      const parsedCal = parseFloat(editingFoodMaster.calories);
      finalCalories =
        !isNaN(parsedCal) && parsedCal >= 0
          ? Math.round(parsedCal)
          : estimateCaloriesFromPfc(finalProtein, finalFat, finalCarbs);
      finalSalt = round2(Math.max(0, parseFloat(editingFoodMaster.saltG) || 0));
      finalFiber =
        editingFoodMaster.fiberG.trim() === ''
          ? undefined
          : round1(Math.max(0, parseFloat(editingFoodMaster.fiberG) || 0));
    }

    const cleanBrand = editingFoodMaster.brand.trim() || undefined;
    const cleanUrl = editingFoodMaster.sourceUrl.trim() || undefined;
    const updatedItem: FoodMasterItem = {
      id: editingFoodMaster.id,
      name: trimmedName,
      brand: cleanBrand,
      amountLabel: editingFoodMaster.amountLabel.trim() || undefined,
      sourceUrl: cleanUrl,
      sourceTitle: editingFoodMaster.sourceTitle,
      isWebVerified: editingFoodMaster.isWebVerified,
      isMealSet: editingFoodMaster.isMealSet,
      defaultCategory: editingFoodMaster.defaultCategory,
      calories: finalCalories,
      proteinG: finalProtein,
      fatG: finalFat,
      carbsG: finalCarbs,
      saltG: finalSalt,
      fiberG: finalFiber,
      usageCount: editingFoodMaster.usageCount,
      lastUsedAt: editingFoodMaster.lastUsedAt,
      updatedAt: new Date().toISOString(),
      items: finalItems,
    };

    onUpsertFoodMaster(updatedItem);
    setEditingFoodMaster(null);
    setFoodEditorError('');
    setFoodEditorNotice(`「${trimmedName}」を食品DBに保存しました`);
    window.setTimeout(() => setFoodEditorNotice(''), 3500);
  };

  const handleResetFoodMasterEditor = () => {
    if (!editingFoodMaster) return;
    onResetFoodMasterToPreset(editingFoodMaster.id);
    setEditingFoodMaster(null);
    setFoodEditorError('');
    setFoodEditorNotice('初期値に戻しました');
    window.setTimeout(() => setFoodEditorNotice(''), 3000);
  };

  const isGeneralFoodItem = (f: FoodMasterItem) =>
    f.id.startsWith('preset-general-') || (f.brand || '').startsWith('一般・');

  const matchesFoodFilter = (f: FoodMasterItem) => {
    if (foodFilter === 'general') return !f.isMealSet && isGeneralFoodItem(f);
    if (foodFilter === 'web') return !f.isMealSet && !isGeneralFoodItem(f) && Boolean(f.isWebVerified || f.brand);
    if (foodFilter === 'myfood') return Boolean(f.isMealSet) || !isPresetFoodId(f.id);
    return true;
  };

  // DBに登録されている店名・カテゴリ一覧（現在のフィルタに連動、件数順）
  const availableBrandStats = useMemo(() => {
    const counts = new Map<string, number>();
    foodMasters.forEach((f) => {
      if (!matchesFoodFilter(f)) return;
      const b = f.brand?.trim();
      if (b) counts.set(b, (counts.get(b) || 0) + 1);
    });
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [foodMasters, foodFilter]);

  const filteredFoodMasters = useMemo(() => {
    const tokens = foodSearch
      .trim()
      .toLowerCase()
      .split(/[\s　]+/)
      .filter(Boolean);
    return foodMasters.filter((f) => {
      if (!matchesFoodFilter(f)) return false;
      if (selectedBrandFilter !== 'all' && (f.brand || '') !== selectedBrandFilter) return false;
      if (tokens.length === 0) return true;
      const haystack = `${f.brand || ''} ${f.name} ${f.amountLabel || ''}`.toLowerCase();
      return tokens.every((t) => haystack.includes(t));
    });
  }, [foodMasters, foodSearch, foodFilter, selectedBrandFilter]);

  const hasAiAvailable = Boolean(localGeminiApiKey.trim() || gasUrl.trim());

  // 「AI推定」と「食品DB」で入力中の食品名・メモを共通保持する
  const handleSharedQueryChange = (nextVal: string) => {
    setAiText(nextVal);
    setFoodSearch(nextVal);
    setVisibleFoodLimit(40);
  };

  const handleSwitchTab = (nextTab: EntryModalTab) => {
    if (nextTab === 'manual' && !name.trim() && foodSearch.trim()) {
      setName(foodSearch.trim());
    }
    setIsAddMenuOpen(false);
    setActiveTab(nextTab);
    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollTop = 0;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
      <div
        className={`bg-dark-900 border border-dark-700 w-full max-w-md rounded-3xl p-4 sm:p-5 shadow-2xl flex flex-col ${
          isEditing ? 'max-h-[90dvh]' : 'h-[84dvh] max-h-[760px]'
        }`}
      >
        {/* ヘッダー ＋ 食事区分（1行にスリム統合） */}
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-dark-800">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="font-bold text-white text-sm shrink-0">
              {isEditing ? '記録を編集' : '食事を記録'}
            </h3>
            <select
              aria-label="食事区分"
              value={category}
              onChange={(e) => setCategory(e.target.value as MealCategory)}
              className="bg-violet-500/20 border border-violet-500/40 text-violet-200 rounded-xl px-2.5 py-1 text-xs font-bold focus:outline-none focus:border-violet-400"
            >
              {(['breakfast', 'lunch', 'dinner', 'snack'] as MealCategory[]).map((cat) => (
                <option key={cat} value={cat} className="bg-dark-900 text-white">
                  {MEAL_CATEGORY_META[cat].label}
                </option>
              ))}
            </select>
            <span className="text-[10px] text-slate-500 font-mono truncate hidden sm:inline">
              {dateKey}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-xl hover:bg-dark-800 shrink-0"
            aria-label="閉じる"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 入力ルート切替タブ（新規追加時） */}
        {!isEditing && (
          <div className="grid grid-cols-4 gap-1 bg-dark-950 p-1 rounded-2xl border border-dark-800 my-2.5 shrink-0">
            <button
              type="button"
              onClick={() => handleSwitchTab('ai')}
              className={`py-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition-all ${
                activeTab === 'ai'
                  ? 'bg-violet-500/20 text-violet-300 border border-violet-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>AI推定</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchTab('myfood')}
              className={`py-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition-all ${
                activeTab === 'myfood'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Star className="w-3 h-3" />
              <span>食品DB</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchTab('copy')}
              className={`py-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition-all ${
                activeTab === 'copy'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Copy className="w-3 h-3" />
              <span>過去</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchTab('manual')}
              className={`py-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition-all ${
                activeTab === 'manual'
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Keyboard className="w-3 h-3" />
              <span>手入力</span>
            </button>
          </div>
        )}

        {/* 本文スクロール領域 */}
        <div ref={scrollAreaRef} className="overflow-y-auto flex-1 pr-0.5 space-y-3">
          {/* 1. AI推定タブ */}
          {activeTab === 'ai' && !isEditing && (
            <div className="space-y-3">
              {!hasAiAvailable && (
                <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Gemini APIキーが未設定です。「設定」タブでローカルAPIキーを入力するか、GASのスクリプトプロパティに
                    <code className="mx-1 px-1 py-0.5 rounded bg-dark-900 font-mono">GEMINI_API_KEY</code>
                    を登録してください。
                  </span>
                </div>
              )}

              <div className="relative">
                <textarea
                  rows={3}
                  aria-label="食べたもののメモ（テキスト入力）"
                  value={aiText}
                  onChange={(e) => handleSharedQueryChange(e.target.value)}
                  placeholder="食べたものを入力（例: 鶏むね肉200g、白米150g、味噌汁）"
                  className="w-full bg-dark-800 border border-dark-700 rounded-xl pl-3 pr-7 py-2 text-xs text-white focus:outline-none focus:border-violet-400 resize-none"
                />
                {aiText && (
                  <button
                    type="button"
                    onClick={() => handleSharedQueryChange('')}
                    className="absolute right-2 top-2 text-slate-400 hover:text-white p-0.5"
                    aria-label="入力をクリア"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* 写真・成分表アップロード */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-slate-300">
                    食事写真 / 栄養成分表示ラベル
                  </label>
                  {aiImagePreview && (
                    <button
                      type="button"
                      onClick={() => {
                        setAiImageBase64('');
                        setAiImagePreview('');
                      }}
                      className="text-[10px] text-red-400 hover:underline"
                    >
                      写真を削除
                    </button>
                  )}
                </div>

                {aiImagePreview ? (
                  <div className="relative rounded-2xl overflow-hidden border border-dark-700 bg-dark-950">
                    <img
                      src={aiImagePreview}
                      alt="食事プレビュー"
                      className="w-full max-h-44 object-contain"
                    />
                  </div>
                ) : (
                  <label className="flex items-center justify-center gap-2 py-3 px-4 rounded-2xl border border-dashed border-violet-500/40 bg-violet-500/10 text-violet-300 text-xs font-bold cursor-pointer hover:bg-violet-500/15 active:scale-98 transition-all">
                    <Camera className="w-4 h-4" />
                    <span>カメラで撮影 / 写真を選択</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageSelect}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              <button
                type="button"
                disabled={aiLoading || (!aiText.trim() && !aiImageBase64)}
                onClick={handleRunAiEstimate}
                className="w-full py-3 rounded-2xl bg-violet-500 hover:bg-violet-400 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-violet-500/20 active:scale-98 transition-all"
              >
                {aiLoading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>AIが栄養素を解析中...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>PFC・カロリー・塩分を自動推定</span>
                  </>
                )}
              </button>

              {aiError && (
                <div className="p-2.5 rounded-xl bg-red-500/15 border border-red-500/30 text-[11px] text-red-300">
                  {aiError}
                </div>
              )}

              {/* AI推定結果プレビュー */}
              {aiResults.length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-dark-800">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-violet-300">
                      推定結果 ({aiResults.filter((r) => r.selected).length}/{aiResults.length}品目選択)
                    </span>
                    <label className="flex items-center gap-1.5 text-[10px] text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={aiSaveToMyFood}
                        onChange={(e) => setAiSaveToMyFood(e.target.checked)}
                        className="rounded accent-violet-500"
                      />
                      <span>マイフードにも保存</span>
                    </label>
                  </div>

                  <div className="space-y-2">
                    {aiResults.map((item, idx) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-2xl border transition-all space-y-2 ${
                          item.selected
                            ? 'bg-dark-850 border-violet-500/40'
                            : 'bg-dark-950/60 border-dark-800 opacity-50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <label className="flex items-center gap-2 flex-1 cursor-pointer min-w-0">
                            <input
                              type="checkbox"
                              checked={item.selected}
                              onChange={(e) => {
                                const next = [...aiResults];
                                next[idx] = { ...next[idx], selected: e.target.checked };
                                setAiResults(next);
                              }}
                              className="accent-violet-500 shrink-0"
                            />
                            <input
                              type="text"
                              value={item.name}
                              onChange={(e) => {
                                const next = [...aiResults];
                                next[idx] = { ...next[idx], name: e.target.value };
                                setAiResults(next);
                              }}
                              className="w-full bg-transparent text-xs font-bold text-white border-b border-transparent focus:border-violet-400 focus:outline-none"
                            />
                          </label>
                          <span className="text-xs font-mono font-black text-violet-300 shrink-0">
                            {Math.round(item.calories * item.multiplier)} kcal
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-mono text-slate-300">
                          <div className="flex items-center gap-2">
                            <span className="text-emerald-300">P {round1(item.proteinG * item.multiplier)}g</span>
                            <span className="text-amber-300">F {round1(item.fatG * item.multiplier)}g</span>
                            <span className="text-cyan-300">C {round1(item.carbsG * item.multiplier)}g</span>
                            <span className="text-rose-300">塩 {round2(item.saltG * item.multiplier)}g</span>
                          </div>
                          <div className="flex items-center gap-1">
                            {[0.5, 1, 1.5, 2].map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => {
                                  const next = [...aiResults];
                                  next[idx] = { ...next[idx], multiplier: m, multiplierInput: String(m) };
                                  setAiResults(next);
                                }}
                                className={`px-1.5 py-0.5 rounded font-bold ${
                                  item.multiplier === m
                                    ? 'bg-violet-500 text-white'
                                    : 'bg-dark-800 text-slate-400'
                                }`}
                              >
                                {m}x
                              </button>
                            ))}
                            <div className="flex items-center bg-dark-800 border border-dark-700 rounded px-1 py-0.5 focus-within:border-violet-400">
                              <input
                                type="text"
                                inputMode="decimal"
                                aria-label="数量・倍率"
                                value={item.multiplierInput}
                                onFocus={(e) => e.currentTarget.select()}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  const parsed = parseFloat(raw);
                                  const next = [...aiResults];
                                  next[idx] = {
                                    ...next[idx],
                                    multiplierInput: raw,
                                    multiplier:
                                      Number.isFinite(parsed) && parsed > 0
                                        ? Math.min(999, round2(parsed))
                                        : next[idx].multiplier,
                                  };
                                  setAiResults(next);
                                }}
                                onBlur={() => {
                                  const parsed = parseFloat(item.multiplierInput);
                                  const safe =
                                    Number.isFinite(parsed) && parsed > 0
                                      ? Math.max(0.01, Math.min(999, round2(parsed)))
                                      : 1;
                                  const next = [...aiResults];
                                  next[idx] = { ...next[idx], multiplier: safe, multiplierInput: String(safe) };
                                  setAiResults(next);
                                }}
                                className="w-9 bg-transparent text-[10px] font-mono font-bold text-white text-center focus:outline-none"
                              />
                              <span className="text-[9px] text-slate-400">x</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={handleConfirmAiItems}
                    className="w-full py-3 rounded-2xl bg-brand-neon hover:bg-green-400 text-dark-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-brand-neon/20 active:scale-98"
                  >
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span>選択した品目を記録に追加</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 2. 食品DB（マイフード・定番セット）＆ Web公式栄養検索タブ */}
          {activeTab === 'myfood' && !isEditing && (
            <div className="space-y-2.5">
              {/* 1段目: 検索バー ＋ [＋登録 ▾] メニュー */}
              <div className="relative flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={foodSearch}
                    onChange={(e) => handleSharedQueryChange(e.target.value)}
                    placeholder="食品名・店名で検索..."
                    className="w-full bg-dark-800 border border-dark-700 rounded-xl pl-8 pr-7 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                  {foodSearch && (
                    <button
                      type="button"
                      onClick={() => handleSharedQueryChange('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5"
                      aria-label="検索をクリア"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setIsAddMenuOpen((prev) => !prev)}
                  className={`px-2.5 py-2 rounded-xl border text-[11px] font-bold flex items-center gap-1 shrink-0 active:scale-95 transition-all ${
                    isAddMenuOpen || isWebSearchOpen || isBulkImportOpen || editingFoodMaster?.isNew
                      ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                      : 'bg-dark-850 border-dark-700 text-slate-200 hover:border-sky-500/40'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>登録</span>
                  <ChevronDown className="w-3 h-3 opacity-70" />
                </button>

                {isAddMenuOpen && (
                  <div className="absolute right-0 top-10 z-20 w-52 rounded-2xl bg-dark-900 border border-dark-700 shadow-2xl p-1.5 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddMenuOpen(false);
                        openWebSearchPanel();
                      }}
                      className="w-full px-2.5 py-2 rounded-xl hover:bg-dark-800 text-left text-xs font-semibold text-sky-300 flex items-center gap-2"
                    >
                      <Globe className="w-3.5 h-3.5 shrink-0" />
                      <span>1品 Web公式検索</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddMenuOpen(false);
                        openBulkImportPanel('url');
                      }}
                      className="w-full px-2.5 py-2 rounded-xl hover:bg-dark-800 text-left text-xs font-semibold text-emerald-300 flex items-center gap-2"
                    >
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      <span>URL・PDF 一括取込</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddMenuOpen(false);
                        openFoodMasterEditor();
                      }}
                      className="w-full px-2.5 py-2 rounded-xl hover:bg-dark-800 text-left text-xs font-semibold text-amber-300 flex items-center gap-2"
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span>手動で新規DB登録</span>
                    </button>
                  </div>
                )}
              </div>

              {/* 食品DB操作パネル（展開時のみ表示） */}
              {foodEditorNotice && (
                <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-semibold text-emerald-300 flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>{foodEditorNotice}</span>
                </div>
              )}

              {editingFoodMaster ? (
                <div
                  ref={foodEditorRef}
                  className="p-3.5 rounded-2xl bg-dark-850 border border-amber-500/45 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-amber-300">
                      <Edit3 className="w-4 h-4" />
                      <span className="text-xs font-bold">
                        {editingFoodMaster.isNew
                          ? '食品DBに新規登録'
                          : editingFoodMaster.isMealSet
                          ? '定番セットを編集'
                          : '食品DBデータを編集'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingFoodMaster(null);
                        setFoodEditorError('');
                      }}
                      className="text-[11px] text-slate-400 hover:text-white"
                    >
                      閉じる
                    </button>
                  </div>

                  {foodEditorError && (
                    <div className="p-2 rounded-xl bg-red-500/15 border border-red-500/30 text-[11px] text-red-300">
                      {foodEditorError}
                    </div>
                  )}

                  <div className="space-y-2">
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">食品名 *</label>
                      <input
                        type="text"
                        value={editingFoodMaster.name}
                        onChange={(e) =>
                          setEditingFoodMaster({ ...editingFoodMaster, name: e.target.value })
                        }
                        placeholder="例: 白米 普通盛 / 鶏むね肉 皮なし"
                        className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2.5 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">
                          店名・カテゴリ（任意）
                        </label>
                        <input
                          type="text"
                          value={editingFoodMaster.brand}
                          onChange={(e) =>
                            setEditingFoodMaster({ ...editingFoodMaster, brand: e.target.value })
                          }
                          placeholder="例: 一般・肉類 / 吉野家"
                          className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2.5 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">
                          基準量（任意）
                        </label>
                        <input
                          type="text"
                          value={editingFoodMaster.amountLabel}
                          onChange={(e) =>
                            setEditingFoodMaster({
                              ...editingFoodMaster,
                              amountLabel: e.target.value,
                            })
                          }
                          placeholder="例: 100g / 1個 / 並盛"
                          className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2.5 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">デフォルト区分</label>
                      <div className="grid grid-cols-4 gap-1">
                        {(['breakfast', 'lunch', 'dinner', 'snack'] as MealCategory[]).map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() =>
                              setEditingFoodMaster({ ...editingFoodMaster, defaultCategory: cat })
                            }
                            className={`py-1.5 rounded-lg text-[10px] font-bold ${
                              editingFoodMaster.defaultCategory === cat
                                ? 'bg-amber-500 text-dark-950'
                                : 'bg-dark-800 text-slate-400 border border-dark-700'
                            }`}
                          >
                            {MEAL_CATEGORY_META[cat].label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {editingFoodMaster.isMealSet && editingFoodMaster.items.length > 0 ? (
                      <div className="space-y-2 pt-1">
                        <div className="text-[10px] font-bold text-violet-300">
                          セット構成品目（合計は自動再計算されます）
                        </div>
                        <div className="space-y-2 max-h-52 overflow-y-auto pr-0.5">
                          {editingFoodMaster.items.map((sub, sIdx) => (
                            <div
                              key={sIdx}
                              className="p-2 rounded-xl bg-dark-900 border border-dark-800 space-y-1.5"
                            >
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={sub.name}
                                  onChange={(e) => {
                                    const nextItems = [...editingFoodMaster.items];
                                    nextItems[sIdx] = { ...nextItems[sIdx], name: e.target.value };
                                    setEditingFoodMaster({ ...editingFoodMaster, items: nextItems });
                                  }}
                                  className="flex-1 bg-dark-800 border border-dark-700 rounded-lg px-2 py-1 text-[11px] text-white"
                                />
                                {editingFoodMaster.items.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextItems = editingFoodMaster.items.filter(
                                        (_, i) => i !== sIdx
                                      );
                                      setEditingFoodMaster({
                                        ...editingFoodMaster,
                                        items: nextItems,
                                      });
                                    }}
                                    className="p-1 text-slate-500 hover:text-red-400"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                              <div className="grid grid-cols-6 gap-1 text-center font-mono">
                                {(
                                  [
                                    { label: 'kcal', key: 'calories', step: '1', color: 'text-white' },
                                    { label: 'P', key: 'proteinG', step: '0.1', color: 'text-emerald-300' },
                                    { label: 'F', key: 'fatG', step: '0.1', color: 'text-amber-300' },
                                    { label: 'C', key: 'carbsG', step: '0.1', color: 'text-cyan-300' },
                                    { label: '塩', key: 'saltG', step: '0.01', color: 'text-rose-300' },
                                    { label: '繊', key: 'fiberG', step: '0.1', color: 'text-teal-300' },
                                  ] as const
                                ).map((fld) => (
                                  <div key={fld.key} className="bg-dark-850 rounded p-1">
                                    <div className={`text-[8px] ${fld.color}`}>{fld.label}</div>
                                    <input
                                      type="number"
                                      min="0"
                                      step={fld.step}
                                      value={sub[fld.key] ?? 0}
                                      onChange={(e) => {
                                        const val = parseFloat(e.target.value);
                                        const nextItems = [...editingFoodMaster.items];
                                        nextItems[sIdx] = {
                                          ...nextItems[sIdx],
                                          [fld.key]: isNaN(val) ? 0 : val,
                                        };
                                        setEditingFoodMaster({
                                          ...editingFoodMaster,
                                          items: nextItems,
                                        });
                                      }}
                                      className="w-full bg-transparent text-[10px] font-bold text-white text-center focus:outline-none"
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-300">
                            栄養成分（基準量あたり）
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const p = parseFloat(editingFoodMaster.proteinG) || 0;
                              const f = parseFloat(editingFoodMaster.fatG) || 0;
                              const c = parseFloat(editingFoodMaster.carbsG) || 0;
                              setEditingFoodMaster({
                                ...editingFoodMaster,
                                calories: String(estimateCaloriesFromPfc(p, f, c)),
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-dark-800 hover:bg-dark-700 border border-dark-700 text-[10px] text-amber-300 font-bold"
                          >
                            <Calculator className="w-3 h-3" />
                            <span>PFCからkcal計算</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-3 gap-1.5 font-mono">
                          <div className="bg-dark-900 rounded-xl p-1.5 border border-dark-800">
                            <label className="block text-[9px] text-slate-300 mb-0.5">
                              カロリー (kcal)
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={editingFoodMaster.calories}
                              onChange={(e) =>
                                setEditingFoodMaster({
                                  ...editingFoodMaster,
                                  calories: e.target.value,
                                })
                              }
                              placeholder="0"
                              className="w-full bg-transparent text-xs font-bold text-white focus:outline-none"
                            />
                          </div>
                          <div className="bg-dark-900 rounded-xl p-1.5 border border-dark-800">
                            <label className="block text-[9px] text-emerald-300 mb-0.5">
                              たんぱく質 (g)
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="0.1"
                              value={editingFoodMaster.proteinG}
                              onChange={(e) =>
                                setEditingFoodMaster({
                                  ...editingFoodMaster,
                                  proteinG: e.target.value,
                                })
                              }
                              placeholder="0"
                              className="w-full bg-transparent text-xs font-bold text-white focus:outline-none"
                            />
                          </div>
                          <div className="bg-dark-900 rounded-xl p-1.5 border border-dark-800">
                            <label className="block text-[9px] text-amber-300 mb-0.5">
                              脂質 (g)
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="0.1"
                              value={editingFoodMaster.fatG}
                              onChange={(e) =>
                                setEditingFoodMaster({
                                  ...editingFoodMaster,
                                  fatG: e.target.value,
                                })
                              }
                              placeholder="0"
                              className="w-full bg-transparent text-xs font-bold text-white focus:outline-none"
                            />
                          </div>
                          <div className="bg-dark-900 rounded-xl p-1.5 border border-dark-800">
                            <label className="block text-[9px] text-cyan-300 mb-0.5">
                              炭水化物 (g)
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="0.1"
                              value={editingFoodMaster.carbsG}
                              onChange={(e) =>
                                setEditingFoodMaster({
                                  ...editingFoodMaster,
                                  carbsG: e.target.value,
                                })
                              }
                              placeholder="0"
                              className="w-full bg-transparent text-xs font-bold text-white focus:outline-none"
                            />
                          </div>
                          <div className="bg-dark-900 rounded-xl p-1.5 border border-dark-800">
                            <label className="block text-[9px] text-rose-300 mb-0.5">
                              塩分 (g)
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={editingFoodMaster.saltG}
                              onChange={(e) =>
                                setEditingFoodMaster({
                                  ...editingFoodMaster,
                                  saltG: e.target.value,
                                })
                              }
                              placeholder="0"
                              className="w-full bg-transparent text-xs font-bold text-white focus:outline-none"
                            />
                          </div>
                          <div className="bg-dark-900 rounded-xl p-1.5 border border-dark-800">
                            <label className="block text-[9px] text-teal-300 mb-0.5">
                              食物繊維 (g)
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="0.1"
                              value={editingFoodMaster.fiberG}
                              onChange={(e) =>
                                setEditingFoodMaster({
                                  ...editingFoodMaster,
                                  fiberG: e.target.value,
                                })
                              }
                              placeholder="0"
                              className="w-full bg-transparent text-xs font-bold text-white focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {!editingFoodMaster.isNew && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-dark-800 text-[10px]">
                      {editingFoodMaster.sourceUrl && (
                        <a
                          href={editingFoodMaster.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2 py-1 rounded-lg bg-dark-900 border border-dark-700 text-sky-400 hover:underline inline-flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>公式ページ</span>
                        </a>
                      )}
                      {!editingFoodMaster.isMealSet &&
                        !editingFoodMaster.id.startsWith('preset-general-') &&
                        !(editingFoodMaster.brand || '').startsWith('一般・') &&
                        (editingFoodMaster.brand || editingFoodMaster.isWebVerified) && (
                          <button
                            type="button"
                            onClick={() => {
                              const target = foodMasters.find((f) => f.id === editingFoodMaster.id);
                              if (target) handleRefreshFoodMasterFromWeb(target);
                            }}
                            className="px-2 py-1 rounded-lg bg-dark-900 border border-dark-700 text-sky-300 inline-flex items-center gap-1"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Web再検索</span>
                          </button>
                        )}
                      {StorageService.isCustomizedPresetFood(editingFoodMaster.id) && (
                        <button
                          type="button"
                          onClick={handleResetFoodMasterEditor}
                          className="px-2 py-1 rounded-lg bg-dark-900 border border-dark-700 text-slate-300 inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>初期値に戻す</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteFoodMaster(editingFoodMaster.id);
                          setEditingFoodMaster(null);
                          setExpandedFoodId(null);
                        }}
                        className="ml-auto px-2 py-1 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>DBから削除</span>
                      </button>
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingFoodMaster(null);
                        setFoodEditorError('');
                      }}
                      className="px-3 py-2.5 rounded-xl bg-dark-800 text-slate-300 text-xs font-bold"
                    >
                      キャンセル
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveFoodMasterEditor}
                      className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-dark-950 text-xs font-black flex items-center justify-center gap-1 active:scale-98"
                    >
                      <Check className="w-4 h-4 stroke-[3]" />
                      <span>{editingFoodMaster.isNew ? 'DBへ新規登録' : '変更を保存'}</span>
                    </button>
                  </div>
                </div>
              ) : isWebSearchOpen ? (
                /* Web公式栄養検索パネル */
                <div className="p-3.5 rounded-2xl bg-dark-850 border border-sky-500/40 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-sky-300">
                      <Globe className="w-4 h-4" />
                      <span className="text-xs font-bold">
                        {webRefreshingFoodId
                          ? '登録商品の公式栄養を再検索'
                          : '市販品・外食チェーン 公式栄養Web検索'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsWebSearchOpen(false);
                        setWebRefreshingFoodId(null);
                      }}
                      className="text-[11px] text-slate-400 hover:text-white"
                    >
                      閉じる
                    </button>
                  </div>

                  {!hasAiAvailable && (
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[10px] text-amber-300">
                      Gemini APIキーが未設定です。「設定」タブまたはGASスクリプトプロパティへ登録してください。
                    </div>
                  )}

                  <div className="grid grid-cols-5 gap-2">
                    <div className="col-span-2">
                      <label className="block text-[10px] text-slate-400 mb-1">
                        店名・メーカー
                      </label>
                      <input
                        type="text"
                        value={webBrand}
                        onChange={(e) => setWebBrand(e.target.value)}
                        placeholder="例: 吉野家 / セブン"
                        className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2.5 py-2 text-xs text-white focus:outline-none focus:border-sky-400"
                      />
                    </div>
                    <div className="col-span-3">
                      <label className="block text-[10px] text-slate-400 mb-1">
                        商品名・メニュー名
                      </label>
                      <input
                        type="text"
                        value={webProduct}
                        onChange={(e) => setWebProduct(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleRunWebSearch();
                          }
                        }}
                        placeholder="例: 牛丼 並盛 / サラダチキン"
                        className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2.5 py-2 text-xs text-white focus:outline-none focus:border-sky-400"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={webLoading || (!webBrand.trim() && !webProduct.trim())}
                    onClick={() => handleRunWebSearch()}
                    className="w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-dark-950 font-black text-xs flex items-center justify-center gap-1.5 active:scale-98"
                  >
                    {webLoading ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>公式サイト・栄養成分表をWeb検索中...</span>
                      </>
                    ) : (
                      <>
                        <Globe className="w-3.5 h-3.5" />
                        <span>Webから公式栄養情報を取得</span>
                      </>
                    )}
                  </button>

                  {/* 案1: 初回店名検索時のバックグラウンド定番自動追加トグル */}
                  {onToggleAutoImportStoreMenu && (
                    <label className="flex items-center gap-2 text-[10px] text-slate-300 cursor-pointer px-0.5">
                      <input
                        type="checkbox"
                        checked={autoImportStoreMenu}
                        onChange={(e) => onToggleAutoImportStoreMenu(e.target.checked)}
                        className="accent-sky-400"
                      />
                      <span>未登録の店名を検索時、定番メニュー（約15〜20品）も裏側でDBに自動追加する</span>
                    </label>
                  )}

                  {webError && (
                    <div className="p-2.5 rounded-xl bg-red-500/15 border border-red-500/30 text-[11px] text-red-300">
                      {webError}
                    </div>
                  )}

                  {webFallbackNotice && (
                    <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-[10px] text-amber-300">
                      {webFallbackNotice}
                    </div>
                  )}

                  {/* Web検索結果プレビュー */}
                  {webResults.length > 0 && (
                    <div className="space-y-2.5 pt-2 border-t border-dark-800">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold flex items-center gap-1 text-sky-300">
                          {webUsedSearch ? (
                            <>
                              <Globe className="w-3 h-3" />
                              <span>Web公開情報から取得 ({webResults.length}件)</span>
                            </>
                          ) : (
                            <span>AI推定結果 ({webResults.length}件)</span>
                          )}
                        </span>
                        <label className="flex items-center gap-1.5 text-[10px] text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={webSaveToDb}
                            onChange={(e) => setWebSaveToDb(e.target.checked)}
                            className="accent-sky-400"
                          />
                          <span>食品DBに保存 (次回Web検索不要)</span>
                        </label>
                      </div>

                      <div className="space-y-2">
                        {webResults.map((item, idx) => (
                          <div
                            key={idx}
                            className={`p-2.5 rounded-xl border space-y-2 ${
                              item.selected
                                ? 'bg-dark-900 border-sky-500/40'
                                : 'bg-dark-950/60 border-dark-800 opacity-50'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={item.selected}
                                  onChange={(e) => {
                                    const next = [...webResults];
                                    next[idx] = { ...next[idx], selected: e.target.checked };
                                    setWebResults(next);
                                  }}
                                  className="accent-sky-400 shrink-0"
                                />
                                <div className="flex-1 min-w-0 space-y-1">
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={item.brand || ''}
                                      onChange={(e) => {
                                        const next = [...webResults];
                                        next[idx] = { ...next[idx], brand: e.target.value };
                                        setWebResults(next);
                                      }}
                                      placeholder="店名"
                                      className="w-24 bg-dark-800 border border-dark-700 rounded px-1.5 py-0.5 text-[10px] font-bold text-sky-300 focus:outline-none focus:border-sky-400"
                                    />
                                    <input
                                      type="text"
                                      value={item.name}
                                      onChange={(e) => {
                                        const next = [...webResults];
                                        next[idx] = { ...next[idx], name: e.target.value };
                                        setWebResults(next);
                                      }}
                                      className="flex-1 min-w-0 bg-transparent text-xs font-bold text-white border-b border-dark-700 focus:border-sky-400 focus:outline-none"
                                    />
                                  </div>
                                  {item.amountLabel && (
                                    <div className="text-[10px] text-slate-400">
                                      基準量: {item.amountLabel}
                                      {item.fiberNote ? ` · 食物繊維: ${item.fiberNote}` : ''}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* 数値確認・微修正入力 */}
                            <div className="grid grid-cols-6 gap-1 text-center font-mono">
                              {[
                                { label: 'kcal', key: 'calories' as const, color: 'text-white' },
                                { label: 'P(g)', key: 'proteinG' as const, color: 'text-emerald-300' },
                                { label: 'F(g)', key: 'fatG' as const, color: 'text-amber-300' },
                                { label: 'C(g)', key: 'carbsG' as const, color: 'text-cyan-300' },
                                { label: '塩(g)', key: 'saltG' as const, color: 'text-rose-300' },
                                { label: '繊(g)', key: 'fiberG' as const, color: 'text-teal-300' },
                              ].map((f) => (
                                <div key={f.key} className="bg-dark-850 rounded-lg p-1 border border-dark-800">
                                  <div className={`text-[9px] ${f.color}`}>{f.label}</div>
                                  <input
                                    type="number"
                                    step={f.key === 'calories' ? '1' : f.key === 'saltG' ? '0.01' : '0.1'}
                                    min="0"
                                    value={item[f.key] ?? 0}
                                    onChange={(e) => {
                                      const val = parseFloat(e.target.value);
                                      const next = [...webResults];
                                      next[idx] = {
                                        ...next[idx],
                                        [f.key]: isNaN(val) ? 0 : val,
                                      };
                                      setWebResults(next);
                                    }}
                                    className="w-full bg-transparent text-[11px] font-bold text-white text-center focus:outline-none"
                                  />
                                </div>
                              ))}
                            </div>

                            <div className="flex items-center justify-between text-[10px]">
                              <div className="truncate max-w-[180px]">
                                {item.sourceUrl && (
                                  <a
                                    href={item.sourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-sky-400 hover:underline inline-flex items-center gap-1"
                                  >
                                    <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                    <span className="truncate">{item.sourceTitle || '参照元ページ'}</span>
                                  </a>
                                )}
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {[0.5, 1, 1.5, 2].map((m) => (
                                  <button
                                    key={m}
                                    type="button"
                                    onClick={() => {
                                      const next = [...webResults];
                                      next[idx] = { ...next[idx], multiplier: m, multiplierInput: String(m) };
                                      setWebResults(next);
                                    }}
                                    className={`px-1.5 py-0.5 rounded font-mono font-bold ${
                                      item.multiplier === m
                                        ? 'bg-sky-500 text-dark-950'
                                        : 'bg-dark-800 text-slate-400'
                                    }`}
                                  >
                                    {m}x
                                  </button>
                                ))}
                                <div className="flex items-center bg-dark-800 border border-dark-700 rounded px-1 py-0.5 focus-within:border-sky-400">
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    aria-label="数量・倍率"
                                    value={item.multiplierInput}
                                    onFocus={(e) => e.currentTarget.select()}
                                    onChange={(e) => {
                                      const raw = e.target.value;
                                      const parsed = parseFloat(raw);
                                      const next = [...webResults];
                                      next[idx] = {
                                        ...next[idx],
                                        multiplierInput: raw,
                                        multiplier:
                                          Number.isFinite(parsed) && parsed > 0
                                            ? Math.min(999, round2(parsed))
                                            : next[idx].multiplier,
                                      };
                                      setWebResults(next);
                                    }}
                                    onBlur={() => {
                                      const parsed = parseFloat(item.multiplierInput);
                                      const safe =
                                        Number.isFinite(parsed) && parsed > 0
                                          ? Math.max(0.01, Math.min(999, round2(parsed)))
                                          : 1;
                                      const next = [...webResults];
                                      next[idx] = { ...next[idx], multiplier: safe, multiplierInput: String(safe) };
                                      setWebResults(next);
                                    }}
                                    className="w-9 bg-transparent text-[10px] font-mono font-bold text-white text-center focus:outline-none"
                                  />
                                  <span className="text-[9px] text-slate-400">x</span>
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      {webSources.length > 0 && (
                        <div className="text-[10px] text-slate-400 space-y-0.5 px-1">
                          <div className="font-semibold text-slate-300">参照元Webサイト:</div>
                          <div className="flex flex-wrap gap-x-2.5 gap-y-1">
                            {webSources.slice(0, 3).map((src, i) => (
                              <a
                                key={i}
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-sky-400 hover:underline inline-flex items-center gap-0.5 max-w-[160px] truncate"
                              >
                                <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                <span className="truncate">{src.title || src.uri}</span>
                              </a>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleCommitWebResults(false)}
                          className="px-3 py-2.5 rounded-xl bg-dark-800 hover:bg-dark-750 text-sky-300 border border-sky-500/30 text-[11px] font-bold flex items-center justify-center gap-1 active:scale-98"
                        >
                          <Database className="w-3.5 h-3.5" />
                          <span>DB保存のみ</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCommitWebResults(true)}
                          className="flex-1 py-2.5 rounded-xl bg-brand-neon hover:bg-green-400 text-dark-950 text-xs font-black flex items-center justify-center gap-1 shadow-lg shadow-brand-neon/20 active:scale-98"
                        >
                          <Check className="w-4 h-4 stroke-[3]" />
                          <span>{webSaveToDb ? '食事に記録 ＋ DB保存' : '食事に記録'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : isBulkImportOpen ? (
                /* 案3: 公式URL / PDF / 表テキスト / 店名 一括取り込みパネル */
                <div className="p-3.5 rounded-2xl bg-dark-850 border border-emerald-500/40 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-emerald-300">
                      <FileText className="w-4 h-4" />
                      <span className="text-xs font-bold">公式栄養一覧 一括取り込み (URL / PDF)</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsBulkImportOpen(false);
                        setBulkResults([]);
                        setBulkError('');
                      }}
                      className="text-[11px] text-slate-400 hover:text-white"
                    >
                      閉じる
                    </button>
                  </div>

                  {!hasAiAvailable && (
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[10px] text-amber-300">
                      Gemini APIキーが未設定です。「設定」タブまたはGASスクリプトプロパティへ登録してください。
                    </div>
                  )}

                  {/* 入力方式タブ */}
                  <div className="grid grid-cols-4 gap-1 bg-dark-900 p-1 rounded-xl border border-dark-800">
                    {([
                      { id: 'url', label: '公式URL', icon: Link2 },
                      { id: 'file', label: 'PDF・画像', icon: Upload },
                      { id: 'text', label: '表コピペ', icon: FileText },
                      { id: 'store', label: '店名一括', icon: Store },
                    ] as const).map((m) => {
                      const Icon = m.icon;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setBulkMode(m.id);
                            setBulkError('');
                          }}
                          className={`py-1.5 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 transition-all ${
                            bulkMode === m.id
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <Icon className="w-3 h-3 shrink-0" />
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* 共通: 店名・カテゴリ */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">
                        店名・ブランド名{bulkMode === 'store' ? '（必須）' : '（任意）'}
                      </label>
                      <input
                        type="text"
                        value={bulkBrand}
                        onChange={(e) => setBulkBrand(e.target.value)}
                        placeholder="例: 大戸屋 / サイゼリヤ"
                        className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-400 mb-1">
                        カテゴリ絞り込み（任意）
                      </label>
                      <input
                        type="text"
                        value={bulkCategoryHint}
                        onChange={(e) => setBulkCategoryHint(e.target.value)}
                        placeholder="例: 定食 / 期間限定"
                        className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                  </div>

                  {bulkMode === 'url' && (
                    <div className="space-y-1">
                      <label className="block text-[10px] text-slate-400">
                        公式栄養成分ページ または 公式PDFのURL
                      </label>
                      <input
                        type="url"
                        value={bulkUrl}
                        onChange={(e) => setBulkUrl(e.target.value)}
                        placeholder="https://example.co.jp/nutrition.pdf"
                        className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2.5 py-2 text-xs text-white font-mono focus:outline-none focus:border-emerald-400"
                      />
                      <p className="text-[10px] text-slate-500">
                        GASサーバー経由で公式ページ・PDFを直接取得し、掲載メニューをまとめて抽出します。
                      </p>
                    </div>
                  )}

                  {bulkMode === 'file' && (
                    <div className="space-y-1.5">
                      <label className="block text-[10px] text-slate-400">
                        公式栄養成分PDF または 成分表スクリーンショット（最大12MB）
                      </label>
                      <label className="w-full py-3 px-3 rounded-xl bg-dark-800 hover:bg-dark-750 border border-dashed border-emerald-500/40 text-xs text-emerald-300 font-bold flex items-center justify-center gap-2 cursor-pointer">
                        <Upload className="w-4 h-4" />
                        <span className="truncate">
                          {bulkFileName || 'PDF または 画像ファイルを選択'}
                        </span>
                        <input
                          type="file"
                          accept="application/pdf,image/*"
                          onChange={handleSelectBulkFile}
                          className="hidden"
                        />
                      </label>
                    </div>
                  )}

                  {bulkMode === 'text' && (
                    <div className="space-y-1">
                      <label className="block text-[10px] text-slate-400">
                        公式サイトの栄養成分表をコピー＆ペースト
                      </label>
                      <textarea
                        rows={4}
                        value={bulkRawText}
                        onChange={(e) => setBulkRawText(e.target.value)}
                        placeholder="メニュー名、カロリー、たんぱく質、脂質、炭水化物、食塩相当量が含まれる表テキストを貼り付け..."
                        className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                  )}

                  {bulkMode === 'store' && (
                    <p className="text-[10px] text-slate-400 leading-relaxed">
                      指定した店名の公式サイト・栄養成分表をWeb検索し、定番メニュー15〜22品をまとめて抽出します（季節メニューの追加取り込みにも使えます）。
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={
                      bulkLoading ||
                      (bulkMode === 'url' && !bulkUrl.trim()) ||
                      (bulkMode === 'file' && !bulkFileBase64) ||
                      (bulkMode === 'text' && !bulkRawText.trim()) ||
                      (bulkMode === 'store' && !bulkBrand.trim())
                    }
                    onClick={handleRunBulkImport}
                    className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-dark-950 font-black text-xs flex items-center justify-center gap-1.5 active:scale-98"
                  >
                    {bulkLoading ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>公式栄養データを解析・一括抽出中...</span>
                      </>
                    ) : (
                      <>
                        <Database className="w-3.5 h-3.5" />
                        <span>メニュー一覧を一括抽出する</span>
                      </>
                    )}
                  </button>

                  {bulkError && (
                    <div className="p-2.5 rounded-xl bg-red-500/15 border border-red-500/30 text-[11px] text-red-300">
                      {bulkError}
                    </div>
                  )}

                  {bulkNotice && bulkResults.length > 0 && (
                    <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[10px] text-emerald-300">
                      {bulkNotice}
                    </div>
                  )}

                  {bulkResults.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-dark-800">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-emerald-300">
                          抽出結果: {bulkResults.filter((r) => r.selected).length} / {bulkResults.length} 品選択中
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const allSelected = bulkResults.every((r) => r.selected);
                            setBulkResults(bulkResults.map((r) => ({ ...r, selected: !allSelected })));
                          }}
                          className="text-[10px] text-slate-300 hover:text-white underline"
                        >
                          {bulkResults.every((r) => r.selected) ? 'すべて解除' : 'すべて選択'}
                        </button>
                      </div>

                      <div className="max-h-60 overflow-y-auto space-y-1.5 pr-0.5">
                        {bulkResults.map((item, idx) => (
                          <label
                            key={idx}
                            className={`flex items-start gap-2 p-2 rounded-xl border cursor-pointer ${
                              item.selected
                                ? 'bg-dark-900 border-emerald-500/35'
                                : 'bg-dark-950/60 border-dark-800 opacity-50'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={item.selected}
                              onChange={(e) => {
                                const next = [...bulkResults];
                                next[idx] = { ...next[idx], selected: e.target.checked };
                                setBulkResults(next);
                              }}
                              className="accent-emerald-400 mt-0.5 shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                                {(item.brand || bulkBrand) && (
                                  <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 text-[9px] shrink-0">
                                    {item.brand || bulkBrand}
                                  </span>
                                )}
                                <span className="truncate">{item.name}</span>
                                {item.amountLabel && (
                                  <span className="text-[9px] text-slate-400 shrink-0">
                                    ({item.amountLabel})
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400 mt-0.5 flex flex-wrap gap-x-2">
                                <span className="text-white font-bold">{Math.round(item.calories)}kcal</span>
                                <span className="text-emerald-300">P {round1(item.proteinG)}</span>
                                <span className="text-amber-300">F {round1(item.fatG)}</span>
                                <span className="text-cyan-300">C {round1(item.carbsG)}</span>
                                <span className="text-rose-300">塩 {round2(item.saltG)}g</span>
                              </div>
                            </div>
                          </label>
                        ))}
                      </div>

                      <button
                        type="button"
                        disabled={bulkResults.filter((r) => r.selected).length === 0}
                        onClick={handleCommitBulkImport}
                        className="w-full py-2.5 rounded-xl bg-brand-neon hover:bg-green-400 disabled:opacity-40 text-dark-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-lg shadow-brand-neon/20 active:scale-98"
                      >
                        <Check className="w-4 h-4 stroke-[3]" />
                        <span>
                          選択した {bulkResults.filter((r) => r.selected).length} 品を食品DBへ一括登録
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              ) : null}

              {/* 2段目: カテゴリフィルタ ＋ 店舗・分類プルダウン（1行に統一） */}
              <div className="flex items-center gap-1.5">
                <div className="flex items-center gap-1 shrink-0">
                  {([
                    { id: 'all', label: 'すべて' },
                    { id: 'general', label: '一般' },
                    { id: 'web', label: '市販・外食' },
                    { id: 'myfood', label: 'マイ' },
                  ] as const).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setFoodFilter(f.id);
                        setSelectedBrandFilter('all');
                        setVisibleFoodLimit(40);
                      }}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold ${
                        foodFilter === f.id
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          : 'bg-dark-850 text-slate-400 border border-dark-800'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                {availableBrandStats.length > 0 && (
                  <select
                    aria-label="店舗・分類で絞り込み"
                    value={selectedBrandFilter}
                    onChange={(e) => {
                      setSelectedBrandFilter(e.target.value);
                      setVisibleFoodLimit(40);
                    }}
                    className="flex-1 min-w-0 bg-dark-850 border border-dark-700 rounded-lg px-2 py-1 text-[10px] text-slate-200 font-semibold focus:outline-none focus:border-sky-400 truncate"
                  >
                    <option value="all">
                      店舗・分類 ({filteredFoodMasters.length})
                    </option>
                    {availableBrandStats.map(([b, cnt]) => (
                      <option key={b} value={b}>
                        {b} ({cnt})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {filteredFoodMasters.length === 0 ? (
                <div className="py-7 px-4 text-center space-y-2.5 bg-dark-850 rounded-2xl border border-dark-800">
                  <div className="text-xs text-slate-400">
                    DB内に該当する食品がありません
                  </div>
                  {!isWebSearchOpen && !isBulkImportOpen && (
                    <div className="flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => openWebSearchPanel()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/20 text-sky-300 border border-sky-500/40 text-xs font-bold active:scale-95"
                      >
                        <Globe className="w-3.5 h-3.5" />
                        <span>
                          {foodSearch.trim() ? `「${foodSearch.trim()}」をWeb検索` : 'Web公式検索'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSwitchTab('ai')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-500/20 text-violet-300 border border-violet-500/40 text-xs font-bold active:scale-95"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>AI推定へ</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openFoodMasterEditor()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/40 text-xs font-bold active:scale-95"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>手動登録</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {filteredFoodMasters.slice(0, visibleFoodLimit).map((fm) => {
                    const isExpanded = expandedFoodId === fm.id;
                    const activeMult = isExpanded ? myFoodMultiplier : 1;
                    return (
                      <div
                        key={fm.id}
                        className={`rounded-2xl bg-dark-850 border transition-all ${
                          isExpanded ? 'border-amber-500/50 bg-dark-850/95' : 'border-dark-800 hover:border-dark-700'
                        }`}
                      >
                        <div className="px-3 py-2.5 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (isExpanded) {
                                setExpandedFoodId(null);
                              } else {
                                setExpandedFoodId(fm.id);
                                setMyFoodMultiplier(1);
                                setMyFoodMultiplierInput('1');
                              }
                            }}
                            className="flex-1 text-left min-w-0"
                          >
                            <div className="flex items-center gap-1.5">
                              {fm.isMealSet && (
                                <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 text-[9px] font-bold shrink-0">
                                  セット
                                </span>
                              )}
                              <span className="text-xs font-bold text-white truncate">{fm.name}</span>
                              {fm.amountLabel && (
                                <span className="text-[10px] text-slate-400 shrink-0">
                                  ({fm.amountLabel})
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400 mt-0.5 flex items-center flex-wrap gap-x-2">
                              {fm.brand && (
                                <span className="font-sans text-slate-400 truncate max-w-[100px]">
                                  {fm.brand} ·
                                </span>
                              )}
                              <span className="text-slate-100 font-bold">
                                {Math.round(fm.calories * activeMult)}kcal
                              </span>
                              <span className="text-emerald-300/90">P{round1(fm.proteinG * activeMult)}</span>
                              <span className="text-amber-300/90">F{round1(fm.fatG * activeMult)}</span>
                              <span className="text-cyan-300/90">C{round1(fm.carbsG * activeMult)}</span>
                            </div>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openFoodMasterEditor(fm)}
                              className="p-1.5 rounded-xl text-slate-500 hover:text-amber-300 hover:bg-dark-800"
                              title="編集・詳細・削除"
                              aria-label="編集"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleAddFromFoodMaster(fm, isExpanded ? undefined : 1)
                              }
                              className="p-2 rounded-xl bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 active:scale-95"
                              title={isExpanded ? `×${myFoodMultiplier}で追加` : '1xで即追加'}
                              aria-label="追加"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* 行タップで展開する数量・詳細ドロワー */}
                        {isExpanded && (
                          <div className="px-3 pb-2.5 pt-2 border-t border-dark-800/80 space-y-2">
                            <div className="flex items-center justify-between gap-1.5">
                              <div className="flex items-center gap-1">
                                {[0.5, 1, 1.5, 2].map((m) => (
                                  <button
                                    key={m}
                                    type="button"
                                    onClick={() => {
                                      setMyFoodMultiplier(m);
                                      setMyFoodMultiplierInput(String(m));
                                    }}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold ${
                                      myFoodMultiplier === m
                                        ? 'bg-amber-500 text-dark-950'
                                        : 'bg-dark-900 text-slate-400 border border-dark-800'
                                    }`}
                                  >
                                    {m}x
                                  </button>
                                ))}
                                <div className="flex items-center bg-dark-900 border border-amber-500/40 rounded-lg px-1.5 py-0.5 focus-within:border-amber-400">
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    aria-label="任意の数量・倍率"
                                    value={myFoodMultiplierInput}
                                    onFocus={(e) => e.currentTarget.select()}
                                    onChange={(e) => {
                                      const raw = e.target.value;
                                      setMyFoodMultiplierInput(raw);
                                      const parsed = parseFloat(raw);
                                      if (Number.isFinite(parsed) && parsed > 0) {
                                        setMyFoodMultiplier(Math.min(999, round2(parsed)));
                                      }
                                    }}
                                    onBlur={() => {
                                      const parsed = parseFloat(myFoodMultiplierInput);
                                      const safe =
                                        Number.isFinite(parsed) && parsed > 0
                                          ? Math.max(0.01, Math.min(999, round2(parsed)))
                                          : 1;
                                      setMyFoodMultiplier(safe);
                                      setMyFoodMultiplierInput(String(safe));
                                    }}
                                    className="w-10 bg-transparent text-[11px] font-mono font-bold text-amber-200 text-center focus:outline-none"
                                  />
                                  <span className="text-[10px] font-mono text-slate-400">x</span>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleAddFromFoodMaster(fm)}
                                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-dark-950 text-[11px] font-black active:scale-95 shrink-0"
                              >
                                追加
                              </button>
                            </div>
                            <div className="text-[10px] font-mono text-slate-400 flex items-center gap-2.5">
                              <span className="text-rose-300/90">
                                塩分 {round2(fm.saltG * myFoodMultiplier)}g
                              </span>
                              {fm.fiberG !== undefined && fm.fiberG > 0 && (
                                <span className="text-teal-300/90">
                                  食物繊維 {round1(fm.fiberG * myFoodMultiplier)}g
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {filteredFoodMasters.length > visibleFoodLimit && (
                    <button
                      type="button"
                      onClick={() => setVisibleFoodLimit((prev) => prev + 60)}
                      className="w-full py-2.5 rounded-2xl bg-dark-850 hover:bg-dark-800 border border-dark-700 text-xs font-bold text-slate-300 active:scale-98"
                    >
                      さらに表示（残り {filteredFoodMasters.length - visibleFoodLimit} 品）
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 3. 過去コピー タブ */}
          {activeTab === 'copy' && !isEditing && (
            <div className="space-y-2.5">
              {pastMealGroups.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400 bg-dark-850 rounded-2xl border border-dark-800">
                  コピーできる過去の食事履歴がまだありません
                </div>
              ) : (
                pastMealGroups.map((grp) => {
                  const summary = summarizeMealItems(grp.items);
                  return (
                    <div
                      key={`${grp.date}-${grp.category}`}
                      className="p-3 rounded-2xl bg-dark-850 border border-dark-800 space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white font-mono">{grp.date}</span>
                          <span className="px-1.5 py-0.5 rounded bg-dark-800 text-slate-300 text-[10px] font-bold">
                            {MEAL_CATEGORY_META[grp.category].label}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyGroup(grp.items)}
                          className="px-2.5 py-1 rounded-xl bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 text-[11px] font-bold flex items-center gap-1 active:scale-95"
                        >
                          <Copy className="w-3 h-3" />
                          <span>丸ごとコピー</span>
                        </button>
                      </div>
                      <div className="text-[11px] text-slate-300 truncate">
                        {grp.items.map((i) => i.name).join(' / ')}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 flex gap-2">
                        <span className="text-white font-bold">{summary.calories} kcal</span>
                        <span>P {summary.proteinG}g</span>
                        <span>F {summary.fatG}g</span>
                        <span>C {summary.carbsG}g</span>
                        <span>塩 {summary.saltG}g</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* 4. 手入力 / 編集タブ */}
          {(activeTab === 'manual' || isEditing) && (
            <form onSubmit={handleSaveManual} className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    品目名
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="例: 鶏むね肉 200g"
                    className="w-full bg-dark-800 border border-dark-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                    数量・倍率
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={servings}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => handleServingsInputChange(e.target.value)}
                    onBlur={() => {
                      const parsed = parseFloat(servings);
                      const safe =
                        Number.isFinite(parsed) && parsed > 0
                          ? Math.max(0.01, Math.min(999, round2(parsed)))
                          : 1;
                      handleServingsInputChange(String(safe));
                    }}
                    placeholder="1"
                    className="w-full bg-dark-800 border border-dark-700 rounded-xl px-3 py-2 text-xs text-white font-mono text-center focus:outline-none focus:border-violet-400"
                  />
                </div>
              </div>

              <div>
                <input
                  type="text"
                  value={manualBrand}
                  onChange={(e) => setManualBrand(e.target.value)}
                  placeholder="店名・メーカー名 (任意: セブンイレブン、吉野家 等)"
                  className="w-full bg-dark-800 border border-dark-700 rounded-xl px-3 py-2 text-xs text-sky-200 focus:outline-none focus:border-sky-400"
                />
              </div>

              {!isEditing && (
                <div className="text-[10px] text-slate-400 px-0.5">
                  ※下の栄養素は「1人前（1x）」の値を入力してください（分量倍率に応じて自動計算して記録されます）
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-emerald-300 mb-1">
                    タンパク質 P (g)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={proteinG}
                    onChange={(e) => handlePfcInputChange(setProteinG, e.target.value, 'p')}
                    placeholder="0"
                    className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2.5 py-2 text-sm font-mono font-bold text-white text-center focus:outline-none focus:border-emerald-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-amber-300 mb-1">
                    脂質 F (g)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={fatG}
                    onChange={(e) => handlePfcInputChange(setFatG, e.target.value, 'f')}
                    placeholder="0"
                    className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2.5 py-2 text-sm font-mono font-bold text-white text-center focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-cyan-300 mb-1">
                    炭水化物 C (g)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={carbsG}
                    onChange={(e) => handlePfcInputChange(setCarbsG, e.target.value, 'c')}
                    placeholder="0"
                    className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2.5 py-2 text-sm font-mono font-bold text-white text-center focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-slate-300">
                    エネルギー (kcal)
                  </label>
                  <button
                    type="button"
                    onClick={handleApplyEstimatedCalories}
                    className="text-[10px] text-violet-300 hover:underline flex items-center gap-1"
                  >
                    <Calculator className="w-3 h-3" />
                    <span>PFCから自動試算 (4-9-4)</span>
                  </button>
                </div>
                <input
                  type="number"
                  min="0"
                  value={calories}
                  onChange={(e) => {
                    setCalories(e.target.value);
                    syncEditUnitField('calories', e.target.value);
                    setIsCaloriesManual(true);
                  }}
                  placeholder="PFC入力で自動計算（手修正も可）"
                  className="w-full bg-dark-800 border border-dark-700 rounded-xl px-3 py-2 text-base font-mono font-black text-white text-center focus:outline-none focus:border-violet-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-rose-300 mb-1">
                    塩分（食塩相当量 g）
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={saltG}
                    onChange={(e) => {
                      setSaltG(e.target.value);
                      syncEditUnitField('saltG', e.target.value);
                    }}
                    placeholder="0.0"
                    className="w-full bg-dark-800 border border-dark-700 rounded-xl px-3 py-2 text-sm font-mono font-bold text-white text-center focus:outline-none focus:border-rose-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-teal-300 mb-1">
                    食物繊維 (g・任意)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={fiberG}
                    onChange={(e) => {
                      setFiberG(e.target.value);
                      syncEditUnitField('fiberG', e.target.value);
                    }}
                    placeholder="未入力可"
                    className="w-full bg-dark-800 border border-dark-700 rounded-xl px-3 py-2 text-sm font-mono font-bold text-white text-center focus:outline-none focus:border-teal-400"
                  />
                </div>
              </div>

              {!isEditing && (() => {
                const servNum = Math.max(0.01, Math.min(999, round2(parseFloat(servings) || 1)));
                if (servNum === 1) return null;
                const pNum = parseFloat(proteinG) || 0;
                const fNum = parseFloat(fatG) || 0;
                const cNum = parseFloat(carbsG) || 0;
                const baseKcal =
                  calories.trim() !== '' && !isNaN(parseFloat(calories))
                    ? parseFloat(calories)
                    : estimateCaloriesFromPfc(pNum, fNum, cNum);
                const sNum = parseFloat(saltG) || 0;
                return (
                  <div className="p-2.5 rounded-xl bg-violet-500/15 border border-violet-500/30 text-[11px] font-mono text-violet-200 flex items-center justify-between">
                    <span>数量 ×{servNum} 記録値:</span>
                    <span className="font-bold">
                      {Math.round(baseKcal * servNum)}kcal · P{round1(pNum * servNum)} F{round1(fNum * servNum)} C{round1(cNum * servNum)} 塩{round2(sNum * servNum)}g
                    </span>
                  </div>
                );
              })()}

              <div>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="メモ (任意: コンビニ商品名・分量補足など)"
                  className="w-full bg-dark-800 border border-dark-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-400"
                />
              </div>

              {!isEditing && (
                <label className="flex items-center gap-2 text-xs text-slate-300 px-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveAsMyFood}
                    onChange={(e) => setSaveAsMyFood(e.target.checked)}
                    className="accent-amber-400"
                  />
                  <span>この食品を「マイフード」にも登録する（1人前基準）</span>
                </label>
              )}

              {isEditing && editingItem && (onRegisterItemAsMyFood || onDeleteItem) && (
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-dark-800">
                  {onRegisterItemAsMyFood && (
                    <button
                      type="button"
                      onClick={() => onRegisterItemAsMyFood(editingItem)}
                      className="px-3 py-2 rounded-xl bg-dark-850 hover:bg-dark-800 border border-dark-700 text-amber-300 text-[11px] font-bold flex items-center gap-1.5"
                    >
                      <Star className="w-3.5 h-3.5" />
                      <span>マイフード登録</span>
                    </button>
                  )}
                  {onDeleteItem && (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteItem(editingItem.id);
                        onClose();
                      }}
                      className="ml-auto px-3 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 text-[11px] font-bold flex items-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>この記録を削除</span>
                    </button>
                  )}
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 py-3 rounded-2xl bg-dark-800 text-slate-300 text-xs font-bold"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  className="flex-1 py-3 rounded-2xl bg-violet-500 hover:bg-violet-400 text-white text-xs font-black shadow-lg shadow-violet-500/25 flex items-center justify-center gap-1"
                >
                  <Check className="w-4 h-4 stroke-[2.5]" />
                  <span>{isEditing ? '更新する' : '記録を追加'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
