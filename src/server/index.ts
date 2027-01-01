import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import multer from "multer";
import type { AutoBRollMode } from "../pipeline/autoBroll.js";
import {
  generateBuiltInMicroSfx,
  listCustomSfxForCategory,
} from "../pipeline/audio.js";
import { BrandKitSchema } from "../schema/brand.js";
import { ExportOptionsSchema } from "../schema/export.js";
import {
  ASPECT_RATIO_DIMENSIONS,
  FramingModeSchema,
  TimelineEDLSchema,
  type BatchDiversityMode,
  type EditingStyle,
  type FramingMode,
  type OutputAspectRatio,
} from "../schema/timeline.js";
import {
  ASSETS_DIR,
  DEFAULT_PROJECTS_DIR,
  PRESETS_DIR,
  ROOT_DIR,
  ensureDir,
  getAppConfig,
  getProjectsDir,
  listBrandIds,
  loadBrandKit,
} from "../utils/config.js";
import {
  findProjectPreviewMp4,
  getOutputStemFromTimeline,
  listProjectExportedFiles,
  resolveProjectPaths,
} from "../utils/projectPaths.js";
import { getHardwareProfile } from "../utils/system.js";
import { jobManager } from "./jobs.js";
import {
  activateLicenseKey,
  deactivateLicense,
  enforceTimelineEntitlements,
  getActiveEntitlements,
  getLicenseStatus,
  requireValidLicense,
  syncLicenseFromServer,
} from "./license.js";

const PORT = Number(process.env.AUTO_EDITOR_PORT ?? 4321);
const ENV_PATH = path.join(ROOT_DIR, ".env");

// Keep Remotion & FFmpeg temporary render artifacts on the workspace/output drive
// (avoids Windows C:\Temp space exhaustion or premature Temp folder cleanup).
try {
  const renderTmpDir = ensureDir(path.join(ROOT_DIR, ".remotion-tmp"));
  process.env.TEMP = renderTmpDir;
  process.env.TMP = renderTmpDir;
} catch {
  // fall back to system TEMP if workspace is read-only
}

const SFX_CATEGORIES = [
  "soft_pop",
  "mech_tick",
  "air_whoosh",
  "counter_click",
  "subtle_riser",
  "chapter_chime",
] as const;

const BGM_MOODS = ["warm", "corporate", "calm", "minimal"] as const;

function sanitizeSlug(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 56) || `project-${Date.now()}`
  );
}

/**
 * Guarantee every new edit job gets its own unique project folder (never overwrites
 * an existing project when clipping multiple segments from the same raw video).
 */
function resolveUniqueProjectId(baseRaw: string, clipStart?: string): string {
  let base = sanitizeSlug(baseRaw);
  if (clipStart && clipStart.trim()) {
    const tcTag = clipStart
      .trim()
      .replace(/:/g, "m")
      .replace(/[^a-z0-9]+/gi, "");
    if (tcTag && !base.endsWith(`-${tcTag}`)) {
      base = `${base}-${tcTag}s`.slice(0, 62);
    }
  }

  let candidate = base;
  let counter = 2;
  const projectsDir = getProjectsDir();
  while (fs.existsSync(path.join(projectsDir, candidate))) {
    candidate = `${base}-${counter}`;
    counter++;
  }
  return candidate;
}

/**
 * Safely move an uploaded file across folders or drives (handles EXDEV when
 * user sets a custom output folder on another drive like C:\ or E:\).
 */
function moveFileSafe(srcPath: string, destPath: string) {
  try {
    fs.renameSync(srcPath, destPath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "EXDEV") {
      fs.copyFileSync(srcPath, destPath);
      fs.rmSync(srcPath, { force: true });
    } else {
      throw err;
    }
  }
}

function isInsideDir(baseDir: string, targetPath: string): boolean {
  const rel = path.relative(path.resolve(baseDir), path.resolve(targetPath));
  return !rel.startsWith("..") && !path.isAbsolute(rel);
}

function streamMediaFile(
  req: express.Request,
  res: express.Response,
  absPath: string
) {
  if (!fs.existsSync(absPath)) {
    res.status(404).json({ error: "File not found" });
    return;
  }
  const stat = fs.statSync(absPath);
  const ext = path.extname(absPath).toLowerCase();
  const mimeMap: Record<string, string> = {
    ".mp4": "video/mp4",
    ".mov": "video/quicktime",
    ".mkv": "video/x-matroska",
    ".webm": "video/webm",
    ".avi": "video/x-msvideo",
    ".flv": "video/x-flv",
    ".wmv": "video/x-ms-wmv",
    ".wav": "audio/wav",
    ".mp3": "audio/mpeg",
    ".m4a": "audio/mp4",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
  };
  const contentType = mimeMap[ext] ?? "application/octet-stream";
  const range = req.headers.range;

  if (range) {
    const match = range.match(/bytes=(\d*)-(\d*)/);
    const start = match && match[1] ? parseInt(match[1], 10) : 0;
    const end =
      match && match[2]
        ? Math.min(parseInt(match[2], 10), stat.size - 1)
        : stat.size - 1;
    res.writeHead(206, {
      "Content-Range": `bytes ${start}-${end}/${stat.size}`,
      "Accept-Ranges": "bytes",
      "Content-Length": end - start + 1,
      "Content-Type": contentType,
    });
    fs.createReadStream(absPath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, {
      "Content-Length": stat.size,
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
    });
    fs.createReadStream(absPath).pipe(res);
  }
}

function upsertEnvFile(updates: Record<string, string>) {
  const existingLines = fs.existsSync(ENV_PATH)
    ? fs.readFileSync(ENV_PATH, "utf-8").split(/\r?\n/)
    : fs.existsSync(path.join(ROOT_DIR, ".env.example"))
      ? fs.readFileSync(path.join(ROOT_DIR, ".env.example"), "utf-8").split(/\r?\n/)
      : [];

  const remaining = new Map(Object.entries(updates));
  const nextLines = existingLines.map((line) => {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=/);
    if (match && remaining.has(match[1])) {
      const key = match[1];
      const val = remaining.get(key)!;
      remaining.delete(key);
      return `${key}=${val}`;
    }
    return line;
  });

  for (const [k, v] of remaining.entries()) {
    nextLines.push(`${k}=${v}`);
  }

  fs.writeFileSync(ENV_PATH, nextLines.join("\n"));
  for (const [k, v] of Object.entries(updates)) {
    process.env[k] = v;
  }
}

const app = express();
app.use(express.json({ limit: "10mb" }));
app.use(requireValidLicense);

// Temporary upload staging directory (always local to app root; moveFileSafe handles cross-drive output dirs)
const uploadTempDir = ensureDir(path.join(DEFAULT_PROJECTS_DIR, ".uploads_tmp"));
const upload = multer({
  dest: uploadTempDir,
  limits: { fileSize: 2 * 1024 * 1024 * 1024 }, // 2 GB max raw video
});

// =========================================================================
// HEALTH, LICENSE & SETTINGS
// =========================================================================
app.get("/api/health", (_req, res) => {
  res.json({ ok: true, version: "0.5.0" });
});

