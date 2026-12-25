import fs from "node:fs";
import path from "node:path";
import type { SfxEvent, SfxType } from "../schema/timeline.js";
import { ASSETS_DIR, ensureDir } from "../utils/config.js";
import { probeMedia, runFfmpeg } from "../utils/ffmpeg.js";

const SAMPLE_RATE = 48000;

/**
 * Normalize samples to target peak (e.g. 0.88 = -1.1 dBFS) and write stereo 16-bit PCM WAV.
 */
function writeWavStereoNormalized(
  filePath: string,
  left: Float32Array,
  right?: Float32Array,
  targetPeak = 0.86
): void {
  const rBuf = right ?? left;
  let maxAbs = 0.0001;
  for (let i = 0; i < left.length; i++) {
    const a = Math.abs(left[i]);
    const b = Math.abs(rBuf[i]);
    if (a > maxAbs) maxAbs = a;
    if (b > maxAbs) maxAbs = b;
  }
  const gain = targetPeak / maxAbs;

  const numChannels = 2;
  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = SAMPLE_RATE * blockAlign;
  const dataSize = left.length * blockAlign;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(byteRate, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < left.length; i++) {
    const l = Math.max(-1, Math.min(1, left[i] * gain));
    const r = Math.max(-1, Math.min(1, rBuf[i] * gain));
    buffer.writeInt16LE(Math.round(l * 32767), 44 + i * 4);
    buffer.writeInt16LE(Math.round(r * 32767), 44 + i * 4 + 2);
  }

  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, buffer);
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Synthesize 6 crisp, studio-tactile, peak-normalized stereo micro-SFX files.
 * Clearly audible and refined (Apple / Linear / documentary editorial feel — never cartoonish).
 */
