import { spawn } from "node:child_process";
import fs from "node:fs";
import { probeMedia } from "../utils/ffmpeg.js";

/**
 * Extract a compact 20 Hz mono amplitude envelope (1 float per 50ms) from a video/audio file via FFmpeg.
 */
async function extractEnvelope20Hz(filePath: string): Promise<Float32Array> {
  return new Promise((resolve, reject) => {
    // 2000 Hz mono signed 16-bit PCM -> downsample every 100 samples (= 50ms -> 20 Hz RMS)
    const child = spawn(
      "ffmpeg",
      [
        "-v",
        "error",
        "-i",
        filePath,
        "-vn",
        "-ac",
        "1",
        "-ar",
        "2000",
        "-f",
        "s16le",
        "pipe:1",
      ],
      { windowsHide: true }
    );
    const chunks: Buffer[] = [];
    child.stdout.on("data", (d: Buffer) => chunks.push(d));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`ffmpeg envelope failed (${code})`));
        return;
      }
      const raw = Buffer.concat(chunks);
      const totalSamples = Math.floor(raw.length / 2);
      const frameSize = 100; // 50ms at 2000Hz
      const numFrames = Math.floor(totalSamples / frameSize);
      const env = new Float32Array(numFrames);
      for (let f = 0; f < numFrames; f++) {
        let sumSq = 0;
        const base = f * frameSize * 2;
        for (let k = 0; k < frameSize; k++) {
          const s = raw.readInt16LE(base + k * 2) / 32768;
          sumSq += s * s;
        }
        env[f] = Math.sqrt(sumSq / frameSize);
      }
      resolve(env);
    });
  });
}

/**
 * Find the exact startSec of `clipPath` inside `masterPath` using normalized 20 Hz audio envelope cross-correlation.
 * Fast (~1.5s even on a 70-minute video) and accurate to ~0.1s!
 */
export async function locateClipInMaster(
  masterPath: string,
  clipPath: string
): Promise<{
  startSec: number;
  endSec: number;
  masterDurationSec: number;
} | null> {
  if (!fs.existsSync(masterPath) || !fs.existsSync(clipPath)) return null;
  const [masterProbe, clipProbe, masterEnv, clipEnv] = await Promise.all([
    probeMedia(masterPath),
    probeMedia(clipPath),
    extractEnvelope20Hz(masterPath),
    extractEnvelope20Hz(clipPath),
  ]);

  if (clipEnv.length < 20 || masterEnv.length < clipEnv.length) {
    return null;
  }

  // Use up to the first 15 seconds (300 frames at 20Hz) of the clip as fingerprint
  const winLen = Math.min(300, clipEnv.length);
  let clipMean = 0;
  for (let i = 0; i < winLen; i++) clipMean += clipEnv[i];
  clipMean /= winLen;
  let clipNorm = 0;
  const clipZero = new Float32Array(winLen);
  for (let i = 0; i < winLen; i++) {
    const v = clipEnv[i] - clipMean;
    clipZero[i] = v;
    clipNorm += v * v;
  }
  clipNorm = Math.sqrt(clipNorm);
  if (clipNorm < 1e-6) return null;

  // Coarse search every 4 frames (0.2s), then fine search around best offset
  const maxOffset = masterEnv.length - winLen;
  let bestOffset = 0;
  let bestScore = -Infinity;

  const evalOffset = (off: number): number => {
    let mMean = 0;
    for (let i = 0; i < winLen; i++) mMean += masterEnv[off + i];
    mMean /= winLen;
    let dot = 0;
    let mNorm = 0;
    for (let i = 0; i < winLen; i++) {
      const mv = masterEnv[off + i] - mMean;
      dot += mv * clipZero[i];
      mNorm += mv * mv;
    }
    const denom = Math.sqrt(mNorm) * clipNorm;
    return denom > 1e-6 ? dot / denom : -1;
  };

  for (let off = 0; off <= maxOffset; off += 4) {
    const sc = evalOffset(off);
    if (sc > bestScore) {
      bestScore = sc;
      bestOffset = off;
    }
  }

  const fineMin = Math.max(0, bestOffset - 5);
  const fineMax = Math.min(maxOffset, bestOffset + 5);
  for (let off = fineMin; off <= fineMax; off++) {
    const sc = evalOffset(off);
    if (sc > bestScore) {
      bestScore = sc;
      bestOffset = off;
    }
  }

  if (bestScore < 0.45) return null;

  const startSec = Number((bestOffset * 0.05).toFixed(2));
  const endSec = Number(
    Math.min(masterProbe.durationSec, startSec + clipProbe.durationSec).toFixed(2)
  );
  return {
    startSec,
    endSec,
    masterDurationSec: Number(masterProbe.durationSec.toFixed(2)),
  };
}
