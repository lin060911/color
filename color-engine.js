/*
 * 色彩感知引擎 V2
 * 纯函数实现：sRGB <-> CIELAB (D65)、CIEDE2000、sRGB 色域映射、按目标 ΔE 精确生成色对。
 * 浏览器中挂载为 window.ColorEngine，Node 中可直接 require 用于数值测试。
 */
(function (root, factory) {
    'use strict';
    const engine = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = engine;
    } else {
        root.ColorEngine = engine;
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const DEG = Math.PI / 180;
    const RAD = 180 / Math.PI;

    // sRGB (D65) 与 XYZ 的转换矩阵
    const RGB_TO_XYZ = [
        [0.4124564, 0.3575761, 0.1804375],
        [0.2126729, 0.7151522, 0.0721750],
        [0.0193339, 0.1191920, 0.9503041]
    ];
    const XYZ_TO_RGB = [
        [3.2404542, -1.5371385, -0.4985314],
        [-0.9692660, 1.8760108, 0.0415560],
        [0.0556434, -0.2040259, 1.0572252]
    ];
    const WHITE_D65 = [0.95047, 1.00000, 1.08883];
    const LAB_EPS = 216 / 24389;
    const LAB_KAPPA = 24389 / 27;
    const GAMUT_EPS = 1e-4;

    function clamp(value, min, max) {
        return Math.min(max, Math.max(min, value));
    }

    function clampByte(value) {
        return Math.round(clamp(value, 0, 255));
    }

    function srgbToLinear(channel) {
        const v = channel / 255;
        return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    }

    function linearToSrgb(value) {
        const v = clamp(value, 0, 1);
        return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
    }

    function labF(t) {
        return t > LAB_EPS ? Math.cbrt(t) : (LAB_KAPPA * t + 16) / 116;
    }

    function labFInv(t) {
        const cube = t * t * t;
        return cube > LAB_EPS ? cube : (116 * t - 16) / LAB_KAPPA;
    }

    /** sRGB [0..255] -> CIELAB [L, a, b] */
    function rgbToLab(rgb) {
        const r = srgbToLinear(rgb[0]);
        const g = srgbToLinear(rgb[1]);
        const b = srgbToLinear(rgb[2]);
        const x = (RGB_TO_XYZ[0][0] * r + RGB_TO_XYZ[0][1] * g + RGB_TO_XYZ[0][2] * b) / WHITE_D65[0];
        const y = (RGB_TO_XYZ[1][0] * r + RGB_TO_XYZ[1][1] * g + RGB_TO_XYZ[1][2] * b) / WHITE_D65[1];
        const z = (RGB_TO_XYZ[2][0] * r + RGB_TO_XYZ[2][1] * g + RGB_TO_XYZ[2][2] * b) / WHITE_D65[2];
        const fx = labF(x);
        const fy = labF(y);
        const fz = labF(z);
        return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
    }

    /** CIELAB -> 线性 sRGB（不做色域裁剪）；超出 sRGB 色域时返回 null */
    function labToLinearRgb(L, a, b) {
        if (!Number.isFinite(L) || !Number.isFinite(a) || !Number.isFinite(b)) return null;
        const fy = (L + 16) / 116;
        const fx = fy + a / 500;
        const fz = fy - b / 200;
        const x = labFInv(fx) * WHITE_D65[0];
        const y = labFInv(fy) * WHITE_D65[1];
        const z = labFInv(fz) * WHITE_D65[2];
        const r = XYZ_TO_RGB[0][0] * x + XYZ_TO_RGB[0][1] * y + XYZ_TO_RGB[0][2] * z;
        const g = XYZ_TO_RGB[1][0] * x + XYZ_TO_RGB[1][1] * y + XYZ_TO_RGB[1][2] * z;
        const bl = XYZ_TO_RGB[2][0] * x + XYZ_TO_RGB[2][1] * y + XYZ_TO_RGB[2][2] * z;
        if (r < -GAMUT_EPS || r > 1 + GAMUT_EPS ||
            g < -GAMUT_EPS || g > 1 + GAMUT_EPS ||
            bl < -GAMUT_EPS || bl > 1 + GAMUT_EPS) {
            return null;
        }
        return [clamp(r, 0, 1), clamp(g, 0, 1), clamp(bl, 0, 1)];
    }

    /**
     * CIELAB -> sRGB [0..255]。
     * 若超出色域，保持明度 L 与色相角不变，对彩度做二分压缩，避免生硬的 RGB 通道裁剪。
     */
    function labToRgbGamutMapped(L, a, b) {
        const safeL = clamp(L, 2, 98);
        let linear = labToLinearRgb(safeL, a, b);
        if (!linear) {
            let lo = 0;
            let hi = 1;
            for (let i = 0; i < 16; i++) {
                const mid = (lo + hi) / 2;
                if (labToLinearRgb(safeL, a * mid, b * mid)) lo = mid;
                else hi = mid;
            }
            linear = labToLinearRgb(safeL, a * lo, b * lo) || labToLinearRgb(safeL, 0, 0);
        }
        return [
            clampByte(linearToSrgb(linear[0]) * 255),
            clampByte(linearToSrgb(linear[1]) * 255),
            clampByte(linearToSrgb(linear[2]) * 255)
        ];
    }

    /** CIEDE2000 色差（Sharma et al. 2005 标准实现） */
    function ciede2000(lab1, lab2) {
        const L1 = lab1[0], a1 = lab1[1], b1 = lab1[2];
        const L2 = lab2[0], a2 = lab2[1], b2 = lab2[2];

        const C1 = Math.hypot(a1, b1);
        const C2 = Math.hypot(a2, b2);
        const Cbar = (C1 + C2) / 2;
        const Cbar7 = Math.pow(Cbar, 7);
        const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + 6103515625))); // 25^7

        const a1p = (1 + G) * a1;
        const a2p = (1 + G) * a2;
        const C1p = Math.hypot(a1p, b1);
        const C2p = Math.hypot(a2p, b2);

        let h1p = C1p === 0 ? 0 : Math.atan2(b1, a1p);
        if (h1p < 0) h1p += 2 * Math.PI;
        let h2p = C2p === 0 ? 0 : Math.atan2(b2, a2p);
        if (h2p < 0) h2p += 2 * Math.PI;

        const dLp = L2 - L1;
        const dCp = C2p - C1p;
        let dhp = 0;
        if (C1p * C2p !== 0) {
            const diff = h2p - h1p;
            if (Math.abs(diff) <= Math.PI) dhp = diff;
            else if (diff > Math.PI) dhp = diff - 2 * Math.PI;
            else dhp = diff + 2 * Math.PI;
        }
        const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(dhp / 2);

        const Lbarp = (L1 + L2) / 2;
        const Cbarp = (C1p + C2p) / 2;
        let hbarp;
        if (C1p * C2p === 0) {
            hbarp = h1p + h2p;
        } else if (Math.abs(h1p - h2p) <= Math.PI) {
            hbarp = (h1p + h2p) / 2;
        } else if (h1p + h2p < 2 * Math.PI) {
            hbarp = (h1p + h2p + 2 * Math.PI) / 2;
        } else {
            hbarp = (h1p + h2p - 2 * Math.PI) / 2;
        }

        const T = 1
            - 0.17 * Math.cos(hbarp - Math.PI / 6)
            + 0.24 * Math.cos(2 * hbarp)
            + 0.32 * Math.cos(3 * hbarp + Math.PI / 30)
            - 0.20 * Math.cos(4 * hbarp - 63 * Math.PI / 180);

        const dTheta = 30 * DEG * Math.exp(-Math.pow(((hbarp * RAD) - 275) / 25, 2));
        const Cbarp7 = Math.pow(Cbarp, 7);
        const Rc = 2 * Math.sqrt(Cbarp7 / (Cbarp7 + 6103515625));
        const Sl = 1 + (0.015 * Math.pow(Lbarp - 50, 2)) / Math.sqrt(20 + Math.pow(Lbarp - 50, 2));
        const Sc = 1 + 0.045 * Cbarp;
        const Sh = 1 + 0.015 * Cbarp * T;
        const Rt = -Math.sin(2 * dTheta) * Rc;

        const termL = dLp / Sl;
        const termC = dCp / Sc;
        const termH = dHp / Sh;
        return Math.sqrt(termL * termL + termC * termC + termH * termH + Rt * termC * termH);
    }

    function hslToRgb(h, s, l) {
        h = ((h % 1) + 1) % 1;
        s = clamp(s, 0, 1);
        l = clamp(l, 0, 1);
        if (s === 0) {
            const v = Math.round(l * 255);
            return [v, v, v];
        }
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        const hue2rgb = function (t) {
            if (t < 0) t += 1;
            if (t > 1) t -= 1;
            if (t < 1 / 6) return p + (q - p) * 6 * t;
            if (t < 1 / 2) return q;
            if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
            return p;
        };
        return [
            Math.round(hue2rgb(h + 1 / 3) * 255),
            Math.round(hue2rgb(h) * 255),
            Math.round(hue2rgb(h - 1 / 3) * 255)
        ];
    }

    /** sRGB [0..255] -> HSL [h: 0..359, s: 0..100, l: 0..100]（取整，便于界面展示） */
    function rgbToHsl(rgb) {
        const r = clamp(rgb[0], 0, 255) / 255;
        const g = clamp(rgb[1], 0, 255) / 255;
        const b = clamp(rgb[2], 0, 255) / 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const l = (max + min) / 2;
        const d = max - min;
        let h = 0;
        let s = 0;
        if (d > 1e-9) {
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
            else if (max === g) h = (b - r) / d + 2;
            else h = (r - g) / d + 4;
            h *= 60;
        }
        return [((Math.round(h) % 360) + 360) % 360, Math.round(s * 100), Math.round(l * 100)];
    }

    function rgbToString(rgb) {
        return 'rgb(' + rgb[0] + ', ' + rgb[1] + ', ' + rgb[2] + ')';
    }

    function parseRgbString(value) {
        if (Array.isArray(value)) return [value[0], value[1], value[2]];
        const match = String(value).match(/rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/);
        if (!match) return null;
        return [parseInt(match[1], 10), parseInt(match[2], 10), parseInt(match[3], 10)];
    }

    /** 计算 Lab 差异的明度 / 彩度 / 色相分量（CIE76 分解），用于生成简短描述 */
    function describeDifference(baseRgb, diffRgb) {
        const base = Array.isArray(baseRgb) ? baseRgb : parseRgbString(baseRgb);
        const diff = Array.isArray(diffRgb) ? diffRgb : parseRgbString(diffRgb);
        if (!base || !diff) return '';

        const lab1 = rgbToLab(base);
        const lab2 = rgbToLab(diff);
        const dL = lab2[0] - lab1[0];
        const a1 = lab1[1], b1 = lab1[2], a2 = lab2[1], b2 = lab2[2];
        const C1 = Math.hypot(a1, b1);
        const C2 = Math.hypot(a2, b2);
        const dC = C2 - C1;
        const dA = a2 - a1;
        const dB = b2 - b1;
        const dH = Math.sqrt(Math.max(0, dA * dA + dB * dB - dC * dC));
        const mL = Math.abs(dL);
        const mC = Math.abs(dC);
        const mH = dH;
        const total = Math.hypot(dL, dA, dB);

        if (total < 1e-6) return '与其他色块几乎一致';
        // 生成器以明度变化为主，明度分量达到 35% 时优先描述深浅；其余再比较彩度与色相
        if (mL >= total * 0.35) {
            return dL < 0 ? '不同的色块比其他色块更深' : '不同的色块比其他色块更浅';
        }
        if (mC >= mH) {
            return dC > 0 ? '不同的色块比其他色块更鲜艳' : '不同的色块比其他色块更柔和';
        }
        return '不同的色块与其他色块色相略有不同';
    }

    function deltaE(rgb1, rgb2) {
        const a = parseRgbString(rgb1);
        const b = parseRgbString(rgb2);
        if (!a || !b) return 0;
        return ciede2000(rgbToLab(a), rgbToLab(b));
    }

    /** 生成视觉上舒适、且为后续偏移留有空间的基色 */
    function randomBaseRgb(targetDE, rng) {
        // 低色差阶段（返璞归真）偏向柔和、低彩度的色调，高色差阶段保持鲜活
        const calm = targetDE <= 4.2;
        let fallback = [180, 180, 180];
        for (let attempt = 0; attempt < 8; attempt++) {
            const h = rng();
            const s = calm ? 0.30 + rng() * 0.30 : 0.46 + rng() * 0.34;
            const l = calm ? 0.48 + rng() * 0.26 : 0.42 + rng() * 0.30;
            const rgb = hslToRgb(h, s, l);
            const lab = rgbToLab(rgb);
            fallback = rgb;
            if (lab[0] >= 32 && lab[0] <= 86) return rgb;
        }
        return fallback;
    }

    /** 在 Lab 空间取一个随机单位方向：以明度为主，辅以少量色相/彩度变化 */
    function randomDirection(baseLab, rng) {
        const L = baseLab[0];
        const a = baseLab[1];
        const b = baseLab[2];
        const hue = Math.atan2(b, a);

        const lightSign = L < 48 ? 1 : (L > 72 ? -1 : (rng() < 0.5 ? 1 : -1));
        const hueSign = rng() < 0.5 ? 1 : -1;
        const lightWeight = 0.52 + rng() * 0.30;
        const radial = Math.sqrt(Math.max(0, 1 - lightWeight * lightWeight));
        const chromaBias = (rng() * 0.72 - 0.26); // 偏向略微增彩，也允许降彩
        const dc = radial * chromaBias;
        const dh = hueSign * Math.sqrt(Math.max(0, radial * radial - dc * dc));

        const dL = lightSign * lightWeight;
        const da = dc * Math.cos(hue) - dh * Math.sin(hue);
        const db = dc * Math.sin(hue) + dh * Math.cos(hue);
        return [dL, da, db];
    }

    function evaluateCandidate(baseLab, direction, k) {
        const rgb = labToRgbGamutMapped(
            baseLab[0] + direction[0] * k,
            baseLab[1] + direction[1] * k,
            baseLab[2] + direction[2] * k
        );
        const lab = rgbToLab(rgb);
        return { rgb, lab, de: ciede2000(baseLab, lab) };
    }

    /** 在 8-bit RGB 邻域做局部微调，抵消量化误差 */
    function refineRgb(baseLab, baseRgb, targetDE, startCandidate) {
        let best = startCandidate;
        let bestErr = Math.abs(best.de - targetDE);
        for (let dr = -1; dr <= 1; dr++) {
            for (let dg = -1; dg <= 1; dg++) {
                for (let db = -1; db <= 1; db++) {
                    if (dr === 0 && dg === 0 && db === 0) continue;
                    const rgb = [
                        clamp(best.rgb[0] + dr, 0, 255),
                        clamp(best.rgb[1] + dg, 0, 255),
                        clamp(best.rgb[2] + db, 0, 255)
                    ];
                    if (rgb[0] === baseRgb[0] && rgb[1] === baseRgb[1] && rgb[2] === baseRgb[2]) continue;
                    const lab = rgbToLab(rgb);
                    const de = ciede2000(baseLab, lab);
                    const err = Math.abs(de - targetDE);
                    if (err < bestErr - 1e-9 || (Math.abs(err - bestErr) <= 1e-9 && de > best.de)) {
                        best = { rgb, lab, de };
                        bestErr = err;
                    }
                }
            }
        }
        return best;
    }

    /** 沿指定 Lab 方向二分搜索，使 CIEDE2000 尽量贴近目标值 */
    function searchAlongDirection(baseLab, baseRgb, targetDE, direction) {
        const MAX_K = 90;
        let lo = 0;
        let hi = Math.max(2, targetDE * 1.4);
        let hiCand = evaluateCandidate(baseLab, direction, hi);
        let guard = 0;
        while (hiCand.de < targetDE && hi < MAX_K && guard < 10) {
            lo = hi;
            hi = Math.min(MAX_K, hi * 1.6);
            hiCand = evaluateCandidate(baseLab, direction, hi);
            guard++;
        }

        if (hiCand.de < targetDE) {
            // 该方向已到达色域/明度边界，无法达到目标色差
            let far = hiCand;
            if (hi < MAX_K) {
                const maxCand = evaluateCandidate(baseLab, direction, MAX_K);
                if (maxCand.de > far.de) far = maxCand;
            }
            return { candidate: far, reached: false };
        }

        let best = hiCand;
        let bestErr = Math.abs(hiCand.de - targetDE);
        for (let i = 0; i < 24; i++) {
            const mid = (lo + hi) / 2;
            const cand = evaluateCandidate(baseLab, direction, mid);
            const err = Math.abs(cand.de - targetDE);
            if (err < bestErr) {
                best = cand;
                bestErr = err;
            }
            if (cand.de < targetDE) lo = mid;
            else hi = mid;
        }
        const tail = evaluateCandidate(baseLab, direction, hi);
        if (Math.abs(tail.de - targetDE) < bestErr) best = tail;

        // 方向起点若被量化成基色本身，则不可用
        if (best.rgb[0] === baseRgb[0] && best.rgb[1] === baseRgb[1] && best.rgb[2] === baseRgb[2]) {
            return { candidate: best, reached: false };
        }
        return { candidate: best, reached: true };
    }

    /**
     * 生成一组色块：
     * baseColor 为公共色，diffColor 为异色，实测 deltaE 尽量贴近 targetDE。
     * @param {number} targetDE 目标 CIEDE2000 色差
     * @param {function} [rng] 可选随机函数（便于测试复现）
     */
    function createColorPair(targetDE, rng) {
        rng = typeof rng === 'function' ? rng : Math.random;
        targetDE = clamp(Number(targetDE) || 10, 0.5, 40);
        const tolerance = Math.max(0.08, targetDE * 0.025);

        let globalBest = null;
        for (let baseAttempt = 0; baseAttempt < 10; baseAttempt++) {
            const baseRgb = randomBaseRgb(targetDE, rng);
            const baseLab = rgbToLab(baseRgb);
            let bestForBase = null;

            for (let dirAttempt = 0; dirAttempt < 18; dirAttempt++) {
                const direction = randomDirection(baseLab, rng);
                const search = searchAlongDirection(baseLab, baseRgb, targetDE, direction);
                if (!search.reached) {
                    if (!bestForBase || search.candidate.de > bestForBase.de) {
                        // 仅作为兜底记录，优先选择真正达到目标的方向
                        if (!bestForBase) bestForBase = search.candidate;
                    }
                    continue;
                }
                const refined = refineRgb(baseLab, baseRgb, targetDE, search.candidate);
                if (!bestForBase || Math.abs(refined.de - targetDE) < Math.abs(bestForBase.de - targetDE)) {
                    bestForBase = refined;
                }
                if (Math.abs(refined.de - targetDE) <= tolerance) break;
            }

            if (!bestForBase) continue;
            const baseErr = Math.abs(bestForBase.de - targetDE);
            const globalErr = globalBest ? Math.abs(globalBest.de - targetDE) : Infinity;
            if (baseErr < globalErr) {
                globalBest = {
                    baseRgb,
                    baseLab,
                    diffRgb: bestForBase.rgb,
                    diffLab: bestForBase.lab,
                    de: bestForBase.de
                };
            }
            if (baseErr <= tolerance) break;
        }

        // 极端兜底：理论上不会走到这里
        if (!globalBest) {
            const baseRgb = hslToRgb(rng(), 0.55, 0.58);
            const diffRgb = [clamp(baseRgb[0] + 6, 0, 255), baseRgb[1], baseRgb[2]];
            const baseLab = rgbToLab(baseRgb);
            const diffLab = rgbToLab(diffRgb);
            globalBest = { baseRgb, baseLab, diffRgb, diffLab, de: ciede2000(baseLab, diffLab) };
        }

        return {
            baseRgb: globalBest.baseRgb,
            diffRgb: globalBest.diffRgb,
            baseColor: rgbToString(globalBest.baseRgb),
            diffColor: rgbToString(globalBest.diffRgb),
            baseLab: globalBest.baseLab,
            diffLab: globalBest.diffLab,
            deltaE: globalBest.de,
            targetDE
        };
    }

    return {
        rgbToLab,
        labToLinearRgb,
        labToRgbGamutMapped,
        ciede2000,
        hslToRgb,
        rgbToHsl,
        rgbToString,
        parseRgbString,
        describeDifference,
        deltaE,
        createColorPair
    };
});
