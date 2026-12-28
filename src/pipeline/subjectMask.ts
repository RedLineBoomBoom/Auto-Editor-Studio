import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { ROOT_DIR, ensureDir } from "../utils/config.js";
import { probeMedia, runFfmpeg } from "../utils/ffmpeg.js";

const require = createRequire(import.meta.url);

const RVM_MODEL_URL =
  "https://github.com/PeterL1n/RobustVideoMatting/releases/download/v1.0.0/rvm_mobilenetv3_fp32.onnx";
const RVM_MODEL_FILENAME = "rvm_mobilenetv3_fp32.onnx";

interface OrtModule {
  InferenceSession: {
    create: (
      modelPath: string,
      options?: Record<string, unknown>
    ) => Promise<{
      run: (feeds: Record<string, unknown>) => Promise<Record<string, { data: Float32Array; dims: number[] }>>;
      release?: () => Promise<void>;
    }>;
  };
  Tensor: new (type: string, data: Float32Array, dims: number[]) => unknown;
}

function loadOnnxRuntime(): OrtModule | null {
  const candidates = [
    path.join(ROOT_DIR, "tools", "matting", "node_modules", "onnxruntime-node"),
    path.join(ROOT_DIR, "node_modules", "onnxruntime-node"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      try {
        return require(c) as OrtModule;
      } catch {
        // try next
      }
    }
  }
  return null;
}

