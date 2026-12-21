'use strict';

const MAX_STAGE = 50;
const ROUND_DELAY = 380;      // 答对后进入下一题的间隔（毫秒）
const STAGE_UP_DELAY = 760;   // 升阶庆祝后进入下一题的间隔（毫秒）
const START_MESSAGE_HOLD = 1400; // 开局提示自动收起时间（毫秒）
const TIMER_TICK_MS = 100;    // 计时器刷新间隔，基于时间戳避免后台节流导致计时漂移
const STORAGE_KEYS = {
    highScore: 'colorVisionHighScore',
    highScoreDetail: 'colorVisionHighScoreDetail',
    timeHighScore: 'colorVisionTimeHighScore',
    timeHighScoreDetail: 'colorVisionTimeHighScoreDetail',
    darkTheme: 'colorVisionDarkTheme',
    timeMode: 'colorVisionTimeMode',
    theme: 'colorVisionTheme',
    muted: 'colorVisionMuted'
};

function readStoredNumber(key, fallback) {
    const raw = localStorage.getItem(key);
    if (raw === null || raw === '') return fallback;
    const value = parseFloat(raw);
    return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function readStoredTheme() {
    const value = parseInt(localStorage.getItem(STORAGE_KEYS.theme), 10);
    return Number.isFinite(value) && value >= 0 && value <= 5 ? value : 0;
}

const gameState = {
    isPlaying: false,
    currentStage: 1,
    score: 0,
    correctInStage: 0,
    totalCorrect: 0,
    gridSize: 2,
    colorDiff: 15.0,
    actualColorDiff: 15.0,
    multiplier: 1.0,
    differentIndex: -1,
    baseColor: null,
    differentColor: null,
    shape: 'square',
    shapeRadius: 4,
    gap: 8,
    isClickLocked: true,
    pendingGridTimer: null,
    roundToken: 0,
    puzzle: null,
    initialDifficulty: 1,
    highScore: readStoredNumber(STORAGE_KEYS.highScore, 0),
    timeModeHighScore: readStoredNumber(STORAGE_KEYS.timeHighScore, 0),
    highScoreDetail: localStorage.getItem(STORAGE_KEYS.highScoreDetail) || '经典模式',
    gameMode: 'classic',
    timeLimit: 30,
    timeLeft: 30,
    timeLeftMs: 30000,
    timeDeadline: 0,
    timeStartedAt: 0,
    lastTickSecond: 30,
    timer: null,
    isDarkTheme: localStorage.getItem(STORAGE_KEYS.darkTheme) === 'true',
    isTimeMode: localStorage.getItem(STORAGE_KEYS.timeMode) === 'true',
    currentTheme: readStoredTheme(),
    muted: localStorage.getItem(STORAGE_KEYS.muted) === 'true',
    notificationTimer: null,
    messageTimer: null
};

const difficultyCurve = [
    { stage: 1, gridSize: 2, colorDiff: 15.0, shape: 'square', shapeRadius: 4, difficultyType: '初始难度' },
    { stage: 2, gridSize: 2, colorDiff: 14.5, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 3, gridSize: 2, colorDiff: 14.0, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 4, gridSize: 3, colorDiff: 14.0, shape: 'square', shapeRadius: 4, difficultyType: '网格增大' },
    { stage: 5, gridSize: 3, colorDiff: 13.5, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 6, gridSize: 3, colorDiff: 13.0, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 7, gridSize: 4, colorDiff: 13.0, shape: 'square', shapeRadius: 4, difficultyType: '网格增大' },
    { stage: 8, gridSize: 4, colorDiff: 12.5, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 9, gridSize: 4, colorDiff: 12.0, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 10, gridSize: 5, colorDiff: 12.0, shape: 'square', shapeRadius: 4, difficultyType: '网格增大' },
    { stage: 11, gridSize: 5, colorDiff: 11.5, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 12, gridSize: 5, colorDiff: 11.0, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 13, gridSize: 5, colorDiff: 10.5, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 14, gridSize: 6, colorDiff: 10.5, shape: 'square', shapeRadius: 4, difficultyType: '网格增大' },
    { stage: 15, gridSize: 6, colorDiff: 10.0, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 16, gridSize: 6, colorDiff: 9.5, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 17, gridSize: 6, colorDiff: 9.0, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 18, gridSize: 7, colorDiff: 9.0, shape: 'square', shapeRadius: 4, difficultyType: '网格增大' },
    { stage: 19, gridSize: 7, colorDiff: 8.5, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 20, gridSize: 7, colorDiff: 8.3, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 21, gridSize: 7, colorDiff: 8.1, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 22, gridSize: 8, colorDiff: 8.0, shape: 'square', shapeRadius: 4, difficultyType: '网格增大' },
    { stage: 23, gridSize: 8, colorDiff: 7.8, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 24, gridSize: 8, colorDiff: 7.5, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 25, gridSize: 8, colorDiff: 7.3, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 26, gridSize: 8, colorDiff: 7.2, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 27, gridSize: 8, colorDiff: 7.0, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 28, gridSize: 8, colorDiff: 6.8, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 29, gridSize: 8, colorDiff: 6.6, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 30, gridSize: 8, colorDiff: 6.4, shape: 'square', shapeRadius: 4, difficultyType: '色差减小' },
    { stage: 31, gridSize: 8, colorDiff: 6.2, shape: 'round-square', shapeRadius: 9, difficultyType: '形状变化' },
    { stage: 32, gridSize: 8, colorDiff: 6.0, shape: 'round-square', shapeRadius: 12, difficultyType: '形状变化' },
    { stage: 33, gridSize: 8, colorDiff: 5.9, shape: 'round-square', shapeRadius: 15, difficultyType: '形状变化' },
    { stage: 34, gridSize: 8, colorDiff: 5.8, shape: 'round-square', shapeRadius: 18, difficultyType: '形状变化' },
    { stage: 35, gridSize: 8, colorDiff: 5.7, shape: 'round-square', shapeRadius: 21, difficultyType: '形状变化' },
    { stage: 36, gridSize: 8, colorDiff: 5.6, shape: 'round-square', shapeRadius: 24, difficultyType: '形状变化' },
    { stage: 37, gridSize: 8, colorDiff: 5.5, shape: 'round-square', shapeRadius: 27, difficultyType: '形状变化' },
    { stage: 38, gridSize: 8, colorDiff: 5.4, shape: 'round-square', shapeRadius: 30, difficultyType: '形状变化' },
    { stage: 39, gridSize: 8, colorDiff: 5.3, shape: 'round-square', shapeRadius: 33, difficultyType: '形状变化' },
    { stage: 40, gridSize: 8, colorDiff: 5.2, shape: 'circle', shapeRadius: 50, difficultyType: '形状变化' },
    { stage: 41, gridSize: 6, colorDiff: 3.8, gap: 10, shape: 'circle', shapeRadius: 50, difficultyType: '返璞归真' },
    { stage: 42, gridSize: 5, colorDiff: 3.6, gap: 14, shape: 'circle', shapeRadius: 50, difficultyType: '间距拉大' },
    { stage: 43, gridSize: 4, colorDiff: 3.4, gap: 18, shape: 'circle', shapeRadius: 50, difficultyType: '间距拉大' },
    { stage: 44, gridSize: 3, colorDiff: 3.2, gap: 22, shape: 'circle', shapeRadius: 50, difficultyType: '间距拉大' },
    { stage: 45, gridSize: 2, colorDiff: 2.6, gap: 28, shape: 'circle', shapeRadius: 50, difficultyType: '间距拉大' },
    { stage: 46, gridSize: 2, colorDiff: 2.3, gap: 32, shape: 'circle', shapeRadius: 50, difficultyType: '色差减小' },
    { stage: 47, gridSize: 2, colorDiff: 2.0, gap: 36, shape: 'circle', shapeRadius: 50, difficultyType: '色差减小' },
    { stage: 48, gridSize: 2, colorDiff: 1.8, gap: 40, shape: 'circle', shapeRadius: 50, difficultyType: '色差减小' },
    { stage: 49, gridSize: 2, colorDiff: 1.6, gap: 44, shape: 'circle', shapeRadius: 50, difficultyType: '色差减小' },
    { stage: 50, gridSize: 4, colorDiff: 1.0, gap: 36, shape: 'circle', shapeRadius: 50, difficultyType: '最终难度' }
];

const multiplierByStage = {
    1: 1.0, 2: 1.1, 3: 1.2, 4: 1.3, 5: 1.4,
    6: 1.5, 7: 1.6, 8: 1.7, 9: 1.8, 10: 2.0,
    11: 2.1, 12: 2.2, 13: 2.3, 14: 2.4, 15: 2.5,
    16: 2.6, 17: 2.7, 18: 2.8, 19: 2.9, 20: 3.0,
    21: 3.1, 22: 3.2, 23: 3.3, 24: 3.4, 25: 3.5,
    26: 3.6, 27: 3.7, 28: 3.8, 29: 3.9, 30: 4.0,
    31: 4.1, 32: 4.2, 33: 4.3, 34: 4.4, 35: 4.5,
    36: 4.6, 37: 4.7, 38: 4.8, 39: 4.9, 40: 5.0,
    41: 5.5, 42: 6.0, 43: 6.5, 44: 7.0, 45: 7.5,
    46: 8.0, 47: 8.5, 48: 9.0, 49: 9.5, 50: 10.0
};

/* ------------------------------ DOM 引用 ------------------------------ */

const colorGrid = document.getElementById('colorGrid');
const gridContainer = document.querySelector('.color-grid-container');
const stageElement = document.getElementById('stage');
const stageDetailElement = document.getElementById('stageDetail');
const scoreElement = document.getElementById('score');
const gridSizeElement = document.getElementById('gridSize');
const colorDiffElement = document.getElementById('colorDiff');
const multiplierElement = document.getElementById('multiplier');
const progressBar = document.getElementById('progressBar');
const progressText = document.getElementById('progressText');
const targetCountElement = document.getElementById('targetCount');
const targetLabelElement = document.getElementById('targetLabel');
const targetDetailElement = document.getElementById('targetDetail');
const messageElement = document.getElementById('message');
const colorCompare = document.getElementById('colorCompare');
const compareDelta = document.getElementById('compareDelta');
const compareBaseSwatch = document.getElementById('compareBaseSwatch');
const compareDiffSwatch = document.getElementById('compareDiffSwatch');
const compareBaseRgb = document.getElementById('compareBaseRgb');
const compareBaseHsl = document.getElementById('compareBaseHsl');
const compareDiffRgb = document.getElementById('compareDiffRgb');
const compareDiffHsl = document.getElementById('compareDiffHsl');
const startBtn = document.getElementById('startBtn');
const giveupBtn = document.getElementById('giveupBtn');
const highScoreElement = document.getElementById('highScore');
const highScoreDetailElement = document.getElementById('highScoreDetail');
const shapePreview = document.getElementById('shapePreview');
const shapeLabel = document.getElementById('shapeLabel');
const rainbowEmoji = document.querySelector('.rainbow-emoji');
const soundToggleBtn = document.getElementById('soundToggle');

const difficultySlider = document.getElementById('difficultySlider');
const selectedDifficultyDisplay = document.getElementById('selectedDifficultyDisplay');
const previewGridSize = document.getElementById('previewGridSize');
const previewColorDiff = document.getElementById('previewColorDiff');
const previewMultiplier = document.getElementById('previewMultiplier');
const previewShape = document.getElementById('previewShape');
const previewGap = document.getElementById('previewGap');
const applySettingsBtn = document.getElementById('applySettingsBtn');
const sliderMarks = document.querySelectorAll('.slider-mark');
const timeSettings = document.getElementById('timeSettings');
const timeSlider = document.getElementById('timeSlider');
const selectedTimeDisplay = document.getElementById('selectedTimeDisplay');
const previewTime = document.getElementById('previewTime');
const previewTimeTarget = document.getElementById('previewTimeTarget');
const previewTimeScoring = document.getElementById('previewTimeScoring');
const timeMarks = document.querySelectorAll('.time-mark');
const timerContainer = document.querySelector('.timer-container.time-mode-only');
const timerFill = document.getElementById('timerFill');
const timerText = document.getElementById('timerText');

const normalModeBtn = document.getElementById('normalMode');
const timeModeBtn = document.getElementById('timeMode');
const lightThemeBtn = document.getElementById('lightTheme');
const darkThemeBtn = document.getElementById('darkTheme');

/* ------------------------------ 通用工具 ------------------------------ */

function clampNumber(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

function getStageData(stage) {
    const index = clampNumber(parseInt(stage, 10) || 1, 1, MAX_STAGE) - 1;
    return difficultyCurve[index] || difficultyCurve[0];
}

function getMultiplier(stage) {
    return multiplierByStage[stage] || 1.0;
}

function formatDeltaE(value) {
    const v = Number.isFinite(value) ? value : 0;
    return v >= 5 ? v.toFixed(1) : v.toFixed(2);
}

function formatClock(totalSeconds) {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const minutes = Math.floor(safe / 60);
    const seconds = safe % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function debounce(func, delay) {
    let timer = null;
    return function (...args) {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => func.apply(this, args), delay);
    };
}

/* ------------------------------ 主题与提示 ------------------------------ */

const THEME_NAMES = ['经典', '酷洛米', '深海柔白', '藤萝绿意', '茶花无白', '清水捣蓝'];

function applyTheme(themeIndex) {
    const body = document.body;
    for (let i = 0; i <= 5; i++) {
        body.classList.remove(`theme-${i}`);
    }
    body.classList.add(`theme-${themeIndex}`);
    gameState.currentTheme = themeIndex;
    localStorage.setItem(STORAGE_KEYS.theme, themeIndex.toString());
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
        meta.setAttribute('content', getComputedStyle(body).getPropertyValue('--bg-color').trim() || '#4299e1');
    }
}

function initTheme() {
    const body = document.body;
    body.classList.add(`theme-${gameState.currentTheme}`);

    if (gameState.isDarkTheme) {
        body.classList.add('dark-theme');
        body.classList.remove('light-theme');
        darkThemeBtn.classList.add('active');
        lightThemeBtn.classList.remove('active');
    } else {
        body.classList.add('light-theme');
        body.classList.remove('dark-theme');
        lightThemeBtn.classList.add('active');
        darkThemeBtn.classList.remove('active');
    }
}

rainbowEmoji.addEventListener('click', function (e) {
    e.stopPropagation();
    let nextTheme = gameState.currentTheme + 1;
    if (nextTheme > 5) nextTheme = 0;
    applyTheme(nextTheme);
    showNotification(`已切换到「${THEME_NAMES[nextTheme]}」主题ヾ(≧▽≦*)o`);
    AudioFX.playClick();

    rainbowEmoji.classList.add('active');
    setTimeout(() => {
        rainbowEmoji.classList.remove('active');
    }, 1000);
});

function showNotification(message) {
    const notif = document.getElementById('notification');
    notif.textContent = message;
    notif.classList.add('show');
    if (gameState.notificationTimer) clearTimeout(gameState.notificationTimer);
    gameState.notificationTimer = setTimeout(() => {
        notif.classList.remove('show');
        gameState.notificationTimer = null;
    }, 2000);
}

/**
 * 在棋盘中央显示反馈浮层
 * @param {string} text 反馈文案
 * @param {string} type 样式类型（correct / stage-up / game-over / victory ...）
 * @param {number} [holdMs] 自动收起时间；不传则保持到下一次 hideMessage / showMessage
 */
function showMessage(text, type, holdMs) {
    if (gameState.messageTimer) {
        clearTimeout(gameState.messageTimer);
        gameState.messageTimer = null;
    }
    messageElement.textContent = text;
    messageElement.className = ['message', type || '', 'show'].filter(Boolean).join(' ');
    if (Number.isFinite(holdMs) && holdMs > 0) {
        gameState.messageTimer = setTimeout(function () {
            gameState.messageTimer = null;
            hideMessage();
        }, holdMs);
    }
}

function hideMessage() {
    if (gameState.messageTimer) {
        clearTimeout(gameState.messageTimer);
        gameState.messageTimer = null;
    }
    messageElement.className = 'message';
}

/* ------------------------------ 选错结算：颜色对照 ------------------------------ */

// 与样式表中的断点保持一致：宽于该值时间对照面板位于棋盘右侧，否则堆叠在下方
const COMPARE_SIDE_QUERY = window.matchMedia('(min-width: 640px)');

function formatRgbTriplet(rgb) {
    return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

function formatHslTriplet(rgb) {
    const hsl = ColorEngine.rgbToHsl(rgb);
    return `hsl(${hsl[0]}, ${hsl[1]}%, ${hsl[2]}%)`;
}

/** 对照面板占用的空间：宽屏为右侧面板 + 间距，窄屏为下方堆叠高度 */
function getCompareReserve() {
    if (!colorCompare.classList.contains('show')) {
        return { width: 0, height: 0 };
    }
    const styles = getComputedStyle(gridContainer);
    const columnGap = parseFloat(styles.columnGap) || 0;
    const rowGap = parseFloat(styles.rowGap) || 0;
    if (COMPARE_SIDE_QUERY.matches) {
        return { width: colorCompare.offsetWidth + columnGap, height: 0 };
    }
    return { width: 0, height: colorCompare.offsetHeight + rowGap };
}

function showColorCompare(puzzle) {
    if (!puzzle) return;
    const baseRgb = ColorEngine.parseRgbString(puzzle.baseColor);
    const diffRgb = ColorEngine.parseRgbString(puzzle.diffColor);
    if (!baseRgb || !diffRgb) return;

    const baseRgbText = formatRgbTriplet(baseRgb);
    const baseHslText = formatHslTriplet(baseRgb);
    const diffRgbText = formatRgbTriplet(diffRgb);
    const diffHslText = formatHslTriplet(diffRgb);

    compareBaseSwatch.style.backgroundColor = baseRgbText;
    compareDiffSwatch.style.backgroundColor = diffRgbText;
    compareBaseSwatch.setAttribute('aria-label', `其他颜色：${baseRgbText}，${baseHslText}`);
    compareDiffSwatch.setAttribute('aria-label', `不同颜色：${diffRgbText}，${diffHslText}`);
    compareBaseRgb.textContent = baseRgbText;
    compareBaseHsl.textContent = baseHslText;
    compareDiffRgb.textContent = diffRgbText;
    compareDiffHsl.textContent = diffHslText;
    compareDelta.textContent = `ΔE ${formatDeltaE(puzzle.actualDeltaE)}`;

    colorCompare.classList.add('show');
    colorCompare.setAttribute('aria-hidden', 'false');
    gridContainer.classList.add('has-compare');
}

function hideColorCompare() {
    colorCompare.classList.remove('show');
    colorCompare.setAttribute('aria-hidden', 'true');
    gridContainer.classList.remove('has-compare');
    colorGrid.classList.remove('reveal');
}

/* ------------------------------ 界面同步 ------------------------------ */

function updateShapePreview(shapeData) {
    shapePreview.style.borderRadius = `${shapeData.shapeRadius}px`;
    if (shapeData.shape === 'circle') shapeLabel.textContent = '圆形';
    else if (shapeData.shape === 'round-square') shapeLabel.textContent = '圆角方形';
    else shapeLabel.textContent = '正方形';
}

function updateUI() {
    const stageData = getStageData(gameState.currentStage);
    stageElement.textContent = String(gameState.currentStage);
    stageDetailElement.textContent = stageData.difficultyType;
    scoreElement.textContent = String(gameState.score);
    gridSizeElement.textContent = `${gameState.gridSize}×${gameState.gridSize}`;
    gridSizeElement.title = stageData.gap ? `色块间距 ${stageData.gap}px` : '';

    const shownDE = Number.isFinite(gameState.actualColorDiff) ? gameState.actualColorDiff : gameState.colorDiff;
    colorDiffElement.textContent = formatDeltaE(shownDE);
    colorDiffElement.title = `目标 ΔE ${gameState.colorDiff.toFixed(1)} · 实测 ${shownDE.toFixed(2)}`;
    multiplierElement.textContent = `${gameState.multiplier.toFixed(1)}x`;

    const progressPercent = Math.min(100, (gameState.correctInStage / 3) * 100);
    progressBar.style.width = `${progressPercent}%`;
    progressText.textContent = `${gameState.correctInStage}/3`;

    if (gameState.isTimeMode) {
        targetCountElement.textContent = String(gameState.totalCorrect);
    } else {
        targetCountElement.textContent = `${gameState.correctInStage}/3`;
    }
    updateShapePreview(stageData);
}

function updateHighScoreDisplay() {
    if (gameState.isTimeMode) {
        highScoreElement.textContent = gameState.timeModeHighScore.toFixed(2);
        highScoreDetailElement.textContent = '分/秒';
    } else {
        highScoreElement.textContent = String(gameState.highScore);
        highScoreDetailElement.textContent = gameState.highScoreDetail;
    }
}

function initGameMode() {
    if (gameState.isTimeMode) {
        document.body.classList.add('time-mode-active');
        timeModeBtn.classList.add('active');
        normalModeBtn.classList.remove('active');
        timeSettings.style.display = 'block';
        timerContainer.style.display = 'block';
        targetLabelElement.textContent = '已完成';
        targetDetailElement.textContent = '限时模式';
        updateTimerUI();
    } else {
        document.body.classList.remove('time-mode-active');
        normalModeBtn.classList.add('active');
        timeModeBtn.classList.remove('active');
        timeSettings.style.display = 'none';
        timerContainer.style.display = 'none';
        targetLabelElement.textContent = '目标';
        targetDetailElement.textContent = '进入下一阶段';
    }
    updateHighScoreDisplay();
}

/* ------------------------------ 计时器 ------------------------------ */

function updateTimerUI() {
    const remaining = Math.max(0, gameState.timeLeftMs);
    const total = Math.max(1, gameState.timeLimit * 1000);
    const percent = clampNumber((remaining / total) * 100, 0, 100);
    timerFill.style.width = `${percent}%`;
    const displaySeconds = Math.ceil(remaining / 1000);
    timerText.textContent = formatClock(displaySeconds);
    const urgent = gameState.isPlaying && gameState.isTimeMode && remaining > 0 && remaining <= 5000;
    timerContainer.classList.toggle('timer-urgent', urgent);
}

function startTimer() {
    if (gameState.timer) clearInterval(gameState.timer);
    const now = performance.now();
    gameState.timeStartedAt = now;
    gameState.timeDeadline = now + gameState.timeLimit * 1000;
    gameState.timeLeftMs = gameState.timeLimit * 1000;
    gameState.timeLeft = gameState.timeLimit;
    gameState.lastTickSecond = gameState.timeLimit;
    updateTimerUI();

    gameState.timer = setInterval(function () {
        if (!gameState.isPlaying || !gameState.isTimeMode) return;
        const remaining = Math.max(0, gameState.timeDeadline - performance.now());
        gameState.timeLeftMs = remaining;
        gameState.timeLeft = Math.ceil(remaining / 1000);
        const displaySecond = Math.ceil(remaining / 1000);
        if (displaySecond !== gameState.lastTickSecond) {
            const previous = gameState.lastTickSecond;
            gameState.lastTickSecond = displaySecond;
            if (displaySecond > 0 && displaySecond <= 5 && displaySecond < previous) {
                AudioFX.playTimerTick();
            }
        }
        updateTimerUI();
        if (remaining <= 0) endGame('timeup');
    }, TIMER_TICK_MS);
}

function stopRoundTimers() {
    gameState.isPlaying = false;
    gameState.isClickLocked = true;
    gameState.roundToken++;
    if (gameState.pendingGridTimer) {
        clearTimeout(gameState.pendingGridTimer);
        gameState.pendingGridTimer = null;
    }
    if (gameState.timer) {
        clearInterval(gameState.timer);
        gameState.timer = null;
    }
    timerContainer.classList.remove('timer-urgent');
    gridContainer.classList.remove('shake', 'pulse-once');
}

/* ------------------------------ 色块网格 ------------------------------ */

/** 常规网格的默认间距（像素） */
function getBaseGap(gridSize) {
    return gridSize <= 3 ? 8 : (gridSize <= 5 ? 6 : 4);
}

/** 取阶段配置的色块间距；未单独配置时使用默认间距 */
function getStageGap(stageData) {
    return Number.isFinite(stageData.gap) ? stageData.gap : getBaseGap(stageData.gridSize);
}

function computeGridMetrics(gridSize, gapOverride) {
    const styles = getComputedStyle(gridContainer);
    const padX = parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight);
    const padY = parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom);
    const gap = Number.isFinite(gapOverride) ? gapOverride : getBaseGap(gridSize);
    const reserve = getCompareReserve();
    const availableWidth = Math.max(120, gridContainer.clientWidth - padX - reserve.width);
    // 与 .color-grid-container 的 max-height: 600px 保持一致（减去 2px 边框）
    const availableHeight = Math.max(160, 600 - padY - reserve.height - 2);
    const size = Math.min(
        (availableWidth - (gridSize - 1) * gap) / gridSize,
        (availableHeight - (gridSize - 1) * gap) / gridSize,
        72
    );
    return { size: Math.max(24, Math.floor(size)), gap };
}

