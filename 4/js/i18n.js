// Chinese / English localization for Table Wars: Command.
// Pure logic (safe to import in Node). Mutates display-only fields on SKILLS / LEVELS
// so existing renderers stay simple; all behaviour (`check`, ids, numbers) is untouched.

export const LANG_KEY = 'tw-lang-v1';
let current = null;
const listeners = new Set();

export function getLang() {
  if (current) return current;
  try {
    const saved = globalThis.localStorage?.getItem(LANG_KEY);
    if (saved === 'zh' || saved === 'en') return (current = saved);
  } catch { }
  const nav = (globalThis.navigator?.language || 'zh').toLowerCase();
  return (current = nav.startsWith('zh') ? 'zh' : 'en');
}

export function setLang(l) {
  current = l === 'en' ? 'en' : 'zh';
  try { globalThis.localStorage?.setItem(LANG_KEY, current); } catch { }
  applyLangToData(current);
  for (const fn of listeners) { try { fn(current); } catch { } }
  return current;
}

export function onLangChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export const fmt = (tpl, vars = {}) => String(tpl ?? '').replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');

export const UI = {
  zh: {
    titleHtml: '餐桌<br>坦克战', levelEntry: '关卡战役', mpEntry: '联机对战', spEntry: '单机 / 战役', campaignTitle: '关卡战役', langBtn: 'EN', langAria: '切换到英文',
    play: '在我的餐桌上开战', virtual: '不开启摄像头游玩', here1: '开始游戏', sub: '你的蓝色坦克对抗红色敌军。消灭所有红色坦克即可获胜。',
    qr: '想在自己的餐桌上开战？用手机摄像头对准这里。', you: '我方', foes: '敌方', copy: '复制链接', copied: '已复制',
    load: '加载中', credits: '制作信息', camera: '正在开启摄像头', find: '将摄像头对准桌面', move: '缓慢移动手机，环绕桌面', more: '再多展示一点，绕到桌面的另一侧', ready: '桌面已就绪', down: '将手机向下倾斜，对准桌面', slower: '再慢一点', done: '开始战斗', build: '正在构建战场',
    hint: '点选一辆坦克，再点击桌面', hintAR: '圈选你的坦克，再点击桌面', aim: '在桌面上划出空袭路线', aimCancelHint: '左键使用 · 右键取消（触屏单击使用 · 第二指点屏取消）', all: '全选', strike: '空袭', win: '胜利', lose: '失败', draw: '平局', again: '再战一局', rescan: '重新扫描', resume: '继续', sound: '音效', size: '坦克尺寸', s: 'S', m: 'M', l: 'L', exit: '退出', left: '辆幸存', lost: '跟丢了桌面，请重新对准桌面', close: '关闭', on: '开', off: '关', full: '全屏', unfull: '退出全屏', nofull: '此处无法进入全屏', restart: '重新开始',
    allowed: '权限已开启，请点击“在我的餐桌上开战”', denied: '无法使用摄像头', deniedT: '请允许此页面使用摄像头和运动传感器，然后重试。', nosup: '此处无法使用摄像头', nosupT: '请复制链接，在 Safari 中打开并粘贴到地址栏。在应用内嵌浏览器中摄像头无法工作。', fail: '摄像头启动失败', gone: '手机的图形渲染已中断', retry: '重试', here: '在这里开战', back: '返回', small: '桌面太小了', smallT: '请清理出一些空间，或展示整张桌面。', bare: '未能识别桌面物体', bareT: '无法计算出桌上物体的形状。', bareFew: '画面太少。请从不同角度缓慢环绕桌面移动手机。', bareOld: '此浏览器无法计算物体形状。iPhone 需要 iOS 26 或更高版本。', bareGo: '在空桌面上开战',
    // tactical bar & HUD
    grpAll: '全部', actOff: '交替跃进', stAssault: '突击', stHold: '固守', stSpread: '疏散', stWatch: '警戒',
    prepTip: '战前部署 · 点「布雷」后点击桌面', ucHold: '固守', ucDisperse: '疏散', ucCancel: '自主',
    resultSetup: '重新编队', lvNext: '下一关', lvRetry: '重试本关', lvToList: '关卡列表', setupBtn: '编队与战役模式', sheetLevels: '关卡列表',
    modeA: '歼灭战', modeAs: '消灭全部敌军', modeH: '守住据点', modeHs: '累计控制 45 秒', modeQ: '摧毁指挥部', modeQs: '击毁敌方指挥所',
    msA: '歼灭', msH: '守点', msQ: '指挥所',
    budgetLabel: '出战分已用 / 上限', setupTitle: '战前编队', setupDesc: '选择战役模式，在出战分上限内配置你的装甲部队；不同车型占用分数不同。',
    setupGo: '开始部署', setupAuto: '自动配队', presetBtn: '推荐编队', startLevelBtn: '开始关卡', setupDescLevel: '{brief} 在预算内调整出战组合，或直接使用推荐编队。',
    lvStart: '进入编队', lvClose: '返回列表',
    sh_airstrike: '在桌面上划出空袭路线', sh_precision: '锁定敌方单车或指挥部，巡飞弹追踪打击', sh_cluster: '点击桌面投放集束弹药', sh_smoke: '点击桌面释放 20 秒烟幕', sh_ew: '点击桌面实施电子干扰', sh_recon: '点击桌面派出侦察指示', sh_mine: '点击桌面布设反坦克雷场', sh_repair: '点击己方单车进行抢修',
    sm_airstrike: '空袭航线已确认', sm_precision: '巡飞弹已发射', sm_cluster: '集束弹药投放中', sm_smoke: '烟幕已展开', sm_ew: '电子干扰生效', sm_recon: '侦察指示已展开', sm_mine: '雷场已布设', sm_repair: '战地抢修完成',
    prepOnly: '战前部署阶段仅可预置反坦克雷场', skillEmpty: '该技能次数已用尽', errPrep: '战前部署仅可布雷', errJammed: '电子干扰：无法锁定该区域', errTarget: '目标无效',
    tapTable: '请点击桌面', pickEnemy: '请点选敌方单位或指挥所', pickAlly: '请点选己方单位', prepTapHint: '战前部署：点击「布雷」预置反坦克雷场',
    focusOne: '单控锁定目标', focusMulti: '集火目标', altOn: 'A 队推进，B 队掩护；每 6 秒自动交替',
    stance_assault: '突击姿态：主动前压', stance_hold: '固守姿态：依托掩体', stance_spread: '疏散姿态：降低范围伤害', stance_overwatch: '警戒姿态：原地掩护射击',
    evStart: '战斗开始！', evHqDownFoe: '敌方指挥部已摧毁', evHqDownOwn: '我方指挥部被摧毁', evTimeout: '任务超时', evHqKillWin: '敌方指挥部已击毁', evHqLoss: '己方指挥部被击毁',
    actSwap: '{g} 队推进，另一队掩护射击', evDisperse: '已下达分散指令', evFocus: '单控锁定目标',
    holdLabel: '据点争夺', contested: '争夺中', ownHold: '我方控制', foeHold: '敌方控制', neutral: '无人占领', enemyHq: '敌方指挥部', ownHq: '我方指挥部',
    reasonHold: '（据点控制）', reasonHq: '（指挥部）', reasonAnnihilation: '', locked: '未解锁', unlockHint: '通过上一关以解锁',
    secUnit: '秒', ptUnit: '分',
    badgeLevel: '第 {no} 关 · {mode}', levelHudTitle: '第 {no} 关 · {name}', levelHudLeft: '剩余 {s}s',
    cardBest: '最佳 {t}s · 幸存 {n}', cardBudget: '{b} 分', briefNo: '第 {no} 关 · {mode} · 出战分 {budget}',
    goalMain: '主目标：{s}', goalStar: '星级目标：{s}', bestNote: ' 最佳记录 {t} 秒。', unitPt: '{c} 分',
    mapLabel: '作战地形：{m}', mapTagFmt: '地图 · {m}', budgetBonusFmt: '战役奖励 +{n}', budgetLabelRun: '出战分（含战役加成）',
    runBarEmpty: '尚未获得战役提升卡 · 通关任意关卡可三选一强化', runBarActive: '战役强化 {n} 项 · 出战分 +{b}',
    runPerkDetail: '战役强化一览', perkDraftTitle: '选择一项战役强化', perkDraftSub: '首次通关奖励 · 三选一（仅当前战役累积生效，重复通关不重复发卡）',
    perkReroll: '换一批（免费 1 次）', perkRerolled: '本关已重随过', perkPickHint: '选择此卡', perkStackFmt: '{n}/{max} 阶',
    lvResetBtn: '重置', resetTitle: '重置关卡战役？', resetBody: '将清空全部关卡的星级与最佳记录、重新锁定后续关卡，并清空当前战役已累计的所有提升卡与出战分加成。此操作不可撤销。',
    resetCancel: '取消', resetConfirm: '确认全部重置', resetDone: '关卡战役进度与提升卡已重置',
    lvResetOne: '重置本关', levelResetToast: '已重置本关至初始状态', claimRewardBtn: '领取提升卡奖励',
    nextWithLoadout: '下一关（保留编队）', budgetFromRun: '基础 {base} + 加成 {bonus}', mapsUnlockedHint: '关卡专属大地图（1.60–1.80 m）',
    mapSelectTitle: '作战地形', mapLockedNote: '关卡专属地形', groundCapFmt: '地面 {g}/{maxG} · 空中 {a}/{maxA}',
    perkAlreadyClaimed: '本关首通奖励已领取，重复通关不重复发卡', perkPickedFmt: '已选择：{t}', perkEmptyPool: '可选项已领完，无需再选', perkLater: '稍后选择（可在关卡列表补领）',
    setupTitleLevel: '第 {no} 关 · {name}', actLive: '交替 {g}', resLine: '{n} {left} · 用时 {t} 秒', levelEntryFmt: '关卡战役 · {n} 关',
    codexEntry: '技能与坦克说明', codexTitle: '战备手册', codexSub: '全部战术技能与装甲单位参数；战役强化可在局内进一步提升。',
    codexSkills: '技能说明', codexUnits: '坦克说明', codexClose: '关闭',
    codexAim_line: '划线指定路径', codexAim_point: '点击指定区域', codexAim_enemy: '点击锁定目标', codexAim_ally: '点击选择友军',
    codexCharges: '次数', codexCap: '上限', codexKey: '快捷键', codexCost: '出战分', codexHp: '装甲', codexSpeed: '速度',
    codexRange: '射程', codexArmor: '受击倍率', codexGun: '主武器', codexAlt: '副武器',
    codexDmg: '伤害', codexDps: '每秒伤害', codexReload: '装填', codexSalvo: '连发', codexSplash: '溅射', codexAir: '对空',
    codexKind_shell: '穿甲炮弹', codexKind_beam: '激光束', codexKind_rocket: '火箭齐射', codexKind_round: '机炮连射', codexKind_missile: '制导导弹',
    codexAirborne: '空中单位', codexAntiAir: '防空单位', codexCancel: '技能操作：左键使用 · 右键取消（触屏单击使用 · 第二指点屏取消）',
  },
  en: {
    titleHtml: 'TABLE<br>WARS', levelEntry: 'Campaign Levels', mpEntry: 'Multiplayer', spEntry: 'Solo / Campaign', campaignTitle: 'Campaign', langBtn: '中文', langAria: 'Switch to Chinese',
    play: 'Play on my table', virtual: 'Play without camera', here1: 'Play here', sub: 'Your blue armour against the red army. Wipe them out or complete the objective to win.',
    qr: 'To play on your own table, point your phone camera here.', you: 'You', foes: 'Enemy', copy: 'Copy link', copied: 'Copied',
    load: 'Loading', credits: 'Credits', camera: 'Starting camera', find: 'Point camera at the table', move: 'Move slowly around the table', more: 'A bit more — show the other side', ready: 'Table ready', down: 'Tilt phone down at the table', slower: 'A little slower', done: 'Start battle', build: 'Building battlefield',
    hint: 'Tap a tank, then tap the table', hintAR: 'Lasso your tanks, then tap the table', aim: 'Draw the air strike path on the table', aimCancelHint: 'Left-click to use · right-click to cancel (touch: tap to use · second finger cancels)', all: 'All', strike: 'Strike', win: 'VICTORY', lose: 'DEFEAT', draw: 'DRAW', again: 'Play again', rescan: 'Rescan', resume: 'Resume', sound: 'Sound', size: 'Tank size', s: 'S', m: 'M', l: 'L', exit: 'Exit', left: 'left', lost: 'Lost the table. Show it again', close: 'Close', on: 'on', off: 'off', full: 'Full screen', unfull: 'Exit full screen', nofull: 'Full screen unavailable here', restart: 'Restart',
    allowed: 'Allowed. Tap "Play on my table"', denied: 'Camera access denied', deniedT: 'Allow camera and motion sensors for this page, then try again.', nosup: 'Camera unavailable here', nosupT: 'Copy the link and open it in Safari. Camera does not work inside this app.', fail: 'Could not start', gone: 'Graphics were stopped by the phone', retry: 'Retry', here: 'Play here', back: 'Back', small: 'Table too small', smallT: 'Clear some space or show the whole table.', bare: 'Objects not recognised', bareT: 'Could not measure objects on the table.', bareFew: 'Too few frames. Move slowly around the table from different angles.', bareOld: 'This browser cannot measure shapes. iPhone needs iOS 26 or newer.', bareGo: 'Play on an empty table',
    grpAll: 'All', actOff: 'Leapfrog', stAssault: 'Assault', stHold: 'Hold', stSpread: 'Spread', stWatch: 'Watch',
    prepTip: 'Deployment · tap Mine then tap the table', ucHold: 'Hold', ucDisperse: 'Spread', ucCancel: 'Auto',
    resultSetup: 'Loadout', lvNext: 'Next level', lvRetry: 'Retry', lvToList: 'Level list', setupBtn: 'Loadout & Mode', sheetLevels: 'Level list',
    modeA: 'Annihilation', modeAs: 'Destroy all enemies', modeH: 'Hold Point', modeHs: 'Hold for 45 s total', modeQ: 'Destroy HQ', modeQs: 'Destroy enemy HQ',
    msA: 'Clear', msH: 'Hold', msQ: 'HQ',
    budgetLabel: 'Points used / budget', setupTitle: 'Loadout', setupDesc: 'Choose a battle mode and build your force within the deployment point budget. Each unit type costs different points.',
    setupGo: 'Deploy', setupAuto: 'Auto pick', presetBtn: 'Recommended', startLevelBtn: 'Start level', setupDescLevel: '{brief} Adjust within budget or use the recommended preset.',
    lvStart: 'To Loadout', lvClose: 'Back to list',
    sh_airstrike: 'Draw an air-strike path on the table', sh_precision: 'Lock an enemy unit or HQ with a loitering munition', sh_cluster: 'Tap the table to drop cluster munitions', sh_smoke: 'Tap the table to deploy 20 s smoke', sh_ew: 'Tap the table to jam enemy electronics', sh_recon: 'Tap the table for recon spotting', sh_mine: 'Tap the table to lay an AT minefield', sh_repair: 'Tap a friendly unit to repair armour',
    sm_airstrike: 'Air strike inbound', sm_precision: 'Loitering munition launched', sm_cluster: 'Cluster munitions away', sm_smoke: 'Smoke deployed', sm_ew: 'Electronic jamming active', sm_recon: 'Recon spotting active', sm_mine: 'Minefield laid', sm_repair: 'Field repair complete',
    prepOnly: 'Prep phase: minefields only', skillEmpty: 'No charges left for this skill', errPrep: 'Only mines during prep', errJammed: 'Jammed: cannot lock this area', errTarget: 'Invalid target',
    tapTable: 'Tap the table', pickEnemy: 'Tap an enemy unit or HQ', pickAlly: 'Tap a friendly unit', prepTapHint: 'Prep: tap Mine to pre-place AT mines',
    focusOne: 'Target locked', focusMulti: 'Focus fire', altOn: 'Group A advances, B covers; auto-swap every 6 s',
    stance_assault: 'Assault stance: press forward', stance_hold: 'Hold stance: stay in cover', stance_spread: 'Spread stance: reduced splash damage', stance_overwatch: 'Overwatch stance: stationary covering fire',
    evStart: 'Battle start!', evHqDownFoe: 'Enemy HQ destroyed', evHqDownOwn: 'Friendly HQ destroyed', evTimeout: 'Mission timed out', evHqKillWin: 'Enemy HQ destroyed', evHqLoss: 'Friendly HQ lost',
    actSwap: 'Group {g} advancing, other group covering fire', evDisperse: 'Disperse order issued', evFocus: 'Single-unit target locked',
    holdLabel: 'Objective', contested: 'Contested', ownHold: 'Friendly control', foeHold: 'Enemy control', neutral: 'Neutral', enemyHq: 'Enemy HQ', ownHq: 'Friendly HQ',
    reasonHold: ' (objective)', reasonHq: ' (HQ)', reasonAnnihilation: '', locked: 'Locked', unlockHint: 'Clear the previous level to unlock',
    secUnit: 's', ptUnit: 'pts',
    badgeLevel: 'L{no} · {mode}', levelHudTitle: 'Level {no} · {name}', levelHudLeft: '{s}s left',
    cardBest: 'Best {t}s · {n} left', cardBudget: '{b} pts', briefNo: 'Level {no} · {mode} · {budget} pts',
    goalMain: 'Primary: {s}', goalStar: 'Bonus: {s}', bestNote: ' Best clear: {t}s.', unitPt: '{c} pts',
    mapLabel: 'Battlefield: {m}', mapTagFmt: 'Map · {m}', budgetBonusFmt: 'Campaign bonus +{n}', budgetLabelRun: 'Budget (incl. bonus)',
    runBarEmpty: 'No campaign perks yet · clear a level for a 3-card draft', runBarActive: 'Perks active: {n} · Budget bonus +{b}',
    runPerkDetail: 'Active campaign perks', perkDraftTitle: 'Choose a Campaign Upgrade', perkDraftSub: 'First-clear reward · pick 1 of 3 (stacks across levels for this campaign run)',
    perkReroll: 'Reroll (1 free)', perkRerolled: 'Reroll used for this level', perkPickHint: 'Pick', perkStackFmt: '{n}/{max}',
    lvResetBtn: 'Reset', resetTitle: 'Reset campaign progress?', resetBody: 'This clears all level stars and best times, relocks later levels, and removes every roguelite upgrade and deployment bonus earned in this campaign. This cannot be undone.',
    resetCancel: 'Cancel', resetConfirm: 'Reset everything', resetDone: 'Campaign progress and upgrades have been reset',
    lvResetOne: 'Reset level', levelResetToast: 'Level restarted from a clean slate', claimRewardBtn: 'Claim upgrade reward',
    nextWithLoadout: 'Next level (keep loadout)', budgetFromRun: 'Base {base} + bonus {bonus}', mapsUnlockedHint: 'Dedicated large battlefields (1.60–1.80 m)',
    mapSelectTitle: 'Battlefield', mapLockedNote: 'Level battlefield', groundCapFmt: 'Ground {g}/{maxG} · Air {a}/{maxA}',
    perkAlreadyClaimed: 'First-clear perk already earned for this level (no repeat drops)', perkPickedFmt: 'Picked: {t}', perkEmptyPool: 'All available upgrades have been claimed', perkLater: 'Decide later (claim from level list)',
    setupTitleLevel: 'Level {no} · {name}', actLive: 'Next {g}', resLine: '{n} {left} · {t}s', levelEntryFmt: 'Campaign Levels ({n})',
    codexEntry: 'Skills & Units', codexTitle: 'Field Manual', codexSub: 'Complete specs for every tactical skill and armored unit; campaign perks can improve them further.',
    codexSkills: 'Skills', codexUnits: 'Units', codexClose: 'Close',
    codexAim_line: 'Drag a line', codexAim_point: 'Tap an area', codexAim_enemy: 'Tap a target', codexAim_ally: 'Tap an ally',
    codexCharges: 'Charges', codexCap: 'Cap', codexKey: 'Key', codexCost: 'Deploy pts', codexHp: 'HP', codexSpeed: 'Speed',
    codexRange: 'Range', codexArmor: 'Incoming dmg', codexGun: 'Main gun', codexAlt: 'Secondary',
    codexDmg: 'Damage', codexDps: 'DPS', codexReload: 'Reload', codexSalvo: 'Salvo', codexSplash: 'Splash', codexAir: 'Anti-air',
    codexKind_shell: 'AP shell', codexKind_beam: 'Laser beam', codexKind_rocket: 'Rocket salvo', codexKind_round: 'Autocannon burst', codexKind_missile: 'Guided missile',
    codexAirborne: 'Airborne', codexAntiAir: 'Anti-air', codexCancel: 'Skill controls: left-click to use · right-click to cancel (touch: tap to use · second finger cancels)',
  },
};

