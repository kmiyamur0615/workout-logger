/**
 * Workout Logger - Google Apps Script (GAS) バックエンド (v1.6)
 */

const STANDARD_EXERCISES = [
  { id: 'ex-bench-press', bodyPartId: 'chest', name: 'ベンチプレス', equipment: 'BARBELL' },
  { id: 'ex-incline-bench-press', bodyPartId: 'chest', name: 'インクラインベンチプレス', equipment: 'BARBELL' },
  { id: 'ex-dumbbell-press', bodyPartId: 'chest', name: 'ダンベルプレス', equipment: 'DUMBBELL' },
  { id: 'ex-pec-fly', bodyPartId: 'chest', name: 'ペックフライ (チェストフライ)', equipment: 'MACHINE' },
  { id: 'ex-dips', bodyPartId: 'chest', name: 'ディップス', equipment: 'BODYWEIGHT' },
  { id: 'ex-deadlift', bodyPartId: 'back', name: 'デッドリフト', equipment: 'BARBELL' },
  { id: 'ex-lat-pulldown', bodyPartId: 'back', name: 'ラットプルダウン', equipment: 'MACHINE' },
  { id: 'ex-seated-row', bodyPartId: 'back', name: 'シーテッドロー', equipment: 'CABLE' },
  { id: 'ex-assisted-chinup', bodyPartId: 'back', name: 'アシストチンニング', equipment: 'MACHINE' },
  { id: 'ex-chinup', bodyPartId: 'back', name: 'チンニング (懸垂)', equipment: 'BODYWEIGHT' },
  { id: 'ex-dumbbell-row', bodyPartId: 'back', name: 'ダンベルローイング', equipment: 'DUMBBELL' },
  { id: 'ex-bent-over-row', bodyPartId: 'back', name: 'ベントオーバー バーベルロー', equipment: 'BARBELL' },
  { id: 'ex-squat', bodyPartId: 'legs', name: 'バーベル スクワット', equipment: 'BARBELL' },
  { id: 'ex-leg-press', bodyPartId: 'legs', name: 'レッグプレス', equipment: 'MACHINE' },
  { id: 'ex-leg-curl', bodyPartId: 'legs', name: 'レッグカール', equipment: 'MACHINE' },
  { id: 'ex-calf-press', bodyPartId: 'legs', name: 'カーフプレス', equipment: 'MACHINE' },
  { id: 'ex-leg-extension', bodyPartId: 'legs', name: 'レッグエクステンション', equipment: 'MACHINE' },
  { id: 'ex-shoulder-press', bodyPartId: 'shoulders', name: 'ショルダープレス', equipment: 'MACHINE' },
  { id: 'ex-face-pull', bodyPartId: 'shoulders', name: 'ケーブルフェイスプル', equipment: 'CABLE' },
  { id: 'ex-shoulder-shrug', bodyPartId: 'shoulders', name: 'ショルダーシュラグ', equipment: 'BARBELL' },
  { id: 'ex-side-raise', bodyPartId: 'shoulders', name: 'サイドレイズ', equipment: 'DUMBBELL' },
  { id: 'ex-cable-pushdown', bodyPartId: 'arms', name: 'ケーブルプレスダウン', equipment: 'CABLE' },
  { id: 'ex-dumbbell-wrist-curl', bodyPartId: 'arms', name: 'ダンベルリストカール', equipment: 'DUMBBELL' },
  { id: 'ex-barbell-curl', bodyPartId: 'arms', name: 'バーベル アームカール', equipment: 'BARBELL' },
  { id: 'ex-cable-crunch', bodyPartId: 'abs', name: 'ケーブルクランチ', equipment: 'CABLE' },
  { id: 'ex-hanging-leg-raise', bodyPartId: 'abs', name: 'ハンギング レッグレイズ', equipment: 'BODYWEIGHT' }
];

function normalizeNameKey(name) {
  return String(name || '')
    .replace(/[\s　]+/g, '')
    .replace(/\(.*?\)|（.*?）/g, '')
    .trim();
}

function ensureSheetMinColumns(sheet, minCols) {
  const maxCols = sheet.getMaxColumns();
  if (maxCols < minCols) {
    sheet.insertColumnsAfter(maxCols, minCols - maxCols);
  }
}

function padRow(arr, len) {
  const out = [];
  for (let i = 0; i < len; i++) {
    out.push(arr[i] !== undefined && arr[i] !== null ? arr[i] : '');
  }
  return out;
}

function setupSpreadsheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1. exercises (種目マスタ)
  let exSheet = ss.getSheetByName('exercises');
  if (!exSheet) {
    exSheet = ss.insertSheet('exercises');
    exSheet.appendRow(['exercise_id', 'body_part', 'exercise_name', 'equipment', 'note']);
    exSheet.getRange(1, 1, 1, 5).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');
    STANDARD_EXERCISES.forEach(function(ex) {
      exSheet.appendRow([ex.id, ex.bodyPartId, ex.name, ex.equipment, '']);
    });
  }

  // 2. menus (メニューマスタ)
  let menuSheet = ss.getSheetByName('menus');
  if (!menuSheet) {
    menuSheet = ss.insertSheet('menus');
    menuSheet.appendRow(['menu_id', 'menu_name', 'target_parts', 'sort_order', 'exercises_json']);
    menuSheet.getRange(1, 1, 1, 5).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');

    menuSheet.appendRow(['menu-chest-arms', '胸・腕 (Push)', '胸・腕', 1, '[]']);
    menuSheet.appendRow(['menu-back', '背中 (Pull)', '背中・肩リア', 2, '[]']);
    menuSheet.appendRow(['menu-legs-lower', '下半身 (Legs)', '脚・カーフ', 3, '[]']);
  } else if (menuSheet.getLastColumn() < 5) {
    menuSheet.getRange(1, 5).setValue('exercises_json');
  }

  // 3. schedule (曜日別デフォルト)
  let schedSheet = ss.getSheetByName('schedule');
  if (!schedSheet) {
    schedSheet = ss.insertSheet('schedule');
    schedSheet.appendRow(['day_of_week', 'day_name', 'menu_id']);
    schedSheet.getRange(1, 1, 1, 3).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');

    schedSheet.appendRow([0, '日曜日', '']);
    schedSheet.appendRow([1, '月曜日', 'menu-chest-arms']);
    schedSheet.appendRow([2, '火曜日', '']);
    schedSheet.appendRow([3, '水曜日', 'menu-back']);
    schedSheet.appendRow([4, '木曜日', '']);
    schedSheet.appendRow([5, '金曜日', 'menu-legs-lower']);
    schedSheet.appendRow([6, '土曜日', '']);
  }

  // 4. workouts (セッション履歴)
  let woSheet = ss.getSheetByName('workouts');
  if (!woSheet) {
    woSheet = ss.insertSheet('workouts');
    woSheet.appendRow(['session_id', 'started_at', 'ended_at', 'menu_name', 'note']);
    woSheet.getRange(1, 1, 1, 5).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');
  }

  // 5. sets (セット履歴)
  let setSheet = ss.getSheetByName('sets');
  if (!setSheet) {
    setSheet = ss.insertSheet('sets');
    setSheet.appendRow(['session_id', 'exercise_name', 'set_number', 'weight_kg', 'reps', 'is_completed', 'completed_at']);
    setSheet.getRange(1, 1, 1, 7).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');
  }

  // 6. cardio_types (有酸素種別マスタ)
  let ctSheet = ss.getSheetByName('cardio_types');
  if (!ctSheet) {
    ctSheet = ss.insertSheet('cardio_types');
    ctSheet.appendRow(['type_id', 'name', 'default_mets']);
    ctSheet.getRange(1, 1, 1, 3).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');

    ctSheet.appendRow(['cardio-run', 'ランニング', 8.3]);
    ctSheet.appendRow(['cardio-cycle', 'サイクリング', 6.8]);
    ctSheet.appendRow(['cardio-walk', 'ウォーキング', 3.8]);
  }

  // 7. cardio_logs (有酸素運動ログ)
  let clSheet = ss.getSheetByName('cardio_logs');
  if (!clSheet) {
    clSheet = ss.insertSheet('cardio_logs');
    clSheet.appendRow(['log_id', 'cardio_type_name', 'distance_km', 'duration_min', 'calories_kcal', 'ended_at', 'note']);
    clSheet.getRange(1, 1, 1, 7).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');
  }

  // 8. user_profile (身体データ)
  let profSheet = ss.getSheetByName('user_profile');
  if (!profSheet) {
    profSheet = ss.insertSheet('user_profile');
    profSheet.appendRow(['height_cm', 'weight_kg', 'updated_at', 'gender', 'birth_date', 'activity_level']);
    profSheet.getRange(1, 1, 1, 6).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');
  } else if (profSheet.getLastColumn() < 6) {
    ensureSheetMinColumns(profSheet, 6);
    profSheet.getRange(1, 4, 1, 3).setValues([['gender', 'birth_date', 'activity_level']]);
  }

  // 9. body_metrics (体組成推移: 体重・筋肉量・体脂肪率)
  let bmSheet = ss.getSheetByName('body_metrics');
  if (!bmSheet) {
    bmSheet = ss.insertSheet('body_metrics');
    bmSheet.appendRow(['date', 'weight_kg', 'muscle_mass_kg', 'body_fat_pct', 'measured_at', 'note']);
    bmSheet.getRange(1, 1, 1, 6).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');
  }

  // 10. meal_logs (食事ログ)
  let mealSheet = ss.getSheetByName('meal_logs');
  if (!mealSheet) {
    mealSheet = ss.insertSheet('meal_logs');
    mealSheet.appendRow([
      'item_id', 'date', 'category', 'name', 'servings',
      'calories', 'protein_g', 'fat_g', 'carbs_g', 'salt_g', 'fiber_g',
      'logged_at', 'is_synced_health', 'note', 'source', 'updated_at', 'brand'
    ]);
    mealSheet.getRange(1, 1, 1, 17).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');
  } else if (mealSheet.getLastColumn() < 17) {
    ensureSheetMinColumns(mealSheet, 17);
    if (mealSheet.getLastColumn() < 16) {
      mealSheet.getRange(1, 16, 1, 2).setValues([['updated_at', 'brand']]);
    } else {
      mealSheet.getRange(1, 17).setValue('brand');
    }
  }

  // 11. food_masters (マイフード・定番セット・Web登録食品DB)
  let fmSheet = ss.getSheetByName('food_masters');
  if (!fmSheet) {
    fmSheet = ss.insertSheet('food_masters');
    fmSheet.appendRow([
      'food_id', 'name', 'is_meal_set', 'default_category',
      'calories', 'protein_g', 'fat_g', 'carbs_g', 'salt_g', 'fiber_g',
      'usage_count', 'last_used_at', 'items_json',
      'brand', 'amount_label', 'source_url', 'source_title', 'is_web_verified'
    ]);
    fmSheet.getRange(1, 1, 1, 18).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');
  } else if (fmSheet.getLastColumn() < 18) {
    ensureSheetMinColumns(fmSheet, 18);
    fmSheet.getRange(1, 14, 1, 5).setValues([['brand', 'amount_label', 'source_url', 'source_title', 'is_web_verified']]);
  }

  // 12. nutrition_goals (減量・栄養目標設定)
  let ngSheet = ss.getSheetByName('nutrition_goals');
  if (!ngSheet) {
    ngSheet = ss.insertSheet('nutrition_goals');
    ngSheet.appendRow(['goal_json', 'updated_at']);
    ngSheet.getRange(1, 1, 1, 2).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');
  }

  Logger.log('スプレッドシートの初期セットアップが完了しました。');
}

