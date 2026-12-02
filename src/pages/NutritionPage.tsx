import React, { useState, useMemo } from 'react';
import {
  Utensils,
  ChevronLeft,
  ChevronRight,
  Plus,
  Sparkles,
  Copy,
  Star,
  Trash2,
  TrendingUp,
  Sliders,
  Smartphone,
  Check,
  AlertTriangle,
  Flame,
  BookmarkPlus,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  ActivityLevel,
  BodyMetricLog,
  BmrFormula,
  CardioLog,
  FoodMasterItem,
  Gender,
  MealCategory,
  MealLogItem,
  NutritionGoalConfig,
  NutritionGoalMode,
  PfcTargetMode,
  UserProfile,
  WeightReferenceMode,
  WorkoutSession,
} from '../types';
import {
  ACTIVITY_LEVEL_META,
  calculateDailyExerciseCalories,
  calculateDailyNutritionTargets,
  getLocalDateKey,
  MEAL_CATEGORY_META,
  round1,
  round2,
  scaleMealItemByServings,
  shiftDateKey,
  summarizeMealItems,
  WEEKLY_PACE_PRESETS,
} from '../services/nutritionCalculator';
import { EntryModalTab, MealEntryModal } from '../components/MealEntryModal';
import { HealthSyncService } from '../services/healthSync';

type SubTab = 'log' | 'trends' | 'goal';
type TrendAggMode = 'daily' | 'weekly' | 'monthly';
type TrendPeriod = '14d' | '1m' | '3m';

export interface AutoImportToastState {
  status: 'loading' | 'done' | 'error';
  brand: string;
  count?: number;
  message: string;
}

interface NutritionPageProps {
  mealLogs: MealLogItem[];
  foodMasters: FoodMasterItem[];
  nutritionGoal: NutritionGoalConfig;
  userProfile: UserProfile;
  bodyMetrics: BodyMetricLog[];
  workoutSessions: WorkoutSession[];
  cardioLogs: CardioLog[];
  localGeminiApiKey: string;
  gasUrl: string;
  geminiModel?: string;
  autoImportStoreMenu?: boolean;
  autoImportToast?: AutoImportToastState | null;
  onDismissAutoImportToast?: () => void;
  onToggleAutoImportStoreMenu?: (enabled: boolean) => void;
  nutritionShortcutName?: string;
  hapticsEnabled?: boolean;
  onAddMealItems: (items: MealLogItem[]) => void;
  onUpdateMealItem: (item: MealLogItem) => void;
  onDeleteMealItem: (itemId: string) => void;
  onMarkMealHealthSynced: (itemIds: string[]) => void;
  onUpsertFoodMaster: (item: FoodMasterItem) => void;
  onUpsertFoodMastersBatch: (items: FoodMasterItem[]) => void;
  onTriggerAutoImportStore: (brand: string) => void;
  onDeleteFoodMaster: (id: string) => void;
  onResetFoodMasterToPreset: (id: string) => void;
  onRecordFoodMasterUsage: (id: string) => void;
  onSaveNutritionGoal: (goal: NutritionGoalConfig) => void;
  onSaveUserProfile: (profile: UserProfile) => void;
}

function formatDateLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('ja-JP', {
    month: 'short',
    day: 'numeric',
    weekday: 'short',
  });
}

function getMondayKey(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const day = dt.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diff);
  return getLocalDateKey(dt);
}

interface DailyNutritionPoint {
  key: string;
  label: string;
  calories: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  saltG: number;
  fiberG: number;
  daysCount: number;
}