app.get("/api/license/status", (_req, res) => {
  res.json(getLicenseStatus());
});

app.post("/api/license/activate", async (req, res) => {
  try {
    const body = req.body as { key?: string };
    const key = String(body?.key ?? "").trim();
    if (!key) {
      res.status(400).json({ error: "License Key tidak boleh kosong." });
      return;
    }
    const status = await activateLicenseKey(key);
    if (!status.licensed) {
      res.status(400).json({
        error: status.reason ?? "License Key tidak valid.",
        status,
      });
      return;
    }
    res.json({ ok: true, status });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.post("/api/license/sync", async (_req, res) => {
  const result = await syncLicenseFromServer();
  res.json(result);
});

app.post("/api/license/deactivate", async (_req, res) => {
  const status = await deactivateLicense();
  res.json({ ok: true, status });
});

app.get("/api/settings", (_req, res) => {
  const cfg = getAppConfig();
  const hardware = getHardwareProfile();
  res.json({
    hasGeminiKey: Boolean(cfg.geminiApiKey && !cfg.geminiApiKey.includes("your_")),
    hasGroqKey: Boolean(cfg.groqApiKey && !cfg.groqApiKey.includes("your_")),
    hasDeepgramKey: Boolean(cfg.deepgramApiKey),
    hasOpenaiKey: Boolean(cfg.openaiApiKey),
    hasPexelsKey: Boolean(cfg.pexelsApiKey),
    hasPixabayKey: Boolean(cfg.pixabayApiKey),
    sttProvider: cfg.sttProvider,
    geminiDirectorModel: cfg.geminiDirectorModel,
    geminiVisionModel: cfg.geminiVisionModel,
    geminiImageModel: cfg.geminiImageModel,
    geminiVideoModel: cfg.geminiVideoModel,
    groqSttModel: cfg.groqSttModel,
    ffmpegEncoder: cfg.ffmpegEncoder,
    perfMode: hardware.mode,
    hardware,
    outputDir: cfg.outputDir,
    defaultOutputDir: cfg.defaultOutputDir,
  });
});

app.post("/api/settings", (req, res) => {
  try {
    const body = req.body as Record<string, string | undefined>;
    const updates: Record<string, string> = {};

    const mapFields: Array<[string, string, boolean]> = [
      ["geminiApiKey", "GEMINI_API_KEY", true],
      ["groqApiKey", "GROQ_API_KEY", true],
      ["deepgramApiKey", "DEEPGRAM_API_KEY", true],
      ["openaiApiKey", "OPENAI_API_KEY", true],
      ["pexelsApiKey", "PEXELS_API_KEY", true],
      ["pixabayApiKey", "PIXABAY_API_KEY", true],
      ["sttProvider", "STT_PROVIDER", false],
      ["geminiDirectorModel", "GEMINI_DIRECTOR_MODEL", false],
      ["geminiVisionModel", "GEMINI_VISION_MODEL", false],
      ["geminiImageModel", "GEMINI_IMAGE_MODEL", false],
      ["geminiVideoModel", "GEMINI_VIDEO_MODEL", false],
      ["groqSttModel", "GROQ_STT_MODEL", false],
      ["ffmpegEncoder", "FFMPEG_ENCODER", false],
      ["perfMode", "AUTO_EDITOR_PERF_MODE", false],
    ];

    for (const [bodyKey, envKey, isSecret] of mapFields) {
      const val = body[bodyKey];
      if (typeof val === "string") {
        if (isSecret && val.trim() === "") continue; // preserve existing secret
        updates[envKey] = val.trim();
      }
    }

    if (typeof body.outputDir === "string") {
      const trimmed = body.outputDir.trim();
      if (!trimmed || path.resolve(trimmed).toLowerCase() === path.resolve(DEFAULT_PROJECTS_DIR).toLowerCase()) {
        updates.PROJECTS_DIR = "";
      } else {
        const resolved = path.resolve(trimmed);
        ensureDir(resolved);
        updates.PROJECTS_DIR = resolved;
      }
    }

    upsertEnvFile(updates);
    if (updates.PROJECTS_DIR === "") {
      delete process.env.PROJECTS_DIR;
    }
    res.json({
      ok: true,
      outputDir: getProjectsDir(),
      defaultOutputDir: DEFAULT_PROJECTS_DIR,
    });
  } catch (err) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : "Gagal menyimpan pengaturan / folder output tidak valid.",
    });
  }
});

app.post("/api/system/pick-folder", (req, res) => {
  if (process.platform !== "win32") {
    res.status(400).json({ error: "Folder picker is only supported on Windows." });
    return;
  }
  const initialRaw = String(req.body?.initialDir ?? getProjectsDir()).trim();
  const initialSafe = initialRaw.replace(/'/g, "''");
  const psScript = [
    "Add-Type -AssemblyName System.Windows.Forms",
    "$owner = New-Object System.Windows.Forms.Form",
    "$owner.TopMost = $true",
    "$owner.StartPosition = 'Manual'",
    "$owner.Location = New-Object System.Drawing.Point(-32000, -32000)",
    "$owner.Size = New-Object System.Drawing.Size(1, 1)",
    "$owner.ShowInTaskbar = $false",
    "$owner.Show()",
    "$dlg = New-Object System.Windows.Forms.FolderBrowserDialog",
    "$dlg.Description = 'Pilih Folder Output Proyek Auto Editor Studio'",
    "$dlg.ShowNewFolderButton = $true",
    `if (Test-Path -LiteralPath '${initialSafe}') { $dlg.SelectedPath = '${initialSafe}' }`,
    "$res = $dlg.ShowDialog($owner)",
    "$owner.Close()",
    "$owner.Dispose()",
    "if ($res -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Write-Output $dlg.SelectedPath }",
  ].join("; ");

  const child = spawn(
    "powershell.exe",
    ["-NoProfile", "-STA", "-Command", psScript],
    { windowsHide: true }
  );

  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (d) => {
    stdout += d.toString("utf-8");
  });
  child.stderr.on("data", (d) => {
    stderr += d.toString("utf-8");
  });
  child.on("error", (err) => {
    res.status(500).json({ error: err.message });
  });
  child.on("close", () => {
    const picked = stdout.trim();
    if (!picked && stderr.trim()) {
      res.status(500).json({ error: stderr.trim() });
      return;
    }
    res.json({ path: picked || null });
  });
});

app.post("/api/system/open-output-folder", (req, res) => {
  const custom = typeof req.body?.dir === "string" && req.body.dir.trim()
    ? path.resolve(req.body.dir.trim())
    : getProjectsDir();
  ensureDir(custom);
  if (process.platform === "win32") {
    spawn("explorer.exe", [custom], { detached: true, stdio: "ignore" }).unref();
  }
  res.json({ ok: true, path: custom });
});

// =========================================================================
// BRAND KITS
// =========================================================================
app.get("/api/brands", (_req, res) => {
  const ids = listBrandIds();
  const brands = ids.map((id) => loadBrandKit(id));
  res.json({ brands });
});

