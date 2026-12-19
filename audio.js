const AudioFX = (function () {
    'use strict';

    let ctx = null;
    let masterGain = null;
    let muted = false;
    let lastHoverAt = 0;
    const MASTER_VOLUME = 0.3;

    function init() {
        if (ctx) return;
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            ctx = new AudioCtx();
            masterGain = ctx.createGain();
            masterGain.gain.value = muted ? 0 : MASTER_VOLUME;
            masterGain.connect(ctx.destination);
        } catch (e) {
            console.warn('Web Audio API not supported');
        }
    }

    function resume() {
        init();
        if (ctx && ctx.state === 'suspended') {
            const task = ctx.resume();
            if (task && typeof task.catch === 'function') task.catch(function () {});
        }
    }

    /** 在 Web Audio 时间轴上排程，避免 setTimeout 带来的节奏抖动 */
    function playTone(freq, duration, type, volume, attack, delay) {
        if (muted || !ctx) return;
        attack = attack || 0.01;
        volume = volume || 0.3;
        delay = delay || 0;
        const startAt = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, startAt);
        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.linearRampToValueAtTime(volume, startAt + attack);
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(startAt);
        osc.stop(startAt + duration + 0.04);
    }

    function playSequence(notes, type, volume) {
        if (muted) return;
        resume();
        notes.forEach(function (note) {
            const freq = Array.isArray(note) ? note[0] : note;
            const delay = Array.isArray(note) ? note[1] : 0;
            const duration = Array.isArray(note) ? note[2] : 0.15;
            playTone(freq, duration, type, volume, 0.01, delay);
        });
    }

    function playClick() {
        if (muted) return;
        resume();
        if (!ctx) return;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1200, now);
        osc.frequency.exponentialRampToValueAtTime(900, now + 0.04);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(now);
        osc.stop(now + 0.06);
    }

    function playHover() {
        const now = performance.now();
        if (now - lastHoverAt < 70) return;
        lastHoverAt = now;
        if (muted) return;
        resume();
        playTone(523.25, 0.03, 'sine', 0.02, 0.006);
    }

    function playCorrect() {
        playSequence([
            [523.25, 0, 0.14],
            [659.25, 0.075, 0.14],
            [783.99, 0.15, 0.16],
            [1046.50, 0.225, 0.2]
        ], 'sine', 0.2);
    }

    function playIncorrect() {
        if (muted) return;
        resume();
        playTone(220, 0.28, 'sawtooth', 0.18, 0.02, 0);
        playTone(164.81, 0.38, 'sawtooth', 0.18, 0.02, 0.1);
        // 直接在同一时间轴上接结束乐句，避免依赖 setTimeout 造成重叠
        playTone(392.00, 0.26, 'triangle', 0.17, 0.01, 0.44);
        playTone(311.13, 0.26, 'triangle', 0.17, 0.01, 0.59);
        playTone(261.63, 0.28, 'triangle', 0.17, 0.01, 0.74);
        playTone(196.00, 0.4, 'triangle', 0.17, 0.01, 0.89);
    }

    function playStageUp() {
        playSequence([
            [523.25, 0, 0.16],
            [659.25, 0.09, 0.16],
            [783.99, 0.18, 0.16],
            [1046.50, 0.27, 0.2],
            [1318.51, 0.38, 0.24]
        ], 'triangle', 0.18);
    }

    function playVictory() {
        playSequence([
            [523.25, 0, 0.16],
            [659.25, 0.1, 0.16],
            [783.99, 0.2, 0.16],
            [1046.50, 0.3, 0.18],
            [1318.51, 0.42, 0.18],
            [1567.98, 0.54, 0.3],
            [1046.50, 0.64, 0.55],
            [1318.51, 0.64, 0.55],
            [1567.98, 0.64, 0.55]
        ], 'sine', 0.16);
    }

    function playTimerTick() {
        if (muted) return;
        resume();
        playTone(880, 0.055, 'square', 0.09, 0.004);
    }

    function playGameOver() {
        playSequence([
            [392.00, 0, 0.28],
            [311.13, 0.15, 0.28],
            [261.63, 0.3, 0.3],
            [196.00, 0.45, 0.42]
        ], 'triangle', 0.17);
    }

    function playApply() {
        playSequence([
            [440, 0, 0.1],
            [660, 0.06, 0.14]
        ], 'sine', 0.18);
    }

    function playStart() {
        playSequence([
            [330, 0, 0.12],
            [493.88, 0.07, 0.12],
            [660, 0.14, 0.2]
        ], 'sine', 0.2);
    }

    function setMuted(val) {
        muted = !!val;
        if (ctx && masterGain) {
            masterGain.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, ctx.currentTime, 0.012);
        }
    }

    function isMuted() {
        return muted;
    }

    return {
        init: resume,
        playClick,
        playHover,
        playCorrect,
        playIncorrect,
        playStageUp,
        playVictory,
        playTimerTick,
        playGameOver,
        playApply,
        playStart,
        setMuted,
        isMuted
    };
})();