function renderPuzzle(puzzle) {
    const gridSize = puzzle.gridSize;
    const metrics = computeGridMetrics(gridSize, puzzle.gap);
    colorGrid.style.gridTemplateColumns = `repeat(${gridSize}, ${metrics.size}px)`;
    colorGrid.style.gap = `${metrics.gap}px`;
    colorGrid.classList.remove('finished', 'reveal');
    colorGrid.innerHTML = '';

    const totalCells = gridSize * gridSize;
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < totalCells; i++) {
        const cell = document.createElement('div');
        cell.className = 'color-cell cell-enter';
        cell.style.width = `${metrics.size}px`;
        cell.style.height = `${metrics.size}px`;
        cell.style.borderRadius = `${puzzle.shapeRadius}px`;
        cell.style.backgroundColor = i === puzzle.differentIndex ? puzzle.diffColor : puzzle.baseColor;
        cell.style.setProperty('--enter-delay', `${Math.min(i * 4, 72)}ms`);
        cell.dataset.index = String(i);
        cell.setAttribute('role', 'button');
        cell.setAttribute('aria-label', `第 ${Math.floor(i / gridSize) + 1} 行第 ${i % gridSize + 1} 列色块`);
        cell.addEventListener('click', () => handleCellClick(i));
        cell.addEventListener('mouseenter', () => {
            if (gameState.isPlaying && !gameState.isClickLocked) AudioFX.playHover();
        });
        fragment.appendChild(cell);
    }
    colorGrid.appendChild(fragment);
}