export function generateBuiltInMicroSfx(force = false): string[] {
  const outDir = ensureDir(path.join(ASSETS_DIR, "sfx", "generated"));
  const written: string[] = [];

  const createStereo = (
    name: string,
    durationSec: number,
    synth: (i: number, t: number, total: number) => [number, number]
  ) => {
    const outPath = path.join(outDir, `${name}.wav`);
    if (!force && fs.existsSync(outPath)) {
      written.push(outPath);
      return;
    }
    const total = Math.floor(SAMPLE_RATE * durationSec);
    const l = new Float32Array(total);
    const r = new Float32Array(total);
    for (let i = 0; i < total; i++) {
      const [lv, rv] = synth(i, i / SAMPLE_RATE, total);
      l[i] = lv;
      r[i] = rv;
    }
    writeWavStereoNormalized(outPath, l, r, 0.86);
    written.push(outPath);
  };

  // 1. soft_pop: Warm punchy editorial card pop (130ms, full-bodied resonant pitch drop)
  let popP1 = 0;
  let popP2 = 0;
  createStereo("soft_pop", 0.135, (_i, t) => {
    const f1 = 160 + 440 * Math.exp(-t * 36);
    const f2 = f1 * 2.02;
    popP1 += (2 * Math.PI * f1) / SAMPLE_RATE;
    popP2 += (2 * Math.PI * f2) / SAMPLE_RATE;
    const env = Math.min(1, t / 0.004) * Math.exp(-t * 28);
    const v = (Math.sin(popP1) * 0.78 + Math.sin(popP2) * 0.22) * env;
    return [v, v * 0.96];
  });

  // 2. mech_tick: Crisp tactile wooden/camera step click (75ms)
  let tickP = 0;
  const tickRng = mulberry32(42);
  let tickLp = 0;
  createStereo("mech_tick", 0.075, (_i, t) => {
    const freq = 1300 * Math.exp(-t * 68) + 210;
    tickP += (2 * Math.PI * freq) / SAMPLE_RATE;
    const noise = tickRng() * 2 - 1;
    tickLp = tickLp * 0.6 + noise * 0.4;
    const env = Math.min(1, t / 0.0015) * Math.exp(-t * 58);
    const body = Math.sin(tickP) * 0.7 + tickLp * 0.3;
    return [body * env, body * env * 0.94];
  });

  // 3. air_whoosh: Lush stereo-panned breathy air whoosh for layout morph (340ms)
  const wRngL = mulberry32(1337);
  const wRngR = mulberry32(2027);
  let wLpL1 = 0, wLpL2 = 0;
  let wLpR1 = 0, wLpR2 = 0;
  let wSubP = 0;
  createStereo("air_whoosh", 0.34, (_i, t) => {
    const norm = t / 0.34;
    const env = Math.sin(Math.PI * norm) ** 1.35;
    const sweep = 0.04 + 0.24 * Math.sin(Math.PI * norm);
    const nL = wRngL() * 2 - 1;
    const nR = wRngR() * 2 - 1;
    wLpL1 += sweep * (nL - wLpL1);
    wLpL2 += sweep * 0.42 * (wLpL1 - wLpL2);
    wLpR1 += sweep * (nR - wLpR1);
    wLpR2 += sweep * 0.42 * (wLpR1 - wLpR2);

    // Subtle warm sub-air body underneath the swoosh
    wSubP += (2 * Math.PI * (95 + 85 * Math.sin(Math.PI * norm))) / SAMPLE_RATE;
    const sub = Math.sin(wSubP) * 0.16 * env;

    // Gentle stereo sweep left -> right
    const panL = Math.cos(norm * Math.PI * 0.5) * 0.65 + 0.35;
    const panR = Math.sin(norm * Math.PI * 0.5) * 0.65 + 0.35;
    return [
      (wLpL1 - wLpL2) * env * panL + sub,
      (wLpR1 - wLpR2) * env * panR + sub,
    ];
  });

  // 4. counter_click: Crisp 4-tick micro-cascade for animated metric roll (240ms)
  let cP = 0;
  createStereo("counter_click", 0.24, (_i, t) => {
    const tickTimes = [0, 0.045, 0.095, 0.155];
    let sum = 0;
    for (let k = 0; k < tickTimes.length; k++) {
      const dt = t - tickTimes[k];
      if (dt >= 0 && dt < 0.04) {
        const freq = 1100 + k * 140 - 450 * (dt / 0.04);
        cP += (2 * Math.PI * freq) / SAMPLE_RATE;
        const env = Math.min(1, dt / 0.001) * Math.exp(-dt * 110);
        sum += Math.sin(cP) * env * (0.7 + k * 0.1);
      }
    }
    return [sum, sum * 0.96];
  });

  // 5. subtle_riser: Smooth editorial air swell (480ms)
  const rRng = mulberry32(9001);
  let rLp = 0;
  let rPhase = 0;
  createStereo("subtle_riser", 0.48, (_i, t) => {
    const norm = t / 0.48;
    const env = norm ** 1.9 * Math.min(1, (1 - norm) / 0.08);
    const freq = 130 + 240 * norm * norm;
    rPhase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const noise = rRng() * 2 - 1;
    rLp = rLp * (0.93 - norm * 0.18) + noise * (0.07 + norm * 0.18);
    const v = (Math.sin(rPhase) * 0.35 + rLp * 0.65) * env;
    return [v, v * 0.98];
  });

  // 6. chapter_chime: Warm Rhodes/glass harmonic fifth chime (380ms)
  createStereo("chapter_chime", 0.38, (_i, t) => {
    const env = Math.min(1, t / 0.006) * Math.exp(-t * 9.5);
    const f1 = Math.sin(2 * Math.PI * 523.25 * t); // C5
    const f2 = Math.sin(2 * Math.PI * 783.99 * t) * 0.5; // G5
    const f3 = Math.sin(2 * Math.PI * 1046.5 * t) * 0.22; // C6 shimmer
    const l = (f1 + f2 + f3 * 0.9) * env;
    const r = (f1 + f2 * 0.92 + f3 * 1.1) * env;
    return [l, r];
  });

  return written;
}

const AUDIO_EXTS = new Set([".wav", ".mp3", ".m4a", ".flac", ".ogg"]);

