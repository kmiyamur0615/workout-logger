import React, { useState, useEffect } from 'react';
import { Plus, Trash2, CornerDownRight } from 'lucide-react';
import { WorkoutExercise, WorkoutSet } from '../types';
import { PreviousLogsFloat } from './PreviousLogsFloat';
import { StorageService, calculate1RM } from '../services/storage';

interface SetFieldInputProps {
  value: number;
  mode: 'decimal' | 'numeric';
  placeholder: string;
  onChangeValue: (val: number) => void;
}

const SetFieldInput: React.FC<SetFieldInputProps> = ({
  value,
  mode,
  placeholder,
  onChangeValue,
}) => {
  const [isFocused, setIsFocused] = useState(false);
  const [rawText, setRawText] = useState('');

  useEffect(() => {
    if (!isFocused) {
      setRawText(value > 0 ? String(value) : '');
    }
  }, [value, isFocused]);

  const handleFocus = () => {
    setIsFocused(true);
    setRawText('');
    onChangeValue(0);
  };

  const handleBlur = () => {
    setIsFocused(false);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (mode === 'decimal') {
      if (val === '' || /^\d*\.?\d*$/.test(val)) {
        setRawText(val);
        onChangeValue(parseFloat(val) || 0);
      }
    } else {
      if (val === '' || /^\d*$/.test(val)) {
        setRawText(val);
        onChangeValue(parseInt(val, 10) || 0);
      }
    }
  };

  const displayedValue = isFocused ? rawText : (value > 0 ? String(value) : '');

  return (
    <input
      type="text"
      inputMode={mode}
      pattern={mode === 'numeric' ? '[0-9]*' : undefined}
      value={displayedValue}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onChange={handleChange}
      placeholder={placeholder}
      className="w-full min-w-0 py-2 px-1 rounded-lg font-mono font-semibold text-base text-center transition-colors bg-dark-900 text-white placeholder-slate-600 border border-dark-700 focus:outline-none focus:border-slate-400"
    />
  );
};

interface ExerciseCardProps {
  exercise: WorkoutExercise;
  onUpdateSet: (exerciseId: string, setId: string, updates: Partial<WorkoutSet>) => void;
  onAddSet: (exerciseId: string) => void;
  onDeleteSet: (exerciseId: string, setId: string) => void;
  onDeleteExercise: (exerciseId: string) => void;
}

