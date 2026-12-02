import {
  ActivityLevel,
  BodyMetricLog,
  CardioLog,
  Gender,
  MealCategory,
  MealLogItem,
  NutritionGoalConfig,
  UserProfile,
  WorkoutSession,
} from '../types';

export const ACTIVITY_LEVEL_META: Record<
  ActivityLevel,
  { label: string; description: string; multiplier: number }
> = {
  sedentary: {
    label: '低い（デスクワーク中心）',
    description: '座り仕事中心・日常の移動が少なめ',
    multiplier: 1.2,
  },
  light: {
    label: 'やや低い（通勤・軽い立位）',
    description: '通勤・買い物など軽い歩行あり',
    multiplier: 1.375,
  },
  moderate: {
    label: '標準（立ち仕事・移動多い）',
    description: '日中の移動や立位作業が多い',
    multiplier: 1.55,
  },
  active: {
    label: '高い（肉体労働・活発）',
    description: '毎日よく動き回る生活スタイル',
    multiplier: 1.725,
  },
};

export const MEAL_CATEGORY_META: Record<
  MealCategory,
  { label: string; shortLabel: string; order: number }
> = {
  breakfast: { label: '朝食', shortLabel: '朝', order: 1 },
  lunch: { label: '昼食', shortLabel: '昼', order: 2 },
  dinner: { label: '夕食', shortLabel: '夕', order: 3 },
  snack: { label: '間食・補食', shortLabel: '間食', order: 4 },
};

export const WEEKLY_PACE_PRESETS: { label: string; weeklyKg: number; badge: string }[] = [
  { label: 'しっかり減量', weeklyKg: -0.75, badge: '-0.75kg/週' },
  { label: '標準減量', weeklyKg: -0.5, badge: '-0.5kg/週' },
  { label: '緩やか減量', weeklyKg: -0.25, badge: '-0.25kg/週' },
  { label: '体重維持', weeklyKg: 0, badge: '±0kg/週' },
  { label: 'リーンバルク', weeklyKg: 0.25, badge: '+0.25kg/週' },
];

export interface NutritionSummaryTotals {
  calories: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  saltG: number;
  fiberG: number;
  itemCount: number;
}

export interface DailyNutritionTargetResult {
  age: number;
  gender: Gender;
  heightCm: number;
  effectiveWeightKg: number;
  leanBodyMassKg?: number;
  usedFormula: 'mifflin' | 'katch_mcardle';
  bmr: number;
  tdee: number;
  dailyDeltaKcal: number;
  baseTargetCalories: number;
  effectiveTargetCalories: number;
  exerciseCalories: number;
  targetProteinG: number;
  targetFatG: number;
  targetCarbsG: number;
  saltLimitG: number;
  fiberTargetG: number;
  isBelowBmr: boolean;
  remainingDaysToTarget?: number;
}

export function round1(val: number): number {
  return Math.round((Number.isFinite(val) ? val : 0) * 10) / 10;
}

export function round2(val: number): number {
  return Math.round((Number.isFinite(val) ? val : 0) * 100) / 100;
}

export function estimateCaloriesFromPfc(proteinG: number, fatG: number, carbsG: number): number {
  const p = Number.isFinite(proteinG) ? Math.max(0, proteinG) : 0;
  const f = Number.isFinite(fatG) ? Math.max(0, fatG) : 0;
  const c = Number.isFinite(carbsG) ? Math.max(0, carbsG) : 0;
  return Math.round(p * 4 + f * 9 + c * 4);
}

export function calculateAge(birthDate?: string, fallbackAge: number = 30): number {
  if (!birthDate) return fallbackAge;
  const m = birthDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return fallbackAge;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const today = new Date();
  let age = today.getFullYear() - y;
  const monthDiff = today.getMonth() - mo;
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < d)) {
    age--;
  }
  if (!Number.isFinite(age) || age < 10 || age > 110) return fallbackAge;
  return age;
}

function dateToDayNumber(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Math.round(Date.UTC(y || 2026, (m || 1) - 1, d || 1) / 86400000);
}

export function getLocalDateKey(dateOrIso?: Date | string): string {
  const d = dateOrIso ? new Date(dateOrIso) : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return getLocalDateKey(dt);
}

