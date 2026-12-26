import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { Command } from "commander";
import { resolveHybridIllustrations } from "./pipeline/assets.js";
import {
  extractAndPolishVoice,
  generateBuiltInMicroSfx,
  resolveBgmFile,
} from "./pipeline/audio.js";
import { indexBRollFolder } from "./pipeline/broll.js";
import {
  detectBestHighlightWindow,
  formatTimecode,
  parseTimecode,
  trimVideoWindow,
} from "./pipeline/clipper.js";
import {
  buildSfxEventsFromTimeline,
  directTimeline,
} from "./pipeline/director.js";
import {
  analyzeFraming,
  detectAndTrackCameraShots,
} from "./pipeline/framing.js";
import {
  renderFinalReel,
  renderSampleStills,
  startLocalMediaServer,
} from "./pipeline/renderer.js";
import { performRoughCut } from "./pipeline/roughcut.js";
import { transcribeAudio } from "./pipeline/stt.js";
import { runVisualQa } from "./pipeline/visualQa.js";
import { TimelineEDLSchema, type TimelineEDL } from "./schema/timeline.js";
import {
  PRESETS_DIR,
  PROJECTS_DIR,
  ensureDir,
  listBrandIds,
  loadBrandKit,
} from "./utils/config.js";
import { probeMedia, runFfmpeg } from "./utils/ffmpeg.js";

const program = new Command();

program
  .name("auto-editor")
  .description(
    "Internal AI Agent Video Editor — editorial talking-head Reels/Shorts/TikTok"
  )
  .version("0.2.0");

function resolveProjectPaths(projectId: string) {
  const projectDir = ensureDir(path.join(PROJECTS_DIR, projectId));
  const workDir = ensureDir(path.join(projectDir, "work"));
  const qaDir = ensureDir(path.join(projectDir, "qa"));
  const timelinePath = path.join(projectDir, "timeline.json");
  const finalPath = path.join(projectDir, "final.mp4");
  return { projectDir, workDir, qaDir, timelinePath, finalPath };
}

function loadProjectTimeline(projectId: string): {
  timeline: TimelineEDL;
  paths: ReturnType<typeof resolveProjectPaths>;
} {
  const paths = resolveProjectPaths(projectId);
  if (!fs.existsSync(paths.timelinePath)) {
    throw new Error(
      `Timeline not found at ${paths.timelinePath}. Run "auto-editor run <video>" first.`
    );
  }
  const raw = JSON.parse(fs.readFileSync(paths.timelinePath, "utf-8"));
  const timeline = TimelineEDLSchema.parse(raw);
  return { timeline, paths };
}

/**
 * 1. FULL END-TO-END PIPELINE
 */
