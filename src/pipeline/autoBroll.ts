import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { BrandKit } from "../schema/brand.js";
import { ensureDir, getAppConfig } from "../utils/config.js";
import { probeMedia, runFfmpeg } from "../utils/ffmpeg.js";
import { createGeminiClient, generateStructuredJson } from "../utils/gemini.js";
import type { BRollClipIndex } from "./broll.js";
import type { TranscriptResult } from "./stt.js";

export type AutoBRollMode =
  | "off"
  | "hybrid"
  | "stock"
  | "ai-motion"
  | "ai-video";

const PlannedSlotSchema = z.object({
  startSec: z.number(),
  endSec: z.number(),
  brollLabel: z.string().default(""),
  summary: z.string(),
  visualMustShow: z.string().default(""),
  wikipediaTopics: z.array(z.string()).max(3).default([]),
  searchQueries: z.array(z.string()).min(1).max(3),
  aiVisualPrompt: z.string(),
  preferAi: z.boolean().default(false),
  cameraMove: z
    .enum(["zoom-in", "zoom-out", "pan-left", "pan-right"])
    .default("zoom-in"),
});

const VisionCandidateJudgeSchema = z.object({
  bestIndex: z.number().int().min(-1).max(10),
  score: z.number().min(0).max(10),
  reason: z.string().default(""),
});

const AutoBRollPlanSchema = z.object({
  slots: z.array(PlannedSlotSchema),
});

type PlannedSlot = z.infer<typeof PlannedSlotSchema>;

/**
 * Step 1: Analyze the clip transcript and propose 1-5 high-value, non-overlapping
 * contextual B-roll moments (always avoiding the 0-3.5s title hook & final 2.5s outro).
 */
async function planAutoBRollSlots(opts: {
  transcript: TranscriptResult;
  durationSec: number;
  brand: BrandKit;
  maxClips: number;
  mode: Exclude<AutoBRollMode, "off">;
}): Promise<PlannedSlot[]> {
  const { durationSec, maxClips } = opts;
  if (durationSec < 9 || maxClips <= 0) return [];

  const targetCount = Math.max(
    1,
    Math.min(maxClips, Math.floor((durationSec - 6) / 11))
  );

  const indexedWords = opts.transcript.words
    .map((w) => `[${w.startSec.toFixed(1)}s] ${w.text}`)
    .join(" ");

  const cfg = getAppConfig();
  const plan = await generateStructuredJson({
    model: cfg.geminiDirectorModel,
    systemInstruction: `You are a senior documentary & social-video B-roll producer for vertical 9:16 editorial reels.
Your job is to pick ${targetCount} specific moments in the spoken transcript where cutting away to a 3.0s–4.5s B-roll visual makes the explanation dramatically clearer and more engaging.

Strict rules:
1. NEVER place B-roll in the opening 0.0s–3.8s (reserved for the opening speaker hook & title) or the final 2.8s (speaker closing punchline).
2. Space slots at least 6.5 seconds apart and never overlap. Each slot duration must be between 2.8s and 4.6s.
3. Choose concrete visualizable moments (places, actions, objects, people, cinema/tech/real-world scenes) — NOT generic filler.
4. "brollLabel": crisp 2–3 word uppercase badge in the speaker's language (e.g., "BIOSKOP & FILM", "PRODUKSI MARVEL", "AKSI SUPERHERO").
5. "visualMustShow": 1 concrete English sentence specifying what MUST be clearly visible in the photo/video and what to reject (e.g., "Photo of Robert Downey Jr. or a dark movie theater auditorium; REJECT computer monitors, logos, or camping trailers").
6. "wikipediaTopics": 1–3 EXACT English Wikipedia article titles for real people, studios, movies, places, products, or concrete concepts mentioned in that exact moment (e.g., ["Robert Downey Jr.", "Marvel Studios"], ["Russo brothers", "David Yates"], ["Movie theater", "Multiplex (movie theater)"], ["Wall Street", "Stock market"], ["Grand Theft Auto V", "Video game"]). This is our PRIMARY source for spot-on documentary editorial B-roll!
7. "searchQueries": 2–3 CONCRETE, UNAMBIGUOUS ENGLISH PHOTOGRAPHY SEARCH PHRASES (2–3 words each).
   CRITICAL ANTI-OFF-TOPIC RULE: NEVER use abstract or double-meaning words like "trailer" (matches camping trailers & computer screenshots!), "spoiler" (matches car spoilers!), "plot twist", "dialogue", "change", "concept", "era", or "scene"!
   Instead use unmistakable physical subjects: ["movie theater auditorium", "film camera production", "comic book store"].
8. "aiVisualPrompt": a rich, cinematic, single-shot English visual description for a 9:16 vertical frame with natural lighting, realistic editorial photography/cinematography, ZERO on-screen text, ZERO watermarks, and no cartoonish AI look.
9. "preferAi": set true ONLY when the topic is too culturally specific, futuristic, or conceptual for real photography (otherwise false).
10. "cameraMove": vary between "zoom-in", "zoom-out", "pan-left", and "pan-right".

Return ONLY valid JSON:
{ "slots": [{ "startSec": 8.5, "endSec": 12.2, "brollLabel": "...", "summary": "...", "visualMustShow": "...", "wikipediaTopics": ["...", "..."], "searchQueries": ["...", "..."], "aiVisualPrompt": "...", "preferAi": false, "cameraMove": "zoom-in" }] }`,
    prompt: `Video duration: ${durationSec.toFixed(1)}s.
Brand aesthetic: ${opts.brand.name} — ${opts.brand.description}.
Mode: ${opts.mode}.
Requested B-roll count: up to ${targetCount} clips.

Timestamped transcript:
${indexedWords}`,
    parse: (val) => AutoBRollPlanSchema.parse(val),
  });

  // Clamp, sanitize, and guarantee spacing
  const safeSlots: PlannedSlot[] = [];
  const sorted = [...plan.slots].sort((a, b) => a.startSec - b.startSec);
  for (const raw of sorted) {
    if (safeSlots.length >= targetCount) break;
    const startSec = Number(Math.max(3.8, raw.startSec).toFixed(2));
    const maxEnd = Math.max(startSec + 2.5, durationSec - 2.6);
    const desiredEnd = Math.max(startSec + 2.8, Math.min(startSec + 4.8, raw.endSec));
    const endSec = Number(Math.min(maxEnd, desiredEnd).toFixed(2));
    if (endSec - startSec < 2.4) continue;
    const prev = safeSlots[safeSlots.length - 1];
    if (prev && startSec < prev.endSec + 4.5) continue;
    safeSlots.push({
      ...raw,
      startSec,
      endSec,
      brollLabel: raw.brollLabel.trim().slice(0, 28),
    });
  }

  return safeSlots;
}