/**
 * 日付セルまたは文字列を "YYYY-MM-DD" に正規化
 */
function normalizeDateKeyGAS(val) {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, 'Asia/Tokyo', 'yyyy-MM-dd');
  }
  const str = String(val).trim();
  const m = str.match(/(\d{4})[-/年.](\d{1,2})[-/月.](\d{1,2})/);
  if (m) {
    const y = m[1];
    const mo = ('0' + m[2]).slice(-2);
    const d = ('0' + m[3]).slice(-2);
    return y + '-' + mo + '-' + d;
  }
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, 'Asia/Tokyo', 'yyyy-MM-dd');
  }
  return '';
}

/**
 * session_id を常に "session-YYYY-MM-DD" 形式に正規化
 */
function normalizeSessionId(id) {
  if (!id) return '';
  const str = String(id).trim();
  const match1 = str.match(/^session-(\d{4})-?(\d{2})-?(\d{2})(.*)$/);
  if (match1) {
    return 'session-' + match1[1] + '-' + match1[2] + '-' + match1[3] + (match1[4] || '');
  }
  const match2 = str.match(/^(\d{4})-?(\d{2})-?(\d{2})(.*)$/);
  if (match2) {
    return 'session-' + match2[1] + '-' + match2[2] + '-' + match2[3] + (match2[4] || '');
  }
  return str;
}

function toIsoDateSafe(val, fallbackSessionId) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return val.toISOString();
  }
  if (val) {
    const d = new Date(val);
    if (!isNaN(d.getTime())) {
      return d.toISOString();
    }
  }
  if (fallbackSessionId) {
    const m = fallbackSessionId.match(/^session-(\d{4})-(\d{2})-(\d{2})/);
    if (m) {
      return m[1] + '-' + m[2] + '-' + m[3] + 'T09:00:00.000+09:00';
    }
  }
  return new Date().toISOString();
}

/**
 * スプレッドシート内のデータ整合性マイグレーション
 */
function migrateExistingSessionIds() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let updatedWorkouts = 0;
  let updatedSets = 0;
  let dedupedCardio = 0;
  let addedExercises = 0;
  let updatedMenus = 0;

  // 1. exercises シートに標準種目が不足していれば追加
  const exSheet = ss.getSheetByName('exercises');
  if (exSheet) {
    const exData = exSheet.getDataRange().getValues();
    const existingIds = {};
    const existingNames = {};
    for (let i = 1; i < exData.length; i++) {
      if (exData[i][0]) {
        existingIds[String(exData[i][0])] = true;
        existingNames[normalizeNameKey(exData[i][2])] = true;
      }
    }
    STANDARD_EXERCISES.forEach(function(std) {
      if (!existingIds[std.id] && !existingNames[normalizeNameKey(std.name)]) {
        exSheet.appendRow([std.id, std.bodyPartId, std.name, std.equipment, '']);
        addedExercises++;
      }
    });
  }

  // 2. workouts シートの session_id を一括置換 ＆ 重複行排除
  const woSheet = ss.getSheetByName('workouts');
  if (woSheet) {
    const data = woSheet.getDataRange().getValues();
    const seenSessions = {};
    const cleanRows = [data[0]];
    let changed = false;
    for (let i = 1; i < data.length; i++) {
      const orig = String(data[i][0] || '').trim();
      if (!orig) continue;
      const norm = normalizeSessionId(orig);
      if (norm !== orig) {
        data[i][0] = norm;
        changed = true;
        updatedWorkouts++;
      }
      if (seenSessions[norm]) {
        changed = true;
        continue;
      }
      seenSessions[norm] = true;
      cleanRows.push(data[i]);
    }
    if (changed) {
      woSheet.clearContents();
      woSheet.getRange(1, 1, cleanRows.length, cleanRows[0].length).setValues(cleanRows);
    }
  }

  // 3. sets シートの session_id を一括置換
  const setSheet = ss.getSheetByName('sets');
  if (setSheet) {
    const data = setSheet.getDataRange().getValues();
    let changed = false;
    for (let i = 1; i < data.length; i++) {
      const orig = String(data[i][0] || '').trim();
      const norm = normalizeSessionId(orig);
      if (norm && norm !== orig) {
        data[i][0] = norm;
        changed = true;
        updatedSets++;
      }
    }
    if (changed) {
      setSheet.getRange(1, 1, data.length, data[0].length).setValues(data);
    }
  }

  // 4. cardio_logs シートの重複排除
  const clSheet = ss.getSheetByName('cardio_logs');
  if (clSheet) {
    const data = clSheet.getDataRange().getValues();
    const seenIds = {};
    const cleanRows = [data[0]];
    for (let i = 1; i < data.length; i++) {
      const cid = String(data[i][0] || '').trim();
      if (!cid) continue;
      if (seenIds[cid]) {
        dedupedCardio++;
        continue;
      }
      seenIds[cid] = true;
      cleanRows.push(data[i]);
    }
    if (dedupedCardio > 0) {
      clSheet.clearContents();
      clSheet.getRange(1, 1, cleanRows.length, cleanRows[0].length).setValues(cleanRows);
    }
  }

  // 5. menus シートの補完（scheduleで参照されているカスタムメニューと初期メニューの種目復元）
  const menuSheet = ss.getSheetByName('menus');
  if (menuSheet) {
    if (menuSheet.getLastColumn() < 5) {
      menuSheet.getRange(1, 5).setValue('exercises_json');
    }
    const reconstructedMenus = [
      {
        id: 'menu-chest-arms',
        name: '胸・腕 (Push)',
        targetParts: '胸・腕',
        sortOrder: 1,
        exercises: [
          { exerciseId: 'ex-bench-press', targetSets: 3, targetReps: 10, targetWeight: 100 },
          { exerciseId: 'ex-cable-pushdown', targetSets: 3, targetReps: 10, targetWeight: 23.75 },
          { exerciseId: 'ex-incline-bench-press', targetSets: 3, targetReps: 10, targetWeight: 24 }
        ]
      },
      {
        id: 'menu-1791865411429',
        name: 'Pull A（背中・二頭）',
        targetParts: '背中・二頭',
        sortOrder: 2,
        exercises: [
          { exerciseId: 'ex-chinup', targetSets: 3, targetReps: 8, targetWeight: 0 },
          { exerciseId: 'ex-dips', targetSets: 3, targetReps: 10, targetWeight: 0 },
          { exerciseId: 'ex-bent-over-row', targetSets: 3, targetReps: 10, targetWeight: 50 }
        ]
      },
      {
        id: 'menu-1791866449124',
        name: 'Legs & Abs A（脚・大腿四頭筋中心 ＋ 腹筋）',
        targetParts: '脚・腹筋',
        sortOrder: 3,
        exercises: [
          { exerciseId: 'ex-squat', targetSets: 3, targetReps: 10, targetWeight: 100 },
          { exerciseId: 'ex-leg-extension', targetSets: 3, targetReps: 8, targetWeight: 75 },
          { exerciseId: 'ex-hanging-leg-raise', targetSets: 2, targetReps: 10, targetWeight: 0 }
        ]
      },
      {
        id: 'menu-1792013452275',
        name: 'Push B（肩中部・上部胸・三頭）',
        targetParts: '肩・胸・三頭',
        sortOrder: 4,
        exercises: [
          { exerciseId: 'ex-custom-1792013511026', targetSets: 3, targetReps: 10, targetWeight: 24 },
          { exerciseId: 'ex-custom-1792013533591', targetSets: 3, targetReps: 10, targetWeight: 14 },
          { exerciseId: 'ex-custom-1792013575919', targetSets: 3, targetReps: 10, targetWeight: 18 }
        ]
      },
      {
        id: 'menu-1792100129673',
        name: 'Pull B（背中・後部三角筋・二頭）',
        targetParts: '背中・肩リア・二頭',
        sortOrder: 5,
        exercises: [
          { exerciseId: 'ex-lat-pulldown', targetSets: 3, targetReps: 8, targetWeight: 89 },
          { exerciseId: 'ex-face-pull', targetSets: 3, targetReps: 16, targetWeight: 21.25 },
          { exerciseId: 'ex-seated-row', targetSets: 3, targetReps: 10, targetWeight: 89 }
        ]
      },
      {
        id: 'menu-1792185639585',
        name: 'Legs & Abs B（下半身・ハムストリング中心）',
        targetParts: '脚・カーフ',
        sortOrder: 6,
        exercises: [
          { exerciseId: 'ex-deadlift', targetSets: 3, targetReps: 10, targetWeight: 100 },
          { exerciseId: 'ex-leg-curl', targetSets: 3, targetReps: 10, targetWeight: 61 },
          { exerciseId: 'ex-calf-press', targetSets: 3, targetReps: 20, targetWeight: 200 }
        ]
      }
    ];

    const mData = menuSheet.getDataRange().getValues();
    const existingMenuMap = {};
    for (let i = 1; i < mData.length; i++) {
      const mid = String(mData[i][0] || '').trim();
      if (!mid) continue;
      let exArr = [];
      try {
        if (mData[i][4]) exArr = JSON.parse(String(mData[i][4]));
      } catch (_) {}
      existingMenuMap[mid] = {
        id: mid,
        name: String(mData[i][1] || ''),
        targetParts: String(mData[i][2] || ''),
        sortOrder: Number(mData[i][3]) || i,
        exercises: exArr
      };
    }

    reconstructedMenus.forEach(function(rm) {
      const existing = existingMenuMap[rm.id];
      if (!existing || !existing.exercises || existing.exercises.length === 0) {
        existingMenuMap[rm.id] = rm;
        updatedMenus++;
      }
    });

    // 種目が空のまま残っている旧初期メニュー（menu-back, menu-legs-lower）を整理
    ['menu-back', 'menu-legs-lower'].forEach(function(oldId) {
      if (existingMenuMap[oldId] && (!existingMenuMap[oldId].exercises || existingMenuMap[oldId].exercises.length === 0)) {
        delete existingMenuMap[oldId];
        updatedMenus++;
      }
    });

    if (updatedMenus > 0) {
      const finalMenus = Object.keys(existingMenuMap)
        .map(function(k) { return existingMenuMap[k]; })
        .sort(function(a, b) { return (a.sortOrder || 0) - (b.sortOrder || 0); });
      const rows = finalMenus.map(function(m, idx) {
        return [
          m.id,
          m.name,
          m.targetParts || '',
          idx + 1,
          JSON.stringify(m.exercises || [])
        ];
      });
      const lastRow = menuSheet.getLastRow();
      if (lastRow > 1) {
        menuSheet.getRange(2, 1, lastRow - 1, 5).clearContent();
      }
      if (rows.length > 0) {
        menuSheet.getRange(2, 1, rows.length, 5).setValues(rows);
      }
    }
  }

  return {
    updatedWorkouts: updatedWorkouts,
    updatedSets: updatedSets,
    dedupedCardio: dedupedCardio,
    addedExercises: addedExercises,
    updatedMenus: updatedMenus
  };
}