program
  .command("run")
  .argument("<video>", "Path to raw talking-head video (9:16 or 16:9)")
  .option("-b, --brand <brandId>", "Brand kit ID or JSON path", "warm-paper")
  .option("-p, --project <projectId>", "Project ID (defaults to video basename)")
  .option("--broll <dir>", "Optional folder containing B-roll clips")
  .option("--bgm <file>", "Optional custom BGM audio file")
  .option("--stt <provider>", "Override STT provider (groq|deepgram|openai|gemini)")
  .option("--clip-start <mm:ss>", "Manual clip start timecode (before STT)")
  .option("--clip-end <mm:ss>", "Manual clip end timecode (before STT)")
  .option("--target-sec <seconds>", "Target highlight length for AI pre-cut", "60")
  .option("--no-auto-highlight", "Disable AI pre-cut before Groq STT")
  .option("--skip-retake", "Skip AI retake selection (silence cut only)", false)
  .option("--skip-images", "Disable Gemini Image fallback (100% Lucide SVG)", false)
  .option("--skip-qa", "Skip automated Gemini Vision QA pass", false)
  .option("--no-render", "Stop after generating timeline.json for Studio/chat tweaking")
  .action(async (videoArg: string, opts) => {
    const rawVideoPath = path.resolve(videoArg);
    if (!fs.existsSync(rawVideoPath)) {
      throw new Error(`Input video not found: ${rawVideoPath}`);
    }

    const brand = loadBrandKit(opts.brand);
    const projectId =
      opts.project ??
      path
        .basename(rawVideoPath, path.extname(rawVideoPath))
        .replace(/[^a-zA-Z0-9_-]+/g, "-")
        .toLowerCase();

    const { workDir, qaDir, timelinePath, finalPath } =
      resolveProjectPaths(projectId);

    console.log(`\n[Auto Editor] Project: ${projectId} | Brand: ${brand.name} (${brand.id})`);
    generateBuiltInMicroSfx(false);

    // Stage 0 (FIRST — before Groq STT): Manual trim or AI Agent Pre-Cut
    let workingVideoPath = rawVideoPath;
    const rawProbe = await probeMedia(rawVideoPath);
    const manualStart = parseTimecode(opts.clipStart);
    const manualEnd = parseTimecode(opts.clipEnd);
    const targetSec = Number(opts.targetSec) || 60;

    if (manualStart !== null || manualEnd !== null) {
      const startSec = Math.max(0, manualStart ?? 0);
      const endSec = Math.min(
        rawProbe.durationSec,
        manualEnd !== null && manualEnd > startSec
          ? manualEnd
          : Math.min(rawProbe.durationSec, startSec + targetSec)
      );
      console.log(
        `0/6 Trimming manually to ${formatTimecode(startSec)} - ${formatTimecode(endSec)} (before Groq STT)...`
      );
      workingVideoPath = await trimVideoWindow({
        inputVideoPath: rawVideoPath,
        startSec,
        endSec,
        outputPath: path.join(workDir, "trimmed_source.mp4"),
      });
    } else if (
      opts.autoHighlight !== false &&
      rawProbe.durationSec > targetSec + 20
    ) {
      console.log(
        `0/6 Video is ${formatTimecode(rawProbe.durationSec)}. Running AI Agent Pre-Cut (~${targetSec}s) before Groq STT...`
      );
      const hl = await detectBestHighlightWindow({
        inputVideoPath: rawVideoPath,
        workDir,
        targetDurationSec: targetSec,
      });
      console.log(
        `    -> Selected [${formatTimecode(hl.startSec)} - ${formatTimecode(hl.endSec)}]: "${hl.title}"`
      );
      workingVideoPath = await trimVideoWindow({
        inputVideoPath: rawVideoPath,
        startSec: hl.startSec,
        endSec: hl.endSec,
        outputPath: path.join(workDir, "trimmed_source.mp4"),
      });
    }

    // Stage 1: Voice polish on trimmed clip only
    console.log("1/6 Extracting & polishing voice audio (FFmpeg)...");
    const polishedVoicePath = path.join(workDir, "voice_polished.wav");
    await extractAndPolishVoice(workingVideoPath, polishedVoicePath);

    // Stage 2: Word-level STT on trimmed clip only
    console.log("2/6 Transcribing with word-level timestamps...");
    const transcript = await transcribeAudio({
      inputAudioOrVideo: polishedVoicePath,
      workDir,
      brand,
      providerOverride: opts.stt,
      onLog: (m) => console.log(`    -> ${m}`),
    });
    fs.writeFileSync(
      path.join(workDir, "transcript_raw.json"),
      JSON.stringify(transcript, null, 2)
    );
    console.log(
      `    -> ${transcript.words.length} words transcribed via ${transcript.provider}`
    );

    // Stage 3: Rough-cut (silence + AI retake removal) & Framing & B-Roll Index
    console.log("3/6 Running semantic rough-cut, framing analysis & B-roll indexing...");
    const roughCut = await performRoughCut({
      rawVideoPath: workingVideoPath,
      polishedVoicePath,
      transcript,
      brand,
      workDir,
      skipAiRetake: Boolean(opts.skipRetake),
    });
    console.log(
      `    -> Kept ${roughCut.keptSegments.length} segments (${roughCut.durationSec.toFixed(1)}s, trimmed ${roughCut.removedSec.toFixed(1)}s)`
    );

    const [framing, brollClips] = await Promise.all([
      analyzeFraming({ videoPath: roughCut.roughCutVideoPath, workDir }),
      opts.broll
        ? indexBRollFolder({ brollDir: path.resolve(opts.broll), workDir })
        : Promise.resolve([]),
    ]);
    console.log(
      `    -> Aspect: ${framing.sourceAspect} | Face anchor: (${framing.faceCenterX}, ${framing.faceCenterY}) | B-roll clips: ${brollClips.length}`
    );

    // Stage 4: AI Director + Hybrid Assets
    console.log("4/6 Directing scenes, captions, motion graphics & SFX (Gemini)...");
    const bgmPath = opts.bgm
      ? path.resolve(opts.bgm)
      : resolveBgmFile(brand.audio.bgmMood);

    let timeline = await directTimeline({
      projectId,
      talkingHeadUrl: roughCut.roughCutVideoPath,
      durationSec: roughCut.durationSec,
      transcript: roughCut.remappedTranscript,
      framing,
      brand,
      brollClips,
      bgmPath,
    });

    timeline = await resolveHybridIllustrations({
      timeline,
      brand,
      workDir,
      skipImageGen: Boolean(opts.skipImages),
    });

    if (framing.sourceAspect === "16:9" || framing.sourceAspect === "other") {
      timeline.cameraShots = await detectAndTrackCameraShots({
        videoPath: roughCut.roughCutVideoPath,
        fallbackX: framing.faceCenterX,
        fallbackY: framing.faceCenterY,
        workDir,
      });
    }

    fs.writeFileSync(timelinePath, JSON.stringify(timeline, null, 2));
    console.log(
      `    -> Directed ${timeline.scenes.length} scenes, ${timeline.graphics.length} graphics, ${timeline.sfxEvents.length} SFX cues.`
    );

    // Stage 5: Visual QA self-critique
    if (!opts.skipQa) {
      console.log("5/6 Running Visual QA keyframe inspection...");
      const qa = await runVisualQa({ timeline, brand, qaDir });
      timeline = qa.timeline;
      // Re-sync SFX if any graphic was removed during QA
      timeline.sfxEvents = buildSfxEventsFromTimeline(
        timeline.scenes,
        timeline.graphics
      );
      fs.writeFileSync(timelinePath, JSON.stringify(timeline, null, 2));
      for (const issue of qa.report) {
        console.log(
          `    [${issue.severity.toUpperCase()} @ ${issue.timeSec.toFixed(1)}s] ${issue.summary}${issue.fixApplied ? ` -> FIXED: ${issue.fixApplied}` : ""}`
        );
      }
    } else {
      console.log("5/6 Visual QA skipped.");
    }

    // Stage 6: Final Render
    if (opts.render === false) {
      console.log(`\nTimeline ready at: ${timelinePath}`);
      console.log(`Preview in Studio: npm.cmd run cli -- studio ${projectId}`);
      console.log(`Render later:      npm.cmd run cli -- render ${projectId}`);
      return;
    }

    console.log("6/6 Rendering 1080x1920 video & mastering audio (-14 LUFS)...");
    let lastLogged = -10;
    await renderFinalReel({
      timeline,
      brand,
      workDir,
      outputMp4Path: finalPath,
      onProgress: (pct) => {
        if (pct >= lastLogged + 10 || pct === 100) {
          lastLogged = pct;
          process.stdout.write(`\r    Render progress: ${pct}%`);
        }
      },
    });
    console.log(`\n\nDone! Final video saved to: ${finalPath}`);
  });