app.post("/api/brands", (req, res) => {
  try {
    const parsed = BrandKitSchema.parse(req.body);
    const slug = sanitizeSlug(parsed.id);
    const finalBrand = { ...parsed, id: slug };
    ensureDir(PRESETS_DIR);
    fs.writeFileSync(
      path.join(PRESETS_DIR, `${slug}.json`),
      JSON.stringify(finalBrand, null, 2)
    );
    res.json({ brand: finalBrand });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Invalid Brand Kit payload",
    });
  }
});

app.delete("/api/brands/:id", (req, res) => {
  const ids = listBrandIds();
  if (ids.length <= 1) {
    res.status(400).json({ error: "Minimal harus tersisa 1 Brand Kit." });
    return;
  }
  const target = path.join(PRESETS_DIR, `${sanitizeSlug(req.params.id)}.json`);
  if (fs.existsSync(target)) fs.unlinkSync(target);
  res.json({ ok: true });
});

// =========================================================================
// ASSETS (SFX & BGM)
// =========================================================================
app.get("/api/assets", (_req, res) => {
  generateBuiltInMicroSfx(false);

  const audioExts = new Set([".wav", ".mp3", ".m4a", ".flac", ".ogg"]);
  const sfx = SFX_CATEGORIES.map((category) => {
    const matchedAbs = listCustomSfxForCategory(category);
    const customFiles = matchedAbs.map((abs) => ({
      name: path.basename(abs),
      relPath: path.relative(ASSETS_DIR, abs).replace(/\\/g, "/"),
      builtIn: false,
    }));
    const builtInRel = `sfx/generated/${category}.wav`;
    const builtInExists = fs.existsSync(path.join(ASSETS_DIR, builtInRel));
    return {
      category,
      customFiles,
      builtIn: builtInExists ? { name: `${category}.wav`, relPath: builtInRel } : null,
    };
  });

  const bgm = BGM_MOODS.map((mood) => {
    const dir = path.join(ASSETS_DIR, "bgm", mood);
    const files = fs.existsSync(dir)
      ? fs
          .readdirSync(dir)
          .filter((f) => audioExts.has(path.extname(f).toLowerCase()))
          .map((f) => ({
            name: f,
            relPath: `bgm/${mood}/${f}`,
          }))
      : [];
    return { mood, files };
  });

  res.json({ sfx, bgm });
});

app.post("/api/assets/upload", upload.single("file"), (req, res) => {
  const file = req.file;
  const kind = String(req.body.kind ?? "sfx");
  const bucket = sanitizeSlug(String(req.body.bucket ?? "soft_pop"));
  if (!file) {
    res.status(400).json({ error: "File audio belum dipilih." });
    return;
  }

  const targetDir = ensureDir(
    path.join(ASSETS_DIR, kind === "bgm" ? "bgm" : "sfx", bucket)
  );
  const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]+/g, "_");
  const destPath = path.join(targetDir, safeName);
  moveFileSafe(file.path, destPath);
  res.json({ ok: true, fileName: safeName });
});

app.get("/api/assets/play", (req, res) => {
  const rel = String(req.query.rel ?? "");
  const abs = path.resolve(ASSETS_DIR, rel);
  if (!isInsideDir(ASSETS_DIR, abs)) {
    res.status(403).json({ error: "Forbidden path" });
    return;
  }
  streamMediaFile(req, res, abs);
});

// =========================================================================
// PROJECTS & TIMELINE MANAGEMENT (Supports Single & Single-Folder Multi-Clip!)
// =========================================================================
function buildProjectSummary(
  logicalId: string,
  folderId: string,
  dataDir: string,
  outputDir: string
) {
  const timelinePath = path.join(dataDir, "timeline.json");
  const qaDir = path.join(dataDir, "qa");

  let brandId = "warm-paper";
  let durationSec = 0;
  let scenesCount = 0;
  let graphicsCount = 0;
  let title: string | undefined;
  let outputFileName: string | undefined;
  let updatedMs = fs.statSync(dataDir).mtimeMs;
  let parsed: Record<string, unknown> | null = null;

  if (fs.existsSync(timelinePath)) {
    try {
      parsed = JSON.parse(fs.readFileSync(timelinePath, "utf-8"));
      brandId = String(parsed?.brandId ?? brandId);
      durationSec = Number(parsed?.durationSec ?? 0);
      scenesCount = Array.isArray(parsed?.scenes) ? parsed.scenes.length : 0;
      graphicsCount = Array.isArray(parsed?.graphics) ? parsed.graphics.length : 0;
      if (typeof parsed?.title === "string" && parsed.title.trim()) {
        title = parsed.title.trim();
      }
      if (typeof parsed?.outputFileName === "string" && parsed.outputFileName.trim()) {
        outputFileName = parsed.outputFileName.trim();
      }
      updatedMs = fs.statSync(timelinePath).mtimeMs;
    } catch {
      // ignore broken draft
    }
  }

  const stem = getOutputStemFromTimeline(
    parsed as { outputFileName?: string } | null
  );
  const previewMp4 = findProjectPreviewMp4(outputDir, stem);
  if (previewMp4) {
    const mp4Mtime = fs.statSync(previewMp4.fullPath).mtimeMs;
    if (mp4Mtime > updatedMs) updatedMs = mp4Mtime;
  }
  const updatedAt = new Date(updatedMs).toISOString();

  const qaStills = fs.existsSync(qaDir)
    ? fs
        .readdirSync(qaDir)
        .filter((f) => /\.(jpe?g|png)$/i.test(f))
        .sort()
        .map(
          (f) =>
            `/api/projects/${encodeURIComponent(logicalId)}/media/qa/${encodeURIComponent(f)}`
        )
    : [];

  const folderStat = fs.statSync(outputDir);
  const createdAt = new Date(
    folderStat.birthtimeMs > 0 ? folderStat.birthtimeMs : folderStat.ctimeMs
  ).toISOString();

  return {
    id: logicalId,
    displayTitle: title || outputFileName?.replace(/\.[^.]+$/, "") || logicalId,
    folderId,
    outputFileName: outputFileName ?? previewMp4?.name,
    brandId,
    durationSec,
    scenesCount,
    graphicsCount,
    hasTimeline: fs.existsSync(timelinePath),
    hasFinalMp4: Boolean(previewMp4),
    finalUrl: previewMp4
      ? `/api/projects/${encodeURIComponent(logicalId)}/media/${encodeURIComponent(previewMp4.name)}?t=${fs.statSync(previewMp4.fullPath).mtimeMs}`
      : null,
    qaStills,
    createdAt,
    updatedAt,
  };
}