export function resolveEffectiveWeightKg(
  profile: UserProfile,
  bodyMetrics: BodyMetricLog[],
  weightReference: 'latest' | 'moving_avg_7d'
): number {
  const withWeight = [...bodyMetrics]
    .filter((m) => m && m.date && typeof m.weightKg === 'number' && m.weightKg > 0)
    .sort((a, b) => b.date.localeCompare(a.date));

  if (withWeight.length === 0) {
    return profile.weightKg > 0 ? profile.weightKg : 68;
  }

  if (weightReference === 'moving_avg_7d') {
    const latestDayNum = dateToDayNumber(withWeight[0].date);
    const windowLogs = withWeight.filter((l) => latestDayNum - dateToDayNumber(l.date) <= 6);
    if (windowLogs.length > 0) {
      const avg = windowLogs.reduce((sum, l) => sum + (l.weightKg || 0), 0) / windowLogs.length;
      return round1(avg);
    }
  }

  const latestMetricWeight = withWeight[0].weightKg!;
  if (profile.weightUpdatedAt && profile.weightKg > 0) {
    const profileTime = new Date(profile.weightUpdatedAt).getTime();
    const metricTime = new Date(withWeight[0].measuredAt || withWeight[0].date).getTime();
    if (!isNaN(profileTime) && !isNaN(metricTime) && profileTime > metricTime) {
      return profile.weightKg;
    }
  }
  return latestMetricWeight;
}

export function resolveLeanBodyMassKg(bodyMetrics: BodyMetricLog[]): number | undefined {
  const sorted = [...bodyMetrics]
    .filter((m) => m && m.date)
    .sort((a, b) => b.date.localeCompare(a.date));
  for (const m of sorted) {
    if (typeof m.muscleMassKg === 'number' && m.muscleMassKg > 0) {
      return round1(m.muscleMassKg);
    }
    if (
      typeof m.weightKg === 'number' &&
      m.weightKg > 0 &&
      typeof m.bodyFatPct === 'number' &&
      m.bodyFatPct > 0 &&
      m.bodyFatPct < 70
    ) {
      return round1(m.weightKg * (1 - m.bodyFatPct / 100));
    }
  }
  return undefined;
}

/**
 * 筋トレセッションの推定アクティブ消費カロリー (HealthSyncService と同一ロジック)
 */
export function estimateStrengthSessionActiveCalories(session: WorkoutSession, weightKg: number): number {
  const totalSets = (session.exercises || []).reduce(
    (sum, ex) => sum + (ex.sets ? ex.sets.length : 0),
    0
  );
  if (totalSets === 0) return 0;

  let durationMinutes = Math.max(10, totalSets * 2);
  const start = new Date(session.startedAt);
  const end = session.endedAt ? new Date(session.endedAt) : null;
  if (end && !isNaN(start.getTime()) && !isNaN(end.getTime())) {
    const diffMin = Math.floor((end.getTime() - start.getTime()) / 60000);
    if (diffMin >= 3 && diffMin <= 120) {
      durationMinutes = diffMin;
    }
  }
  const safeWeight = weightKg > 0 ? weightKg : 68;
  return Math.max(15, Math.round(1.05 * (4.5 - 1.0) * safeWeight * (durationMinutes / 60)));
}

export function calculateDailyExerciseCalories(
  dateKey: string,
  sessions: WorkoutSession[],
  cardioLogs: CardioLog[],
  weightKg: number
): number {
  const cardioSum = cardioLogs
    .filter((c) => getLocalDateKey(c.endedAt) === dateKey)
    .reduce((sum, c) => sum + (Number(c.calories) || 0), 0);

  const strengthSum = sessions
    .filter((s) => getLocalDateKey(s.startedAt) === dateKey && s.exercises && s.exercises.length > 0)
    .reduce((sum, s) => sum + estimateStrengthSessionActiveCalories(s, weightKg), 0);

  return Math.round(cardioSum + strengthSum);
}