/**
 * 2. RE-RENDER FROM EXISTING / TWEAKED timeline.json
 */
program
  .command("render")
  .argument("<projectId>", "Project ID under projects/")
  .option("-b, --brand <brandId>", "Override brand kit ID")
  .action(async (projectId: string, opts) => {
    const { timeline, paths } = loadProjectTimeline(projectId);
    const brand = loadBrandKit(opts.brand ?? timeline.brandId);
    timeline.sfxEvents = buildSfxEventsFromTimeline(
      timeline.scenes,
      timeline.graphics
    );

    console.log(`[Auto Editor] Rendering project "${projectId}" with brand "${brand.name}"...`);
    let lastLogged = -10;
    await renderFinalReel({
      timeline,
      brand,
      workDir: paths.workDir,
      outputMp4Path: paths.finalPath,
      onProgress: (pct) => {
        if (pct >= lastLogged + 10 || pct === 100) {
          lastLogged = pct;
          process.stdout.write(`\r    Render progress: ${pct}%`);
        }
      },
    });
    console.log(`\n\nDone! Final video saved to: ${paths.finalPath}`);
  });

/**
 * 3. RUN VISUAL QA ON EXISTING PROJECT
 */
program
  .command("qa")
  .argument("<projectId>", "Project ID under projects/")
  .action(async (projectId: string) => {
    const { timeline, paths } = loadProjectTimeline(projectId);
    const brand = loadBrandKit(timeline.brandId);
    console.log(`[Auto Editor] Running Visual QA on "${projectId}"...`);
    const qa = await runVisualQa({ timeline, brand, qaDir: paths.qaDir });
    fs.writeFileSync(paths.timelinePath, JSON.stringify(qa.timeline, null, 2));
    for (const issue of qa.report) {
      console.log(
        `  [${issue.severity.toUpperCase()} @ ${issue.timeSec.toFixed(1)}s] ${issue.summary}${issue.fixApplied ? ` -> FIXED: ${issue.fixApplied}` : ""}`
      );
    }
    console.log(`QA stills saved in: ${paths.qaDir}`);
  });

/**
 * 4. LAUNCH REMOTION STUDIO PREVIEW FOR A PROJECT
 */