app.get("/api/projects", (_req, res) => {
  const projectsDir = ensureDir(getProjectsDir());
  const dirs = fs
    .readdirSync(projectsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("."));

  const projects: ReturnType<typeof buildProjectSummary>[] = [];

  for (const d of dirs) {
    const folderPath = path.join(projectsDir, d.name);
    const clipsRoot = path.join(folderPath, "clips");
    const hasClipsGroup =
      fs.existsSync(clipsRoot) && fs.statSync(clipsRoot).isDirectory();

    if (hasClipsGroup) {
      const clipDirs = fs
        .readdirSync(clipsRoot, { withFileTypes: true })
        .filter((c) => c.isDirectory() && !c.name.startsWith("."))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

      for (const c of clipDirs) {
        const logicalId = `${d.name}__${c.name}`;
        projects.push(
          buildProjectSummary(
            logicalId,
            d.name,
            path.join(clipsRoot, c.name),
            folderPath
          )
        );
      }
      // Also include top-level timeline if a legacy project existed at root alongside clips/
      if (fs.existsSync(path.join(folderPath, "timeline.json"))) {
        projects.push(buildProjectSummary(d.name, d.name, folderPath, folderPath));
      }
    } else {
      projects.push(buildProjectSummary(d.name, d.name, folderPath, folderPath));
    }
  }

  // Stable sort: newest project folder on top (by creation time, NEVER reshuffled on re-render!),
  // and within the same multi-clip folder keep clips in crisp sequential order (clip-1 .. clip-N).
  projects.sort((a, b) => {
    if (a.folderId !== b.folderId) {
      const cmp = b.createdAt.localeCompare(a.createdAt);
      if (cmp !== 0) return cmp;
      return b.folderId.localeCompare(a.folderId);
    }
    return a.id.localeCompare(b.id, undefined, { numeric: true });
  });
  res.json({ projects });
});

app.get("/api/projects/:id", async (req, res) => {
  const paths = resolveProjectPaths(req.params.id);
  const { id, folderId, dataDir, outputDir } = paths;
  const timelinePath = path.join(dataDir, "timeline.json");
  if (!fs.existsSync(dataDir)) {
    res.status(404).json({ error: "Project not found" });
    return;
  }

  let timeline = null;
  if (fs.existsSync(timelinePath)) {
    timeline = JSON.parse(fs.readFileSync(timelinePath, "utf-8"));
  }

  const qaDir = path.join(dataDir, "qa");
  const qaStills = fs.existsSync(qaDir)
    ? fs
        .readdirSync(qaDir)
        .filter((f) => /\.(jpe?g|png)$/i.test(f))
        .sort()
        .map((f) => ({
          name: f,
          url: `/api/projects/${encodeURIComponent(id)}/media/qa/${encodeURIComponent(f)}?t=${fs.statSync(path.join(qaDir, f)).mtimeMs}`,
        }))
    : [];

  const stem = getOutputStemFromTimeline(timeline);
  const previewMp4 = findProjectPreviewMp4(outputDir, stem);
  const roughCutPath = path.join(dataDir, "work", "roughcut.mp4");
  let resolvedSourceUrl: string | null = null;
  if (
    timeline?.source?.talkingHeadUrl &&
    fs.existsSync(timeline.source.talkingHeadUrl) &&
    isInsideDir(dataDir, timeline.source.talkingHeadUrl)
  ) {
    const rel = path
      .relative(dataDir, timeline.source.talkingHeadUrl)
      .replace(/\\/g, "/");
    resolvedSourceUrl = `/api/projects/${encodeURIComponent(id)}/media/${rel
      .split("/")
      .map(encodeURIComponent)
      .join("/")}?t=${fs.statSync(timeline.source.talkingHeadUrl).mtimeMs}`;
  } else if (fs.existsSync(roughCutPath)) {
    resolvedSourceUrl = `/api/projects/${encodeURIComponent(id)}/media/work/roughcut.mp4?t=${fs.statSync(roughCutPath).mtimeMs}`;
  }

  const exportedFiles = listProjectExportedFiles(outputDir, stem).map((f) => ({
    name: f.name,
    format: f.format,
    sizeMb: f.sizeMb,
    url: `/api/projects/${encodeURIComponent(id)}/media/${encodeURIComponent(f.name)}?t=${f.mtimeMs}`,
  }));

  const canFastExport =
    fs.existsSync(path.join(dataDir, "work", "video_silent.mp4")) &&
    fs.existsSync(path.join(dataDir, "work", "audio_master.m4a"));

  // Detect original master raw video so user can also EXTEND / SHIFT clip duration directly
  // AND stream live preview of the extended wings right in the 9:16 player!
  let masterSource: {
    hasMaster: boolean;
    masterDurationSec: number;
    windowStartSec: number;
    windowEndSec: number;
    knownWindow: boolean;
    masterVideoUrl?: string | null;
  } | null = null;

  const masterCandidates = [
    timeline?.sourceWindow?.masterVideoPath,
    path.join(outputDir, "input.mp4"),
    path.join(dataDir, "input.mp4"),
    path.join(outputDir, "work", "stitched_master.mp4"),
  ].filter((p): p is string => Boolean(p && fs.existsSync(p)));

  const buildMasterUrl = (filePath: string): string | null => {
    const rel = isInsideDir(outputDir, filePath)
      ? path.relative(outputDir, filePath).replace(/\\/g, "/")
      : isInsideDir(dataDir, filePath)
        ? path.relative(dataDir, filePath).replace(/\\/g, "/")
        : null;
    if (!rel) return null;
    return `/api/projects/${encodeURIComponent(id)}/media/${rel
      .split("/")
      .map(encodeURIComponent)
      .join("/")}?t=${fs.statSync(filePath).mtimeMs}`;
  };

  if (masterCandidates.length > 0) {
    const masterFile = masterCandidates[0];
    const masterVideoUrl = buildMasterUrl(masterFile);
    if (timeline?.sourceWindow) {
      masterSource = {
        hasMaster: true,
        masterDurationSec: Number(timeline.sourceWindow.masterDurationSec),
        windowStartSec: Number(timeline.sourceWindow.startSec),
        windowEndSec: Number(timeline.sourceWindow.endSec),
        knownWindow: true,
        masterVideoUrl,
      };
    } else {
      try {
        const clipRef = [
          path.join(dataDir, "work", "trimmed_source.mp4"),
          roughCutPath,
        ].find((p) => fs.existsSync(p));

        let located: {
          startSec: number;
          endSec: number;
          masterDurationSec: number;
        } | null = null;

        if (clipRef && path.resolve(clipRef) !== path.resolve(masterFile)) {
          const { locateClipInMaster } = await import("../pipeline/locateOffset.js");
          located = await locateClipInMaster(masterFile, clipRef);
        }

        if (located) {
          masterSource = {
            hasMaster: true,
            masterDurationSec: located.masterDurationSec,
            windowStartSec: located.startSec,
            windowEndSec: located.endSec,
            knownWindow: true,
            masterVideoUrl,
          };
          // Cache discovered sourceWindow back into timeline.json WITHOUT bumping mtime
          // so simply viewing an older project never changes newest-first sort order!
          if (timeline && fs.existsSync(timelinePath)) {
            const prevStat = fs.statSync(timelinePath);
            timeline.sourceWindow = {
              startSec: located.startSec,
              endSec: located.endSec,
              masterDurationSec: located.masterDurationSec,
              masterVideoPath: masterFile,
            };
            fs.writeFileSync(timelinePath, JSON.stringify(timeline, null, 2));
            fs.utimesSync(timelinePath, prevStat.atime, prevStat.mtime);
          }
        } else {
          const { probeMedia } = await import("../utils/ffmpeg.js");
          const p = await probeMedia(masterFile);
          const clipDur = Number(timeline?.durationSec ?? 60);
          masterSource = {
            hasMaster: true,
            masterDurationSec: Number(p.durationSec.toFixed(2)),
            windowStartSec: 0,
            windowEndSec: Number(Math.min(p.durationSec, clipDur).toFixed(2)),
            knownWindow: false,
            masterVideoUrl,
          };
        }
      } catch {
        // ignore probe error
      }
    }
  }

  res.json({
    id,
    displayTitle:
      timeline?.title ||
      timeline?.outputFileName?.replace(/\.[^.]+$/, "") ||
      id,
    folderId,
    outputFileName: timeline?.outputFileName ?? previewMp4?.name,
    timeline,
    qaStills,
    hasFinalMp4: Boolean(previewMp4),
    finalUrl: previewMp4
      ? `/api/projects/${encodeURIComponent(id)}/media/${encodeURIComponent(previewMp4.name)}?t=${fs.statSync(previewMp4.fullPath).mtimeMs}`
      : null,
    roughCutUrl: resolvedSourceUrl,
    exportedFiles,
    canFastExport,
    masterSource,
  });
});