export async function ensureRvmModelPath(
  onLog?: (msg: string) => void
): Promise<string> {
  const modelsDir = ensureDir(path.join(ROOT_DIR, "tools", "models"));
  const modelPath = path.join(modelsDir, RVM_MODEL_FILENAME);
  if (fs.existsSync(modelPath) && fs.statSync(modelPath).size > 10_000_000) {
    return modelPath;
  }
  onLog?.("Mengunduh model AI Subject Masking (RVM MobileNetV3 ~14 MB)...");
  const tmpPath = `${modelPath}.tmp`;
  const resp = await fetch(RVM_MODEL_URL, { redirect: "follow" });
  if (!resp.ok) {
    throw new Error(`Gagal mengunduh model RVM (${resp.status})`);
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  fs.writeFileSync(tmpPath, buf);
  fs.renameSync(tmpPath, modelPath);
  onLog?.("Model AI Subject Masking siap digunakan secara lokal.");
  return modelPath;
}

export function isSubjectMattingAvailable(): boolean {
  return loadOnnxRuntime() !== null;
}

/**
 * Generate a temporally smooth transparent foreground-person video (VP9 Alpha WebM, yuva420p)
 * using Robust Video Matting (RVM ONNX) so kinetic typography & motion graphics can render
 * genuinely BEHIND the speaker's head and shoulders ("Text Behind Subject").
 */
export async function generateSubjectForegroundVideo(opts: {
  inputVideoPath: string;
  outputWebmPath: string;
  fps?: number;
  maxOutputHeight?: number;
  onProgress?: (pct: number, detail?: string) => void;
  onLog?: (msg: string) => void;
}): Promise<string> {
  const ort = loadOnnxRuntime();
  if (!ort) {
    throw new Error(
      "onnxruntime-node tidak ditemukan di tools/matting. Fitur AI Text Behind Subject dilewati."
    );
  }

  const modelPath = await ensureRvmModelPath(opts.onLog);
  const probe = await probeMedia(opts.inputVideoPath);
  const fps = opts.fps ?? 30;
  const totalFramesEst = Math.max(1, Math.round(probe.durationSec * fps));

  // Keep RVM inference fast & sharp (long side ~448px, divisible by 16)
  const srcW = Math.max(16, probe.width || 1080);
  const srcH = Math.max(16, probe.height || 1920);
  const longSide = 448;
  const scaleRatio = longSide / Math.max(srcW, srcH);
  const inferW = Math.max(64, Math.round((srcW * scaleRatio) / 16) * 16);
  const inferH = Math.max(64, Math.round((srcH * scaleRatio) / 16) * 16);
  const downsampleRatio = Math.max(0.25, Math.min(1.0, 256 / Math.max(inferW, inferH)));

  // Output alpha WebM resolution (up to 1080p vertical or 720p landscape for crisp hair edges + fast VP9 encode)
  const maxOutH = opts.maxOutputHeight ?? (srcH > srcW ? 1280 : 720);
  const outScale = Math.min(1, maxOutH / Math.max(srcH, 1));
  const outW = Math.max(64, Math.round((srcW * outScale) / 2) * 2);
  const outH = Math.max(64, Math.round((srcH * outScale) / 2) * 2);

  opts.onLog?.(
    `Memproses AI Subject Masking (${inferW}x${inferH} RVM -> ${outW}x${outH} VP9 Alpha, ~${totalFramesEst} frame)...`
  );

  // Create ONNX session (try CPU with tuned threads; DirectML sometimes rejects dynamic recurrent [1,1,1,1] shapes)
  const cpuThreads = Math.max(2, Math.min(8, Math.floor(os.cpus().length * 0.75)));
  let session: Awaited<ReturnType<OrtModule["InferenceSession"]["create"]>>;
  let backendUsed = "cpu";
  try {
    session = await ort.InferenceSession.create(modelPath, {
      executionProviders: ["cpu"],
      intraOpNumThreads: cpuThreads,
      interOpNumThreads: 1,
      graphOptimizationLevel: "all",
    });
  } catch (err) {
    throw new Error(
      `Gagal inisialisasi ONNX Runtime RVM: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  const workDir = path.dirname(opts.outputWebmPath);
  ensureDir(workDir);
  const matteMp4Path = path.join(workDir, `subject_matte_${Date.now()}.mp4`);
  const ffmpeg = "ffmpeg";

  const frameBytesRgb = inferW * inferH * 3;
  const pixelCount = inferW * inferH;
  const chwBuf = new Float32Array(3 * pixelCount);
  const alphaOut = Buffer.allocUnsafe(pixelCount);

  let r1: unknown = new ort.Tensor("float32", new Float32Array([0]), [1, 1, 1, 1]);
  let r2: unknown = new ort.Tensor("float32", new Float32Array([0]), [1, 1, 1, 1]);
  let r3: unknown = new ort.Tensor("float32", new Float32Array([0]), [1, 1, 1, 1]);
  let r4: unknown = new ort.Tensor("float32", new Float32Array([0]), [1, 1, 1, 1]);
  const dsTensor = new ort.Tensor(
    "float32",
    new Float32Array([downsampleRatio]),
    [1]
  );

  try {
    // Pass 1: Decode RGB frames -> Run RVM -> Encode clean grayscale alpha matte MP4
    await new Promise<void>((resolve, reject) => {
      const dec = spawn(
        ffmpeg,
        [
          "-hide_banner",
          "-loglevel",
          "error",
          "-i",
          opts.inputVideoPath,
          "-vf",
          `fps=${fps},scale=${inferW}:${inferH}:flags=bilinear`,
          "-f",
          "rawvideo",
          "-pix_fmt",
          "rgb24",
          "pipe:1",
        ],
        { stdio: ["ignore", "pipe", "pipe"], windowsHide: true }
      );

      const enc = spawn(
        ffmpeg,
        [
          "-y",
          "-hide_banner",
          "-loglevel",
          "error",
          "-f",
          "rawvideo",
          "-pix_fmt",
          "gray",
          "-s",
          `${inferW}x${inferH}`,
          "-r",
          String(fps),
          "-i",
          "pipe:0",
          "-c:v",
          "libx264",
          "-preset",
          "ultrafast",
          "-crf",
          "14",
          "-pix_fmt",
          "yuv420p",
          matteMp4Path,
        ],
        { stdio: ["pipe", "ignore", "pipe"], windowsHide: true }
      );

      let encErr = "";
      let decErr = "";
      dec.stderr.on("data", (d: Buffer) => {
        decErr += d.toString();
      });
      enc.stderr.on("data", (d: Buffer) => {
        encErr += d.toString();
      });

      let failed = false;
      const fail = (err: Error) => {
        if (failed) return;
        failed = true;
        try {
          dec.kill();
        } catch {}
        try {
          enc.kill();
        } catch {}
        reject(err);
      };

      dec.on("error", fail);
      enc.on("error", fail);

      const encClosed = new Promise<void>((resEnc, rejEnc) => {
        enc.on("close", (code) => {
          if (code === 0) resEnc();
          else rejEnc(new Error(`FFmpeg matte encode failed (${code}): ${encErr}`));
        });
      });

      let pendingChunks: Buffer[] = [];
      let pendingLen = 0;
      let frameIdx = 0;
      let decEnded = false;
      let processing = false;

      const drainQueue = async () => {
        if (processing || failed) return;
        processing = true;
        try {
          while (pendingLen >= frameBytesRgb && !failed) {
            const combined =
              pendingChunks.length === 1
                ? pendingChunks[0]
                : Buffer.concat(pendingChunks, pendingLen);
            const frameBuf = combined.subarray(0, frameBytesRgb);
            const rest = combined.subarray(frameBytesRgb);
            pendingChunks = rest.length > 0 ? [Buffer.from(rest)] : [];
            pendingLen = rest.length;

            // Convert interleaved RGB24 [0..255] -> planar NCHW float32 [0..1]
            const planeG = pixelCount;
            const planeB = pixelCount * 2;
            const inv255 = 1 / 255;
            for (let i = 0, j = 0; i < pixelCount; i++, j += 3) {
              chwBuf[i] = frameBuf[j] * inv255;
              chwBuf[planeG + i] = frameBuf[j + 1] * inv255;
              chwBuf[planeB + i] = frameBuf[j + 2] * inv255;
            }

            const srcTensor = new ort.Tensor("float32", chwBuf, [
              1,
              3,
              inferH,
              inferW,
            ]);
            const out = await session.run({
              src: srcTensor,
              r1i: r1,
              r2i: r2,
              r3i: r3,
              r4i: r4,
              downsample_ratio: dsTensor,
            });

            r1 = out.r1o;
            r2 = out.r2o;
            r3 = out.r3o;
            r4 = out.r4o;

            const phaData = out.pha.data;
            for (let i = 0; i < pixelCount; i++) {
              const v = phaData[i];
              // Clean halo suppression while preserving soft hair feathering
              if (v <= 0.08) {
                alphaOut[i] = 0;
              } else if (v >= 0.92) {
                alphaOut[i] = 255;
              } else {
                alphaOut[i] = Math.round(((v - 0.08) / 0.84) * 255);
              }
            }

            if (!enc.stdin.write(Buffer.from(alphaOut))) {
              await new Promise<void>((r) => enc.stdin.once("drain", r));
            }

            frameIdx++;
            if (frameIdx % 15 === 0 || frameIdx === 1) {
              const pct = Math.min(72, Math.round((frameIdx / totalFramesEst) * 72));
              opts.onProgress?.(
                pct,
                `AI Subject Mask (${backendUsed.toUpperCase()}): frame ${frameIdx}/${totalFramesEst}`
              );
            }
          }

          if (!failed && pendingLen < frameBytesRgb * 4) {
            dec.stdout.resume();
          }

          if (decEnded && pendingLen < frameBytesRgb && !failed) {
            enc.stdin.end();
            await encClosed;
            resolve();
          }
        } catch (err) {
          fail(err instanceof Error ? err : new Error(String(err)));
        } finally {
          processing = false;
        }
      };

      dec.stdout.on("data", (chunk: Buffer) => {
        if (failed) return;
        pendingChunks.push(chunk);
        pendingLen += chunk.length;
        if (pendingLen >= frameBytesRgb * 6) {
          dec.stdout.pause();
        }
        void drainQueue();
      });

      dec.on("close", (code) => {
        if (code !== 0 && !failed) {
          fail(new Error(`FFmpeg decode failed (${code}): ${decErr}`));
          return;
        }
        decEnded = true;
        void drainQueue();
      });
    });

    opts.onProgress?.(78, "Menggabungkan alpha matte ke VP9 transparan...");

    // Pass 2: Merge original high-res video with feathered alpha matte into transparent VP9 WebM
    const tmpWebm = `${opts.outputWebmPath}.tmp.webm`;
    await runFfmpeg([
      "-y",
      "-i",
      opts.inputVideoPath,
      "-i",
      matteMp4Path,
      "-filter_complex",
      `[0:v]fps=${fps},scale=${outW}:${outH}:flags=lanczos,format=rgba[fg];[1:v]fps=${fps},scale=${outW}:${outH}:flags=lanczos,gblur=sigma=0.85,format=gray[a];[fg][a]alphamerge,format=yuva420p[out]`,
      "-map",
      "[out]",
      "-an",
      "-c:v",
      "libvpx-vp9",
      "-pix_fmt",
      "yuva420p",
      "-deadline",
      "realtime",
      "-cpu-used",
      "6",
      "-b:v",
      "0",
      "-crf",
      "30",
      "-row-mt",
      "1",
      "-threads",
      String(cpuThreads),
      tmpWebm,
    ]);

    if (fs.existsSync(opts.outputWebmPath)) {
      fs.rmSync(opts.outputWebmPath, { force: true });
    }
    fs.renameSync(tmpWebm, opts.outputWebmPath);
    opts.onProgress?.(100, "AI Subject Mask selesai!");
    opts.onLog?.(
      `AI Subject Mask siap: ${path.basename(opts.outputWebmPath)} (${(
        fs.statSync(opts.outputWebmPath).size /
        (1024 * 1024)
      ).toFixed(2)} MB)`
    );
    return opts.outputWebmPath;
  } finally {
    try {
      await session.release?.();
    } catch {}
    try {
      if (fs.existsSync(matteMp4Path)) fs.rmSync(matteMp4Path, { force: true });
    } catch {}
  }
}