/** 窗口尺寸变化时只重排现有谜题，不再重新随机（旧版会因此改变答案） */
function layoutGrid() {
    const puzzle = gameState.puzzle;
    if (!puzzle || !colorGrid.children.length) return;
    const metrics = computeGridMetrics(puzzle.gridSize, puzzle.gap);
    colorGrid.style.gridTemplateColumns = `repeat(${puzzle.gridSize}, ${metrics.size}px)`;
    colorGrid.style.gap = `${metrics.gap}px`;
    Array.prototype.forEach.call(colorGrid.children, function (cell) {
        cell.style.width = `${metrics.size}px`;
        cell.style.height = `${metrics.size}px`;
        cell.style.borderRadius = `${puzzle.shapeRadius}px`;
    });
}

function generateColorGrid() {
    if (!gameState.isPlaying) return;
    hideColorCompare();
    const stageData = getStageData(gameState.currentStage);
    const pair = ColorEngine.createColorPair(stageData.colorDiff);
    const totalCells = stageData.gridSize * stageData.gridSize;
    const gap = getStageGap(stageData);

    const puzzle = {
        stage: gameState.currentStage,
        gridSize: stageData.gridSize,
        differentIndex: Math.floor(Math.random() * totalCells),
        baseColor: pair.baseColor,
        diffColor: pair.diffColor,
        actualDeltaE: pair.deltaE,
        targetDeltaE: stageData.colorDiff,
        shapeRadius: stageData.shapeRadius,
        gap: gap
    };

    gameState.puzzle = puzzle;
    gameState.gridSize = stageData.gridSize;
    gameState.gap = gap;
    gameState.colorDiff = stageData.colorDiff;
    gameState.actualColorDiff = pair.deltaE;
    gameState.baseColor = pair.baseColor;
    gameState.differentColor = pair.diffColor;
    gameState.differentIndex = puzzle.differentIndex;
    gameState.shape = stageData.shape;
    gameState.shapeRadius = stageData.shapeRadius;
    gameState.multiplier = getMultiplier(gameState.currentStage);

    renderPuzzle(puzzle);
    gameState.isClickLocked = false;
    hideMessage();
    updateUI();
}