export function calculateDailyNutritionTargets(params: {
  profile: UserProfile;
  goal: NutritionGoalConfig;
  bodyMetrics: BodyMetricLog[];
  exerciseCalories?: number;
  referenceDateKey?: string;
}): DailyNutritionTargetResult {
  const { profile, goal, bodyMetrics, exerciseCalories = 0, referenceDateKey } = params;
  const gender: Gender = profile.gender || 'male';
  const heightCm = profile.heightCm > 0 ? profile.heightCm : 172;
  const age = calculateAge(profile.birthDate, profile.age ?? 30);
  const activityLevel: ActivityLevel = profile.activityLevel || 'light';
  const effectiveWeightKg = resolveEffectiveWeightKg(profile, bodyMetrics, goal.weightReference);
  const leanBodyMassKg = resolveLeanBodyMassKg(bodyMetrics);

  // 1. 基礎代謝 (BMR)
  let usedFormula: 'mifflin' | 'katch_mcardle' = 'mifflin';
  let bmr = 0;
  if (goal.bmrFormula === 'katch_mcardle' && leanBodyMassKg && leanBodyMassKg > 0) {
    usedFormula = 'katch_mcardle';
    bmr = Math.round(370 + 21.6 * leanBodyMassKg);
  } else {
    const genderOffset = gender === 'male' ? 5 : -161;
    bmr = Math.round(10 * effectiveWeightKg + 6.25 * heightCm - 5 * age + genderOffset);
  }

  // 2. 維持カロリー (TDEE)
  const multiplier = ACTIVITY_LEVEL_META[activityLevel]?.multiplier || 1.375;
  const tdee = Math.round(bmr * multiplier);

  // 3. 目標摂取カロリー（減量目標反映）
  let dailyDeltaKcal = 0;
  let remainingDaysToTarget: number | undefined;
  let baseTargetCalories = tdee;

  if (goal.goalMode === 'manual' && goal.manualCalories && goal.manualCalories > 0) {
    baseTargetCalories = Math.round(goal.manualCalories);
    dailyDeltaKcal = baseTargetCalories - tdee;
  } else if (goal.goalMode === 'target_date' && goal.targetWeightKg && goal.targetDate) {
    const todayKey = referenceDateKey || getLocalDateKey();
    const diffDays = Math.max(1, dateToDayNumber(goal.targetDate) - dateToDayNumber(todayKey));
    remainingDaysToTarget = diffDays;
    const weightDelta = goal.targetWeightKg - effectiveWeightKg;
    dailyDeltaKcal = Math.round((weightDelta * 7200) / diffDays);
    baseTargetCalories = Math.max(800, Math.round(tdee + dailyDeltaKcal));
  } else {
    const weeklyKg = Number.isFinite(goal.weeklyWeightChangeKg) ? goal.weeklyWeightChangeKg : -0.5;
    dailyDeltaKcal = Math.round((weeklyKg * 7200) / 7);
    baseTargetCalories = Math.max(800, Math.round(tdee + dailyDeltaKcal));
  }

  const effectiveTargetCalories = goal.addExerciseCalories
    ? Math.round(baseTargetCalories + exerciseCalories)
    : baseTargetCalories;

  // 4. 目標 PFC 算出
  let targetProteinG = 0;
  let targetFatG = 0;
  let targetCarbsG = 0;

  if (goal.pfcMode === 'manual') {
    targetProteinG = round1(goal.manualProteinG ?? effectiveWeightKg * 2.0);
    targetFatG = round1(goal.manualFatG ?? (effectiveTargetCalories * 0.25) / 9);
    targetCarbsG = round1(
      goal.manualCarbsG ?? Math.max(0, (effectiveTargetCalories - targetProteinG * 4 - targetFatG * 9) / 4)
    );
  } else if (goal.pfcMode === 'ratio') {
    const pPct = Math.max(0, goal.proteinRatioPct || 30);
    const fPct = Math.max(0, goal.fatRatioPct || 25);
    const cPct = Math.max(0, goal.carbRatioPct || 45);
    const pctSum = pPct + fPct + cPct || 100;
    targetProteinG = round1((effectiveTargetCalories * (pPct / pctSum)) / 4);
    targetFatG = round1((effectiveTargetCalories * (fPct / pctSum)) / 9);
    targetCarbsG = round1((effectiveTargetCalories * (cPct / pctSum)) / 4);
  } else {
    // トレーニー標準: 体重倍率でPを確保 ➔ Fは総カロリー比率 ➔ 残りをCへ
    const pPerKg = Math.max(0.8, Math.min(3.5, goal.proteinPerKg || 2.0));
    const fRatio = Math.max(10, Math.min(50, goal.fatRatioPct || 25));
    targetProteinG = round1(effectiveWeightKg * pPerKg);
    targetFatG = round1((effectiveTargetCalories * (fRatio / 100)) / 9);
    const remainingKcal = Math.max(0, effectiveTargetCalories - targetProteinG * 4 - targetFatG * 9);
    targetCarbsG = round1(remainingKcal / 4);
  }

  const saltLimitG = round1(goal.saltLimitG > 0 ? goal.saltLimitG : gender === 'male' ? 7.5 : 6.5);
  const fiberTargetG = round1(goal.fiberTargetG > 0 ? goal.fiberTargetG : gender === 'male' ? 21 : 18);

  return {
    age,
    gender,
    heightCm,
    effectiveWeightKg,
    leanBodyMassKg,
    usedFormula,
    bmr,
    tdee,
    dailyDeltaKcal,
    baseTargetCalories,
    effectiveTargetCalories,
    exerciseCalories,
    targetProteinG,
    targetFatG,
    targetCarbsG,
    saltLimitG,
    fiberTargetG,
    isBelowBmr: baseTargetCalories < bmr,
    remainingDaysToTarget,
  };
}

