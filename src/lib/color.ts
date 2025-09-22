import { converter } from 'culori';

/**
 * Lab color space representation
 */
export interface Lab {
  l: number;
  a: number;
  b: number;
}

/**
 * Undertone classification types
 */
export type Undertone = 'cool' | 'neutral' | 'warm' | 'olive';

/**
 * Clamps a number between min and max values
 */
const clamp = (value: number, min: number, max: number): number => {
  return Math.min(Math.max(value, min), max);
};

/**
 * Normalizes an angle to [0, 360) degrees
 */
const normalizeAngle = (angle: number): number => {
  return ((angle % 360) + 360) % 360;
};

/**
 * Converts a hex color string to Lab color space
 */
export const hexToLab = (hex: string): Lab => {
  const convert = converter('lab');
  const lab = convert(hex);
  
  if (!lab) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  
  return {
    l: lab.l,
    a: lab.a,
    b: lab.b
  };
};

/**
 * Calculates the CIEDE2000 color difference between two Lab colors
 */
export const deltaE00 = (lab1: Lab, lab2: Lab): number => {
  // Implementation based on CIEDE2000 specification
  // Weighting factors
  const kL = 1;
  const kC = 1;
  const kH = 1;

  // Helper functions
  const deg2rad = (deg: number) => (deg * Math.PI) / 180;
  const rad2deg = (rad: number) => (rad * 180) / Math.PI;

  const { l: L1, a: a1, b: b1 } = lab1;
  const { l: L2, a: a2, b: b2 } = lab2;

  const avgLp = (L1 + L2) / 2;

  const C1 = Math.sqrt(a1 * a1 + b1 * b1);
  const C2 = Math.sqrt(a2 * a2 + b2 * b2);
  const avgC = (C1 + C2) / 2;

  // Compute G factor
  const pow25_7 = Math.pow(25, 7);
  const G = 0.5 * (1 - Math.sqrt(Math.pow(avgC, 7) / (Math.pow(avgC, 7) + pow25_7)));

  // Adjusted a values
  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;

  // Recompute chroma with adjusted a
  const C1p = Math.sqrt(a1p * a1p + b1 * b1);
  const C2p = Math.sqrt(a2p * a2p + b2 * b2);
  const avgCp = (C1p + C2p) / 2;

  // Compute h primes
  const hp = (a: number, b: number): number => {
    if (a === 0 && b === 0) return 0;
    const h = rad2deg(Math.atan2(b, a));
    return h >= 0 ? h : h + 360;
  };

  const h1p = hp(a1p, b1);
  const h2p = hp(a2p, b2);

  // Delta values
  const deltaLp = L2 - L1;
  const deltaCp = C2p - C1p;

  let deltahp: number;
  if (C1p * C2p === 0) {
    deltahp = 0;
  } else {
    if (Math.abs(h2p - h1p) <= 180) {
      deltahp = h2p - h1p;
    } else if (h2p - h1p > 180) {
      deltahp = h2p - h1p - 360;
    } else {
      deltahp = h2p - h1p + 360;
    }
  }
  const deltaHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(deg2rad(deltahp / 2));

  // Calculate averages for weighting functions
  let avgHp: number;
  if (C1p * C2p === 0) {
    avgHp = h1p + h2p;
  } else {
    if (Math.abs(h1p - h2p) <= 180) {
      avgHp = (h1p + h2p) / 2;
    } else if (h1p + h2p < 360) {
      avgHp = (h1p + h2p + 360) / 2;
    } else {
      avgHp = (h1p + h2p - 360) / 2;
    }
  }

  const T =
    1 -
    0.17 * Math.cos(deg2rad(avgHp - 30)) +
    0.24 * Math.cos(deg2rad(2 * avgHp)) +
    0.32 * Math.cos(deg2rad(3 * avgHp + 6)) -
    0.20 * Math.cos(deg2rad(4 * avgHp - 63));

  const deltaRo =
    30 *
    Math.exp(-((avgHp - 275) / 25) * ((avgHp - 275) / 25));

  const RC = Math.sqrt(
    Math.pow(avgCp, 7) / (Math.pow(avgCp, 7) + pow25_7)
  );

  const SL = 1 + (0.015 * (avgLp - 50) * (avgLp - 50)) / Math.sqrt(20 + (avgLp - 50) * (avgLp - 50));
  const SC = 1 + 0.045 * avgCp;
  const SH = 1 + 0.015 * avgCp * T;
  const RT = -2 * RC * Math.sin(deg2rad(2 * deltaRo));

  const dE =
    Math.sqrt(
      Math.pow(deltaLp / (kL * SL), 2) +
        Math.pow(deltaCp / (kC * SC), 2) +
        Math.pow(deltaHp / (kH * SH), 2) +
        RT * (deltaCp / (kC * SC)) * (deltaHp / (kH * SH))
    );

  return dE;
};