app.put("/api/projects/:id/timeline", async (req, res) => {
  try {
    const paths = resolveProjectPaths(req.params.id);
    const timelinePath = path.join(paths.dataDir, "timeline.json");
    const parsed = enforceTimelineEntitlements(TimelineEDLSchema.parse(req.body));
    if (req.query.preserveSfx !== "1") {
      const { buildSfxEventsFromTimeline } = await import("../pipeline/director.js");
      parsed.sfxEvents = buildSfxEventsFromTimeline(parsed.scenes, parsed.graphics);
    }
    fs.writeFileSync(timelinePath, JSON.stringify(parsed, null, 2));
    res.json({ timeline: parsed });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Invalid Timeline JSON",
    });
  }
});

app.get("/api/projects/:id/media/{*relPath}", (req, res) => {
  const paths = resolveProjectPaths(req.params.id);
  const rawRel = (req.params as unknown as { relPath?: string | string[] }).relPath;
  const relStr = Array.isArray(rawRel) ? rawRel.join("/") : String(rawRel ?? "");

  // Check clip dataDir first (work/, qa/, watermark), then shared parent outputDir (titled MP4/MOV outputs!)
  const inDataDir = path.resolve(paths.dataDir, relStr);
  if (isInsideDir(paths.dataDir, inDataDir) && fs.existsSync(inDataDir)) {
    streamMediaFile(req, res, inDataDir);
    return;
  }
  const inOutputDir = path.resolve(paths.outputDir, relStr);
  if (isInsideDir(paths.outputDir, inOutputDir) && fs.existsSync(inOutputDir)) {
    streamMediaFile(req, res, inOutputDir);
    return;
  }
  res.status(404).end();
});

app.post(
  "/api/projects/:id/watermark",
  upload.single("file"),
  (req, res) => {
    try {
      const paths = resolveProjectPaths(String(req.params.id ?? ""));
      if (!fs.existsSync(paths.dataDir)) {
        res.status(404).json({ error: "Project not found" });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: "File gambar watermark belum dipilih." });
        return;
      }
      const allowed = new Set([".png", ".jpg", ".jpeg", ".webp", ".svg"]);
      const ext = path.extname(req.file.originalname).toLowerCase();
      if (!allowed.has(ext)) {
        fs.rmSync(req.file.path, { force: true });
        res.status(400).json({
          error: "Format watermark harus PNG, JPG, WebP, atau SVG.",
        });
        return;
      }
      const workDir = ensureDir(path.join(paths.dataDir, "work"));
      for (const f of fs.readdirSync(workDir)) {
        if (f.startsWith("watermark_")) {
          fs.rmSync(path.join(workDir, f), { force: true });
        }
      }
      const filename = `watermark_${Date.now()}${ext}`;
      const destPath = path.join(workDir, filename);
      moveFileSafe(req.file.path, destPath);
      const previewUrl = `/api/projects/${encodeURIComponent(paths.id)}/media/work/${encodeURIComponent(filename)}`;
      res.json({ ok: true, imagePath: destPath, previewUrl });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Gagal upload watermark",
      });
    }
  }
);

app.post("/api/projects/:id/open-folder", (req, res) => {
  const paths = resolveProjectPaths(req.params.id);
  const targetDir = path.resolve(paths.outputDir);
  if (!fs.existsSync(targetDir)) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  if (process.platform === "win32") {
    spawn("explorer.exe", [targetDir], { detached: true, stdio: "ignore" }).unref();
  }
  res.json({ ok: true });
});

app.post("/api/projects/:id/open-studio", (req, res) => {
  const id = sanitizeSlug(req.params.id);
  const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
  spawn(npxCmd, ["tsx", "src/cli.ts", "studio", id], {
    cwd: ROOT_DIR,
    detached: true,
    stdio: "ignore",
    shell: false,
  }).unref();
  res.json({ ok: true });
});

