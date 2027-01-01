import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import type { BrandKit } from "../schema/brand.js";
import {
  DEFAULT_EXPORT_OPTIONS,
  buildFfmpegExportArgs,
  type ExportOptions,
} from "../schema/export.js";
import type { TimelineEDL } from "../schema/timeline.js";
import { ROOT_DIR, ensureDir } from "../utils/config.js";
import { runFfmpeg } from "../utils/ffmpeg.js";
import { getHardwareProfile } from "../utils/system.js";
import { mixFinalAudio, resolveBgmFile } from "./audio.js";

const MIME_MAP: Record<string, string> = {
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};

interface LocalMediaServer {
  baseUrl: string;
  registerFile: (absPath: string) => string;
  close: () => Promise<void>;
}

/**
 * Lightweight Range-aware localhost media server so Chromium/Remotion can seek
 * local MP4/PNG/WAV files reliably on Windows without file:// CORS/seek issues.
 */
export async function startLocalMediaServer(): Promise<LocalMediaServer> {
  const fileMap = new Map<string, string>();
  let counter = 0;

  const server = http.createServer((req, res) => {
    const urlPath = (req.url ?? "/").split("?")[0];
    const absPath = fileMap.get(urlPath);
    if (!absPath || !fs.existsSync(absPath)) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    const stat = fs.statSync(absPath);
    const ext = path.extname(absPath).toLowerCase();
    const contentType = MIME_MAP[ext] ?? "application/octet-stream";
    const range = req.headers.range;

    if (range) {
      const match = range.match(/bytes=(\d*)-(\d*)/);
      const start = match && match[1] ? parseInt(match[1], 10) : 0;
      const end =
        match && match[2] ? Math.min(parseInt(match[2], 10), stat.size - 1) : stat.size - 1;
      const chunkSize = end - start + 1;

      res.writeHead(206, {
        "Content-Range": `bytes ${start}-${end}/${stat.size}`,
        "Accept-Ranges": "bytes",
        "Content-Length": chunkSize,
        "Content-Type": contentType,
        "Access-Control-Allow-Origin": "*",
      });
      fs.createReadStream(absPath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        "Content-Length": stat.size,
        "Content-Type": contentType,
        "Accept-Ranges": "bytes",
        "Access-Control-Allow-Origin": "*",
      });
      fs.createReadStream(absPath).pipe(res);
    }
  });

  server.keepAliveTimeout = 1000;

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });

  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    registerFile(absPath: string) {
      if (/^https?:\/\//i.test(absPath)) return absPath;
      const resolved = path.resolve(absPath);
      for (const [k, v] of fileMap.entries()) {
        if (v === resolved) return `${baseUrl}${k}`;
      }
      const ext = path.extname(resolved);
      const key = `/media_${++counter}${ext}`;
      fileMap.set(key, resolved);
      return `${baseUrl}${key}`;
    },
    close() {
      return new Promise<void>((resolve) => {
        const timer = setTimeout(() => resolve(), 1500);
        if (typeof server.closeAllConnections === "function") {
          server.closeAllConnections();
        }
        server.close(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    },
  };
}

function rewriteTimelineMediaUrls(
  timeline: TimelineEDL,
  server: LocalMediaServer
): TimelineEDL {
  return {
    ...timeline,
    source: {
      ...timeline.source,
      talkingHeadUrl: timeline.source.talkingHeadUrl
        ? server.registerFile(timeline.source.talkingHeadUrl)
        : "",
      subjectForegroundUrl:
        timeline.source.subjectForegroundUrl &&
        fs.existsSync(timeline.source.subjectForegroundUrl)
          ? server.registerFile(timeline.source.subjectForegroundUrl)
          : undefined,
      audioMasterUrl: timeline.source.audioMasterUrl
        ? server.registerFile(timeline.source.audioMasterUrl)
        : undefined,
    },
    scenes: timeline.scenes.map((s) => ({
      ...s,
      brollPath: s.brollPath ? server.registerFile(s.brollPath) : undefined,
    })),
    graphics: timeline.graphics.map((g) => {
      if (g.type === "floating-insight" && g.imagePath) {
        return { ...g, imagePath: server.registerFile(g.imagePath) };
      }
      return g;
    }),
    watermark: timeline.watermark
      ? {
          ...timeline.watermark,
          imagePath: timeline.watermark.imagePath
            ? server.registerFile(timeline.watermark.imagePath)
            : undefined,
        }
      : undefined,
  };
}

let cachedBundleLocation: string | null = null;
let bundleInFlight: Promise<string> | null = null;

/**
 * `@remotion/renderer` scans `bundle.js` for the LAST `//# sourceMappingURL=...`
 * comment and synchronously calls `fs.readFileSync(path.join(bundleDir, sm))`.
 * If `devtool: false` or a stripped release bundle omits `.map` files while a
 * dependency (e.g. `lucide-react`'s `zap.js`) still contains `//# sourceMappingURL=zap.js.map`,
 * Remotion throws a synchronous ENOENT crash before rendering even starts.
 *
 * This sanitizer removes any `sourceMappingURL` directive whose target `.map` file
 * does not exist in `bundleDir`, preventing the ENOENT crash in both dev and protected builds.
 */
function sanitizeBundleSourceMapComments(bundleDir: string): void {
  const bundleJsPath = path.join(bundleDir, "bundle.js");
  if (!fs.existsSync(bundleJsPath)) return;
  try {
    const content = fs.readFileSync(bundleJsPath, "utf-8");
    const smRegex = /^[ \t]*\/\/[#@][ \t]?sourceMappingURL=([^\s'"]+)\s*$/gm;
    let needsWrite = false;
    const cleaned = content.replace(smRegex, (fullMatch, target: string) => {
      if (target.startsWith("data:")) return fullMatch;
      const resolvedMap = path.join(bundleDir, target);
      if (fs.existsSync(resolvedMap)) {
        return fullMatch;
      }
      needsWrite = true;
      return "";
    });
    if (needsWrite) {
      fs.writeFileSync(bundleJsPath, cleaned, "utf-8");
    }
  } catch {
    // Non-fatal: continue with existing bundle
  }
}

export async function getRemotionBundle(): Promise<string> {
  if (cachedBundleLocation && fs.existsSync(cachedBundleLocation)) {
    return cachedBundleLocation;
  }
  if (bundleInFlight) {
    return bundleInFlight;
  }

  bundleInFlight = (async () => {
    const prebuiltDir = path.join(ROOT_DIR, "dist", "remotion-bundle");
    const entryPoint = path.join(ROOT_DIR, "src", "remotion", "index.ts");
    const hasPrebuilt = fs.existsSync(path.join(prebuiltDir, "index.html"));
    const hasSource = fs.existsSync(entryPoint);

    // In protected/distributed releases (no src/remotion/) or when prebuilt bundle is explicitly enabled,
    // serve the pre-compiled source-map-free Remotion bundle directly.
    if (
      hasPrebuilt &&
      (!hasSource || process.env.AUTO_EDITOR_USE_PREBUILT_REMOTION === "1")
    ) {
      sanitizeBundleSourceMapComments(prebuiltDir);
      cachedBundleLocation = prebuiltDir;
      return cachedBundleLocation;
    }

    const { bundle } = await import("@remotion/bundler");
    const outDir = await bundle({
      entryPoint,
      webpackOverride: (config) => ({
        ...config,
        resolve: {
          ...config.resolve,
          extensionAlias: {
            ".js": [".ts", ".tsx", ".js"],
            ".jsx": [".tsx", ".jsx"],
          },
        },
      }),
      onProgress: () => undefined,
    });
    sanitizeBundleSourceMapComments(outDir);
    cachedBundleLocation = outDir;
    return cachedBundleLocation;
  })();

  try {
    return await bundleInFlight;
  } finally {
    bundleInFlight = null;
  }
}

/**
 * Render representative still frames (JPEG) for automated Visual QA inspection.
 */
export async function renderSampleStills(opts: {
  timeline: TimelineEDL;
  brand: BrandKit;
  timestampsSec: number[];
  outDir: string;
}): Promise<Array<{ timeSec: number; path: string }>> {
  ensureDir(opts.outDir);
  const { renderStill, selectComposition } = await import("@remotion/renderer");
  const hw = getHardwareProfile();
  const server = await startLocalMediaServer();
  try {
    const serveUrl = await getRemotionBundle();
    const mappedTimeline = rewriteTimelineMediaUrls(opts.timeline, server);
    const inputProps = {
      timeline: mappedTimeline,
      brand: opts.brand,
      playAudioInPreview: false,
    };

    const composition = await selectComposition({
      serveUrl,
      id: "EditorialReel",
      inputProps,
    });

    const outputs: Array<{ timeSec: number; path: string }> = [];
    for (let i = 0; i < opts.timestampsSec.length; i++) {
      const sec = Math.max(
        0,
        Math.min(opts.timeline.durationSec - 0.1, opts.timestampsSec[i])
      );
      const frame = Math.min(
        composition.durationInFrames - 1,
        Math.round(sec * opts.timeline.fps)
      );
      const outPath = path.join(opts.outDir, `qa_frame_${i + 1}_${sec.toFixed(1)}s.jpg`);
      await renderStill({
        composition,
        serveUrl,
        frame,
        output: outPath,
        imageFormat: "jpeg",
        jpegQuality: 84,
        offthreadVideoCacheSizeInBytes: hw.offthreadVideoCacheMb * 1024 * 1024,
        inputProps,
      });
      outputs.push({ timeSec: sec, path: outPath });
    }
    return outputs;
  } finally {
    await server.close();
  }
}

/**
 * Encode / mux rendered silent master video + mastered audio into any target container,
 * video codec, and Constant Quality (CRF).
 */
export async function exportMasterToFormat(opts: {
  silentVideoPath: string;
  masteredAudioPath: string;
  outputPath: string;
  exportOptions?: Partial<ExportOptions>;
}): Promise<string> {
  const exp: ExportOptions = {
    ...DEFAULT_EXPORT_OPTIONS,
    ...(opts.exportOptions ?? {}),
  };
  ensureDir(path.dirname(opts.outputPath));

  // Fast stream copy ONLY when format is mp4/mkv/mov + libx264 + crf === 18 (matches Remotion master)
  const canFastCopy =
    (exp.format === "mp4" || exp.format === "mkv" || exp.format === "mov") &&
    exp.codec === "libx264" &&
    exp.crf === 18;

  if (canFastCopy) {
    try {
      await runFfmpeg([
        "-i",
        opts.silentVideoPath,
        "-i",
        opts.masteredAudioPath,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c:v",
        "copy",
        "-c:a",
        "copy",
        "-shortest",
        ...(exp.format === "mp4" || exp.format === "mov"
          ? ["-movflags", "+faststart"]
          : []),
        opts.outputPath,
      ]);
      return opts.outputPath;
    } catch {
      // fall through to clean encode
    }
  }

  const { videoArgs, audioArgs, containerArgs } = buildFfmpegExportArgs(exp);
  const hw = getHardwareProfile();

  await runFfmpeg([
    "-threads",
    String(hw.ffmpegThreads),
    "-i",
    opts.silentVideoPath,
    "-i",
    opts.masteredAudioPath,
    "-map",
    "0:v:0",
    "-map",
    "1:a:0",
    ...videoArgs,
    ...audioArgs,
    "-shortest",
    ...containerArgs,
    opts.outputPath,
  ]);

  return opts.outputPath;
}

/**
 * Full render:
 * 1. Mix final voice + timed SFX + sidechain-ducked BGM (-14 LUFS)
 * 2. Render crisp 1080x1920 video frames via Remotion
 * 3. Export into requested container format (mp4/mov/mkv/webm/avi/flv/wmv), codec & CRF
 */
export async function renderFinalReel(opts: {
  timeline: TimelineEDL;
  brand: BrandKit;
  workDir: string;
  outputMp4Path: string;
  exportOptions?: Partial<ExportOptions>;
  onProgress?: (pct: number) => void;
}): Promise<string> {
  ensureDir(opts.workDir);
  const exp: ExportOptions = {
    ...DEFAULT_EXPORT_OPTIONS,
    ...(opts.exportOptions ?? {}),
  };

  // Derive actual target output path matching requested format extension
  const parsedOut = path.parse(opts.outputMp4Path);
  const finalOutputPath = path.join(parsedOut.dir, `${parsedOut.name}.${exp.format}`);
  ensureDir(path.dirname(finalOutputPath));

  // 1. Mix mastered audio track (-14 LUFS)
  const masteredAudioPath = path.join(opts.workDir, "audio_master.m4a");
  const bgmPath =
    opts.timeline.source.bgmPath ?? resolveBgmFile(opts.brand.audio.bgmMood);

  const voiceSourcePath =
    opts.timeline.source.audioMasterUrl ?? opts.timeline.source.talkingHeadUrl;

  await mixFinalAudio({
    voicePath: voiceSourcePath,
    sfxEvents: opts.timeline.sfxEvents,
    bgmPath,
    bgmDuckDb: opts.brand.audio.bgmDuckDb,
    sfxGainDb: opts.brand.audio.sfxGainDb,
    durationSec: opts.timeline.durationSec,
    outputPath: masteredAudioPath,
    variationSeed: opts.timeline.variationSeed,
  });

  // 2. Render video frames via Remotion at master quality (high enough for any target CRF)
  const silentVideoPath = path.join(opts.workDir, "video_silent.mp4");
  const remotionCrf =
    exp.codec === "libx264" && exp.crf === 18
      ? 18
      : Math.max(10, Math.min(16, exp.crf));

  const { renderMedia, selectComposition } = await import("@remotion/renderer");
  const hw = getHardwareProfile();
  const server = await startLocalMediaServer();
  try {
    const serveUrl = await getRemotionBundle();
    const mappedTimeline = rewriteTimelineMediaUrls(opts.timeline, server);
    const inputProps = {
      timeline: mappedTimeline,
      brand: opts.brand,
      playAudioInPreview: false,
    };

    const composition = await selectComposition({
      serveUrl,
      id: "EditorialReel",
      inputProps,
    });

    // Retry once on transient Windows temp-dir / stitch ENOENT errors
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await renderMedia({
          composition,
          serveUrl,
          codec: "h264",
          imageFormat: "jpeg",
          jpegQuality: 90,
          concurrency: hw.remotionConcurrency,
          offthreadVideoCacheSizeInBytes: hw.offthreadVideoCacheMb * 1024 * 1024,
          outputLocation: silentVideoPath,
          inputProps,
          muted: true,
          crf: remotionCrf,
          onProgress: ({ progress }) => {
            opts.onProgress?.(Math.round(progress * 92));
          },
        });
        break;
      } catch (renderErr) {
        const msg = renderErr instanceof Error ? renderErr.message : String(renderErr);
        const isTransientTemp =
          msg.includes("No such file or directory") ||
          msg.includes("remotion-stitch-temp-dir") ||
          msg.includes("ENOENT");
        if (attempt === 0 && isTransientTemp) {
          console.warn(`[renderer] Transient Remotion temp error, retrying once: ${msg.slice(0, 120)}`);
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }
        throw renderErr;
      }
    }
  } finally {
    await server.close();
  }

  // 3. Mux & encode into user-selected container + codec + CRF
  await exportMasterToFormat({
    silentVideoPath,
    masteredAudioPath,
    outputPath: finalOutputPath,
    exportOptions: exp,
  });

  // Also ensure a browser-playable .mp4 preview exists when user exported to non-MP4 (AVI/MOV/FLV/WMV)
  const previewMp4Path = path.join(parsedOut.dir, `${parsedOut.name}.mp4`);
  if (exp.format !== "mp4" && !fs.existsSync(previewMp4Path)) {
    await exportMasterToFormat({
      silentVideoPath,
      masteredAudioPath,
      outputPath: previewMp4Path,
      exportOptions: { format: "mp4", codec: "libx264", crf: 18 },
    });
  }

  opts.onProgress?.(100);
  return finalOutputPath;
}