function scheduleNextGrid(delay) {
    if (gameState.pendingGridTimer) clearTimeout(gameState.pendingGridTimer);
    const token = gameState.roundToken;
    gameState.pendingGridTimer = setTimeout(function () {
        gameState.pendingGridTimer = null;
        if (!gameState.isPlaying || token !== gameState.roundToken) return;
        generateColorGrid();
    }, delay);
}

/* ------------------------------ 视觉反馈 ------------------------------ */

function createParticles(x, y, color, count, type) {
    count = count || 15;
    type = type || 'normal';
    for (let i = 0; i < count; i++) {
        const particle = document.createElement('div');
        particle.className = 'particle';
        if (type === 'score') {
            particle.style.width = '10px';
            particle.style.height = '10px';
        } else {
            const size = 6 + Math.random() * 6;
            particle.style.width = `${size}px`;
            particle.style.height = `${size}px`;
        }
        particle.style.backgroundColor = color;
        particle.style.left = `${x}px`;
        particle.style.top = `${y}px`;
        document.body.appendChild(particle);
        const angle = Math.random() * Math.PI * 2;
        const distance = type === 'score' ? 34 + Math.random() * 54 : 20 + Math.random() * 42;
        const duration = (type === 'score' ? 760 : 580) + Math.random() * 380;
        const animation = particle.animate([
            { transform: 'translate(0, 0) scale(1)', opacity: 1 },
            { transform: `translate(${Math.cos(angle) * distance}px, ${Math.sin(angle) * distance}px) scale(0)`, opacity: 0 }
        ], { duration: duration, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' });
        animation.onfinish = () => particle.remove();
    }
}

function createScoreAnimation(x, y, score) {
    const el = document.createElement('div');
    el.className = 'score-float';
    el.textContent = `+${score}`;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    document.body.appendChild(el);
    createParticles(x, y, 'var(--success-color)', 18, 'score');
    const animation = el.animate([
        { transform: 'translate(-50%, -50%) translateY(6px) scale(0.8)', opacity: 0, filter: 'blur(4px)' },
        { transform: 'translate(-50%, -50%) translateY(-28px) scale(1.45)', opacity: 1, filter: 'blur(0px)', offset: 0.38 },
        { transform: 'translate(-50%, -50%) translateY(-76px) scale(1.7)', opacity: 0, filter: 'blur(4px)' }
    ], { duration: 1150, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' });
    animation.onfinish = () => el.remove();
}

function highlightCorrectCell(correctIndex) {
    const cells = colorGrid.querySelectorAll('.color-cell');
    if (cells.length > 0 && correctIndex >= 0 && correctIndex < cells.length) {
        const cell = cells[correctIndex];
        cell.classList.add('correct-highlight');
        setTimeout(() => cell.classList.remove('correct-highlight'), 2800);
    }
}

/* ------------------------------ 分数与最高分 ------------------------------ */

function updateHighScore(reason) {
    let isNewRecord = false;
    if (gameState.isTimeMode) {
        const rate = gameState.timeLimit > 0 ? gameState.score / gameState.timeLimit : 0;
        const roundedRate = Math.round(rate * 100) / 100;
        if (roundedRate > gameState.timeModeHighScore) {
            gameState.timeModeHighScore = roundedRate;
            localStorage.setItem(STORAGE_KEYS.timeHighScore, roundedRate.toFixed(2));
            isNewRecord = true;
        }
    } else if (gameState.score > gameState.highScore) {
        gameState.highScore = gameState.score;
        const difficultyName = getDifficultyName(gameState.initialDifficulty);
        gameState.highScoreDetail = reason === 'victory'
            ? `${difficultyName} 通关`
            : `${difficultyName} 第${gameState.currentStage}阶段`;
        localStorage.setItem(STORAGE_KEYS.highScore, String(gameState.highScore));
        localStorage.setItem(STORAGE_KEYS.highScoreDetail, gameState.highScoreDetail);
        isNewRecord = true;
    }
    updateHighScoreDisplay();
    return isNewRecord;
}

function getDifficultyName(stage) {
    if (stage <= 10) return '简单';
    if (stage <= 20) return '中等';
    if (stage <= 30) return '困难';
    if (stage <= 40) return '专家';
    return '大师';
}

/* ------------------------------ 核心玩法 ------------------------------ */

function setInitialDifficulty(stage) {
    const safeStage = clampNumber(parseInt(stage, 10) || 1, 1, MAX_STAGE);
    gameState.initialDifficulty = safeStage;
    gameState.currentStage = safeStage;
    const diff = getStageData(safeStage);
    gameState.gridSize = diff.gridSize;
    gameState.colorDiff = diff.colorDiff;
    gameState.actualColorDiff = diff.colorDiff;
    gameState.multiplier = getMultiplier(safeStage);
    gameState.shape = diff.shape;
    gameState.shapeRadius = diff.shapeRadius;
    gameState.gap = getStageGap(diff);
    updateUI();
}

function setTimeLimit(seconds) {
    const safeSeconds = clampNumber(parseInt(seconds, 10) || 30, 30, 300);
    gameState.timeLimit = safeSeconds;
    gameState.timeLeft = safeSeconds;
    gameState.timeLeftMs = safeSeconds * 1000;
    updateTimePreview(safeSeconds);
    selectedTimeDisplay.textContent = `${safeSeconds} 秒`;
    if (!gameState.isPlaying) updateTimerUI();
}

function handleCellClick(index) {
    if (!gameState.isPlaying || gameState.isClickLocked) return;
    const cells = colorGrid.querySelectorAll('.color-cell');
    const cell = cells[index];
    if (!cell) return;

    // 立即上锁，避免连点或“答对后 0.8 秒内新题不可点”的问题
    gameState.isClickLocked = true;
    const rect = cell.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    if (index === gameState.differentIndex) {
        cell.classList.add('correct');
        const scoreAdd = Math.floor(10 * gameState.multiplier);
        gameState.score += scoreAdd;
        gameState.totalCorrect++;
        gameState.correctInStage++;
        createParticles(centerX, centerY, 'var(--success-color)', 12);
        createScoreAnimation(centerX, centerY, scoreAdd);
        AudioFX.playCorrect();

        if (gameState.isTimeMode) {
            updateUI();
            const milestone = gameState.totalCorrect > 0 && gameState.totalCorrect % 10 === 0;
            showMessage(milestone
                ? `太强了！已连续找对 ${gameState.totalCorrect} 个 (๑•̀ㅂ•́)و✧`
                : '正确！o((>ω< ))o', 'correct');
            scheduleNextGrid(ROUND_DELAY);
            return;
        }

        if (gameState.correctInStage >= 3) {
            if (gameState.currentStage >= MAX_STAGE) {
                gameState.correctInStage = 3;
                updateUI();
                endGame('victory');
                return;
            }

            gameState.currentStage += 1;
            gameState.correctInStage = 0;
            const newDiff = getStageData(gameState.currentStage);
            gameState.gridSize = newDiff.gridSize;
            gameState.colorDiff = newDiff.colorDiff;
            gameState.actualColorDiff = newDiff.colorDiff;
            gameState.multiplier = getMultiplier(gameState.currentStage);
            gameState.shape = newDiff.shape;
            gameState.shapeRadius = newDiff.shapeRadius;
            gameState.gap = getStageGap(newDiff);
            updateUI();

            const gridRect = gridContainer.getBoundingClientRect();
            createParticles(gridRect.left + gridRect.width / 2, gridRect.top + gridRect.height / 2, 'var(--primary-color)', 20);
            AudioFX.playStageUp();
            showMessage(`升级到第 ${gameState.currentStage} 阶段！${newDiff.difficultyType}`, 'stage-up');
            scheduleNextGrid(STAGE_UP_DELAY);
            return;
        }

        updateUI();
        showMessage('正确！o((>ω< ))o', 'correct');
        scheduleNextGrid(ROUND_DELAY);
        return;
    }

    // 选错：立即结束本局，停止计时与后续出题，避免竞态
    cell.classList.add('incorrect');
    createParticles(centerX, centerY, 'var(--error-color)', 15);
    highlightCorrectCell(gameState.differentIndex);
    endGame('incorrect');
}

function endGame(reason) {
    if (!gameState.isPlaying) return;

    const wasTimeMode = gameState.isTimeMode;
    if (wasTimeMode) {
        if (reason === 'timeup') {
            gameState.timeLeftMs = 0;
        } else {
            const remaining = Math.max(0, gameState.timeDeadline - performance.now());
            gameState.timeLeftMs = remaining;
        }
        gameState.timeLeft = Math.ceil(gameState.timeLeftMs / 1000);
    }

    stopRoundTimers();
    if (wasTimeMode) updateTimerUI();

    const isNewRecord = updateHighScore(reason);
    colorGrid.classList.add('finished');

    if (reason === 'incorrect') {
        // 保留全部色块原始颜色（不压暗），并在棋盘一侧给出两种颜色的对照
        colorGrid.classList.add('reveal');
        showColorCompare(gameState.puzzle);
        layoutGrid();
        gridContainer.classList.add('shake');
        AudioFX.playIncorrect();
    } else {
        hideColorCompare();
        if (reason === 'timeup') {
            gridContainer.classList.add('shake');
            AudioFX.playGameOver();
        } else if (reason === 'victory') {
            gridContainer.classList.add('pulse-once');
            AudioFX.playVictory();
            const rect = gridContainer.getBoundingClientRect();
            const cx = rect.left + rect.width / 2;
            const cy = rect.top + rect.height / 2;
            createParticles(cx, cy, 'var(--success-color)', 22, 'score');
            createParticles(cx, cy, 'var(--primary-color)', 18);
            createParticles(cx, cy, 'var(--warning-color)', 14);
        } else {
            AudioFX.playGameOver();
        }
    }

    const prefix = isNewRecord ? '🎉 新纪录！' : '';
    const rate = (gameState.score / gameState.timeLimit).toFixed(2);
    let text = '';
    let type = 'game-over';

    if (reason === 'incorrect') {
        text = wasTimeMode
            ? `${prefix}〒Δ〒差一点点！本次得分: ${gameState.score}（${rate} 分/秒）· 历史最高: ${gameState.timeModeHighScore.toFixed(2)} 分/秒`
            : `${prefix}〒Δ〒差一点点！本次得分: ${gameState.score} · 历史最高: ${gameState.highScore} 分`;
        type = 'game-over';
    } else if (reason === 'timeup') {
        text = `${prefix}(～o￣3￣)～时间到！本次得分: ${gameState.score}（${rate} 分/秒）· 历史最高: ${gameState.timeModeHighScore.toFixed(2)} 分/秒`;
        type = 'time-up';
    } else if (reason === 'giveup') {
        text = wasTimeMode
            ? `${prefix}已放弃该局 · 本次得分: ${gameState.score}（${rate} 分/秒）`
            : `${prefix}已放弃该局 · 本次得分: ${gameState.score}`;
        type = 'game-over';
    } else if (reason === 'victory') {
        text = `${prefix}🏆 大师通关！全部 ${MAX_STAGE} 阶段完成 · 本次得分: ${gameState.score} · 历史最高: ${gameState.highScore} 分`;
        type = 'victory';
    }

    showMessage(text, type);
    startBtn.textContent = '再玩一次';
    startBtn.disabled = false;
    giveupBtn.disabled = true;
}

function giveUpGame() {
    if (!gameState.isPlaying) return;
    if (confirm('确定要放弃当前游戏吗？')) endGame('giveup');
}

function initGame() {
    stopRoundTimers();

    gameState.score = 0;
    gameState.correctInStage = 0;
    gameState.totalCorrect = 0;
    gameState.differentIndex = -1;
    gameState.baseColor = null;
    gameState.differentColor = null;
    gameState.puzzle = null;

    if (gameState.isTimeMode) {
        gameState.timeLeft = gameState.timeLimit;
        gameState.timeLeftMs = gameState.timeLimit * 1000;
    }

    hideColorCompare();
    colorGrid.innerHTML = '';
    colorGrid.classList.remove('finished');
    setInitialDifficulty(gameState.initialDifficulty);
    updateHighScoreDisplay();
    if (gameState.isTimeMode) updateTimerUI();

    showMessage('第一次游玩先看下方[游戏规则]哦(≧∇≦)ﾉ', '');
    startBtn.textContent = '开始游戏';
    startBtn.disabled = false;
    giveupBtn.disabled = true;
}

function startGame() {
    if (gameState.isPlaying) return;
    if (startBtn.textContent === '再玩一次') initGame();

    AudioFX.init();
    gameState.isPlaying = true;
    gameState.isClickLocked = true;
    startBtn.disabled = true;
    giveupBtn.disabled = false;
    AudioFX.playStart();

    if (gameState.isTimeMode) {
        gameState.timeLeft = gameState.timeLimit;
        gameState.timeLeftMs = gameState.timeLimit * 1000;
        startTimer();
    }

    generateColorGrid();

    if (gameState.isTimeMode) {
        showMessage(`⏱️ 限时模式开始！你有 ${gameState.timeLimit} 秒时间`, 'stage-up', START_MESSAGE_HOLD + 500);
    } else {
        showMessage('开始啦！找出不同的色块吧 ψ(｀∇´)ψ', 'stage-up', START_MESSAGE_HOLD);
    }
}

/* ------------------------------ 设置面板 ------------------------------ */

function updateDifficultyPreview(stage) {
    const diff = getStageData(stage);
    const mult = getMultiplier(stage);
    previewGridSize.textContent = `${diff.gridSize}×${diff.gridSize}`;
    previewColorDiff.textContent = diff.colorDiff.toFixed(1);
    previewMultiplier.textContent = `${mult.toFixed(1)}x`;
    if (diff.shape === 'circle') previewShape.textContent = '圆形';
    else if (diff.shape === 'round-square') previewShape.textContent = '圆角方形';
    else previewShape.textContent = '正方形';
    previewGap.textContent = Number.isFinite(diff.gap) ? `${diff.gap}px` : '标准';
    selectedDifficultyDisplay.textContent = `${diff.stage} 级`;
    sliderMarks.forEach(mark => {
        mark.classList.remove('active');
        if (parseInt(mark.dataset.value, 10) === diff.stage) mark.classList.add('active');
    });
}

function updateTimePreview(seconds) {
    previewTime.textContent = `${seconds}秒`;
    if (seconds <= 30) previewTimeTarget.textContent = '极限速度';
    else if (seconds <= 60) previewTimeTarget.textContent = '保持速度';
    else if (seconds <= 180) previewTimeTarget.textContent = '节奏控制';
    else if (seconds <= 240) previewTimeTarget.textContent = '耐力挑战';
    else previewTimeTarget.textContent = '意志挑战';
    timeMarks.forEach(mark => {
        mark.classList.remove('active');
        if (parseInt(mark.dataset.value, 10) === seconds) mark.classList.add('active');
    });
}

function applySettings() {
    const selectedStage = clampNumber(parseInt(difficultySlider.value, 10) || 1, 1, MAX_STAGE);
    const selectedTime = clampNumber(parseInt(timeSlider.value, 10) || 30, 30, 300);

    setInitialDifficulty(selectedStage);
    setTimeLimit(selectedTime);
    initGame();
    updateDifficultyPreview(selectedStage);
    updateTimePreview(selectedTime);
    showMessage('难度设置已更新，点击开始游戏', '');
    AudioFX.playApply();
    showNotification(`设置已应用！${gameState.isTimeMode ? '限时模式' : '经典模式'}，难度 ${selectedStage} 级 (${getDifficultyName(selectedStage)})`);
}

function updateSoundButton() {
    AudioFX.setMuted(gameState.muted);
    soundToggleBtn.textContent = gameState.muted ? '🔇' : '🔊';
    soundToggleBtn.setAttribute('aria-pressed', gameState.muted ? 'true' : 'false');
    soundToggleBtn.setAttribute('aria-label', gameState.muted ? '开启音效' : '关闭音效');
    soundToggleBtn.title = gameState.muted ? '音效已静音，点击开启' : '音效开启，点击静音';
}

function initSound() {
    updateSoundButton();
    soundToggleBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        gameState.muted = !gameState.muted;
        localStorage.setItem(STORAGE_KEYS.muted, gameState.muted ? 'true' : 'false');
        updateSoundButton();
        if (!gameState.muted) AudioFX.playClick();
        showNotification(gameState.muted ? '音效已关闭' : '音效已开启');
    });
}

function initDifficultySelector() {
    difficultySlider.addEventListener('input', () => {
        updateDifficultyPreview(parseInt(difficultySlider.value, 10));
    });
    sliderMarks.forEach(mark => {
        mark.addEventListener('click', function () {
            const value = parseInt(this.dataset.value, 10);
            difficultySlider.value = String(value);
            updateDifficultyPreview(value);
            AudioFX.playClick();
        });
    });
    timeSlider.addEventListener('input', () => setTimeLimit(parseInt(timeSlider.value, 10)));
    timeMarks.forEach(mark => {
        mark.addEventListener('click', function () {
            const value = parseInt(this.dataset.value, 10);
            timeSlider.value = String(value);
            setTimeLimit(value);
            AudioFX.playClick();
        });
    });
    applySettingsBtn.addEventListener('click', applySettings);

    lightThemeBtn.addEventListener('click', function () {
        if (gameState.isDarkTheme) {
            gameState.isDarkTheme = false;
            localStorage.setItem(STORAGE_KEYS.darkTheme, 'false');
            document.body.classList.remove('dark-theme');
            document.body.classList.add('light-theme');
            darkThemeBtn.classList.remove('active');
            lightThemeBtn.classList.add('active');
            AudioFX.playClick();
            showNotification('已切换到浅色模式');
        }
    });

    darkThemeBtn.addEventListener('click', function () {
        if (!gameState.isDarkTheme) {
            gameState.isDarkTheme = true;
            localStorage.setItem(STORAGE_KEYS.darkTheme, 'true');
            document.body.classList.remove('light-theme');
            document.body.classList.add('dark-theme');
            lightThemeBtn.classList.remove('active');
            darkThemeBtn.classList.add('active');
            AudioFX.playClick();
            showNotification('已切换到深色模式');
        }
    });

    normalModeBtn.addEventListener('click', function () {
        if (gameState.isTimeMode) {
            gameState.isTimeMode = false;
            localStorage.setItem(STORAGE_KEYS.timeMode, 'false');
            AudioFX.playClick();
            initGameMode();
            initGame();
        }
    });

    timeModeBtn.addEventListener('click', function () {
        if (!gameState.isTimeMode) {
            gameState.isTimeMode = true;
            localStorage.setItem(STORAGE_KEYS.timeMode, 'true');
            AudioFX.playClick();
            initGameMode();
            initGame();
        }
    });

    updateDifficultyPreview(1);
    setTimeLimit(30);
}

/* ------------------------------ 弹层与拖拽 ------------------------------ */

const toggleDifficultyBtn = document.getElementById('toggleDifficultyBtn');
const difficultySection = document.getElementById('difficultySection');
const toggleRulesBtn = document.getElementById('toggleRulesBtn');
const rulesSection = document.getElementById('rulesSection');
const panelOverlay = document.getElementById('panelOverlay');

const panels = {
    difficulty: { shell: document.getElementById('difficultyShell'), btn: toggleDifficultyBtn },
    rules: { shell: document.getElementById('rulesShell'), btn: toggleRulesBtn }
};
let activePanel = null;

difficultySection.style.display = 'block';
rulesSection.style.display = 'block';

function openPanel(name) {
    const panel = panels[name];
    if (!panel || activePanel === name) return;
    if (activePanel) closePanel(activePanel, true);
    panel.shell.classList.add('open');
    panel.shell.setAttribute('aria-hidden', 'false');
    panel.btn.classList.add('active');
    panelOverlay.classList.add('show');
    document.body.classList.add('panel-open');
    activePanel = name;
    AudioFX.playClick();
}

function closePanel(name, silent) {
    const panel = panels[name];
    if (!panel) return;
    panel.shell.classList.remove('open');
    panel.shell.setAttribute('aria-hidden', 'true');
    panel.btn.classList.remove('active');
    if (activePanel === name) activePanel = null;
    if (!activePanel) {
        panelOverlay.classList.remove('show');
        document.body.classList.remove('panel-open');
    }
    if (!silent) AudioFX.playClick();
}

function togglePanel(name) {
    if (activePanel === name) {
        closePanel(name, true);
    } else {
        openPanel(name);
    }
}

toggleDifficultyBtn.addEventListener('click', function () {
    togglePanel('difficulty');
});

toggleRulesBtn.addEventListener('click', function () {
    togglePanel('rules');
});

function enableSheetDrag(name) {
    const panel = panels[name];
    const win = panel.shell.querySelector('.panel-window');
    const grips = panel.shell.querySelectorAll('.panel-handle, .panel-head');
    let startY = 0, delta = 0, startAt = 0, dragging = false;

    grips.forEach(function (grip) {
        grip.addEventListener('touchstart', function (e) {
            if (activePanel !== name) return;
            dragging = true;
            startY = e.touches[0].clientY;
            startAt = Date.now();
            delta = 0;
            win.style.transition = 'none';
        }, { passive: true });

        grip.addEventListener('touchmove', function (e) {
            if (!dragging) return;
            delta = Math.max(0, e.touches[0].clientY - startY);
            win.style.transform = 'translateY(' + delta + 'px)';
        }, { passive: true });

        grip.addEventListener('touchend', function () {
            if (!dragging) return;
            dragging = false;
            win.style.transition = '';
            win.style.transform = '';
            if (delta > 90 || (delta > 28 && Date.now() - startAt < 260)) {
                closePanel(name);
            }
            delta = 0;
        });
    });
}

Object.keys(panels).forEach(function (name) {
    const panel = panels[name];
    panel.shell.addEventListener('click', function (e) {
        if (!e.target.closest('.panel-window')) {
            closePanel(name);
        }
    });
    const closeBtn = panel.shell.querySelector('[data-panel-close]');
    if (closeBtn) {
        closeBtn.addEventListener('click', function () {
            closePanel(name);
        });
    }
    enableSheetDrag(name);
});

panelOverlay.addEventListener('click', function () {
    if (activePanel) closePanel(activePanel);
});

document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && activePanel) {
        closePanel(activePanel);
    }
});

/* ------------------------------ 事件绑定与启动 ------------------------------ */

startBtn.addEventListener('click', function () {
    AudioFX.init();
    startGame();
});

giveupBtn.addEventListener('click', function () {
    AudioFX.playClick();
    giveUpGame();
});

window.addEventListener('resize', debounce(layoutGrid, 120));

window.addEventListener('load', function () {
    initTheme();
    initSound();
    initGameMode();
    initDifficultySelector();
    initGame();

    showNotification(`当前主题：「${THEME_NAMES[gameState.currentTheme]}」`);
});

document.addEventListener('click', function () {
    AudioFX.init();
}, { once: true });
