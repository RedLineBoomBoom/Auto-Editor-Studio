import React, { useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Film,
  Link2,
  Loader2,
  Music,
  Play,
  Plus,
  Shuffle,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  Youtube,
} from "lucide-react";
import {
  buildNonRepeatingBrandPlan,
  buildNonRepeatingStylePlan,
} from "../../remotion/theme/variation";
import {
  apiJson,
  type BatchDiversityMode,
  type BrandKit,
  type EditingStyle,
  type ExportOptions,
  type JobState,
  type SettingsState,
  type StyleMode,
} from "../types";
import { ExportSettingsPanel } from "./ExportSettingsPanel";
import { StyleLivePreview } from "./StyleLivePreview";

export const CreateView: React.FC<{
  brands: BrandKit[];
  settings: SettingsState | null;
  activeJob: JobState | null;
  isActive: boolean;
  onStartJob: (job: JobState) => void;
  onOpenProject: (projectId: string) => void;
  onGoSettings: () => void;
}> = ({
  brands,
  settings,
  activeJob,
  isActive,
  onStartJob,
  onOpenProject,
  onGoSettings,
}) => {
  const [videoFiles, setVideoFiles] = useState<File[]>([]);
  const [sourceTab, setSourceTab] = useState<"file" | "youtube">("file");
  const [ytInput, setYtInput] = useState("");
  const [ytLoading, setYtLoading] = useState(false);
  const [ytError, setYtError] = useState<string | null>(null);
  const [ytQuality, setYtQuality] = useState<1080 | 720>(1080);
  const [youtubeItems, setYoutubeItems] = useState<
    Array<{
      id: string;
      url: string;
      title: string;
      channel: string;
      durationSec: number;
      thumbnailUrl: string;
    }>
  >([]);
  const [brollFiles, setBrollFiles] = useState<File[]>([]);
  const [bgmFile, setBgmFile] = useState<File | null>(null);
  const [projectId, setProjectId] = useState("");
  const [brandId, setBrandId] = useState("warm-paper");
  const [styleMode, setStyleMode] = useState<StyleMode>("static");
  const [editingStyle, setEditingStyle] = useState<EditingStyle>("auto-mix");
  const [batchDiversity, setBatchDiversity] =
    useState<BatchDiversityMode>("composition-variants");
  const [variationSeed, setVariationSeed] = useState<number>(() =>
    Math.floor(1000 + Math.random() * 899999)
  );
  const [autoHighlight, setAutoHighlight] = useState(true);
  const [clipCount, setClipCount] = useState(1);
  const [targetClipSec, setTargetClipSec] = useState(60);
  const [clipStart, setClipStart] = useState("");
  const [clipEnd, setClipEnd] = useState("");
  const [enableRetake, setEnableRetake] = useState(true);
  const [enableImages, setEnableImages] = useState(true);
  const [enableQa, setEnableQa] = useState(true);
  const [renderNow, setRenderNow] = useState(true);
  const [exportOpts, setExportOpts] = useState<ExportOptions>({
    format: "mp4",
    codec: "libx264",
    crf: 18,
  });
  const [dragOver, setDragOver] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const videoInputRef = useRef<HTMLInputElement>(null);
  const brollInputRef = useRef<HTMLInputElement>(null);
  const bgmInputRef = useRef<HTMLInputElement>(null);

  const keysReady = Boolean(
    settings?.hasGeminiKey &&
      (settings?.hasGroqKey ||
        settings?.hasDeepgramKey ||
        settings?.hasOpenaiKey ||
        settings?.sttProvider === "gemini")
  );

  const isRunning = activeJob?.status === "running";

  const handleVideoPick = (incoming: FileList | File[] | null, append = false) => {
    const list = incoming ? Array.from(incoming).filter((f) => f.type.startsWith("video/") || /\.(mp4|mov|mkv|webm|avi|m4v)$/i.test(f.name)) : [];
    if (list.length === 0) return;
    setVideoFiles((prev) => (append ? [...prev, ...list] : list));
    setError(null);
    if (!projectId && list[0]) {
      const base = list[0].name
        .replace(/\.[^.]+$/, "")
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, "-")
        .slice(0, 40);
      setProjectId(base);
    }
  };

  const moveVideo = (idx: number, dir: -1 | 1) => {
    setVideoFiles((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  const removeVideoAt = (idx: number) => {
    setVideoFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const formatYtDuration = (sec: number) => {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    return h > 0
      ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`
      : `${m}:${String(r).padStart(2, "0")}`;
  };

  const handleAddYouTubeLink = async () => {
    const url = ytInput.trim();
    if (!url) return;
    if (youtubeItems.some((it) => it.url === url)) {
      setYtError("Link YouTube ini sudah ditambahkan.");
      return;
    }
    setYtLoading(true);
    setYtError(null);
    setError(null);
    try {
      const res = await apiJson<{
        info: {
          id: string;
          url: string;
          title: string;
          channel: string;
          durationSec: number;
          thumbnailUrl: string;
        };
        suggestedSlug: string;
      }>("/api/youtube/info", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      setYoutubeItems((prev) => [...prev, res.info]);
      setYtInput("");
      if (!projectId && res.suggestedSlug) {
        setProjectId(res.suggestedSlug);
      }
    } catch (err) {
      setYtError(
        err instanceof Error ? err.message : "Gagal mengambil info YouTube."
      );
    } finally {
      setYtLoading(false);
    }
  };

  const removeYouTubeAt = (idx: number) => {
    setYoutubeItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async () => {
    const pendingYt = ytInput.trim();
    const effectiveYtUrls = [
      ...youtubeItems.map((it) => it.url),
      ...(pendingYt && /^https?:\/\/.*(youtube\.com|youtu\.be)/i.test(pendingYt) && !youtubeItems.some((it) => it.url === pendingYt)
        ? [pendingYt]
        : []),
    ];

    if (videoFiles.length === 0 && effectiveYtUrls.length === 0) {
      setError(
        "Unggah minimal 1 video lokal atau masukkan link YouTube terlebih dahulu."
      );
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const form = new FormData();
      for (const vf of videoFiles) form.append("video", vf);
      if (effectiveYtUrls.length > 0) {
        form.append("youtubeUrls", JSON.stringify(effectiveYtUrls));
        form.append("youtubeMaxHeight", String(ytQuality));
        if (youtubeItems[0]?.title) {
          form.append("youtubeTitle", youtubeItems[0].title);
        }
      }
      for (const bf of brollFiles) form.append("broll", bf);
      if (bgmFile) form.append("bgm", bgmFile);
      form.append("brandId", brandId);
      if (projectId.trim()) form.append("projectId", projectId.trim());
      if (clipStart.trim()) form.append("clipStart", clipStart.trim());
      if (clipEnd.trim()) form.append("clipEnd", clipEnd.trim());
      form.append("autoHighlight", String(clipCount > 1 ? true : autoHighlight));
      form.append("targetClipSec", String(targetClipSec));
      form.append("clipCount", String(clipCount));
      form.append("skipRetake", String(!enableRetake));
      form.append("skipImages", String(!enableImages));
      form.append("skipQa", String(!enableQa));
      form.append("renderNow", String(renderNow));
      form.append("exportFormat", exportOpts.format);
      form.append("exportCodec", exportOpts.codec);
      form.append("exportCrf", String(exportOpts.crf));
      form.append("styleMode", styleMode);
      form.append(
        "editingStyle",
        styleMode === "static" ? "brand-default" : editingStyle
      );
      form.append("batchDiversity", batchDiversity);
      const activeSeed =
        styleMode === "generative" || clipCount > 1
          ? variationSeed || Math.floor(1000 + Math.random() * 899999)
          : 0;
      form.append("variationSeed", String(activeSeed));

      const res = await fetch("/api/jobs/run", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal memulai proses.");
      onStartJob(data.job as JobState);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemo = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const data = await apiJson<{ job: JobState }>("/api/jobs/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brandId }),
      });
      onStartJob(data.job);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Edit Video Baru</h1>
          <p className="page-subtitle">
            Unggah footage talking-head mentah (9:16 atau 16:9) — AI otomatis
            memotong jeda/retake, menyusun motion graphics editorial, dan mixing
            SFX -14 LUFS.
          </p>
        </div>
        <button
          className="btn"
          disabled={submitting || isRunning}
          onClick={handleDemo}
          title="Uji render tema terpilih tanpa memerlukan API key"
        >
          <Play size={15} />
          Tes Demo Offline
        </button>
      </div>

      {settings !== null && !keysReady && (
        <div
          className="card"
          style={{
            marginBottom: 18,
            borderColor: "rgba(229, 163, 54, 0.35)",
            background: "rgba(229, 163, 54, 0.07)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <AlertCircle size={18} color="#f6c76d" />
            <div style={{ fontSize: 13 }}>
              <strong>API Key belum lengkap.</strong> Isi{" "}
              <code>GEMINI_API_KEY</code> &amp; <code>GROQ_API_KEY</code> di menu{" "}
              <em>Aset &amp; Pengaturan</em> untuk memproses video asli (atau klik{" "}
              <strong>Tes Demo Offline</strong> untuk langsung mencoba render).
            </div>
          </div>
          <button className="btn btn-sm" onClick={onGoSettings}>
            Buka Pengaturan
          </button>
        </div>
      )}

      <div className="grid-2">
        {/* LEFT: Upload & Options */}
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div className="card">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                marginBottom: 12,
                flexWrap: "wrap",
              }}
            >
              <h2 className="card-title" style={{ marginBottom: 0 }}>
                <Upload size={16} /> 1. Footage Mentah
              </h2>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className={`preview-pill ${sourceTab === "file" ? "active" : ""}`}
                  style={{ padding: "5px 11px", fontSize: 11.5 }}
                  onClick={() => setSourceTab("file")}
                >
                  <Film size={12} style={{ marginRight: 5, verticalAlign: -2 }} />
                  File Lokal{videoFiles.length > 0 ? ` (${videoFiles.length})` : ""}
                </button>
                <button
                  type="button"
                  className={`preview-pill ${sourceTab === "youtube" ? "active" : ""}`}
                  style={{ padding: "5px 11px", fontSize: 11.5 }}
                  onClick={() => setSourceTab("youtube")}
                >
                  <Youtube size={12} style={{ marginRight: 5, verticalAlign: -2 }} />
                  Link YouTube{youtubeItems.length > 0 ? ` (${youtubeItems.length})` : ""}
                </button>
              </div>
            </div>

            {sourceTab === "youtube" && (
              <div
                style={{
                  padding: "14px",
                  borderRadius: 12,
                  background: "rgba(255,255,255,0.025)",
                  border: "1px solid var(--border-strong)",
                  marginBottom: 12,
                }}
              >
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    className="input"
                    style={{ flex: 1 }}
                    placeholder="Tempel link YouTube / Shorts / Live (cth: https://www.youtube.com/watch?v=...)"
                    value={ytInput}
                    onChange={(e) => {
                      setYtInput(e.target.value);
                      setYtError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleAddYouTubeLink();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ padding: "8px 14px", flexShrink: 0 }}
                    disabled={ytLoading || !ytInput.trim()}
                    onClick={() => void handleAddYouTubeLink()}
                  >
                    {ytLoading ? (
                      <>
                        <Loader2 size={14} className="spin" /> Mengecek...
                      </>
                    ) : (
                      <>
                        <Link2 size={14} /> Ambil Video
                      </>
                    )}
                  </button>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    marginTop: 9,
                    fontSize: 11.5,
                    color: "var(--muted)",
                    flexWrap: "wrap",
                  }}
                >
                  <span>
                    Otomatis unduh MP4 &amp; potong highlight AI. Isi{" "}
                    <strong>Mulai/Selesai</strong> di bawah jika hanya ingin unduh
                    potongan tertentu.
                  </span>
                  <div style={{ display: "flex", gap: 5, alignItems: "center" }}>
                    <span>Kualitas:</span>
                    <button
                      type="button"
                      className={`preview-pill ${ytQuality === 1080 ? "active" : ""}`}
                      style={{ padding: "3px 8px", fontSize: 11 }}
                      onClick={() => setYtQuality(1080)}
                    >
                      1080p HD
                    </button>
                    <button
                      type="button"
                      className={`preview-pill ${ytQuality === 720 ? "active" : ""}`}
                      style={{ padding: "3px 8px", fontSize: 11 }}
                      onClick={() => setYtQuality(720)}
                    >
                      720p Cepat
                    </button>
                  </div>
                </div>

                {ytError && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: "7px 10px",
                      borderRadius: 7,
                      background: "var(--danger-soft)",
                      color: "#ff9f9f",
                      fontSize: 12,
                    }}
                  >
                    {ytError}
                  </div>
                )}
              </div>
            )}

            {youtubeItems.length > 0 && (
              <div
                style={{
                  marginBottom: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 7,
                }}
              >
                {youtubeItems.map((yt, idx) => (
                  <div
                    key={yt.id + idx}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "8px 10px",
                      borderRadius: 10,
                      background: "#12141a",
                      border: "1px solid rgba(217, 107, 56, 0.35)",
                    }}
                  >
                    <img
                      src={yt.thumbnailUrl}
                      alt={yt.title}
                      style={{
                        width: 72,
                        height: 42,
                        objectFit: "cover",
                        borderRadius: 6,
                        flexShrink: 0,
                        background: "#000",
                      }}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: 12.5,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {yt.title}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>
                        YouTube • {yt.channel} •{" "}
                        {yt.durationSec > 0 ? formatYtDuration(yt.durationSec) : "Live/Video"}{" "}
                        • {ytQuality}p
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      style={{ padding: "4px 6px", flexShrink: 0 }}
                      onClick={() => removeYouTubeAt(idx)}
                      title="Hapus link YouTube"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div
              style={{ display: sourceTab === "file" ? undefined : "none" }}
              className={`dropzone ${dragOver ? "drag-over" : ""} ${videoFiles.length > 0 ? "has-file" : ""}`}
              onClick={() => videoInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                if (e.dataTransfer.files?.length) {
                  handleVideoPick(e.dataTransfer.files, videoFiles.length > 0);
                }
              }}
            >
              <input
                ref={videoInputRef}
                type="file"
                accept="video/*"
                multiple
                hidden
                onChange={(e) => {
                  handleVideoPick(e.target.files, videoFiles.length > 0);
                  e.target.value = "";
                }}
              />
              {videoFiles.length > 0 ? (
                <div>
                  <CheckCircle2
                    size={24}
                    color="#6ce3b1"
                    style={{ marginBottom: 6 }}
                  />
                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                    {videoFiles.length === 1
                      ? videoFiles[0].name
                      : `${videoFiles.length} Footage Mentah Siap Dirajut Mulus`}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>
                    {(
                      videoFiles.reduce((s, f) => s + f.size, 0) /
                      (1024 * 1024)
                    ).toFixed(1)}{" "}
                    MB total — klik atau tarik lagi untuk menambah footage lainnya
                  </div>
                </div>
              ) : (
                <div>
                  <Film
                    size={26}
                    color="var(--muted)"
                    style={{ marginBottom: 8 }}
                  />
                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                    Tarik &amp; lepas 1 atau beberapa video talking-head di sini
                  </div>
                  <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>
                    Bisa banyak footage sekaligus (AI otomatis rajut jadi 1 tanpa
                    awkward cut) • MP4 / MOV / MKV • 9:16 atau 16:9
                  </div>
                </div>
              )}
            </div>

            {videoFiles.length > 0 && (
              <div
                style={{
                  marginTop: 10,
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    fontSize: 11.5,
                    color: "var(--muted)",
                  }}
                >
                  <span>
                    URUTAN FOOTAGE ({videoFiles.length} file)
                    {videoFiles.length > 1
                      ? " — AI menjaga highlight tetap utuh tanpa jumping antar klip"
                      : ""}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: "3px 8px", fontSize: 11 }}
                    onClick={() => videoInputRef.current?.click()}
                  >
                    <Plus size={11} /> Tambah Footage
                  </button>
                </div>
                {videoFiles.map((vf, idx) => (
                  <div
                    key={`${vf.name}-${idx}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "6px 10px",
                      borderRadius: 8,
                      background: "#12141a",
                      border: "1px solid var(--border)",
                      fontSize: 12.5,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        minWidth: 0,
                        flex: 1,
                      }}
                    >
                      <span className="badge neutral">#{idx + 1}</span>
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          fontWeight: 600,
                        }}
                      >
                        {vf.name}
                      </span>
                      <span style={{ fontSize: 11, color: "var(--muted)", flexShrink: 0 }}>
                        {(vf.size / (1024 * 1024)).toFixed(1)} MB
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: 4 }}>
                      {videoFiles.length > 1 && (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: "3px 5px" }}
                            disabled={idx === 0}
                            onClick={() => moveVideo(idx, -1)}
                            title="Naikkan urutan"
                          >
                            <ArrowUp size={12} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: "3px 5px" }}
                            disabled={idx === videoFiles.length - 1}
                            onClick={() => moveVideo(idx, 1)}
                            title="Turunkan urutan"
                          >
                            <ArrowDown size={12} />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        style={{ padding: "3px 5px" }}
                        onClick={() => removeVideoAt(idx)}
                        title="Hapus footage"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="grid-even" style={{ marginTop: 14 }}>
              <div>
                <input
                  ref={brollInputRef}
                  type="file"
                  accept="video/*"
                  multiple
                  hidden
                  onChange={(e) =>
                    setBrollFiles(Array.from(e.target.files ?? []))
                  }
                />
                <button
                  className="btn"
                  style={{ width: "100%" }}
                  onClick={() => brollInputRef.current?.click()}
                >
                  <Film size={15} />
                  {brollFiles.length > 0
                    ? `${brollFiles.length} Klip B-Roll dipilih`
                    : "Tambah B-Roll (Opsional)"}
                </button>
              </div>
              <div>
                <input
                  ref={bgmInputRef}
                  type="file"
                  accept="audio/*"
                  hidden
                  onChange={(e) => setBgmFile(e.target.files?.[0] ?? null)}
                />
                <button
                  className="btn"
                  style={{ width: "100%" }}
                  onClick={() => bgmInputRef.current?.click()}
                >
                  <Music size={15} />
                  {bgmFile ? bgmFile.name.slice(0, 22) : "Custom BGM (Opsional)"}
                </button>
              </div>
            </div>

            <div className="field" style={{ marginTop: 14, marginBottom: 0 }}>
              <label>Nama Proyek (slug folder output)</label>
              <input
                className="input"
                placeholder="contoh: edukasi-dana-darurat"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
              />
            </div>

            <div className="grid-even" style={{ marginTop: 12 }}>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Jumlah Video Dihasilkan dari Footage Ini</label>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  {[1, 2, 3, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`preview-pill ${clipCount === n ? "active" : ""}`}
                      style={{ flex: 1, padding: "8px 6px", fontSize: 12 }}
                      onClick={() => {
                        setClipCount(n);
                        if (n > 1) {
                          setAutoHighlight(true);
                          setClipStart("");
                          setClipEnd("");
                        }
                      }}
                    >
                      {n} Video
                    </button>
                  ))}
                  <input
                    type="number"
                    min={1}
                    max={10}
                    className="input"
                    style={{ width: 62, padding: "7px 8px", textAlign: "center" }}
                    value={clipCount}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(10, Number(e.target.value) || 1));
                      setClipCount(val);
                      if (val > 1) {
                        setAutoHighlight(true);
                        setClipStart("");
                        setClipEnd("");
                      }
                    }}
                    title="Jumlah video kustom (1-10)"
                  />
                </div>
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Target Durasi per Video</label>
                <select
                  className="select"
                  value={targetClipSec}
                  onChange={(e) => setTargetClipSec(Number(e.target.value))}
                >
                  <option value={45}>~45 detik per video</option>
                  <option value={60}>~60 detik per video</option>
                  <option value={90}>~90 detik per video</option>
                  <option value={120}>~120 detik per video</option>
                </select>
              </div>
            </div>

            {clipCount === 1 ? (
              <div className="grid-even" style={{ marginTop: 12 }}>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Potong Manual — Mulai (opsional, mm:ss)</label>
                  <input
                    className="input"
                    placeholder="contoh: 02:10"
                    value={clipStart}
                    onChange={(e) => setClipStart(e.target.value)}
                  />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Potong Manual — Selesai (opsional, mm:ss)</label>
                  <input
                    className="input"
                    placeholder="contoh: 03:15"
                    value={clipEnd}
                    onChange={(e) => setClipEnd(e.target.value)}
                  />
                </div>
              </div>
            ) : (
              <div
                style={{
                  marginTop: 10,
                  padding: "8px 12px",
                  borderRadius: 8,
                  background: "var(--accent-soft)",
                  color: "#ffb895",
                  fontSize: 12,
                }}
              >
                Mode Batch aktif: AI Agent akan otomatis mencari{" "}
                <strong>{clipCount} momen terbaik yang berbeda</strong> dari 1
                footage ini dan menyimpan {clipCount} file video berjudul berbeda
                di dalam <strong>1 folder proyek</strong>.
              </div>
            )}
          </div>

          <div className="card">
            <h2 className="card-title">
              <Sliders size={16} /> 2. Pengaturan Otomasi AI
            </h2>
            <div className="toggle-list">
              <label className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600 }}>
                    1. AI Agent Potong Video Otomatis (Pra-Groq)
                  </div>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>
                    Jika video melebihi durasi target, AI Agent memotong klip terbaiknya
                    terlebih dahulu <strong>sebelum</strong> dikirim ke Groq STT agar
                    kuota tetap hemat
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={clipCount > 1 ? true : autoHighlight}
                  disabled={clipCount > 1}
                  onChange={(e) => setAutoHighlight(e.target.checked)}
                />
              </label>
              <label className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600 }}>Auto Retake &amp; Silence Cut</div>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>
                    Buang jeda hening &amp; pilih otomatis take terbaik dari kalimat
                    yang diulang
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={enableRetake}
                  onChange={(e) => setEnableRetake(e.target.checked)}
                />
              </label>

              <label className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600 }}>
                    Hybrid Ilustrasi Flat-Vector (80/20)
                  </div>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>
                    Ikon vektor bersih + fallback ilustrasi custom Gemini saat
                    analogi spesifik
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={enableImages}
                  onChange={(e) => setEnableImages(e.target.checked)}
                />
              </label>

              <label className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600 }}>Visual QA Otomatis (Gemini Vision)</div>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>
                    Periksa keyframe otomatis agar teks tidak menabrak wajah atau
                    keluar safe zone
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={enableQa}
                  onChange={(e) => setEnableQa(e.target.checked)}
                />
              </label>

              <label className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600 }}>Langsung Render Final</div>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>
                    Matikan jika ingin meninjau/edit subtitle &amp; timeline terlebih
                    dahulu sebelum render
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={renderNow}
                  onChange={(e) => setRenderNow(e.target.checked)}
                />
              </label>
            </div>
          </div>

          {renderNow && (
            <div className="card">
              <h2 className="card-title">
                <Film size={16} /> 3. Pengaturan Export Final ({exportOpts.format.toUpperCase()} • CRF {exportOpts.crf})
              </h2>
              <ExportSettingsPanel
                value={exportOpts}
                onChange={setExportOpts}
                compact
              />
            </div>
          )}
        </div>

        {/* RIGHT: Brand Kit Picker & Live Job Console */}
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div className="card">
            <h2 className="card-title">
              <Sparkles size={16} /> 3. Pilih Brand Kit Kreator
            </h2>
            <div className="brand-grid">
              {brands.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className={`brand-card ${brandId === b.id ? "selected" : ""}`}
                  onClick={() => setBrandId(b.id)}
                >
                  <div className="swatch-row">
                    <span
                      className="swatch"
                      style={{ backgroundColor: b.colors.canvasBg }}
                    />
                    <span
                      className="swatch"
                      style={{ backgroundColor: b.colors.accent }}
                    />
                    <span
                      className="swatch"
                      style={{ backgroundColor: b.colors.textPrimary }}
                    />
                    <span
                      style={{
                        marginLeft: "auto",
                        fontSize: 10.5,
                        color: "var(--muted)",
                        textTransform: "uppercase",
                      }}
                    >
                      {b.intensity}
                    </span>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>{b.name}</div>
                  <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                    {b.typography.displayFont} + {b.typography.serifFont}
                  </div>
                </button>
              ))}
            </div>

            {/* STATIC TEMPLATE vs GENERATIVE STYLE ENGINE */}
            <div
              style={{
                marginTop: 16,
                padding: "12px 13px",
                borderRadius: 10,
                background: "rgba(255,255,255,0.025)",
                border: "1px solid var(--border)",
              }}
            >
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  marginBottom: 8,
                  color: "var(--text)",
                }}
              >
                Mode Gaya Editing (berlaku untuk semua Brand Kit)
              </div>
              <div className="preview-pill-row" style={{ marginBottom: styleMode === "generative" ? 10 : 0 }}>
                <button
                  type="button"
                  className={`preview-pill ${styleMode === "static" ? "active" : ""}`}
                  style={{ padding: "8px 10px", fontSize: 12 }}
                  onClick={() => setStyleMode("static")}
                >
                  Template Statis (Pakem Tetap)
                </button>
                <button
                  type="button"
                  className={`preview-pill ${styleMode === "generative" ? "active" : ""}`}
                  style={{ padding: "8px 10px", fontSize: 12 }}
                  onClick={() => setStyleMode("generative")}
                >
                  Generative Style (Unik Tiap Render)
                </button>
              </div>

              {styleMode === "generative" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>Arsitektur Gaya Editing (Mewarisi Warna &amp; Font Brand Kit)</label>
                    <select
                      className="select"
                      value={editingStyle}
                      onChange={(e) =>
                        setEditingStyle(e.target.value as EditingStyle)
                      }
                    >
                      <option value="auto-mix">
                        AI Smart Mix — Kombinasi gaya otomatis &amp; segar tiap render
                      </option>
                      <option value="dark-spotlight">
                        Dark Spotlight Noir — Sorotan atas + tipografi 3-tingkat raksasa
                      </option>
                      <option value="motion-canvas">
                        Motion Canvas Full-Screen — Board 3 kolom, podium, chat UI &amp; avatar bulat
                      </option>
                      <option value="paper-collage">
                        Paper Collage Parallax — Guntingan kertas putih + Polaroid miring
                      </option>
                      <option value="sketch-board">
                        Sketch Board Editorial — Papan garis tinta tajam + bayangan editorial
                      </option>
                      <option value="dome-infographic">
                        Dome Arch Infographic — Kubah setengah lingkaran bawah + hub sistem &amp; phone UI
                      </option>
                      <option value="data-cards">
                        Data Cards &amp; Visual Math — 3 kartu ikon hook + bar meter matrix + toggle ✓ &amp; math
                      </option>
                      <option value="editorial-split">
                        Editorial Split Variatif — Split-screen dengan ritme &amp; variasi acak
                      </option>
                    </select>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      fontSize: 11.5,
                      color: "var(--muted)",
                    }}
                  >
                    <span>
                      Setiap render baru otomatis memakai variasi layout, sudut, arah masuk &amp; SFX unik (Seed #{variationSeed}).
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ flexShrink: 0, marginLeft: 8 }}
                      onClick={() =>
                        setVariationSeed(Math.floor(1000 + Math.random() * 899999))
                      }
                    >
                      <Shuffle size={12} /> Acak
                    </button>
                  </div>
                </div>
              )}

              {/* BATCH DIVERSITY ENGINE (shown automatically when clipCount > 1) */}
              {clipCount > 1 && (() => {
                const activeBrand = brands.find((b) => b.id === brandId) ?? brands[0];
                const STYLE_SHORT: Record<string, string> = {
                  "dome-infographic": "Dome Arch",
                  "data-cards": "Data Cards",
                  "dark-spotlight": "Dark Spotlight",
                  "motion-canvas": "Motion Canvas",
                  "paper-collage": "Paper Collage",
                  "sketch-board": "Sketch Board",
                  "editorial-split": "Editorial Split",
                };
                const CAP_SHORT = [
                  "Ribbon Box",
                  "Caret |",
                  "Underline",
                  "White Halo",
                  "Clean Stroke",
                ];
                const reqStyle: EditingStyle =
                  styleMode === "static" ? "brand-default" : editingStyle;
                const stylePlan = buildNonRepeatingStylePlan({
                  count: clipCount,
                  preferredStyle: reqStyle,
                  brandDefaultStyle:
                    activeBrand?.layoutArchitecture ?? "editorial-split",
                  seed: variationSeed || 1,
                });
                const brandPlan = buildNonRepeatingBrandPlan({
                  count: clipCount,
                  preferredBrandId: brandId,
                  availableBrands: brands.map((b) => ({
                    id: b.id,
                    layoutArchitecture: b.layoutArchitecture,
                  })),
                  seed: variationSeed || 1,
                });

                return (
                  <div
                    style={{
                      marginTop: 12,
                      paddingTop: 11,
                      borderTop: "1px dashed var(--border)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        marginBottom: 7,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 800,
                          color: "#ffb895",
                        }}
                      >
                        Variasi Antar {clipCount} Video Batch (Anti-Kembar)
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: "2px 8px", fontSize: 10.5 }}
                        onClick={() =>
                          setVariationSeed(
                            Math.floor(1000 + Math.random() * 899999)
                          )
                        }
                        title="Acak ulang urutan variasi ke-5 video"
                      >
                        <Shuffle size={10} /> Acak Rencana
                      </button>
                    </div>
                    <div className="preview-pill-row" style={{ marginBottom: 8 }}>
                      <button
                        type="button"
                        className={`preview-pill ${batchDiversity === "composition-variants" ? "active" : ""}`}
                        style={{ padding: "6px 8px", fontSize: 11 }}
                        onClick={() => setBatchDiversity("composition-variants")}
                      >
                        Sama Gaya, Beda Komposisi
                      </button>
                      <button
                        type="button"
                        className={`preview-pill ${batchDiversity === "rotate-styles" ? "active" : ""}`}
                        style={{ padding: "6px 8px", fontSize: 11 }}
                        onClick={() => setBatchDiversity("rotate-styles")}
                      >
                        Beda Gaya Tiap Klip
                      </button>
                      <button
                        type="button"
                        className={`preview-pill ${batchDiversity === "rotate-brands" ? "active" : ""}`}
                        style={{ padding: "6px 8px", fontSize: 11 }}
                        onClick={() => setBatchDiversity("rotate-brands")}
                      >
                        Beda Brand Kit Tiap Klip
                      </button>
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: "var(--muted)",
                        marginBottom: 7,
                        lineHeight: 1.5,
                      }}
                    >
                      {batchDiversity === "composition-variants"
                        ? "Tetap memakai gaya & warna pilihanmu, tapi tiap klip dijamin memakai resep opening, komposisi grafis, tekstur canvas, & gaya subtitle yang berbeda semua."
                        : batchDiversity === "rotate-styles"
                          ? "Warna & font tetap konsisten dengan Brand Kit terpilih, tapi tiap klip otomatis dirotasi ke arsitektur gaya editing berbeda tanpa ada yang dobel."
                          : "Tiap klip otomatis memakai Brand Kit berbeda (warna, font, tekstur, & arsitektur 100% unik di setiap video)."}
                    </div>
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 5,
                      }}
                    >
                      {Array.from({ length: clipCount }).map((_, idx) => {
                        let label = "";
                        if (batchDiversity === "rotate-brands") {
                          const bObj = brands.find((b) => b.id === brandPlan[idx]);
                          label = bObj?.name ?? brandPlan[idx];
                        } else if (
                          batchDiversity === "rotate-styles" ||
                          reqStyle === "auto-mix"
                        ) {
                          label = STYLE_SHORT[stylePlan[idx]] ?? stylePlan[idx];
                        } else {
                          const fixedStyle =
                            reqStyle === "brand-default"
                              ? (activeBrand?.layoutArchitecture ?? "editorial-split")
                              : reqStyle;
                          label = `${STYLE_SHORT[fixedStyle] ?? fixedStyle} • ${CAP_SHORT[idx % CAP_SHORT.length]}`;
                        }
                        return (
                          <span
                            key={idx}
                            style={{
                              fontSize: 10.5,
                              padding: "3px 7px",
                              borderRadius: 6,
                              background: "rgba(255,255,255,0.05)",
                              border: "1px solid var(--border)",
                              color: "var(--text)",
                              fontWeight: 600,
                            }}
                          >
                            <span style={{ color: "#ffb895", fontWeight: 800 }}>
                              #{idx + 1}
                            </span>{" "}
                            {label}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>

            {error && (
              <div
                style={{
                  marginTop: 14,
                  padding: "10px 12px",
                  borderRadius: 8,
                  background: "var(--danger-soft)",
                  color: "#ff9f9f",
                  fontSize: 12.5,
                }}
              >
                {error}
              </div>
            )}

            <button
              className="btn btn-primary"
              style={{ width: "100%", marginTop: 16, padding: "13px 18px" }}
              disabled={
                submitting ||
                isRunning ||
                (videoFiles.length === 0 &&
                  youtubeItems.length === 0 &&
                  !/^https?:\/\/.*(youtube\.com|youtu\.be)/i.test(ytInput.trim()))
              }
              onClick={handleSubmit}
            >
              <Wand2 size={16} />
              {isRunning
                ? "Sedang Memproses..."
                : renderNow
                  ? clipCount > 1
                    ? `Mulai Auto Edit & Export ${clipCount} Video (${exportOpts.format.toUpperCase()})`
                    : `Mulai Auto Edit & Export ${exportOpts.format.toUpperCase()}`
                  : clipCount > 1
                    ? `Buat ${clipCount} Draft Timeline`
                    : "Buat Draft Timeline Saja"}
            </button>
          </div>

          {/* LIVE TEMPLATE & GENERATIVE STYLE PREVIEW */}
          {(() => {
            const activeBrandObj =
              brands.find((b) => b.id === brandId) ?? brands[0];
            if (!activeBrandObj) return null;
            return (
              <StyleLivePreview
                brand={activeBrandObj}
                styleMode={styleMode}
                editingStyle={editingStyle}
                variationSeed={variationSeed}
                isActive={isActive}
                onShuffleSeed={() =>
                  setVariationSeed(Math.floor(1000 + Math.random() * 899999))
                }
              />
            );
          })()}

          {/* LIVE JOB CONSOLE */}
          {activeJob && (
            <div className="card">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 10,
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 14 }}>
                  Progress: {activeJob.projectId}
                </div>
                <span
                  className={`badge ${
                    activeJob.status === "completed"
                      ? "ok"
                      : activeJob.status === "failed"
                        ? "err"
                        : "warn"
                  }`}
                >
                  {activeJob.status === "completed"
                    ? "SELESAI"
                    : activeJob.status === "failed"
                      ? "GAGAL"
                      : `${activeJob.progress}%`}
                </span>
              </div>

              <div
                style={{
                  fontSize: 12.5,
                  color: "var(--muted)",
                  marginBottom: 8,
                }}
              >
                {activeJob.stage}
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${activeJob.progress}%` }}
                />
              </div>

              <div className="log-box">
                {activeJob.logs.length > 0
                  ? activeJob.logs.join("\n")
                  : "Menunggu log pipeline..."}
              </div>

              {activeJob.completedProjectIds &&
              activeJob.completedProjectIds.length > 0 ? (
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 8,
                    marginTop: 12,
                  }}
                >
                  {activeJob.completedProjectIds.map((pid, idx) => (
                    <button
                      key={pid}
                      className="btn btn-primary btn-sm"
                      style={{ flex: 1, minWidth: 150 }}
                      onClick={() => onOpenProject(pid)}
                    >
                      Lihat Video {activeJob.completedProjectIds!.length > 1 ? `#${idx + 1}` : ""} ({pid})
                    </button>
                  ))}
                </div>
              ) : (
                activeJob.status === "completed" && (
                  <button
                    className="btn btn-primary"
                    style={{ width: "100%", marginTop: 12 }}
                    onClick={() => onOpenProject(activeJob.projectId)}
                  >
                    Lihat Hasil Video &amp; Timeline
                  </button>
                )
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