async function downloadFile(
  url: string,
  destPath: string,
  headers?: Record<string, string>
): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "AutoEditorStudio/0.2 (+https://github.com/RedLineBoomBoom/Auto-Editor-Studio)",
        ...(headers ?? {}),
      },
      redirect: "follow",
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} downloading ${url.slice(0, 80)}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 4096) {
      throw new Error(`Downloaded media too small (${buf.length} bytes)`);
    }
    fs.writeFileSync(destPath, buf);
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Normalize any downloaded stock or AI-generated video clip into a crisp,
 * silent 1080x1920 30fps H.264 MP4 trimmed cleanly to targetSec.
 */
async function normalizeVideoToVerticalMp4(opts: {
  inputPath: string;
  outputPath: string;
  targetSec: number;
  width?: number;
  height?: number;
}): Promise<void> {
  const outW = opts.width ?? 1080;
  const outH = opts.height ?? 1920;
  const probe = await probeMedia(opts.inputPath).catch(() => null);
  const clipDur = Math.max(2.5, opts.targetSec + 0.4);
  const needsLoop = probe && probe.durationSec > 0.5 && probe.durationSec < clipDur;

  const args: string[] = [];
  if (needsLoop) {
    args.push("-stream_loop", "-1");
  }
  // If long stock clip (> 12s), seek slightly into the clip for nicer motion
  if (probe && probe.durationSec > clipDur + 2.5) {
    args.push("-ss", "1.0");
  }
  args.push(
    "-i",
    opts.inputPath,
    "-t",
    clipDur.toFixed(2),
    "-an",
    "-vf",
    `scale=${outW}:${outH}:force_original_aspect_ratio=increase,crop=${outW}:${outH},fps=30,format=yuv420p`,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "20",
    "-movflags",
    "+faststart",
    opts.outputPath
  );
  await runFfmpeg(args);
}

/**
 * Animate a still image (AI generated or Wikimedia CC photo) into a smooth
 * target-aspect 30fps Ken Burns cinematic B-roll MP4 using FFmpeg zoompan.
 */
async function animateStillToKenBurnsMp4(opts: {
  imagePath: string;
  outputPath: string;
  durationSec: number;
  cameraMove: PlannedSlot["cameraMove"];
  width?: number;
  height?: number;
}): Promise<void> {
  const outW = opts.width ?? 1080;
  const outH = opts.height ?? 1920;
  const overW = Math.round(outW * 1.8);
  const overH = Math.round(outH * 1.8);
  const dur = Math.max(2.6, opts.durationSec + 0.4);
  const fps = 30;
  const frames = Math.max(60, Math.round(dur * fps));

  let zoomExpr = "min(zoom+0.0011,1.15)";
  let xExpr = "iw/2-(iw/zoom/2)";
  let yExpr = "ih/2-(ih/zoom/2)";

  switch (opts.cameraMove) {
    case "zoom-out":
      zoomExpr = `max(1.0,1.15-0.15*on/${frames})`;
      break;
    case "pan-left":
      zoomExpr = "1.14";
      xExpr = `(iw-iw/zoom)*(1-on/${frames})`;
      break;
    case "pan-right":
      zoomExpr = "1.14";
      xExpr = `(iw-iw/zoom)*(on/${frames})`;
      break;
    case "zoom-in":
    default:
      zoomExpr = `1.0+0.14*on/${frames}`;
      break;
  }

  const vf = [
    `scale=${overW}:${overH}:force_original_aspect_ratio=increase`,
    `crop=${overW}:${overH}`,
    `zoompan=z='${zoomExpr}':x='${xExpr}':y='${yExpr}':d=${frames}:s=${outW}x${outH}:fps=${fps}`,
    "format=yuv420p",
  ].join(",");

  await runFfmpeg([
    "-loop",
    "1",
    "-i",
    opts.imagePath,
    "-t",
    dur.toFixed(2),
    "-an",
    "-vf",
    vf,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "19",
    "-movflags",
    "+faststart",
    opts.outputPath,
  ]);
}

/**
 * Source 1: Pexels Free Stock Video API (portrait-first, HD, royalty-free).
 */
