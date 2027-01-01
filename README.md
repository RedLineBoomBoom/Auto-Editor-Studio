<div align="center">

<img src="assets/app-icon.png" alt="Auto Editor Studio" width="84" />

# Auto Editor Studio `v0.5.0`

**100% AI-Agent-Automated Native Windows Desktop Video Editor for Editorial Short-Form & Multi-Ratio Content**

Turn raw talking-head, podcast, or gaming footage — or any YouTube link — into polished, high-retention `9:16`, `4:5`, `1:1`, or `16:9` videos with **8 Smart AI Reframing Modes** (active-speaker tracking, automatic streamer facecam PiP & split, 2-person podcast split, zero-crop letterbox), local **AI Text Behind Subject** depth masking, automated highlight extraction, Vision-verified contextual AI B-roll, 18 Brand Kits across 14 editorial architectures, word-level mixed typography subtitles, micro-SFX mastering, and a real-time multi-lane NLE Timeline Editor.

[![Version](https://img.shields.io/badge/version-v0.5.0-e67e45.svg)](#)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%2F%2011%20(x64)-0078D6.svg)](#download--install-windows-10--11)
[![License](https://img.shields.io/badge/license-Proprietary-6ce3b1.svg)](LICENSE)

</div>

---

## What's New in `v0.5.0`

- **8 Smart AI Reframing Modes (Podcast, Gaming, Monologue & Full-Frame Layouts):**
  - Added a complete **Smart Framing AI engine** (`src/pipeline/framing.ts`, `src/remotion/components/VideoStage.tsx`) with 8 selectable modes tailored for every creator format:
    1. **Auto (`auto`)** — Automatically detects single speaker, 2-speaker podcast, or gaming facecam and picks the best framing per shot.
    2. **Auto — Ikut yang Ngomong (`auto-active-speaker`)** — Per-shot **Active-Speaker Tracking** that focuses dynamically on whoever is currently speaking.
    3. **Auto — Tumpuk 2 Orang (`auto-stack-2`)** — Automatically stacks 2 detected speakers vertically whenever a multi-speaker shot appears.
    4. **Full 1 Orang (`full-1-person`)** — Locks onto a single speaker with smooth face-centered vertical framing.
    5. **Gaming Full + Facecam Pojok (`gaming-full-pip`)** — Full-bleed vertical gameplay with an aspect-preserving corner **streamer facecam PiP** card automatically cropped from the 16:9 source.
    6. **Gaming Split Atas-Bawah (`gaming-split`)** — Dedicated top-bottom split layout placing the streamer's facecam cleanly on top and wide gameplay on the bottom.
    7. **Podcast 2 Orang Atas-Bawah (`podcast-2-split`)** — Dedicated vertical stacked split-screen framing for 2-person podcasts and interviews.
    8. **Full Tanpa Crop (`full-no-crop`)** — Displays the entire uncropped 16:9 frame over an ambient blurred background (zero horizontal cropping).
- **Automatic AI Streamer Facecam Detection & Live Framing Controls:**
  - Added `detectGamingFacecam()` using Gemini Vision to automatically detect streamer facecam corner (`top-left`, `top-right`, `bottom-left`, `bottom-right`) and exact normalized coordinates `(x, y, w, h)` with distortion-free aspect-preserving crop math.
  - Added a visual **2×4 Smart Framing Mode** selector directly in Step 1 of the **Create Wizard** (`CreateView.tsx`).
  - Added a live **Smart Framing Mode switcher** and interactive **Facecam X / Y / Width / Height calibration sliders** inside the **Timeline Editor Clip Inspector** (`ClipInspector.tsx`) so you can tweak framing or adjust facecam boxes in real time before final export.
- **Remotion Bundler & AI Pipeline Stability Fixes:**
  - **Fixed `ENOENT: ... remotion-webpack-bundle-*\zap.js.map` Render Crash:** Added `sanitizeBundleSourceMapComments()` and a singleton `bundleInFlight` lock in `src/pipeline/renderer.ts` so stray third-party `//# sourceMappingURL=...` directives (e.g., `lucide-react`'s `zap.js.map`) never trigger synchronous `ENOENT` crashes in `@remotion/renderer`.
  - **Resilient Gemini Structured JSON Auto-Repair & Retry:** Upgraded `extractJsonFromText()` and `generateStructuredJson()` in `src/utils/gemini.ts` to automatically repair common LLM JSON syntax flaws (trailing commas, stray JS comments, raw newlines inside strings) and automatically retry/fallback across models instead of aborting a clip.
  - **Non-Fatal Visual QA Fallback:** Stage 5 Visual QA is now safely isolated in `src/server/jobs.ts` so transient QA errors log a warning and proceed cleanly to Stage 6 Final Render without discarding completed rough-cut, B-roll, EDL, and AI Subject Masking work.

<details>
<summary>Previous Release Highlights (v0.4.0, v0.3.0 & v0.2.0)</summary>

### `v0.4.0`
- **AI Text Behind Subject (3-Layer Local Depth Masking — Zero Cloud Cost):**
  - Integrated **Robust Video Matting (`rvm_mobilenetv3_fp32.onnx`)** locally via ONNX Runtime (`src/pipeline/subjectMask.ts`), generating temporally smooth, flicker-free transparent foreground cutouts (**VP9 Alpha `yuva420p`**) at near real-time speed.
  - Composites talking-head footage in **4 precision layers** (Background Video → Behind-Subject Kinetic Text/Graphics → Pixel-Locked Transparent Speaker Foreground → Front Script/Cutaway Accents) so headlines, amber light-leaks, sketched ovals, and neon blobs genuinely pass **behind the speaker's head and shoulders** in both **Live Preview** and **Final Render MP4**.
- **4 New Original Depth Editorial Brand Kits & Architectures (18 Brand Kits / 14 Architectures Total):**
  - **Amber Noir Light-Leak (`amber-noir`)**, **Quiet-Luxury Plum Editorial (`quiet-luxury`)**, **Kinetic Lime Collage (`kinetic-lime`)**, and **Royal Cobalt Cream Editorial (`royal-cobalt`)**, plus newest-first Brand Kit sorting and 4-mode interactive previews.
- **Pro-Grade NLE Timeline Editor & Live Subtitle Upgrades:**
  - Universal Smart Split (`Ctrl+B` / `S`), Centered Playhead Auto-Follow (`Ikuti Jarum`), Click-to-Preview & Frame-Locked Playback Sync, Magnetic Clip Snapping, Free-Positionable Watermarks & Direct Drag-and-Drop Subtitles.
  - Delta-Only Incremental Extend & Fast FFmpeg Trim, 50-step Subtitle Undo/Redo, 60fps damped teleprompter Auto-Scroll, and 1-click subtitle sync nudge.

### `v0.3.0`
- **Dynamic Multi-Lane Anti-Overlap Timelines:** Greedy visual interval packing across Graphics, Subtitles, Scenes, and SFX tracks with manual `+` / `−` lane buttons and vertical drag-and-drop.
- **Zero Empty Space + Automatic Multi-Speaker Split-Screen (2–3 Speakers):** Monologues zoom back to full-frame automatically; Gemini Vision tracks 2–3 foreground speakers in 16:9 podcasts into stacked vertical split-screens.
- **AI Auto B-Roll Agent with Gemini Vision Relevance QA:** Hybrid, Internet Stock (Wikipedia, Wikimedia, Openverse, Pexels, Pixabay), AI Motion, and AI Video B-roll vetted by a `≥ 7/10` Vision relevance gate.
- **3-Step Guided Create Wizard & Multi-Aspect-Ratio Export (`9:16`, `4:5`, `1:1`, `16:9`).**
- **3 Brand Kits Added:** Emerald Lime 2.5D, White SaaS Dashboard, and Apple Dark Keynote.
- **Dark / Light Mode Switch, Bilingual UI (`ID` / `EN`) & Custom Output Folder (`PROJECTS_DIR`).**

### `v0.2.0`
- **Drag & Drop Subtitle Editing:** Drag word pills within/across lines, reorder rows via grip handles, and drag vertical subtitle offset directly on preview.
- **Resizable Video Preview in Timeline Editor (`320px–880px`)** & collapsible multi-video project folders.
- **Fullscreen 9:16 Playback & Playhead Scrubbing Fixes.**

</details>

---

## What Is Auto Editor Studio?

**Auto Editor Studio** is an AI-powered desktop video editing studio designed for creators, educators, podcasters, and agencies who want **tasteful, restrained editorial motion design** — without cluttered "AI slop" animations, manual timeline grinding, or heavy RAM usage.

Built as a lightweight **native Windows desktop application** (C# WinForms + Microsoft Edge WebView2 + pre-compiled Node.js backend + Remotion 30fps renderer + ONNX Robust Video Matting + FFmpeg mastering), Auto Editor Studio runs at **~50–95 MB idle RAM** while giving you full creative control from raw footage to final multi-format export.

---

## Key Features

- **Direct Local Footage & YouTube URL Ingestion**
  - Drag & drop 1 or multiple raw talking-head videos (9:16 or 16:9 — AI seamlessly stitches multiple clips without awkward mid-highlight jumps), **or paste any YouTube / Shorts / Live link directly** (`yt-dlp` auto-managed with optional fast partial-section download).
- **Smart Pre-STT Highlight Slicing (1 to 10 Videos from 1 Recording)**
  - Automatically scans long recordings (even 1–2+ hours) in chapter-partitioned slices before word-level transcription to keep API usage minimal and timestamp accuracy sharp.
  - Saves all generated highlights into **one clean project folder** with distinct, readable filenames based on each clip's title.
- **18 Original Brand Kits & 14 Editorial Visual Architectures (Including 4 AI Depth Styles)**
  - **Depth Editorial (AI Text Behind Subject):** `Amber Noir Light-Leak`, `Quiet-Luxury Plum Editorial`, `Kinetic Lime Collage`, `Royal Cobalt Cream Editorial`.
  - **Editorial & Motion Architectures:** `Apple Dark Keynote`, `White SaaS Dashboard`, `Emerald Lime 2.5D`, `Data Cards & Visual Math`, `Dome Arch Infographic`, `Sketch Board Editorial`, `Paper Collage Parallax`, `Dark Spotlight Noir`, `Motion Canvas Full-Screen`, and `Editorial Split-Screen`.
- **Dual Static Template & Generative Style Engine + 3-Mode Batch Diversity**
  - Switch between **Template Statis** (consistent brand look) and **Generative Style** (deterministic seeded variations per render), plus **3 anti-clone batch modes** when generating 2–10 clips:
    1. *Same Style, Different Composition*
    2. *Rotate Architecture per Clip (No Repeats)*
    3. *Rotate Full Brand Kit per Clip*
- **Mandatory 3-Second Opening Title Hook, Multi-Speaker Split & Mixed-Typography Subtitles**
  - Every clip opens cleanly with a guaranteed 3-second editorial title hook, paired with word-level proofread captions (`Sans + Italic Serif + Accent`), zero-empty-space monologue zooming, and automatic 16:9 multi-speaker face tracking & split-screen framing.
- **Delta-Only Inline Duration Trimmer + Multi-Lane Real-Time NLE Timeline Editor**
  - Drag timeline handles directly inside **Projects & Results** to **fast-trim OR incrementally extend/shift duration** from the original raw master video with live video & audio preview.
  - Open any clip in the **1:1 Pixel-Identical Timeline Editor** (powered by `@remotion/player`) with zero-overlap multi-lane tracks, **`Ctrl+B` universal split**, magnetic snapping, centered playhead auto-follow, free-positionable text/logo watermarks, and drag-and-drop subtitles.
- **Broadcast-Ready Audio & Multi-Format Export**
  - Voice polishing, synchronized micro-SFX, sidechain BGM ducking mastered to **`-14 LUFS`**, and export to **MP4, MOV, MKV, WebM, AVI, FLV, or WMV** with custom codec & CRF quality control across `9:16`, `4:5`, `1:1`, or `16:9`.
- **Low-Spec PC Friendly**
  - Adaptive hardware performance profiles (`Auto`, `Low-Spec`, `Balanced`, `Fast`) and strict inactive-tab media unloading.

---

## Download & Install (Windows 10 / 11)

### Option 1: One-Click Windows Setup Wizard (Recommended)

1. Download **`Auto-Editor-Studio-Setup.exe`** from GitHub Releases:
   - [**Download Auto-Editor-Studio-Setup.exe (Latest Release — v0.5.0)**](https://github.com/RedLineBoomBoom/Auto-Editor-Studio/releases/latest/download/Auto-Editor-Studio-Setup.exe)
   - Or browse all release files on the [**Releases Page**](https://github.com/RedLineBoomBoom/Auto-Editor-Studio/releases).
2. Double-click **`Auto-Editor-Studio-Setup.exe`** and click **Install**.
3. The installer will automatically:
   - Check and install **Node.js LTS** and **FFmpeg** (via `winget`) if they are not yet installed on your PC.
   - Download the clean application files into `%LOCALAPPDATA%\Auto Editor Studio` (or any custom folder you choose).
   - Install dependencies, build the Studio UI & server, and create **Desktop** and **Start Menu** shortcuts.
   - Launch **Auto Editor Studio** automatically when finished.

> **Note:** Because this is an unsigned beta release, Windows SmartScreen may show a *"Windows protected your PC"* prompt. Click **More info → Run anyway** (or inspect the installer source code in [`setup/AutoEditorSetup.cs`](setup/AutoEditorSetup.cs)).

### Option 2: Install from Cloned Repository (Developers)

```powershell
git clone https://github.com/RedLineBoomBoom/Auto-Editor-Studio.git
cd Auto-Editor-Studio
setup\install.bat
```

Or run manually:

```powershell
npm install
npm run build
# Launch native desktop app
"Auto Editor Studio.exe"
```

---

## First-Time Configuration (API Keys)

Auto Editor Studio uses **Bring-Your-Own-Keys (BYOK)** — your keys are stored **only locally** in your own `.env` file and are never sent anywhere except directly to the AI providers you configure.

1. Launch **Auto Editor Studio**.
2. Open **Aset & Pengaturan (Assets & Settings)** in the left sidebar.
3. Add your API keys:
   - **Gemini API Key** *(required — AI Director, Highlight Selection, Multi-Speaker Vision Tracking, B-Roll Vision QA)*: Get a key from [Google AI Studio](https://aistudio.google.com/apikey).
   - **Groq API Key** *(recommended default — ultra-fast word-level Whisper STT)*: Get a key from [Groq Console](https://console.groq.com/keys). *(Optional alternatives: Deepgram, OpenAI, or Gemini STT.)*
   - **Pexels / Pixabay API Keys** *(optional — HD stock video B-roll; Wikipedia Editorial + Wikimedia Commons + Openverse CC work automatically with zero API key!)*.
4. Click **Simpan Pengaturan** — you're ready to edit!
   *(You can also click **Tes Demo Offline** on the main screen to test rendering without any API keys.)*

---

## Requirements

- **OS:** Windows 10 or Windows 11 (64-bit) with Microsoft Edge WebView2 Runtime (pre-installed on Windows 10/11)
- **Runtime:** Node.js 20+ & FFmpeg *(automatically installed by `Auto-Editor-Studio-Setup.exe` if missing)*
- **RAM:** 4 GB minimum (8 GB+ recommended for faster 1080p rendering & AI Subject Masking)

---

## License

Copyright (c) 2026 RedLineBoomBoom (Auto Editor Studio). See [LICENSE](LICENSE) for full terms.