const SFX_KEYWORD_RULES: Record<Exclude<SfxType, "none">, RegExp[]> = {
  air_whoosh: [/woosh/i, /whoosh/i, /swoosh/i, /swipe/i],
  mech_tick: [
    /mouse\s*click/i,
    /single\s*camera\s*click/i,
    /dslr\s*camera\s*click/i,
    /camera\s*shutter\s*click/i,
    /camera\s*clicks?/i,
    /camera\s*shutter/i,
    /reflex\s*lens/i,
    /gear/i,
    /tick/i,
  ],
  soft_pop: [
    /message\s*tone/i,
    /single\s*camera\s*click/i,
    /mouse\s*click/i,
    /camera\s*shutter\s*click/i,
    /pop/i,
    /bubble/i,
  ],
  counter_click: [
    /timer/i,
    /rapid\s*fire\s*shutter/i,
    /camera\s*burst/i,
    /mac\s*typing/i,
    /gear/i,
    /counter/i,
  ],
  chapter_chime: [/ding/i, /iphone\s*charging/i, /chime/i, /bell/i, /message\s*tone/i],
  subtle_riser: [
    /punch\s*stop\s*riser/i,
    /metallic\s*riser/i,
    /reverse\s*crash/i,
    /cinematic\s*impact/i,
    /riser/i,
    /swell/i,
  ],
};

const SFX_MAX_DURATION_SEC: Record<Exclude<SfxType, "none">, number> = {
  mech_tick: 0.35,
  soft_pop: 0.48,
  counter_click: 0.65,
  air_whoosh: 0.72,
  chapter_chime: 0.9,
  subtle_riser: 1.2,
};

function walkAudioFiles(dir: string, ignoreSubdirs: Set<string>): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (ignoreSubdirs.has(entry.name.toLowerCase())) continue;
      results.push(...walkAudioFiles(path.join(dir, entry.name), ignoreSubdirs));
    } else if (AUDIO_EXTS.has(path.extname(entry.name).toLowerCase())) {
      results.push(path.join(dir, entry.name));
    }
  }
  return results.sort();
}

/**
 * List all real studio SFX files matched to a category:
 * 1. Direct files inside assets/sfx/<type>/
 * 2. Smart keyword-matched real SFX from any pack folder inside assets/sfx/
 *    (e.g. "Essentials SFX", "Grind Tend SFX", or any future pack dropped by user!)
 */
export function listCustomSfxForCategory(type: Exclude<SfxType, "none">): string[] {
  const sfxRoot = path.join(ASSETS_DIR, "sfx");
  const directDir = path.join(sfxRoot, type);
  const directFiles = fs.existsSync(directDir)
    ? fs
        .readdirSync(directDir)
        .filter((f) => AUDIO_EXTS.has(path.extname(f).toLowerCase()))
        .sort()
        .map((f) => path.join(directDir, f))
    : [];

  // Scan pack directories (everything under assets/sfx except "generated" and category folders)
  const categoryFolders = new Set([
    "generated",
    "soft_pop",
    "mech_tick",
    "air_whoosh",
    "counter_click",
    "subtle_riser",
    "chapter_chime",
  ]);
  const packFiles = walkAudioFiles(sfxRoot, categoryFolders);
  const patterns = SFX_KEYWORD_RULES[type] ?? [];

  const matchedPackFiles = packFiles.filter((absPath) => {
    const base = path.basename(absPath, path.extname(absPath));
    return patterns.some((re) => re.test(base));
  });

  // Deduplicate preserving priority order (direct folder first, then pack matches)
  return Array.from(new Set([...directFiles, ...matchedPackFiles]));
}

export function resolveSfxFile(type: SfxType, variantIndex = 0): string | null {
  if (type === "none") return null;

  const realFiles = listCustomSfxForCategory(type);
  if (realFiles.length > 0) {
    // Rotate cleanly across all real SFX variations so the video NEVER sounds monotonous!
    return realFiles[variantIndex % realFiles.length];
  }

  generateBuiltInMicroSfx(false);
  const generated = path.join(ASSETS_DIR, "sfx", "generated", `${type}.wav`);
  return fs.existsSync(generated) ? generated : null;
}