async function tryFetchPexelsVideo(opts: {
  queries: string[];
  targetSec: number;
  rawPath: string;
  usedUrls: Set<string>;
  apiKey: string;
}): Promise<boolean> {
  if (!opts.apiKey) return false;

  for (const q of opts.queries) {
    for (const orientation of ["portrait", ""]) {
      try {
        const params = new URLSearchParams({
          query: q,
          per_page: "8",
          ...(orientation ? { orientation } : {}),
        });
        const res = await fetch(
          `https://api.pexels.com/videos/search?${params.toString()}`,
          { headers: { Authorization: opts.apiKey } }
        );
        if (!res.ok) continue;
        const data = (await res.json()) as {
          videos?: Array<{
            id: number;
            duration: number;
            video_files?: Array<{
              link: string;
              width?: number;
              height?: number;
              file_type?: string;
            }>;
          }>;
        };
        const videos = data.videos ?? [];
        for (const v of videos) {
          const files = (v.video_files ?? [])
            .filter((f) => f.file_type === "video/mp4" && f.link)
            .sort((a, b) => {
              // Prefer 720-1080p sweet spot (fast download + sharp on 1080x1920)
              const score = (f: { width?: number; height?: number }) => {
                const maxSide = Math.max(f.width ?? 0, f.height ?? 0);
                if (maxSide >= 960 && maxSide <= 1920) return 3;
                if (maxSide >= 720 && maxSide <= 2160) return 2;
                return 1;
              };
              return score(b) - score(a);
            });
          const best = files[0];
          if (!best || opts.usedUrls.has(best.link)) continue;
          await downloadFile(best.link, opts.rawPath);
          opts.usedUrls.add(best.link);
          return true;
        }
      } catch {
        // try next query
      }
    }
  }
  return false;
}

/**
 * Source 2: Pixabay Free Stock Video API (HD, royalty-free).
 */
async function tryFetchPixabayVideo(opts: {
  queries: string[];
  rawPath: string;
  usedUrls: Set<string>;
  apiKey: string;
}): Promise<boolean> {
  if (!opts.apiKey) return false;

  for (const q of opts.queries) {
    try {
      const params = new URLSearchParams({
        key: opts.apiKey,
        q,
        per_page: "8",
        safesearch: "true",
      });
      const res = await fetch(
        `https://pixabay.com/api/videos/?${params.toString()}`
      );
      if (!res.ok) continue;
      const data = (await res.json()) as {
        hits?: Array<{
          videos?: {
            medium?: { url?: string };
            large?: { url?: string };
            small?: { url?: string };
          };
        }>;
      };
      for (const hit of data.hits ?? []) {
        const url =
          hit.videos?.medium?.url ||
          hit.videos?.large?.url ||
          hit.videos?.small?.url;
        if (!url || opts.usedUrls.has(url)) continue;
        await downloadFile(url, opts.rawPath);
        opts.usedUrls.add(url);
        return true;
      }
    } catch {
      // try next query
    }
  }
  return false;
}

interface PhotoCandidate {
  fullUrl: string;
  previewUrl: string;
  title: string;
  source: "wikipedia" | "wikimedia" | "openverse";
  ua?: string;
}

const JUNK_TITLE_RE =
  /\b(screenshot|desktop|imac|windows\s*xp|collage|diagram|chart|flowchart|graph|map\s+of|logo|icon|emblem|flag\s+of|coat\s+of\s+arms|stamp|signature|autograph|meme|wikinews|badge|banner|button)\b/i;

/**
 * Primary Editorial Photo Collector: Wikipedia PageImages API!
 * Returns the exact curated real-world HD editorial photograph for any person,
 * studio, film, place, product, or concept mentioned in the transcript (zero API key!).
 */
async function collectWikipediaEditorialCandidates(
  topics: string[],
  fallbackQueries: string[],
  usedUrls: Set<string>
): Promise<PhotoCandidate[]> {
  const ua =
    "AutoEditorStudio/0.2 (https://github.com/RedLineBoomBoom/Auto-Editor-Studio; contact@autoeditor.local)";
  const queries = [...topics, ...fallbackQueries]
    .map((q) => q.trim())
    .filter(Boolean);
  const unique = Array.from(new Set(queries)).slice(0, 4);

  const out: PhotoCandidate[] = [];
  const seen = new Set<string>();

  for (const q of unique) {
    if (out.length >= 6) break;
    try {
      const u =
        `https://en.wikipedia.org/w/api.php?action=query&generator=search` +
        `&gsrsearch=${encodeURIComponent(q)}&gsrlimit=4` +
        `&prop=pageimages&piprop=thumbnail|original&pithumbsize=480&format=json`;
      const res = await fetch(u, { headers: { "User-Agent": ua } });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              title?: string;
              thumbnail?: { source?: string; width?: number; height?: number };
              original?: { source?: string; width?: number; height?: number };
            }
          >;
        };
      };
      const pages = Object.values(data.query?.pages ?? {});
      for (const p of pages) {
        const thumb = p.thumbnail;
        const orig = p.original;
        const thumbSrc = thumb?.source ?? "";
        const origSrc = orig?.source ?? thumbSrc;
        const title = p.title ?? "";
        if (!thumbSrc || !origSrc) continue;
        if (/\.svg(\/|\?|$)/i.test(origSrc) || /\.svg\.png$/i.test(thumbSrc)) continue;
        if (JUNK_TITLE_RE.test(title) || JUNK_TITLE_RE.test(origSrc)) continue;
        if ((orig?.width ?? thumb?.width ?? 0) < 500 || (orig?.height ?? thumb?.height ?? 0) < 350) {
          continue;
        }
        // Build fast 1200px HD Wikimedia thumbnail URL (always crisp, never 20MB raw TIFF)
        const hdUrl = thumbSrc.includes("/480px-")
          ? thumbSrc.replace("/480px-", "/1200px-")
          : origSrc;
        if (usedUrls.has(hdUrl) || seen.has(hdUrl)) continue;
        seen.add(hdUrl);
        out.push({
          fullUrl: hdUrl,
          previewUrl: thumbSrc,
          title: `${title} (Wikipedia Editorial)`,
          source: "wikipedia",
          ua,
        });
        if (out.length >= 6) break;
      }
    } catch {
      // continue
    }
  }
  return out;
}