/**
 * Calculates the chroma (color intensity) from Lab values
 */
export const chroma = (lab: Lab): number => {
  return Math.sqrt(lab.a * lab.a + lab.b * lab.b);
};

/**
 * Calculates the hue angle in degrees [0, 360) from Lab values
 */
export const hue = (lab: Lab): number => {
  const hueRadians = Math.atan2(lab.b, lab.a);
  const hueDegrees = (hueRadians * 180) / Math.PI;
  return normalizeAngle(hueDegrees);
};

/**
 * Classifies the undertone based on Lab values
 * 
 * Heuristic:
 * - If chroma < 10 => neutral
 * - If hue in [50, 90] => warm
 * - If hue in [90, 135] and chroma in [8, 25] => olive
 * - If hue in [330, 360) or [0, 50] or [260, 330] => cool
 * - Default to neutral for any edge cases
 */
export const classifyUndertone = (lab: Lab): Undertone => {
  const c = chroma(lab);
  const h = hue(lab);
  const { a, b } = lab;

  // Near-neutral handling: reduce neutral bias
  // If chroma is very low, use sign/magnitude of a* and b*
  if (c < 6) {
    if (b > 6 && a > -4) return 'warm';
    if (b > 4 && a >= -2 && a <= 6) return 'olive';
    if (a < -4 || b < -4) return 'cool';
    return 'neutral';
  }

  // Warm zone (yellow-red)
  if (h >= 40 && h <= 95) return 'warm';

  // Olive zone (yellow-green) with moderate chroma and limited redness
  if (h > 95 && h <= 140 && c <= 30 && b > 4 && Math.abs(a) <= 12) return 'olive';

  // Cool zone (blue/pink)
  if (h > 300 || h <= 40 || (h >= 240 && h <= 300)) return 'cool';

  return 'neutral';
};

/**
 * Calculates confidence score based on deltaE value
 * Lower deltaE means higher confidence, capped at 1.0
 */
export const calculateConfidence = (deltaE: number): number => {
  return clamp(1 - deltaE / 20, 0, 1);
};

/**
 * Convert sRGB pixel (0-255) to linearized RGB (0-1)
 */
const toLinear = (c: number): number => {
  const cs = c / 255;
  return cs <= 0.04045 ? cs / 12.92 : Math.pow((cs + 0.055) / 1.055, 2.4);
};

/**
 * Simple gray-world white balance on masked skin pixels.
 * Returns per-channel gains and also applies balancing in-place to the provided ImageData.
 */
export const grayWorldWhiteBalance = (
  imageData: ImageData,
  mask: Uint8Array // 1 for skin, 0 for ignore, length = width*height
): { rGain: number; gGain: number; bGain: number } => {
  const data = imageData.data;
  let rSum = 0,
    gSum = 0,
    bSum = 0,
    n = 0;
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    if (mask[p] !== 1) continue;
    rSum += toLinear(data[i]);
    gSum += toLinear(data[i + 1]);
    bSum += toLinear(data[i + 2]);
    n++;
  }
  if (n === 0) {
    return { rGain: 1, gGain: 1, bGain: 1 };
  }
  const rAvg = rSum / n;
  const gAvg = gSum / n;
  const bAvg = bSum / n;
  const gray = (rAvg + gAvg + bAvg) / 3;
  const rGain = gray / rAvg;
  const gGain = gray / gAvg;
  const bGain = gray / bAvg;

  // Apply gains in-place (clamp 0..255)
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    if (mask[p] !== 1) continue;
    data[i] = Math.min(255, Math.max(0, Math.round(data[i] * rGain)));
    data[i + 1] = Math.min(255, Math.max(0, Math.round(data[i + 1] * gGain)));
    data[i + 2] = Math.min(255, Math.max(0, Math.round(data[i + 2] * bGain)));
  }

  return { rGain, gGain, bGain };
};

/**
 * Basic YCbCr skin detection (returns mask for width*height), tuned conservatively.
 */
export const makeSkinMaskYCbCr = (
  imageData: ImageData,
  width: number,
  height: number
): Uint8Array => {
  const data = imageData.data;
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const i = p * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      // ITU-R BT.601 conversion
      const Y = 0.299 * r + 0.587 * g + 0.114 * b;
      const Cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const Cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      // Conservative skin ranges (can be tuned)
      if (Y > 40 && Cb > 77 && Cb < 127 && Cr > 133 && Cr < 173) {
        mask[p] = 1;
      } else {
        mask[p] = 0;
      }
    }
  }
  return mask;
};
