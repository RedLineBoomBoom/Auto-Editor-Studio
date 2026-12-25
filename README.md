<div align="center">

<img src="assets/app-icon.png" alt="Auto Editor Studio" width="84" />

# Auto Editor Studio `v0.1.0`

**100% AI-Agent-Automated Native Windows Desktop Video Editor for Editorial Short-Form Content**

Turn raw talking-head footage — or any YouTube link — into polished, high-retention 9:16 Reels, Shorts, and TikTok videos with automated highlight extraction, editorial motion graphics, word-level mixed typography subtitles, micro-SFX mastering, and a real-time NLE Timeline Editor.

[![Version](https://img.shields.io/badge/version-v0.1.0-e67e45.svg)](#)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%2F%2011%20(x64)-0078D6.svg)](#windows-installer-recommended)
[![License](https://img.shields.io/badge/license-MIT-6ce3b1.svg)](LICENSE)

</div>

---

## What Is Auto Editor Studio?

**Auto Editor Studio** is an AI-powered desktop video editing studio designed for creators, educators, podcasters, and agencies who want **tasteful, restrained editorial motion design** — without cluttered "AI slop" animations, manual timeline grinding, or heavy RAM usage.

Built as a lightweight **native Windows desktop application** (C# WinForms + Microsoft Edge WebView2 + pre-compiled Node.js backend + Remotion 1080×1920 30fps renderer + FFmpeg mastering), Auto Editor Studio runs at **~95 MB idle RAM** while giving you full creative control from raw footage to final multi-format export.

---

## Key Features

- **Direct Local Footage & YouTube URL Ingestion**
  - Drag & drop 1 or multiple raw talking-head videos (9:16 or 16:9 — AI seamlessly stitches multiple clips without awkward mid-highlight jumps), **or paste any YouTube / Shorts / Live link directly** (`yt-dlp` auto-managed with optional fast partial-section download).
- **Smart Pre-STT Highlight Slicing (1 to 10 Videos from 1 Recording)**
  - Automatically scans long recordings (even 1–2+ hours) in chapter-partitioned slices before word-level transcription to keep API usage minimal and timestamp accuracy sharp.
  - Saves all generated highlights into **one clean project folder** with distinct, readable filenames based on each clip's title.
- **11 Original Brand Kits & 7 Editorial Visual Architectures**
  - Includes 11 built-in original Brand Kits (zero default watermark) across 7 distinct visual architectures:
    - `Editorial Split-Screen`
    - `Motion Canvas Full-Screen` (3-column boards, ascending podiums, messenger chat UI, circular speaker avatar)
    - `Dark Spotlight Noir` (volumetric overhead spotlight cone + 3-tier borderless typography)
    - `Paper Collage Parallax` (2.5D white cutout cards & tilted Polaroid framing)
    - `Sketch Board Editorial` (drafting dot-grid + bold ink borders & hard shadows)
    - `Dome Arch Infographic` (double-arch semicircular dome speaker cutout + radial hub-and-spoke diagram + floating 3D-bezel phone showcase)
    - `Data Cards & Visual Math` (3 floating trigger cards on hook + segmented bar-meter matrix + checkmark selection toggle + full-screen visual math breakdown)
- **Dual Static Template & Generative Style Engine + 3-Mode Batch Diversity**
  - Switch between **Template Statis** (consistent brand look) and **Generative Style** (deterministic seeded variations per render), plus **3 anti-clone batch modes** when generating 2–10 clips:
    1. *Same Style, Different Composition*
    2. *Rotate Architecture per Clip (No Repeats)*
    3. *Rotate Full Brand Kit per Clip*
- **Mandatory 3-Second Opening Title Hook & Mixed-Typography Subtitles**
  - Every clip opens cleanly with a guaranteed 3-second editorial title hook, paired with word-level proofread captions (`Sans + Italic Serif + Accent`) and automatic 16:9 per-shot face auto-centering.
- **Live Inline Duration Trimmer + Real-Time NLE Timeline Editor**
  - Drag timeline handles directly inside **Projects & Results** to **trim/shorten OR extend/shift duration** from the original raw master video with real-time live video & audio preview.
  - Open any clip in the **1:1 Pixel-Identical Timeline Editor** (powered by `@remotion/player`) to drag/trim scenes, graphics, subtitles, and SFX, add custom **text or image logo watermarks**, and re-render immediately.
- **Broadcast-Ready Audio & Multi-Format Export**
  - Voice polishing, synchronized micro-SFX, sidechain BGM ducking mastered to **`-14 LUFS`**, and export to **MP4, MOV, MKV, WebM, AVI, FLV, or WMV** with custom codec & CRF quality control.
- **Low-Spec PC Friendly**
  - Adaptive hardware performance profiles (`Auto`, `Low-Spec`, `Balanced`, `Fast`) and strict inactive-tab media unloading.

---

## Download & Install (Windows 10 / 11)

### Option 1: One-Click Windows Setup Wizard (Recommended)

1. Download **`Auto-Editor-Studio-Setup.exe`** from GitHub Releases:
   - [**Download Auto-Editor-Studio-Setup.exe (Latest Release — v0.1.0)**](https://github.com/RedLineBoomBoom/Auto-Editor-Studio/releases/latest/download/Auto-Editor-Studio-Setup.exe)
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
   - **Gemini API Key** *(required — AI Director, Highlight Selection, Visual QA)*: Get a key from [Google AI Studio](https://aistudio.google.com/apikey).
   - **Groq API Key** *(recommended default — ultra-fast word-level Whisper STT)*: Get a key from [Groq Console](https://console.groq.com/keys). *(Optional alternatives: Deepgram, OpenAI, or Gemini STT.)*
4. Click **Simpan Pengaturan** — you're ready to edit!
   *(You can also click **Tes Demo Offline** on the main screen to test rendering without any API keys.)*

---

## Project Architecture

```text
Auto-Editor-Studio/
├── Auto Editor Studio.exe       # Native Windows x64 WebView2 desktop shell
├── desktop/                     # C# WinForms WebView2 host source & runtime DLLs
├── setup/                       # Native Windows Setup Wizard (.exe + C# source + .bat/.ps1)
├── presets/brands/              # 11 original JSON Brand Kit presets
├── assets/                      # App icons & SFX/BGM folders
└── src/
    ├── server/                  # Pre-compiled Express API & background job manager
    ├── pipeline/                # YouTube downloader, stitcher, chapter clipper, STT, rough-cut, AI Director, QA, renderer
    ├── remotion/                # 1080×1920 30fps Remotion composition, 7 visual styles, motion curves
    ├── schema/                  # Zod schemas for BrandKit, TimelineEDL, and ExportOptions
    └── ui/                      # Vite + React Studio UI (Create, Projects + Inline Timeline, NLE Timeline Editor, Brand Kits, Settings)
```

---

## Requirements

- **OS:** Windows 10 or Windows 11 (64-bit) with Microsoft Edge WebView2 Runtime (pre-installed on Windows 10/11)
- **Runtime:** Node.js 20+ & FFmpeg *(automatically installed by `Auto-Editor-Studio-Setup.exe` if missing)*
- **RAM:** 4 GB minimum (8 GB+ recommended for faster 1080p rendering)

---

## License

Released under the [MIT License](LICENSE).