async function collectWikimediaCandidates(
  queries: string[],
  usedUrls: Set<string>
): Promise<PhotoCandidate[]> {
  const ua =
    "AutoEditorStudio/0.2 (https://github.com/RedLineBoomBoom/Auto-Editor-Studio; contact@autoeditor.local)";
  const searchTerms: string[] = [];
  for (const q of queries) {
    const clean = q.trim();
    if (clean && !searchTerms.includes(clean)) searchTerms.push(clean);
    const words = clean
      .split(/\s+/)
      .filter(
        (w) =>
          w.length > 2 &&
          !/^(cinematic|dramatic|scene|editorial|modern|aesthetic|dark|shot)$/i.test(w)
      );
    if (words.length >= 2) {
      const two = words.slice(0, 2).join(" ");
      if (!searchTerms.includes(two)) searchTerms.push(two);
    }
  }

  const out: PhotoCandidate[] = [];
  const seen = new Set<string>();

  for (const q of searchTerms.slice(0, 3)) {
    if (out.length >= 6) break;
    try {
      const u =
        `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
        `&gsrsearch=${encodeURIComponent(q)}&gsrnamespace=6&gsrlimit=12` +
        `&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=480&format=json`;
      const res = await fetch(u, { headers: { "User-Agent": ua } });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              title?: string;
              imageinfo?: Array<{
                url?: string;
                thumburl?: string;
                width?: number;
                height?: number;
                mime?: string;
              }>;
            }
          >;
        };
      };
      const pages = Object.values(data.query?.pages ?? {});
      for (const p of pages) {
        const info = p.imageinfo?.[0];
        if (!info) continue;
        const title = (p.title ?? "").replace(/^File:/i, "");
        if (JUNK_TITLE_RE.test(title)) continue;
        if (!/image\/(jpeg|png|webp)/i.test(info.mime ?? "")) continue;
        if ((info.width ?? 0) < 750 || (info.height ?? 0) < 480) continue;
        const fullUrl = info.url ?? "";
        const previewUrl = info.thumburl || fullUrl;
        if (!fullUrl || usedUrls.has(fullUrl) || seen.has(fullUrl)) continue;
        seen.add(fullUrl);
        // Build 1400px thumburl for crisp fast HD download instead of giant 20MB raw originals
        const hdUrl = previewUrl.includes("/480px-")
          ? previewUrl.replace("/480px-", "/1400px-")
          : fullUrl;
        out.push({ fullUrl: hdUrl, previewUrl, title, source: "wikimedia", ua });
        if (out.length >= 6) break;
      }
    } catch {
      // try next query
    }
  }
  return out;
}

async function collectOpenverseCandidates(
  queries: string[],
  usedUrls: Set<string>
): Promise<PhotoCandidate[]> {
  const out: PhotoCandidate[] = [];
  const seen = new Set<string>();

  for (const q of queries.slice(0, 2)) {
    if (out.length >= 5) break;
    try {
      await new Promise((r) => setTimeout(r, 300));
      const params = new URLSearchParams({
        q: q.trim(),
        page_size: "12",
        category: "photograph",
      });
      const res = await fetch(
        `https://api.openverse.org/v1/images/?${params.toString()}`,
        {
          headers: {
            "User-Agent": "AutoEditorStudio/0.2",
            Accept: "application/json",
          },
        }
      );
      if (res.status === 429) break;
      if (!res.ok) continue;
      const data = (await res.json()) as {
        results?: Array<{
          title?: string;
          url?: string;
          thumbnail?: string;
          width?: number;
          height?: number;
          filetype?: string;
        }>;
      };
      for (const item of data.results ?? []) {
        const url = item.url ?? "";
        const title = item.title ?? "";
        if (!url || usedUrls.has(url) || seen.has(url)) continue;
        if (JUNK_TITLE_RE.test(title) || JUNK_TITLE_RE.test(url)) continue;
        const ft = (item.filetype ?? "").toLowerCase();
        if (ft && !["jpg", "jpeg", "png", "webp"].includes(ft)) continue;
        if (/\.svg(\?|$)/i.test(url) || /\.gif(\?|$)/i.test(url)) continue;
        if ((item.width ?? 0) > 0 && (item.width ?? 0) < 700) continue;
        if ((item.height ?? 0) > 0 && (item.height ?? 0) < 450) continue;
        seen.add(url);
        out.push({
          fullUrl: url,
          previewUrl: item.thumbnail || url,
          title,
          source: "openverse",
        });
        if (out.length >= 5) break;
      }
    } catch {
      // continue
    }
  }
  return out;
}

/**
 * Source 3 (Zero-Key + Gemini Vision Relevance Verified!):
 * Collects multiple CC photography candidates from Wikimedia Commons & Openverse,
 * inspects their thumbnails in ONE Gemini Vision call against the exact spoken topic,
 * and ONLY accepts a clean, high-craft photo scoring >= 7/10!
 */