export function resolveBgmFile(mood: string): string | null {
  const moodDir = path.join(ASSETS_DIR, "bgm", mood);
  if (fs.existsSync(moodDir)) {
    const files = fs
      .readdirSync(moodDir)
      .filter((f) => AUDIO_EXTS.has(path.extname(f).toLowerCase()))
      .sort();
    if (files.length > 0) {
      return path.join(moodDir, files[0]);
    }
  }
  return null;
}

/**
 * Transparent broadcast voice cleanup:
 * Preserves full natural studio clarity (NO destructive FFT afftdn that makes voice sound metallic/"burik").
 * Gentle sub-rumble highpass + transparent glue compression only; final loudness happens ONCE at mastering.
 */
export async function extractAndPolishVoice(
  inputVideoPath: string,
  outputWavPath: string
): Promise<string> {
  ensureDir(path.dirname(outputWavPath));
  const filterChain = [
    "highpass=f=65",
    "acompressor=threshold=-16dB:ratio=1.8:attack=12:release=140:makeup=1.5",
    "alimiter=limit=0.95:level=disabled",
  ].join(",");

  await runFfmpeg([
    "-i",
    inputVideoPath,
    "-vn",
    "-af",
    filterChain,
    "-ar",
    "48000",
    "-ac",
    "2",
    "-c:a",
    "pcm_s16le",
    outputWavPath,
  ]);

  return outputWavPath;
}

/**
 * Mix voice (normalized cleanly to -14 LUFS) + crisp audible timed SFX + sidechain-ducked BGM,
 * protected by a transparent true-peak limiter (-1.0 dBFS) and encoded at high-quality 256k AAC.
 */
