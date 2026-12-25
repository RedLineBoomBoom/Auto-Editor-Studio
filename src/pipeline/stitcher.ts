import path from "node:path";
import { ensureDir, getAppConfig } from "../utils/config.js";
import { detectVideoEncoder, probeMedia, runFfmpeg } from "../utils/ffmpeg.js";

export interface StitchedSourceRange {
  index: number;
  fileName: string;
  filePath: string;
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface StitchResult {
  stitchedVideoPath: string;
  totalDurationSec: number;
  sourceRanges: StitchedSourceRange[];
}

/**
 * Normalize and seamlessly stitch multiple raw video footages into one unified master clip:
 * - Normalizes differing resolutions, aspect ratios, frame rates (30fps), and audio sample rates (48kHz stereo)
 * - Uses smooth audio crossfades (and subtle visual fade when short clips are woven together)
 *   so there are ZERO audio clicks, black flashes, or jarring jumps at boundaries
 * - Records exact per-footage [startSec, endSec] boundaries so the AI Highlight Planner
 *   never accidentally cuts across a raw footage boundary mid-highlight!
 */
export async function stitchRawFootages(opts: {
  rawVideoPaths: string[];
  workDir: string;
  onLog?: (msg: string) => void;
}): Promise<StitchResult> {
  if (opts.rawVideoPaths.length === 0) {
    throw new Error("Tidak ada footage mentah untuk digabungkan.");
  }

  if (opts.rawVideoPaths.length === 1) {
    const p = await probeMedia(opts.rawVideoPaths[0]);
    return {
      stitchedVideoPath: opts.rawVideoPaths[0],
      totalDurationSec: Number(p.durationSec.toFixed(3)),
      sourceRanges: [
        {
          index: 1,
          fileName: path.basename(opts.rawVideoPaths[0]),
          filePath: opts.rawVideoPaths[0],
          startSec: 0,
          endSec: Number(p.durationSec.toFixed(3)),
          durationSec: Number(p.durationSec.toFixed(3)),
        },
      ],
    };
  }

  ensureDir(opts.workDir);
  const probes = await Promise.all(
    opts.rawVideoPaths.map(async (fp) => ({
      filePath: fp,
      fileName: path.basename(fp),
      probe: await probeMedia(fp),
    }))
  );

  // Pick unified target dimensions matching majority orientation (16:9 -> 1920x1080, 9:16 -> 1080x1920)
  const verticalCount = probes.filter((p) => p.probe.height > p.probe.width).length;
  const isVertical = verticalCount > probes.length / 2;
  const targetW = isVertical ? 1080 : 1920;
  const targetH = isVertical ? 1920 : 1080;

  // Use a subtle 0.20s smooth crossfade when short clips are being woven into 1 story
  const avgDuration =
    probes.reduce((sum, p) => sum + p.probe.durationSec, 0) / probes.length;
  const useVisualCrossfade = avgDuration <= 75;
  const xfadeSec = useVisualCrossfade ? 0.22 : 0;
  const afadeSec = useVisualCrossfade ? 0.22 : 0.06;

  opts.onLog?.(
    `Menyamakan format ${probes.length} footage mentah (${targetW}×${targetH} 30fps, audio 48kHz stereo)${useVisualCrossfade ? " dengan smooth crossfade antar klip" : ""}...`
  );

  const inputs: string[] = [];
  const filterParts: string[] = [];

  probes.forEach((item, idx) => {
    inputs.push("-i", item.filePath);

    // Scale + cover-crop cleanly to unified targetW x targetH at 30fps with consistent SAR & timestamps
    filterParts.push(
      `[${idx}:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH},fps=30,setsar=1,format=yuv420p,setpts=PTS-STARTPTS[v${idx}]`
    );

    if (item.probe.hasAudio) {
      filterParts.push(
        `[${idx}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,asetpts=PTS-STARTPTS[a${idx}]`
      );
    } else {
      filterParts.push(
        `anullsrc=r=48000:cl=stereo,atrim=0:${item.probe.durationSec.toFixed(3)},asetpts=PTS-STARTPTS[a${idx}]`
      );
    }
  });

  // Track exact boundaries of every source footage inside the stitched master
  const sourceRanges: StitchedSourceRange[] = [];
  let cursor = 0;

  if (useVisualCrossfade) {
    // Chain smooth xfade + acrossfade between every consecutive clip
    let prevV = "v0";
    let prevA = "a0";
    let runningDur = probes[0].probe.durationSec;

    sourceRanges.push({
      index: 1,
      fileName: probes[0].fileName,
      filePath: probes[0].filePath,
      startSec: 0,
      endSec: Number(runningDur.toFixed(3)),
      durationSec: Number(runningDur.toFixed(3)),
    });

    for (let i = 1; i < probes.length; i++) {
      const nextDur = probes[i].probe.durationSec;
      const safeFade = Math.min(xfadeSec, runningDur * 0.25, nextDur * 0.25);
      const offset = Math.max(0, runningDur - safeFade);
      const outV = i === probes.length - 1 ? "vout" : `vx${i}`;
      const outA = i === probes.length - 1 ? "aout" : `ax${i}`;

      filterParts.push(
        `[${prevV}][v${i}]xfade=transition=fade:duration=${safeFade.toFixed(3)}:offset=${offset.toFixed(3)}[${outV}]`
      );
      filterParts.push(
        `[${prevA}][a${i}]acrossfade=d=${safeFade.toFixed(3)}:c1=tri:c2=tri[${outA}]`
      );

      const newStart = Number(offset.toFixed(3));
      runningDur = offset + nextDur;
      sourceRanges.push({
        index: i + 1,
        fileName: probes[i].fileName,
        filePath: probes[i].filePath,
        startSec: newStart,
        endSec: Number(runningDur.toFixed(3)),
        durationSec: Number(nextDur.toFixed(3)),
      });

      prevV = outV;
      prevA = outA;
    }
    cursor = runningDur;
  } else {
    // Long multi-part footages: clean frame-exact video concat + micro audio crossfade (zero clicks)
    const vConcat = probes.map((_, i) => `[v${i}]`).join("");
    filterParts.push(`${vConcat}concat=n=${probes.length}:v=1:a=0[vout]`);

    let prevA = "a0";
    for (let i = 1; i < probes.length; i++) {
      const outA = i === probes.length - 1 ? "aout" : `ax${i}`;
      filterParts.push(
        `[${prevA}][a${i}]acrossfade=d=${afadeSec.toFixed(3)}:c1=tri:c2=tri[${outA}]`
      );
      prevA = outA;
    }

    for (let i = 0; i < probes.length; i++) {
      const d = probes[i].probe.durationSec;
      sourceRanges.push({
        index: i + 1,
        fileName: probes[i].fileName,
        filePath: probes[i].filePath,
        startSec: Number(cursor.toFixed(3)),
        endSec: Number((cursor + d).toFixed(3)),
        durationSec: Number(d.toFixed(3)),
      });
      cursor += d;
    }
  }

  const outPath = path.join(opts.workDir, "stitched_master.mp4");
  const cfg = getAppConfig();
  const encoder = await detectVideoEncoder(cfg.ffmpegEncoder);

  await runFfmpeg([
    ...inputs,
    "-filter_complex",
    filterParts.join(";"),
    "-map",
    "[vout]",
    "-map",
    "[aout]",
    "-r",
    "30",
    "-c:v",
    encoder.codec,
    ...encoder.extraArgs,
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "256k",
    "-movflags",
    "+faststart",
    outPath,
  ]);

  const finalProbe = await probeMedia(outPath);
  return {
    stitchedVideoPath: outPath,
    totalDurationSec: Number(finalProbe.durationSec.toFixed(3)),
    sourceRanges,
  };
}