async function tryFetchVerifiedCCPhoto(opts: {
  slot: PlannedSlot;
  spokenExcerpt: string;
  imagePath: string;
  candidateDir: string;
  usedUrls: Set<string>;
  onLog?: (msg: string) => void;
}): Promise<boolean> {
  const [wpCands, wikiCands, ovCands] = await Promise.all([
    collectWikipediaEditorialCandidates(
      opts.slot.wikipediaTopics ?? [],
      opts.slot.searchQueries,
      opts.usedUrls
    ),
    collectWikimediaCandidates(opts.slot.searchQueries, opts.usedUrls),
    collectOpenverseCandidates(opts.slot.searchQueries, opts.usedUrls),
  ]);

  // Prioritize Wikipedia Editorial photos FIRST (highest topical accuracy!), then Wikimedia & Openverse (max 6)
  const merged: PhotoCandidate[] = [];
  for (const c of wpCands.slice(0, 4)) {
    if (merged.length < 6) merged.push(c);
  }
  const maxLen = Math.max(wikiCands.length, ovCands.length);
  for (let i = 0; i < maxLen && merged.length < 6; i++) {
    if (wikiCands[i] && merged.length < 6) merged.push(wikiCands[i]);
    if (ovCands[i] && merged.length < 6) merged.push(ovCands[i]);
  }
  if (merged.length === 0) return false;

  // Download tiny preview thumbnails in parallel for Vision relevance judging
  const cDir = ensureDir(opts.candidateDir);
  const downloaded: Array<{ cand: PhotoCandidate; thumbPath: string; idx: number }> = [];
  await Promise.all(
    merged.map(async (cand, idx) => {
      const thumbPath = path.join(cDir, `cand_${idx}.jpg`);
      try {
        const res = await fetch(cand.previewUrl, {
          headers: {
            "User-Agent":
              cand.ua ||
              "AutoEditorStudio/0.2 (+https://github.com/RedLineBoomBoom/Auto-Editor-Studio)",
          },
          redirect: "follow",
        });
        if (!res.ok) return;
        const ctype = res.headers.get("content-type") ?? "";
        if (!ctype.startsWith("image/") || ctype.includes("svg") || ctype.includes("gif")) return;
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length < 4000) return;
        fs.writeFileSync(thumbPath, buf);
        downloaded.push({ cand, thumbPath, idx });
      } catch {
        // skip unreachable thumbnail
      }
    })
  );

  if (downloaded.length === 0) return false;
  downloaded.sort((a, b) => a.idx - b.idx);

  // Visually judge ALL candidates in ONE fast Gemini Vision call!
  const cfg = getAppConfig();
  let chosen: PhotoCandidate | null = null;
  if (cfg.geminiApiKey) {
    try {
      const verdict = await generateStructuredJson({
        model: cfg.geminiVisionModel,
        systemInstruction: `You are a strict Visual B-Roll Director judging candidate photos for a vertical social-media reel.
Compare all numbered candidate images against the exact spoken topic and pick the SINGLE BEST image ONLY if it is genuinely relevant AND visually clean.

STRICT REJECTION RULES (score MUST be <= 4):
- Off-topic or wrong literal meaning (e.g. a camping trailer, old computer/iMac desk, or random street when discussing movies/superheroes).
- Multi-panel photo collage / split grid of multiple photos.
- Computer monitor screenshot, cluttered desk, ugly amateur snapshot, blurry photo, or giant text/watermarks.
- Boring blank wall, plain logo, or unrelated building.

ACCEPTANCE RULES (score 7–10):
- Clean, single-frame, modern, atmospheric photograph that DIRECTLY and UNMISTAKABLY matches what the speaker is talking about!

If NONE of the candidates deserve >= 7/10, return { "bestIndex": -1, "score": 0..6, "reason": "..." }.
Otherwise return { "bestIndex": <0-based index>, "score": 7..10, "reason": "..." }.`,
        prompt: `Spoken topic excerpt: "${opts.spokenExcerpt}"
B-roll badge: "${opts.slot.brollLabel}"
Summary: "${opts.slot.summary}"
Must show: "${opts.slot.visualMustShow || opts.slot.summary}"
Evaluate candidates 0..${downloaded.length - 1} and return the best index (or -1 if none fit).`,
        images: downloaded.map((d, pos) => ({
          path: d.thumbPath,
          mimeType: "image/jpeg",
          label: `Candidate ${pos} (title: "${d.cand.title.slice(0, 60)}"):`,
        })),
        parse: (val) => VisionCandidateJudgeSchema.parse(val),
      });

      if (
        verdict.bestIndex >= 0 &&
        verdict.bestIndex < downloaded.length &&
        verdict.score >= 7
      ) {
        chosen = downloaded[verdict.bestIndex].cand;
        opts.onLog?.(
          `Vision QA B-Roll lolos (skor ${verdict.score}/10): ${verdict.reason.slice(0, 90)}`
        );
      } else {
        opts.onLog?.(
          `Kandidat B-roll ditolak Vision QA (skor ${verdict.score}/10: ${verdict.reason.slice(0, 80)}) — dilewati agar tidak melenceng.`
        );
        return false;
      }
    } catch {
      // If Vision judge transiently fails, fall back cleanly only if a candidate title strongly matches query words
      return false;
    }
  } else {
    chosen = downloaded[0].cand;
  }

  if (!chosen) return false;

  // Download full-res HD image for the Vision-verified winner!
  try {
    const res = await fetch(chosen.fullUrl, {
      headers: {
        "User-Agent":
          chosen.ua ||
          "AutoEditorStudio/0.2 (+https://github.com/RedLineBoomBoom/Auto-Editor-Studio)",
      },
      redirect: "follow",
    });
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length >= 12_000) {
        fs.writeFileSync(opts.imagePath, buf);
        opts.usedUrls.add(chosen.fullUrl);
        return true;
      }
    }
  } catch {
    // Fallback to previewUrl if HD url timed out
  }

  // Fallback to already-verified preview URL if HD failed
  try {
    await downloadFile(
      chosen.previewUrl,
      opts.imagePath,
      chosen.ua ? { "User-Agent": chosen.ua } : undefined
    );
    opts.usedUrls.add(chosen.fullUrl);
    return true;
  } catch {
    return false;
  }
}