app.post("/api/projects/:id/trim-duration", async (req, res) => {
  try {
    const paths = resolveProjectPaths(req.params.id);
    const timelinePath = path.join(paths.dataDir, "timeline.json");
    if (!fs.existsSync(timelinePath)) {
      res.status(404).json({ error: "timeline.json tidak ditemukan." });
      return;
    }

    const tl = TimelineEDLSchema.parse(
      JSON.parse(fs.readFileSync(timelinePath, "utf-8"))
    );
    const oldDur = tl.durationSec;
    const trimStart = Math.max(0, Math.min(oldDur - 1.5, Number(req.body?.startSec ?? 0)));
    const trimEnd = Math.min(
      oldDur,
      Math.max(trimStart + 1.5, Number(req.body?.endSec ?? oldDur))
    );
    const newDur = Number((trimEnd - trimStart).toFixed(3));

    const roughCutPath =
      tl.source.talkingHeadUrl && fs.existsSync(tl.source.talkingHeadUrl)
        ? tl.source.talkingHeadUrl
        : path.join(paths.dataDir, "work", "roughcut.mp4");

    if (!fs.existsSync(roughCutPath)) {
      res.status(400).json({ error: "File video roughcut.mp4 tidak ditemukan." });
      return;
    }

    // Trim roughcut.mp4 cleanly via FFmpeg (with Windows file-lock safe swap/versioned fallback!)
    let activeRoughCutPath = roughCutPath;
    if (trimStart > 0.04 || trimEnd < oldDur - 0.04) {
      const { trimVideoWindow } = await import("../pipeline/clipper.js");
      const tmpOut = path.join(paths.dataDir, "work", `roughcut_trim_${Date.now()}.mp4`);
      await trimVideoWindow({
        inputVideoPath: roughCutPath,
        startSec: trimStart,
        endSec: trimEnd,
        outputPath: tmpOut,
      });
      let swapped = false;
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          fs.renameSync(tmpOut, roughCutPath);
          swapped = true;
          break;
        } catch {
          await new Promise((r) => setTimeout(r, 250));
        }
      }
      if (!swapped) {
        // Keep the cleanly trimmed versioned file if Windows still locks the old roughcut.mp4
        activeRoughCutPath = tmpOut;
      }
    }

    // Shift & clamp scenes, captions, graphics, cameraShots, and sfxEvents into [0, newDur]
    const shiftClamp = (t: number) =>
      Number(Math.max(0, Math.min(newDur, t - trimStart)).toFixed(3));

    const nextScenes = tl.scenes
      .filter((s) => s.endSec > trimStart + 0.05 && s.startSec < trimEnd - 0.05)
      .map((s) => ({
        ...s,
        startSec: shiftClamp(s.startSec),
        endSec: shiftClamp(s.endSec),
      }))
      .filter((s) => s.endSec - s.startSec >= 0.15);

    if (nextScenes.length > 0) {
      nextScenes[0].startSec = 0;
      nextScenes[nextScenes.length - 1].endSec = newDur;
    } else {
      nextScenes.push({
        id: "scene-1",
        startSec: 0,
        endSec: newDur,
        layout: "talking-head",
        zoom: { from: 1, to: 1.05 },
        sfxOnEnter: "none",
      });
    }

    const nextCaptions = tl.captions
      .filter((c) => c.endSec > trimStart + 0.05 && c.startSec < trimEnd - 0.05)
      .map((c) => {
        const words = c.words
          .filter((w) => w.endSec > trimStart + 0.02 && w.startSec < trimEnd - 0.02)
          .map((w) => ({
            ...w,
            startSec: shiftClamp(w.startSec),
            endSec: Math.max(shiftClamp(w.startSec) + 0.04, shiftClamp(w.endSec)),
          }));
        return {
          ...c,
          startSec: words.length > 0 ? words[0].startSec : shiftClamp(c.startSec),
          endSec:
            words.length > 0
              ? words[words.length - 1].endSec
              : shiftClamp(c.endSec),
          words,
        };
      })
      .filter((c) => c.words.length > 0);

    const nextGraphics = tl.graphics
      .filter((g) => g.endSec > trimStart + 0.15 && g.startSec < trimEnd - 0.15)
      .map((g) => ({
        ...g,
        startSec: shiftClamp(g.startSec),
        endSec: shiftClamp(g.endSec),
      }))
      .filter((g) => g.endSec - g.startSec >= 0.5);

    const nextShots = (tl.cameraShots ?? [])
      .filter((sh) => sh.endSec > trimStart + 0.05 && sh.startSec < trimEnd - 0.05)
      .map((sh) => ({
        ...sh,
        startSec: shiftClamp(sh.startSec),
        endSec: shiftClamp(sh.endSec),
      }));

    const { buildSfxEventsFromTimeline } = await import("../pipeline/director.js");
    const nextSfx = buildSfxEventsFromTimeline(nextScenes, nextGraphics);

    const nextSourceWindow = tl.sourceWindow
      ? {
          ...tl.sourceWindow,
          startSec: Number((tl.sourceWindow.startSec + trimStart).toFixed(2)),
          endSec: Number(
            Math.max(
              tl.sourceWindow.startSec + trimStart + newDur,
              tl.sourceWindow.endSec - (oldDur - trimEnd)
            ).toFixed(2)
          ),
        }
      : undefined;

    const updated = TimelineEDLSchema.parse({
      ...tl,
      durationSec: newDur,
      source: {
        ...tl.source,
        talkingHeadUrl: activeRoughCutPath,
      },
      sourceWindow: nextSourceWindow,
      scenes: nextScenes,
      captions: nextCaptions,
      graphics: nextGraphics,
      cameraShots: nextShots,
      sfxEvents: nextSfx,
    });
    fs.writeFileSync(timelinePath, JSON.stringify(updated, null, 2));

    let job = null;
    let fastTrimmed = false;
    if (req.body?.renderAfter === true) {
      const brandIdOverride = req.body?.brandId ? String(req.body.brandId) : undefined;
      const exportOptions = req.body?.exportOptions
        ? ExportOptionsSchema.parse(req.body.exportOptions)
        : undefined;
      const stem = getOutputStemFromTimeline(updated);
      const existingPreview = findProjectPreviewMp4(paths.outputDir, stem);
      const sameBrand = !brandIdOverride || brandIdOverride === tl.brandId;

      if (existingPreview && sameBrand && fs.existsSync(existingPreview.fullPath)) {
        // FAST DELTA-FREE TRIM: Cut the already-rendered final MP4 directly via FFmpeg
        // without re-rendering existing Remotion frames — 100% preserves original quality & edit!
        const { runFfmpeg } = await import("../utils/ffmpeg.js");
        const fadeOutStart = Math.max(0, newDur - 0.12);
        const tmpFinal = path.join(
          paths.dataDir,
          "work",
          `final_trim_${Date.now()}.mp4`
        );
        await runFfmpeg([
          "-ss",
          trimStart.toFixed(3),
          "-i",
          existingPreview.fullPath,
          "-t",
          newDur.toFixed(3),
          "-c:v",
          "libx264",
          "-preset",
          "fast",
          "-crf",
          String(exportOptions?.crf ?? 18),
          "-pix_fmt",
          "yuv420p",
          "-af",
          `afade=t=in:st=0:d=0.06,afade=t=out:st=${fadeOutStart.toFixed(3)}:d=0.12`,
          "-c:a",
          "aac",
          "-b:a",
          "192k",
          "-movflags",
          "+faststart",
          tmpFinal,
        ]);
        let swappedFinal = false;
        for (let attempt = 0; attempt < 6; attempt++) {
          try {
            moveFileSafe(tmpFinal, existingPreview.fullPath);
            swappedFinal = true;
            break;
          } catch {
            try {
              fs.copyFileSync(tmpFinal, existingPreview.fullPath);
              fs.rmSync(tmpFinal, { force: true });
              swappedFinal = true;
              break;
            } catch {
              await new Promise((r) => setTimeout(r, 300));
            }
          }
        }
        if (!swappedFinal) {
          throw new Error(
            "File video final sedang dikunci oleh pemutar lain. Tutup pemutar video lalu coba lagi."
          );
        }
        fastTrimmed = true;
      } else {
        job = jobManager.startRenderOnly(paths.id, brandIdOverride, exportOptions);
      }
    }

    res.json({ ok: true, timeline: updated, job, fastTrimmed });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Gagal memotong durasi video",
    });
  }
});

app.post("/api/projects/:id/adjust-source-window", (req, res) => {
  try {
    const paths = resolveProjectPaths(req.params.id);
    const startSec = Number(req.body?.startSec ?? 0);
    const endSec = Number(req.body?.endSec ?? 60);
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec + 2) {
      res.status(400).json({ error: "Rentang waktu tidak valid (minimal 3 detik)." });
      return;
    }
    const brandIdOverride = req.body?.brandId ? String(req.body.brandId) : undefined;
    const exportOptions = req.body?.exportOptions
      ? ExportOptionsSchema.parse(req.body.exportOptions)
      : undefined;
    const job = jobManager.startWindowAdjust({
      projectId: paths.id,
      startSec,
      endSec,
      brandIdOverride,
      renderNow: req.body?.renderAfter !== false,
      exportOptions,
    });
    res.json({ ok: true, job });
  } catch (err) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : "Gagal menyesuaikan rentang dari footage asli",
    });
  }
});