const SimpleNutritionLineChart: React.FC<{
  title: string;
  unit: string;
  colorHex: string;
  targetValue: number;
  targetLabel: string;
  points: DailyNutritionPoint[];
  valueGetter: (p: DailyNutritionPoint) => number;
}> = ({ title, unit, colorHex, targetValue, targetLabel, points, valueGetter }) => {
  if (points.length === 0) {
    return (
      <div className="py-10 text-center text-xs text-slate-400 bg-dark-900/50 rounded-2xl border border-dark-800">
        この期間の食事記録がありません
      </div>
    );
  }

  const values = points.map(valueGetter);
  const maxVal = Math.max(targetValue * 1.15, ...values, 10);
  const minVal = 0;

  const width = 360;
  const height = 165;
  const padLeft = 40;
  const padRight = 14;
  const padTop = 16;
  const padBottom = 24;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const getX = (idx: number) =>
    points.length <= 1 ? padLeft + plotW / 2 : padLeft + (idx / (points.length - 1)) * plotW;
  const getY = (val: number) =>
    padTop + plotH - ((Math.max(minVal, val) - minVal) / (maxVal - minVal || 1)) * plotH;

  const targetY = getY(targetValue);
  const coords = points.map((p, i) => ({ x: getX(i), y: getY(valueGetter(p)) }));
  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  const avg = round1(
    values.reduce((a, b, idx) => a + b * points[idx].daysCount, 0) /
      Math.max(1, points.reduce((s, p) => s + p.daysCount, 0))
  );
  const yTicks = [0, Math.round(maxVal / 2), Math.round(maxVal)];

  return (
    <div className="bg-dark-850 border border-dark-800 rounded-3xl p-4 space-y-2">
      <div className="flex items-center justify-between px-1">
        <span className="text-xs font-bold text-white">{title}</span>
        <span className="text-[11px] font-mono text-slate-300">
          平均 <span className="font-black text-white">{avg}</span> {unit}
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
        {yTicks.map((t) => {
          const y = getY(t);
          return (
            <g key={t}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#1e293b"
                strokeWidth="1"
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 text-[9px] font-mono"
              >
                {t}
              </text>
            </g>
          );
        })}

        {/* 目標ライン */}
        <line
          x1={padLeft}
          y1={targetY}
          x2={width - padRight}
          y2={targetY}
          stroke="#f59e0b"
          strokeDasharray="4 3"
          strokeWidth="1.2"
        />
        <text
          x={width - padRight}
          y={Math.max(10, targetY - 4)}
          textAnchor="end"
          className="fill-amber-400 text-[9px] font-mono font-bold"
        >
          {targetLabel}: {targetValue}
          {unit}
        </text>

        {coords.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke={colorHex}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {coords.map((c, idx) => (
          <circle
            key={points[idx].key}
            cx={c.x}
            cy={c.y}
            r={points.length > 25 ? '2.2' : '3.2'}
            fill={colorHex}
          />
        ))}

        {/* X軸の最初・真ん中・最後 */}
        {[0, Math.floor((points.length - 1) / 2), points.length - 1]
          .filter((v, i, arr) => arr.indexOf(v) === i)
          .map((idx) => (
            <text
              key={idx}
              x={getX(idx)}
              y={height - 5}
              textAnchor={
                points.length === 1
                  ? 'middle'
                  : idx === 0
                  ? 'start'
                  : idx === points.length - 1
                  ? 'end'
                  : 'middle'
              }
              className="fill-slate-400 text-[9px] font-mono"
            >
              {points[idx].label}
            </text>
          ))}
      </svg>
    </div>
  );
};

// モバイル入力中に空文字やマイナス記号「-」・小数点入力が途中で弾かれたり毎キー送信されるのを防ぐ数値入力コンポーネント
const DraftNumberInput: React.FC<{
  value: number;
  onCommit: (val: number) => void;
  min?: number;
  max?: number;
  integer?: boolean;
  decimals?: 1 | 2;
  fallback?: number;
  ariaLabel?: string;
  className?: string;
}> = ({
  value,
  onCommit,
  min,
  max,
  integer = false,
  decimals = 1,
  fallback = 0,
  ariaLabel,
  className,
}) => {
  const [draft, setDraft] = useState<string>(() => String(value));
  const [focused, setFocused] = useState<boolean>(false);

  React.useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const commit = () => {
    const parsed = integer ? parseInt(draft, 10) : parseFloat(draft);
    let next = Number.isFinite(parsed) ? parsed : Number.isFinite(value) ? value : fallback;
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    next = integer ? Math.round(next) : decimals === 2 ? round2(next) : round1(next);
    setDraft(String(next));
    if (next !== value) {
      onCommit(next);
    }
  };

  return (
    <input
      type="text"
      aria-label={ariaLabel}
      inputMode={min !== undefined && min < 0 ? undefined : integer ? 'numeric' : 'decimal'}
      value={draft}
      onFocus={(e) => {
        setFocused(true);
        e.currentTarget.select();
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
};

export const NutritionPage: React.FC<NutritionPageProps> = ({
  mealLogs,
  foodMasters,
  nutritionGoal,
  userProfile,
  bodyMetrics,
  workoutSessions,
  cardioLogs,
  localGeminiApiKey,
  gasUrl,
  geminiModel = 'gemini-flash-lite-latest',
  autoImportStoreMenu = true,
  autoImportToast = null,
  onDismissAutoImportToast,
  onToggleAutoImportStoreMenu,
  nutritionShortcutName = 'NutritionLoggerSync',
  hapticsEnabled = true,
  onAddMealItems,
  onUpdateMealItem,
  onDeleteMealItem,
  onMarkMealHealthSynced,
  onUpsertFoodMaster,
  onUpsertFoodMastersBatch,
  onTriggerAutoImportStore,
  onDeleteFoodMaster,
  onResetFoodMasterToPreset,
  onRecordFoodMasterUsage,
  onSaveNutritionGoal,
  onSaveUserProfile,
}) => {
  const [subTab, setSubTab] = useState<SubTab>('log');
  const [selectedDateKey, setSelectedDateKey] = useState<string>(() => getLocalDateKey());

  // モーダル制御
  const [modalState, setModalState] = useState<{
    isOpen: boolean;
    category: MealCategory;
    tab: EntryModalTab;
    editingItem: MealLogItem | null;
  }>({
    isOpen: false,
    category: 'lunch',
    tab: 'manual',
    editingItem: null,
  });

  // 推移グラフ制御
  const [trendAgg, setTrendAgg] = useState<TrendAggMode>('daily');
  const [trendPeriod, setTrendPeriod] = useState<TrendPeriod>('14d');

  // 目標プラン保存通知
  const [goalSavedFlash, setGoalSavedFlash] = useState(false);

  const todayKey = getLocalDateKey();
  const prevDateKey = shiftDateKey(selectedDateKey, -1);

  const triggerHaptic = (ms = 12) => {
    if (hapticsEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate(ms);
      } catch (_) {}
    }
  };

  // 選択日の食事ログ
  const dayMealItems = useMemo(
    () => mealLogs.filter((l) => l.date === selectedDateKey),
    [mealLogs, selectedDateKey]
  );

  // 前日の食事ログ（区分コピー用）
  const prevDayMealItems = useMemo(
    () => mealLogs.filter((l) => l.date === prevDateKey),
    [mealLogs, prevDateKey]
  );

  const dayTotals = useMemo(() => summarizeMealItems(dayMealItems), [dayMealItems]);

  // 当日の運動消費カロリー
  const dayExerciseCalories = useMemo(
    () =>
      calculateDailyExerciseCalories(
        selectedDateKey,
        workoutSessions,
        cardioLogs,
        userProfile.weightKg || 68
      ),
    [selectedDateKey, workoutSessions, cardioLogs, userProfile.weightKg]
  );

  // 目標計算
  const targets = useMemo(
    () =>
      calculateDailyNutritionTargets({
        profile: userProfile,
        goal: nutritionGoal,
        bodyMetrics,
        exerciseCalories: dayExerciseCalories,
        referenceDateKey: selectedDateKey,
      }),
    [userProfile, nutritionGoal, bodyMetrics, dayExerciseCalories, selectedDateKey]
  );

  // 目標との差分
  const remainingCalories = targets.effectiveTargetCalories - dayTotals.calories;
  const caloriePct = Math.min(
    100,
    Math.round((dayTotals.calories / Math.max(1, targets.effectiveTargetCalories)) * 100)
  );
  // 実質エネルギー収支 = 実摂取 - (TDEE + 当日運動消費)
  const netEnergyBalance = dayTotals.calories - (targets.tdee + dayExerciseCalories);

  // 未ヘルスケア同期品目
  const unsyncedItems = useMemo(
    () => dayMealItems.filter((item) => !item.isSyncedWithHealth),
    [dayMealItems]
  );
  const unsyncedTotals = useMemo(() => summarizeMealItems(unsyncedItems), [unsyncedItems]);

  const handleSyncDayToHealth = () => {
    if (unsyncedItems.length === 0) return;
    triggerHaptic(20);
    const idsToMark = unsyncedItems.map((i) => i.id);
    const snapshotTotals = { ...unsyncedTotals };
    // iOSショートカットへの画面遷移でSafariがバックグラウンド化する前に、必ずローカル保存・同期フラグ更新を先に完了させる
    onMarkMealHealthSynced(idsToMark);
    HealthSyncService.triggerNutritionShortcut(
      {
        date: selectedDateKey,
        calories: snapshotTotals.calories,
        proteinG: snapshotTotals.proteinG,
        fatG: snapshotTotals.fatG,
        carbsG: snapshotTotals.carbsG,
        saltG: snapshotTotals.saltG,
        fiberG: snapshotTotals.fiberG,
      },
      nutritionShortcutName
    );
  };

  const handleCopyPrevCategory = (cat: MealCategory) => {
    const srcItems = prevDayMealItems.filter((i) => i.category === cat);
    if (srcItems.length === 0) return;
    triggerHaptic(15);
    const now = Date.now();
    const cloned: MealLogItem[] = srcItems.map((src, idx) => ({
      ...src,
      id: `meal-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      date: selectedDateKey,
      loggedAt: new Date().toISOString(),
      isSyncedWithHealth: false,
      source: 'copy',
    }));
    onAddMealItems(cloned);
  };

  const handleSaveCategoryAsSet = (cat: MealCategory, items: MealLogItem[]) => {
    if (items.length === 0) return;
    const defaultName = `${MEAL_CATEGORY_META[cat].label}定番セット (${items[0].name}等)`;
    const setName = window.prompt('定番セットの名前を入力してください', defaultName);
    if (!setName || !setName.trim()) return;

    const sum = summarizeMealItems(items);
    const setMaster: FoodMasterItem = {
      id: `food-set-${Date.now()}`,
      name: setName.trim(),
      isMealSet: true,
      defaultCategory: cat,
      calories: sum.calories,
      proteinG: sum.proteinG,
      fatG: sum.fatG,
      carbsG: sum.carbsG,
      saltG: sum.saltG,
      fiberG: sum.fiberG,
      usageCount: 1,
      lastUsedAt: new Date().toISOString(),
      items: items.map((i) => ({
        name: i.name,
        calories: i.calories,
        proteinG: i.proteinG,
        fatG: i.fatG,
        carbsG: i.carbsG,
        saltG: i.saltG,
        fiberG: i.fiberG,
      })),
    };
    onUpsertFoodMaster(setMaster);
    alert(`「${setMaster.name}」をマイフードの定番セットに登録しました！`);
  };

  const handleRegisterSingleMyFood = (item: MealLogItem) => {
    const baseServings = item.servings > 0 ? item.servings : 1;
    onUpsertFoodMaster({
      id: `food-${Date.now()}`,
      name: item.name,
      brand: item.brand,
      defaultCategory: item.category,
      calories: Math.round(item.calories / baseServings),
      proteinG: round1(item.proteinG / baseServings),
      fatG: round1(item.fatG / baseServings),
      carbsG: round1(item.carbsG / baseServings),
      saltG: Math.round((item.saltG / baseServings) * 100) / 100,
      fiberG: item.fiberG !== undefined ? round1(item.fiberG / baseServings) : undefined,
      usageCount: 1,
      lastUsedAt: new Date().toISOString(),
    });
    triggerHaptic(15);
    alert(`「${item.name}」をマイフードに登録しました`);
  };

  // 推移グラフ用の集計データ
  const trendPoints = useMemo<DailyNutritionPoint[]>(() => {
    const periodDays = trendPeriod === '14d' ? 14 : trendPeriod === '1m' ? 30 : 90;
    const minDateKey = shiftDateKey(todayKey, -(periodDays - 1));

    const byDate = new Map<string, MealLogItem[]>();
    mealLogs
      .filter((l) => l.date >= minDateKey && l.date <= todayKey)
      .forEach((l) => {
        if (!byDate.has(l.date)) byDate.set(l.date, []);
        byDate.get(l.date)!.push(l);
      });

    const dailyList: DailyNutritionPoint[] = Array.from(byDate.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([dKey, items]) => {
        const s = summarizeMealItems(items);
        const [, m, d] = dKey.split('-').map(Number);
        return {
          key: dKey,
          label: `${m}/${d}`,
          calories: s.calories,
          proteinG: s.proteinG,
          fatG: s.fatG,
          carbsG: s.carbsG,
          saltG: s.saltG,
          fiberG: s.fiberG,
          daysCount: 1,
        };
      });

    if (trendAgg === 'daily') return dailyList;

    const bucketMap = new Map<string, DailyNutritionPoint[]>();
    dailyList.forEach((pt) => {
      const bKey = trendAgg === 'weekly' ? getMondayKey(pt.key) : pt.key.slice(0, 7);
      if (!bucketMap.has(bKey)) bucketMap.set(bKey, []);
      bucketMap.get(bKey)!.push(pt);
    });

    return Array.from(bucketMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([bKey, list]) => {
        const n = list.length || 1;
        const label =
          trendAgg === 'weekly'
            ? `${Number(bKey.slice(5, 7))}/${Number(bKey.slice(8, 10))}週`
            : `${Number(bKey.slice(5, 7))}月`;
        return {
          key: bKey,
          label,
          calories: Math.round(list.reduce((s, p) => s + p.calories, 0) / n),
          proteinG: round1(list.reduce((s, p) => s + p.proteinG, 0) / n),
          fatG: round1(list.reduce((s, p) => s + p.fatG, 0) / n),
          carbsG: round1(list.reduce((s, p) => s + p.carbsG, 0) / n),
          saltG: round1(list.reduce((s, p) => s + p.saltG, 0) / n),
          fiberG: round1(list.reduce((s, p) => s + p.fiberG, 0) / n),
          daysCount: n,
        };
      });
  }, [mealLogs, trendAgg, trendPeriod, todayKey]);

  const updateGoalField = <K extends keyof NutritionGoalConfig>(
    key: K,
    val: NutritionGoalConfig[K]
  ) => {
    const next: NutritionGoalConfig = {
      ...nutritionGoal,
      [key]: val,
      updatedAt: new Date().toISOString(),
    };
    onSaveNutritionGoal(next);
    setGoalSavedFlash(true);
    setTimeout(() => setGoalSavedFlash(false), 1200);
  };

  const updateProfileField = <K extends keyof UserProfile>(key: K, val: UserProfile[K]) => {
    const next: UserProfile = {
      ...userProfile,
      [key]: val,
    };
    onSaveUserProfile(next);
  };

  return (
    <div className="pb-28 px-4 pt-3 max-w-lg mx-auto space-y-4 animate-in fade-in duration-150">
      {/* ヘッダー & サブタブ切替 */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5">
          <Utensils className="w-4 h-4 text-violet-400 shrink-0" />
          <h2 className="text-sm font-bold text-white tracking-tight">食事・栄養管理</h2>
        </div>

        <div className="flex items-center gap-1 bg-dark-850 p-1 rounded-xl border border-dark-800">
          <button
            type="button"
            onClick={() => setSubTab('log')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
              subTab === 'log'
                ? 'bg-violet-500 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            今日の食事
          </button>
          <button
            type="button"
            onClick={() => setSubTab('trends')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1 ${
              subTab === 'trends'
                ? 'bg-violet-500 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <TrendingUp className="w-3 h-3" />
            <span>推移</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('goal')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1 ${
              subTab === 'goal'
                ? 'bg-violet-500 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Sliders className="w-3 h-3" />
            <span>目標プラン</span>
          </button>
        </div>
      </div>

      {/* 案1: 初回検索店名のバックグラウンド自動DB登録トースト */}
      {autoImportToast && (
        <div
          className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl border text-[11px] font-semibold animate-in fade-in duration-150 ${
            autoImportToast.status === 'loading'
              ? 'bg-sky-500/15 border-sky-500/40 text-sky-200'
              : autoImportToast.status === 'done'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
              : 'bg-amber-500/15 border-amber-500/40 text-amber-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {autoImportToast.status === 'loading' ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0 text-sky-300" />
            ) : autoImportToast.status === 'done' ? (
              <Check className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-300" />
            )}
            <span className="truncate">{autoImportToast.message}</span>
          </div>
          {onDismissAutoImportToast && (
            <button
              type="button"
              onClick={onDismissAutoImportToast}
              className="p-0.5 text-slate-400 hover:text-white shrink-0"
              aria-label="通知を閉じる"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* ===========================
          1. 今日の食事ログ & 差分サマリー
         =========================== */}
      {subTab === 'log' && (
        <div className="space-y-4">
          {/* 日付ナビゲーション */}
          <div className="flex items-center justify-between bg-dark-850 border border-dark-800 rounded-2xl px-3 py-2">
            <button
              type="button"
              onClick={() => setSelectedDateKey(shiftDateKey(selectedDateKey, -1))}
              className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-dark-800 active:scale-95"
              aria-label="前日"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold text-white">
                {formatDateLabel(selectedDateKey)}
              </span>
              {selectedDateKey === todayKey ? (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 border border-violet-500/30 font-bold">
                  今日
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setSelectedDateKey(todayKey)}
                  className="text-[10px] px-2 py-0.5 rounded-full bg-dark-800 text-slate-300 border border-dark-700 hover:text-white"
                >
                  今日へ
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSelectedDateKey(shiftDateKey(selectedDateKey, 1))}
              className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-dark-800 active:scale-95"
              aria-label="翌日"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* 目標 vs 実摂食量 差分ダッシュボード */}
          <div className="bg-dark-850 border border-dark-800 rounded-3xl p-4 shadow-xl space-y-3.5">
            {targets.isBelowBmr && (
              <button
                type="button"
                onClick={() => setSubTab('goal')}
                className="w-full p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-2 text-left"
              >
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="text-[11px] text-amber-300">
                  目標カロリーが基礎代謝 ({targets.bmr} kcal) を下回っています。目標プランを確認してください。
                </span>
              </button>
            )}

            {/* カロリーメインゲージ */}
            <div className="flex items-end justify-between">
              <div>
                <div className="text-[11px] font-semibold text-slate-400">
                  {remainingCalories >= 0 ? '残り摂取可能カロリー' : '目標カロリー超過'}
                </div>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span
                    className={`text-3xl font-black font-mono tracking-tight ${
                      remainingCalories >= 0 ? 'text-white' : 'text-rose-400'
                    }`}
                  >
                    {remainingCalories >= 0
                      ? remainingCalories.toLocaleString()
                      : `+${Math.abs(remainingCalories).toLocaleString()}`}
                  </span>
                  <span className="text-xs font-bold text-slate-400">kcal</span>
                </div>
              </div>

              <div className="text-right font-mono">
                <div className="text-xs text-slate-300">
                  摂取 <span className="font-black text-white">{dayTotals.calories}</span> /{' '}
                  <span className="text-violet-300 font-bold">{targets.effectiveTargetCalories}</span> kcal
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5 flex items-center justify-end gap-1">
                  <Flame className="w-3 h-3 text-amber-400" />
                  <span>
                    運動 {dayExerciseCalories}kcal · 実質収支{' '}
                    <span
                      className={
                        netEnergyBalance <= 0 ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'
                      }
                    >
                      {netEnergyBalance > 0 ? `+${netEnergyBalance}` : netEnergyBalance}kcal
                    </span>
                  </span>
                </div>
              </div>
            </div>

            <div className="h-2.5 rounded-full bg-dark-950 overflow-hidden border border-dark-800">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  remainingCalories < 0 ? 'bg-rose-500' : 'bg-gradient-to-r from-violet-500 to-fuchsia-400'
                }`}
                style={{ width: `${caloriePct}%` }}
              />
            </div>

            {/* P / F / C 差分バー */}
            <div className="grid grid-cols-3 gap-2.5 pt-1">
              {[
                {
                  key: 'P',
                  label: 'タンパク質',
                  actual: dayTotals.proteinG,
                  target: targets.targetProteinG,
                  barColor: 'bg-emerald-400',
                  textColor: 'text-emerald-300',
                },
                {
                  key: 'F',
                  label: '脂質',
                  actual: dayTotals.fatG,
                  target: targets.targetFatG,
                  barColor: 'bg-amber-400',
                  textColor: 'text-amber-300',
                },
                {
                  key: 'C',
                  label: '炭水化物',
                  actual: dayTotals.carbsG,
                  target: targets.targetCarbsG,
                  barColor: 'bg-cyan-400',
                  textColor: 'text-cyan-300',
                },
              ].map((m) => {
                const diff = round1(m.target - m.actual);
                const pct = Math.min(100, Math.round((m.actual / Math.max(1, m.target)) * 100));
                const isOver = diff < 0;
                return (
                  <div
                    key={m.key}
                    className="bg-dark-900/70 border border-dark-800 rounded-2xl p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[10px]">
                      <span className={`font-bold ${m.textColor}`}>{m.key} ({m.label.slice(0, 2)})</span>
                      <span
                        className={`font-mono font-bold ${
                          isOver ? 'text-rose-400' : 'text-slate-300'
                        }`}
                      >
                        {isOver ? `+${Math.abs(diff)}g` : `残${diff}g`}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-dark-950 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isOver && m.key !== 'P' ? 'bg-rose-400' : m.barColor
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 text-right">
                      <span className="text-white font-bold">{m.actual}</span> / {m.target}g
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 塩分(上限) & 食物繊維(下限・任意) */}
            <div className="grid grid-cols-2 gap-2.5">
              {(() => {
                const saltRemaining = round1(targets.saltLimitG - dayTotals.saltG);
                const saltPct = Math.min(
                  100,
                  Math.round((dayTotals.saltG / Math.max(0.1, targets.saltLimitG)) * 100)
                );
                const isSaltOver = saltRemaining < 0;
                return (
                  <div className="bg-dark-900/70 border border-dark-800 rounded-2xl px-3 py-2 space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-bold text-rose-300">塩分 (上限)</span>
                      <span
                        className={`font-mono font-bold ${
                          isSaltOver ? 'text-rose-400' : 'text-slate-300'
                        }`}
                      >
                        {isSaltOver ? `+${Math.abs(saltRemaining)}g 超過` : `残 ${saltRemaining}g`}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-dark-950 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          isSaltOver
                            ? 'bg-rose-500'
                            : saltPct >= 80
                            ? 'bg-amber-400'
                            : 'bg-rose-300'
                        }`}
                        style={{ width: `${saltPct}%` }}
                      />
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 text-right">
                      <span className="text-white font-bold">{dayTotals.saltG}</span> / {targets.saltLimitG}g
                    </div>
                  </div>
                );
              })()}

              {(() => {
                const fiberRem = round1(targets.fiberTargetG - dayTotals.fiberG);
                const fiberPct = Math.min(
                  100,
                  Math.round((dayTotals.fiberG / Math.max(1, targets.fiberTargetG)) * 100)
                );
                return (
                  <div className="bg-dark-900/70 border border-dark-800 rounded-2xl px-3 py-2 space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-bold text-teal-300">食物繊維 (目標)</span>
                      <span className="font-mono font-bold text-slate-300">
                        {fiberRem <= 0 ? '達成!' : `あと ${fiberRem}g`}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-dark-950 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-teal-400"
                        style={{ width: `${fiberPct}%` }}
                      />
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 text-right">
                      <span className="text-white font-bold">{dayTotals.fiberG}</span> / {targets.fiberTargetG}g
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Appleヘルスケア書き込みバー */}
            {dayMealItems.length > 0 && (
              <div className="pt-1">
                {unsyncedItems.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleSyncDayToHealth}
                    className="w-full py-2.5 px-3 rounded-2xl bg-dark-800 hover:bg-dark-750 border border-violet-500/35 text-xs font-bold text-violet-300 flex items-center justify-center gap-2 active:scale-98 transition-all"
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>
                      Appleヘルスケアへ栄養を記録 (未同期 {unsyncedItems.length}品 / {unsyncedTotals.calories}kcal)
                    </span>
                  </button>
                ) : (
                  <div className="w-full py-2 px-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-bold text-emerald-300 flex items-center justify-center gap-1.5">
                    <Check className="w-3.5 h-3.5" />
                    <span>本日の記録はAppleヘルスケアへ同期済みです</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 食事区分カード (朝食 / 昼食 / 夕食 / 間食) */}
          <div className="space-y-3">
            {(['breakfast', 'lunch', 'dinner', 'snack'] as MealCategory[]).map((cat) => {
              const meta = MEAL_CATEGORY_META[cat];
              const catItems = dayMealItems.filter((i) => i.category === cat);
              const catSum = summarizeMealItems(catItems);
              const prevCatCount = prevDayMealItems.filter((i) => i.category === cat).length;

              return (
                <div
                  key={cat}
                  className="bg-dark-850 border border-dark-800 rounded-3xl p-4 shadow-lg space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-extrabold text-white">{meta.label}</h3>
                        {catItems.length > 0 && (
                          <span className="text-xs font-mono font-black text-violet-300">
                            {catSum.calories} kcal
                          </span>
                        )}
                      </div>
                      {catItems.length > 0 && (
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5 flex gap-2">
                          <span className="text-emerald-300">P {catSum.proteinG}g</span>
                          <span className="text-amber-300">F {catSum.fatG}g</span>
                          <span className="text-cyan-300">C {catSum.carbsG}g</span>
                          <span className="text-rose-300">塩 {catSum.saltG}g</span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      {catItems.length >= 2 && (
                        <button
                          type="button"
                          onClick={() => handleSaveCategoryAsSet(cat, catItems)}
                          className="p-1.5 rounded-xl bg-dark-800 text-amber-300 border border-dark-700 hover:bg-dark-750 active:scale-95"
                          title="この食事を定番セットとして登録"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {prevCatCount > 0 && (
                        <button
                          type="button"
                          onClick={() => handleCopyPrevCategory(cat)}
                          className="px-2 py-1.5 rounded-xl bg-dark-800 text-cyan-300 border border-dark-700 text-[10px] font-bold flex items-center gap-1 active:scale-95"
                          title="前日の同じ食事をコピー"
                        >
                          <Copy className="w-3 h-3" />
                          <span>前日</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setModalState({
                            isOpen: true,
                            category: cat,
                            tab: 'ai',
                            editingItem: null,
                          })
                        }
                        className="px-2 py-1.5 rounded-xl bg-violet-500/20 text-violet-300 border border-violet-500/30 text-[10px] font-bold flex items-center gap-1 active:scale-95"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>AI</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setModalState({
                            isOpen: true,
                            category: cat,
                            tab: foodMasters.length > 0 ? 'myfood' : 'manual',
                            editingItem: null,
                          })
                        }
                        className="px-2.5 py-1.5 rounded-xl bg-violet-500 text-white text-[10px] font-bold flex items-center gap-1 shadow-sm active:scale-95"
                      >
                        <Plus className="w-3 h-3 stroke-[2.5]" />
                        <span>追加</span>
                      </button>
                    </div>
                  </div>

                  {catItems.length === 0 ? (
                    <div className="py-2 text-[11px] text-slate-500">まだ記録がありません</div>
                  ) : (
                    <div className="space-y-1.5 pt-1 border-t border-dark-800/80">
                      {catItems.map((item) => (
                        <div
                          key={item.id}
                          className="p-2.5 rounded-2xl bg-dark-900/70 border border-dark-800 flex items-center justify-between gap-2"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setModalState({
                                isOpen: true,
                                category: item.category,
                                tab: 'manual',
                                editingItem: item,
                              })
                            }
                            className="flex-1 text-left min-w-0"
                          >
                            <div className="flex items-center gap-1.5">
                              {item.brand && (
                                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 text-[9px] font-bold shrink-0">
                                  {item.brand}
                                </span>
                              )}
                              <span className="text-xs font-bold text-white truncate">
                                {item.name}
                              </span>
                              {item.servings !== 1 && (
                                <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 text-[9px] font-mono font-bold shrink-0">
                                  ×{item.servings}
                                </span>
                              )}
                              {item.isSyncedWithHealth && (
                                <Check
                                  className="w-3 h-3 text-emerald-400 shrink-0"
                                  aria-label="ヘルスケア同期済み"
                                />
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400 mt-0.5 flex flex-wrap gap-x-2">
                              <span className="text-slate-200 font-bold">{item.calories}kcal</span>
                              <span className="text-emerald-300">P {item.proteinG}</span>
                              <span className="text-amber-300">F {item.fatG}</span>
                              <span className="text-cyan-300">C {item.carbsG}</span>
                              <span className="text-rose-300">塩 {item.saltG}g</span>
                              {item.fiberG !== undefined && item.fiberG > 0 && (
                                <span className="text-teal-300">繊 {item.fiberG}g</span>
                              )}
                            </div>
                            {item.note && (
                              <div className="text-[10px] text-slate-500 truncate mt-0.5">
                                {item.note}
                              </div>
                            )}
                          </button>

                          {/* 数量・倍率の任意入力 & マイフード登録 & 削除 */}
                          <div className="flex items-center gap-1 shrink-0">
                            <div
                              className="flex items-center bg-dark-800 border border-dark-700 rounded-lg px-1.5 py-0.5 focus-within:border-violet-400"
                              title="数量・倍率を任意の数値で変更"
                            >
                              <span className="text-[10px] font-mono text-slate-400 mr-0.5">×</span>
                              <DraftNumberInput
                                ariaLabel="数量・倍率"
                                value={item.servings || 1}
                                min={0.01}
                                max={999}
                                decimals={2}
                                fallback={1}
                                onCommit={(nextServ) =>
                                  onUpdateMealItem(scaleMealItemByServings(item, nextServ))
                                }
                                className="w-9 bg-transparent text-[11px] font-mono font-bold text-slate-100 text-center focus:outline-none"
                              />
                            </div>

                            <button
                              type="button"
                              onClick={() => handleRegisterSingleMyFood(item)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-amber-400 hover:bg-dark-800"
                              title="マイフードに登録"
                            >
                              <Star className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => onDeleteMealItem(item.id)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-dark-800"
                              title="削除"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ===========================
          2. 栄養推移グラフ
         =========================== */}
      {subTab === 'trends' && (
        <div className="space-y-4">
          <div className="bg-dark-850 border border-dark-800 rounded-2xl p-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 bg-dark-900 p-1 rounded-xl border border-dark-800">
              {([
                { id: 'daily', label: '日別' },
                { id: 'weekly', label: '週平均' },
                { id: 'monthly', label: '月平均' },
              ] as const).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setTrendAgg(m.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                    trendAgg === m.id ? 'bg-violet-500 text-white' : 'text-slate-400'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 bg-dark-900 p-1 rounded-xl border border-dark-800">
              {([
                { id: '14d', label: '14日' },
                { id: '1m', label: '1ヶ月' },
                { id: '3m', label: '3ヶ月' },
              ] as const).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setTrendPeriod(p.id)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold ${
                    trendPeriod === p.id ? 'bg-dark-700 text-white' : 'text-slate-400'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <SimpleNutritionLineChart
            title="摂取カロリー推移"
            unit="kcal"
            colorHex="#a78bfa"
            targetValue={targets.baseTargetCalories}
            targetLabel="目標"
            points={trendPoints}
            valueGetter={(p) => p.calories}
          />

          <SimpleNutritionLineChart
            title="塩分（食塩相当量）推移"
            unit="g"
            colorHex="#fb7185"
            targetValue={targets.saltLimitG}
            targetLabel="上限"
            points={trendPoints}
            valueGetter={(p) => p.saltG}
          />

          {trendPoints.length > 0 && (() => {
            const totalRecordedDays = Math.max(
              1,
              trendPoints.reduce((s, p) => s + p.daysCount, 0)
            );
            const avgP = round1(
              trendPoints.reduce((s, p) => s + p.proteinG * p.daysCount, 0) / totalRecordedDays
            );
            const avgF = round1(
              trendPoints.reduce((s, p) => s + p.fatG * p.daysCount, 0) / totalRecordedDays
            );
            const avgC = round1(
              trendPoints.reduce((s, p) => s + p.carbsG * p.daysCount, 0) / totalRecordedDays
            );
            return (
              <div className="bg-dark-850 border border-dark-800 rounded-3xl p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">期間平均サマリー</span>
                  <span className="text-[10px] font-mono text-slate-400">記録 {totalRecordedDays}日分</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center font-mono">
                  <div className="bg-dark-900/70 rounded-xl p-2 border border-dark-800">
                    <div className="text-[10px] text-emerald-300">平均 P</div>
                    <div className="text-sm font-black text-white">{avgP}g</div>
                  </div>
                  <div className="bg-dark-900/70 rounded-xl p-2 border border-dark-800">
                    <div className="text-[10px] text-amber-300">平均 F</div>
                    <div className="text-sm font-black text-white">{avgF}g</div>
                  </div>
                  <div className="bg-dark-900/70 rounded-xl p-2 border border-dark-800">
                    <div className="text-[10px] text-cyan-300">平均 C</div>
                    <div className="text-sm font-black text-white">{avgC}g</div>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* ===========================
          3. 目標プラン設定 & BMR/TDEE自動計算
         =========================== */}
      {subTab === 'goal' && (
        <div className="space-y-4">
          {/* リアルタイム計算プレビュー */}
          <div className="bg-gradient-to-br from-violet-500/20 to-fuchsia-500/10 border border-violet-500/30 rounded-3xl p-4 space-y-3 shadow-lg">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-bold text-violet-300">
                  算出された1日の目標摂取量
                </div>
                <div className="text-3xl font-black text-white font-mono">
                  {targets.baseTargetCalories.toLocaleString()}{' '}
                  <span className="text-xs font-normal text-slate-300">kcal / 日</span>
                </div>
              </div>
              <div className="text-right text-[11px] font-mono text-slate-300 space-y-0.5">
                <div>基礎代謝: {targets.bmr} kcal</div>
                <div>維持(TDEE): {targets.tdee} kcal</div>
                <div
                  className={
                    targets.dailyDeltaKcal < 0
                      ? 'text-emerald-300 font-bold'
                      : 'text-amber-300 font-bold'
                  }
                >
                  収支差: {targets.dailyDeltaKcal > 0 ? `+${targets.dailyDeltaKcal}` : targets.dailyDeltaKcal} kcal/日
                </div>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 text-center font-mono">
              <div className="bg-dark-950/60 rounded-xl p-2 border border-dark-800">
                <div className="text-[10px] text-emerald-300">P</div>
                <div className="text-xs font-black text-white">{targets.targetProteinG}g</div>
              </div>
              <div className="bg-dark-950/60 rounded-xl p-2 border border-dark-800">
                <div className="text-[10px] text-amber-300">F</div>
                <div className="text-xs font-black text-white">{targets.targetFatG}g</div>
              </div>
              <div className="bg-dark-950/60 rounded-xl p-2 border border-dark-800">
                <div className="text-[10px] text-cyan-300">C</div>
                <div className="text-xs font-black text-white">{targets.targetCarbsG}g</div>
              </div>
              <div className="bg-dark-950/60 rounded-xl p-2 border border-dark-800">
                <div className="text-[10px] text-rose-300">塩分上限</div>
                <div className="text-xs font-black text-white">{targets.saltLimitG}g</div>
              </div>
            </div>

            {targets.isBelowBmr && (
              <div className="p-2.5 rounded-2xl bg-amber-500/15 border border-amber-500/40 space-y-2">
                <div className="flex items-start gap-2 text-[11px] text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    目標摂取カロリーが基礎代謝 ({targets.bmr} kcal) を下回っています。筋肉量維持のため、基礎代謝以上を推奨します。
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSaveNutritionGoal({
                      ...nutritionGoal,
                      goalMode: 'manual',
                      manualCalories: targets.bmr,
                      updatedAt: new Date().toISOString(),
                    });
                  }}
                  className="w-full py-1.5 rounded-xl bg-amber-400 text-dark-950 text-[11px] font-black active:scale-98"
                >
                  目標を基礎代謝下限 ({targets.bmr} kcal) に補正する
                </button>
              </div>
            )}

            {goalSavedFlash && (
              <div className="text-center text-[11px] font-bold text-emerald-300">
                ✓ 目標プランを保存しました
              </div>
            )}
          </div>

          {/* 身体プロフィール（性別・生年月日・身長・体重・活動レベル） */}
          <div className="bg-dark-850 border border-dark-800 rounded-3xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-white">基礎代謝の計算用プロフィール</h3>
              <span className="text-[10px] font-mono text-slate-400">
                現在 {targets.age}歳 · 参照体重 {targets.effectiveWeightKg}kg
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="grid grid-cols-2 gap-1 bg-dark-900 p-1 rounded-xl border border-dark-800">
                {(['male', 'female'] as Gender[]).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => {
                      updateProfileField('gender', g);
                      // デフォルト値のままなら性別推奨値も追従
                      if (
                        (g === 'female' && nutritionGoal.saltLimitG === 7.5) ||
                        (g === 'male' && nutritionGoal.saltLimitG === 6.5)
                      ) {
                        onSaveNutritionGoal({
                          ...nutritionGoal,
                          saltLimitG: g === 'male' ? 7.5 : 6.5,
                          fiberTargetG: g === 'male' ? 21 : 18,
                          updatedAt: new Date().toISOString(),
                        });
                      }
                    }}
                    className={`py-1.5 rounded-lg text-xs font-bold ${
                      (userProfile.gender || 'male') === g
                        ? 'bg-violet-500 text-white'
                        : 'text-slate-400'
                  }`}
                  >
                    {g === 'male' ? '男性' : '女性'}
                  </button>
                ))}
              </div>

              <div className="min-w-0">
                <input
                  type="date"
                  value={userProfile.birthDate || '1994-01-01'}
                  onChange={(e) => {
                    if (e.target.value) {
                      updateProfileField('birthDate', e.target.value);
                    }
                  }}
                  className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2.5 py-1.5 text-xs text-white font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">身長 (cm)</label>
                <DraftNumberInput
                  min={100}
                  max={250}
                  fallback={172}
                  value={userProfile.heightCm || 172}
                  onCommit={(val) => updateProfileField('heightCm', val)}
                  className="w-full bg-dark-800 border border-dark-700 rounded-xl px-3 py-2 text-xs text-white font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">体重 (kg)</label>
                <DraftNumberInput
                  min={20}
                  max={300}
                  fallback={68}
                  value={userProfile.weightKg || 68}
                  onCommit={(val) => updateProfileField('weightKg', val)}
                  className="w-full bg-dark-800 border border-dark-700 rounded-xl px-3 py-2 text-xs text-white font-mono font-bold"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] text-slate-400 mb-1">日常の身体活動レベル</label>
              <select
                value={userProfile.activityLevel || 'light'}
                onChange={(e) => updateProfileField('activityLevel', e.target.value as ActivityLevel)}
                className="w-full bg-dark-800 border border-dark-700 rounded-xl px-3 py-2 text-xs text-white font-bold"
              >
                {(Object.keys(ACTIVITY_LEVEL_META) as ActivityLevel[]).map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {ACTIVITY_LEVEL_META[lvl].label} (×{ACTIVITY_LEVEL_META[lvl].multiplier})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">計算式</label>
                <select
                  value={nutritionGoal.bmrFormula}
                  onChange={(e) => updateGoalField('bmrFormula', e.target.value as BmrFormula)}
                  className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2.5 py-1.5 text-[11px] text-white"
                >
                  <option value="mifflin">Mifflin-St Jeor式 (標準)</option>
                  <option value="katch_mcardle">
                    Katch-McArdle式{targets.leanBodyMassKg ? ` (除脂肪${targets.leanBodyMassKg}kg)` : ' (体組成連動)'}
                  </option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">参照体重</label>
                <select
                  value={nutritionGoal.weightReference}
                  onChange={(e) =>
                    updateGoalField('weightReference', e.target.value as WeightReferenceMode)
                  }
                  className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2.5 py-1.5 text-[11px] text-white"
                >
                  <option value="moving_avg_7d">直近7日平均 (安定)</option>
                  <option value="latest">最新体重</option>
                </select>
              </div>
            </div>
          </div>

          {/* 減量目標の調節 */}
          <div className="bg-dark-850 border border-dark-800 rounded-3xl p-4 space-y-3">
            <h3 className="text-xs font-bold text-white">減量・増量目標の調節</h3>

            <div className="grid grid-cols-3 gap-1 bg-dark-900 p-1 rounded-xl border border-dark-800">
              {([
                { id: 'pace', label: '週間ペース' },
                { id: 'target_date', label: '目標体重・期日' },
                { id: 'manual', label: '直接指定' },
              ] as { id: NutritionGoalMode; label: string }[]).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    const patch: Partial<NutritionGoalConfig> = { goalMode: m.id };
                    if (m.id === 'target_date') {
                      if (!nutritionGoal.targetWeightKg) {
                        patch.targetWeightKg = round1(Math.max(30, targets.effectiveWeightKg - 3));
                      }
                      if (!nutritionGoal.targetDate) {
                        patch.targetDate = shiftDateKey(todayKey, 60);
                      }
                    } else if (m.id === 'manual' && !nutritionGoal.manualCalories) {
                      patch.manualCalories = targets.baseTargetCalories;
                    }
                    onSaveNutritionGoal({
                      ...nutritionGoal,
                      ...patch,
                      updatedAt: new Date().toISOString(),
                    });
                    setGoalSavedFlash(true);
                    setTimeout(() => setGoalSavedFlash(false), 1200);
                  }}
                  className={`py-1.5 rounded-lg text-[11px] font-bold ${
                    nutritionGoal.goalMode === m.id
                      ? 'bg-violet-500 text-white'
                      : 'text-slate-400'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {nutritionGoal.goalMode === 'pace' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-1.5">
                  {WEEKLY_PACE_PRESETS.map((p) => {
                    const active = Math.abs(nutritionGoal.weeklyWeightChangeKg - p.weeklyKg) < 0.01;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => updateGoalField('weeklyWeightChangeKg', p.weeklyKg)}
                        className={`p-2 rounded-xl border text-center transition-all ${
                          active
                            ? 'bg-violet-500/20 border-violet-400 text-white'
                            : 'bg-dark-900/70 border-dark-800 text-slate-300'
                        }`}
                      >
                        <div className="text-[11px] font-bold">{p.label}</div>
                        <div className="text-[10px] font-mono text-violet-300">{p.badge}</div>
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between gap-3 px-1">
                  <span className="text-[11px] text-slate-300">微調整 (kg/週):</span>
                  <DraftNumberInput
                    min={-1.5}
                    max={1.0}
                    fallback={-0.5}
                    value={nutritionGoal.weeklyWeightChangeKg}
                    onCommit={(val) => updateGoalField('weeklyWeightChangeKg', val)}
                    className="w-24 bg-dark-800 border border-dark-700 rounded-xl px-2.5 py-1.5 text-xs text-white font-mono font-bold text-center"
                  />
                </div>
              </div>
            )}

            {nutritionGoal.goalMode === 'target_date' && (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">目標体重 (kg)</label>
                  <DraftNumberInput
                    min={25}
                    max={250}
                    fallback={65}
                    value={nutritionGoal.targetWeightKg ?? round1(targets.effectiveWeightKg - 3)}
                    onCommit={(val) => updateGoalField('targetWeightKg', val)}
                    className="w-full bg-dark-800 border border-dark-700 rounded-xl px-3 py-2 text-xs text-white font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">達成目標日</label>
                  <input
                    type="date"
                    value={nutritionGoal.targetDate || shiftDateKey(todayKey, 60)}
                    onChange={(e) => {
                      if (e.target.value) {
                        updateGoalField('targetDate', e.target.value);
                      }
                    }}
                    className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2.5 py-2 text-xs text-white font-mono"
                  />
                </div>
                {targets.remainingDaysToTarget !== undefined && (
                  <div className="col-span-2 text-[11px] text-slate-300 font-mono">
                    残り {targets.remainingDaysToTarget} 日間の逆算ペース
                  </div>
                )}
              </div>
            )}

            {nutritionGoal.goalMode === 'manual' && (
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  1日の目標摂取カロリー (kcal)
                </label>
                <DraftNumberInput
                  integer
                  min={800}
                  max={8000}
                  fallback={targets.tdee}
                  value={nutritionGoal.manualCalories ?? targets.baseTargetCalories}
                  onCommit={(val) => updateGoalField('manualCalories', val)}
                  className="w-full bg-dark-800 border border-dark-700 rounded-xl px-3 py-2 text-sm text-white font-mono font-black text-center"
                />
              </div>
            )}
          </div>

          {/* 目標PFC・塩分・食物繊維・運動連動 */}
          <div className="bg-dark-850 border border-dark-800 rounded-3xl p-4 space-y-3">
            <h3 className="text-xs font-bold text-white">PFC配分・塩分・運動連動</h3>

            <div className="grid grid-cols-3 gap-1 bg-dark-900 p-1 rounded-xl border border-dark-800">
              {([
                { id: 'weight_based', label: '体重倍率(推奨)' },
                { id: 'ratio', label: '比率(%)' },
                { id: 'manual', label: '手動(g)' },
              ] as { id: PfcTargetMode; label: string }[]).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    const patch: Partial<NutritionGoalConfig> = { pfcMode: m.id };
                    if (m.id === 'manual') {
                      if (nutritionGoal.manualProteinG === undefined) patch.manualProteinG = targets.targetProteinG;
                      if (nutritionGoal.manualFatG === undefined) patch.manualFatG = targets.targetFatG;
                      if (nutritionGoal.manualCarbsG === undefined) patch.manualCarbsG = targets.targetCarbsG;
                    }
                    onSaveNutritionGoal({
                      ...nutritionGoal,
                      ...patch,
                      updatedAt: new Date().toISOString(),
                    });
                    setGoalSavedFlash(true);
                    setTimeout(() => setGoalSavedFlash(false), 1200);
                  }}
                  className={`py-1.5 rounded-lg text-[11px] font-bold ${
                    nutritionGoal.pfcMode === m.id
                      ? 'bg-violet-500 text-white'
                      : 'text-slate-400'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {nutritionGoal.pfcMode === 'weight_based' && (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] text-emerald-300 mb-1">
                    P 体重倍率 (g/kg)
                  </label>
                  <DraftNumberInput
                    min={0.8}
                    max={3.5}
                    fallback={2.0}
                    value={nutritionGoal.proteinPerKg}
                    onCommit={(val) => updateGoalField('proteinPerKg', val)}
                    className="w-full bg-dark-800 border border-dark-700 rounded-xl px-3 py-2 text-xs text-white font-mono font-bold text-center"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-amber-300 mb-1">
                    F 脂質比率 (%)
                  </label>
                  <DraftNumberInput
                    integer
                    min={10}
                    max={50}
                    fallback={25}
                    value={nutritionGoal.fatRatioPct}
                    onCommit={(val) => updateGoalField('fatRatioPct', val)}
                    className="w-full bg-dark-800 border border-dark-700 rounded-xl px-3 py-2 text-xs text-white font-mono font-bold text-center"
                  />
                </div>
              </div>
            )}

            {nutritionGoal.pfcMode === 'ratio' && (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] text-emerald-300 mb-1">P (%)</label>
                  <DraftNumberInput
                    integer
                    min={5}
                    max={80}
                    fallback={30}
                    value={nutritionGoal.proteinRatioPct}
                    onCommit={(val) => updateGoalField('proteinRatioPct', val)}
                    className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2 py-2 text-xs text-white font-mono text-center"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-amber-300 mb-1">F (%)</label>
                  <DraftNumberInput
                    integer
                    min={5}
                    max={80}
                    fallback={25}
                    value={nutritionGoal.fatRatioPct}
                    onCommit={(val) => updateGoalField('fatRatioPct', val)}
                    className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2 py-2 text-xs text-white font-mono text-center"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-cyan-300 mb-1">C (%)</label>
                  <DraftNumberInput
                    integer
                    min={0}
                    max={85}
                    fallback={45}
                    value={nutritionGoal.carbRatioPct}
                    onCommit={(val) => updateGoalField('carbRatioPct', val)}
                    className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2 py-2 text-xs text-white font-mono text-center"
                  />
                </div>
              </div>
            )}

            {nutritionGoal.pfcMode === 'manual' && (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] text-emerald-300 mb-1">P (g)</label>
                  <DraftNumberInput
                    min={0}
                    max={500}
                    fallback={targets.targetProteinG}
                    value={nutritionGoal.manualProteinG ?? targets.targetProteinG}
                    onCommit={(val) => updateGoalField('manualProteinG', val)}
                    className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2 py-2 text-xs text-white font-mono text-center"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-amber-300 mb-1">F (g)</label>
                  <DraftNumberInput
                    min={0}
                    max={300}
                    fallback={targets.targetFatG}
                    value={nutritionGoal.manualFatG ?? targets.targetFatG}
                    onCommit={(val) => updateGoalField('manualFatG', val)}
                    className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2 py-2 text-xs text-white font-mono text-center"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-cyan-300 mb-1">C (g)</label>
                  <DraftNumberInput
                    min={0}
                    max={1000}
                    fallback={targets.targetCarbsG}
                    value={nutritionGoal.manualCarbsG ?? targets.targetCarbsG}
                    onCommit={(val) => updateGoalField('manualCarbsG', val)}
                    className="w-full bg-dark-800 border border-dark-700 rounded-xl px-2 py-2 text-xs text-white font-mono text-center"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div>
                <label className="block text-[10px] text-rose-300 mb-1">
                  塩分上限 (食塩相当量 g)
                </label>
                <DraftNumberInput
                  min={1}
                  max={30}
                  fallback={7.5}
                  value={nutritionGoal.saltLimitG}
                  onCommit={(val) => updateGoalField('saltLimitG', val)}
                  className="w-full bg-dark-800 border border-dark-700 rounded-xl px-3 py-2 text-xs text-white font-mono font-bold text-center"
                />
              </div>
              <div>
                <label className="block text-[10px] text-teal-300 mb-1">食物繊維目標 (g)</label>
                <DraftNumberInput
                  min={1}
                  max={80}
                  fallback={21}
                  value={nutritionGoal.fiberTargetG}
                  onCommit={(val) => updateGoalField('fiberTargetG', val)}
                  className="w-full bg-dark-800 border border-dark-700 rounded-xl px-3 py-2 text-xs text-white font-mono font-bold text-center"
                />
              </div>
            </div>

            <div className="flex items-center justify-between p-3 rounded-2xl bg-dark-900/70 border border-dark-800">
              <div>
                <div className="text-xs font-bold text-white">運動消費カロリーを目標に上乗せ</div>
                <div className="text-[10px] text-slate-400">
                  ONにすると筋トレ・有酸素の消費分だけ当日の目標枠を増やします
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  updateGoalField('addExerciseCalories', !nutritionGoal.addExerciseCalories)
                }
                className={`w-11 h-6 rounded-full transition-colors relative flex items-center p-0.5 shrink-0 ${
                  nutritionGoal.addExerciseCalories ? 'bg-violet-500' : 'bg-dark-700'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-dark-950 transition-transform ${
                    nutritionGoal.addExerciseCalories ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 食事入力 / 編集モーダル */}
      {modalState.isOpen && (
        <MealEntryModal
          dateKey={selectedDateKey}
          initialCategory={modalState.category}
          initialTab={modalState.tab}
          editingItem={modalState.editingItem}
          foodMasters={foodMasters}
          allMealLogs={mealLogs}
          localGeminiApiKey={localGeminiApiKey}
          gasUrl={gasUrl}
          geminiModel={geminiModel}
          autoImportStoreMenu={autoImportStoreMenu}
          onToggleAutoImportStoreMenu={onToggleAutoImportStoreMenu}
          onClose={() => setModalState((prev) => ({ ...prev, isOpen: false, editingItem: null }))}
          onAddItems={onAddMealItems}
          onUpdateItem={onUpdateMealItem}
          onUpsertFoodMaster={onUpsertFoodMaster}
          onUpsertFoodMastersBatch={onUpsertFoodMastersBatch}
          onTriggerAutoImportStore={onTriggerAutoImportStore}
          onDeleteFoodMaster={onDeleteFoodMaster}
          onResetFoodMasterToPreset={onResetFoodMasterToPreset}
          onRecordFoodMasterUsage={onRecordFoodMasterUsage}
        />
      )}
    </div>
  );
};