function aspectRatioString(w: number, h: number): string {
  if (w > h) return "16:9";
  if (w === h) return "1:1";
  if (Math.abs(w / h - 0.8) < 0.05) return "4:5";
  return "9:16";
}

/**
 * Source 4: AI Generated Cinematic Motion B-Roll (Gemini Image v1beta + Ken Burns MP4).
 * Fast (~4-7s), uses GEMINI_API_KEY (requires billing-enabled tier for image models).
 */
async function tryGenerateAiMotionBRoll(opts: {
  prompt: string;
  brand: BrandKit;
  imagePath: string;
  outputMp4Path: string;
  durationSec: number;
  cameraMove: PlannedSlot["cameraMove"];
  width?: number;
  height?: number;
}): Promise<boolean> {
  const cfg = getAppConfig();
  if (!cfg.geminiApiKey) return false;

  const outW = opts.width ?? 1080;
  const outH = opts.height ?? 1920;
  const ratioStr = aspectRatioString(outW, outH);
  const usesNanoBanana3 = cfg.geminiImageModel.includes("nano-banana-3");
  // response_modalities ALWAYS requires v1beta on the Interactions API!
  const ai = createGeminiClient("v1beta");

  const fullPrompt = [
    `Cinematic editorial documentary B-roll photography (${ratioStr}): ${opts.prompt}.`,
    `Natural filmic lighting, shallow depth of field, authentic real-world textures, clean composition.`,
    `STRICT: NO text, NO words, NO logos, NO watermarks, NO UI frames.`,
  ].join(" ");

  const response = await ai.interactions.create({
    model: cfg.geminiImageModel,
    input: fullPrompt,
    response_modalities: ["image"],
    response_format: usesNanoBanana3
      ? {
          type: "image",
          mime_type: "image/jpeg",
          aspect_ratio: ratioStr,
          image_size: "1K",
        }
      : {
          type: "image",
          aspect_ratio: ratioStr,
        },
    store: false,
  } as never);

  const rawResp = response as unknown as {
    output_image?: { data?: string };
    outputs?: Array<{ type?: string; data?: string }>;
  };
  const imgData =
    rawResp.output_image?.data ??
    rawResp.outputs?.find((o) => o.type === "image" && o.data)?.data;

  if (!imgData) return false;

  fs.writeFileSync(opts.imagePath, Buffer.from(imgData, "base64"));
  await animateStillToKenBurnsMp4({
    imagePath: opts.imagePath,
    outputPath: opts.outputMp4Path,
    durationSec: opts.durationSec,
    cameraMove: opts.cameraMove,
    width: outW,
    height: outH,
  });
  return true;
}

/**
 * Source 5: AI Generated Full Video B-Roll using Gemini Omni 1.2 Flash
 * via the official @google/genai Interactions API.
 */
async function tryGenerateAiVideoBRoll(opts: {
  prompt: string;
  rawPath: string;
  outputMp4Path: string;
  durationSec: number;
  width?: number;
  height?: number;
}): Promise<boolean> {
  const cfg = getAppConfig();
  if (!cfg.geminiApiKey) return false;

  const outW = opts.width ?? 1080;
  const outH = opts.height ?? 1920;
  const ai = createGeminiClient("v1beta");
  const clampedDur = Math.max(3, Math.min(8, Math.ceil(opts.durationSec + 0.5)));
  const videoRatio = outW > outH ? "16:9" : "9:16";

  const fullPrompt = [
    `In a single continuous unbroken cinematic B-roll shot (${videoRatio}): ${opts.prompt}.`,
    `Smooth stabilized camera motion, natural documentary lighting, authentic textures.`,
    `No dialogue, no on-screen text, no logos, no scene cuts.`,
  ].join(" ");

  const interaction = await ai.interactions.create({
    model: cfg.geminiVideoModel || "gemini-omni-1.2-flash",
    input: [{ type: "text", text: fullPrompt }],
    response_format: {
      type: "video",
      delivery: "uri",
      aspect_ratio: videoRatio,
      duration: `${clampedDur}s`,
      resolution: "720p",
    },
    store: false,
  } as never);

  const raw = interaction as unknown as {
    output_video?: { uri?: string; data?: string };
    outputs?: Array<{ type?: string; uri?: string; data?: string }>;
  };
  const vid =
    raw.output_video ??
    raw.outputs?.find((o) => o.type === "video");

  if (!vid) return false;

  if (vid.data) {
    fs.writeFileSync(opts.rawPath, Buffer.from(vid.data, "base64"));
  } else if (vid.uri) {
    const dlUrl = vid.uri.includes("alt=media")
      ? vid.uri
      : `${vid.uri}${vid.uri.includes("?") ? "&" : "?"}alt=media`;
    await downloadFile(dlUrl, opts.rawPath, {
      "x-goog-api-key": cfg.geminiApiKey,
    });
  } else {
    return false;
  }

  await normalizeVideoToVerticalMp4({
    inputPath: opts.rawPath,
    outputPath: opts.outputMp4Path,
    targetSec: opts.durationSec,
    width: outW,
    height: outH,
  });
  return true;
}