app.post("/api/projects/:id/export", async (req, res) => {
  try {
    const paths = resolveProjectPaths(req.params.id);
    const silentVideoPath = path.join(paths.dataDir, "work", "video_silent.mp4");
    const masteredAudioPath = path.join(paths.dataDir, "work", "audio_master.m4a");
    if (!fs.existsSync(silentVideoPath) || !fs.existsSync(masteredAudioPath)) {
      res.status(400).json({
        error: "Render video terlebih dahulu sebelum fast-export ke format lain.",
      });
      return;
    }

    const timelinePath = path.join(paths.dataDir, "timeline.json");
    const timeline = fs.existsSync(timelinePath)
      ? JSON.parse(fs.readFileSync(timelinePath, "utf-8"))
      : null;
    const stem = getOutputStemFromTimeline(timeline);

    const exp = ExportOptionsSchema.parse(req.body ?? {});
    const outName = `${stem}.${exp.format}`;
    const outputPath = path.join(paths.outputDir, outName);

    const { exportMasterToFormat } = await import("../pipeline/renderer.js");
    await exportMasterToFormat({
      silentVideoPath,
      masteredAudioPath,
      outputPath,
      exportOptions: exp,
    });

    const st = fs.statSync(outputPath);
    res.json({
      ok: true,
      file: {
        name: outName,
        format: exp.format,
        sizeMb: Number((st.size / (1024 * 1024)).toFixed(2)),
        url: `/api/projects/${encodeURIComponent(paths.id)}/media/${encodeURIComponent(outName)}?t=${st.mtimeMs}`,
      },
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Export gagal",
    });
  }
});

app.delete("/api/projects/:id", (req, res) => {
  const paths = resolveProjectPaths(req.params.id);
  const projectsDir = getProjectsDir();
  if (paths.clipKey) {
    // Delete this clip's exported video(s) from shared outputDir + its clip workspace
    const tlPath = path.join(paths.dataDir, "timeline.json");
    const tl = fs.existsSync(tlPath)
      ? JSON.parse(fs.readFileSync(tlPath, "utf-8"))
      : null;
    const stem = getOutputStemFromTimeline(tl);
    for (const f of listProjectExportedFiles(paths.outputDir, stem)) {
      fs.rmSync(path.join(paths.outputDir, f.name), { force: true });
    }
    if (isInsideDir(projectsDir, paths.dataDir) && fs.existsSync(paths.dataDir)) {
      fs.rmSync(paths.dataDir, { recursive: true, force: true });
    }
    // If no clips remain in parent folder, clean up the parent folder too
    const clipsRoot = path.join(paths.outputDir, "clips");
    const remaining = fs.existsSync(clipsRoot)
      ? fs.readdirSync(clipsRoot).filter((x) => !x.startsWith("."))
      : [];
    if (
      remaining.length === 0 &&
      !fs.existsSync(path.join(paths.outputDir, "timeline.json")) &&
      isInsideDir(projectsDir, paths.outputDir)
    ) {
      fs.rmSync(paths.outputDir, { recursive: true, force: true });
    }
  } else {
    const projectDir = path.resolve(projectsDir, paths.folderId);
    if (isInsideDir(projectsDir, projectDir) && fs.existsSync(projectDir)) {
      fs.rmSync(projectDir, { recursive: true, force: true });
    }
  }
  res.json({ ok: true });
});

// =========================================================================
// YOUTUBE METADATA FETCH
// =========================================================================
app.post("/api/youtube/info", async (req, res) => {
  try {
    const url = String(req.body?.url ?? "").trim();
    if (!url) {
      res.status(400).json({ error: "Link YouTube belum diisi." });
      return;
    }
    const { fetchYouTubeInfo } = await import("../pipeline/youtube.js");
    const info = await fetchYouTubeInfo(url);
    const suggestedSlug = sanitizeSlug(info.title).slice(0, 42) || `yt-${info.id}`;
    res.json({ info, suggestedSlug });
  } catch (err) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : "Gagal mengambil info video YouTube.",
    });
  }
});

// =========================================================================
// JOBS & LIVE SSE STREAM
// =========================================================================
app.get("/api/jobs", (_req, res) => {
  res.json({ jobs: jobManager.list() });
});

app.get("/api/jobs/:jobId/events", (req, res) => {
  const job = jobManager.get(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: "Job not found" });
    return;
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.write(`data: ${JSON.stringify(job)}\n\n`);

  const onUpdate = (updated: unknown) => {
    res.write(`data: ${JSON.stringify(updated)}\n\n`);
  };
  jobManager.on(`job:${job.id}`, onUpdate);

  req.on("close", () => {
    jobManager.off(`job:${job.id}`, onUpdate);
  });
});

