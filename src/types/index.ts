export type BodyPartId = 
  | 'chest' 
  | 'back' 
  | 'legs' 
  | 'shoulders' 
  | 'arms' 
  | 'abs' 
  | 'other';

export interface BodyPart {
  id: string;
  name: string;
  sortOrder: number;
  lastTrainedAt?: string; // ISO date string
}

export type EquipmentType = 
  | 'BARBELL' 
  | 'DUMBBELL' 
  | 'MACHINE' 
  | 'CABLE' 
  | 'BODYWEIGHT' 
  | 'OTHER';

export interface Exercise {
  id: string;
  bodyPartId: string;
  name: string;
  equipment: EquipmentType;
  note?: string;
  isCustom?: boolean;
}

export interface WorkoutSet {
  id: string;
  setNumber: number;
  weight: number; // kg
  reps: number;
  isAssisted?: boolean;
  isCompleted: boolean;
  completedAt?: string;
}

export interface WorkoutExercise {
  id: string;
  exerciseId: string;
  exerciseName: string;
  bodyPartId: string;
  orderIndex: number;
  note?: string;
  sets: WorkoutSet[];
}

export interface WorkoutSession {
  id: string;
  startedAt: string;
  endedAt?: string;
  updatedAt?: string;
  menuId?: string;
  menuName?: string;
  note?: string;
  isSyncedWithGAS?: boolean;
  isSyncedWithHealth?: boolean;
  excludedExerciseIds?: string[];
  exercises: WorkoutExercise[];
}

export interface RoutineExerciseItem {
  exerciseId: string;
  targetSets: number;
  targetReps: number;
  targetWeight?: number;
}

export interface RoutineMenu {
  id: string;
  name: string;
  targetParts: string;
  note?: string;
  exercises: RoutineExerciseItem[];
  sortOrder: number;
}

// 0: 日曜, 1: 月曜, ... 6: 土曜
export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface WeekdaySchedule {
  dayOfWeek: DayOfWeek;
  menuId: string | null;
}

export interface ExerciseMaxRecord {
  weight: number;
  reps: number;
  estimated1RM: number;
  date: string;
}

export interface PreviousExerciseLog {
  date?: string;
  sets: {
    setNumber: number;
    weight: number;
    reps: number;
  }[];
  maxWeightRecord?: ExerciseMaxRecord;
  max1RMRecord?: ExerciseMaxRecord;
}

// 有酸素運動の種別マスタ
export interface CardioType {
  id: string;
  name: string;
  defaultMets: number;
  isCustom?: boolean;
}

// 有酸素運動の記録ログ
export interface CardioLog {
  id: string;
  cardioTypeId: string;
  cardioTypeName: string;
  distanceKm: number; // 距離(km)
  durationMinutes: number; // 時間(分)
  endedAt: string; // 終了日時 (ISO)
  calories: number; // 消費カロリー (kcal, アクティブ消費カロリー自動計算)
  mets?: number; // 計算時に適用された実効METs
  note?: string;
}

export type Gender = 'male' | 'female';

export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active';

export type BmrFormula = 'mifflin' | 'katch_mcardle';

export type WeightReferenceMode = 'latest' | 'moving_avg_7d';

export type NutritionGoalMode = 'pace' | 'target_date' | 'manual';

export type PfcTargetMode = 'weight_based' | 'ratio' | 'manual';

export type MealCategory = 'breakfast' | 'lunch' | 'dinner' | 'snack';

// ユーザープロフィール (体重・身長・性別・生年月日・活動レベル)
export interface UserProfile {
  heightCm: number; // 身長 (cm)
  weightKg: number; // 体重 (kg)
  weightUpdatedAt?: string;
  profileEditedAt?: string; // ユーザーが身長・性別・生年月日・活動レベル等を明示編集した日時
  gender?: Gender;
  birthDate?: string; // "YYYY-MM-DD"
  age?: number; // 生年月日未設定時のフォールバック年齢
  activityLevel?: ActivityLevel;
}

