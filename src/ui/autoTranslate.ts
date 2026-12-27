import type { AppLang } from "./i18n";

/**
 * Complete Indonesian -> English dictionary covering every UI label, button,
 * heading, option, tooltip, placeholder, and hint across Auto Editor Studio.
 */
const EXACT_ID_TO_EN: Record<string, string> = {
  // Navigation & Global
  "Edit Video Baru": "New Video Edit",
  "Proyek & Hasil": "Projects & Output",
  "Proyek & Hasil Video": "Projects & Rendered Videos",
  "Aset & Pengaturan": "Assets & Settings",
  "Buka Pengaturan": "Open Settings",
  "Simpan": "Save",
  "Menyimpan...": "Saving...",
  "Tersimpan": "Saved",
  "Hapus": "Delete",
  "Tutup": "Close",
  "Batal": "Cancel",
  "Reset": "Reset",
  "Putar": "Play",
  "Acak": "Shuffle",
  "Acak Variasi": "Shuffle Variation",
  "Acak Rencana": "Shuffle Plan",
  "Tes": "Test",
  "Buka": "Open",
  "Buka Folder Output": "Open Output Folder",
  "Belum disimpan": "Unsaved",
  "Belum diset": "Not set",
  "Siap": "Ready",
  "Terhubung": "Connected",
  "Belum Diisi": "Not Set",
  "Aktif": "Active",
  "Opsional": "Optional",

  // CreateView
  "Tes Demo Offline": "Run Offline Demo",
  "Uji render tema terpilih tanpa memerlukan API key":
    "Test-render the selected theme without needing API keys",
  "1. Footage Mentah": "1. Raw Footage",
  "File Lokal": "Local Files",
  "Link YouTube": "YouTube Link",
  "Ambil Video": "Fetch Video",
  "Mengecek...": "Checking...",
  "Kualitas:": "Quality:",
  "1080p HD": "1080p HD",
  "720p Cepat": "720p Fast",
  "Hapus link YouTube": "Remove YouTube link",
  "Hapus footage": "Remove footage",
  "Naikkan urutan": "Move up",
  "Turunkan urutan": "Move down",
  "Tambah Footage": "Add Footage",
  "Tarik & lepas 1 atau beberapa video talking-head di sini":
    "Drag & drop 1 or multiple talking-head videos here",
  "Bisa banyak footage sekaligus (AI otomatis rajut jadi 1 tanpa awkward cut) • MP4 / MOV / MKV • 9:16 atau 16:9":
    "Supports multiple footages at once (AI seamlessly stitches into 1 with no awkward cuts) • MP4 / MOV / MKV • 9:16 or 16:9",
  "Tempel link YouTube / Shorts / Live (cth: https://www.youtube.com/watch?v=...)":
    "Paste YouTube / Shorts / Live link (e.g. https://www.youtube.com/watch?v=...)",
  "di bawah jika hanya ingin unduh potongan tertentu.":
    "below if you only want to download a specific segment.",
  "Tambah B-Roll (Opsional)": "Add B-Roll (Optional)",
  "Custom BGM (Opsional)": "Custom BGM (Optional)",
  "Nama Proyek (slug folder output)": "Project Name (output folder slug)",
  "contoh: edukasi-dana-darurat": "e.g.: emergency-fund-guide",
  "contoh: 02:10": "e.g.: 02:10",
  "contoh: 03:15": "e.g.: 03:15",
  "2. Pengaturan Otomasi AI": "2. AI Automation Settings",
  "1. AI Agent Potong Video Otomatis (Pra-Groq)":
    "1. AI Agent Auto Highlight Clipper (Pre-Groq)",
  "Jika video melebihi durasi target, AI Agent memotong klip terbaiknya terlebih dahulu":
    "If the video exceeds the target duration, AI Agent extracts the best clip first",
  "sebelum": "before",
  "dikirim ke Groq STT agar kuota tetap hemat":
    "sending to Groq STT to save quota",
  "Jumlah Video Dihasilkan dari Footage Ini":
    "Number of Videos to Generate from This Footage",
  "Jumlah video kustom (1-10)": "Custom video count (1-10)",
  "1 folder proyek": "1 project folder",
  "Target Durasi per Video": "Target Duration per Video",
  "~45 detik per video": "~45 seconds per video",
  "~60 detik per video": "~60 seconds per video",
  "~90 detik per video": "~90 seconds per video",
  "~120 detik per video": "~120 seconds per video",
  "Potong Manual — Mulai (opsional, mm:ss)": "Manual Trim — Start (optional, mm:ss)",
  "Potong Manual — Selesai (opsional, mm:ss)": "Manual Trim — End (optional, mm:ss)",
  "Mulai/Selesai": "Start/End",
  "Auto Retake & Silence Cut": "Auto Retake & Silence Cut",
  "Buang jeda hening & pilih otomatis take terbaik dari kalimat yang diulang":
    "Remove long pauses & automatically pick the best take from repeated lines",
  "Matikan jika ingin meninjau/edit subtitle & timeline terlebih dahulu sebelum render":
    "Turn off if you want to review/edit subtitles & timeline before final rendering",
  "AI Smart Mix — Kombinasi gaya otomatis & segar tiap render":
    "AI Smart Mix — Fresh automatic style blend on every render",
  "Motion Canvas Full-Screen — Board 3 kolom, podium, chat UI & avatar bulat":
    "Motion Canvas Full-Screen — 3-column board, podium, chat UI & circular cam",
  "Dome Arch Infographic — Kubah setengah lingkaran bawah + hub sistem & phone UI":
    "Dome Arch Infographic — Bottom semi-circle arch + system hub & phone UI",
  "Data Cards & Visual Math — 3 kartu ikon hook + bar meter matrix + toggle ✓ & math":
    "Data Cards & Visual Math — 3 icon hook cards + bar meter matrix + ✓ toggle & math",
  "Emerald Lime 2.5D — Kanvas hijau gelap + pil lime neon + NLE Timeline & rating 5 bintang":
    "Emerald Lime 2.5D — Dark emerald canvas + neon lime pills + NLE Timeline & 5-star rating",
  "White SaaS Dashboard — Kanvas UI putih bersih + grid kalender pastel + animasi klik kursor":
    "White SaaS Dashboard — Crisp white SaaS UI + pastel calendar grid + animated cursor click",
  "Apple Dark Keynote — Slide gelap minimalis 2 warna + checklist biru iOS + chat iMessage":
    "Apple Dark Keynote — Minimalist 2-color dark slides + iOS blue checklists + iMessage chat",
  "Emerald Lime 2.5D (Kanvas Hijau Zamrud Gelap + Pil Lime Neon + UI Timeline NLE & Kartu Rating 5 Bintang)":
    "Emerald Lime 2.5D (Dark Emerald Canvas + Neon Lime Pills + NLE Timeline UI & 5-Star Rating Card)",
  "White SaaS Dashboard (Kanvas SaaS Putih Bersih + Grid Kalender Pastel + Kartu KPI & Klik Kursor CTA)":
    "White SaaS Dashboard (Crisp White SaaS Canvas + Pastel Calendar Grid + KPI Card & Cursor Click CTA)",
  "Apple Dark Keynote (Slide Gelap Minimalis 2 Warna + Checklist Biru iOS + Chat iMessage + Strip Preview A/B/C)":
    "Apple Dark Keynote (Minimalist 2-Color Dark Slides + iOS Blue Checklist + iMessage Chat + A/B/C Preview Strip)",
  "Editorial Split Variatif — Split-screen dengan ritme & variasi acak":
    "Editorial Split Variants — Split-screen with dynamic rhythm & randomized layouts",
  "Mode Batch aktif: AI Agent akan otomatis mencari":
    "Batch Mode active: AI Agent will automatically find",
  "dari 1 footage ini dan menyimpan":
    "from this footage and save",
  "di dalam": "inside",
  "Buang jeda hening panjang & pilih take kalimat terbaik otomatis":
    "Remove long silences & automatically pick the cleanest spoken take",
  "Hybrid Ilustrasi Flat-Vector (80/20)": "Hybrid Flat-Vector Illustrations (80/20)",
  "Ikon vektor bersih + fallback ilustrasi custom Gemini saat analogi spesifik":
    "Clean vector icons + custom Gemini illustration fallback for specific analogies",
  "Visual QA Otomatis (Gemini Vision)": "Auto Visual QA (Gemini Vision)",
  "Periksa keyframe otomatis agar teks tidak menabrak wajah atau keluar safe zone":
    "Automatically inspect keyframes so text never overlaps faces or exits safe zones",
  "Langsung Render Final": "Render Final Immediately",
  "3. Pilih Brand Kit Kreator": "3. Choose Creator Brand Kit",
  "Mode Gaya Editing (berlaku untuk semua Brand Kit)":
    "Editing Style Mode (applies to all Brand Kits)",
  "Template Statis (Pakem Tetap)": "Static Template (Fixed Blueprint)",
  "Generative Style (Unik Tiap Render)": "Generative Style (Unique Each Render)",
  "Arsitektur Gaya Editing (Mewarisi Warna & Font Brand Kit)":
    "Editing Style Architecture (Inherits Brand Kit Colors & Fonts)",
  "Sama Gaya, Beda Komposisi": "Same Style, Different Compositions",
  "Beda Gaya Tiap Klip": "Different Style per Clip",
  "Beda Brand Kit Tiap Klip": "Different Brand Kit per Clip",
  "Tetap memakai gaya & warna pilihanmu, tapi tiap klip dijamin memakai resep opening, komposisi grafis, tekstur canvas, & gaya subtitle yang berbeda semua.":
    "Keeps your chosen style & colors, while guaranteeing every clip gets a unique opening recipe, graphic layout, canvas texture, & subtitle accent.",
  "Warna & font tetap konsisten dengan Brand Kit terpilih, tapi tiap klip otomatis dirotasi ke arsitektur gaya editing berbeda tanpa ada yang dobel.":
    "Keeps your Brand Kit colors & fonts consistent, while rotating each clip through a distinct editing architecture with zero repeats.",
  "Tiap klip otomatis memakai Brand Kit berbeda (warna, font, tekstur, & arsitektur 100% unik di setiap video).":
    "Automatically assigns a different Brand Kit to each clip (100% unique colors, fonts, texture, & architecture per video).",
  "Dark Spotlight Noir — Sorotan atas + tipografi 3-tingkat raksasa":
    "Dark Spotlight Noir — Top spotlight + giant 3-tier typography",
  "Paper Collage Parallax — Guntingan kertas putih + Polaroid miring":
    "Paper Collage Parallax — White paper cutouts + tilted Polaroid frames",
  "Sketch Board Editorial — Papan garis tinta tajam + bayangan editorial":
    "Sketch Board Editorial — Crisp ink drafting board + editorial hard shadows",
  "Menunggu log pipeline...": "Waiting for pipeline logs...",
  "Sedang Memproses...": "Processing...",
  "Buat Draft Timeline Saja": "Generate Draft Timeline Only",
  "Buka Proyek": "Open Project",
  "Link YouTube ini sudah ditambahkan.": "This YouTube link has already been added.",
  "Gagal mengambil info YouTube.": "Failed to fetch YouTube video info.",
  "Gagal memulai proses.": "Failed to start pipeline job.",
  "Unggah minimal 1 video lokal atau masukkan link YouTube terlebih dahulu.":
    "Please upload at least 1 local video or enter a YouTube link first.",

  // StyleLivePreview
  "Live Preview Gambaran Render": "Live Render Preview",
  "Ringkasan Gaya Terpilih": "Selected Style Summary",
  "Putar ulang animasi preview": "Replay preview animation",
  "Acak seed variasi secara real-time": "Shuffle variation seed in real time",
  "Pakem statis tetap (identik setiap render)":
    "Fixed static blueprint (identical every render)",
  "Seed Variasi:": "Variation Seed:",
  "Variasi Aktif:": "Active Variation:",
  "Aksen Subtitle:": "Subtitle Accent:",
  "Konsistensi:": "Consistency:",
  "Font:": "Font:",
  "Editorial Split-Screen": "Editorial Split-Screen",
  "Garis Bawah Aksen": "Accent Underline",
  "Pita Aksen Miring": "Tilted Accent Ribbon",
  "Gaya Scene 1": "Scene 1 Style",
  "Gaya Scene 2": "Scene 2 Style",
  "Tampilan Cutaway": "Cutaway View",
  "Tampilan Hook": "Hook View",

  // ProjectsView
  "Belum ada proyek": "No projects yet",
  "Final MP4": "Final MP4",
  "Live Subtitle": "Live Subtitle",
  "Putar video bersih dengan subtitle hasil edit secara real-time":
    "Play clean video with live edited subtitles in real time",
  "Tarik ke atas/bawah untuk menggeser posisi vertikal subtitle (double-click untuk reset)":
    "Drag up/down to adjust subtitle vertical position (double-click to reset)",
  "Draft timeline belum dirender menjadi MP4.":
    "Timeline draft has not been rendered to MP4 yet.",
  "Timeline tidak tersedia": "Timeline not available",
  "FILE HASIL EXPORT": "EXPORTED FILES",
  "SAMPLE QA KEYFRAMES (klik untuk perbesar)":
    "SAMPLE QA KEYFRAMES (click to enlarge)",
  "Editor Subtitle (Live)": "Subtitle Editor (Live)",
  "Timeline JSON": "Timeline JSON",
  "Simpan Perubahan EDL": "Save EDL Changes",
  "Render selesai — video final sudah diperbarui.":
    "Render complete — final video has been updated.",
  "Sedang Mengekspor...": "Exporting...",
  "Konversi langsung dari hasil render terakhir tanpa re-render Remotion (~3-10 detik)":
    "Direct conversion from last rendered master without Remotion re-render (~3-10s)",
  "LIVE PREVIEW DURASI BARU": "LIVE PREVIEW NEW DURATION",
  "PREVIEW POTONG DURASI": "TRIM DURATION PREVIEW",
  "Membuka Remotion Studio di jendela baru...":
    "Opening Remotion Studio in a new window...",
  "Memotong durasi video & memulai render ulang...":
    "Trimming video duration & starting re-render...",
  "Memotong durasi video & menyinkronkan subtitle/grafis...":
    "Trimming video duration & syncing subtitles/graphics...",
  "Mengambil rentang baru dari footage asli...":
    "Extracting new range from original master footage...",
  "timeline.json tersimpan & SFX otomatis disinkronkan.":
    "timeline.json saved & SFX automatically synced.",

  // InlineVideoTimeline
  "Putar / Jeda video": "Play / Pause video",
  "Set Awal": "Set In",
  "Set Akhir": "Set Out",
  "Set awal klip di posisi playhead": "Set clip start at playhead",
  "Set akhir klip di posisi playhead": "Set clip end at playhead",
  "5s Awal": "5s Start",
  "5s Akhir": "5s End",
  "Tambah 5 detik di bagian awal dari footage asli":
    "Add 5 seconds before clip start from original footage",
  "Tambah 5 detik di bagian akhir dari footage asli":
    "Add 5 seconds after clip end from original footage",
  "Perlebar ruang tarik kiri/kanan pada timeline":
    "Expand left/right drag margin on timeline",
  "Rentang mm:ss": "Range mm:ss",
  "Input angka mm:ss bebas dari seluruh rekaman asli":
    "Enter any mm:ss timestamp range from the original recording",
  "Mulai di Video Asli": "Start in Original Video",
  "Selesai di Video Asli": "End in Original Video",
  "Total video asli:": "Original video length:",
  "◀ Tarik +Awal": "◀ Drag +Start",
  "Tarik +Akhir ▶": "Drag +End ▶",
  "Tarik ke KIRI untuk menambah durasi awal, tarik ke KANAN untuk memotong awal":
    "Drag LEFT to extend start, drag RIGHT to trim start",
  "Tarik ke KANAN untuk menambah durasi akhir, tarik ke KIRI untuk memotong akhir":
    "Drag RIGHT to extend end, drag LEFT to trim end",
  "Durasi:": "Duration:",
  "• Asli:": "• Source:",
  "Tarik handle ke": "Drag handles",
  "luar (hijau)": "outward (green)",
  "untuk": "to",
  "menambah durasi": "extend duration",
  ", ke": ", or",
  "dalam": "inward",
  "memotong": "trim",
  ", atau seret bagian tengah untuk": ", or drag the middle section to",
  "menggeser klip": "shift the clip",
  "Tarik handle kiri/kanan untuk memotong durasi video, atau geser kotak grafis untuk ubah timing.":
    "Drag left/right handles to trim duration, or drag graphic blocks to adjust timing.",
  "Potong & Render Ulang": "Trim & Re-render",
  "Terapkan & Render Ulang": "Apply & Re-render",
  "Ambil Draft Saja": "Extract Draft Only",
  "Monolog 9:16": "9:16 Monologue",
  "Cutaway / Grafis": "Cutaway / Graphics",
  "Hook Judul": "Title Hook",
  "Alur Proses": "Process Flow",

  // SubtitleEditor
  "Kata": "Word",
  "Tambah kata di akhir baris ini": "Add word at end of this line",
  "Hapus baris subtitle ini": "Delete this subtitle row",
  "Hapus kata ini": "Delete this word",
  "Lompat ke waktu ini di Live Preview": "Jump to this timestamp in Live Preview",
  "Tarik baris ini untuk menukar urutan baris subtitle":
    "Drag this row to reorder subtitle lines",
  "Klik untuk ganti gaya: Sans -> Italic -> Accent":
    "Click to cycle style: Sans -> Italic -> Accent",

  // ExportSettingsPanel
  "Reset CRF ke default (18)": "Reset CRF to default (18)",

  // TimelineEditorView
  "Memuat timeline proyek...": "Loading project timeline...",
  "Grafis": "Graphics",
  "NAVIGASI": "NAVIGATION",
  "Watermark & Tema": "Watermark & Theme",
  "Split Scene": "Split Scene",
  "Potong Scene di Playhead (S)": "Split Scene at Playhead (S)",
  "Putar / Jeda (Space)": "Play / Pause (Space)",
  "Ke awal (0:00)": "Jump to start (0:00)",
  "Ke akhir": "Jump to end",
  "Mundur 0,1 dtk (←)": "Step back 0.1s (←)",
  "Maju 0,1 dtk (→)": "Step forward 0.1s (→)",
  "Kecepatan putar": "Playback speed",
  "Bunyikan preview SFX saat playback": "Play SFX preview during playback",
  "Tampilkan seluruh durasi video": "Fit entire video duration",
  "Geser timeline ke kiri": "Pan timeline left",
  "Geser timeline ke kanan": "Pan timeline right",
  "Geser atau klik untuk berpindah bagian timeline (Mouse Wheel juga bisa geser kiri/kanan)":
    "Drag or click to pan the timeline (Mouse Wheel also scrolls left/right)",
  "Tarik ke bawah untuk memperbesar preview video, tarik ke atas untuk memperkecil (double-click untuk reset)":
    "Drag down to enlarge video preview, drag up to shrink (double-click to reset)",
  "Chapter Pill (Bab)": "Chapter Pill",
  "Memulai render MP4 final sesuai timeline terbaru...":
    "Starting final MP4 render from latest timeline...",
  "Timeline & SFX disinkronkan otomatis lalu disimpan.":
    "Timeline & SFX automatically synced and saved.",
  "Geser playhead ke tengah scene (>0,35s dari tepi) untuk split.":
    "Move playhead inside a scene (>0.35s from edges) to split.",
  "Footage sumber tidak ditemukan untuk proyek ini.":
    "Source footage not found for this project.",
  "Preview dijeda untuk hemat RAM.": "Preview paused to save RAM.",

  // ClipInspector (Inspector Studio — Screenshot 2!)
  "Inspector Studio": "Studio Inspector",
  "Tema Brand Kit (Live Update)": "Brand Kit Theme (Live Update)",
  "Mode & Gaya Editing (Live)": "Editing Mode & Style (Live)",
  "Template Statis": "Static Template",
  "Generative Style": "Generative Style",
  "AI Smart Mix (Perpaduan Dinamis)": "AI Smart Mix (Dynamic Blend)",
  "Editorial Split Variatif": "Editorial Split Variants",
  "Motion Canvas Full-Screen": "Motion Canvas Full-Screen",
  "Dark Spotlight Noir": "Dark Spotlight Noir",
  "Paper Collage Parallax": "Paper Collage Parallax",
  "Sketch Board Editorial": "Sketch Board Editorial",
  "Dome Arch Infographic": "Dome Arch Infographic",
  "Data Cards & Visual Math": "Data Cards & Visual Math",
  "Acak variasi layout, sudut, arah masuk, & posisi secara real-time":
    "Randomize layout, angles, entry directions, & positions in real time",
  "Watermark Video (Teks / Logo)": "Video Watermark (Text / Logo)",
  "Teks Watermark (opsional)": "Watermark Text (optional)",
  "cth: @username (kosong = tanpa teks)": "e.g.: @username (blank = no text)",
  "Gambar / Logo Watermark (PNG, WebP, SVG, JPG)":
    "Watermark Image / Logo (PNG, WebP, SVG, JPG)",
  "Upload Gambar Watermark": "Upload Watermark Image",
  "Ganti Gambar Logo": "Replace Logo Image",
  "Hapus gambar watermark": "Remove watermark image",
  "Gagal mengunggah gambar watermark.": "Failed to upload watermark image.",
  "Posisi Watermark": "Watermark Position",
  "Kiri Atas": "Top Left",
  "Kanan Atas": "Top Right",
  "Kiri Bawah": "Bottom Left",
  "Kanan Bawah": "Bottom Right",
  "Cara Edit Real-Time": "Real-Time Editing Guide",
  "• Klik klip mana saja di timeline untuk mengedit propertinya.":
    "• Click any clip on the timeline to edit its properties.",
  "• Geser badan klip ke kiri/kanan untuk memindahkan waktu.":
    "• Drag a clip body left/right to move its timing.",
  "• Tarik ujung kiri/kanan klip untuk memperpanjang/memotong durasi.":
    "• Drag a clip's left/right edge to extend or trim duration.",
  "• Shortcut:": "• Shortcuts:",
  "Geser 0,1s •": "Nudge 0.1s •",
  "Simpan.": "Save.",
  "Mulai (dtk)": "Start (sec)",
  "Akhir (dtk)": "End (sec)",
  "Waktu Pemicu (dtk)": "Trigger Time (sec)",
  "Layout Visual": "Visual Layout",
  "Full 9:16": "Full 9:16",
  "Editorial Split": "Editorial Split",
  "SFX Masuk Scene": "Scene Entry SFX",
  "Sound Effect Grafis": "Graphic Sound Effect",
  "Sound Effect": "Sound Effect",
  "Jenis Efek Suara": "Sound Effect Type",
  "Tanpa SFX": "No SFX",
  "Posisi di Layar": "Screen Position",
  "Atas (Top)": "Top",
  "Tengah Atas (Upper-Mid)": "Upper-Mid",
  "Label Kecil (Eyebrow)": "Small Label (Eyebrow)",
  "Teks Utama": "Primary Text",
  "Kata Italic Serif": "Italic Serif Word",
  "Kata Aksen": "Accent Word",
  "Judul Kartu": "Card Title",
  "Subjudul": "Subtitle",
  "Judul Alur": "Flow Title",
  "Judul Perbandingan": "Comparison Title",
  "Tag Kiri": "Left Tag",
  "Isi Kiri": "Left Content",
  "Tag Kanan (Aksen)": "Right Tag (Accent)",
  "Isi Kanan": "Right Content",
  "Angka Awal": "Start Value",
  "Angka Akhir": "End Value",
  "Suffix (cth: Juta, %, x)": "Suffix (e.g.: M, %, x)",
  "Keterangan Bawah": "Bottom Caption",
  "Nomor Bab": "Chapter Number",
  "Judul Bab": "Chapter Title",
  "Header Chat": "Chat Header",
  "Badge Status": "Status Badge",
  "Kata Kunci CTA": "CTA Keyword",
  "Label Aksi (Pil Bawah)": "Action Label (Bottom Pill)",
  "Kata & Gaya Tipografi (klik badge untuk ubah gaya)":
    "Words & Typography Style (click badge to cycle style)",
  "Tambah Kata": "Add Word",
  "Tambah Langkah": "Add Step",
  "Tambah Pesan": "Add Message",
  "Langkah Baru": "New Step",
  "Pesan lanjutan...": "Follow-up message...",
  "Duplikat grafis": "Duplicate graphic",
  "Hapus grafis (Del)": "Delete graphic (Del)",
  "Hapus scene": "Delete scene",
  "Hapus subtitle (Del)": "Delete subtitle (Del)",
  "Potong scene di posisi playhead (S)": "Split scene at playhead (S)",
  "Split": "Split",

  // BrandsView
  "ID Slug (nama file preset)": "ID Slug (preset filename)",
  "Nama Brand / Kreator": "Brand / Creator Name",
  "Handle Watermark (opsional)": "Watermark Handle (optional)",
  "Kosongkan jika tanpa watermark": "Leave blank for no watermark",
  "Badge Seri / Episode (opsional, cth: EP. 01)":
    "Series / Episode Badge (optional, e.g.: EP. 01)",
  "Kosongkan jika tanpa badge seri": "Leave blank for no series badge",
  "Arsitektur Layout Template": "Template Layout Architecture",
  "Editorial Split-Screen (Kartu Grafis Atas + Video 16:9 Tengah)":
    "Editorial Split-Screen (Top Graphic Card + Centered 16:9 Video)",
  "Dark Spotlight Noir (Sorotan Kerucut Atas + Pembicara Bawah + Tipografi 3-Tingkat Raksasa)":
    "Dark Spotlight Noir (Top Spotlight Cone + Bottom Speaker + Giant 3-Tier Typography)",
  "Paper Collage Parallax (Guntingan Kertas Putih 2.5D + Bingkai Polaroid Miring)":
    "Paper Collage Parallax (2.5D White Paper Cutouts + Tilted Polaroid Frames)",
  "Sketch Board Editorial (Kertas Drafting + Garis Tinta Tegas + Hard Shadow)":
    "Sketch Board Editorial (Drafting Paper + Bold Ink Lines + Hard Shadows)",
  "Dome Arch Infographic (Kubah Setengah Lingkaran Bawah + Hub-and-Spoke Sistem + Phone Showcase)":
    "Dome Arch Infographic (Bottom Semi-Circle Arch + Hub-and-Spoke System + Phone Showcase)",
  "Tekstur Latar Canvas": "Canvas Background Texture",
  "Paper Grain (Kertas Taktil)": "Paper Grain (Tactile Paper)",
  "Soft Card (Organik Minimal)": "Soft Card (Organic Minimal)",
  "Swiss Grid (Arsitektural)": "Swiss Grid (Architectural)",
  "Atelier Grid (Light Studio)": "Atelier Grid (Light Studio)",
  "Blueprint Grid (Kinetic Dark)": "Blueprint Grid (Kinetic Dark)",
  "Hairline Dark (Obsidian)": "Hairline Dark (Obsidian)",
  "Latar Canvas": "Canvas Bg",
  "Warna Kartu": "Card Surface",
  "Teks Subtitle (Video)": "Subtitle Text (Video)",
  "Font Display (Sans-Serif)": "Display Font (Sans-Serif)",
  "Font Highlight (Italic Serif)": "Highlight Font (Italic Serif)",
  "Gaya Highlight Subtitle": "Subtitle Highlight Style",
  "Clean Stroke (Klasik Bersih)": "Clean Stroke (Clean Classic)",
  "Editorial Caret (Kursor | Serif)": "Editorial Caret (Cursor | Serif)",
  "Ribbon Box (Pita Aksen Miring)": "Ribbon Box (Tilted Accent Ribbon)",
  "Karakter Gerak (Register)": "Motion Character (Register)",
  "Editorial (Jelas & Tegas)": "Editorial (Clear & Crisp)",
  "Premium (Berbobot & Tenang)": "Premium (Weighted & Calm)",
  "Technical (Presisi & Cepat)": "Technical (Precise & Snappy)",
  "Calm (Lembut & Mengalir)": "Calm (Soft & Flowing)",
  "Kepadatan Motion Graphics": "Motion Graphics Density",
  "Minimal (paling tenang)": "Minimal (calmest)",
  "Balanced (rekomendasi)": "Balanced (recommended)",
  "Dynamic (lebih aktif)": "Dynamic (more active)",
  "Mood BGM Default": "Default BGM Mood",
  "Glosarium Istilah Khusus (koma)": "Custom Glossary Terms (comma-separated)",
  "Simpan Brand Kit": "Save Brand Kit",
  "Putar ulang animasi motion register": "Replay motion register animation",
  "Tema custom orisinal untuk kreator/klien.":
    "Custom original theme for creator/client.",
};

