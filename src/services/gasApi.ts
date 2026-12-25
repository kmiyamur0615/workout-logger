import {
  WorkoutSession,
  CardioLog,
  CardioType,
  Exercise,
  WeekdaySchedule,
  RoutineMenu,
  UserProfile,
  BodyMetricLog,
  MealLogItem,
  FoodMasterItem,
  NutritionGoalConfig,
} from '../types';

export const GasApiService = {
  // スプレッドシートからマスタ・履歴取得 (doGet)
  async fetchSpreadsheetData(gasUrl: string) {
    if (!gasUrl) {
      throw new Error('GAS Web App URLが設定されていません');
    }

    try {
      const separator = gasUrl.includes('?') ? '&' : '?';
      const noCacheUrl = `${gasUrl.trim()}${separator}_t=${Date.now()}`;
      const response = await fetch(noCacheUrl, {
        method: 'GET',
        mode: 'cors',
        cache: 'no-store',
        redirect: 'follow',
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();
      return data;
    } catch (err: any) {
      console.error('GAS fetchSpreadsheetData error:', err);
      if (err.message && err.message.includes('HTTP')) {
        throw err;
      }
      throw new Error(
        'GASへの接続に失敗しました (Load failed)。通信環境をご確認のうえ再度お試しください。'
      );
    }
  },

  // ワークアウト終了時にセッション＋全セットを一括送信 (doPost)
  async syncWorkoutSession(gasUrl: string, session: WorkoutSession): Promise<boolean> {
    if (!gasUrl) {
      console.warn('GAS URLが未設定のため、ローカル保存のみ完了しました。');
      return false;
    }

    try {
      const payload = {
        action: 'SAVE_WORKOUT',
        session: {
          id: session.id,
          startedAt: session.startedAt,
          endedAt: session.endedAt || new Date().toISOString(),
          menuName: session.menuName || 'フリーワークアウト',
          note: session.note || '',
        },
        sets: session.exercises.flatMap(ex => 
          ex.sets.map(s => ({
            sessionId: session.id,
            exerciseName: ex.exerciseName,
            setNumber: s.setNumber,
            weight: s.weight,
            reps: s.reps,
            isCompleted: s.isCompleted,
            isAssisted: s.isAssisted,
            completedAt: s.completedAt || new Date().toISOString()
          }))
        )
      };

      const response = await fetch(gasUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        console.error('GAS送信失敗:', response.statusText);
        return false;
      }

      const resJson = await response.json();
      return resJson.status === 'success';
    } catch (err) {
      console.error('GAS同期エラー:', err);
      return false;
    }
  },

  // 有酸素運動ログの送信
  async syncCardioLog(gasUrl: string, log: CardioLog): Promise<boolean> {
    if (!gasUrl) return false;

    try {
      const payload = {
        action: 'SAVE_CARDIO',
        cardio: log
      };

      const response = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });

      if (!response.ok) return false;
      const resJson = await response.json();
      return resJson.status === 'success';
    } catch (err) {
      console.error('GAS有酸素同期エラー:', err);
      return false;
    }
  },

  // 新規筋トレ種目の送信
  async syncNewExercise(gasUrl: string, exercise: Exercise): Promise<boolean> {
    if (!gasUrl) return false;

    try {
      const payload = {
        action: 'ADD_EXERCISE',
        exercise
      };

      const response = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });

      if (!response.ok) return false;
      const resJson = await response.json();
      return resJson.status === 'success';
    } catch (err) {
      console.error('GAS種目追加同期エラー:', err);
      return false;
    }
  },

  // 曜日別デフォルトスケジュールの送信
  async syncSchedule(gasUrl: string, schedule: WeekdaySchedule[]): Promise<boolean> {
    if (!gasUrl) return false;

    try {
      const payload = {
        action: 'SAVE_SCHEDULE',
        schedule
      };

      const response = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });

      if (!response.ok) return false;
      const resJson = await response.json();
      return resJson.status === 'success';
    } catch (err) {
      console.error('GASスケジュール同期エラー:', err);
      return false;
    }
  },

  // メニューテンプレートの送信
  async syncMenus(gasUrl: string, routineMenus: RoutineMenu[]): Promise<boolean> {
    if (!gasUrl) return false;

    try {
      const payload = {
        action: 'SAVE_MENUS',
        routineMenus
      };

      const response = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });

      if (!response.ok) return false;
      const resJson = await response.json();
      return resJson.status === 'success';
    } catch (err) {
      console.error('GASメニュー同期エラー:', err);
      return false;
    }
  },

  // 身体データ（身長・体重・性別・生年月日・活動レベル）の送信
  async syncProfile(
    gasUrl: string,
    profile: UserProfile,
    options?: { weightOnly?: boolean }
  ): Promise<boolean> {
    if (!gasUrl || !profile) return false;

    try {
      const payload = {
        action: 'SAVE_PROFILE',
        profile,
        weightOnly: Boolean(options?.weightOnly),
      };

      const response = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });

      if (!response.ok) return false;
      const resJson = await response.json();
      return resJson.status === 'success';
    } catch (err) {
      console.error('GAS身体データ同期エラー:', err);
      return false;
    }
  },

  // 有酸素種別マスタの送信
  async syncCardioTypes(gasUrl: string, cardioTypes: CardioType[]): Promise<boolean> {
    if (!gasUrl || !Array.isArray(cardioTypes)) return false;

    try {
      const payload = {
        action: 'SAVE_CARDIO_TYPES',
        cardioTypes
      };

      const response = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });

      if (!response.ok) return false;
      const resJson = await response.json();
      return resJson.status === 'success';
    } catch (err) {
      console.error('GAS有酸素種別マスタ同期エラー:', err);
      return false;
    }
  },

  // 体組成ログ（体重・筋肉量・体脂肪率）の一括送信・更新
  async syncBodyMetrics(gasUrl: string, metrics: BodyMetricLog[]): Promise<boolean> {
    if (!gasUrl || !Array.isArray(metrics) || metrics.length === 0) return false;

    try {
      const payload = {
        action: 'SAVE_BODY_METRICS',
        metrics,
      };

      const response = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) return false;
      const resJson = await response.json();
      return resJson.status === 'success';
    } catch (err) {
      console.error('GAS体組成ログ同期エラー:', err);
      return false;
    }
  },

  // 体組成ログの削除同期
  async deleteBodyMetric(gasUrl: string, date: string): Promise<boolean> {
    if (!gasUrl || !date) return false;

    try {
      const payload = {
        action: 'DELETE_BODY_METRIC',
        date,
      };

      const response = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) return false;
      const resJson = await response.json();
      return resJson.status === 'success';
    } catch (err) {
      console.error('GAS体組成ログ削除同期エラー:', err);
      return false;
    }
  },

  // 食事ログの保存・更新同期
  async syncMealLogs(gasUrl: string, mealLogs: MealLogItem[]): Promise<boolean> {
    if (!gasUrl || !Array.isArray(mealLogs) || mealLogs.length === 0) return false;

    try {
      const payload = {
        action: 'SAVE_MEAL_LOGS',
        mealLogs,
      };

      const response = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) return false;
      const resJson = await response.json();
      return resJson.status === 'success';
    } catch (err) {
      console.error('GAS食事ログ同期エラー:', err);
      return false;
    }
  },

  // 食事ログの削除同期
  async deleteMealLog(gasUrl: string, itemId: string): Promise<boolean> {
    if (!gasUrl || !itemId) return false;

    try {
      const payload = {
        action: 'DELETE_MEAL_LOG',
        itemId,
      };

      const response = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) return false;
      const resJson = await response.json();
      return resJson.status === 'success';
    } catch (err) {
      console.error('GAS食事ログ削除同期エラー:', err);
      return false;
    }
  },

  // マイフード・定番セットマスタの同期
  async syncFoodMasters(gasUrl: string, foodMasters: FoodMasterItem[]): Promise<boolean> {
    if (!gasUrl || !Array.isArray(foodMasters)) return false;

    try {
      const payload = {
        action: 'SAVE_FOOD_MASTERS',
        foodMasters,
      };

      const response = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) return false;
      const resJson = await response.json();
      return resJson.status === 'success';
    } catch (err) {
      console.error('GASマイフード同期エラー:', err);
      return false;
    }
  },

  // 減量・栄養目標設定の同期
  async syncNutritionGoal(gasUrl: string, goal: NutritionGoalConfig): Promise<boolean> {
    if (!gasUrl || !goal) return false;

    try {
      const payload = {
        action: 'SAVE_NUTRITION_GOAL',
        goal,
      };

      const response = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) return false;
      const resJson = await response.json();
      return resJson.status === 'success';
    } catch (err) {
      console.error('GAS栄養目標同期エラー:', err);
      return false;
    }
  },

  // GASプロキシ経由での Gemini AI 栄養推定 / Web検索グラウンディング
  async estimateNutritionViaGas(
    gasUrl: string,
    params: {
      text?: string;
      imageBase64?: string;
      imageMimeType?: string;
      model?: string;
      prompt: string;
      useWebSearch?: boolean;
      maxOutputTokens?: number;
    }
  ): Promise<{
    result: any;
    groundingSources?: { uri: string; title?: string }[];
    usedWebSearch?: boolean;
    fallbackNotice?: string;
    usedModel?: string;
  }> {
    if (!gasUrl) {
      throw new Error('GAS Web App URLが設定されていません');
    }

    const payload = {
      action: 'ESTIMATE_NUTRITION',
      text: params.text || '',
      imageBase64: params.imageBase64 || '',
      imageMimeType: params.imageMimeType || 'image/jpeg',
      model: params.model || 'gemini-flash-lite-latest',
      prompt: params.prompt,
      useWebSearch: Boolean(params.useWebSearch),
      maxOutputTokens: params.maxOutputTokens || 0,
    };

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 30000);
    let response: Response;
    try {
      response = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw new Error('AI解析がタイムアウトしました（30秒）。通信環境を確認してもう一度お試しください。');
      }
      throw new Error('AIサーバーへの接続に失敗しました。通信環境を確認して再度お試しください。');
    } finally {
      window.clearTimeout(timer);
    }

    if (!response.ok) {
      throw new Error(`GAS通信エラー: HTTP ${response.status}`);
    }

    const resJson = await response.json();
    if (resJson.status !== 'success') {
      const err: any = new Error(resJson.message || 'GAS経由のAI栄養推定に失敗しました');
      err.httpCode = resJson.httpCode;
      err.toolError = Boolean(resJson.toolError);
      throw err;
    }
    return {
      result: resJson.result,
      groundingSources: Array.isArray(resJson.groundingSources) ? resJson.groundingSources : undefined,
      usedWebSearch: typeof resJson.usedWebSearch === 'boolean' ? resJson.usedWebSearch : undefined,
      fallbackNotice: typeof resJson.fallbackNotice === 'string' ? resJson.fallbackNotice : undefined,
      usedModel: typeof resJson.usedModel === 'string' ? resJson.usedModel : undefined,
    };
  },

  // GAS経由で公式栄養ページ URL / PDF / 表テキストを一括解析 (案3)
  async importNutritionBulkViaGas(
    gasUrl: string,
    params: {
      url?: string;
      fileBase64?: string;
      fileMimeType?: string;
      rawText?: string;
      brand?: string;
      categoryHint?: string;
      model?: string;
      prompt: string;
    }
  ): Promise<{
    result: any;
    groundingSources?: { uri: string; title?: string }[];
    fetchMode?: string;
    usedWebSearch?: boolean;
    fallbackNotice?: string;
  }> {
    if (!gasUrl) {
      throw new Error('GAS Web App URLが設定されていません');
    }

    const payload = {
      action: 'IMPORT_NUTRITION_BULK',
      url: params.url || '',
      fileBase64: params.fileBase64 || '',
      fileMimeType: params.fileMimeType || 'application/pdf',
      rawText: params.rawText || '',
      brand: params.brand || '',
      categoryHint: params.categoryHint || '',
      model: params.model || 'gemini-flash-lite-latest',
      prompt: params.prompt,
    };

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 45000);
    let response: Response;
    try {
      response = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw new Error('一括取り込みがタイムアウトしました（45秒）。PDFサイズやURLを確認して再度お試しください。');
      }
      throw new Error('GASサーバーへの接続に失敗しました。通信環境を確認して再度お試しください。');
    } finally {
      window.clearTimeout(timer);
    }

    if (!response.ok) {
      throw new Error(`GAS通信エラー: HTTP ${response.status}`);
    }

    const resJson = await response.json();
    if (resJson.status !== 'success') {
      const err: any = new Error(resJson.message || 'GAS経由の一括栄養取り込みに失敗しました');
      err.httpCode = resJson.httpCode;
      err.toolError = Boolean(resJson.toolError);
      throw err;
    }
    return {
      result: resJson.result,
      groundingSources: Array.isArray(resJson.groundingSources) ? resJson.groundingSources : undefined,
      fetchMode: resJson.fetchMode,
      usedWebSearch: typeof resJson.usedWebSearch === 'boolean' ? resJson.usedWebSearch : undefined,
      fallbackNotice: typeof resJson.fallbackNotice === 'string' ? resJson.fallbackNotice : undefined,
    };
  },
};
