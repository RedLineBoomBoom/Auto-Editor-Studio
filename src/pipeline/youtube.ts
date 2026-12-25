import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ROOT_DIR, ensureDir } from "../utils/config.js";

export interface YouTubeVideoInfo {
  id: string;
  url: string;
  title: string;
  channel: string;
  durationSec: number;
  thumbnailUrl: string;
}

const TOOLS_DIR = path.join(ROOT_DIR, "tools");
const BUNDLED_YTDLP = path.join(
  TOOLS_DIR,
  process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp"
);

/**
 * Validate standard YouTube watch, Shorts, Live, or youtu.be URLs.
 */
export function isValidYouTubeUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "youtu.be") {
      return u.pathname.length > 1;
    }
    if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com"
    ) {
      if (u.pathname === "/watch" && u.searchParams.has("v")) return true;
      if (/^\/(shorts|live|embed)\/[a-zA-Z0-9_-]+/.test(u.pathname)) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Extract video ID for clean fallback project slugs.
 */
export function extractYouTubeId(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "youtu.be") {
      return u.pathname.replace(/^\//, "").split("/")[0] || null;
    }
    const v = u.searchParams.get("v");
    if (v) return v;
    const m = u.pathname.match(/^\/(?:shorts|live|embed)\/([a-zA-Z0-9_-]+)/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

async function checkBinaryRunnable(bin: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(bin, ["--version"], {
      windowsHide: true,
      stdio: "ignore",
    });
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });
}

/**
 * Locate bundled tools/yt-dlp.exe, or system yt-dlp on PATH, or automatically download
 * the official standalone binary once into tools/ so zero manual setup is required.
 */
export async function ensureYtDlpBinary(
  onLog?: (msg: string) => void
): Promise<string> {
  if (fs.existsSync(BUNDLED_YTDLP)) {
    return BUNDLED_YTDLP;
  }
  const sysBin = process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp";
  if (await checkBinaryRunnable(sysBin)) {
    return sysBin;
  }

  // Auto-download official yt-dlp binary for public zero-config UX
  ensureDir(TOOLS_DIR);
  const downloadUrl =
    process.platform === "win32"
      ? "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe"
      : "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp";
  onLog?.("Mengunduh engine yt-dlp resmi (hanya sekali saat pertama kali dipakai)...");
  const res = await fetch(downloadUrl, { redirect: "follow" });
  if (!res.ok) {
    throw new Error(`Gagal mengunduh yt-dlp (${res.status}).`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const tmpPath = `${BUNDLED_YTDLP}.tmp`;
  fs.writeFileSync(tmpPath, buf);
  if (process.platform !== "win32") {
    fs.chmodSync(tmpPath, 0o755);
  }
  fs.renameSync(tmpPath, BUNDLED_YTDLP);
  return BUNDLED_YTDLP;
}

/**
 * Fetch metadata (title, channel, duration, thumbnail) from a YouTube URL without downloading video.
 */
export async function fetchYouTubeInfo(
  rawUrl: string
): Promise<YouTubeVideoInfo> {
  const url = rawUrl.trim();
  if (!isValidYouTubeUrl(url)) {
    throw new Error(
      "Link YouTube tidak valid. Contoh: https://www.youtube.com/watch?v=... atau https://youtu.be/..."
    );
  }
  const ytdlp = await ensureYtDlpBinary();

  const jsonText = await new Promise<string>((resolve, reject) => {
    const child = spawn(
      ytdlp,
      [
        "--dump-single-json",
        "--no-playlist",
        "--no-warnings",
        "--skip-download",
        url,
      ],
      { windowsHide: true }
    );
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => {
      out += d.toString("utf8");
    });
    child.stderr.on("data", (d) => {
      err += d.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0 && out.trim()) {
        resolve(out.trim());
      } else {
        reject(
          new Error(
            (err || out || "Gagal membaca info video YouTube.").trim().slice(0, 300)
          )
        );
      }
    });
  });

  const data = JSON.parse(jsonText) as Record<string, unknown>;
  const id = String(data.id ?? extractYouTubeId(url) ?? "youtube");
  const title = String(data.title ?? `YouTube ${id}`);
  const channel = String(data.uploader ?? data.channel ?? "YouTube");
  const durationSec = Number(data.duration ?? 0);
  const thumbnailUrl = String(
    data.thumbnail ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
  );

  return {
    id,
    url,
    title,
    channel,
    durationSec: Number.isFinite(durationSec) ? durationSec : 0,
    thumbnailUrl,
  };
}

function formatYtSectionSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

/**
 * Download a YouTube video cleanly as MP4 (H.264/AAC preferred for fast Remotion & FFmpeg compatibility)
 * with live progress callbacks and optional fast section download (*start-end).
 */
export async function downloadYouTubeVideo(opts: {
  url: string;
  outputPath: string;
  maxHeight?: number;
  sectionStartSec?: number | null;
  sectionEndSec?: number | null;
  onProgress?: (pct: number, detail: string) => void;
  onLog?: (msg: string) => void;
}): Promise<string> {
  const url = opts.url.trim();
  if (!isValidYouTubeUrl(url)) {
    throw new Error(`Link YouTube tidak valid: ${url}`);
  }

  ensureDir(path.dirname(opts.outputPath));
  if (fs.existsSync(opts.outputPath)) {
    fs.rmSync(opts.outputPath, { force: true });
  }

  const ytdlp = await ensureYtDlpBinary(opts.onLog);
  const maxH = opts.maxHeight === 720 ? 720 : 1080;

  // Prefer AVC/H.264 MP4 + M4A so FFmpeg/Remotion decode super fast & reliably without AV1 slowdowns
  const formatSelector =
    `bestvideo[height<=${maxH}][vcodec^=avc1]+bestaudio[ext=m4a]/` +
    `bestvideo[height<=${maxH}][ext=mp4]+bestaudio[ext=m4a]/` +
    `bestvideo[height<=${maxH}]+bestaudio/best[height<=${maxH}]/best`;

  const args: string[] = [
    "--no-playlist",
    "--no-warnings",
    "--newline",
    "--progress",
    "-f",
    formatSelector,
    "--merge-output-format",
    "mp4",
    "-o",
    opts.outputPath,
  ];

  // Fast partial download when user explicitly gave manual start/end timecodes!
  const hasSection =
    opts.sectionStartSec != null &&
    opts.sectionEndSec != null &&
    opts.sectionEndSec > opts.sectionStartSec + 2;
  if (hasSection) {
    const startStr = formatYtSectionSec(opts.sectionStartSec!);
    const endStr = formatYtSectionSec(opts.sectionEndSec!);
    args.push("--download-sections", `*${startStr}-${endStr}`);
    args.push("--force-keyframes-at-cuts");
    opts.onLog?.(
      `Mode hemat waktu: mengunduh langsung potongan YouTube ${startStr} – ${endStr}...`
    );
  }

  args.push(url);

  await new Promise<void>((resolve, reject) => {
    const child = spawn(ytdlp, args, { windowsHide: true });
    let lastErr = "";
    let lastPct = -1;

    const handleLine = (line: string) => {
      const m = line.match(/\[download\]\s+(\d+(?:\.\d+)?)%(.*)/);
      if (m) {
        const pct = Math.min(99, Math.round(parseFloat(m[1])));
        if (pct !== lastPct) {
          lastPct = pct;
          opts.onProgress?.(pct, m[2]?.trim() || "");
        }
      } else if (line.includes("[Merger]") || line.includes("Merging formats")) {
        opts.onProgress?.(98, "Menggabungkan video & audio MP4...");
      }
    };

    let outBuf = "";
    child.stdout.on("data", (d) => {
      outBuf += d.toString("utf8");
      const lines = outBuf.split(/\r?\n/);
      outBuf = lines.pop() ?? "";
      for (const l of lines) handleLine(l);
    });

    child.stderr.on("data", (d) => {
      const text = d.toString("utf8");
      lastErr += text;
      for (const l of text.split(/\r?\n/)) handleLine(l);
    });

    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0 && fs.existsSync(opts.outputPath)) {
        opts.onProgress?.(100, "Selesai diunduh");
        resolve();
      } else {
        reject(
          new Error(
            `Gagal mengunduh video YouTube (kode ${code}): ${lastErr.trim().slice(-320)}`
          )
        );
      }
    });
  });

  return opts.outputPath;
}
