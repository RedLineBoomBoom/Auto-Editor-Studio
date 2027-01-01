import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import type { AutoBRollMode } from "../pipeline/autoBroll.js";
import type { StitchedSourceRange } from "../pipeline/stitcher.js";
import {
  buildNonRepeatingBrandPlan,
  buildNonRepeatingStylePlan,
} from "../remotion/theme/variation.js";
import type { ExportOptions } from "../schema/export.js";
import {
  TimelineEDLSchema,
  type BatchDiversityMode,
  type EditingStyle,
  type FramingMode,
  type StyleMode,
  type TimelineEDL,
} from "../schema/timeline.js";
import {
  ensureDir,
  getProjectsDir,
  listBrandIds,
  loadBrandKit,
} from "../utils/config.js";
import {
  buildTitledVideoStem,
  findProjectPreviewMp4,
  getOutputStemFromTimeline,
  resolveProjectPaths,
} from "../utils/projectPaths.js";
import { enforceTimelineEntitlements } from "./license.js";

export interface JobState {
  id: string;
  type: "run" | "render" | "demo" | "qa";
  projectId: string;
  brandId: string;
  clipCount?: number;
  completedProjectIds?: string[];
  status: "queued" | "running" | "completed" | "failed";
  stage: string;
  progress: number; // 0..100
  logs: string[];
  error?: string;
  createdAt: string;
  finishedAt?: string;
}

class JobManager extends EventEmitter {
  private jobs = new Map<string, JobState>();