export async function mixFinalAudio(opts: {
  voicePath: string;
  sfxEvents: SfxEvent[];
  bgmPath?: string | null;
  bgmDuckDb: number;
  sfxGainDb: number;
  durationSec: number;
  outputPath: string;
  variationSeed?: number;
}): Promise<string> {
  ensureDir(path.dirname(opts.outputPath));

  const seedOffset = Math.max(0, Math.floor(opts.variationSeed ?? 0));
  const categoryCounts = new Map<string, number>();
  const validSfx = opts.sfxEvents
    .map((ev) => {
      const catCount = categoryCounts.get(ev.type) ?? 0;
      categoryCounts.set(ev.type, catCount + 1);
      return {
        ...ev,
        filePath: resolveSfxFile(ev.type, catCount + seedOffset),
      };
    })
    .filter(
      (ev): ev is SfxEvent & { filePath: string } =>
        Boolean(ev.filePath) && ev.timeSec <= opts.durationSec
    );

  const inputs: string[] = ["-i", opts.voicePath];
  const filterParts: string[] = [];

  // Normalize ONLY the voice bus to -14 LUFS so SFX transients remain crisp and never get ducked/crushed
  filterParts.push(
    `[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,atrim=0:${opts.durationSec.toFixed(3)},asetpts=PTS-STARTPTS,loudnorm=I=-14:TP=-1.5:LRA=11[v_norm]`
  );

  let nextInputIdx = 1;
  const hasBgm = Boolean(opts.bgmPath && fs.existsSync(opts.bgmPath));
  let bgmIdx = -1;

  if (hasBgm && opts.bgmPath) {
    bgmIdx = nextInputIdx++;
    inputs.push("-stream_loop", "-1", "-i", opts.bgmPath);
  }

  // Studio-balanced SFX level: crisp & clearly perceptible UNDERNEATH -14 LUFS voice
  // without ever overlapping or overpowering the speaker (-16 dB to -13 dB).
  const baseSfxDb = Math.max(-17, Math.min(-12, opts.sfxGainDb - 4));

  const sfxLabels: string[] = [];
  for (let i = 0; i < validSfx.length; i++) {
    const ev = validSfx[i];
    const idx = nextInputIdx++;
    inputs.push("-i", ev.filePath);
    const delayMs = Math.max(0, Math.round(ev.timeSec * 1000));
    const typeTrimDb =
      ev.type === "air_whoosh" ? -2.5 : ev.type === "chapter_chime" ? -2.5 : 0;
    const gainDb =
      ev.gainDb != null
        ? Math.max(-20, Math.min(-11, ev.gainDb))
        : Number((baseSfxDb + typeTrimDb).toFixed(1));

    // Probe actual clip duration and cleanly cap + smooth fade-out long studio pack SFX
    // so a 2-second Timer/Ding never bleeds awkwardly over subsequent narration!
    let clipDur = 0.5;
    try {
      const p = await probeMedia(ev.filePath);
      if (p.durationSec > 0) clipDur = p.durationSec;
    } catch {
      // use safe default
    }
    const maxDur =
      ev.type !== "none" ? SFX_MAX_DURATION_SEC[ev.type] : 0.5;
    const useDur = Math.min(clipDur, maxDur);
    const fadeDur = Math.min(0.14, useDur * 0.35);
    const fadeStart = Math.max(0, useDur - fadeDur);

    const label = `sfx_${i}`;
    filterParts.push(
      `[${idx}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,atrim=0:${useDur.toFixed(3)},afade=t=out:st=${fadeStart.toFixed(3)}:d=${fadeDur.toFixed(3)},volume=${gainDb}dB,adelay=${delayMs}|${delayMs},apad=whole_dur=${opts.durationSec.toFixed(3)},atrim=0:${opts.durationSec.toFixed(3)}[${label}]`
    );
    sfxLabels.push(`[${label}]`);
  }

  const mixInputs: string[] = [];

  if (hasBgm && bgmIdx !== -1) {
    filterParts.push(`[v_norm]asplit=2[v_main][v_sc]`);
    const bgmBaseDb = Math.min(-10, opts.bgmDuckDb + 6);
    const fadeOutStart = Math.max(0, opts.durationSec - 1.2);
    filterParts.push(
      `[${bgmIdx}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,atrim=0:${opts.durationSec.toFixed(3)},asetpts=PTS-STARTPTS,volume=${bgmBaseDb}dB,afade=t=in:st=0:d=0.4,afade=t=out:st=${fadeOutStart.toFixed(3)}:d=1.2[bgm_prep]`
    );
    filterParts.push(
      `[bgm_prep][v_sc]sidechaincompress=threshold=0.025:ratio=6:attack=25:release=320:makeup=1[bgm_ducked]`
    );
    mixInputs.push("[v_main]", "[bgm_ducked]");
  } else {
    mixInputs.push("[v_norm]");
  }

  if (sfxLabels.length > 0) {
    filterParts.push(
      `${sfxLabels.join("")}amix=inputs=${sfxLabels.length}:duration=longest:dropout_transition=0:normalize=0[sfx_bus]`
    );
    mixInputs.push("[sfx_bus]");
  }

  const masterFadeStart = Math.max(0, opts.durationSec - 0.18);
  if (mixInputs.length === 1) {
    filterParts.push(
      `${mixInputs[0]}alimiter=limit=0.89:level=disabled,afade=t=out:st=${masterFadeStart.toFixed(3)}:d=0.18[master]`
    );
  } else {
    filterParts.push(
      `${mixInputs.join("")}amix=inputs=${mixInputs.length}:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.89:level=disabled,afade=t=out:st=${masterFadeStart.toFixed(3)}:d=0.18[master]`
    );
  }

  await runFfmpeg([
    ...inputs,
    "-filter_complex",
    filterParts.join(";"),
    "-map",
    "[master]",
    "-t",
    opts.durationSec.toFixed(3),
    "-ar",
    "48000",
    "-ac",
    "2",
    "-c:a",
    "aac",
    "-b:a",
    "256k",
    opts.outputPath,
  ]);

  return opts.outputPath;
}