export const ExerciseCard: React.FC<ExerciseCardProps> = ({
  exercise,
  onUpdateSet,
  onAddSet,
  onDeleteSet,
  onDeleteExercise,
}) => {
  const previousLog = StorageService.getPreviousLogsForExercise(
    exercise.exerciseId,
    exercise.exerciseName
  );
  const pastMax1RM = previousLog?.max1RMRecord?.estimated1RM || 0;

  return (
    <div className="bg-dark-850 border border-dark-800 rounded-xl p-3.5 mb-3">
      {/* 種目ヘッダー */}
      <div className="flex items-center justify-between pb-2.5 border-b border-dark-800">
        <div className="flex-1 mr-2">
          <h2 className="text-[15px] font-semibold text-white tracking-tight leading-snug">
            {exercise.exerciseName}
          </h2>
          {exercise.note && (
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">{exercise.note}</p>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {/* Previousフロート表示ボタン */}
          <PreviousLogsFloat 
            exerciseName={exercise.exerciseName} 
            previousLog={previousLog} 
          />
          <button
            onClick={() => onDeleteExercise(exercise.id)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-dark-800 transition-all"
            title="種目を削除"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* セットテーブル (Set・重量・回数・1RM) */}
      <div className="mt-2.5">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400 px-2 pb-1.5 text-center">
          <div className="w-9 shrink-0 text-left">Set</div>
          <div className="flex-1 pl-6">重量 (kg)</div>
          <div className="flex-1 pl-6">回数</div>
          <div className="w-16 shrink-0">1RM</div>
        </div>

        <div className="space-y-1.5">
          {exercise.sets.map((set, setIdx) => {
            const prevSetInCard = setIdx > 0 ? exercise.sets[setIdx - 1] : null;
            const rm = calculate1RM(set.weight, set.reps);
            const isNewPR = rm > 0 && pastMax1RM > 0 && rm > pastMax1RM;

            return (
              <div
                key={set.id}
                className="flex items-center gap-1.5 p-1.5 rounded-lg bg-dark-800/70 border border-dark-800"
              >
                {/* セット番号 ＆ 削除 */}
                <div className="w-9 shrink-0 flex items-center gap-0.5 font-mono text-xs font-bold text-slate-300">
                  <span className="w-4 text-center">{set.setNumber}</span>
                  {exercise.sets.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteSet(exercise.id, set.id)}
                      className="text-slate-500 hover:text-red-400 p-0.5"
                      title="セットを削除"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {/* 重量入力セル（左に上行コピーボタン） */}
                <div className="flex-1 flex items-center gap-1 min-w-0">
                  <button
                    type="button"
                    disabled={!prevSetInCard}
                    onClick={() => {
                      if (prevSetInCard) {
                        onUpdateSet(exercise.id, set.id, {
                          weight: prevSetInCard.weight,
                          isCompleted: true,
                        });
                      }
                    }}
                    className={`w-6 h-6 rounded-md shrink-0 flex items-center justify-center transition-colors ${
                      prevSetInCard
                        ? 'bg-dark-750 text-slate-300 border border-dark-700 hover:bg-dark-700 hover:text-white active:scale-90'
                        : 'bg-dark-850 text-slate-600 border border-dark-800 opacity-30 cursor-default'
                    }`}
                    title={prevSetInCard ? '上の行の重量をコピー' : ''}
                    aria-label="上の行の重量をコピー"
                  >
                    <CornerDownRight className="w-3.5 h-3.5 stroke-[2.5]" />
                  </button>
                  <SetFieldInput
                    value={set.weight}
                    mode="decimal"
                    placeholder="0"
                    onChangeValue={(val) =>
                      onUpdateSet(exercise.id, set.id, { weight: val, isCompleted: true })
                    }
                  />
                </div>

                {/* 回数入力セル（左に上行コピーボタン） */}
                <div className="flex-1 flex items-center gap-1 min-w-0">
                  <button
                    type="button"
                    disabled={!prevSetInCard}
                    onClick={() => {
                      if (prevSetInCard) {
                        onUpdateSet(exercise.id, set.id, {
                          reps: prevSetInCard.reps,
                          isCompleted: true,
                        });
                      }
                    }}
                    className={`w-6 h-6 rounded-md shrink-0 flex items-center justify-center transition-colors ${
                      prevSetInCard
                        ? 'bg-dark-750 text-slate-300 border border-dark-700 hover:bg-dark-700 hover:text-white active:scale-90'
                        : 'bg-dark-850 text-slate-600 border border-dark-800 opacity-30 cursor-default'
                    }`}
                    title={prevSetInCard ? '上の行の回数をコピー' : ''}
                    aria-label="上の行の回数をコピー"
                  >
                    <CornerDownRight className="w-3.5 h-3.5 stroke-[2.5]" />
                  </button>
                  <SetFieldInput
                    value={set.reps}
                    mode="numeric"
                    placeholder="0"
                    onChangeValue={(val) =>
                      onUpdateSet(exercise.id, set.id, { reps: val, isCompleted: true })
                    }
                  />
                </div>

                {/* 推定1RM表示 (回数の右) */}
                <div className="w-16 shrink-0">
                  {rm > 0 ? (
                    <div
                      className={`py-1.5 px-1 rounded-lg border text-center font-mono ${
                        isNewPR
                          ? 'bg-amber-500/10 border-amber-500/40 text-amber-300'
                          : 'bg-dark-900 border-dark-800 text-slate-200'
                      }`}
                      title={`推定1RM: ${rm}kg`}
                    >
                      <div className="text-xs font-semibold leading-tight">
                        {rm}
                        <span className="text-[9px] font-normal text-slate-500 ml-0.5">kg</span>
                      </div>
                      {isNewPR && (
                        <div className="text-[8px] font-bold text-amber-400 leading-none mt-0.5">
                          PR
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="py-2 px-1 rounded-lg bg-dark-900/40 border border-dark-800 text-center font-mono text-xs text-slate-600">
                      -
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* セット追加ボタン */}
        <div className="mt-3 flex items-center justify-between">
          <button
            type="button"
            onClick={() => onAddSet(exercise.id)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-dark-800 hover:bg-dark-750 active:scale-95 text-xs font-medium text-slate-200 border border-dark-700 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>セットを追加</span>
          </button>
        </div>
      </div>
    </div>
  );
};