export const UNIT_NAMES = {
  zh: { centauro: '轮式突击炮', segol: '主战坦克', heavy: '重型坦克', laser: '激光坦克', rocket: '火箭炮车', flak: '防空炮车', hornet: '黄蜂无人机', manta: '蝠鲼无人机' },
  en: { centauro: 'Wheeled TD', segol: 'MBT', heavy: 'Heavy Tank', laser: 'Laser Tank', rocket: 'MLRS', flak: 'Flak', hornet: 'Hornet UAV', manta: 'Manta UAV' },
};

export const SKILL_I18N = {
  zh: {
    airstrike: { name: '空袭', short: '空袭', clue: '划线呼叫战机俯冲轰炸（2 次）' },
    precision: { name: '精确制导', short: '制导', clue: '锁定单个高价值目标或指挥所，巡飞弹追踪打击' },
    cluster: { name: '集束封锁', short: '集束', clue: '区域撒布子弹药，压制集群与散兵' },
    smoke: { name: '烟幕遮蔽', short: '烟幕', clue: '双向切断视线 20 秒，掩护机动与撤退' },
    ew: { name: '电子干扰', short: '干扰', clue: '敌方导弹失导、炮塔转速与精度下降' },
    recon: { name: '侦察指示', short: '侦察', clue: '标记区域内敌军，己方火力加成 18%' },
    mine: { name: '反坦克雷场', short: '布雷', clue: '布设 3 枚触发式地雷；可在战前读秒预置' },
    repair: { name: '战地抢修', short: '抢修', clue: '为己方单车恢复 40% 装甲' },
  },
  en: {
    airstrike: { name: 'Air Strike', short: 'Raid', clue: 'Draw a path for a jet bombing run (2 runs)' },
    precision: { name: 'Precision Strike', short: 'ATGM', clue: 'Loitering munition tracks one vehicle or enemy HQ' },
    cluster: { name: 'Cluster Salvo', short: 'CBU', clue: 'Area denial submunitions against grouped targets' },
    smoke: { name: 'Smoke Screen', short: 'Smoke', clue: 'Blocks line of sight both ways for 20 seconds' },
    ew: { name: 'EW Jamming', short: 'Jam', clue: 'Enemy missiles lose lock, turret slew & accuracy drop' },
    recon: { name: 'Recon Marking', short: 'Recon', clue: 'Spot enemies in radius: friendly damage +18%' },
    mine: { name: 'AT Mines', short: 'Mine', clue: 'Lay 3 proximity mines; can be pre-placed during prep' },
    repair: { name: 'Field Repair', short: 'Fix', clue: 'Restore 40% armour on one friendly unit' },
  },
};

