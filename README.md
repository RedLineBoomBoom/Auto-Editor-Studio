<div align="center">

<img src="assets/app-icon.png" alt="Auto Editor Studio" width="84" />

# Auto Editor Studio `v0.3.0`

**100% AI-Agent-Automated Native Windows Desktop Video Editor for Editorial Short-Form & Multi-Ratio Content**

Turn raw talking-head footage — or any YouTube link — into polished, high-retention `9:16`, `4:5`, `1:1`, or `16:9` videos with automated highlight extraction, multi-speaker auto-split framing, Vision-verified contextual AI B-roll, editorial motion graphics, word-level mixed typography subtitles, micro-SFX mastering, and a real-time multi-lane NLE Timeline Editor.

[![Version](https://img.shields.io/badge/version-v0.3.0-e67e45.svg)](#)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%2F%2011%20(x64)-0078D6.svg)](#download--install-windows-10--11)
[![License](https://img.shields.io/badge/license-MIT-6ce3b1.svg)](LICENSE)

</div>

---

## What's New in `v0.3.0`

- **Dynamic Multi-Lane Anti-Overlap Timelines (All Timelines & Tracks):**
  - Applied greedy visual interval packing across **every track** (**Graphics**, **Subtitles**, **Scenes**, **SFX**) in the **Timeline Editor** as well as the **Inline Video Timeline** inside **Projects & Results**.
  - Tracks remain compact at **1 row** when items do not overlap and automatically expand downward into **2, 3, or more sub-lanes** whenever clips collide visually — eliminating overlapping labels and hard-to-click stacked clips.
  - Added manual **`+` / `−`** lane buttons on every track header plus **vertical drag-and-drop** to move clips directly between sub-lanes.
- **Zero Empty Space + Automatic Multi-Speaker Split-Screen (2–3 Speakers):**
  - Eliminated blank canvas / black gaps during monologues across **all 14 Brand Kits**: whenever no motion graphic or B-roll cutaway is active, the stage smoothly zooms back into a 100% full-frame talking-head view.
  - Upgraded per-shot Gemini Vision face tracking (chunked with automatic retry & anti-wall-gap guard) to detect **2–3 foreground speakers** in 16:9 podcasts/interviews and automatically render stacked 2- or 3-panel vertical split-screens dead-centered on every speaker's face.
- **AI Auto B-Roll Agent with Gemini Vision Relevance QA (Optional):**
  - Optional contextual B-roll engine supporting **Hybrid** (recommended), **Internet Stock**, **AI Cinematic Motion**, and **AI Video** modes.
  - Combines **Wikipedia Editorial PageImages**, **Wikimedia Commons**, and **Openverse CC** (100% zero-API-key) with optional **Pexels / Pixabay** HD stock video and **Gemini Image/Video** generation, animated with smooth 30fps FFmpeg Ken Burns motion.
  - Every candidate image is vetted by a **Gemini Vision Relevance Judge (`≥ 7/10` quality gate)** to reject off-topic results, cluttered desktops, screenshots, and collages before entering the timeline.
- **3-Step Guided Create Wizard & Multi-Aspect-Ratio Export (`9:16`, `4:5`, `1:1`, `16:9`):**
  - Redesigned **New Video Edit** into a clean, step-by-step wizard (`1. Footage & Ratio` → `2. Brand Kit & AI Automation` → `3. Review & Export`) with **Next / Back** controls, clickable stepper navigation, sticky live style preview, and responsive multi-clip result buttons.
  - Added full end-to-end aspect ratio support (`9:16` Vertical Reels/Shorts, `4:5` Portrait Feed, `1:1` Square, and `16:9` Landscape with automatic side-by-side split staging).
- **3 New Original Brand Kits & Visual Architectures (14 Brand Kits / 10 Architectures Total):**
  - **Emerald Lime 2.5D (`lime-kinetic`):** Dark emerald & electric lime 2.5D UI storytelling, animated NLE timeline cards, and floating depth orbs.
  - **White SaaS Dashboard (`saas-studio`):** Clean light SaaS interface top bar, pastel status columns, and soft-shadow rounded video framing.
  - **Apple Dark Keynote (`apple-keynote`):** Minimalist dark keynote product slides with crisp 3-zone hierarchy.
- **Dark / Light Mode Switch, Bilingual UI (`ID` / `EN`) & Custom Output Folder:**
  - Added a tactile sliding **Light / Dark Mode** light-switch toggle and **Globe (`ID` / `EN`)** instant auto-translating language switcher in the sidebar footer, with refined light-mode contrast and shadow styling.
  - Added a native Windows **Custom Output Folder (`PROJECTS_DIR`)** picker in **Assets & Settings** with cross-drive safe file moving and one-click output folder opening.
- **Render Reliability & Quota Hardening:**
  - Dedicated workspace render temp directory (`.remotion-tmp`) and automatic Remotion stitch retry guard to prevent Windows `C:\Temp` disk/cleanup failures on long multi-clip renders.
  - Added a 5-minute 429 cooldown cache in the Gemini client and fixed overlay envelope opacity across the 3 new visual architectures.

<details>
<summary>Previous Release Highlights (v0.2.0)</summary>

- **Drag & Drop Subtitle Editing:** Drag word pills within or across subtitle lines (with monotonic timing redistribution), reorder subtitle rows via grip handles (`⋮⋮`), and drag the Live Subtitle vertical offset (`captionOffsetY`) directly on the preview.
- **Resizable Video Preview in Timeline Editor:** Drag the horizontal splitter bar (`320px–880px`) to resize the live monitor.
- **Collapsible Multi-Video Project Folders & Stable Newest-First Sorting:** Batch outputs group cleanly into collapsible folder dropdowns locked sequentially (`01 → 0N`).
- **Fullscreen 9:16 Playback & Playhead Scrubbing Fixes:** Fixed vertical fullscreen scaling (`object-fit: contain`), project-switching lock, and horizontal-scroll scrub alignment.

</details>

---

## What Is Auto Editor Studio?

**Auto Editor Studio** is an AI-powered desktop video editing studio designed for creators, educators, podcasters, and agencies who want **tasteful, restrained editorial motion design** — without cluttered "AI slop" animations, manual timeline grinding, or heavy RAM usage.

Built as a lightweight **native Windows desktop application** (C# WinForms + Microsoft Edge WebView2 + pre-compiled Node.js backend + Remotion 30fps renderer + FFmpeg mastering), Auto Editor Studio runs at **~50–95 MB idle RAM** while giving you full creative control from raw footage to final multi-format export.

---

## Key Features

- **Direct Local Footage & YouTube URL Ingestion**
  - Drag & drop 1 or multiple raw talking-head videos (9:16 or 16:9 — AI seamlessly stitches multiple clips without awkward mid-highlight jumps), **or paste any YouTube / Shorts / Live link directly** (`yt-dlp` auto-managed with optional fast partial-section download).
- **Smart Pre-STT Highlight Slicing (1 to 10 Videos from 1 Recording)**
  - Automatically scans long recordings (even 1–2+ hours) in chapter-partitioned slices before word-level transcription to keep API usage minimal and timestamp accuracy sharp.
  - Saves all generated highlights into **one clean project folder** with distinct, readable filenames based on each clip's title.
- **14 Original Brand Kits & 10 Editorial Visual Architectures**
  - Includes 14 built-in original Brand Kits (zero default watermark) across 10 distinct visual architectures:
    - `Editorial Split-Screen`
    - `Motion Canvas Full-Screen` (3-column boards, ascending podiums, messenger chat UI, circular speaker avatar)
    - `Dark Spotlight Noir` (volumetric overhead spotlight cone + 3-tier borderless typography)
    - `Paper Collage Parallax` (2.5D white cutout cards & tilted Polaroid framing)
    - `Sketch Board Editorial` (drafting dot-grid + bold ink borders & hard shadows)
    - `Dome Arch Infographic` (double-arch semicircular dome speaker cutout + radial hub-and-spoke diagram + floating 3D-bezel phone showcase)
    - `Data Cards & Visual Math` (3 floating trigger cards on hook + segmented bar-meter matrix + checkmark selection toggle + full-screen visual math breakdown)
    - `Emerald Lime 2.5D` (dark emerald + electric lime NLE cards & kinetic floating orbs)
    - `White SaaS Dashboard` (clean bright workspace top-bar, pastel columns & rounded preview card)
    - `Apple Dark Keynote` (minimalist dark product-keynote slide layouts)
- **Dual Static Template & Generative Style Engine + 3-Mode Batch Diversity**
  - Switch between **Template Statis** (consistent brand look) and **Generative Style** (deterministic seeded variations per render), plus **3 anti-clone batch modes** when generating 2–10 clips:
    1. *Same Style, Different Composition*
    2. *Rotate Architecture per Clip (No Repeats)*
    3. *Rotate Full Brand Kit per Clip*
- **Mandatory 3-Second Opening Title Hook, Multi-Speaker Split & Mixed-Typography Subtitles**
  - Every clip opens cleanly with a guaranteed 3-second editorial title hook, paired with word-level proofread captions (`Sans + Italic Serif + Accent`), zero-empty-space monologue zooming, and automatic 16:9 multi-speaker face tracking & split-screen framing.
- **Live Inline Duration Trimmer + Multi-Lane Real-Time NLE Timeline Editor**
  - Drag timeline handles directly inside **Projects & Results** to **trim/shorten OR extend/shift duration** from the original raw master video with real-time live video & audio preview.
  - Open any clip in the **1:1 Pixel-Identical Timeline Editor** (powered by `@remotion/player`) with zero-overlap multi-lane tracks, manual track row controls, drag-and-drop subtitles, custom **text or image logo watermarks**, and instant re-render.
- **Broadcast-Ready Audio & Multi-Format Export**
  - Voice polishing, synchronized micro-SFX, sidechain BGM ducking mastered to **`-14 LUFS`**, and export to **MP4, MOV, MKV, WebM, AVI, FLV, or WMV** with custom codec & CRF quality control across `9:16`, `4:5`, `1:1`, or `16:9`.
- **Low-Spec PC Friendly**
  - Adaptive hardware performance profiles (`Auto`, `Low-Spec`, `Balanced`, `Fast`) and strict inactive-tab media unloading.

---

## Download & Install (Windows 10 / 11)

### Option 1: One-Click Windows Setup Wizard (Recommended)

1. Download **`Auto-Editor-Studio-Setup.exe`** from GitHub Releases:
   - [**Download Auto-Editor-Studio-Setup.exe (Latest Release — v0.3.0)**](https://github.com/RedLineBoomBoom/Auto-Editor-Studio/releases/latest/download/Auto-Editor-Studio-Setup.exe)
   - Or browse all release files on the [**Releases Page**](https://github.com/RedLineBoomBoom/Auto-Editor-Studio/releases).
2. Double-click **`Auto-Editor-Studio-Setup.exe`** and click **Install**.
3. The installer will automatically:
   - Check and install **Node.js LTS** and **FFmpeg** (via `winget`) if they are not yet installed on your PC.
   - Download the clean application files into `%LOCALAPPDATA%\Auto Editor Studio` (or any custom folder you choose).
   - Install dependencies, build the Studio UI & server, and create **Desktop** and **Start Menu** shortcuts.
   - Launch **Auto Editor Studio** automatically when finished.

> **Note:** Because this is an unsigned open-source community release, Windows SmartScreen may show a *"Windows protected your PC"* prompt. Click **More info → Run anyway** (or inspect the full installer source code in [`setup/AutoEditorSetup.cs`](setup/AutoEditorSetup.cs)).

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
- **RAM:** 4 GB minimum (8 GB+ recommended for faster 1080p rendering)

---

## License

Released under the [MIT License](LICENSE).