function doGet(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    // 表記ゆれ一括マイグレーションのリクエスト時
    if (e && e.parameter && e.parameter.action === 'MIGRATE_SESSION_IDS') {
      const migResult = migrateExistingSessionIds();
      return ContentService.createTextOutput(JSON.stringify({ status: 'success', migration: migResult }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 1. exercises (種目マスタ)
    const exSheet = ss.getSheetByName('exercises');
    const exData = exSheet ? exSheet.getDataRange().getValues() : [];
    const exercises = [];
    const exerciseByNormName = {};

    // 標準種目を初期辞書に登録
    STANDARD_EXERCISES.forEach(function(std) {
      exerciseByNormName[normalizeNameKey(std.name)] = std;
    });

    for (let i = 1; i < exData.length; i++) {
      const row = exData[i];
      if (row[0]) {
        const exObj = {
          id: String(row[0]),
          bodyPartId: String(row[1]),
          name: String(row[2]),
          equipment: String(row[3]),
          note: String(row[4] || ''),
          isCustom: String(row[0]).indexOf('ex-custom-') === 0
        };
        exercises.push(exObj);
        exerciseByNormName[normalizeNameKey(exObj.name)] = exObj;
      }
    }

    // 2. routineMenus (メニューテンプレートマスタ)
    const menuSheet = ss.getSheetByName('menus');
    const menuData = menuSheet ? menuSheet.getDataRange().getValues() : [];
    const routineMenus = [];
    for (let i = 1; i < menuData.length; i++) {
      const row = menuData[i];
      const mId = String(row[0] || '').trim();
      if (!mId) continue;
      let menuExercises = [];
      if (row[4]) {
        try {
          menuExercises = JSON.parse(String(row[4]));
        } catch (_) {}
      }
      routineMenus.push({
        id: mId,
        name: String(row[1] || 'メニュー'),
        targetParts: String(row[2] || ''),
        sortOrder: Number(row[3]) || i,
        exercises: menuExercises
      });
    }

    // 3. schedule (曜日別デフォルト)
    const schedSheet = ss.getSheetByName('schedule');
    const schedData = schedSheet ? schedSheet.getDataRange().getValues() : [];
    const schedule = [];
    for (let i = 1; i < schedData.length; i++) {
      const row = schedData[i];
      schedule.push({
        dayOfWeek: Number(row[0]),
        menuId: row[2] ? String(row[2]) : null
      });
    }

    // 4. sets (筋トレ履歴) - setsシート単一でセッション履歴を構築 (workoutsシート不要)
    const setSheet = ss.getSheetByName('sets');
    const setData = setSheet ? setSheet.getDataRange().getValues() : [];

    const setsBySession = {};
    for (let i = 1; i < setData.length; i++) {
      const row = setData[i];
      const sId = normalizeSessionId(row[0]);
      if (!sId) continue;
      if (!setsBySession[sId]) setsBySession[sId] = [];

      const exName = String(row[1] || '種目').trim();
      const setNum = Number(row[2]) || 1;
      const weight = Number(row[3]) || 0;
      const reps = Number(row[4]) || 0;
      const completedAt = toIsoDateSafe(row[6], sId);

      // 同一セットの二重登録防止
      const isDuplicate = setsBySession[sId].some(function(existing) {
        return existing.exerciseName === exName && existing.setNumber === setNum && existing.weight === weight && existing.reps === reps;
      });
      if (isDuplicate) continue;

      setsBySession[sId].push({
        sessionId: sId,
        exerciseName: exName,
        setNumber: setNum,
        weight: weight,
        reps: reps,
        isCompleted: String(row[5]).toUpperCase() === 'TRUE',
        completedAt: completedAt
      });
    }

    function buildExercisesForSession(sId, rawSets) {
      const exerciseMap = {};
      const exList = [];
      rawSets.forEach(function(s, idx) {
        if (!exerciseMap[s.exerciseName]) {
          const matchedMaster = exerciseByNormName[normalizeNameKey(s.exerciseName)];
          const exObj = {
            id: 'we-' + sId + '-' + (exList.length + 1),
            exerciseId: matchedMaster ? matchedMaster.id : ('ex-custom-' + s.exerciseName),
            exerciseName: s.exerciseName,
            bodyPartId: matchedMaster ? matchedMaster.bodyPartId : 'other',
            orderIndex: exList.length + 1,
            sets: []
          };
          exerciseMap[s.exerciseName] = exObj;
          exList.push(exObj);
        }
        exerciseMap[s.exerciseName].sets.push({
          id: 's-' + sId + '-' + (idx + 1),
          setNumber: s.setNumber,
          weight: s.weight,
          reps: s.reps,
          isCompleted: s.isCompleted,
          completedAt: s.completedAt
        });
      });
      return exList;
    }

    function formatExercisesSummary(exList) {
      const names = exList.map(function(e) { return e.exerciseName; }).filter(Boolean);
      if (names.length === 0) return '筋トレ';
      if (names.length <= 2) return names.join(' / ');
      return names.slice(0, 2).join(' / ') + ' 他' + (names.length - 2) + '種目';
    }

    const pastSessions = [];
    for (const sId in setsBySession) {
      const rawSets = setsBySession[sId];
      if (!rawSets || rawSets.length === 0) continue;
      const exList = buildExercisesForSession(sId, rawSets);
      const timestamps = rawSets
        .map(function(s) { return s.completedAt ? new Date(s.completedAt).getTime() : NaN; })
        .filter(function(t) { return !isNaN(t); });
      const startedAt = timestamps.length > 0
        ? new Date(Math.min.apply(null, timestamps)).toISOString()
        : toIsoDateSafe('', sId);
      const endedAt = timestamps.length > 0
        ? new Date(Math.max.apply(null, timestamps)).toISOString()
        : startedAt;

      pastSessions.push({
        id: sId,
        startedAt: startedAt,
        endedAt: endedAt,
        menuName: formatExercisesSummary(exList),
        note: '',
        isSyncedWithGAS: true,
        exercises: exList
      });
    }

    // 新しい日時順にソート
    pastSessions.sort(function(a, b) {
      return new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime();
    });

    // 4.5. cardio_types (有酸素種別マスタ)
    const ctSheet = ss.getSheetByName('cardio_types');
    const ctData = ctSheet ? ctSheet.getDataRange().getValues() : [];
    const cardioTypes = [];
    const cardioTypeByName = {};
    for (let i = 1; i < ctData.length; i++) {
      const row = ctData[i];
      const tId = String(row[0] || '').trim();
      const tName = String(row[1] || '').trim();
      const tMets = Number(row[2]) || 6.0;
      if (!tId || !tName) continue;
      const ctObj = {
        id: tId,
        name: tName,
        defaultMets: tMets,
        isCustom: tId !== 'cardio-run' && tId !== 'cardio-cycle' && tId !== 'cardio-walk'
      };
      cardioTypes.push(ctObj);
      cardioTypeByName[tName] = ctObj;
    }

    // 5. cardio_logs (有酸素運動ログ) - 重複IDを排除
    const clSheet = ss.getSheetByName('cardio_logs');
    const clData = clSheet ? clSheet.getDataRange().getValues() : [];
    const cardioLogs = [];
    const processedCardioIds = {};
    for (let i = 1; i < clData.length; i++) {
      const row = clData[i];
      const cId = String(row[0] || '').trim();
      if (!cId || processedCardioIds[cId]) continue;
      processedCardioIds[cId] = true;
      const cName = String(row[1] || '有酸素運動').trim();
      let cTypeId = 'cardio-custom';
      if (cardioTypeByName[cName]) cTypeId = cardioTypeByName[cName].id;
      else if (cName.indexOf('ランニング') >= 0) cTypeId = 'cardio-run';
      else if (cName.indexOf('サイクリング') >= 0 || cName.indexOf('バイク') >= 0) cTypeId = 'cardio-cycle';
      else if (cName.indexOf('ウォーキング') >= 0) cTypeId = 'cardio-walk';

      const endedAt = toIsoDateSafe(row[5]);
      const durationMin = Number(row[3]) || 0;
      const startedAtIso = new Date(new Date(endedAt).getTime() - durationMin * 60000).toISOString();
      cardioLogs.push({
        id: cId,
        cardioTypeId: cTypeId,
        cardioTypeName: cName,
        distanceKm: Number(row[2]) || 0,
        durationMinutes: durationMin,
        calories: Number(row[4]) || 0,
        startedAt: startedAtIso,
        endedAt: endedAt,
        note: String(row[6] || '')
      });
    }

    cardioLogs.sort(function(a, b) {
      return new Date(b.endedAt).getTime() - new Date(a.endedAt).getTime();
    });

    // 6. user_profile (身体データ: 身長・体重・性別・生年月日・活動レベル)
    const profSheet = ss.getSheetByName('user_profile');
    let profile = null;
    if (profSheet && profSheet.getLastRow() >= 2) {
      const colCount = Math.min(6, Math.max(3, profSheet.getLastColumn()));
      const pRow = profSheet.getRange(2, 1, 1, colCount).getValues()[0];
      const h = Number(pRow[0]);
      const w = Number(pRow[1]);
      const u = pRow[2] ? toIsoDateSafe(pRow[2]) : undefined;
      const g = pRow[3] ? String(pRow[3]).trim() : undefined;
      const bd = pRow[4] ? normalizeDateKeyGAS(pRow[4]) : undefined;
      const act = pRow[5] ? String(pRow[5]).trim() : undefined;
      if (h > 0 && w > 0) {
        profile = {
          heightCm: h,
          weightKg: w,
          weightUpdatedAt: u,
          gender: (g === 'male' || g === 'female') ? g : undefined,
          birthDate: bd || undefined,
          activityLevel: act || undefined
        };
      }
    }

    // 7. body_metrics (体組成推移: 体重・筋肉量・体脂肪率)
    const bmSheet = ss.getSheetByName('body_metrics');
    const bmData = bmSheet ? bmSheet.getDataRange().getValues() : [];
    const bodyMetricsMap = {};
    for (let i = 1; i < bmData.length; i++) {
      const row = bmData[i];
      const dKey = normalizeDateKeyGAS(row[0]);
      if (!dKey) continue;
      const wVal = row[1] !== '' && row[1] !== null && !isNaN(Number(row[1])) && Number(row[1]) > 0 ? Number(row[1]) : undefined;
      const mVal = row[2] !== '' && row[2] !== null && !isNaN(Number(row[2])) && Number(row[2]) > 0 ? Number(row[2]) : undefined;
      const fVal = row[3] !== '' && row[3] !== null && !isNaN(Number(row[3])) && Number(row[3]) > 0 ? Number(row[3]) : undefined;
      if (wVal === undefined && mVal === undefined && fVal === undefined) continue;

      bodyMetricsMap[dKey] = {
        id: 'body-' + dKey,
        date: dKey,
        weightKg: wVal,
        muscleMassKg: mVal,
        bodyFatPct: fVal,
        measuredAt: row[4] ? toIsoDateSafe(row[4]) : (dKey + 'T08:00:00.000+09:00'),
        note: String(row[5] || '')
      };
    }
    const bodyMetrics = Object.keys(bodyMetricsMap)
      .map(function(k) { return bodyMetricsMap[k]; })
      .sort(function(a, b) { return b.date.localeCompare(a.date); });

    // 8. meal_logs (食事ログ)
    const mealSheet = ss.getSheetByName('meal_logs');
    const mealData = mealSheet ? mealSheet.getDataRange().getValues() : [];
    const mealLogs = [];
    const seenMealIds = {};
    for (let i = 1; i < mealData.length; i++) {
      const r = mealData[i];
      const mId = String(r[0] || '').trim();
      const dKey = normalizeDateKeyGAS(r[1]);
      if (!mId || !dKey || seenMealIds[mId]) continue;
      seenMealIds[mId] = true;
      const fiberRaw = r[10];
      const hasFiber = fiberRaw !== undefined && fiberRaw !== null && String(fiberRaw).trim() !== '' && !isNaN(Number(fiberRaw));
      const loggedAtIso = r[11] ? toIsoDateSafe(r[11]) : (dKey + 'T12:00:00.000+09:00');
      mealLogs.push({
        id: mId,
        date: dKey,
        category: String(r[2] || 'snack'),
        name: String(r[3] || '食事'),
        brand: r[16] ? String(r[16]).trim() : undefined,
        servings: Number(r[4]) > 0 ? Number(r[4]) : 1,
        calories: Number(r[5]) || 0,
        proteinG: Number(r[6]) || 0,
        fatG: Number(r[7]) || 0,
        carbsG: Number(r[8]) || 0,
        saltG: Number(r[9]) || 0,
        fiberG: hasFiber ? Number(fiberRaw) : undefined,
        loggedAt: loggedAtIso,
        updatedAt: r[15] ? toIsoDateSafe(r[15]) : loggedAtIso,
        isSyncedWithHealth: String(r[12]).toUpperCase() === 'TRUE',
        note: r[13] ? String(r[13]) : undefined,
        source: r[14] ? String(r[14]) : undefined
      });
    }
    mealLogs.sort(function(a, b) {
      return new Date(b.loggedAt).getTime() - new Date(a.loggedAt).getTime();
    });

    // 9. food_masters (マイフード・定番セット)
    const fmSheet = ss.getSheetByName('food_masters');
    const fmData = fmSheet ? fmSheet.getDataRange().getValues() : [];
    const foodMasters = [];
    const seenFoodIds = {};
    for (let i = 1; i < fmData.length; i++) {
      const r = fmData[i];
      const fId = String(r[0] || '').trim();
      const fName = String(r[1] || '').trim();
      if (!fId || !fName || seenFoodIds[fId]) continue;
      seenFoodIds[fId] = true;
      let subItems = undefined;
      if (r[12]) {
        try {
          subItems = JSON.parse(String(r[12]));
        } catch (_) {}
      }
      const fmFiberRaw = r[9];
      const hasFmFiber = fmFiberRaw !== undefined && fmFiberRaw !== null && String(fmFiberRaw).trim() !== '' && !isNaN(Number(fmFiberRaw));
      foodMasters.push({
        id: fId,
        name: fName,
        brand: r[13] ? String(r[13]).trim() : undefined,
        amountLabel: r[14] ? String(r[14]).trim() : undefined,
        sourceUrl: r[15] ? String(r[15]).trim() : undefined,
        sourceTitle: r[16] ? String(r[16]).trim() : undefined,
        isWebVerified: String(r[17]).toUpperCase() === 'TRUE',
        isMealSet: String(r[2]).toUpperCase() === 'TRUE',
        defaultCategory: r[3] ? String(r[3]) : undefined,
        calories: Number(r[4]) || 0,
        proteinG: Number(r[5]) || 0,
        fatG: Number(r[6]) || 0,
        carbsG: Number(r[7]) || 0,
        saltG: Number(r[8]) || 0,
        fiberG: hasFmFiber ? Number(fmFiberRaw) : undefined,
        usageCount: Number(r[10]) || 0,
        lastUsedAt: r[11] ? toIsoDateSafe(r[11]) : undefined,
        items: subItems
      });
    }

    // 10. nutrition_goals (減量・栄養目標設定)
    const ngSheet = ss.getSheetByName('nutrition_goals');
    let nutritionGoal = null;
    if (ngSheet && ngSheet.getLastRow() >= 2) {
      const ngRow = ngSheet.getRange(2, 1, 1, 2).getValues()[0];
      if (ngRow[0]) {
        try {
          nutritionGoal = JSON.parse(String(ngRow[0]));
        } catch (_) {}
      }
    }

    const result = {
      status: 'success',
      exercises: exercises,
      routineMenus: routineMenus,
      schedule: schedule,
      pastSessions: pastSessions,
      cardioTypes: cardioTypes,
      cardioLogs: cardioLogs,
      profile: profile,
      bodyMetrics: bodyMetrics,
      mealLogs: mealLogs,
      foodMasters: foodMasters,
      nutritionGoal: nutritionGoal
    };

    return ContentService.createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: error.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doPost(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const data = JSON.parse(e.postData.contents);

    // 筋トレワークアウトの保存（setsシートのみを更新・workoutsシート不要）
    if (data.action === 'SAVE_WORKOUT') {
      const session = data.session;
      const normSessionId = normalizeSessionId(session.id);
      const sets = data.sets || [];

      // setsシートの更新（高速一括処理: 該当セッションの既存行を新しいセット一覧で置換）
      const setSheet = ss.getSheetByName('sets') || ss.insertSheet('sets');
      const setData = setSheet.getDataRange().getValues();
      const remainingSets = [];
      for (let i = 1; i < setData.length; i++) {
        if (normalizeSessionId(setData[i][0]) !== normSessionId && setData[i][0]) {
          remainingSets.push(setData[i]);
        }
      }

      const rowsToAdd = sets.map(function(s) {
        return [
          normSessionId,
          s.exerciseName,
          s.setNumber,
          s.weight,
          s.reps,
          s.isCompleted ? 'TRUE' : 'FALSE',
          s.completedAt || new Date().toISOString()
        ];
      });

      const allSetRows = remainingSets.concat(rowsToAdd);
      if (setData.length > 1) {
        setSheet.getRange(2, 1, setData.length - 1, 7).clearContent();
      }
      if (allSetRows.length > 0) {
        setSheet.getRange(2, 1, allSetRows.length, 7).setValues(allSetRows);
      }

      return ContentService.createTextOutput(JSON.stringify({ status: 'success' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 有酸素運動の保存（重複時は既存を更新）
    if (data.action === 'SAVE_CARDIO') {
      const cardio = data.cardio;
      const clSheet = ss.getSheetByName('cardio_logs') || ss.insertSheet('cardio_logs');
      const clData = clSheet.getDataRange().getValues();
      let existingClRow = -1;
      for (let i = 1; i < clData.length; i++) {
        if (String(clData[i][0]).trim() === cardio.id) {
          existingClRow = i + 1;
          break;
        }
      }

      const rowValues = [
        cardio.id,
        cardio.cardioTypeName,
        cardio.distanceKm,
        cardio.durationMinutes,
        cardio.calories,
        cardio.endedAt,
        cardio.note || ''
      ];

      if (existingClRow > 0) {
        clSheet.getRange(existingClRow, 1, 1, 7).setValues([rowValues]);
      } else {
        clSheet.appendRow(rowValues);
      }

      return ContentService.createTextOutput(JSON.stringify({ status: 'success' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 新規筋トレ種目の追加（重複登録防止）
    if (data.action === 'ADD_EXERCISE') {
      const ex = data.exercise;
      const exSheet = ss.getSheetByName('exercises') || ss.insertSheet('exercises');
      const exData = exSheet.getDataRange().getValues();
      let exists = false;
      for (let i = 1; i < exData.length; i++) {
        if (String(exData[i][0]) === ex.id || normalizeNameKey(exData[i][2]) === normalizeNameKey(ex.name)) {
          exists = true;
          break;
        }
      }
      if (!exists) {
        exSheet.appendRow([
          ex.id,
          ex.bodyPartId,
          ex.name,
          ex.equipment || 'OTHER',
          ex.note || ''
        ]);
      }

      return ContentService.createTextOutput(JSON.stringify({ status: 'success' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 曜日別デフォルトスケジュールの保存
    if (data.action === 'SAVE_SCHEDULE') {
      const schedule = data.schedule || [];
      const schedSheet = ss.getSheetByName('schedule') || ss.insertSheet('schedule');
      const lastRow = schedSheet.getLastRow();
      if (lastRow > 1) {
        schedSheet.getRange(2, 1, lastRow - 1, 3).clearContent();
      }
      const dayNames = ['日曜日', '月曜日', '火曜日', '水曜日', '木曜日', '金曜日', '土曜日'];
      const rows = schedule.map(function(s) {
        return [s.dayOfWeek, dayNames[s.dayOfWeek] || '', s.menuId || ''];
      });
      if (rows.length > 0) {
        schedSheet.getRange(2, 1, rows.length, 3).setValues(rows);
      }

      return ContentService.createTextOutput(JSON.stringify({ status: 'success' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // メニューテンプレートの保存
    if (data.action === 'SAVE_MENUS') {
      const routineMenus = data.routineMenus || [];
      const menuSheet = ss.getSheetByName('menus') || ss.insertSheet('menus');
      const lastRow = menuSheet.getLastRow();
      if (lastRow > 1) {
        menuSheet.getRange(2, 1, lastRow - 1, 5).clearContent();
      }
      const rows = routineMenus.map(function(m, idx) {
        return [
          m.id,
          m.name,
          m.targetParts || '',
          m.sortOrder !== undefined ? m.sortOrder : idx + 1,
          JSON.stringify(m.exercises || [])
        ];
      });
      if (rows.length > 0) {
        menuSheet.getRange(2, 1, rows.length, 5).setValues(rows);
      }

      return ContentService.createTextOutput(JSON.stringify({ status: 'success' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 身体データ（身長・体重・性別・生年月日・活動レベル）の保存
    if (data.action === 'SAVE_PROFILE' && data.profile) {
      const p = data.profile;
      const weightOnly = Boolean(data.weightOnly);
      let profSheet = ss.getSheetByName('user_profile');
      if (!profSheet) {
        profSheet = ss.insertSheet('user_profile');
        profSheet.appendRow(['height_cm', 'weight_kg', 'updated_at', 'gender', 'birth_date', 'activity_level']);
        profSheet.getRange(1, 1, 1, 6).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');
      } else {
        ensureSheetMinColumns(profSheet, 6);
        if (profSheet.getLastColumn() < 6) {
          profSheet.getRange(1, 4, 1, 3).setValues([['gender', 'birth_date', 'activity_level']]);
        }
      }

      const updatedAt = p.weightUpdatedAt || new Date().toISOString();
      const hasExistingRow = profSheet.getLastRow() >= 2;
      const existingRow = hasExistingRow
        ? profSheet.getRange(2, 1, 1, 6).getValues()[0]
        : [172, 68, '', '', '', ''];

      // 既存データがある場合に、別ブラウザ（Safari等）の初期デフォルト値で身長・生年月日・活動レベルを上書きしない保護
      const incomingHeight = Number(p.heightCm) || 0;
      const incomingWeight = Number(p.weightKg) || 0;
      const incomingGender = p.gender ? String(p.gender).trim() : '';
      const incomingBirth = p.birthDate ? String(p.birthDate).trim() : '';
      const incomingActivity = p.activityLevel ? String(p.activityLevel).trim() : '';
      const looksLikeUneditedDefault =
        !p.profileEditedAt &&
        incomingHeight === 172 &&
        (incomingGender === '' || incomingGender === 'male') &&
        (incomingBirth === '' || incomingBirth === '1994-01-01') &&
        (incomingActivity === '' || incomingActivity === 'light');

      const preserveExistingMeta = hasExistingRow && (weightOnly || looksLikeUneditedDefault);

      const finalHeight = preserveExistingMeta && Number(existingRow[0]) > 0
        ? Number(existingRow[0])
        : (incomingHeight > 0 ? incomingHeight : (Number(existingRow[0]) || 172));
      const finalWeight = incomingWeight > 0 ? incomingWeight : (Number(existingRow[1]) || 68);
      const finalGender = preserveExistingMeta && existingRow[3]
        ? String(existingRow[3])
        : (incomingGender || String(existingRow[3] || ''));
      const finalBirth = preserveExistingMeta && existingRow[4]
        ? normalizeDateKeyGAS(existingRow[4]) || String(existingRow[4])
        : (incomingBirth || (existingRow[4] ? (normalizeDateKeyGAS(existingRow[4]) || String(existingRow[4])) : ''));
      const finalActivity = preserveExistingMeta && existingRow[5]
        ? String(existingRow[5])
        : (incomingActivity || String(existingRow[5] || ''));

      const rowValues = [
        finalHeight,
        finalWeight,
        updatedAt,
        finalGender,
        finalBirth,
        finalActivity
      ];
      if (hasExistingRow) {
        profSheet.getRange(2, 1, 1, 6).setValues([rowValues]);
      } else {
        profSheet.appendRow(rowValues);
      }

      return ContentService.createTextOutput(JSON.stringify({ status: 'success' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 有酸素種別マスタの保存
    if (data.action === 'SAVE_CARDIO_TYPES' && Array.isArray(data.cardioTypes)) {
      let ctSheet = ss.getSheetByName('cardio_types');
      if (!ctSheet) {
        ctSheet = ss.insertSheet('cardio_types');
        ctSheet.appendRow(['type_id', 'name', 'default_mets']);
        ctSheet.getRange(1, 1, 1, 3).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');
      }
      const lastRow = ctSheet.getLastRow();
      if (lastRow > 1) {
        ctSheet.getRange(2, 1, lastRow - 1, 3).clearContent();
      }
      const rows = data.cardioTypes.map(function(ct) {
        return [ct.id, ct.name, Number(ct.defaultMets) || 6.0];
      });
      if (rows.length > 0) {
        ctSheet.getRange(2, 1, rows.length, 3).setValues(rows);
      }

      return ContentService.createTextOutput(JSON.stringify({ status: 'success' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 体組成ログ（体重・筋肉量・体脂肪率）の保存・更新
    if (data.action === 'SAVE_BODY_METRICS') {
      const incoming = Array.isArray(data.metrics) ? data.metrics : (data.metric ? [data.metric] : []);
      let bmSheet = ss.getSheetByName('body_metrics');
      if (!bmSheet) {
        bmSheet = ss.insertSheet('body_metrics');
        bmSheet.appendRow(['date', 'weight_kg', 'muscle_mass_kg', 'body_fat_pct', 'measured_at', 'note']);
        bmSheet.getRange(1, 1, 1, 6).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');
      }

      const existingData = bmSheet.getDataRange().getValues();
      const mapByDate = {};
      for (let i = 1; i < existingData.length; i++) {
        const r = existingData[i];
        const dKey = normalizeDateKeyGAS(r[0]);
        if (!dKey) continue;
        mapByDate[dKey] = {
          date: dKey,
          weightKg: r[1] !== '' && r[1] !== null && !isNaN(Number(r[1])) && Number(r[1]) > 0 ? Number(r[1]) : '',
          muscleMassKg: r[2] !== '' && r[2] !== null && !isNaN(Number(r[2])) && Number(r[2]) > 0 ? Number(r[2]) : '',
          bodyFatPct: r[3] !== '' && r[3] !== null && !isNaN(Number(r[3])) && Number(r[3]) > 0 ? Number(r[3]) : '',
          measuredAt: r[4] ? toIsoDateSafe(r[4]) : (dKey + 'T08:00:00.000+09:00'),
          note: String(r[5] || '')
        };
      }

      incoming.forEach(function(item) {
        if (!item) return;
        const dKey = normalizeDateKeyGAS(item.date || item.measuredAt);
        if (!dKey) return;
        const prev = mapByDate[dKey] || {};
        mapByDate[dKey] = {
          date: dKey,
          weightKg: item.weightKg !== undefined && item.weightKg !== null && item.weightKg !== '' ? Number(item.weightKg) : (prev.weightKg !== undefined ? prev.weightKg : ''),
          muscleMassKg: item.muscleMassKg !== undefined && item.muscleMassKg !== null && item.muscleMassKg !== '' ? Number(item.muscleMassKg) : (prev.muscleMassKg !== undefined ? prev.muscleMassKg : ''),
          bodyFatPct: item.bodyFatPct !== undefined && item.bodyFatPct !== null && item.bodyFatPct !== '' ? Number(item.bodyFatPct) : (prev.bodyFatPct !== undefined ? prev.bodyFatPct : ''),
          measuredAt: item.measuredAt || prev.measuredAt || new Date().toISOString(),
          note: item.note !== undefined ? String(item.note) : (prev.note || '')
        };
      });

      const sortedDates = Object.keys(mapByDate).sort(function(a, b) {
        return b.localeCompare(a);
      });
      const outRows = sortedDates.map(function(k) {
        const e = mapByDate[k];
        return [e.date, e.weightKg, e.muscleMassKg, e.bodyFatPct, e.measuredAt, e.note];
      });

      const lastRow = bmSheet.getLastRow();
      if (lastRow > 1) {
        bmSheet.getRange(2, 1, lastRow - 1, 6).clearContent();
      }
      if (outRows.length > 0) {
        bmSheet.getRange(2, 1, outRows.length, 6).setValues(outRows);
      }

      return ContentService.createTextOutput(JSON.stringify({ status: 'success', count: outRows.length }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 体組成ログの削除
    if (data.action === 'DELETE_BODY_METRIC' && data.date) {
      const targetDate = normalizeDateKeyGAS(data.date);
      const bmSheet = ss.getSheetByName('body_metrics');
      if (bmSheet && targetDate) {
        const existingData = bmSheet.getDataRange().getValues();
        const remaining = [];
        for (let i = 1; i < existingData.length; i++) {
          const dKey = normalizeDateKeyGAS(existingData[i][0]);
          if (dKey && dKey !== targetDate) {
            remaining.push([
              dKey,
              existingData[i][1],
              existingData[i][2],
              existingData[i][3],
              existingData[i][4],
              existingData[i][5]
            ]);
          }
        }
        const lastRow = bmSheet.getLastRow();
        if (lastRow > 1) {
          bmSheet.getRange(2, 1, lastRow - 1, 6).clearContent();
        }
        if (remaining.length > 0) {
          bmSheet.getRange(2, 1, remaining.length, 6).setValues(remaining);
        }
      }
      return ContentService.createTextOutput(JSON.stringify({ status: 'success' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 食事ログの保存・更新（item_id でアップサート）
    if (data.action === 'SAVE_MEAL_LOGS') {
      const incoming = Array.isArray(data.mealLogs) ? data.mealLogs : (data.mealLog ? [data.mealLog] : []);
      let mealSheet = ss.getSheetByName('meal_logs');
      if (!mealSheet) {
        mealSheet = ss.insertSheet('meal_logs');
        mealSheet.appendRow([
          'item_id', 'date', 'category', 'name', 'servings',
          'calories', 'protein_g', 'fat_g', 'carbs_g', 'salt_g', 'fiber_g',
          'logged_at', 'is_synced_health', 'note', 'source', 'updated_at', 'brand'
        ]);
        mealSheet.getRange(1, 1, 1, 17).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');
      } else {
        ensureSheetMinColumns(mealSheet, 17);
        if (mealSheet.getLastColumn() < 17) {
          mealSheet.getRange(1, 17).setValue('brand');
        }
      }

      const existingData = mealSheet.getDataRange().getValues();
      const mapById = {};
      for (let i = 1; i < existingData.length; i++) {
        const r = existingData[i];
        const mId = String(r[0] || '').trim();
        if (!mId) continue;
        const padded = padRow(r, 17);
        padded[0] = mId;
        padded[1] = normalizeDateKeyGAS(r[1]) || String(r[1] || '');
        mapById[mId] = padded;
      }

      incoming.forEach(function(item) {
        if (!item || !item.id) return;
        const dKey = normalizeDateKeyGAS(item.date || item.loggedAt);
        if (!dKey) return;
        const loggedIso = item.loggedAt || new Date().toISOString();
        mapById[item.id] = [
          item.id,
          dKey,
          item.category || 'snack',
          item.name || '食事',
          Number(item.servings) > 0 ? Number(item.servings) : 1,
          Number(item.calories) || 0,
          Number(item.proteinG) || 0,
          Number(item.fatG) || 0,
          Number(item.carbsG) || 0,
          Number(item.saltG) || 0,
          item.fiberG !== undefined && item.fiberG !== null ? Number(item.fiberG) : '',
          loggedIso,
          item.isSyncedWithHealth ? 'TRUE' : 'FALSE',
          item.note || '',
          item.source || '',
          item.updatedAt || loggedIso,
          item.brand || ''
        ];
      });

      const outRows = Object.keys(mapById)
        .map(function(k) { return mapById[k]; })
        .sort(function(a, b) {
          return new Date(b[11]).getTime() - new Date(a[11]).getTime();
        });

      const lastRow = mealSheet.getLastRow();
      if (lastRow > 1) {
        mealSheet.getRange(2, 1, lastRow - 1, 17).clearContent();
      }
      if (outRows.length > 0) {
        mealSheet.getRange(2, 1, outRows.length, 17).setValues(outRows);
      }

      return ContentService.createTextOutput(JSON.stringify({ status: 'success', count: outRows.length }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 食事ログの削除
    if (data.action === 'DELETE_MEAL_LOG' && data.itemId) {
      const targetId = String(data.itemId).trim();
      const mealSheet = ss.getSheetByName('meal_logs');
      if (mealSheet && targetId) {
        ensureSheetMinColumns(mealSheet, 17);
        const existingData = mealSheet.getDataRange().getValues();
        const remaining = [];
        for (let i = 1; i < existingData.length; i++) {
          const r = existingData[i];
          const mId = String(r[0] || '').trim();
          if (mId && mId !== targetId) {
            remaining.push(padRow(r, 17));
          }
        }
        const lastRow = mealSheet.getLastRow();
        if (lastRow > 1) {
          mealSheet.getRange(2, 1, lastRow - 1, 17).clearContent();
        }
        if (remaining.length > 0) {
          mealSheet.getRange(2, 1, remaining.length, 17).setValues(remaining);
        }
      }
      return ContentService.createTextOutput(JSON.stringify({ status: 'success' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // マイフード・定番セット・Web登録食品DBの保存
    if (data.action === 'SAVE_FOOD_MASTERS' && Array.isArray(data.foodMasters)) {
      let fmSheet = ss.getSheetByName('food_masters');
      if (!fmSheet) {
        fmSheet = ss.insertSheet('food_masters');
        fmSheet.appendRow([
          'food_id', 'name', 'is_meal_set', 'default_category',
          'calories', 'protein_g', 'fat_g', 'carbs_g', 'salt_g', 'fiber_g',
          'usage_count', 'last_used_at', 'items_json',
          'brand', 'amount_label', 'source_url', 'source_title', 'is_web_verified'
        ]);
        fmSheet.getRange(1, 1, 1, 18).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');
      } else {
        ensureSheetMinColumns(fmSheet, 18);
        if (fmSheet.getLastColumn() < 18) {
          fmSheet.getRange(1, 14, 1, 5).setValues([['brand', 'amount_label', 'source_url', 'source_title', 'is_web_verified']]);
        }
      }
      const lastRow = fmSheet.getLastRow();
      if (lastRow > 1) {
        fmSheet.getRange(2, 1, lastRow - 1, 18).clearContent();
      }
      const rows = data.foodMasters.map(function(fm) {
        return [
          fm.id,
          fm.name,
          fm.isMealSet ? 'TRUE' : 'FALSE',
          fm.defaultCategory || '',
          Number(fm.calories) || 0,
          Number(fm.proteinG) || 0,
          Number(fm.fatG) || 0,
          Number(fm.carbsG) || 0,
          Number(fm.saltG) || 0,
          fm.fiberG !== undefined && fm.fiberG !== null ? Number(fm.fiberG) : '',
          Number(fm.usageCount) || 0,
          fm.lastUsedAt || '',
          fm.items ? JSON.stringify(fm.items) : '',
          fm.brand || '',
          fm.amountLabel || '',
          fm.sourceUrl || '',
          fm.sourceTitle || '',
          fm.isWebVerified ? 'TRUE' : 'FALSE'
        ];
      });
      if (rows.length > 0) {
        fmSheet.getRange(2, 1, rows.length, 18).setValues(rows);
      }

      return ContentService.createTextOutput(JSON.stringify({ status: 'success' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 減量・栄養目標設定の保存
    if (data.action === 'SAVE_NUTRITION_GOAL' && data.goal) {
      let ngSheet = ss.getSheetByName('nutrition_goals');
      if (!ngSheet) {
        ngSheet = ss.insertSheet('nutrition_goals');
        ngSheet.appendRow(['goal_json', 'updated_at']);
        ngSheet.getRange(1, 1, 1, 2).setBackground('#1e293b').setFontColor('#ffffff').setFontWeight('bold');
      }
      const updatedAt = data.goal.updatedAt || new Date().toISOString();
      const rowValues = [JSON.stringify(data.goal), updatedAt];
      if (ngSheet.getLastRow() >= 2) {
        ngSheet.getRange(2, 1, 1, 2).setValues([rowValues]);
      } else {
        ngSheet.appendRow(rowValues);
      }

      return ContentService.createTextOutput(JSON.stringify({ status: 'success' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // Gemini API プロキシによる食事栄養推定 / Web検索グラウンディング (スクリプトプロパティ GEMINI_API_KEY を使用)
    if (data.action === 'ESTIMATE_NUTRITION') {
      const apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
      if (!apiKey) {
        return ContentService.createTextOutput(JSON.stringify({
          status: 'error',
          message: 'GASのスクリプトプロパティに GEMINI_API_KEY が設定されていません。設定画面にローカルAPIキーを入力するか、GASへ登録してください。'
        })).setMimeType(ContentService.MimeType.JSON);
      }

      const useWebSearch = Boolean(data.useWebSearch);
      const parts = [{ text: String(data.prompt || '') }];
      if (data.text) {
        parts.push({ text: useWebSearch ? String(data.text) : ('食事のメモ・補足:\n' + String(data.text)) });
      }
      if (data.imageBase64) {
        parts.push({
          inline_data: {
            mime_type: String(data.imageMimeType || 'image/jpeg'),
            data: String(data.imageBase64)
          }
        });
      }

      const out = runGeminiRequestGAS(apiKey, data.model, parts, useWebSearch, Number(data.maxOutputTokens) || 0);
      return ContentService.createTextOutput(JSON.stringify(out))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 公式栄養成分ページ URL / PDF / 表テキストからの一括取り込み (案3)
    if (data.action === 'IMPORT_NUTRITION_BULK') {
      const apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
      if (!apiKey) {
        return ContentService.createTextOutput(JSON.stringify({
          status: 'error',
          message: 'GASのスクリプトプロパティに GEMINI_API_KEY が設定されていません。設定画面にローカルAPIキーを入力するか、GASへ登録してください。'
        })).setMimeType(ContentService.MimeType.JSON);
      }

      const url = String(data.url || '').trim();
      const brand = String(data.brand || '').trim();
      const categoryHint = String(data.categoryHint || '').trim();
      const rawText = String(data.rawText || '').trim();
      const fileBase64 = String(data.fileBase64 || '').trim();
      const fileMimeType = String(data.fileMimeType || 'application/pdf').trim();
      const prompt = String(data.prompt || '').trim();

      const parts = [{ text: prompt }];
      const metaLines = [];
      if (brand) metaLines.push('対象店舗・ブランド: ' + brand);
      if (categoryHint) metaLines.push('対象カテゴリ・絞り込み: ' + categoryHint);
      if (url) metaLines.push('参照URL: ' + url);
      if (metaLines.length > 0) {
        parts.push({ text: metaLines.join('\n') });
      }

      let useWebSearch = false;
      let fetchMode = 'text';
      let directFetched = false;

      if (fileBase64) {
        parts.push({
          inline_data: {
            mime_type: fileMimeType,
            data: fileBase64
          }
        });
        fetchMode = 'file';
        directFetched = true;
      } else if (rawText) {
        parts.push({ text: '栄養成分表テキスト:\n' + rawText.slice(0, 90000) });
        fetchMode = 'text';
        directFetched = true;
      } else if (url) {
        if (!/^https?:\/\//i.test(url)) {
          return ContentService.createTextOutput(JSON.stringify({
            status: 'error',
            message: 'URLは http:// または https:// で始まる形式で指定してください'
          })).setMimeType(ContentService.MimeType.JSON);
        }
        try {
          const fetchRes = UrlFetchApp.fetch(url, {
            method: 'get',
            muteHttpExceptions: true,
            followRedirects: true,
            headers: {
              'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36',
              'Accept': 'application/pdf,text/html,application/xhtml+xml,*/*;q=0.8'
            }
          });
          const fCode = fetchRes.getResponseCode();
          if (fCode >= 200 && fCode < 300) {
            const headers = fetchRes.getAllHeaders ? fetchRes.getAllHeaders() : fetchRes.getHeaders();
            const cType = String(headers['Content-Type'] || headers['content-type'] || '').toLowerCase();
            const isPdf = cType.indexOf('application/pdf') >= 0 || /\.pdf(\?|$)/i.test(url);
            if (isPdf) {
              const bytes = fetchRes.getBlob().getBytes();
              if (bytes && bytes.length > 0 && bytes.length <= 15 * 1024 * 1024) {
                parts.push({
                  inline_data: {
                    mime_type: 'application/pdf',
                    data: Utilities.base64Encode(bytes)
                  }
                });
                fetchMode = 'pdf_url';
                directFetched = true;
              }
            } else {
              const html = fetchRes.getContentText('UTF-8');
              const cleaned = htmlToCompactTextGAS(html);
              if (cleaned.length >= 200) {
                parts.push({ text: '取得した公式ページの本文・表データ:\n' + cleaned.slice(0, 85000) });
                fetchMode = 'html_url';
                directFetched = true;
              }
            }
          }
        } catch (fetchErr) {
          Logger.log('URL直接取得スキップ (Web検索へフォールバック): ' + fetchErr);
        }

        if (!directFetched) {
          useWebSearch = true;
          fetchMode = 'web_search';
          parts.push({ text: '上記URLおよび公式サイトの公開栄養成分表をGoogle検索で調べ、メニュー一覧を抽出してください。' });
        }
      } else if (brand) {
        useWebSearch = true;
        fetchMode = 'web_search';
      } else {
        return ContentService.createTextOutput(JSON.stringify({
          status: 'error',
          message: 'URL、PDF/画像、表テキスト、または店名のいずれかを指定してください'
        })).setMimeType(ContentService.MimeType.JSON);
      }

      const out = runGeminiRequestGAS(apiKey, data.model, parts, useWebSearch, 8192);
      out.fetchMode = fetchMode;
      if (url && out.status === 'success') {
        out.groundingSources = out.groundingSources || [];
        if (!out.groundingSources.some(function(s) { return s.uri === url; })) {
          out.groundingSources.unshift({ uri: url, title: brand ? (brand + ' 公式栄養成分') : '公式ページ' });
        }
      }
      return ContentService.createTextOutput(JSON.stringify(out))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 既存セッションIDの表記ゆれ一括マイグレーション
    if (data.action === 'MIGRATE_SESSION_IDS') {
      const migResult = migrateExistingSessionIds();
      return ContentService.createTextOutput(JSON.stringify({ status: 'success', migration: migResult }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(JSON.stringify({ status: 'unknown_action' }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: error.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * HTML文字列を表構造を残しつつコンパクトなテキストへ整形
 */
function htmlToCompactTextGAS(html) {
  if (!html) return '';
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<(?:td|th)[^>]*>/gi, '\t')
    .replace(/<\/(?:tr|p|div|li|h[1-6]|br|section|article)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Gemini API 呼び出し共通ヘルパー（高速モデル優先・健全性キャッシュ・Web検索即時フォールバック）
 */
function runGeminiRequestGAS(apiKey, rawModelInput, parts, useWebSearch, maxOutputTokens) {
  const DEPRECATED_MODELS = {
    'gemini-2.5-flash': true,
    'gemini-2.5-pro': true,
    'gemini-2.0-flash': true,
    'gemini-1.5-flash': true,
    'gemini-1.5-pro': true
  };
  const FAST_CANDIDATES = [
    'gemini-flash-lite-latest',
    'gemini-3.5-flash-lite',
    'gemini-flash-latest',
    'gemini-3.8-flash'
  ];

  let scriptCache = null;
  try {
    scriptCache = CacheService.getScriptCache();
  } catch (_) {}

  function cacheGet(key) {
    try {
      return scriptCache ? scriptCache.get(key) : null;
    } catch (_) {
      return null;
    }
  }
  function cachePut(key, val, ttlSec) {
    try {
      if (scriptCache) scriptCache.put(key, String(val), ttlSec);
    } catch (_) {}
  }

  const rawModel = String(rawModelInput || '').trim();
  const primaryModel = (!rawModel || DEPRECATED_MODELS[rawModel]) ? 'gemini-flash-lite-latest' : rawModel;

  function buildCandidateQueue(preferFastest) {
    const cachedGood = cacheGet('GEMINI_LAST_GOOD_MODEL') || '';
    const rawList = [];
    // 前回成功した健全モデルがあれば最優先（指定モデルがクールダウン中のとき・Web検索時）
    if (cachedGood && !DEPRECATED_MODELS[cachedGood] && !cacheGet('GEMINI_BAD_' + cachedGood)) {
      if (preferFastest || cacheGet('GEMINI_BAD_' + primaryModel)) {
        rawList.push(cachedGood);
      }
    }
    rawList.push(primaryModel);
    if (cachedGood && !DEPRECATED_MODELS[cachedGood]) {
      rawList.push(cachedGood);
    }
    for (let i = 0; i < FAST_CANDIDATES.length; i++) {
      rawList.push(FAST_CANDIDATES[i]);
    }

    const healthy = [];
    const cooled = [];
    const seen = {};
    for (let i = 0; i < rawList.length; i++) {
      const m = rawList[i];
      if (!m || seen[m]) continue;
      seen[m] = true;
      if (cacheGet('GEMINI_BAD_' + m)) {
        cooled.push(m);
      } else {
        healthy.push(m);
      }
    }
    // 健全なモデルがあれば最大3件だけ試す。全滅していればクールダウン済みから上位2件を試す
    const merged = healthy.length > 0 ? healthy.concat(cooled) : cooled;
    return merged.slice(0, 3);
  }

  function executeOnce(modelName, withWebSearch) {
    const geminiBody = {
      contents: [{ parts: parts }],
      generationConfig: {
        temperature: withWebSearch ? 0.1 : 0.2
      }
    };
    if (maxOutputTokens && maxOutputTokens > 0) {
      geminiBody.generationConfig.maxOutputTokens = maxOutputTokens;
    }
    if (withWebSearch) {
      geminiBody.tools = [{ google_search: {} }];
    } else {
      geminiBody.generationConfig.responseMimeType = 'application/json';
    }
    const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(modelName) + ':generateContent?key=' + encodeURIComponent(apiKey);
    const res = UrlFetchApp.fetch(endpoint, {
      method: 'post',
      contentType: 'application/json',
      muteHttpExceptions: true,
      payload: JSON.stringify(geminiBody)
    });
    return {
      code: res.getResponseCode(),
      bodyText: res.getContentText()
    };
  }

  function parseSuccessResponse(bodyText, usedModel, usedSearchFlag, fallbackNotice) {
    const parsed = JSON.parse(bodyText);
    const rawParts = parsed && parsed.candidates && parsed.candidates[0] && parsed.candidates[0].content && Array.isArray(parsed.candidates[0].content.parts)
      ? parsed.candidates[0].content.parts
      : [];
    const candidateText = rawParts
      .filter(function(p) { return p && typeof p.text === 'string' && !p.thought; })
      .map(function(p) { return p.text; })
      .join('\n')
      .trim();

    if (!candidateText) {
      return {
        status: 'error',
        usedModel: usedModel,
        message: 'Gemini APIから有効な推定結果が返されませんでした'
      };
    }

    const groundingSources = [];
    const chunks = parsed && parsed.candidates && parsed.candidates[0] && parsed.candidates[0].groundingMetadata && Array.isArray(parsed.candidates[0].groundingMetadata.groundingChunks)
      ? parsed.candidates[0].groundingMetadata.groundingChunks
      : [];
    const seenUrls = {};
    for (let i = 0; i < chunks.length; i++) {
      const w = chunks[i] && chunks[i].web;
      if (w && w.uri && !seenUrls[w.uri]) {
        seenUrls[w.uri] = true;
        groundingSources.push({
          uri: String(w.uri),
          title: w.title ? String(w.title) : ''
        });
      }
    }

    const out = {
      status: 'success',
      result: candidateText,
      usedModel: usedModel,
      usedWebSearch: usedSearchFlag,
      groundingSources: groundingSources
    };
    if (fallbackNotice) {
      out.fallbackNotice = fallbackNotice;
    }
    return out;
  }

  function isNotFoundOrDeprecated(httpCode, bodyStr) {
    if (httpCode === 404) return true;
    const lower = String(bodyStr || '').toLowerCase();
    return (
      lower.indexOf('not found') >= 0 ||
      lower.indexOf('no longer available') >= 0 ||
      lower.indexOf('deprecated') >= 0 ||
      lower.indexOf('not supported for generatecontent') >= 0 ||
      lower.indexOf('invalid model') >= 0
    );
  }

  function isTransientOrQuota(httpCode, bodyStr) {
    if (httpCode === 503 || httpCode === 500 || httpCode === 502 || httpCode === 504 || httpCode === 429) {
      return true;
    }
    const lower = String(bodyStr || '').toLowerCase();
    return (
      lower.indexOf('high demand') >= 0 ||
      lower.indexOf('overloaded') >= 0 ||
      lower.indexOf('temporarily unavailable') >= 0 ||
      lower.indexOf('resource_exhausted') >= 0
    );
  }

  function discoverOneFallbackModelGAS(triedMap) {
    const excludedKw = [
      'embedding', 'tts', 'image', 'audio', 'veo', 'imagen',
      'robotics', 'computer-use', 'learnlm', 'gemma', 'live', 'aqa', 'omni'
    ];
    try {
      const listRes = UrlFetchApp.fetch(
        'https://generativelanguage.googleapis.com/v1beta/models?key=' + encodeURIComponent(apiKey),
        { method: 'get', muteHttpExceptions: true }
      );
      if (listRes.getResponseCode() !== 200) return '';
      const listJson = JSON.parse(listRes.getContentText());
      const models = Array.isArray(listJson.models) ? listJson.models : [];
      const usable = [];
      for (let i = 0; i < models.length; i++) {
        const m = models[i];
        if (!m || !m.name || !Array.isArray(m.supportedGenerationMethods)) continue;
        if (m.supportedGenerationMethods.indexOf('generateContent') < 0) continue;
        const shortName = String(m.name).replace(/^models\//, '');
        if (shortName.indexOf('gemini-') !== 0 || triedMap[shortName] || DEPRECATED_MODELS[shortName]) {
          continue;
        }
        let skip = false;
        for (let k = 0; k < excludedKw.length; k++) {
          if (shortName.indexOf(excludedKw[k]) >= 0) {
            skip = true;
            break;
          }
        }
        if (!skip) usable.push(shortName);
      }
      usable.sort(function(a, b) {
        const sa = a.indexOf('flash-lite') >= 0 ? 300 : (a.indexOf('flash') >= 0 ? 200 : 100);
        const sb = b.indexOf('flash-lite') >= 0 ? 300 : (b.indexOf('flash') >= 0 ? 200 : 100);
        if (sb !== sa) return sb - sa;
        return a < b ? 1 : (a > b ? -1 : 0);
      });
      return usable[0] || '';
    } catch (_) {
      return '';
    }
  }

  // 1. Web検索モードが要求された場合：
  // 無料枠等で Google検索グラウンディングが制限(400/403/429)される場合は総当たりせず即座に高速JSONモードへ切替
  let effectiveWebSearch = Boolean(useWebSearch);
  let webFallbackNotice = '';

  if (effectiveWebSearch) {
    if (cacheGet('GEMINI_WEB_SEARCH_BLOCKED') === '1') {
      effectiveWebSearch = false;
      webFallbackNotice = '現在Web検索グラウンディングがAPIプラン/クォータ制限中のため、高速AIモードで取得しました。数値をご確認ください。';
    } else {
      const searchCandidates = buildCandidateQueue(true);
      const searchModel = searchCandidates[0] || 'gemini-flash-lite-latest';
      const searchRes = executeOnce(searchModel, true);
      if (searchRes.code >= 200 && searchRes.code < 300) {
        cachePut('GEMINI_LAST_GOOD_MODEL', searchModel, 1800);
        return parseSuccessResponse(searchRes.bodyText, searchModel, true, '');
      }
      if (searchRes.code === 400 || searchRes.code === 403 || searchRes.code === 429) {
        // 無料枠制限・ツール非対応を15分キャッシュし、同一リクエスト内で即座に通常JSONモードへ切替
        cachePut('GEMINI_WEB_SEARCH_BLOCKED', '1', 900);
        effectiveWebSearch = false;
        webFallbackNotice = 'Web検索ツールがAPIプラン/クォータ制限中のため、高速AIモードへ自動切替して取得しました。数値をご確認ください。';
      } else if (isNotFoundOrDeprecated(searchRes.code, searchRes.bodyText)) {
        cachePut('GEMINI_BAD_' + searchModel, '404', 3600);
        effectiveWebSearch = false;
        webFallbackNotice = 'Web検索ツールが一時利用できなかったため、高速AIモードで取得しました。数値をご確認ください。';
      } else {
        // 503等の一時高負荷時は1つ別モデルでWeb検索を試さず、高速JSONモードへ自動フォールバック
        cachePut('GEMINI_BAD_' + searchModel, String(searchRes.code), 300);
        effectiveWebSearch = false;
        webFallbackNotice = 'Web検索サーバーが混雑していたため、高速AIモードで取得しました。数値をご確認ください。';
      }
    }
  }

  // 2. 高速JSONモード（写真判定・テキスト推定・Web検索フォールバック共通）
  const queue = buildCandidateQueue(false);
  const triedModels = {};
  let code = 0;
  let bodyText = '';
  let usedModel = queue[0] || primaryModel;
  let all404 = true;
  let retry503Model = '';

  for (let idx = 0; idx < queue.length; idx++) {
    const mName = queue[idx];
    if (!mName || triedModels[mName]) continue;
    triedModels[mName] = true;
    usedModel = mName;

    const r = executeOnce(mName, false);
    code = r.code;
    bodyText = r.bodyText;

    if (code >= 200 && code < 300) {
      cachePut('GEMINI_LAST_GOOD_MODEL', mName, 1800);
      return parseSuccessResponse(bodyText, mName, false, webFallbackNotice);
    }

    if (isNotFoundOrDeprecated(code, bodyText)) {
      cachePut('GEMINI_BAD_' + mName, '404', 3600);
      continue;
    }

    all404 = false;
    if (isTransientOrQuota(code, bodyText)) {
      cachePut('GEMINI_BAD_' + mName, String(code), 300);
      if (code === 503 && !retry503Model) {
        retry503Model = mName;
      }
      continue;
    }

    // 400 (不正なリクエスト等) は別モデルでも同じため即中断
    break;
  }

  // すべての静的候補が404/廃止だった場合のみ、1モデルだけ動的取得して試行
  if (all404) {
    const discovered = discoverOneFallbackModelGAS(triedModels);
    if (discovered) {
      usedModel = discovered;
      const r = executeOnce(discovered, false);
      code = r.code;
      bodyText = r.bodyText;
      if (code >= 200 && code < 300) {
        cachePut('GEMINI_LAST_GOOD_MODEL', discovered, 1800);
        return parseSuccessResponse(bodyText, discovered, false, webFallbackNotice);
      }
    }
  }

  // 全候補が503高負荷だった場合のみ 600ms 待って1回だけ再試行（429時は待たずに即時返却）
  if (retry503Model && code === 503) {
    Utilities.sleep(600);
    usedModel = retry503Model;
    const r = executeOnce(retry503Model, false);
    code = r.code;
    bodyText = r.bodyText;
    if (code >= 200 && code < 300) {
      cachePut('GEMINI_LAST_GOOD_MODEL', retry503Model, 1800);
      return parseSuccessResponse(bodyText, retry503Model, false, webFallbackNotice);
    }
  }

  const errMessage = code === 429
    ? 'Gemini APIの利用枠（リクエスト上限）に達しています。1分ほど待ってから再度お試しください。(' + usedModel + ' / HTTP 429)'
    : isTransientOrQuota(code, bodyText)
    ? 'Geminiサーバーが一時的に混雑しています。数秒後にもう一度お試しください。(' + usedModel + ' / HTTP ' + code + ')'
    : 'Gemini APIエラー (' + usedModel + ' / HTTP ' + code + '): ' + bodyText.slice(0, 180);

  return {
    status: 'error',
    httpCode: code,
    usedModel: usedModel,
    toolError: false,
    message: errMessage
  };
}