export function summarizeMealItems(items: MealLogItem[]): NutritionSummaryTotals {
  return items.reduce<NutritionSummaryTotals>(
    (acc, item) => ({
      calories: Math.round(acc.calories + (Number(item.calories) || 0)),
      proteinG: round1(acc.proteinG + (Number(item.proteinG) || 0)),
      fatG: round1(acc.fatG + (Number(item.fatG) || 0)),
      carbsG: round1(acc.carbsG + (Number(item.carbsG) || 0)),
      saltG: round2(acc.saltG + (Number(item.saltG) || 0)),
      fiberG: round1(acc.fiberG + (Number(item.fiberG) || 0)),
      itemCount: acc.itemCount + 1,
    }),
    { calories: 0, proteinG: 0, fatG: 0, carbsG: 0, saltG: 0, fiberG: 0, itemCount: 0 }
  );
}

export function scaleMealItemByServings(item: MealLogItem, nextServings: number): MealLogItem {
  const safePrev = item.servings > 0 ? item.servings : 1;
  const safeNext = Math.max(0.01, Math.min(999, round2(nextServings)));

  // 初回変更時に 1.0x 基準の栄養素を確定保持することで、0.5x -> 0.8x -> 1.0x のような繰り返し変更でも丸め誤差や 0 潰れを防ぐ
  const unit = item.unitNutrition || {
    calories: (Number(item.calories) || 0) / safePrev,
    proteinG: (Number(item.proteinG) || 0) / safePrev,
    fatG: (Number(item.fatG) || 0) / safePrev,
    carbsG: (Number(item.carbsG) || 0) / safePrev,
    saltG: (Number(item.saltG) || 0) / safePrev,
    fiberG: item.fiberG !== undefined ? (Number(item.fiberG) || 0) / safePrev : undefined,
  };

  return {
    ...item,
    servings: safeNext,
    unitNutrition: unit,
    calories: Math.round(unit.calories * safeNext),
    proteinG: round1(unit.proteinG * safeNext),
    fatG: round1(unit.fatG * safeNext),
    carbsG: round1(unit.carbsG * safeNext),
    saltG: round2(unit.saltG * safeNext),
    fiberG: unit.fiberG !== undefined ? round1(unit.fiberG * safeNext) : undefined,
    updatedAt: new Date().toISOString(),
    isSyncedWithHealth: false,
  };
}

/** 食塩相当量 (g) を Appleヘルスケア用のナトリウム (mg) に換算 */
export function convertSaltGramsToSodiumMg(saltG: number): number {
  const safeSalt = Number.isFinite(saltG) && saltG > 0 ? saltG : 0;
  return Math.round((safeSalt * 1000) / 2.54);
}