app.post(
  "/api/jobs/run",
  upload.fields([
    { name: "video", maxCount: 20 },
    { name: "broll", maxCount: 20 },
    { name: "bgm", maxCount: 1 },
  ]),
  (req, res) => {
    try {
      const files = req.files as
        | Record<string, Express.Multer.File[]>
        | undefined;
      const videoFiles = files?.video ?? [];

      let youtubeUrls: string[] = [];
      if (req.body.youtubeUrls) {
        const rawYt = String(req.body.youtubeUrls).trim();
        if (rawYt.startsWith("[")) {
          try {
            const parsed = JSON.parse(rawYt);
            if (Array.isArray(parsed)) {
              youtubeUrls = parsed.map((x) => String(x).trim()).filter(Boolean);
            }
          } catch {
            // fallback line split
          }
        }
        if (youtubeUrls.length === 0 && rawYt) {
          youtubeUrls = rawYt
            .split(/[\r\n,]+/)
            .map((s) => s.trim())
            .filter(Boolean);
        }
      }

      if (videoFiles.length === 0 && youtubeUrls.length === 0) {
        res.status(400).json({
          error: "Unggah video lokal atau masukkan minimal 1 link YouTube.",
        });
        return;
      }

      const ent = getActiveEntitlements();
      const rawBrandId = String(req.body.brandId ?? "warm-paper");
      if (ent.allowedBrandIds && !ent.allowedBrandIds.includes(rawBrandId)) {
        res.status(403).json({
          error: `Template "${rawBrandId}" terkunci di paket ${ent.tier}. Upgrade ke PRO / STUDIO untuk membuka semua 14 Brand Kits.`,
        });
        return;
      }
      const brandId = rawBrandId;
      const rawName = String(
        req.body.projectId ||
          req.body.youtubeTitle ||
          (videoFiles[0]
            ? path.basename(
                videoFiles[0].originalname,
                path.extname(videoFiles[0].originalname)
              )
            : `youtube-${Date.now().toString(36)}`)
      );
      const clipStartStr = req.body.clipStart
        ? String(req.body.clipStart)
        : undefined;
      const projectId = resolveUniqueProjectId(rawName, clipStartStr);
      const projectDir = ensureDir(path.join(getProjectsDir(), projectId));

      const rawVideoPaths: string[] = [];
      videoFiles.forEach((vf, idx) => {
        const videoExt = path.extname(vf.originalname) || ".mp4";
        const fileName =
          videoFiles.length === 1 && youtubeUrls.length === 0
            ? `input${videoExt}`
            : `input_${String(idx + 1).padStart(2, "0")}_${vf.originalname.replace(/[^a-zA-Z0-9._-]+/g, "_")}`;
        const dest = path.join(projectDir, fileName);
        moveFileSafe(vf.path, dest);
        rawVideoPaths.push(dest);
      });
      const rawVideoPath = rawVideoPaths[0];
      const youtubeMaxHeight =
        req.body.youtubeMaxHeight && Number(req.body.youtubeMaxHeight) === 720
          ? 720
          : 1080;

      let brollDir: string | undefined;
      if (files?.broll && files.broll.length > 0) {
        brollDir = ensureDir(path.join(projectDir, "broll"));
        for (const bf of files.broll) {
          const safe = bf.originalname.replace(/[^a-zA-Z0-9._-]+/g, "_");
          moveFileSafe(bf.path, path.join(brollDir, safe));
        }
      }

      let bgmPath: string | undefined;
      if (files?.bgm?.[0]) {
        const bf = files.bgm[0];
        const safe = bf.originalname.replace(/[^a-zA-Z0-9._-]+/g, "_");
        bgmPath = path.join(projectDir, safe);
        moveFileSafe(bf.path, bgmPath);
      }

      const exportOptions = ExportOptionsSchema.parse({
        format: req.body.exportFormat ?? "mp4",
        codec: req.body.exportCodec ?? "libx264",
        crf: req.body.exportCrf != null ? Number(req.body.exportCrf) : 18,
      });

      const styleMode =
        req.body.styleMode === "generative" && ent.allowGenerativeStyle
          ? "generative"
          : "static";
      const allowedStyles = new Set([
        "brand-default",
        "editorial-split",
        "motion-canvas",
        "dark-spotlight",
        "paper-collage",
        "sketch-board",
        "dome-infographic",
        "data-cards",
        "lime-kinetic",
        "saas-studio",
        "apple-keynote",
        "amber-noir",
        "quiet-luxury",
        "kinetic-lime",
        "royal-cobalt",
        "auto-mix",
      ]);
      const rawStyle = String(req.body.editingStyle ?? "brand-default");
      const editingStyle = (
        allowedStyles.has(rawStyle) ? rawStyle : "brand-default"
      ) as EditingStyle;
      const variationSeed =
        req.body.variationSeed != null && Number(req.body.variationSeed) > 0
          ? Math.floor(Number(req.body.variationSeed))
          : styleMode === "generative"
            ? Math.floor(1000 + Math.random() * 899999)
            : 0;

      const rawDiversity = String(
        req.body.batchDiversity ?? "composition-variants"
      );
      const batchDiversity: BatchDiversityMode =
        rawDiversity === "rotate-styles" || rawDiversity === "rotate-brands"
          ? rawDiversity
          : "composition-variants";

      const rawBrollMode = String(req.body.autoBrollMode ?? "off");
      const autoBrollMode: AutoBRollMode =
        ent.allowAutoBRoll &&
        (rawBrollMode === "hybrid" ||
          rawBrollMode === "stock" ||
          rawBrollMode === "ai-motion" ||
          rawBrollMode === "ai-video")
          ? rawBrollMode
          : "off";
      const autoBrollCount = req.body.autoBrollCount
        ? Math.max(1, Math.min(5, Number(req.body.autoBrollCount) || 3))
        : 3;

      const rawRatio = String(req.body.aspectRatio ?? "9:16");
      const aspectRatio: OutputAspectRatio =
        rawRatio === "4:5" || rawRatio === "1:1" || rawRatio === "16:9"
          ? rawRatio
          : "9:16";
      const { width: outputWidth, height: outputHeight } =
        ASPECT_RATIO_DIMENSIONS[aspectRatio];

      const parsedFraming = FramingModeSchema.safeParse(
        String(req.body.framingMode ?? "auto")
      );
      const framingMode: FramingMode = parsedFraming.success
        ? parsedFraming.data
        : "auto";

      const job = jobManager.startFullPipeline({
        projectId,
        brandId,
        rawVideoPath,
        rawVideoPaths,
        youtubeUrls,
        youtubeMaxHeight,
        brollDir,
        autoBrollMode,
        autoBrollCount,
        outputWidth,
        outputHeight,
        bgmPath,
        clipStart: req.body.clipStart ? String(req.body.clipStart) : undefined,
        clipEnd: req.body.clipEnd ? String(req.body.clipEnd) : undefined,
        autoHighlight: req.body.autoHighlight !== "false",
        targetClipSec: req.body.targetClipSec
          ? Number(req.body.targetClipSec)
          : 60,
        clipCount: Math.max(
          1,
          Math.min(
            ent.maxClipCount,
            req.body.clipCount ? Number(req.body.clipCount) : 1
          )
        ),
        skipRetake: req.body.skipRetake === "true",
        skipImages: req.body.skipImages === "true",
        skipQa: req.body.skipQa === "true",
        renderNow: req.body.renderNow !== "false",
        exportOptions,
        styleMode,
        editingStyle,
        framingMode,
        variationSeed,
        batchDiversity,
        enableTextBehindSubject:
          req.body.enableTextBehindSubject === "true"
            ? true
            : req.body.enableTextBehindSubject === "false"
              ? false
              : undefined,
      });

      res.json({ job });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
);

app.post("/api/jobs/render/:projectId", (req, res) => {
  try {
    const ent = getActiveEntitlements();
    const projectId = sanitizeSlug(req.params.projectId);
    const brandIdOverride = req.body?.brandId
      ? String(req.body.brandId)
      : undefined;
    if (
      brandIdOverride &&
      ent.allowedBrandIds &&
      !ent.allowedBrandIds.includes(brandIdOverride)
    ) {
      res.status(403).json({
        error: `Template "${brandIdOverride}" terkunci di paket ${ent.tier}. Upgrade ke PRO / STUDIO untuk membuka semua 14 Brand Kits.`,
      });
      return;
    }
    const exportOptions = req.body?.exportOptions
      ? ExportOptionsSchema.parse(req.body.exportOptions)
      : undefined;
    const job = jobManager.startRenderOnly(
      projectId,
      brandIdOverride,
      exportOptions
    );
    res.json({ job });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.post("/api/jobs/demo", (req, res) => {
  try {
    const brandId = String(req.body?.brandId ?? "warm-paper");
    const job = jobManager.startDemo(brandId);
    res.json({ job });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

// =========================================================================
// SERVE BUILT STUDIO UI (dist/ui)
// =========================================================================
const uiDistDir = path.join(ROOT_DIR, "dist", "ui");
if (fs.existsSync(uiDistDir)) {
  app.use(express.static(uiDistDir));
  app.get("/{*splat}", (_req, res) => {
    res.sendFile(path.join(uiDistDir, "index.html"));
  });
} else {
  app.get("/", (_req, res) => {
    res.send(
      "UI belum dibuild. Jalankan `npm.cmd run ui:build` terlebih dahulu."
    );
  });
}

app.listen(PORT, "127.0.0.1", () => {
  console.log(`\n[Auto Editor Studio] Running at http://127.0.0.1:${PORT}`);
});