program
  .command("studio")
  .argument("<projectId>", "Project ID under projects/")
  .option("-b, --brand <brandId>", "Override brand kit ID")
  .action(async (projectId: string, opts) => {
    const { timeline, paths } = loadProjectTimeline(projectId);
    const brand = loadBrandKit(opts.brand ?? timeline.brandId);
    const server = await startLocalMediaServer();

    const mappedTimeline: TimelineEDL = {
      ...timeline,
      source: {
        ...timeline.source,
        talkingHeadUrl: timeline.source.talkingHeadUrl
          ? server.registerFile(timeline.source.talkingHeadUrl)
          : "",
      },
      scenes: timeline.scenes.map((s) => ({
        ...s,
        brollPath: s.brollPath ? server.registerFile(s.brollPath) : undefined,
      })),
      graphics: timeline.graphics.map((g) =>
        g.type === "floating-insight" && g.imagePath
          ? { ...g, imagePath: server.registerFile(g.imagePath) }
          : g
      ),
    };

    const propsFile = path.join(paths.workDir, "studio_props.json");
    fs.writeFileSync(
      propsFile,
      JSON.stringify({ timeline: mappedTimeline, brand, playAudioInPreview: true }, null, 2)
    );

    console.log(`[Auto Editor] Media server listening at ${server.baseUrl}`);
    console.log(`[Auto Editor] Opening Remotion Studio for "${projectId}"...`);

    const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
    const child = spawn(
      npxCmd,
      ["remotion", "studio", "src/remotion/index.ts", `--props=${propsFile}`],
      { stdio: "inherit", shell: false }
    );

    child.on("exit", async () => {
      await server.close();
    });
  });

/**
 * 5. BRAND KIT MANAGEMENT
 */
program
  .command("brands")
  .description("List all available multi-creator Brand Kits")
  .action(() => {
    const ids = listBrandIds();
    console.log("\nAvailable Brand Kits (presets/brands/):\n");
    for (const id of ids) {
      const b = loadBrandKit(id);
      console.log(
        `  - ${b.id.padEnd(18)} | ${b.name} (${b.register}, ${b.intensity}) — ${b.description}`
      );
    }
    console.log("");
  });

program
  .command("init-brand")
  .argument("<newBrandId>", "New creator/client brand ID (slug)")
  .option("--from <templateId>", "Starter template to copy", "warm-paper")
  .option("--handle <handle>", "Creator social handle", "@newcreator")
  .action((newBrandId: string, opts) => {
    const base = loadBrandKit(opts.from);
    const outPath = path.join(PRESETS_DIR, `${newBrandId}.json`);
    if (fs.existsSync(outPath)) {
      throw new Error(`Brand kit already exists: ${outPath}`);
    }
    const created = {
      ...base,
      id: newBrandId,
      name: newBrandId
        .split(/[-_]+/)
        .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
        .join(" "),
      creatorHandle: opts.handle,
    };
    fs.writeFileSync(outPath, JSON.stringify(created, null, 2));
    console.log(`Created new Brand Kit: ${outPath}`);
  });

/**
 * 6. SYNTHESIZE BUILT-IN MICRO-SFX
 */
program
  .command("gen-sfx")
  .description("Generate built-in tactile micro-SFX WAV files")
  .action(() => {
    const files = generateBuiltInMicroSfx(true);
    console.log(`Generated ${files.length} built-in micro-SFX files:`);
    for (const f of files) console.log(`  - ${f}`);
  });

/**
 * 7. OFFLINE END-TO-END DEMO & RENDER VERIFICATION (ZERO API KEYS REQUIRED)
 */
program
  .command("demo")
  .description("Generate a synthetic talking-head demo and render a full 1080x1920 sample reel")
  .option("-b, --brand <brandId>", "Brand kit to test", "warm-paper")
  .action(async (opts) => {
    const brand = loadBrandKit(opts.brand);
    const projectId = `demo-${brand.id}`;
    const { workDir, qaDir, timelinePath, finalPath } =
      resolveProjectPaths(projectId);

    console.log(`\n[Auto Editor Demo] Building offline demo with brand "${brand.name}"...`);
    generateBuiltInMicroSfx(false);

    // Synthesize a clean 9-second vertical studio test clip with subtle tone via FFmpeg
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

    console.log("Rendering 3 sample QA frames...");
    const stills = await renderSampleStills({
      timeline,
      brand,
      timestampsSec: [1.3, 3.6, 6.8],
      outDir: qaDir,
    });
    for (const s of stills) console.log(`  - Still: ${s.path}`);

    console.log("Rendering final 1080x1920 MP4 + -14 LUFS audio mix...");
    let lastLogged = -10;
    await renderFinalReel({
      timeline,
      brand,
      workDir,
      outputMp4Path: finalPath,
      onProgress: (pct) => {
        if (pct >= lastLogged + 10 || pct === 100) {
          lastLogged = pct;
          process.stdout.write(`\r    Render progress: ${pct}%`);
        }
      },
    });
    console.log(`\n\nDemo complete!\n  Video: ${finalPath}\n  EDL:   ${timelinePath}`);
  });

program.parseAsync(process.argv).catch((err) => {
  console.error(`\n[Auto Editor Error] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