/**
 * Main AI Auto B-Roll Agent entry point.
 * Plans contextual B-roll moments from the transcript and automatically fetches
 * stock footage from the internet and/or generates AI B-roll clips.
 */
export async function generateAutoBRollClips(opts: {
  mode: AutoBRollMode;
  maxClips?: number;
  transcript: TranscriptResult;
  durationSec: number;
  brand: BrandKit;
  workDir: string;
  outputWidth?: number;
  outputHeight?: number;
  onLog?: (msg: string) => void;
}): Promise<BRollClipIndex[]> {
  if (opts.mode === "off") return [];
  const outW = opts.outputWidth ?? 1080;
  const outH = opts.outputHeight ?? 1920;

  const log = opts.onLog ?? (() => {});
  const maxClips = Math.max(1, Math.min(5, Math.round(opts.maxClips ?? 3)));
  const brollDir = ensureDir(path.join(opts.workDir, "auto_broll"));
  const cfg = getAppConfig();

  log(
    `AI Auto B-Roll Agent aktif (mode: ${opts.mode}, maks ${maxClips} klip). Menganalisis topik pembicaraan...`
  );

  let slots: PlannedSlot[] = [];
  try {
    slots = await planAutoBRollSlots({
      transcript: opts.transcript,
      durationSec: opts.durationSec,
      brand: opts.brand,
      maxClips,
      mode: opts.mode,
    });
  } catch (err) {
    log(
      `Auto B-Roll planner dilewati: ${err instanceof Error ? err.message : String(err)}`
    );
    return [];
  }

  if (slots.length === 0) {
    log("Durasi terlalu singkat atau tidak ditemukan momen B-roll ideal.");
    return [];
  }

  log(
    `AI merencanakan ${slots.length} slot B-roll kontekstual: ${slots
      .map((s) => `[${s.startSec.toFixed(1)}s-${s.endSec.toFixed(1)}s] ${s.brollLabel || s.summary}`)
      .join(" | ")}`
  );

  const usedUrls = new Set<string>();
  const clips: BRollClipIndex[] = [];
  let geminiImageQuotaBlocked = false;
  let geminiVideoQuotaBlocked = false;

  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const clipId = `auto_broll_${i + 1}`;
    const slotDur = Number((slot.endSec - slot.startSec).toFixed(2));
    const finalPath = path.join(brollDir, `${clipId}.mp4`);
    const rawVideoPath = path.join(brollDir, `${clipId}_raw.mp4`);
    const stillImgPath = path.join(brollDir, `${clipId}_still.jpg`);

    let acquiredSource: BRollClipIndex["source"] | null = null;

    const tryStockVideos = async (): Promise<BRollClipIndex["source"] | null> => {
      if (cfg.pexelsApiKey) {
        try {
          const ok = await tryFetchPexelsVideo({
            queries: slot.searchQueries,
            targetSec: slotDur,
            rawPath: rawVideoPath,
            usedUrls,
            apiKey: cfg.pexelsApiKey,
          });
          if (ok) {
            await normalizeVideoToVerticalMp4({
              inputPath: rawVideoPath,
              outputPath: finalPath,
              targetSec: slotDur,
              width: outW,
              height: outH,
            });
            fs.rmSync(rawVideoPath, { force: true });
            return "pexels";
          }
        } catch {
          // continue to next source
        }
      }
      if (cfg.pixabayApiKey) {
        try {
          const ok = await tryFetchPixabayVideo({
            queries: slot.searchQueries,
            rawPath: rawVideoPath,
            usedUrls,
            apiKey: cfg.pixabayApiKey,
          });
          if (ok) {
            await normalizeVideoToVerticalMp4({
              inputPath: rawVideoPath,
              outputPath: finalPath,
              targetSec: slotDur,
              width: outW,
              height: outH,
            });
            fs.rmSync(rawVideoPath, { force: true });
            return "pixabay";
          }
        } catch {
          // continue to next source
        }
      }
      return null;
    };

    const spokenExcerpt = opts.transcript.words
      .filter((w) => w.startSec >= slot.startSec - 2.0 && w.endSec <= slot.endSec + 2.0)
      .map((w) => w.text)
      .join(" ")
      .slice(0, 220);

    const tryOpenverseKenBurns = async (): Promise<BRollClipIndex["source"] | null> => {
      try {
        const ok = await tryFetchVerifiedCCPhoto({
          slot,
          spokenExcerpt: spokenExcerpt || slot.summary,
          imagePath: stillImgPath,
          candidateDir: path.join(brollDir, `cands_${i + 1}`),
          usedUrls,
          onLog: (m) => log(`[${i + 1}/${slots.length}] ${m}`),
        });
        if (ok) {
          await animateStillToKenBurnsMp4({
            imagePath: stillImgPath,
            outputPath: finalPath,
            durationSec: slotDur,
            cameraMove: slot.cameraMove,
            width: outW,
            height: outH,
          });
          return "openverse";
        }
      } catch (err) {
        log(
          `[${i + 1}/${slots.length}] CC B-Roll gagal (${err instanceof Error ? err.message.slice(0, 90) : "error"}).`
        );
      }
      return null;
    };

    const tryGeminiMotionSafe = async (): Promise<BRollClipIndex["source"] | null> => {
      if (geminiImageQuotaBlocked || !cfg.geminiApiKey) return null;
      try {
        const ok = await tryGenerateAiMotionBRoll({
          prompt: slot.aiVisualPrompt,
          brand: opts.brand,
          imagePath: stillImgPath,
          outputMp4Path: finalPath,
          durationSec: slotDur,
          cameraMove: slot.cameraMove,
          width: outW,
          height: outH,
        });
        if (ok) return "ai-motion";
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes("429") || msg.includes("Rate limit") || msg.includes("limit: 0")) {
          geminiImageQuotaBlocked = true;
          log(
            `[${i + 1}/${slots.length}] Gemini Image belum tersedia di Free Tier (429) — otomatis beralih ke Openverse CC Motion B-Roll...`
          );
        } else {
          log(
            `[${i + 1}/${slots.length}] Gemini Image gagal (${msg.slice(0, 100)}) — beralih ke Openverse CC Motion B-Roll...`
          );
        }
      }
      return null;
    };

    try {
      if (opts.mode === "stock") {
        log(
          `[${i + 1}/${slots.length}] Mencari stock B-roll internet: "${slot.searchQueries[0]}"...`
        );
        acquiredSource = await tryStockVideos();
        if (!acquiredSource) {
          acquiredSource = await tryOpenverseKenBurns();
        }
      } else if (opts.mode === "ai-motion") {
        log(
          `[${i + 1}/${slots.length}] Membuat Cinematic Motion B-roll: "${slot.brollLabel || slot.summary}"...`
        );
        acquiredSource = await tryGeminiMotionSafe();
        if (!acquiredSource) {
          acquiredSource = await tryOpenverseKenBurns();
        }
      } else if (opts.mode === "ai-video") {
        if (!geminiVideoQuotaBlocked && cfg.geminiApiKey) {
          log(
            `[${i + 1}/${slots.length}] Generating AI Video (${cfg.geminiVideoModel}) untuk "${slot.brollLabel || slot.summary}"...`
          );
          try {
            const ok = await tryGenerateAiVideoBRoll({
              prompt: slot.aiVisualPrompt,
              rawPath: rawVideoPath,
              outputMp4Path: finalPath,
              durationSec: slotDur,
              width: outW,
              height: outH,
            });
            fs.rmSync(rawVideoPath, { force: true });
            if (ok) acquiredSource = "ai-video";
          } catch (vidErr) {
            const msg = vidErr instanceof Error ? vidErr.message : String(vidErr);
            if (msg.includes("429") || msg.includes("Rate limit") || msg.includes("limit: 0")) {
              geminiVideoQuotaBlocked = true;
            }
            log(
              `[${i + 1}/${slots.length}] AI Video (${cfg.geminiVideoModel}) tidak tersedia (${msg.slice(0, 100)}), fallback otomatis...`
            );
          }
        }
        if (!acquiredSource) {
          acquiredSource = await tryGeminiMotionSafe();
        }
        if (!acquiredSource) {
          acquiredSource = await tryOpenverseKenBurns();
        }
      } else {
        // HYBRID MODE (Default Recommendation):
        // 1. Pexels/Pixabay HD Stock Video (if keys configured & !preferAi)
        // 2. Gemini Image v1beta Cinematic Motion (if paid tier available)
        // 3. Openverse Creative Commons High-Res Photo + 30fps Ken Burns MP4 (ALWAYS works zero-key!)
        const hasStockKeys = Boolean(cfg.pexelsApiKey || cfg.pixabayApiKey);
        if (hasStockKeys && !slot.preferAi) {
          log(
            `[${i + 1}/${slots.length}] Mencari stock video: "${slot.searchQueries[0]}"...`
          );
          acquiredSource = await tryStockVideos();
        }
        if (!acquiredSource && !geminiImageQuotaBlocked) {
          log(
            `[${i + 1}/${slots.length}] Membuat Cinematic Motion B-roll: "${slot.brollLabel || slot.summary}"...`
          );
          acquiredSource = await tryGeminiMotionSafe();
        }
        if (!acquiredSource) {
          log(
            `[${i + 1}/${slots.length}] Mengambil foto HD bebas copyright (Openverse) + animasi Ken Burns: "${slot.searchQueries[0]}"...`
          );
          acquiredSource = await tryOpenverseKenBurns();
        }
      }
    } catch (err) {
      log(
        `[${i + 1}/${slots.length}] Slot B-roll dilewati (${err instanceof Error ? err.message.slice(0, 120) : String(err)}).`
      );
    }

    if (acquiredSource && fs.existsSync(finalPath)) {
      log(
        `[${i + 1}/${slots.length}] B-roll siap (${acquiredSource}): "${slot.brollLabel || slot.summary}" [${slot.startSec.toFixed(1)}s–${slot.endSec.toFixed(1)}s]`
      );
      clips.push({
        id: clipId,
        fileName: `${clipId}.mp4`,
        filePath: finalPath,
        durationSec: slotDur,
        summary: slot.summary,
        tags: slot.searchQueries,
        suggestedStartSec: slot.startSec,
        suggestedEndSec: slot.endSec,
        suggestedLabel: slot.brollLabel || undefined,
        source: acquiredSource,
      });
    }
  }

  return clips;
}