/**
 * Parameterized Indonesian -> English patterns for dynamic counters, timestamps,
 * seeds, and composite messages.
 */
const PATTERN_ID_TO_EN: Array<[RegExp, string | ((...args: string[]) => string)]> = [
  [/^Tambah Elemen di Playhead \((.+)\)$/, "Add Element at Playhead ($1)"],
  [/^3\. Pengaturan Export Final \((.+)\)$/, "3. Final Export Settings ($1)"],
  [/^(\d+) Klip B-Roll dipilih$/, "$1 B-Roll Clips selected"],
  [/^Variasi Antar (\d+) Video Batch \(Anti-Kembar\)$/, "Batch Diversity Across $1 Videos (No Duplicates)"],
  [
    /^Setiap render baru otomatis memakai variasi layout, sudut, arah masuk & SFX unik \(Seed #(\d+)\)\.$/,
    "Each new render automatically uses unique layouts, angles, entry directions & SFX (Seed #$1).",
  ],
  [/^(\d+) momen terbaik yang berbeda$/, "$1 distinct best highlight moments"],
  [/^dari 1 footage ini dan menyimpan (\d+) file video berjudul berbeda di dalam$/, "from this footage and save $1 uniquely titled videos inside"],
  [/^Gaya Editing • Seed #(\d+)$/, "Editing Style • Seed #$1"],
  [/^Tema:\s*(.+)$/, "Theme: $1"],
  [/^Format & Kualitas Export \((.+)\)$/, "Export Format & Quality ($1)"],
  [/^Ruang ±(\d+)s$/, "Margin ±$1s"],
  [/^Durasi:\s*(.+?)\s*•\s*Asli:\s*(.+)$/, "Duration: $1 • Source: $2"],
  [/^Durasi:\s*(.+)$/, "Duration: $1"],
  [/^Total video asli:\s*(.+)$/, "Original video length: $1"],
  [
    /^(\d+(?:\.\d+)?)s • (\d+) scene • (\d+) motion graphics • (\d+) baris subtitle$/,
    "$1s • $2 scenes • $3 motion graphics • $4 subtitle lines",
  ],
  [/^(.+?) • (\d+(?:\.\d+)?)s • (\d+) grafis$/, "$1 • $2s • $3 graphics"],
  [/^(\d+(?:\.\d+)?)s • (\d+) grafis • (.+)$/, "$1s • $2 graphics • $3"],
  [/^URUTAN FOOTAGE \((\d+) file\)(.*)$/, (_, n, rest) =>
    `FOOTAGE ORDER (${n} ${Number(n) === 1 ? "file" : "files"})${
      rest.includes("AI menjaga")
        ? " — AI keeps highlights intact without awkward jumps between clips"
        : rest
    }`],
  [
    /^(\d+) Footage Mentah Siap Dirajut Mulus$/,
    "$1 Raw Footages Ready to Stitch Seamlessly",
  ],
  [
    /^([\d.]+) MB total — klik atau tarik lagi untuk menambah footage lainnya$/,
    "$1 MB total — click or drag again to add more footage",
  ],
  [
    /^Acak ulang urutan variasi ke-(\d+) video$/,
    "Shuffle variation order across all $1 videos",
  ],
  [
    /^Tarik ke bawah untuk ubah ukuran preview \((\d+)px\) • double-click reset$/,
    "Drag down to resize preview ($1px) • double-click to reset",
  ],
  [
    /^Perubahan subtitle tersimpan! Klik 'Render Ulang MP4' untuk menyimpan ke video final\.$/,
    "Subtitle changes saved! Click 'Re-render (MP4)' to bake into the final video.",
  ],
  [
    /^Perubahan timeline tersimpan! Klik 'Render Final' untuk ekspor MP4\.$/,
    "Timeline changes saved! Click 'Final Render' to export MP4.",
  ],
  [
    /^Memulai render ulang \((.+)\)\.\.\.$/,
    "Starting re-render ($1)...",
  ],
  [/^Klip #(\d+)$/, "Clip #$1"],
  [/^Grafis:\s*(.+)$/, "Graphic: $1"],
  [/^Scene\s+#(\d+)$/, "Scene #$1"],
  [/^Subtitle\s+#(\d+)$/, "Subtitle #$1"],
  [/^SFX\s+#(\d+)$/, "SFX #$1"],
  [/^Edit Scene$/, "Edit Scene"],
  [/^Edit Grafis$/, "Edit Graphic"],
  [/^Edit Subtitle$/, "Edit Subtitle"],
  [/^Edit SFX$/, "Edit SFX"],
  [/^Semua (\d+) video$/, "All $1 videos"],
  [/^(\d+) Video$/, "$1 Videos"],
  [/^(\d+) Klip$/, "$1 Clips"],
  [/^(\d+) langkah$/, "$1 steps"],
  [/^(\d+) pesan$/, "$1 messages"],
  [/^(\d+) kata$/, "$1 words"],
  [/^(\d+) baris$/, "$1 lines"],
];

export function translateUiText(raw: string): string | null {
  const match = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if (!match) return null;
  const [, lead, core, trail] = match;
  if (!core) return null;

  const normalized = core.replace(/\s+/g, " ");
  const exact = EXACT_ID_TO_EN[normalized];
  if (exact !== undefined) {
    return `${lead}${exact}${trail}`;
  }

  for (const [re, repl] of PATTERN_ID_TO_EN) {
    if (re.test(normalized)) {
      const translated =
        typeof repl === "function"
          ? normalized.replace(re, repl)
          : normalized.replace(re, repl);
      if (translated !== normalized) {
        return `${lead}${translated}${trail}`;
      }
    }
  }

  return null;
}

const SKIP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "CODE",
  "PRE",
  "TEXTAREA",
  "NOSCRIPT",
]);

function isProtectedNode(node: Node): boolean {
  let el: HTMLElement | null =
    node.nodeType === Node.ELEMENT_NODE
      ? (node as HTMLElement)
      : node.parentElement;
  while (el) {
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.dataset?.noTranslate === "true") return true;
    if (el.classList?.contains("log-box")) return true;
    el = el.parentElement;
  }
  return false;
}

const TRANSLATABLE_ATTRS = ["title", "placeholder", "aria-label"] as const;

const originalTextMap = new WeakMap<Text, string>();
const lastWrittenTextMap = new WeakMap<Text, string>();
const originalAttrMap = new WeakMap<Element, Map<string, string>>();
const lastWrittenAttrMap = new WeakMap<Element, Map<string, string>>();

function processTextNode(node: Text, lang: AppLang) {
  if (isProtectedNode(node)) return;
  const current = node.nodeValue ?? "";

  if (lang === "en") {
    const lastWritten = lastWrittenTextMap.get(node);
    // If React updated this text node to something new, refresh its stored original
    if (current !== lastWritten) {
      originalTextMap.set(node, current);
    }
    const source = originalTextMap.get(node) ?? current;
    const translated = translateUiText(source);
    if (translated !== null && translated !== current) {
      lastWrittenTextMap.set(node, translated);
      node.nodeValue = translated;
    }
  } else {
    const orig = originalTextMap.get(node);
    if (orig !== undefined && current === lastWrittenTextMap.get(node)) {
      node.nodeValue = orig;
    }
    lastWrittenTextMap.delete(node);
  }
}

function processElementAttrs(el: Element, lang: AppLang) {
  if (isProtectedNode(el)) return;
  for (const attr of TRANSLATABLE_ATTRS) {
    const cur = el.getAttribute(attr);
    if (cur === null) continue;

    let origMap = originalAttrMap.get(el);
    let writtenMap = lastWrittenAttrMap.get(el);

    if (lang === "en") {
      if (!origMap) {
        origMap = new Map();
        originalAttrMap.set(el, origMap);
      }
      if (!writtenMap) {
        writtenMap = new Map();
        lastWrittenAttrMap.set(el, writtenMap);
      }
      if (cur !== writtenMap.get(attr)) {
        origMap.set(attr, cur);
      }
      const source = origMap.get(attr) ?? cur;
      const translated = translateUiText(source);
      if (translated !== null && translated !== cur) {
        writtenMap.set(attr, translated);
        el.setAttribute(attr, translated);
      }
    } else if (origMap && writtenMap) {
      const orig = origMap.get(attr);
      if (orig !== undefined && cur === writtenMap.get(attr)) {
        el.setAttribute(attr, orig);
      }
      writtenMap.delete(attr);
    }
  }
}

function walkAndApply(root: Node, lang: AppLang) {
  if (root.nodeType === Node.TEXT_NODE) {
    processTextNode(root as Text, lang);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const rootEl = root as Element;
  if (isProtectedNode(rootEl)) return;

  processElementAttrs(rootEl, lang);

  const walker = document.createTreeWalker(
    rootEl,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT
  );
  let cur: Node | null = walker.nextNode();
  while (cur) {
    if (cur.nodeType === Node.TEXT_NODE) {
      processTextNode(cur as Text, lang);
    } else if (cur.nodeType === Node.ELEMENT_NODE) {
      processElementAttrs(cur as Element, lang);
    }
    cur = walker.nextNode();
  }
}

/**
 * Installs a lightweight MutationObserver on #root so switching between
 * Bahasa Indonesia and English auto-translates every view, inspector, modal,
 * dropdown, tooltip, and dynamic status text instantaneously.
 */
export function attachAutoTranslator(lang: AppLang): () => void {
  const root = document.getElementById("root");
  if (!root) return () => {};

  let applying = false;
  const runPass = (targets: Node[]) => {
    if (applying) return;
    applying = true;
    try {
      for (const t of targets) {
        walkAndApply(t, lang);
      }
    } finally {
      applying = false;
    }
  };

  // Immediate pass on mount / language switch
  runPass([root]);

  if (lang !== "en") {
    return () => {};
  }

  let pending = new Set<Node>();
  let rafId = 0;

  const observer = new MutationObserver((mutations) => {
    if (applying) return;
    for (const m of mutations) {
      if (m.type === "characterData") {
        pending.add(m.target);
      } else if (m.type === "attributes") {
        pending.add(m.target);
      } else if (m.type === "childList") {
        m.addedNodes.forEach((n) => pending.add(n));
      }
    }
    if (pending.size > 0 && !rafId) {
      rafId = requestAnimationFrame(() => {
        const batch = Array.from(pending);
        pending = new Set();
        rafId = 0;
        runPass(batch);
      });
    }
  });

  observer.observe(root, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: [...TRANSLATABLE_ATTRS],
  });

  return () => {
    observer.disconnect();
    if (rafId) cancelAnimationFrame(rafId);
  };
}
