import React, { useState } from 'react';
import { Activity, Flame, Plus, Check, Calendar, Smartphone, RefreshCw } from 'lucide-react';
import { CardioType, CardioLog, UserProfile, AppSettings } from '../types';
import { calculateCardioCaloriesDetails } from '../services/calorieCalculator';
import { HealthSyncService } from '../services/healthSync';
import { GasApiService } from '../services/gasApi';
import { StorageService } from '../services/storage';

interface CardioPageProps {
  cardioTypes: CardioType[];
  cardioLogs?: CardioLog[];
  userProfile: UserProfile;
  settings?: AppSettings;
  cardioShortcutName?: string;
  onSaveCardioLog: (log: CardioLog) => void;
  onAddCardioType: (type: CardioType) => void;
  onDeleteCardioLog?: (logId: string) => void;
}

export const CardioPage: React.FC<CardioPageProps> = ({
  cardioTypes,
  userProfile,
  settings,
  cardioShortcutName = 'CardioLoggerSync',
  onSaveCardioLog,
  onAddCardioType,
}) => {
  const [selectedTypeId, setSelectedTypeId] = useState<string>('');
  const [distance, setDistance] = useState<string>('');
  const [duration, setDuration] = useState<string>('');
  const [endedAt, setEndedAt] = useState<string>(() => {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    return now.toISOString().slice(0, 16);
  });
  const [note, setNote] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [isSavedSuccess, setIsSavedSuccess] = useState(false);
  const [syncToHealth, setSyncToHealth] = useState(true);

  // 数字のみの入力制限ハンドラー
  const handleDistanceChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (val === '' || /^\d*\.?\d*$/.test(val)) {
      setDistance(val);
    }
  };

  const handleDurationChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (val === '' || /^\d*\.?\d*$/.test(val)) {
      setDuration(val);
    }
  };

  // 新規種別追加
  const [isAddingType, setIsAddingType] = useState<boolean>(false);
  const [newTypeName, setNewTypeName] = useState<string>('');
  const [newTypeMets, setNewTypeMets] = useState<string>('7.0');

  const currentType = cardioTypes.find(t => t.id === selectedTypeId) || null;
  const distanceNum = parseFloat(distance) || 0;
  const durationNum = parseFloat(duration) || 0;

  // 種別（ランニング/サイクリング/ウォーキング/その他）に応じたショートカット名
  const targetShortcutName = HealthSyncService.getCardioShortcutName(
    currentType?.id || '',
    currentType?.name || '',
    settings || { cardioShortcutName }
  );

  const effectiveWeightKg = userProfile.weightKg > 0 ? userProfile.weightKg : 68;

  const calcDetails = currentType
    ? calculateCardioCaloriesDetails({
        cardioTypeId: currentType.id,
        cardioTypeName: currentType.name,
        defaultMets: currentType.defaultMets || 6.0,
        isCustom: currentType.isCustom,
        distanceKm: distanceNum,
        durationMinutes: durationNum,
        weightKg: effectiveWeightKg,
      })
    : null;

  const calculatedCalories = calcDetails ? calcDetails.calories : 0;

  const handleSave = async (shouldSyncHealth: boolean = true) => {
    if (isSaving || isSavedSuccess) return;
    if (!currentType) {
      alert('運動種別（ランニング・サイクリング・ウォーキング等）を選択してください');
      return;
    }
    if (durationNum <= 0) {
      alert('運動時間（分）を入力してください');
      return;
    }

    setIsSaving(true);

    // 触感フィードバック (設定がONの場合のみ)
    if (settings?.hapticsEnabled !== false && typeof navigator !== 'undefined' && navigator.vibrate) {
      try { navigator.vibrate([20, 50, 20]); } catch (_) {}
    }

    const safeEndedAt = (() => {
      try {
        const formatted = endedAt.length === 16 ? `${endedAt}:00` : endedAt;
        const d = new Date(formatted);
        return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
      } catch (_) {
        return new Date().toISOString();
      }
    })();

    const newLog: CardioLog = {
      id: `cardio-${Date.now()}`,
      cardioTypeId: currentType.id,
      cardioTypeName: currentType.name,
      distanceKm: distanceNum,
      durationMinutes: durationNum,
      endedAt: safeEndedAt,
      calories: calculatedCalories,
      mets: calcDetails ? Math.round(calcDetails.effectiveMets * 10) / 10 : undefined,
      note: note.trim() || undefined,
    };

    // まずローカルストレージに即時保存（ショートカット遷移等で中断されても消えないようにする）
    StorageService.addCardioLog(newLog);

    try {
      // ショートカット遷移でSafariがバックグラウンド化する前にGAS送信を完了させる
      const latestSettings = StorageService.getSettings();
      if (latestSettings.gasWebAppUrl) {
        await GasApiService.syncCardioLog(latestSettings.gasWebAppUrl, newLog);
      }
    } catch (e) {
      console.error('有酸素ログのGAS送信エラー:', e);
    } finally {
      setIsSaving(false);
    }

    setIsSavedSuccess(true);

    if (shouldSyncHealth) {
      HealthSyncService.triggerCardioShortcut(newLog, targetShortcutName);
    }

    onSaveCardioLog(newLog);
    setTimeout(() => setIsSavedSuccess(false), 2000);
  };

  const handleAddNewType = () => {
    if (!newTypeName.trim()) return;
    const mets = parseFloat(newTypeMets) || 6.0;
    const newType: CardioType = {
      id: `cardio-custom-${Date.now()}`,
      name: newTypeName.trim(),
      defaultMets: mets,
      isCustom: true,
    };
    onAddCardioType(newType);
    setSelectedTypeId(newType.id);
    setNewTypeName('');
    setIsAddingType(false);
  };

  return (
    <div className="pb-28 px-4 pt-3 max-w-lg mx-auto space-y-3.5">
      {/* ヘッダー */}
      <div className="flex items-center gap-2 px-0.5">
        <h2 className="text-[15px] font-semibold text-white tracking-tight">有酸素運動の記録</h2>
      </div>

      {/* 記録カード */}
      <div className="bg-dark-850 border border-dark-800 rounded-2xl p-4 space-y-4">
        {/* 種別選択 */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-slate-400">運動種別</label>
              {!currentType && (
                <span className="text-[10px] px-2 py-0.5 rounded-md bg-dark-800 text-slate-300 border border-dark-700 font-medium">
                  選択してください
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setIsAddingType(!isAddingType)}
              className="text-[11px] text-slate-300 hover:text-white flex items-center gap-1 font-medium"
            >
              <Plus className="w-3 h-3" />
              <span>種別を追加</span>
            </button>
          </div>

          {/* 新規種別追加フォーム */}
          {isAddingType && (
            <div className="p-3 rounded-xl bg-dark-800 border border-dark-700 mb-3 space-y-2">
              <div className="text-[11px] font-semibold text-white">新しい有酸素種別を追加</div>
              <input
                type="text"
                value={newTypeName}
                onChange={(e) => setNewTypeName(e.target.value)}
                placeholder="例: 水泳、ステアマスター"
                className="w-full bg-dark-900 border border-dark-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-slate-400"
              />
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400">METs基準値:</span>
                <input
                  type="number"
                  step="0.1"
                  value={newTypeMets}
                  onChange={(e) => setNewTypeMets(e.target.value)}
                  className="w-20 bg-dark-850 border border-dark-700 rounded-xl px-2.5 py-1.5 text-xs text-white font-mono"
                />
                <button
                  type="button"
                  onClick={handleAddNewType}
                  className="ml-auto px-4 py-1.5 bg-white hover:bg-slate-200 text-dark-950 font-semibold text-xs rounded-lg active:scale-95"
                >
                  追加
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            {cardioTypes.map((type) => {
              const isSelected = selectedTypeId === type.id;
              const isRun = type.id === 'cardio-run' || type.name.includes('ランニング') || type.name.includes('ラン');
              const isCycle = type.id === 'cardio-cycle' || type.name.includes('サイクリング') || type.name.includes('バイク') || type.name.includes('自転車');
              const isWalk = type.id === 'cardio-walk' || type.name.includes('ウォーキング') || type.name.includes('歩');

              const cardStyle = isSelected
                ? 'border border-white bg-dark-800 text-white'
                : 'border border-dark-800 bg-dark-850 text-slate-400 hover:bg-dark-800 hover:text-slate-200';

              const badgeStyle = isSelected
                ? 'bg-white text-dark-950'
                : 'bg-dark-800 text-slate-400';

              return (
                <button
                  key={type.id}
                  type="button"
                  onClick={() => setSelectedTypeId(type.id)}
                  className={`flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-xl text-xs font-medium transition-colors text-center active:scale-95 ${cardStyle}`}
                >
                  <div className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${badgeStyle}`}>
                    {isRun ? (
                      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="15" cy="4" r="2" />
                        <path d="M10.5 9.5 7 12l2.5 3.5" />
                        <path d="m13 9.5 3.5 2.5 2.5-1.5" />
                        <path d="m8 18-3 2" />
                        <path d="m14 14-2 3.5 3.5 3.5" />
                        <path d="m10.5 9.5 3.5 4.5" />
                      </svg>
                    ) : isCycle ? (
                      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="18.5" cy="17.5" r="3.5" />
                        <circle cx="5.5" cy="17.5" r="3.5" />
                        <circle cx="15" cy="5" r="1" />
                        <path d="M12 17.5V14l-3-3 4-3 2 3h2" />
                      </svg>
                    ) : isWalk ? (
                      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="13" cy="4.5" r="2" />
                        <path d="m11.5 9.5-2.5 3 2 2.5" />
                        <path d="m11.5 9.5 3 3 2.5 1" />
                        <path d="m10 15-2 5" />
                        <path d="m13 14.5 2.5 5.5" />
                      </svg>
                    ) : (
                      <Activity className="w-5 h-5" />
                    )}
                  </div>
                  <span className="truncate w-full">{type.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 時間 ＆ 距離 */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              時間 (分)
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={duration}
              onChange={handleDurationChange}
              placeholder="0"
              className="w-full bg-dark-900 border border-dark-700 rounded-xl px-3.5 py-3 text-lg font-mono font-semibold text-white focus:outline-none focus:border-slate-400 text-center"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">
              距離 (km)
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={distance}
              onChange={handleDistanceChange}
              placeholder="0.0"
              className="w-full bg-dark-900 border border-dark-700 rounded-xl px-3.5 py-3 text-lg font-mono font-semibold text-white focus:outline-none focus:border-slate-400 text-center"
            />
          </div>
        </div>

        {/* 終了日時 */}
        <div className="min-w-0">
          <label className="block text-xs font-medium text-slate-400 mb-1 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <span>終了日時</span>
          </label>
          <div className="w-full overflow-hidden bg-dark-900 border border-dark-700 rounded-xl focus-within:border-slate-400">
            <input
              type="datetime-local"
              value={endedAt}
              onChange={(e) => setEndedAt(e.target.value)}
              className="block w-full max-w-full min-w-0 box-border appearance-none bg-transparent border-0 px-3.5 py-2.5 text-xs text-white focus:outline-none font-mono"
            />
          </div>
        </div>

        {/* カロリー自動計算カード */}
        <div className="bg-dark-900 border border-dark-800 rounded-xl p-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-dark-800 border border-dark-700 flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4 text-slate-300" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-200">推定消費カロリー (アクティブ)</div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {calcDetails && durationNum > 0 ? (
                  calcDetails.usedDynamicSpeed && calcDetails.speedKmH !== null ? (
                    `体重 ${effectiveWeightKg}kg · 時速 ${calcDetails.speedKmH.toFixed(1)}km/h (${calcDetails.effectiveMets.toFixed(1)} METs)`
                  ) : calcDetails.isSpeedOutOfRange ? (
                    `体重 ${effectiveWeightKg}kg · 速度範囲外のため基準 ${calcDetails.effectiveMets.toFixed(1)} METs`
                  ) : (
                    `体重 ${effectiveWeightKg}kg · 基準 ${calcDetails.effectiveMets.toFixed(1)} METs`
                  )
                ) : (
                  `体重 ${effectiveWeightKg}kg 基準（安静時代謝を除く純消費）`
                )}
              </div>
            </div>
          </div>
          <div className="text-right shrink-0 pl-2">
            <div className="text-2xl font-mono font-semibold text-white">
              {calculatedCalories} <span className="text-xs font-normal text-slate-400">kcal</span>
            </div>
          </div>
        </div>

        {/* メモ */}
        <div>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="メモ (任意: トレッドミル傾斜2%、心拍140等)"
            className="w-full bg-dark-900 border border-dark-700 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-slate-400"
          />
        </div>

        {/* 保存アクション */}
        <div className="space-y-3 pt-1">
          {/* Appleヘルスケア連携トグル */}
          <div className="flex items-center justify-between px-3 py-2 bg-dark-900 rounded-xl border border-dark-800">
            <div className="flex items-center gap-2">
              <Smartphone className={`w-4 h-4 transition-colors ${syncToHealth ? 'text-brand-neon' : 'text-slate-500'}`} />
              <span className="text-xs font-medium text-slate-300">Appleヘルスケアに連携</span>
            </div>
            <button
              type="button"
              onClick={() => setSyncToHealth(!syncToHealth)}
              className={`w-11 h-6 rounded-full transition-colors relative flex items-center p-0.5 active:scale-95 ${
                syncToHealth ? 'bg-brand-neon' : 'bg-dark-750'
              }`}
              aria-label="Appleヘルスケア連携の切り替え"
            >
              <span
                className={`block w-5 h-5 rounded-full bg-dark-950 transition-transform ${
                  syncToHealth ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* メイン保存ボタン */}
          <button
            type="button"
            onClick={() => handleSave(syncToHealth)}
            disabled={isSaving || isSavedSuccess}
            className={`w-full py-3.5 rounded-xl font-semibold text-sm transition-colors flex items-center justify-center gap-2 active:scale-98 ${
              isSavedSuccess
                ? 'bg-brand-neon text-dark-950'
                : 'bg-white hover:bg-slate-200 disabled:opacity-60 text-dark-950'
            }`}
          >
            {isSaving ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>スプレッドシートへ保存中...</span>
              </>
            ) : isSavedSuccess ? (
              <>
                <Check className="w-4 h-4 stroke-[3]" />
                <span>保存しました！</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>有酸素運動を記録</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
