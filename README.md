<div align="center">

<img src="assets/app-icon.png" alt="Auto Editor Studio" width="84" />

# Auto Editor Studio `v0.4.0`

**100% AI-Agent-Automated Native Windows Desktop Video Editor for Editorial Short-Form & Multi-Ratio Content**

Turn raw talking-head footage — or any YouTube link — into polished, high-retention `9:16`, `4:5`, `1:1`, or `16:9` videos with local **AI Text Behind Subject** depth masking, automated highlight extraction, multi-speaker auto-split framing, Vision-verified contextual AI B-roll, 18 Brand Kits across 14 editorial architectures, word-level mixed typography subtitles, micro-SFX mastering, and a real-time multi-lane NLE Timeline Editor.

[![Version](https://img.shields.io/badge/version-v0.4.0-e67e45.svg)](#)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%2F%2011%20(x64)-0078D6.svg)](#download--install-windows-10--11)
[![License](https://img.shields.io/badge/license-Proprietary-6ce3b1.svg)](LICENSE)

</div>

---

## What's New in `v0.4.0`

- **AI Text Behind Subject (3-Layer Local Depth Masking — Zero Cloud Cost):**
  - Integrated **Robust Video Matting (`rvm_mobilenetv3_fp32.onnx`)** locally via ONNX Runtime (`src/pipeline/subjectMask.ts`), generating temporally smooth, flicker-free transparent foreground cutouts (**VP9 Alpha `yuva420p`**) at near real-time speed.
  - Composites talking-head footage in **4 precision layers** (Background Video → Behind-Subject Kinetic Text/Graphics → Pixel-Locked Transparent Speaker Foreground → Front Script/Cutaway Accents) so headlines, amber light-leaks, sketched ovals, and neon blobs genuinely pass **behind the speaker's head and shoulders** in both **Live Preview** and **Final Render MP4**.
  - Includes an optional **`AI Text Behind Subject`** toggle in the Create Wizard (auto-enabled for the 4 new Depth Editorial styles, toggleable off anytime for maximum speed on low-spec PCs).
- **4 New Original Depth Editorial Brand Kits & Architectures (18 Brand Kits / 14 Architectures Total):**
  - **Amber Noir Light-Leak (`amber-noir`):** Vertical amber glass light-leak bands, 1px architectural blueprint grid + crosshairs, stacked opacity-contrast kinetic typography (`Newsreader` italic + `Inter` heavy all-caps) behind the speaker, and crisp white exposure-flash scene transitions.
  - **Quiet-Luxury Plum Editorial (`quiet-luxury`):** Alabaster paneled aesthetic with overlapping Didone serif (`Playfair Display`), glowing golden 4-point sparkle period (`✦`), rotating 1px vector motifs (anchor-dot bounding frame, animated hand-drawn sketchy oval, floating `◇ ◇ ◇` diamonds), and serene full-bleed wall cutaway cards.
  - **Kinetic Lime Collage (`kinetic-lime`):** Giant tall condensed neon-lime lettering (`Oswald`) + floating organic lime blobs **behind** the speaker paired with crisp white handwritten script (`Dancing Script`) **in front**, plus clean white-canvas 3D globe cutaways with curved circular-path SVG text and sweeping 3D lime ribbons.
  - **Royal Cobalt Cream Editorial (`royal-cobalt`):** Warm champagne plaster cream canvas with royal cobalt bold/italic serif, golden sparkle (`✦`), minimalist 1px motifs, and full-bleed textured cream typography cutaway cards.
  - **Newest-First Brand Kit Ordering & 4-Mode Interactive Previews:** Brand Kits now sort chronologically from **newest-added at the top** (with custom user Brand Kits always #1) and display dedicated 4-scene interactive previews in the **Brand Kits** tab.
- **Pro-Grade NLE Timeline Editor Upgrades:**
  - **Universal Smart Split (`Ctrl+B` / `S`):** Slice **Subtitles**, **Motion Graphics**, or **Scenes** cleanly at the playhead (splits only the selected clip if playhead is inside it, or splits all crossing tracks in one Undo step), plus quick Split buttons in the **Clip Inspector** and **Live Subtitle Editor**.
  - **Centered Playhead Auto-Follow (`Ikuti Jarum`):** Automatically glides the timeline during playback so the playhead stays dead-center once it reaches mid-viewport.
  - **Click-to-Preview & Frame-Locked Playback Sync:** Clicking any clip jumps preview directly to that frame; persistent `<OffthreadVideo>` mounting and unified audio/video decoding keep preview frames 100% locked to the timeline across B-roll and split transitions.
  - **Magnetic Clip Snapping (`Snap` + Cyan Guide):** Snap edges cleanly to playhead and adjacent clips across all tracks (hold `Alt` to bypass temporarily).
  - **Free-Positionable Watermarks & Direct Drag-and-Drop Subtitles:** Drag text/logo watermarks and subtitles freely anywhere on the live 1:1 monitor with center snap guides and X/Y sliders.
- **Delta-Only Incremental Extend & Fast FFmpeg Trim:**
  - **Fast Trim:** Shortening a clip in **Projects & Results** trims the existing `final.mp4` directly via FFmpeg (~2s, 0% Remotion re-render) while keeping original edit quality intact.
  - **Incremental Extend:** Extending a clip's head or tail from the master source preserves the already-rendered middle core 100% untouched and only transcribes, directs, and renders the newly added seconds before stitching seamlessly.
  - Added smooth 60fps quadratic pressure edge auto-expand while dragging timeline handles and Windows file-lock safe swaps.
- **Upgraded Live Subtitle Editor (`Projects & Results`):**
  - Added **50-step Undo / Redo (`Ctrl+Z` / `Ctrl+Y`)** and per-row **Split (`Ctrl+B`)** so deleted or edited subtitles are always recoverable.
  - Added **whisper-smooth 60fps damped teleprompter Auto-Scroll** (zero jarring jumps, respects manual scrolling, keeps tracking while editing).
  - Calibrated subtitle-to-video sync (30fps frame-aligned cuts + `+0.08s` Whisper onset alignment + 1-click **`Sync -0.2s / -0.1s / +0.1s / +0.2s`** nudge toolbar) and automatic 2-way sync into **Timeline Editor**.

<details>
<summary>Previous Release Highlights (v0.3.0 & v0.2.0)</summary>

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
   - [**Download Auto-Editor-Studio-Setup.exe (Latest Release — v0.4.0)**](https://github.com/RedLineBoomBoom/Auto-Editor-Studio/releases/latest/download/Auto-Editor-Studio-Setup.exe)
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