  list(): JobState[] {
    return Array.from(this.jobs.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }

  get(id: string): JobState | undefined {
    return this.jobs.get(id);
  }

  private createJob(
    type: JobState["type"],
    projectId: string,
    brandId: string
  ): JobState {
    const id = `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const job: JobState = {
      id,
      type,
      projectId,
      brandId,
      status: "running",
      stage: "Menyiapkan proyek...",
      progress: 2,
      logs: [],
      createdAt: new Date().toISOString(),
    };
    this.jobs.set(id, job);
    this.emitUpdate(job);
    return job;
  }

  private update(
    job: JobState,
    patch: Partial<
      Pick<
        JobState,
        "stage" | "progress" | "status" | "error" | "completedProjectIds" | "projectId"
      >
    >,
    logLine?: string
  ) {
    Object.assign(job, patch);
    if (logLine) {
      const ts = new Date().toLocaleTimeString("id-ID", { hour12: false });
      job.logs.push(`[${ts}] ${logLine}`);
    }
    if (patch.status === "completed" || patch.status === "failed") {
      job.finishedAt = new Date().toISOString();
    }
    this.emitUpdate(job);
  }

  private emitUpdate(job: JobState) {
    this.emit(`job:${job.id}`, job);
    this.emit("any", job);
  }

  private resolveUniqueChildProjectId(baseSlug: string, clipIndex: number): string {
    const base = `${baseSlug}-clip-${clipIndex}`;
    let candidate = base;
    let suffix = 2;
    while (fs.existsSync(path.join(getProjectsDir(), candidate))) {
      candidate = `${base}-${suffix}`;
      suffix++;
    }
    return candidate;
  }

  /**
   * Run Stages 1-6 for one prepared clip segment into its own project directory.
   */
  private async processSingleClip(opts: {
    job: JobState;
    clipLabel: string;
    progressBase: number;
    progressSpan: number;
    projectId: string;
    brandId: string;
    workingVideoPath: string;
    clipTitle?: string;
    outputStem?: string;
    sourceWindow?: TimelineEDL["sourceWindow"];
    watermark?: TimelineEDL["watermark"];
    brollDir?: string;
    autoBrollMode?: AutoBRollMode;
    autoBrollCount?: number;
    outputWidth?: number;
    outputHeight?: number;
    bgmPath?: string;
    skipRetake?: boolean;
    skipImages?: boolean;
    skipQa?: boolean;
    renderNow?: boolean;
    exportOptions?: Partial<ExportOptions>;
    styleMode?: StyleMode;
    editingStyle?: EditingStyle;
    framingMode?: FramingMode;
    variationSeed?: number;
    variantSlot?: number;
    enableTextBehindSubject?: boolean;
  }): Promise<string> {
    const { job, clipLabel, progressBase, progressSpan } = opts;
    const [
      { resolveHybridIllustrations },
      { extractAndPolishVoice, resolveBgmFile },
      { generateAutoBRollClips },
      { indexBRollFolder },
      { buildSfxEventsFromTimeline, directTimeline },
      { analyzeFraming, detectAndTrackCameraShots, detectGamingFacecam },
      { renderFinalReel },
      { performRoughCut },
      { transcribeAudio },
      { runVisualQa },
    ] = await Promise.all([
      import("../pipeline/assets.js"),
      import("../pipeline/audio.js"),
      import("../pipeline/autoBroll.js"),
      import("../pipeline/broll.js"),
      import("../pipeline/director.js"),
      import("../pipeline/framing.js"),
      import("../pipeline/renderer.js"),
      import("../pipeline/roughcut.js"),
      import("../pipeline/stt.js"),
      import("../pipeline/visualQa.js"),
    ]);
    const pct = (frac: number) =>
      Math.min(99, Math.round(progressBase + progressSpan * frac));

    const brand = loadBrandKit(opts.brandId);
    const paths = resolveProjectPaths(opts.projectId);
    const dataDir = ensureDir(paths.dataDir);
    const outputDir = ensureDir(paths.outputDir);
    const workDir = ensureDir(path.join(dataDir, "work"));
    const qaDir = ensureDir(path.join(dataDir, "qa"));
    const timelinePath = path.join(dataDir, "timeline.json");
    const outputStem = opts.outputStem || "final";
    const expExt = (opts.exportOptions?.format ?? "mp4").toLowerCase();
    const outputFileName = `${outputStem}.${expExt}`;
    const finalPath = path.join(outputDir, `${outputStem}.mp4`);

    // Stage 1: Voice Polish
    this.update(
      job,
      { stage: `${clipLabel}2/6 Voice Polish (FFmpeg)`, progress: pct(0.08) },
      `${clipLabel}Memulai Voice Polish untuk "${opts.projectId}" (Brand: "${brand.name}").`
    );
    const polishedVoicePath = path.join(workDir, "voice_polished.wav");
    await extractAndPolishVoice(opts.workingVideoPath, polishedVoicePath);

    // Stage 2: Groq STT
    this.update(
      job,
      { stage: `${clipLabel}3/6 Transkrip Word-Level (STT)`, progress: pct(0.2) },
      `${clipLabel}Menjalankan Speech-to-Text presisi per kata pada klip terpotong...`
    );
    const transcript = await transcribeAudio({
      inputAudioOrVideo: polishedVoicePath,
      workDir,
      brand,
      onLog: (m) => this.update(job, {}, `${clipLabel}${m}`),
    });
    fs.writeFileSync(
      path.join(workDir, "transcript_raw.json"),
      JSON.stringify(transcript, null, 2)
    );
    this.update(
      job,
      { progress: pct(0.32) },
      `${clipLabel}Transkrip selesai (${transcript.words.length} kata via ${transcript.provider}).`
    );

    // Stage 3: Rough-Cut, Framing & B-Roll
    this.update(
      job,
      { stage: `${clipLabel}3/6 Auto Rough-Cut & Framing`, progress: pct(0.38) },
      `${clipLabel}Memotong jeda hening & memilih batas kalimat bersih...`
    );
    const roughCut = await performRoughCut({
      rawVideoPath: opts.workingVideoPath,
      polishedVoicePath,
      transcript,
      brand,
      workDir,
      skipAiRetake: opts.skipRetake,
    });
    this.update(
      job,
      { progress: pct(0.48) },
      `${clipLabel}Rough-cut selesai: ${roughCut.keptSegments.length} segmen (${roughCut.durationSec.toFixed(1)}s, dipangkas ${roughCut.removedSec.toFixed(1)}s).`
    );

    const [framing, userBrollClips] = await Promise.all([
      analyzeFraming({
        videoPath: roughCut.roughCutVideoPath,
        workDir,
        useVision: false,
      }),
      opts.brollDir && fs.existsSync(opts.brollDir)
        ? indexBRollFolder({ brollDir: opts.brollDir, workDir })
        : Promise.resolve([]),
    ]);

    let autoBrollClips: Awaited<ReturnType<typeof generateAutoBRollClips>> = [];
    if (opts.autoBrollMode && opts.autoBrollMode !== "off") {
      this.update(
        job,
        {
          stage: `${clipLabel}3.5/6 AI Auto B-Roll Agent (${opts.autoBrollMode})`,
          progress: pct(0.52),
        },
        `${clipLabel}Menjalankan AI Auto B-Roll Agent (${opts.autoBrollMode})...`
      );
      autoBrollClips = await generateAutoBRollClips({
        mode: opts.autoBrollMode,
        maxClips: opts.autoBrollCount ?? 3,
        transcript: roughCut.remappedTranscript,
        durationSec: roughCut.durationSec,
        brand,
        workDir,
        outputWidth: opts.outputWidth ?? 1080,
        outputHeight: opts.outputHeight ?? 1920,
        onLog: (m) => this.update(job, {}, `${clipLabel}${m}`),
      });
    }
    const brollClips = [...userBrollClips, ...autoBrollClips];

    // Stage 4: AI Director + Hybrid Assets + Per-Shot Camera Tracking
    this.update(
      job,
      { stage: `${clipLabel}4/6 AI Director & Motion Graphics`, progress: pct(0.56) },
      `${clipLabel}AI Director menyusun scene, mixed captions, motion graphics, & SFX...`
    );
    const bgmPath = opts.bgmPath ?? resolveBgmFile(brand.audio.bgmMood);
    let timeline = await directTimeline({
      projectId: opts.projectId,
      talkingHeadUrl: roughCut.roughCutVideoPath,
      durationSec: roughCut.durationSec,
      transcript: roughCut.remappedTranscript,
      framing,
      brand,
      brollClips,
      bgmPath,
      styleMode: opts.styleMode,
      editingStyle: opts.editingStyle,
      variationSeed: opts.variationSeed,
      variantSlot: opts.variantSlot,
      clipTitle: opts.clipTitle,
      outputWidth: opts.outputWidth ?? 1080,
      outputHeight: opts.outputHeight ?? 1920,
    });

    timeline = await resolveHybridIllustrations({
      timeline,
      brand,
      workDir,
      skipImageGen: opts.skipImages,
    });

    const activeFramingMode: FramingMode = opts.framingMode ?? "auto";
    timeline.framingMode = activeFramingMode;

    if (framing.sourceAspect === "16:9" || framing.sourceAspect === "other") {
      // Detect streamer facecam box automatically for Gaming modes (or Auto detection)
      if (
        activeFramingMode === "auto" ||
        activeFramingMode === "gaming-full-pip" ||
        activeFramingMode === "gaming-split"
      ) {
        this.update(
          job,
          { progress: pct(0.64) },
          `${clipLabel}AI Vision memeriksa layout gameplay & kotak facecam streamer...`
        );
        const fc = await detectGamingFacecam({
          videoPath: roughCut.roughCutVideoPath,
          workDir,
          forceDetect:
            activeFramingMode === "gaming-full-pip" ||
            activeFramingMode === "gaming-split",
        });
        if (fc.hasGamingFacecam) {
          timeline.source.hasGamingFacecam = true;
        }
        if (fc.facecamBox) {
          timeline.source.facecamBox = fc.facecamBox;
          this.update(
            job,
            {},
            `${clipLabel}Facecam terdeteksi di ${fc.facecamBox.corner} (x=${Math.round(fc.facecamBox.x * 100)}%, y=${Math.round(fc.facecamBox.y * 100)}%, ${Math.round(fc.facecamBox.w * 100)}%×${Math.round(fc.facecamBox.h * 100)}%).`
          );
        }
      }

      if (activeFramingMode !== "full-no-crop") {
        this.update(
          job,
          { progress: pct(0.66) },
          `${clipLabel}Mendeteksi potongan kamera & melacak wajah / pembicara aktif per shot...`
        );
        timeline.cameraShots = await detectAndTrackCameraShots({
          videoPath: roughCut.roughCutVideoPath,
          fallbackX: framing.faceCenterX,
          fallbackY: framing.faceCenterY,
          workDir,
          activeSpeakerTracking: activeFramingMode === "auto-active-speaker",
        });
      }
    }

    if (opts.clipTitle) {
      timeline.title = opts.clipTitle;
    }
    timeline.outputFileName = outputFileName;
    if (opts.sourceWindow) {
      timeline.sourceWindow = opts.sourceWindow;
    }
    if (opts.watermark) {
      timeline.watermark = opts.watermark;
    }

    // Optional AI Text Behind Subject (3-Layer Robust Video Matting VP9 Alpha Foreground)
    const DEPTH_ARCHS = new Set([
      "amber-noir",
      "quiet-luxury",
      "kinetic-lime",
      "royal-cobalt",
    ]);
    const styleNeedsMask =
      DEPTH_ARCHS.has(brand.layoutArchitecture) ||
      (opts.styleMode === "generative" &&
        Boolean(opts.editingStyle && DEPTH_ARCHS.has(opts.editingStyle)));
    const shouldMaskSubject =
      opts.enableTextBehindSubject === true ||
      (opts.enableTextBehindSubject !== false && styleNeedsMask);

    if (shouldMaskSubject) {
      try {
        const { generateSubjectForegroundVideo, isSubjectMattingAvailable } =
          await import("../pipeline/subjectMask.js");
        if (isSubjectMattingAvailable()) {
          this.update(
            job,
            {
              stage: `${clipLabel}4.5/6 AI Text Behind Subject (Depth Mask)`,
              progress: pct(0.66),
            },
            `${clipLabel}Menjalankan AI Subject Masking (Robust Video Matting) agar tulisan tampil di belakang pembicara...`
          );
          const fgWebmPath = path.join(workDir, "subject_fg.webm");
          await generateSubjectForegroundVideo({
            inputVideoPath: roughCut.roughCutVideoPath,
            outputWebmPath: fgWebmPath,
            fps: timeline.fps || 30,
            onProgress: (p, detail) => {
              this.update(job, {
                stage: detail
                  ? `${clipLabel}${detail}`
                  : `${clipLabel}4.5/6 AI Subject Mask (${p}%)`,
                progress: pct(0.66 + (p / 100) * 0.06),
              });
            },
            onLog: (m) => this.update(job, {}, `${clipLabel}${m}`),
          });
          timeline.source.subjectForegroundUrl = fgWebmPath;
        } else {
          this.update(
            job,
            {},
            `${clipLabel}AI Subject Mask dilewati (onnxruntime-node belum tersedia) — menggunakan framing editorial standar.`
          );
        }
      } catch (maskErr) {
        this.update(
          job,
          {},
          `${clipLabel}Peringatan AI Subject Mask: ${maskErr instanceof Error ? maskErr.message : String(maskErr)} (lanjut render normal).`
        );
      }
    }

    timeline = enforceTimelineEntitlements(timeline);

    fs.writeFileSync(timelinePath, JSON.stringify(timeline, null, 2));
    this.update(
      job,
      { progress: pct(0.72) },
      `${clipLabel}EDL siap: ${timeline.scenes.length} scene, ${timeline.graphics.length} grafis, ${timeline.sfxEvents.length} SFX.`
    );

    // Stage 5: Visual QA (non-fatal: never abort render if QA inspection hits a transient error)
    if (!opts.skipQa) {
      this.update(
        job,
        { stage: `${clipLabel}5/6 Visual QA Self-Critique`, progress: pct(0.76) },
        `${clipLabel}Merender sample keyframe & inspeksi Visual QA...`
      );
      try {
        const qa = await runVisualQa({ timeline, brand, qaDir });
        timeline = qa.timeline;
        timeline.sfxEvents = buildSfxEventsFromTimeline(
          timeline.scenes,
          timeline.graphics
        );
        fs.writeFileSync(timelinePath, JSON.stringify(timeline, null, 2));
        for (const issue of qa.report) {
          this.update(
            job,
            {},
            `${clipLabel}QA [${issue.severity.toUpperCase()} @ ${issue.timeSec.toFixed(1)}s]: ${issue.summary}${issue.fixApplied ? ` -> ${issue.fixApplied}` : ""}`
          );
        }
      } catch (qaErr) {
        this.update(
          job,
          {},
          `${clipLabel}Peringatan Visual QA dilewati (${qaErr instanceof Error ? qaErr.message : String(qaErr)}) — melanjutkan langsung ke Stage 6 Render Final.`
        );
      }
    }

    // Stage 6: Render MP4
    if (opts.renderNow === false) {
      this.update(
        job,
        { progress: pct(1) },
        `${clipLabel}Draft timeline siap di projects/${opts.projectId}.`
      );
      return opts.projectId;
    }

    const expFmt = (opts.exportOptions?.format ?? "mp4").toUpperCase();
    const outDimLabel = `${opts.outputWidth ?? 1080}×${opts.outputHeight ?? 1920}`;
    this.update(
      job,
      {
        stage: `${clipLabel}6/6 Render ${outDimLabel} (${expFmt}) & Mastering -14 LUFS`,
        progress: pct(0.8),
      },
      `${clipLabel}Merender video ${outDimLabel} 30fps -> ${expFmt} (codec: ${opts.exportOptions?.codec ?? "libx264"}, CRF: ${opts.exportOptions?.crf ?? 18})...`
    );
    const renderedPath = await renderFinalReel({
      timeline,
      brand,
      workDir,
      outputMp4Path: finalPath,
      exportOptions: opts.exportOptions,
      onProgress: (rpct) => {
        this.update(job, {
          stage: `${clipLabel}6/6 Rendering ${expFmt} (${rpct}%)`,
          progress: pct(0.8 + (rpct / 100) * 0.2),
        });
      },
    });

    this.update(
      job,
      { progress: pct(1) },
      `${clipLabel}Selesai! Video tersimpan di ${renderedPath}`
    );
    return opts.projectId;
  }

  startFullPipeline(opts: {
    projectId: string;
    brandId: string;
    rawVideoPath?: string;
    rawVideoPaths?: string[];
    youtubeUrls?: string[];
    youtubeMaxHeight?: number;
    brollDir?: string;
    autoBrollMode?: AutoBRollMode;
    autoBrollCount?: number;
    outputWidth?: number;
    outputHeight?: number;
    bgmPath?: string;
    clipStart?: string;
    clipEnd?: string;
    autoHighlight?: boolean;
    targetClipSec?: number;
    clipCount?: number;
    skipRetake?: boolean;
    skipImages?: boolean;
    skipQa?: boolean;
    renderNow?: boolean;
    exportOptions?: Partial<ExportOptions>;
    styleMode?: StyleMode;
    editingStyle?: EditingStyle;
    framingMode?: FramingMode;
    variationSeed?: number;
    batchDiversity?: BatchDiversityMode;
    enableTextBehindSubject?: boolean;
  }): JobState {
    const requestedClips = Math.max(1, Math.min(10, Math.round(opts.clipCount ?? 1)));
    const batchDiversity: BatchDiversityMode =
      opts.batchDiversity ?? "composition-variants";
    const baseSeed =
      opts.variationSeed && opts.variationSeed > 0
        ? opts.variationSeed
        : opts.styleMode === "generative" || requestedClips > 1
          ? Math.floor(1000 + Math.random() * 899999)
          : 0;
    const job = this.createJob("run", opts.projectId, opts.brandId);
    job.clipCount = requestedClips;
    job.completedProjectIds = [];

    void (async () => {
      try {
        const [
          { generateBuiltInMicroSfx },
          {
            detectBestHighlightWindow,
            detectMultipleHighlightWindows,
            formatTimecode,
            parseTimecode,
            trimVideoWindow,
          },
          { stitchRawFootages },
          { probeMedia },
        ] = await Promise.all([
          import("../pipeline/audio.js"),
          import("../pipeline/clipper.js"),
          import("../pipeline/stitcher.js"),
          import("../utils/ffmpeg.js"),
        ]);

        generateBuiltInMicroSfx(false);

        const projectRootDir = ensureDir(path.join(getProjectsDir(), opts.projectId));
        const stagingWork = ensureDir(path.join(projectRootDir, "work"));

        const allRawPaths: string[] =
          opts.rawVideoPaths && opts.rawVideoPaths.length > 0
            ? [...opts.rawVideoPaths]
            : opts.rawVideoPath
              ? [opts.rawVideoPath]
              : [];

        const manualStart = parseTimecode(opts.clipStart);
        const manualEnd = parseTimecode(opts.clipEnd);
        let preTrimmedByYoutube = false;

        // STAGE 00: Download any YouTube source URLs directly into project directory
        const ytUrls = (opts.youtubeUrls ?? [])
          .map((u) => u.trim())
          .filter(Boolean);
        if (ytUrls.length > 0) {
          const { downloadYouTubeVideo } = await import("../pipeline/youtube.js");
          const canPartialDownload =
            ytUrls.length === 1 &&
            allRawPaths.length === 0 &&
            requestedClips === 1 &&
            manualStart !== null &&
            manualEnd !== null &&
            manualEnd > manualStart + 2;

          for (let y = 0; y < ytUrls.length; y++) {
            const url = ytUrls[y];
            const outName =
              ytUrls.length === 1 && allRawPaths.length === 0
                ? "input.mp4"
                : `input_yt_${String(y + 1).padStart(2, "0")}.mp4`;
            const destPath = path.join(projectRootDir, outName);

            this.update(
              job,
              {
                stage: `0/6 Mengunduh Footage YouTube (${y + 1}/${ytUrls.length})`,
                progress: 3,
              },
              `Mengunduh footage mentah dari YouTube (${y + 1}/${ytUrls.length}): ${url}`
            );

            await downloadYouTubeVideo({
              url,
              outputPath: destPath,
              maxHeight: opts.youtubeMaxHeight ?? 1080,
              sectionStartSec: canPartialDownload ? manualStart : null,
              sectionEndSec: canPartialDownload ? manualEnd : null,
              onLog: (m) => this.update(job, {}, m),
              onProgress: (dlPct, detail) => {
                const overall = Math.min(
                  7,
                  Math.max(3, Math.round(3 + (dlPct / 100) * 4))
                );
                this.update(job, {
                  stage: `0/6 Mengunduh YouTube ${y + 1}/${ytUrls.length} (${dlPct}%)${detail ? ` • ${detail.slice(0, 26)}` : ""}`,
                  progress: overall,
                });
              },
            });

            allRawPaths.push(destPath);
            if (canPartialDownload) {
              preTrimmedByYoutube = true;
            }
            this.update(
              job,
              { progress: 7 },
              `Video YouTube ${y + 1}/${ytUrls.length} berhasil diunduh ke "${outName}".`
            );
          }
        }

        if (allRawPaths.length === 0) {
          throw new Error(
            "Tidak ada footage mentah (file lokal maupun link YouTube)."
          );
        }

        let masterSourcePath = allRawPaths[0];
        let sourceRanges: StitchedSourceRange[] | undefined;

        // STAGE 0A: If user uploaded/added multiple raw footages, seamlessly normalize & stitch them first
        // while tracking exact footage boundaries so highlights NEVER jump awkwardly across clips!
        if (allRawPaths.length > 1) {
          this.update(
            job,
            {
              stage: `0/6 Merajut ${allRawPaths.length} Footage Mentah Secara Mulus`,
              progress: 5,
            },
            `Menerima ${allRawPaths.length} footage mentah — merajut jadi 1 master mulus dengan peta batas klip...`
          );
          const stitched = await stitchRawFootages({
            rawVideoPaths: allRawPaths,
            workDir: stagingWork,
            onLog: (m) => this.update(job, {}, m),
          });
          masterSourcePath = stitched.stitchedVideoPath;
          sourceRanges = stitched.sourceRanges;
          this.update(
            job,
            { progress: 7 },
            `Rajutan selesai (${formatTimecode(stitched.totalDurationSec)} total):\n` +
              stitched.sourceRanges
                .map(
                  (r) =>
                    `  • Footage #${r.index} (${r.fileName}): ${formatTimecode(r.startSec)} – ${formatTimecode(r.endSec)}`
                )
                .join("\n")
          );
        }

        const rawProbe = await probeMedia(masterSourcePath);
        const targetSec = opts.targetClipSec ?? 60;

        // MULTI-CLIP MODE: 1 (or stitched) raw video -> N distinct final projects!
        if (requestedClips > 1) {
          this.update(
            job,
            {
              stage: `1/6 AI Agent Memilih ${requestedClips} Highlight Terbaik`,
              progress: 8,
            },
            `Mode Multi-Video (${requestedClips} video) dari master ${formatTimecode(rawProbe.durationSec)}. Memindai ${requestedClips} momen terbaik tanpa jumping antar footage...`
          );

          const highlights = await detectMultipleHighlightWindows({
            inputVideoPath: masterSourcePath,
            workDir: stagingWork,
            targetDurationSec: targetSec,
            clipCount: requestedClips,
            sourceRanges,
            onLog: (m) => this.update(job, {}, m),
          });

          this.update(
            job,
            { progress: 12 },
            `Ditemukan ${highlights.length} highlight terbaik:\n` +
              highlights
                .map(
                  (h, i) =>
                    `  • Klip ${i + 1} [${formatTimecode(h.startSec)} – ${formatTimecode(h.endSec)}]: "${h.title}"`
                )
                .join("\n")
          );

          const completedIds: string[] = [];
          const spanPerClip = 88 / Math.max(1, highlights.length);

          // Build guaranteed non-repeating per-clip creative plan according to batchDiversity mode
          const primaryBrand = loadBrandKit(opts.brandId);
          const allBrands = listBrandIds().map((id) => loadBrandKit(id));
          const requestedStyle: EditingStyle =
            opts.styleMode === "static"
              ? "brand-default"
              : (opts.editingStyle ?? "brand-default");

          const nonRepeatingStyles = buildNonRepeatingStylePlan({
            count: highlights.length,
            preferredStyle: requestedStyle,
            brandDefaultStyle:
              primaryBrand.layoutArchitecture ?? "editorial-split",
            seed: baseSeed || 1,
          });
          const nonRepeatingBrands = buildNonRepeatingBrandPlan({
            count: highlights.length,
            preferredBrandId: opts.brandId,
            availableBrands: allBrands.map((b) => ({
              id: b.id,
              layoutArchitecture: b.layoutArchitecture,
            })),
            seed: baseSeed || 1,
          });

          const clipCreativePlans = highlights.map((_, i) => {
            const clipSeed = (baseSeed || 1000) + i * 137;
            if (batchDiversity === "rotate-brands") {
              const bId = nonRepeatingBrands[i];
              const bObj = allBrands.find((b) => b.id === bId) ?? primaryBrand;
              return {
                brandId: bId,
                brandName: bObj.name,
                styleMode: "generative" as StyleMode,
                editingStyle: (bObj.layoutArchitecture ??
                  "editorial-split") as EditingStyle,
                variationSeed: clipSeed,
                variantSlot: i,
              };
            }
            if (batchDiversity === "rotate-styles") {
              return {
                brandId: opts.brandId,
                brandName: primaryBrand.name,
                styleMode: "generative" as StyleMode,
                editingStyle: nonRepeatingStyles[i] as EditingStyle,
                variationSeed: clipSeed,
                variantSlot: i,
              };
            }
            // "composition-variants": Keep user's chosen style & brand, force guaranteed unique
            // composition/subtitle/backdrop/director recipe per clip (and non-repeating style if auto-mix!)
            const resolvedStyleForClip: EditingStyle =
              requestedStyle === "auto-mix"
                ? nonRepeatingStyles[i]
                : requestedStyle === "brand-default"
                  ? (primaryBrand.layoutArchitecture ?? "editorial-split")
                  : requestedStyle;
            return {
              brandId: opts.brandId,
              brandName: primaryBrand.name,
              styleMode: "generative" as StyleMode,
              editingStyle: resolvedStyleForClip,
              variationSeed: clipSeed,
              variantSlot: i,
            };
          });

          this.update(
            job,
            {},
            `Rencana Variasi Batch (${batchDiversity}):\n` +
              clipCreativePlans
                .map(
                  (p, i) =>
                    `  • Klip ${i + 1}: Brand "${p.brandName}" • Gaya "${p.editingStyle}" • Resep Variasi #${p.variantSlot + 1} (Seed #${p.variationSeed})`
                )
                .join("\n")
          );

          const usedStems = new Set<string>();
          for (let i = 0; i < highlights.length; i++) {
            const hl = highlights[i];
            const plan = clipCreativePlans[i];
            const clipNum = i + 1;
            const clipLabel = `[Klip ${clipNum}/${highlights.length}] `;
            const baseProgress = 12 + i * spanPerClip;
            // Store ALL batch videos inside ONE single project folder with distinct titled filenames!
            const childProjectId = `${opts.projectId}__clip-${clipNum}`;
            const childPaths = resolveProjectPaths(childProjectId);
            const outputStem = buildTitledVideoStem(hl.title, clipNum, usedStems);

            try {
              const childWorkDir = ensureDir(
                path.join(childPaths.dataDir, "work")
              );
              this.update(
                job,
                {
                  stage: `${clipLabel}Memotong segmen ${formatTimecode(hl.startSec)} – ${formatTimecode(hl.endSec)}`,
                  progress: Math.round(baseProgress),
                },
                `${clipLabel}Memotong "${hl.title}" -> "${opts.projectId}/${outputStem}.${(opts.exportOptions?.format ?? "mp4").toLowerCase()}" (Gaya: ${plan.editingStyle}, Brand: ${plan.brandName}, Variasi #${plan.variantSlot + 1})...`
              );
              const trimmedPath = await trimVideoWindow({
                inputVideoPath: masterSourcePath,
                startSec: hl.startSec,
                endSec: hl.endSec,
                outputPath: path.join(childWorkDir, "trimmed_source.mp4"),
              });

              const doneId = await this.processSingleClip({
                job,
                clipLabel,
                progressBase: baseProgress,
                progressSpan: spanPerClip,
                projectId: childProjectId,
                brandId: plan.brandId,
                workingVideoPath: trimmedPath,
                clipTitle: hl.title,
                outputStem,
                sourceWindow: {
                  startSec: Number(hl.startSec.toFixed(2)),
                  endSec: Number(hl.endSec.toFixed(2)),
                  masterDurationSec: Number(rawProbe.durationSec.toFixed(2)),
                  masterVideoPath: masterSourcePath,
                },
                brollDir: opts.brollDir,
                autoBrollMode: opts.autoBrollMode,
                autoBrollCount: opts.autoBrollCount,
                outputWidth: opts.outputWidth,
                outputHeight: opts.outputHeight,
                bgmPath: opts.bgmPath,
                skipRetake: opts.skipRetake,
                skipImages: opts.skipImages,
                skipQa: opts.skipQa,
                renderNow: opts.renderNow,
                exportOptions: opts.exportOptions,
                styleMode: plan.styleMode,
                editingStyle: plan.editingStyle,
                framingMode: opts.framingMode,
                variationSeed: plan.variationSeed,
                variantSlot: plan.variantSlot,
                enableTextBehindSubject: opts.enableTextBehindSubject,
              });
              completedIds.push(doneId);
              this.update(job, {
                completedProjectIds: [...completedIds],
                projectId: completedIds[0],
              });
            } catch (clipErr) {
              const cMsg =
                clipErr instanceof Error ? clipErr.message : String(clipErr);
              this.update(
                job,
                {},
                `${clipLabel}Gagal memproses klip ini (${cMsg}) — melanjutkan ke klip berikutnya...`
              );
            }
          }

          if (completedIds.length === 0) {
            throw new Error("Semua klip gagal diproses.");
          }

          this.update(
            job,
            {
              status: "completed",
              stage: `Selesai — ${completedIds.length} Video Berhasil Dibuat`,
              progress: 100,
              completedProjectIds: completedIds,
              projectId: completedIds[0],
            },
            `Batch selesai! ${completedIds.length}/${highlights.length} video berhasil dibuat: ${completedIds.join(", ")}`
          );
          return;
        }

        // SINGLE-CLIP MODE
        const projectDir = ensureDir(path.join(getProjectsDir(), opts.projectId));
        const workDir = ensureDir(path.join(projectDir, "work"));
        let workingVideoPath = masterSourcePath;
        let singleClipTitle: string | undefined;
        let singleSourceWindow: TimelineEDL["sourceWindow"] = {
          startSec: 0,
          endSec: Number(rawProbe.durationSec.toFixed(2)),
          masterDurationSec: Number(rawProbe.durationSec.toFixed(2)),
          masterVideoPath: masterSourcePath,
        };

        if (!preTrimmedByYoutube && (manualStart !== null || manualEnd !== null)) {
          const startSec = Math.max(0, manualStart ?? 0);
          const endSec = Math.min(
            rawProbe.durationSec,
            manualEnd !== null && manualEnd > startSec
              ? manualEnd
              : Math.min(rawProbe.durationSec, startSec + targetSec)
          );
          singleSourceWindow = {
            startSec: Number(startSec.toFixed(2)),
            endSec: Number(endSec.toFixed(2)),
            masterDurationSec: Number(rawProbe.durationSec.toFixed(2)),
            masterVideoPath: masterSourcePath,
          };
          this.update(
            job,
            { stage: "1/6 Potong Rentang Manual (Pra-Groq)", progress: 8 },
            `Memotong footage (${formatTimecode(rawProbe.durationSec)}) ke ${formatTimecode(startSec)} – ${formatTimecode(endSec)} sebelum proses Groq STT...`
          );
          workingVideoPath = await trimVideoWindow({
            inputVideoPath: masterSourcePath,
            startSec,
            endSec,
            outputPath: path.join(workDir, "trimmed_source.mp4"),
          });
        } else if (
          opts.autoHighlight !== false &&
          rawProbe.durationSec > targetSec + 20
        ) {
          this.update(
            job,
            { stage: "1/6 AI Agent Potong Otomatis (Pra-Groq)", progress: 8 },
            `Durasi total ${formatTimecode(rawProbe.durationSec)} > target ${targetSec} dtk. AI Agent memilih highlight terbaik tanpa awkward cut / jumping antar footage...`
          );
          const hl = await detectBestHighlightWindow({
            inputVideoPath: masterSourcePath,
            workDir,
            targetDurationSec: targetSec,
            sourceRanges,
            onLog: (m) => this.update(job, {}, m),
          });
          singleClipTitle = hl.title;
          singleSourceWindow = {
            startSec: Number(hl.startSec.toFixed(2)),
            endSec: Number(hl.endSec.toFixed(2)),
            masterDurationSec: Number(rawProbe.durationSec.toFixed(2)),
            masterVideoPath: masterSourcePath,
          };
          this.update(
            job,
            { progress: 14 },
            `Klip terpilih [${formatTimecode(hl.startSec)} – ${formatTimecode(hl.endSec)}]: "${hl.title}" — ${hl.reason}`
          );
          workingVideoPath = await trimVideoWindow({
            inputVideoPath: masterSourcePath,
            startSec: hl.startSec,
            endSec: hl.endSec,
            outputPath: path.join(workDir, "trimmed_source.mp4"),
          });
        }

        const doneId = await this.processSingleClip({
          job,
          clipLabel: "",
          progressBase: 16,
          progressSpan: 84,
          projectId: opts.projectId,
          brandId: opts.brandId,
          workingVideoPath,
          clipTitle: singleClipTitle,
          sourceWindow: singleSourceWindow,
          brollDir: opts.brollDir,
          autoBrollMode: opts.autoBrollMode,
          autoBrollCount: opts.autoBrollCount,
          outputWidth: opts.outputWidth,
          outputHeight: opts.outputHeight,
          bgmPath: opts.bgmPath,
          skipRetake: opts.skipRetake,
          skipImages: opts.skipImages,
          skipQa: opts.skipQa,
          renderNow: opts.renderNow,
          exportOptions: opts.exportOptions,
          styleMode: opts.styleMode,
          editingStyle: opts.editingStyle,
          framingMode: opts.framingMode,
          variationSeed: baseSeed,
          enableTextBehindSubject: opts.enableTextBehindSubject,
        });

        this.update(
          job,
          {
            status: "completed",
            stage:
              opts.renderNow === false
                ? "Draft Timeline Siap Ditinjau"
                : "Selesai — Siap Upload",
            progress: 100,
            completedProjectIds: [doneId],
          },
          `Selesai! Buka tab Proyek & Hasil untuk meninjau "${doneId}".`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.update(
          job,
          { status: "failed", stage: "Gagal", error: msg },
          `ERROR: ${msg}`
        );
      }
    })();

    return job;
  }

  startWindowAdjust(opts: {
    projectId: string;
    startSec: number;
    endSec: number;
    brandIdOverride?: string;
    renderNow?: boolean;
    exportOptions?: Partial<ExportOptions>;
  }): JobState {
    const paths = resolveProjectPaths(opts.projectId);
    const timelinePath = path.join(paths.dataDir, "timeline.json");
    if (!fs.existsSync(timelinePath)) {
      throw new Error(`timeline.json tidak ditemukan untuk proyek "${opts.projectId}".`);
    }
    const prev = TimelineEDLSchema.parse(
      JSON.parse(fs.readFileSync(timelinePath, "utf-8"))
    );
    const masterCandidates = [
      prev.sourceWindow?.masterVideoPath,
      path.join(paths.outputDir, "input.mp4"),
      path.join(paths.dataDir, "input.mp4"),
      path.join(paths.outputDir, "work", "stitched_master.mp4"),
    ].filter((p): p is string => Boolean(p && fs.existsSync(p)));

    const masterVideoPath = masterCandidates[0];
    if (!masterVideoPath) {
      throw new Error(
        "File footage mentah asli (input.mp4) tidak ditemukan untuk menambah/menggeser durasi."
      );
    }

    const brandId = opts.brandIdOverride ?? prev.brandId;
    const job = this.createJob("run", opts.projectId, brandId);

    void (async () => {
      try {
        const [{ formatTimecode, trimVideoWindow }, { probeMedia, runFfmpeg }] =
          await Promise.all([
            import("../pipeline/clipper.js"),
            import("../utils/ffmpeg.js"),
          ]);
        const masterProbe = await probeMedia(masterVideoPath);
        const startSec = Math.max(0, Math.min(masterProbe.durationSec - 3, opts.startSec));
        const endSec = Math.min(
          masterProbe.durationSec,
          Math.max(startSec + 3, opts.endSec)
        );
        const workDir = ensureDir(path.join(paths.dataDir, "work"));
        const stem = getOutputStemFromTimeline(prev);
        const existingPreview = findProjectPreviewMp4(paths.outputDir, stem);
        const roughCutPath =
          prev.source.talkingHeadUrl && fs.existsSync(prev.source.talkingHeadUrl)
            ? prev.source.talkingHeadUrl
            : path.join(workDir, "roughcut.mp4");

        // Check if we can do SURGICAL DELTA-ONLY INCREMENTAL RENDER:
        // Preserves 100% of the existing rendered video & timeline in the overlapping region
        // and ONLY transcribes/directs/renders the newly added head and/or tail seconds!
        const prevWin = prev.sourceWindow;
        const overlapStart = prevWin ? Math.max(startSec, prevWin.startSec) : 0;
        const overlapEnd = prevWin ? Math.min(endSec, prevWin.endSec) : 0;
        const overlapSec = overlapEnd - overlapStart;
        const canDeltaExtend =
          Boolean(prevWin) &&
          overlapSec >= 1.5 &&
          brandId === prev.brandId &&
          fs.existsSync(roughCutPath) &&
          (opts.renderNow === false || Boolean(existingPreview && fs.existsSync(existingPreview.fullPath)));

        if (canDeltaExtend && prevWin) {
          const leftAddSec = Math.max(0, prevWin.startSec - startSec);
          const rightAddSec = Math.max(0, endSec - prevWin.endSec);
          const hasLeftDelta = leftAddSec >= 0.35;
          const hasRightDelta = rightAddSec >= 0.35;
          const brand = loadBrandKit(brandId);
          const deltaRoot = ensureDir(path.join(workDir, `delta_${Date.now()}`));

          this.update(
            job,
            {
              stage: "1/5 Mode Delta-Only (Pertahankan Video Lama)",
              progress: 10,
            },
            `Mode Delta-Only Aktif: mempertahankan 100% bagian video final yang sudah jadi (${overlapSec.toFixed(1)}s) tanpa render ulang — hanya memproses tambahan${hasLeftDelta ? ` awal +${leftAddSec.toFixed(1)}s` : ""}${hasRightDelta ? ` akhir +${rightAddSec.toFixed(1)}s` : ""}!`
          );

          const [
            { extractAndPolishVoice },
            { transcribeAudio },
            { analyzeFraming, detectAndTrackCameraShots },
            { buildSfxEventsFromTimeline, directTimeline },
            { renderFinalReel },
          ] = await Promise.all([
            import("../pipeline/audio.js"),
            import("../pipeline/stt.js"),
            import("../pipeline/framing.js"),
            import("../pipeline/director.js"),
            import("../pipeline/renderer.js"),
          ]);

          const buildDeltaPart = async (
            side: "head" | "tail",
            mStart: number,
            mEnd: number,
            pBase: number,
            pSpan: number
          ): Promise<{
            rawPath: string;
            renderedPath?: string;
            timeline: TimelineEDL;
            actualDur: number;
          }> => {
            const subWork = ensureDir(path.join(deltaRoot, side));
            const label = side === "head" ? "Tambahan Awal" : "Tambahan Akhir";
            const sliceDur = Number((mEnd - mStart).toFixed(2));
            this.update(
              job,
              { stage: `Memotong ${label} (${sliceDur.toFixed(1)}s)`, progress: pBase },
              `Memotong segmen ${label} [${formatTimecode(mStart)} – ${formatTimecode(mEnd)}] dari footage asli...`
            );

            const rawSlice = await trimVideoWindow({
              inputVideoPath: masterVideoPath,
              startSec: mStart,
              endSec: mEnd,
              outputPath: path.join(subWork, `delta_${side}_raw.mp4`),
            });
            const sliceProbe = await probeMedia(rawSlice);
            const actualDur = Number(sliceProbe.durationSec.toFixed(3));

            const polishedWav = path.join(subWork, "voice_polished.wav");
            await extractAndPolishVoice(rawSlice, polishedWav);
            this.update(
              job,
              {
                stage: `Transkrip & Framing ${label}`,
                progress: Math.round(pBase + pSpan * 0.25),
              },
              `Menjalankan STT & pelacakan wajah hanya pada segmen ${label} (${actualDur.toFixed(1)}s)...`
            );

            const transcript = await transcribeAudio({
              inputAudioOrVideo: polishedWav,
              workDir: subWork,
              brand,
              onLog: (m) => this.update(job, {}, `[${label}] ${m}`),
            });
            const framing = await analyzeFraming({
              videoPath: rawSlice,
              workDir: subWork,
              useVision: true,
            });
            let cameraShots: TimelineEDL["cameraShots"] = [];
            if (framing.sourceAspect === "16:9") {
              cameraShots = await detectAndTrackCameraShots({
                videoPath: rawSlice,
                fallbackX: framing.faceCenterX,
                fallbackY: framing.faceCenterY,
                workDir: subWork,
              });
            }

            this.update(
              job,
              {
                stage: `AI Director ${label}`,
                progress: Math.round(pBase + pSpan * 0.45),
              },
              `Menyusun subtitle & motion graphics lanjutan khusus untuk ${label}...`
            );

            const deltaTl = await directTimeline({
              projectId: `${opts.projectId}_${side}`,
              talkingHeadUrl: rawSlice,
              durationSec: actualDur,
              transcript,
              framing,
              brand,
              brollClips: [],
              styleMode: prev.styleMode,
              editingStyle: prev.editingStyle,
              variationSeed: prev.variationSeed,
              variantSlot: prev.variantSlot,
              skipOpeningHook: true, // NEVER inject a fake title hook on an extension delta!
              outputWidth: prev.width,
              outputHeight: prev.height,
            });
            deltaTl.cameraShots = cameraShots;
            deltaTl.watermark = prev.watermark;
            deltaTl.captionOffsetX = prev.captionOffsetX;
            deltaTl.captionOffsetY = prev.captionOffsetY;

            let renderedPath: string | undefined;
            if (opts.renderNow !== false) {
              this.update(
                job,
                {
                  stage: `Render Delta ${label} (${actualDur.toFixed(1)}s)`,
                  progress: Math.round(pBase + pSpan * 0.55),
                },
                `Merender HANYA bagian ${label} (${actualDur.toFixed(1)}s) tanpa menyentuh video lama...`
              );
              renderedPath = await renderFinalReel({
                timeline: deltaTl,
                brand,
                workDir: subWork,
                outputMp4Path: path.join(subWork, `delta_${side}_rendered.mp4`),
                exportOptions: { format: "mp4", codec: "libx264", crf: opts.exportOptions?.crf ?? 18 },
                onProgress: (pct) => {
                  this.update(job, {
                    stage: `Render Delta ${label} (${pct}%)`,
                    progress: Math.round(pBase + pSpan * (0.55 + (pct / 100) * 0.42)),
                  });
                },
              });
            }

            return { rawPath: rawSlice, renderedPath, timeline: deltaTl, actualDur };
          };

          const deltaCount = (hasLeftDelta ? 1 : 0) + (hasRightDelta ? 1 : 0);
          const spanEach = deltaCount > 0 ? Math.floor(68 / deltaCount) : 0;
          let cursorP = 14;

          const headPart = hasLeftDelta
            ? await buildDeltaPart("head", startSec, prevWin.startSec, cursorP, spanEach)
            : null;
          if (hasLeftDelta) cursorP += spanEach;

          const tailPart = hasRightDelta
            ? await buildDeltaPart("tail", prevWin.endSec, endSec, cursorP, spanEach)
            : null;

          // Prepare preserved middle core from existing roughcut & existing final MP4 (ZERO re-render!)
          const coreCutStart = Math.max(0, overlapStart - prevWin.startSec);
          const coreCutEnd = Math.min(prev.durationSec, overlapEnd - prevWin.startSec);
          const needsCoreCut =
            coreCutStart > 0.05 || coreCutEnd < prev.durationSec - 0.05;

          const coreRawPath = needsCoreCut
            ? await trimVideoWindow({
                inputVideoPath: roughCutPath,
                startSec: coreCutStart,
                endSec: coreCutEnd,
                outputPath: path.join(deltaRoot, "core_raw.mp4"),
              })
            : roughCutPath;
          const coreRawProbe = await probeMedia(coreRawPath);
          const coreActualDur = Number(coreRawProbe.durationSec.toFixed(3));

          let coreRenderedPath = existingPreview?.fullPath;
          if (opts.renderNow !== false && coreRenderedPath && needsCoreCut) {
            coreRenderedPath = await trimVideoWindow({
              inputVideoPath: coreRenderedPath,
              startSec: coreCutStart,
              endSec: coreCutEnd,
              outputPath: path.join(deltaRoot, "core_rendered.mp4"),
            });
          }

          // Helper to seamlessly concatenate video parts with normalized codec/fps/audio
          const concatNormalized = async (
            parts: string[],
            outPath: string,
            targetW: number,
            targetH: number,
            fps: number,
            crf: number
          ) => {
            if (parts.length === 1) {
              if (path.resolve(parts[0]) !== path.resolve(outPath)) {
                fs.copyFileSync(parts[0], outPath);
              }
              return;
            }
            const args: string[] = [];
            for (const p of parts) {
              args.push("-i", p);
            }
            const filterChains: string[] = [];
            const concatInputs: string[] = [];
            for (let i = 0; i < parts.length; i++) {
              filterChains.push(
                `[${i}:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${fps},format=yuv420p[v${i}]`
              );
              filterChains.push(
                `[${i}:a]aformat=sample_rates=48000:channel_layouts=stereo[a${i}]`
              );
              concatInputs.push(`[v${i}][a${i}]`);
            }
            filterChains.push(
              `${concatInputs.join("")}concat=n=${parts.length}:v=1:a=1[outv][outa]`
            );
            args.push(
              "-filter_complex",
              filterChains.join(";"),
              "-map",
              "[outv]",
              "-map",
              "[outa]",
              "-c:v",
              "libx264",
              "-preset",
              "fast",
              "-crf",
              String(crf),
              "-c:a",
              "aac",
              "-b:a",
              "192k",
              "-movflags",
              "+faststart",
              outPath
            );
            await runFfmpeg(args);
          };

          this.update(
            job,
            { stage: "Menyatukan Video Lama + Tambahan", progress: 86 },
            "Menyambung video final lama yang sudah jadi dengan segmen tambahan secara mulus..."
          );

          const replaceFileWithRetry = async (
            srcPath: string,
            destPath: string
          ): Promise<boolean> => {
            for (let attempt = 0; attempt < 6; attempt++) {
              try {
                fs.renameSync(srcPath, destPath);
                return true;
              } catch {
                try {
                  fs.copyFileSync(srcPath, destPath);
                  fs.rmSync(srcPath, { force: true });
                  return true;
                } catch {
                  await new Promise((r) => setTimeout(r, 300));
                }
              }
            }
            return false;
          };

          // 1. Stitch unified roughcut.mp4 (Windows EPERM-proof: falls back cleanly to versioned filename!)
          const rawParts = [
            headPart?.rawPath,
            coreRawPath,
            tailPart?.rawPath,
          ].filter((p): p is string => Boolean(p));
          const roughProbe = await probeMedia(roughCutPath);
          const nextRoughTmp = path.join(workDir, `roughcut_v${Date.now()}.mp4`);
          await concatNormalized(
            rawParts,
            nextRoughTmp,
            roughProbe.width || 1920,
            roughProbe.height || 1080,
            Math.round(roughProbe.fps || 30),
            18
          );
          const replacedRough = await replaceFileWithRetry(nextRoughTmp, roughCutPath);
          const finalRoughCutPath = replacedRough ? roughCutPath : nextRoughTmp;

          // 2. Stitch unified final MP4 (100% preserving original rendered core!)
          if (opts.renderNow !== false && coreRenderedPath && existingPreview) {
            const finalParts = [
              headPart?.renderedPath,
              coreRenderedPath,
              tailPart?.renderedPath,
            ].filter((p): p is string => Boolean(p));
            const nextFinalTmp = path.join(deltaRoot, `final_merged_${Date.now()}.mp4`);
            await concatNormalized(
              finalParts,
              nextFinalTmp,
              prev.width || 1080,
              prev.height || 1920,
              prev.fps || 30,
              opts.exportOptions?.crf ?? 18
            );
            const replacedFinal = await replaceFileWithRetry(
              nextFinalTmp,
              existingPreview.fullPath
            );
            if (!replacedFinal) {
              throw new Error(
                `Tidak bisa menimpa "${path.basename(existingPreview.fullPath)}" karena sedang dibuka/dikunci pemutar video lain.`
              );
            }
          }

          // 3. Merge timelines seamlessly: [head (0..headDur), preservedCore (headDur..headDur+coreDur), tail (...)]
          const headDur = headPart?.actualDur ?? 0;
          const tailDur = tailPart?.actualDur ?? 0;
          const totalDur = Number((headDur + coreActualDur + tailDur).toFixed(3));
          const r3 = (v: number) => Number(Math.max(0, Math.min(totalDur, v)).toFixed(3));

          const shiftCore = (t: number) => r3(headDur + (t - coreCutStart));
          const shiftTail = (t: number) => r3(headDur + coreActualDur + t);

          const coreScenes = prev.scenes
            .filter((s) => s.endSec > coreCutStart + 0.05 && s.startSec < coreCutEnd - 0.05)
            .map((s) => ({
              ...s,
              startSec: shiftCore(Math.max(coreCutStart, s.startSec)),
              endSec: shiftCore(Math.min(coreCutEnd, s.endSec)),
            }))
            .filter((s) => s.endSec - s.startSec >= 0.15);

          const mergedScenes = [
            ...(headPart?.timeline.scenes ?? []).map((s, i) => ({
              ...s,
              id: `scene-head-${i + 1}`,
              startSec: r3(s.startSec),
              endSec: r3(Math.min(headDur, s.endSec)),
            })),
            ...coreScenes,
            ...(tailPart?.timeline.scenes ?? []).map((s, i) => ({
              ...s,
              id: `scene-tail-${i + 1}`,
              startSec: shiftTail(s.startSec),
              endSec: shiftTail(s.endSec),
            })),
          ].map((s, idx) => ({ ...s, id: `scene-${idx + 1}` }));
          if (mergedScenes.length > 0) {
            mergedScenes[0].startSec = 0;
            mergedScenes[mergedScenes.length - 1].endSec = totalDur;
          }

          const coreCaptions = prev.captions
            .filter((c) => c.endSec > coreCutStart + 0.05 && c.startSec < coreCutEnd - 0.05)
            .map((c) => {
              const words = c.words
                .filter((w) => w.endSec > coreCutStart + 0.02 && w.startSec < coreCutEnd - 0.02)
                .map((w) => {
                  const ws = shiftCore(Math.max(coreCutStart, w.startSec));
                  const we = Math.max(ws + 0.04, shiftCore(Math.min(coreCutEnd, w.endSec)));
                  return { ...w, startSec: ws, endSec: we };
                });
              return {
                ...c,
                startSec: words.length > 0 ? words[0].startSec : shiftCore(c.startSec),
                endSec: words.length > 0 ? words[words.length - 1].endSec : shiftCore(c.endSec),
                words,
              };
            })
            .filter((c) => c.words.length > 0);

          const mergedCaptions = [
            ...(headPart?.timeline.captions ?? []).map((c) => ({
              ...c,
              startSec: r3(c.startSec),
              endSec: r3(c.endSec),
              words: c.words.map((w) => ({
                ...w,
                startSec: r3(w.startSec),
                endSec: r3(w.endSec),
              })),
            })),
            ...coreCaptions,
            ...(tailPart?.timeline.captions ?? []).map((c) => ({
              ...c,
              startSec: shiftTail(c.startSec),
              endSec: shiftTail(c.endSec),
              words: c.words.map((w) => ({
                ...w,
                startSec: shiftTail(w.startSec),
                endSec: shiftTail(w.endSec),
              })),
            })),
          ].map((c, idx) => ({ ...c, id: `cap-${idx + 1}` }));

          const coreGraphics = prev.graphics
            .filter((g) => g.endSec > coreCutStart + 0.15 && g.startSec < coreCutEnd - 0.15)
            .map((g) => ({
              ...g,
              startSec: shiftCore(Math.max(coreCutStart, g.startSec)),
              endSec: shiftCore(Math.min(coreCutEnd, g.endSec)),
            }))
            .filter((g) => g.endSec - g.startSec >= 0.5);

          const mergedGraphics = [
            ...(headPart?.timeline.graphics ?? []).map((g) => ({
              ...g,
              startSec: r3(g.startSec),
              endSec: r3(g.endSec),
            })),
            ...coreGraphics,
            ...(tailPart?.timeline.graphics ?? []).map((g) => ({
              ...g,
              startSec: shiftTail(g.startSec),
              endSec: shiftTail(g.endSec),
            })),
          ].map((g, idx) => ({ ...g, id: `g-${idx + 1}` }));

          const coreShots = (prev.cameraShots ?? [])
            .filter((sh) => sh.endSec > coreCutStart + 0.05 && sh.startSec < coreCutEnd - 0.05)
            .map((sh) => ({
              ...sh,
              startSec: shiftCore(Math.max(coreCutStart, sh.startSec)),
              endSec: shiftCore(Math.min(coreCutEnd, sh.endSec)),
            }));

          const mergedShots = [
            ...(headPart?.timeline.cameraShots ?? []).map((sh) => ({
              ...sh,
              startSec: r3(sh.startSec),
              endSec: r3(sh.endSec),
            })),
            ...coreShots,
            ...(tailPart?.timeline.cameraShots ?? []).map((sh) => ({
              ...sh,
              startSec: shiftTail(sh.startSec),
              endSec: shiftTail(sh.endSec),
            })),
          ].map((sh, idx) => ({ ...sh, id: `shot-${idx + 1}` }));

          const mergedSfx = buildSfxEventsFromTimeline(mergedScenes, mergedGraphics);
          const mergedTimeline = TimelineEDLSchema.parse({
            ...prev,
            durationSec: totalDur,
            source: {
              ...prev.source,
              talkingHeadUrl: finalRoughCutPath,
            },
            sourceWindow: {
              startSec: Number(startSec.toFixed(2)),
              endSec: Number(endSec.toFixed(2)),
              masterDurationSec: Number(masterProbe.durationSec.toFixed(2)),
              masterVideoPath,
            },
            scenes: mergedScenes,
            captions: mergedCaptions,
            graphics: mergedGraphics,
            cameraShots: mergedShots,
            sfxEvents: mergedSfx,
          });
          fs.writeFileSync(timelinePath, JSON.stringify(mergedTimeline, null, 2));

          // Clean temporary delta workspace
          try {
            fs.rmSync(deltaRoot, { recursive: true, force: true });
          } catch {
            // ignore cleanup errors
          }

          this.update(
            job,
            {
              status: "completed",
              stage:
                opts.renderNow === false
                  ? "Durasi Diperbarui (Delta-Only)"
                  : "Tambahan Durasi Selesai Dirender & Disambung",
              progress: 100,
            },
            `Selesai! Bagian video lama (${overlapSec.toFixed(1)}s) dipertahankan 100% utuh, hanya bagian baru yang dirender & disambung menjadi ${totalDur.toFixed(1)}s.`
          );
          return;
        }

        this.update(
          job,
          {
            stage: `1/6 Memotong Rentang Baru ${formatTimecode(startSec)} – ${formatTimecode(endSec)}`,
            progress: 8,
          },
          `Mengambil ulang segmen [${formatTimecode(startSec)} – ${formatTimecode(endSec)}] (${(endSec - startSec).toFixed(1)}s) dari footage mentah...`
        );

        const trimmedPath = await trimVideoWindow({
          inputVideoPath: masterVideoPath,
          startSec,
          endSec,
          outputPath: path.join(workDir, "trimmed_source.mp4"),
        });

        await this.processSingleClip({
          job,
          clipLabel: "",
          progressBase: 14,
          progressSpan: 86,
          projectId: opts.projectId,
          brandId,
          workingVideoPath: trimmedPath,
          clipTitle: prev.title,
          outputStem: getOutputStemFromTimeline(prev),
          sourceWindow: {
            startSec: Number(startSec.toFixed(2)),
            endSec: Number(endSec.toFixed(2)),
            masterDurationSec: Number(masterProbe.durationSec.toFixed(2)),
            masterVideoPath,
          },
          watermark: prev.watermark,
          skipRetake: true, // Respect the exact user-chosen duration without chopping!
          skipImages: false,
          skipQa: true, // Fast turnaround when adjusting clip duration
          renderNow: opts.renderNow !== false,
          exportOptions: opts.exportOptions,
          styleMode: prev.styleMode,
          editingStyle: prev.editingStyle,
          variationSeed: prev.variationSeed,
          variantSlot: prev.variantSlot,
        });

        this.update(
          job,
          {
            status: "completed",
            stage:
              opts.renderNow === false
                ? "Rentang Baru Siap Ditinjau"
                : "Durasi Diperbarui & Render Selesai",
            progress: 100,
          },
          `Rentang video berhasil diperbarui ke ${formatTimecode(startSec)} – ${formatTimecode(endSec)}.`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.update(
          job,
          { status: "failed", stage: "Gagal", error: msg },
          `ERROR: ${msg}`
        );
      }
    })();

    return job;
  }

  startRenderOnly(
    projectId: string,
    brandIdOverride?: string,
    exportOptions?: Partial<ExportOptions>
  ): JobState {
    const paths = resolveProjectPaths(projectId);
    const timelinePath = path.join(paths.dataDir, "timeline.json");
    if (!fs.existsSync(timelinePath)) {
      throw new Error(`timeline.json tidak ditemukan untuk proyek "${projectId}".`);
    }
    const raw = JSON.parse(fs.readFileSync(timelinePath, "utf-8"));
    const timeline = TimelineEDLSchema.parse(raw);
    const brandId = brandIdOverride ?? timeline.brandId;
    const job = this.createJob("render", projectId, brandId);

    void (async () => {
      try {
        const [{ buildSfxEventsFromTimeline }, { renderFinalReel }] =
          await Promise.all([
            import("../pipeline/director.js"),
            import("../pipeline/renderer.js"),
          ]);

        const brand = loadBrandKit(brandId);
        const workDir = ensureDir(path.join(paths.dataDir, "work"));
        const outputDir = ensureDir(paths.outputDir);
        const outputStem = getOutputStemFromTimeline(timeline);
        const expExt = (exportOptions?.format ?? "mp4").toLowerCase();
        const finalPath = path.join(outputDir, `${outputStem}.mp4`);
        const expFmt = expExt.toUpperCase();

        timeline.brandId = brand.id;
        timeline.outputFileName = `${outputStem}.${expExt}`;
        const guardedTimeline = enforceTimelineEntitlements(timeline);
        Object.assign(timeline, guardedTimeline);
        if (!timeline.sfxEvents || timeline.sfxEvents.length === 0) {
          timeline.sfxEvents = buildSfxEventsFromTimeline(
            timeline.scenes,
            timeline.graphics
          );
        }
        fs.writeFileSync(timelinePath, JSON.stringify(timeline, null, 2));

        this.update(
          job,
          { stage: `Rendering ${expFmt} & Mastering -14 LUFS`, progress: 12 },
          `Merender ulang "${projectId}" -> ${expFmt} (codec: ${exportOptions?.codec ?? "libx264"}, CRF: ${exportOptions?.crf ?? 18})...`
        );

        const outPath = await renderFinalReel({
          timeline,
          brand,
          workDir,
          outputMp4Path: finalPath,
          exportOptions,
          onProgress: (pct) => {
            this.update(job, {
              stage: `Rendering ${expFmt} (${pct}%)`,
              progress: Math.min(99, 12 + Math.round(pct * 0.87)),
            });
          },
        });

        this.update(
          job,
          { status: "completed", stage: `Render ${expFmt} Selesai`, progress: 100 },
          `Video final tersimpan: ${outPath}`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.update(job, { status: "failed", stage: "Gagal", error: msg }, `ERROR: ${msg}`);
      }
    })();

    return job;
  }

  startDemo(brandId: string): JobState {
    const projectId = `demo-${brandId}`;
    const job = this.createJob("demo", projectId, brandId);

    void (async () => {
      try {
        const [
          { generateBuiltInMicroSfx },
          { buildSfxEventsFromTimeline },
          { renderFinalReel, renderSampleStills },
          { runFfmpeg },
        ] = await Promise.all([
          import("../pipeline/audio.js"),
          import("../pipeline/director.js"),
          import("../pipeline/renderer.js"),
          import("../utils/ffmpeg.js"),
        ]);

        const brand = loadBrandKit(brandId);
        const projectDir = ensureDir(path.join(getProjectsDir(), projectId));
        const workDir = ensureDir(path.join(projectDir, "work"));
        const qaDir = ensureDir(path.join(projectDir, "qa"));
        const timelinePath = path.join(projectDir, "timeline.json");
        const finalPath = path.join(projectDir, "final.mp4");

        generateBuiltInMicroSfx(false);

        this.update(
          job,
          { stage: "1/3 Membuat Footage Studio Sintetis", progress: 15 },
          `Menjalankan Demo Offline dengan tema "${brand.name}"...`
        );

        const demoInputPath = path.join(workDir, "demo_source.mp4");
        await runFfmpeg([
          "-f",
          "lavfi",
          "-i",
          "color=c=#2A2623:s=1080x1920:r=30:d=9,format=yuv420p,geq=lum='p(X,Y)+18*sin(Y/260)+12*cos((X-540)/260)':cb=128:cr=128",
          "-f",
          "lavfi",
          "-i",
          "sine=frequency=220:sample_rate=48000:duration=9,volume=-26dB",
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-crf",
          "20",
          "-c:a",
          "aac",
          "-b:a",
          "128k",
          demoInputPath,
        ]);

        const scenes: TimelineEDL["scenes"] = [
          {
            id: "scene-1",
            startSec: 0,
            endSec: 4.5,
            layout: "editorial-split",
            zoom: { from: 1.0, to: 1.04 },
            sfxOnEnter: "none",
          },
          {
            id: "scene-2",
            startSec: 4.5,
            endSec: 9.0,
            layout: "talking-head",
            zoom: { from: 1.01, to: 1.06 },
            sfxOnEnter: "air_whoosh",
          },
        ];

        const graphics: TimelineEDL["graphics"] = [
          {
            id: "g-hook",
            type: "keyword-callout",
            startSec: 0.2,
            endSec: 2.4,
            position: "top",
            eyebrow: "SYSTEM OVER HUSTLE",
            primaryText: "BANGUN",
            serifWord: "sistem,",
            accentWord: "BUKAN LEMBUR",
            treatment: "mask-rise",
            sfx: "air_whoosh",
          },
          {
            id: "g-flow",
            type: "process-flow",
            startSec: 2.5,
            endSec: 4.4,
            position: "top",
            steps: [
              { label: "Input footage mentah", icon: "Mic", revealOffsetSec: 0 },
              { label: "AI susun ritme & visual", icon: "Layers", revealOffsetSec: 0.35 },
              { label: "Render siap publikasi", icon: "Check", revealOffsetSec: 0.72 },
            ],
            sfx: "mech_tick",
          },
          {
            id: "g-metric",
            type: "animated-metric",
            startSec: 4.9,
            endSec: 8.6,
            position: "upper-mid",
            eyebrow: "WAKTU PRODUKSI",
            prefix: "",
            fromValue: 1,
            toValue: 10,
            suffix: "x",
            decimals: 0,
            label: "lebih efisien tanpa efek berlebihan",
            sfx: "counter_click",
          },
        ];

        const timeline: TimelineEDL = {
          version: "1.0",
          projectId,
          brandId: brand.id,
          styleMode: "static",
          editingStyle: "brand-default",
          variationSeed: 0,
          fps: 30,
          width: 1080,
          height: 1920,
          durationSec: 9,
          source: {
            talkingHeadUrl: demoInputPath,
            sourceAspect: "9:16",
            faceCenterX: 0.5,
            faceCenterY: 0.38,
          },
          scenes,
          cameraShots: [],
          captions: [
            {
              id: "cap-1",
              startSec: 0.2,
              endSec: 2.5,
              words: [
                { text: "Kebanyakan", startSec: 0.2, endSec: 0.8, style: "normal" },
                { text: "kreator", startSec: 0.8, endSec: 1.3, style: "serif" },
                { text: "habis", startSec: 1.3, endSec: 1.8, style: "normal" },
                { text: "waktu", startSec: 1.8, endSec: 2.1, style: "accent" },
                { text: "di", startSec: 2.1, endSec: 2.25, style: "normal" },
                { text: "editing.", startSec: 2.25, endSec: 2.5, style: "accent" },
              ],
            },
            {
              id: "cap-2",
              startSec: 2.6,
              endSec: 4.4,
              words: [
                { text: "Padahal", startSec: 2.6, endSec: 3.1, style: "serif" },
                { text: "sistem", startSec: 3.1, endSec: 3.6, style: "accent" },
                { text: "bisa", startSec: 3.6, endSec: 3.9, style: "normal" },
                { text: "otomasi", startSec: 3.9, endSec: 4.4, style: "normal" },
              ],
            },
            {
              id: "cap-3",
              startSec: 4.7,
              endSec: 8.6,
              words: [
                { text: "Hasilnya", startSec: 4.7, endSec: 5.4, style: "normal" },
                { text: "tetap", startSec: 5.4, endSec: 6.0, style: "serif" },
                { text: "bersih,", startSec: 6.0, endSec: 6.7, style: "accent" },
                { text: "tenang,", startSec: 6.7, endSec: 7.5, style: "normal" },
                { text: "dan", startSec: 7.5, endSec: 7.9, style: "normal" },
                { text: "profesional.", startSec: 7.9, endSec: 8.6, style: "serif" },
              ],
            },
          ],
          graphics,
          sfxEvents: buildSfxEventsFromTimeline(scenes, graphics),
        };

        fs.writeFileSync(timelinePath, JSON.stringify(timeline, null, 2));

        this.update(
          job,
          { stage: "2/3 Merender Sample QA Stills", progress: 35 },
          "Merender 3 frame QA untuk preview cepat..."
        );
        await renderSampleStills({
          timeline,
          brand,
          timestampsSec: [1.3, 3.6, 6.8],
          outDir: qaDir,
        });

        this.update(
          job,
          { stage: "3/3 Render 1080×1920 & Mastering -14 LUFS", progress: 50 },
          "Merender video demo 1080×1920 + micro-SFX..."
        );
        await renderFinalReel({
          timeline,
          brand,
          workDir,
          outputMp4Path: finalPath,
          onProgress: (pct) => {
            this.update(job, {
              stage: `3/3 Rendering Demo (${pct}%)`,
              progress: Math.min(99, 50 + Math.round(pct * 0.49)),
            });
          },
        });

        this.update(
          job,
          { status: "completed", stage: "Demo Selesai", progress: 100 },
          `Demo "${brand.name}" berhasil dirender!`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.update(job, { status: "failed", stage: "Gagal", error: msg }, `ERROR: ${msg}`);
      }
    })();

    return job;
  }
}

export const jobManager = new JobManager();