export const LEVEL_I18N = {
  en: {
    l1: {
      name: 'Frontier Contact', brief: 'Scouts have met the enemy vanguard in the Crossroads District. Use street-corner cover, bounding overwatch and single-unit focus fire to clear the area.',
      tags: ['No enemy air strike', '90 s limit'], stars: ['Eliminate enemy forces', 'At least 3 units survive', 'Win within 60 s'],
    },
    l2: {
      name: 'Minefield Passage', brief: 'The enemy pre-planted AT minefields along the approach and hides behind smoke. Use spread formation and recon marking to open a lane.',
      tags: ['2 enemy pre-placed minefields', 'Enemy smoke ×2'], stars: ['Eliminate enemy forces', 'At least 3 units survive', 'Do not use air strike'],
    },
    l3: {
      name: 'Highland Control', brief: 'Hold the central strongpoint. Accumulate 45 s of control to win while the enemy counter-attacks with cluster munitions and air strikes.',
      tags: ['Hold point 45 s', 'Enemy air strike ×2'], stars: ['Secure the objective', 'At least 3 units survive', 'Finish within 90 s'],
    },
    l4: {
      name: 'Decapitation Strike', brief: 'The enemy HQ sits behind heavy guards. HQ destruction is the only decisive outcome — units will keep pushing to level the HQ rather than stopping at annihilation.',
      tags: ['Enemy HQ 240 HP', 'Heavy HQ guard'], stars: ['Destroy the enemy HQ', 'Own HQ above 60% HP', 'Finish within 75 s'],
    },
    l5: {
      name: 'Electronic Dark', brief: 'An enemy EW battlegroup repeatedly jams your fire control. Push through with smoke and close assault to seize the initiative.',
      tags: ['Enemy EW jamming ×2', 'Player air strike ×1'], stars: ['Eliminate enemy forces', 'At least 3 units survive', 'Do not use EW jamming'],
    },
    l6: {
      name: 'Iron Citadel', brief: 'Final assault on a fortified HQ (320 HP) protected by mines and air strikes. Execute the full tactical chain to land the decisive blow.',
      tags: ['Enemy HQ 320 HP', 'Pre-placed mines + 2 air strikes', 'Full skill kit'], stars: ['Destroy the enemy HQ', 'At least 3 units survive', 'Finish within 120 s'],
    },
    l7: {
      name: 'Iron Curtain Line', brief: 'The supply hub in Canyon Pass is under full-scale assault. Hold the strongpoint for 45 s using ridge platforms and chokepoints while enemy air strikes and cluster salvos hammer your line.',
      tags: ['Enemy air strike ×2 + cluster ×2', '2 enemy minefields', 'Hardened enemy armour'], stars: ['Secure the objective', 'At least 4 units survive', 'Finish within 110 s'],
    },
    l8: {
      name: 'Final Engagement', brief: 'The decisive battle unfolds inside Iron Bastion. Lead a full-strength armoured brigade against elite formations holding the outer ring and inner citadel, and wipe them out.',
      tags: ['Full enemy skill kit', 'Enemy armour +18% / firepower +12%', '180 s limit'], stars: ['Eliminate all enemy forces', 'At least 4 units survive', 'Win within 150 s'],
    },
  },
  zh: {
    l1: {
      name: '前沿接触', brief: '侦察排与敌军先头部队在十字街区接触。利用街角掩体交替跃进、分散走位与单控集火，清剿全部敌军。',
      tags: ['敌方无空袭', '限时 90 秒'], stars: ['全歼敌军', '幸存 ≥ 3 辆', '60 秒内获胜'],
    },
    l2: {
      name: '雷区通道', brief: '敌军在推进路线上预置了反坦克雷场，并以烟幕掩护伏击。用疏散队形与侦察指示撕开通道。',
      tags: ['敌方预置 2 处雷场', '敌方烟幕 ×2'], stars: ['全歼敌军', '幸存 ≥ 3 辆', '不使用空袭'],
    },
    l3: {
      name: '高地争夺', brief: '桌面中央的制高点必须被牢牢控制。累计占领 45 秒即胜；敌军会轮番反扑并动用集束弹药。',
      tags: ['据点占领 45 秒', '敌方空袭 ×2'], stars: ['完成据点控制', '幸存 ≥ 3 辆', '90 秒内完成'],
    },
    l4: {
      name: '斩首行动', brief: '敌方指挥所由重甲近卫拱卫。击毁敌方指挥部是唯一决胜条件——歼灭护卫后部队会继续推进强拆指挥所，不再以全歼提前结束。',
      tags: ['敌方指挥部 240 HP', '重甲近卫'], stars: ['摧毁敌方指挥部', '己方指挥所受损 < 40%', '75 秒内完成'],
    },
    l5: {
      name: '电子暗夜', brief: '敌方电子战特遣队反复施放干扰，压制制导与炮塔转速。烟幕穿插、近距突击，夺回火控主动权。',
      tags: ['敌方电子干扰 ×2', '我方空袭 ×1'], stars: ['全歼敌军', '幸存 ≥ 3 辆', '不使用电子干扰'],
    },
    l6: {
      name: '钢铁核心', brief: '最终总攻。敌军精锐旅固守强化指挥所（320 HP），前沿雷场与空袭齐备。以完整战术链条拿下决胜一击。',
      tags: ['敌方指挥部 320 HP', '预置雷场 + 空袭 ×2', '全技能'], stars: ['摧毁敌方指挥部', '幸存 ≥ 3 辆', '120 秒内完成'],
    },
    l7: {
      name: '铁壁防线', brief: '裂谷隘口的补给枢纽遭到敌军主力强攻。依托两侧高台与隘口地形累计控制据点 45 秒，顶住空袭与集束弹药的轮番反扑。',
      tags: ['敌方空袭 ×2 + 集束 ×2', '敌方预置 2 处雷场', '敌方装甲强化'], stars: ['完成据点控制', '幸存 ≥ 4 辆', '110 秒内完成'],
    },
    l8: {
      name: '终局会战', brief: '最终决战在钢铁环堡展开。敌军精锐集群镇守外环与内城，我方满编装甲旅发起全面总攻。合理运用全部强化与战术技能，全歼敌军。',
      tags: ['敌方全技能加强', '敌方装甲 +18% / 火力 +12%', '限时 180 秒'], stars: ['全歼敌军', '幸存 ≥ 4 辆', '150 秒内获胜'],
    },
  },
};

/** Copy localized display strings into live SKILLS and LEVELS objects. */
export function applyLangToData(lang, SKILLS_REF = null, LEVELS_REF = null) {
  // Lazy require-free resolution: callers in browser pass nothing and we use registered refs.
  const S = SKILLS_REF || registered.SKILLS, L = LEVELS_REF || registered.LEVELS;
  if (S) for (const s of S) { const d = SKILL_I18N[lang]?.[s.id]; if (d) { s.name = d.name; s.short = d.short; s.clue = d.clue; } }
  if (L) for (const lv of L) {
    const d = LEVEL_I18N[lang]?.[lv.id]; if (!d) continue;
    lv.name = d.name; lv.brief = d.brief; lv.tags = d.tags.slice();
    (lv.stars || []).forEach((st, i) => { if (d.stars[i]) st.label = d.stars[i]; });
  }
}

// Module registry avoids circular static imports while letting main.js wire real tables once.
const registered = { SKILLS: null, LEVELS: null };
export function registerData({ SKILLS: S, LEVELS: L }) {
  registered.SKILLS = S; registered.LEVELS = L;
  applyLangToData(getLang());
}