// 減量目標・栄養目標設定
export interface NutritionGoalConfig {
  bmrFormula: BmrFormula;
  weightReference: WeightReferenceMode;
  goalMode: NutritionGoalMode;
  weeklyWeightChangeKg: number; // 例: -0.5, -0.25, 0, +0.25
  targetWeightKg?: number;
  targetDate?: string; // "YYYY-MM-DD"
  manualCalories?: number;
  pfcMode: PfcTargetMode;
  proteinPerKg: number; // 体重1kgあたりのタンパク質 (g), デフォルト 2.0
  fatRatioPct: number; // 脂質エネルギー比率 (%), デフォルト 25
  proteinRatioPct: number; // 比率指定時のP (%), デフォルト 30
  carbRatioPct: number; // 比率指定時のC (%), デフォルト 45
  manualProteinG?: number;
  manualFatG?: number;
  manualCarbsG?: number;
  saltLimitG: number; // 1日の塩分上限目標 (g)
  fiberTargetG: number; // 1日の食物繊維目標 (g)
  addExerciseCalories: boolean; // 運動消費カロリーを当日の摂取目標に上乗せするか
  updatedAt?: string;
}

// 1人前（倍率 1.0x）あたりの基準栄養素（倍率変更時の丸め誤差・情報欠落防止用）
export interface MealUnitNutrition {
  calories: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  saltG: number;
  fiberG?: number;
}

// 食事ログの1品目
export interface MealLogItem {
  id: string;
  date: string; // "YYYY-MM-DD"
  category: MealCategory;
  name: string;
  brand?: string; // 店名・メーカー名 (任意)
  servings: number; // 分量倍率 (デフォルト 1)
  calories: number; // kcal
  proteinG: number; // g
  fatG: number; // g
  carbsG: number; // g
  saltG: number; // 食塩相当量 (g)
  fiberG?: number; // 食物繊維 (g, 任意)
  unitNutrition?: MealUnitNutrition;
  loggedAt: string; // ISO datetime
  updatedAt?: string; // ISO datetime (同期競合解決用)
  isSyncedWithHealth?: boolean;
  note?: string;
  source?: 'manual' | 'myfood' | 'ai_text' | 'ai_image' | 'web_search' | 'copy';
}

// 定番セット内の構成品目
export interface FoodSetSubItem {
  name: string;
  calories: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  saltG: number;
  fiberG?: number;
}

// マイフード & 定番セット & Web登録食品マスタ
export interface FoodMasterItem {
  id: string;
  name: string;
  brand?: string; // 店名・メーカー・チェーン名 (例: セブンイレブン, 吉野家, ザバス)
  amountLabel?: string; // 基準量 (例: 並盛, 1袋, 1個)
  sourceUrl?: string; // Web検索で参照した公式ページURL
  sourceTitle?: string; // 参照元サイト名・ページタイトル
  isWebVerified?: boolean; // Google検索グラウンディングで取得した公称情報か
  isMealSet?: boolean;
  defaultCategory?: MealCategory;
  calories: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  saltG: number;
  fiberG?: number;
  usageCount: number;
  lastUsedAt?: string;
  updatedAt?: string;
  items?: FoodSetSubItem[];
}

// 体組成・体重推移ログ (Appleヘルスケアから取得)
export interface BodyMetricLog {
  id: string; // "body-YYYY-MM-DD"
  date: string; // "YYYY-MM-DD"
  weightKg?: number; // 体重 (kg)
  muscleMassKg?: number; // 筋肉量 / 除脂肪体重 (kg)
  bodyFatPct?: number; // 体脂肪率 (%)
  measuredAt: string; // 計測・取得日時 (ISO)
  note?: string;
}

export interface CardioShortcutsConfig {
  run?: string;
  cycle?: string;
  walk?: string;
}

export interface AppSettings {
  profile: UserProfile;
  gasWebAppUrl: string;
  appleShortcutName: string;
  cardioShortcutName?: string;
  cardioShortcuts?: CardioShortcutsConfig;
  nutritionShortcutName?: string;
  geminiModel?: string;
  autoImportStoreMenu?: boolean; // 初回Web検索した店名の定番メニューを裏側で自動DB追加するか
  weightUnit: 'kg' | 'lb';
  hapticsEnabled: boolean;
  autoSyncGAS: boolean;
}
