import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  Film,
  Link2,
  Loader2,
  Lock,
  Music,
  Play,
  Plus,
  Ratio,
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
import { useI18n } from "../i18n";
import {
  apiJson,
  type AutoBRollMode,
  type BatchDiversityMode,
  type BrandKit,
  type EditingStyle,
  type ExportOptions,
  type FramingMode,
  type JobState,
  type LicenseStatus,
  type OutputAspectRatio,
  type SettingsState,
  type StyleMode,
} from "../types";
import { ExportSettingsPanel } from "./ExportSettingsPanel";
import { StyleLivePreview } from "./StyleLivePreview";

type WizardStep = 1 | 2 | 3;

const RATIO_OPTIONS: Array<{
  id: OutputAspectRatio;
  label: string;
  dims: string;
  hintId: string;
  hintEn: string;
  boxW: number;
  boxH: number;
}> = [
  {
    id: "9:16",
    label: "9:16",
    dims: "1080×1920",
    hintId: "Reels / Shorts / TikTok",
    hintEn: "Reels / Shorts / TikTok",
    boxW: 16,
    boxH: 28,
  },
  {
    id: "4:5",
    label: "4:5",
    dims: "1080×1350",
    hintId: "IG / LinkedIn Feed",
    hintEn: "IG / LinkedIn Feed",
    boxW: 20,
    boxH: 25,
  },
  {
    id: "1:1",
    label: "1:1",
    dims: "1080×1080",
    hintId: "Square Post",
    hintEn: "Square Post",
    boxW: 22,
    boxH: 22,
  },
  {
    id: "16:9",
    label: "16:9",
    dims: "1920×1080",
    hintId: "YouTube / Landscape",
    hintEn: "YouTube / Landscape",
    boxW: 32,
    boxH: 18,
  },
];

const FRAMING_MODE_OPTIONS: Array<{
  id: FramingMode;
  titleId: string;
  titleEn: string;
  subId?: string;
  subEn?: string;
}> = [
  { id: "auto", titleId: "Auto", titleEn: "Auto" },
  {
    id: "auto-active-speaker",
    titleId: "Auto",
    titleEn: "Auto",
    subId: "ikut yang ngomong",
    subEn: "follow active speaker",
  },
  {
    id: "auto-stack-2",
    titleId: "Auto",
    titleEn: "Auto",
    subId: "tumpuk 2 orang",
    subEn: "stack 2 people",
  },
  { id: "full-1-person", titleId: "Full 1 orang", titleEn: "Full 1 person" },
  {
    id: "gaming-full-pip",
    titleId: "Gaming full",
    titleEn: "Gaming full",
    subId: "+ facecam pojok",
    subEn: "+ corner facecam",
  },
  {
    id: "gaming-split",
    titleId: "Gaming split",
    titleEn: "Gaming split",
    subId: "atas-bawah",
    subEn: "top-bottom",
  },
  {
    id: "podcast-2-split",
    titleId: "Podcast 2 orang",
    titleEn: "2-person Podcast",
    subId: "atas-bawah",
    subEn: "top-bottom",
  },
  { id: "full-no-crop", titleId: "Full tanpa crop", titleEn: "Full no crop" },
];

const FramingModeIcon: React.FC<{ mode: FramingMode; active: boolean }> = ({
  mode,
  active,
}) => {
  const stroke = active ? "var(--accent-ink)" : "var(--muted)";
  const fill = active ? "var(--accent-ink)" : "var(--muted)";
  return (
    <svg width={24} height={32} viewBox="0 0 24 32" fill="none" style={{ flexShrink: 0 }}>
      <rect x="2" y="2" width="20" height="28" rx="4" stroke={stroke} strokeWidth="1.6" />
      {mode === "auto" && (
        <>
          <circle cx="12" cy="13.5" r="3" fill={fill} />
          <path d="M7.5 22c0-2.5 2-4.2 4.5-4.2s4.5 1.7 4.5 4.2" fill={fill} />
          <path d="M17.5 6.5l.6 1.5 1.4.6-1.4.6-.6 1.5-.6-1.5-1.4-.6 1.4-.6.6-1.5z" fill={fill} />
        </>
      )}
      {mode === "auto-active-speaker" && (
        <>
          <circle cx="10.5" cy="14" r="2.8" fill={fill} />
          <path d="M6.5 22c0-2.2 1.8-3.8 4-3.8s4 1.6 4 3.8" fill={fill} />
          <path d="M15.8 11.5c1.1.8 1.6 2 1.6 3.2 0 1.2-.5 2.4-1.6 3.2" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />
          <path d="M17.8 9.8c1.6 1.2 2.4 2.9 2.4 4.9s-.8 3.7-2.4 4.9" stroke={stroke} strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
        </>
      )}
      {mode === "auto-stack-2" && (
        <>
          <line x1="2.5" y1="16" x2="21.5" y2="16" stroke={stroke} strokeWidth="1.2" />
          <circle cx="11.5" cy="8.5" r="2.1" fill={fill} />
          <path d="M8 14.5c0-1.6 1.5-2.7 3.5-2.7s3.5 1.1 3.5 2.7" fill={fill} />
          <path d="M17.5 5.5l.5 1.1 1.1.5-1.1.5-.5 1.1-.5-1.1-1.1-.5 1.1-.5.5-1.1z" fill={fill} />
          <circle cx="12" cy="21" r="2.1" fill={fill} />
          <path d="M8.5 27c0-1.6 1.5-2.7 3.5-2.7s3.5 1.1 3.5 2.7" fill={fill} />
        </>
      )}
      {mode === "full-1-person" && (
        <>
          <circle cx="12" cy="13.5" r="3.4" fill={fill} />
          <path d="M6.5 23.5c0-3 2.4-5 5.5-5s5.5 2 5.5 5" fill={fill} />
        </>
      )}
      {mode === "gaming-full-pip" && (
        <>
          <rect x="13" y="5" width="6.5" height="6" rx="1.4" fill={fill} />
          <rect x="6.5" y="18.5" width="11" height="6.5" rx="3.2" stroke={stroke} strokeWidth="1.5" />
          <circle cx="9.8" cy="21.8" r="1" fill={fill} />
          <circle cx="14.2" cy="21.8" r="1" fill={fill} />
        </>
      )}
      {mode === "gaming-split" && (
        <>
          <line x1="2.5" y1="14" x2="21.5" y2="14" stroke={stroke} strokeWidth="1.2" />
          <circle cx="12" cy="7.8" r="2.1" fill={fill} />
          <path d="M8.5 13c0-1.5 1.5-2.5 3.5-2.5s3.5 1 3.5 2.5" fill={fill} />
          <rect x="6.5" y="18.5" width="11" height="6.5" rx="3.2" stroke={stroke} strokeWidth="1.5" />
          <circle cx="9.8" cy="21.8" r="1" fill={fill} />
          <circle cx="14.2" cy="21.8" r="1" fill={fill} />
        </>
      )}
      {mode === "podcast-2-split" && (
        <>
          <line x1="2.5" y1="16" x2="21.5" y2="16" stroke={stroke} strokeWidth="1.2" />
          <circle cx="12" cy="8.5" r="2.2" fill={fill} />
          <path d="M8.2 14.5c0-1.7 1.6-2.8 3.8-2.8s3.8 1.1 3.8 2.8" fill={fill} />
          <circle cx="12" cy="21" r="2.2" fill={fill} />
          <path d="M8.2 27c0-1.7 1.6-2.8 3.8-2.8s3.8 1.1 3.8 2.8" fill={fill} />
        </>
      )}
      {mode === "full-no-crop" && (
        <>
          <rect x="4" y="11" width="16" height="10" rx="1.5" fill={fill} opacity="0.85" />
          <line x1="6" y1="6.5" x2="18" y2="6.5" stroke={stroke} strokeWidth="1.3" strokeDasharray="2 2" opacity="0.65" />
          <line x1="6" y1="25.5" x2="18" y2="25.5" stroke={stroke} strokeWidth="1.3" strokeDasharray="2 2" opacity="0.65" />
        </>
      )}
    </svg>
  );
};

export const CreateView: React.FC<{
  brands: BrandKit[];
  settings: SettingsState | null;
  licenseStatus?: LicenseStatus | null;
  activeJob: JobState | null;
  isActive: boolean;
  onStartJob: (job: JobState) => void;
  onOpenProject: (projectId: string) => void;
  onGoSettings: () => void;
}> = ({
  brands,
  settings,
  licenseStatus,
  activeJob,
  isActive,
  onStartJob,
  onOpenProject,
  onGoSettings,
}) => {
  const { bi } = useI18n();
  const ent = licenseStatus?.entitlements;
  const maxClipsAllowed = ent?.maxClipCount ?? 10;
  const allowGenStyle = ent?.allowGenerativeStyle ?? true;
  const allowAutoBroll = ent?.allowAutoBRoll ?? true;
  const allowedBrandIds = ent?.allowedBrandIds ?? null;
  const isBrandAllowed = (id: string) =>
    !allowedBrandIds || allowedBrandIds.includes(id);

  const [step, setStep] = useState<WizardStep>(1);

  // Step 1: Footage & Aspect Ratio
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
  const [aspectRatio, setAspectRatio] = useState<OutputAspectRatio>("9:16");
  const [framingMode, setFramingMode] = useState<FramingMode>("auto");
  const [projectId, setProjectId] = useState("");
  const [clipCount, setClipCount] = useState(1);
  const [targetClipSec, setTargetClipSec] = useState(60);
  const [clipStart, setClipStart] = useState("");
  const [clipEnd, setClipEnd] = useState("");

  // Step 2: Brand Kit, Style Mode & AI Automation
  const [brandId, setBrandId] = useState("warm-paper");
  const [styleMode, setStyleMode] = useState<StyleMode>("static");
  const [editingStyle, setEditingStyle] = useState<EditingStyle>("auto-mix");
  const [batchDiversity, setBatchDiversity] =
    useState<BatchDiversityMode>("composition-variants");
  const [variationSeed, setVariationSeed] = useState<number>(() =>
    Math.floor(1000 + Math.random() * 899999)
  );
  const [autoHighlight, setAutoHighlight] = useState(true);
  const [enableRetake, setEnableRetake] = useState(true);
  const [enableAutoBroll, setEnableAutoBroll] = useState(false);
  const [autoBrollMode, setAutoBrollMode] =
    useState<Exclude<AutoBRollMode, "off">>("hybrid");
  const [autoBrollCount, setAutoBrollCount] = useState(3);
  const [enableTextBehindSubject, setEnableTextBehindSubject] = useState(false);
  const [enableImages, setEnableImages] = useState(true);
  const [enableQa, setEnableQa] = useState(true);

  // Step 3: Export & Run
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
  const hasFootage =
    videoFiles.length > 0 ||
    youtubeItems.length > 0 ||
    /^https?:\/\/.*(youtube\.com|youtu\.be)/i.test(ytInput.trim());

  // Keep selected options clamped to active license tier entitlements
  useEffect(() => {
    if (clipCount > maxClipsAllowed) setClipCount(maxClipsAllowed);
    if (!allowGenStyle && styleMode === "generative") setStyleMode("static");
    if (!allowAutoBroll && enableAutoBroll) setEnableAutoBroll(false);
    if (allowedBrandIds && !allowedBrandIds.includes(brandId)) {
      setBrandId(allowedBrandIds[0] ?? "warm-paper");
    }
  }, [
    maxClipsAllowed,
    allowGenStyle,
    allowAutoBroll,
    allowedBrandIds,
    clipCount,
    styleMode,
    enableAutoBroll,
    brandId,
  ]);

  // Auto-enable AI Text Behind Subject when selecting one of the 4 Depth Editorial Brand Kits / styles
  useEffect(() => {
    const depthArchs = new Set([
      "amber-noir",
      "quiet-luxury",
      "kinetic-lime",
      "royal-cobalt",
    ]);
    const bObj = brands.find((b) => b.id === brandId);
    const isDepth =
      (bObj && depthArchs.has(bObj.layoutArchitecture)) ||
      (styleMode === "generative" && depthArchs.has(editingStyle));
    if (isDepth) {
      setEnableTextBehindSubject(true);
    }
  }, [brandId, styleMode, editingStyle, brands]);

  // Automatically bring user to Step 3 while a pipeline job is actively running
  useEffect(() => {
    if (activeJob?.status === "running") {
      setStep(3);
    }
  }, [activeJob?.id, activeJob?.status]);

  const handleVideoPick = (
    incoming: FileList | File[] | null,
    append = false
  ) => {
    const list = incoming
      ? Array.from(incoming).filter(
          (f) =>
            f.type.startsWith("video/") ||
            /\.(mp4|mov|mkv|webm|avi|m4v)$/i.test(f.name)
        )
      : [];
    if (list.length === 0) return;
    setVideoFiles((prev) => (append ? [...prev, ...list] : list));
    setError(null);
    if (!projectId && list[0]) {
      const base = list[0].name
        .replace(/\.[^.]+$/, "")
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 42);
      setProjectId(base);
    }
  };

  const removeVideoAt = (idx: number) => {
    setVideoFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const moveVideo = (idx: number, dir: -1 | 1) => {
    setVideoFiles((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const formatYtDuration = (sec: number): string => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    return h > 0
      ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
      : `${m}:${String(s).padStart(2, "0")}`;
  };

  const handleAddYouTubeLink = async () => {
    const url = ytInput.trim();
    if (!url) return;
    if (youtubeItems.some((it) => it.url === url)) {
      setYtError(
        bi(
          "Link YouTube ini sudah ditambahkan.",
          "This YouTube link has already been added."
        )
      );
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
        err instanceof Error
          ? err.message
          : bi(
              "Gagal mengambil info YouTube.",
              "Failed to fetch YouTube video info."
            )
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
      ...(pendingYt &&
      /^https?:\/\/.*(youtube\.com|youtu\.be)/i.test(pendingYt) &&
      !youtubeItems.some((it) => it.url === pendingYt)
        ? [pendingYt]
        : []),
    ];

    if (videoFiles.length === 0 && effectiveYtUrls.length === 0) {
      setError(
        bi(
          "Unggah minimal 1 video lokal atau masukkan link YouTube terlebih dahulu.",
          "Please upload at least 1 local video or enter a YouTube link first."
        )
      );
      setStep(1);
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
      form.append("aspectRatio", aspectRatio);
      form.append("framingMode", framingMode);
      if (projectId.trim()) form.append("projectId", projectId.trim());
      if (clipStart.trim()) form.append("clipStart", clipStart.trim());
      if (clipEnd.trim()) form.append("clipEnd", clipEnd.trim());
      form.append("autoHighlight", String(clipCount > 1 ? true : autoHighlight));
      form.append("targetClipSec", String(targetClipSec));
      form.append("clipCount", String(clipCount));
      form.append("skipRetake", String(!enableRetake));
      form.append("autoBrollMode", enableAutoBroll ? autoBrollMode : "off");
      form.append("autoBrollCount", String(autoBrollCount));
      form.append("enableTextBehindSubject", String(enableTextBehindSubject));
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
      if (!res.ok)
        throw new Error(
          data.error ?? bi("Gagal memulai proses.", "Failed to start pipeline.")
        );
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
      setStep(3);
      onStartJob(data.job);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const activeBrandObj = brands.find((b) => b.id === brandId) ?? brands[0];
  const ratioMeta =
    RATIO_OPTIONS.find((r) => r.id === aspectRatio) ?? RATIO_OPTIONS[0];

  const wizardSteps: Array<{
    num: WizardStep;
    title: string;
    sub: string;
  }> = [
    {
      num: 1,
      title: bi("Footage & Rasio", "Footage & Ratio"),
      sub: hasFootage
        ? `${videoFiles.length + youtubeItems.length || 1} ${bi("sumber", "source")} • ${aspectRatio}`
        : bi("Video mentah & rasio frame", "Raw video & frame ratio"),
    },
    {
      num: 2,
      title: bi("Brand Kit & Otomasi AI", "Brand Kit & AI Settings"),
      sub: `${activeBrandObj?.name ?? brandId} • ${
        styleMode === "generative" ? "Generative" : bi("Statis", "Static")
      }`,
    },
    {
      num: 3,
      title: bi("Export Final & Mulai", "Final Export & Run"),
      sub: `${exportOpts.format.toUpperCase()} • CRF ${exportOpts.crf} • ${clipCount} ${bi("video", "video")}`,
    },
  ];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">
            {bi("Edit Video Baru", "New Video Edit")}
          </h1>
          <p className="page-subtitle">
            {bi(
              "Ikuti 3 langkah singkat: masukkan footage & rasio, pilih gaya Brand Kit & AI, lalu mulai auto-edit & export.",
              "Follow 3 clean steps: add footage & ratio, choose Brand Kit & AI automation, then export."
            )}
          </p>
        </div>
        <button
          className="btn"
          disabled={submitting || isRunning}
          onClick={handleDemo}
          title={bi(
            "Uji render tema terpilih tanpa memerlukan API key",
            "Test-render the selected theme without needing API keys"
          )}
        >
          <Play size={15} />
          {bi("Tes Demo Offline", "Run Offline Demo")}
        </button>
      </div>

      {settings !== null && !keysReady && (
        <div
          className="card"
          style={{
            marginBottom: 18,
            borderColor: "rgba(229, 163, 54, 0.35)",
            background: "rgba(229, 163, 54, 0.08)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <AlertCircle size={18} color="var(--warn-ink)" />
            <div style={{ fontSize: 13 }}>
              <strong>
                {bi(
                  "API Key belum lengkap.",
                  "API Keys are not configured yet."
                )}
              </strong>{" "}
              {bi("Isi", "Fill in")} <code>GEMINI_API_KEY</code> &amp;{" "}
              <code>GROQ_API_KEY</code>{" "}
              {bi(
                "di menu Aset & Pengaturan untuk memproses video asli (atau klik Tes Demo Offline).",
                "under Assets & Settings to process real videos (or click Run Offline Demo)."
              )}
            </div>
          </div>
          <button className="btn btn-sm" onClick={onGoSettings}>
            {bi("Buka Pengaturan", "Open Settings")}
          </button>
        </div>
      )}

      {/* 3-STEP INTERACTIVE WIZARD STEPPER */}
      <div className="wizard-stepper">
        {wizardSteps.map((ws) => {
          const isCurrent = step === ws.num;
          const isDone =
            (ws.num === 1 && step > 1 && hasFootage) ||
            (ws.num === 2 && step > 2);
          return (
            <button
              key={ws.num}
              type="button"
              className={`wizard-step-btn ${isCurrent ? "active" : ""} ${isDone ? "done" : ""}`}
              onClick={() => setStep(ws.num)}
            >
              <span className="wizard-step-num">
                {isDone ? <Check size={14} /> : ws.num}
              </span>
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 13.5,
                    fontWeight: 800,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {ws.title}
                </div>
                <div
                  style={{
                    fontSize: 11.5,
                    color: "var(--muted)",
                    marginTop: 2,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {ws.sub}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* ================================================================= */}
      {/* STEP 1: FOOTAGE MENTAH & RASIO VIDEO                              */}
      {/* ================================================================= */}
      {step === 1 && (
        <>
          <div className="grid-2">
            {/* LEFT: Raw Footage Input (Local + YouTube + Optional B-Roll/BGM) */}
            <div className="card">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  marginBottom: 14,
                  flexWrap: "wrap",
                }}
              >
                <h2 className="card-title" style={{ marginBottom: 0 }}>
                  <Upload size={16} />{" "}
                  {bi("Masukkan Footage Mentah", "Add Raw Footage")}
                </h2>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className={`preview-pill ${sourceTab === "file" ? "active" : ""}`}
                    style={{ padding: "5px 11px", fontSize: 11.5 }}
                    onClick={() => setSourceTab("file")}
                  >
                    <Film
                      size={12}
                      style={{ marginRight: 5, verticalAlign: -2 }}
                    />
                    {bi("File Lokal", "Local Files")}
                    {videoFiles.length > 0 ? ` (${videoFiles.length})` : ""}
                  </button>
                  <button
                    type="button"
                    className={`preview-pill ${sourceTab === "youtube" ? "active" : ""}`}
                    style={{ padding: "5px 11px", fontSize: 11.5 }}
                    onClick={() => setSourceTab("youtube")}
                  >
                    <Youtube
                      size={12}
                      style={{ marginRight: 5, verticalAlign: -2 }}
                    />
                    {bi("Link YouTube", "YouTube Link")}
                    {youtubeItems.length > 0 ? ` (${youtubeItems.length})` : ""}
                  </button>
                </div>
              </div>

              {sourceTab === "youtube" && (
                <div
                  style={{
                    padding: "14px",
                    borderRadius: 12,
                    background: "var(--panel)",
                    border: "1px solid var(--border-strong)",
                    marginBottom: 12,
                  }}
                >
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      className="input"
                      style={{ flex: 1 }}
                      placeholder={bi(
                        "Tempel link YouTube / Shorts / Live (cth: https://www.youtube.com/watch?v=...)",
                        "Paste YouTube / Shorts / Live link (e.g. https://www.youtube.com/watch?v=...)"
                      )}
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
                          <Loader2 size={14} className="spin" />{" "}
                          {bi("Mengecek...", "Checking...")}
                        </>
                      ) : (
                        <>
                          <Link2 size={14} />{" "}
                          {bi("Ambil Video", "Fetch Video")}
                        </>
                      )}
                    </button>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      marginTop: 9,
                      gap: 10,
                      flexWrap: "wrap",
                    }}
                  >
                    <span style={{ fontSize: 11.5, color: "var(--muted)" }}>
                      {bi(
                        "Unduh otomatis HD via yt-dlp. Bisa isi Potong Manual di kanan jika ingin sebagian saja.",
                        "Auto-downloads HD via yt-dlp. Use Manual Trim on the right to download only a slice."
                      )}
                    </span>
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 6 }}
                    >
                      <span style={{ fontSize: 11, color: "var(--muted)" }}>
                        {bi("Kualitas:", "Quality:")}
                      </span>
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
                        {bi("720p Cepat", "720p Fast")}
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
                        color: "var(--danger-ink)",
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
                        background: "var(--panel)",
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
                        <div
                          style={{
                            fontSize: 11,
                            color: "var(--muted)",
                            marginTop: 2,
                          }}
                        >
                          YouTube • {yt.channel} •{" "}
                          {yt.durationSec > 0
                            ? formatYtDuration(yt.durationSec)
                            : "Live/Video"}{" "}
                          • {ytQuality}p
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        style={{ padding: "4px 6px", flexShrink: 0 }}
                        onClick={() => removeYouTubeAt(idx)}
                        title={bi("Hapus link YouTube", "Remove YouTube link")}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div
                style={{
                  display: sourceTab === "file" ? undefined : "none",
                  padding: "36px 20px",
                }}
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
                      size={26}
                      color="var(--success)"
                      style={{ marginBottom: 6 }}
                    />
                    <div style={{ fontWeight: 700, fontSize: 14 }}>
                      {videoFiles.length === 1
                        ? videoFiles[0].name
                        : bi(
                            `${videoFiles.length} Footage Mentah Siap Dirajut Mulus`,
                            `${videoFiles.length} Raw Footages Ready to Stitch Seamlessly`
                          )}
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: "var(--muted)",
                        marginTop: 4,
                      }}
                    >
                      {(
                        videoFiles.reduce((s, f) => s + f.size, 0) /
                        (1024 * 1024)
                      ).toFixed(1)}{" "}
                      {bi(
                        "MB total — klik atau tarik lagi untuk menambah footage lainnya",
                        "MB total — click or drag again to add more footage"
                      )}
                    </div>
                  </div>
                ) : (
                  <div>
                    <Film
                      size={28}
                      color="var(--muted)"
                      style={{ marginBottom: 8 }}
                    />
                    <div style={{ fontWeight: 700, fontSize: 14.5 }}>
                      {bi(
                        "Tarik & lepas 1 atau beberapa video talking-head di sini",
                        "Drag & drop 1 or multiple talking-head videos here"
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: "var(--muted)",
                        marginTop: 5,
                      }}
                    >
                      {bi(
                        "Bisa banyak footage sekaligus (AI otomatis rajut jadi 1 tanpa awkward cut) • MP4 / MOV / MKV • 9:16 atau 16:9",
                        "Supports multiple footages at once (AI stitches seamlessly) • MP4 / MOV / MKV • 9:16 or 16:9"
                      )}
                    </div>
                  </div>
                )}
              </div>

              {videoFiles.length > 0 && (
                <div
                  style={{
                    marginTop: 12,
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
                      {bi(
                        `URUTAN FOOTAGE (${videoFiles.length} file)`,
                        `FOOTAGE ORDER (${videoFiles.length} ${videoFiles.length === 1 ? "file" : "files"})`
                      )}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: "3px 8px", fontSize: 11 }}
                      onClick={() => videoInputRef.current?.click()}
                    >
                      <Plus size={11} /> {bi("Tambah Footage", "Add Footage")}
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
                        background: "var(--panel)",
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
                        <span
                          style={{
                            fontSize: 11,
                            color: "var(--muted)",
                            flexShrink: 0,
                          }}
                        >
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
                              title={bi("Naikkan urutan", "Move up")}
                            >
                              <ArrowUp size={12} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ padding: "3px 5px" }}
                              disabled={idx === videoFiles.length - 1}
                              onClick={() => moveVideo(idx, 1)}
                              title={bi("Turunkan urutan", "Move down")}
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
                          title={bi("Hapus footage", "Remove footage")}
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
                      ? bi(
                          `${brollFiles.length} Klip B-Roll dipilih`,
                          `${brollFiles.length} B-Roll Clips selected`
                        )
                      : bi("Tambah B-Roll (Opsional)", "Add B-Roll (Optional)")}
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
                    {bgmFile
                      ? bgmFile.name.slice(0, 22)
                      : bi("Custom BGM (Opsional)", "Custom BGM (Optional)")}
                  </button>
                </div>
              </div>
            </div>

            {/* RIGHT: Aspect Ratio Picker + Project Name + Clip Count & Duration */}
            <div className="card">
              <h2 className="card-title">
                <Ratio size={16} />{" "}
                {bi("Rasio Output Video & Target Klip", "Output Aspect Ratio & Clip Target")}
              </h2>

              {/* Visual Aspect Ratio Selector (9:16, 4:5, 1:1, 16:9) */}
              <div className="field">
                <label>{bi("Pilih Rasio Video Final", "Choose Final Video Aspect Ratio")}</label>
                <div className="ratio-grid">
                  {RATIO_OPTIONS.map((opt) => {
                    const selected = aspectRatio === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        className={`ratio-card ${selected ? "selected" : ""}`}
                        onClick={() => setAspectRatio(opt.id)}
                      >
                        <div className="ratio-box-wrap">
                          <div
                            className="ratio-box"
                            style={{ width: opt.boxW, height: opt.boxH }}
                          />
                        </div>
                        <div style={{ fontSize: 13.5, fontWeight: 800 }}>
                          {opt.label}
                        </div>
                        <div
                          style={{
                            fontSize: 10.5,
                            fontFamily: "var(--font-mono)",
                            color: selected ? "var(--accent-ink)" : "var(--muted)",
                          }}
                        >
                          {opt.dims}
                        </div>
                        <div
                          style={{
                            fontSize: 10,
                            color: "var(--muted)",
                            textAlign: "center",
                            lineHeight: 1.2,
                          }}
                        >
                          {bi(opt.hintId, opt.hintEn)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Smart AI Framing / Reframe Mode (2x4 Grid — Auto, Active Speaker, Gaming PiP/Split, Podcast 2, Full No Crop) */}
              {aspectRatio !== "16:9" && (
                <div className="field">
                  <label>
                    {bi(
                      "Mode Framing AI (Potongan & Layout Kamera)",
                      "AI Framing Mode (Smart Reframe & Camera Layout)"
                    )}
                  </label>
                  <div className="framing-mode-grid">
                    {FRAMING_MODE_OPTIONS.map((opt) => {
                      const selected = framingMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className={`framing-mode-card ${selected ? "selected" : ""}`}
                          onClick={() => setFramingMode(opt.id)}
                        >
                          <FramingModeIcon mode={opt.id} active={selected} />
                          <div style={{ minWidth: 0, textAlign: "left" }}>
                            <div className="framing-mode-title">
                              {bi(opt.titleId, opt.titleEn)}
                            </div>
                            {opt.subId && (
                              <div className="framing-mode-sub">
                                {bi(opt.subId, opt.subEn ?? opt.subId)}
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="field">
                <label>
                  {bi(
                    "Nama Proyek (slug folder output)",
                    "Project Name (output folder slug)"
                  )}
                </label>
                <input
                  className="input"
                  placeholder={bi(
                    "contoh: edukasi-dana-darurat",
                    "e.g.: emergency-fund-guide"
                  )}
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                />
              </div>

              <div className="grid-even">
                <div className="field" style={{ marginBottom: 0 }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    {bi(
                      "Jumlah Video dari Footage Ini",
                      "Videos to Generate from Footage"
                    )}
                    {maxClipsAllowed < 10 && (
                      <span className="badge neutral" style={{ fontSize: 10 }}>
                        {bi(`Maks ${maxClipsAllowed} (${ent?.tier})`, `Max ${maxClipsAllowed} (${ent?.tier})`)}
                      </span>
                    )}
                  </label>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    {[1, 2, 3, 5].map((n) => {
                      const locked = n > maxClipsAllowed;
                      const reqTier = n > 3 ? "STUDIO" : "PRO";
                      return (
                        <button
                          key={n}
                          type="button"
                          disabled={locked}
                          className={`preview-pill ${clipCount === n ? "active" : ""}`}
                          style={{
                            flex: 1,
                            padding: "8px 5px",
                            fontSize: 12,
                            opacity: locked ? 0.45 : 1,
                            cursor: locked ? "not-allowed" : "pointer",
                          }}
                          title={
                            locked
                              ? bi(
                                  `Butuh paket ${reqTier} untuk ${n} klip sekaligus`,
                                  `Requires ${reqTier} plan for ${n} clips at once`
                                )
                              : undefined
                          }
                          onClick={() => {
                            if (locked) return;
                            setClipCount(n);
                            if (n > 1) {
                              setAutoHighlight(true);
                              setClipStart("");
                              setClipEnd("");
                            }
                          }}
                        >
                          {locked ? `🔒 ${n}` : n}
                        </button>
                      );
                    })}
                    <input
                      type="number"
                      min={1}
                      max={maxClipsAllowed}
                      disabled={maxClipsAllowed <= 1}
                      className="input"
                      style={{
                        width: 54,
                        padding: "7px 6px",
                        textAlign: "center",
                        opacity: maxClipsAllowed <= 1 ? 0.5 : 1,
                      }}
                      value={clipCount}
                      onChange={(e) => {
                        const val = Math.max(
                          1,
                          Math.min(maxClipsAllowed, Number(e.target.value) || 1)
                        );
                        setClipCount(val);
                        if (val > 1) {
                          setAutoHighlight(true);
                          setClipStart("");
                          setClipEnd("");
                        }
                      }}
                      title={bi(
                        `Jumlah video kustom (1-${maxClipsAllowed})`,
                        `Custom video count (1-${maxClipsAllowed})`
                      )}
                    />
                  </div>
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>
                    {bi("Target Durasi per Video", "Target Duration per Video")}
                  </label>
                  <select
                    className="select"
                    value={targetClipSec}
                    onChange={(e) => setTargetClipSec(Number(e.target.value))}
                  >
                    <option value={45}>
                      {bi("~45 detik per video", "~45 seconds per video")}
                    </option>
                    <option value={60}>
                      {bi("~60 detik per video", "~60 seconds per video")}
                    </option>
                    <option value={90}>
                      {bi("~90 detik per video", "~90 seconds per video")}
                    </option>
                    <option value={120}>
                      {bi("~120 detik per video", "~120 seconds per video")}
                    </option>
                  </select>
                </div>
              </div>

              {clipCount === 1 ? (
                <div className="grid-even" style={{ marginTop: 14 }}>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>
                      {bi(
                        "Potong Manual — Mulai (opsional, mm:ss)",
                        "Manual Trim — Start (optional, mm:ss)"
                      )}
                    </label>
                    <input
                      className="input"
                      placeholder={bi("contoh: 02:10", "e.g.: 02:10")}
                      value={clipStart}
                      onChange={(e) => setClipStart(e.target.value)}
                    />
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>
                      {bi(
                        "Potong Manual — Selesai (opsional, mm:ss)",
                        "Manual Trim — End (optional, mm:ss)"
                      )}
                    </label>
                    <input
                      className="input"
                      placeholder={bi("contoh: 03:15", "e.g.: 03:15")}
                      value={clipEnd}
                      onChange={(e) => setClipEnd(e.target.value)}
                    />
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    marginTop: 14,
                    padding: "9px 12px",
                    borderRadius: 8,
                    background: "var(--accent-soft)",
                    color: "var(--accent-ink)",
                    fontSize: 12,
                  }}
                >
                  {bi(
                    `Mode Batch aktif: AI Agent otomatis mencari ${clipCount} momen terbaik berbeda dan menyimpannya di dalam 1 folder proyek.`,
                    `Batch Mode active: AI Agent will automatically extract ${clipCount} distinct best highlights into 1 project folder.`
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="wizard-footer">
            <div style={{ fontSize: 12.5, color: "var(--muted)" }}>
              {hasFootage
                ? bi(
                    `Siap lanjut • Rasio ${aspectRatio} (${ratioMeta.dims}) • ${clipCount} video`,
                    `Ready to continue • Ratio ${aspectRatio} (${ratioMeta.dims}) • ${clipCount} video(s)`
                  )
                : bi(
                    "Unggah minimal 1 video lokal atau masukkan link YouTube untuk lanjut.",
                    "Upload at least 1 local video or paste a YouTube link to continue."
                  )}
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!hasFootage}
              onClick={() => {
                setError(null);
                setStep(2);
              }}
            >
              {bi("Lanjut: Brand Kit & Otomasi AI", "Next: Brand Kit & AI")}
              <ArrowRight size={15} />
            </button>
          </div>
        </>
      )}

      {/* ================================================================= */}
      {/* STEP 2: BRAND KIT KREATOR, GAYA EDITING & OTOMASI AI              */}
      {/* ================================================================= */}
      {step === 2 && (
        <>
          <div className="grid-2" style={{ alignItems: "start" }}>
            {/* LEFT: Brand Kit + Style Engine + AI Automation */}
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <div className="card">
                <h2 className="card-title">
                  <Sparkles size={16} />{" "}
                  {bi(
                    `Pilih Brand Kit Kreator (${brands.length})`,
                    `Choose Creator Brand Kit (${brands.length})`
                  )}
                </h2>
                <div
                  className="brand-grid"
                  style={{
                    maxHeight: 330,
                    overflowY: "auto",
                    paddingRight: 4,
                  }}
                >
                  {brands.map((b) => {
                    const locked = !isBrandAllowed(b.id);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        disabled={locked}
                        className={`brand-card ${brandId === b.id ? "selected" : ""}`}
                        style={{
                          opacity: locked ? 0.5 : 1,
                          cursor: locked ? "not-allowed" : "pointer",
                        }}
                        title={
                          locked
                            ? bi(
                                "Terkunci di paket TRIAL — Upgrade ke PRO untuk membuka semua 14 Brand Kit",
                                "Locked on TRIAL — Upgrade to PRO to unlock all 14 Brand Kits"
                              )
                            : undefined
                        }
                        onClick={() => {
                          if (!locked) setBrandId(b.id);
                        }}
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
                              color: locked ? "var(--accent)" : "var(--muted)",
                              textTransform: "uppercase",
                              fontWeight: locked ? 700 : 400,
                            }}
                          >
                            {locked ? "🔒 PRO" : b.intensity}
                          </span>
                        </div>
                        <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                          {b.name}
                        </div>
                        <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                          {b.typography.displayFont} + {b.typography.serifFont}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* STATIC TEMPLATE vs GENERATIVE STYLE ENGINE */}
                <div
                  style={{
                    marginTop: 14,
                    padding: "12px 13px",
                    borderRadius: 10,
                    background: "var(--panel)",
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
                    {bi(
                      "Mode Gaya Editing (berlaku untuk semua Brand Kit)",
                      "Editing Style Mode (applies to all Brand Kits)"
                    )}
                  </div>
                  <div
                    className="preview-pill-row"
                    style={{
                      marginBottom: styleMode === "generative" ? 10 : 0,
                    }}
                  >
                    <button
                      type="button"
                      className={`preview-pill ${styleMode === "static" ? "active" : ""}`}
                      style={{ padding: "8px 10px", fontSize: 12 }}
                      onClick={() => setStyleMode("static")}
                    >
                      {bi(
                        "Template Statis (Pakem Tetap)",
                        "Static Template (Fixed Blueprint)"
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={!allowGenStyle}
                      className={`preview-pill ${styleMode === "generative" ? "active" : ""}`}
                      style={{
                        padding: "8px 10px",
                        fontSize: 12,
                        opacity: allowGenStyle ? 1 : 0.5,
                        cursor: allowGenStyle ? "pointer" : "not-allowed",
                      }}
                      title={
                        !allowGenStyle
                          ? bi(
                              "Butuh paket PRO / STUDIO untuk membuka Generative Style",
                              "Requires PRO / STUDIO plan to unlock Generative Style"
                            )
                          : undefined
                      }
                      onClick={() => {
                        if (allowGenStyle) setStyleMode("generative");
                      }}
                    >
                      {!allowGenStyle && <Lock size={11} style={{ marginRight: 4, verticalAlign: "-1px" }} />}
                      {bi(
                        allowGenStyle
                          ? "Generative Style (Unik Tiap Render)"
                          : "Generative Style (PRO)",
                        allowGenStyle
                          ? "Generative Style (Unique Each Render)"
                          : "Generative Style (PRO)"
                      )}
                    </button>
                  </div>

                  {styleMode === "generative" && (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      }}
                    >
                      <div className="field" style={{ marginBottom: 0 }}>
                        <label>
                          {bi(
                            "Arsitektur Gaya Editing (Mewarisi Warna & Font Brand Kit)",
                            "Editing Style Architecture (Inherits Brand Kit Colors & Fonts)"
                          )}
                        </label>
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
                          <option value="lime-kinetic">
                            Emerald Lime 2.5D — Kanvas hijau gelap + pil lime neon + NLE Timeline &amp; rating 5 bintang
                          </option>
                          <option value="saas-studio">
                            White SaaS Dashboard — Kanvas UI putih bersih + grid kalender pastel + animasi klik kursor
                          </option>
                          <option value="apple-keynote">
                            Apple Dark Keynote — Slide gelap minimalis 2 warna + checklist biru iOS + chat iMessage
                          </option>
                          <option value="amber-noir">
                            Amber Noir Light-Leak — Refraksi cahaya amber + grid arsitektur + teks di belakang orang
                          </option>
                          <option value="quiet-luxury">
                            Quiet-Luxury Plum — Serif Didone elegan + oval coretan tangan + bintang emas ✦ di belakang orang
                          </option>
                          <option value="kinetic-lime">
                            Kinetic Lime Collage — Script putih + huruf condensed hijau neon di belakang bahu + B-Roll 3D
                          </option>
                          <option value="royal-cobalt">
                            Royal Cobalt Cream — Kanvas krem plester + serif biru kobalt + bintang emas ✦ + kartu cutaway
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
                          {bi(
                            `Variasi layout, sudut, arah masuk & SFX unik (Seed #${variationSeed}).`,
                            `Unique layout, angles, entry directions & SFX (Seed #${variationSeed}).`
                          )}
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ flexShrink: 0, marginLeft: 8 }}
                          onClick={() =>
                            setVariationSeed(
                              Math.floor(1000 + Math.random() * 899999)
                            )
                          }
                        >
                          <Shuffle size={12} /> {bi("Acak", "Shuffle")}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* BATCH DIVERSITY ENGINE (shown when clipCount > 1) */}
                  {clipCount > 1 &&
                    (() => {
                      const STYLE_SHORT: Record<string, string> = {
                        "dome-infographic": "Dome Arch",
                        "data-cards": "Data Cards",
                        "lime-kinetic": "Emerald Lime",
                        "saas-studio": "White SaaS",
                        "apple-keynote": "Apple Keynote",
                        "amber-noir": "Amber Noir",
                        "quiet-luxury": "Quiet-Luxury",
                        "kinetic-lime": "Kinetic Lime",
                        "royal-cobalt": "Royal Cobalt",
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
                          activeBrandObj?.layoutArchitecture ??
                          "editorial-split",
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
                                color: "var(--accent-ink)",
                              }}
                            >
                              {bi(
                                `Variasi Antar ${clipCount} Video Batch (Anti-Kembar)`,
                                `Batch Diversity Across ${clipCount} Videos (No Duplicates)`
                              )}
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
                            >
                              <Shuffle size={10} />{" "}
                              {bi("Acak Rencana", "Shuffle Plan")}
                            </button>
                          </div>
                          <div
                            className="preview-pill-row"
                            style={{ marginBottom: 8 }}
                          >
                            <button
                              type="button"
                              className={`preview-pill ${batchDiversity === "composition-variants" ? "active" : ""}`}
                              style={{ padding: "6px 8px", fontSize: 11 }}
                              onClick={() =>
                                setBatchDiversity("composition-variants")
                              }
                            >
                              {bi(
                                "Sama Gaya, Beda Komposisi",
                                "Same Style, Different Compositions"
                              )}
                            </button>
                            <button
                              type="button"
                              className={`preview-pill ${batchDiversity === "rotate-styles" ? "active" : ""}`}
                              style={{ padding: "6px 8px", fontSize: 11 }}
                              onClick={() => setBatchDiversity("rotate-styles")}
                            >
                              {bi(
                                "Beda Gaya Tiap Klip",
                                "Different Style per Clip"
                              )}
                            </button>
                            <button
                              type="button"
                              className={`preview-pill ${batchDiversity === "rotate-brands" ? "active" : ""}`}
                              style={{ padding: "6px 8px", fontSize: 11 }}
                              onClick={() => setBatchDiversity("rotate-brands")}
                            >
                              {bi(
                                "Beda Brand Kit Tiap Klip",
                                "Different Brand Kit per Clip"
                              )}
                            </button>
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
                                const bObj = brands.find(
                                  (b) => b.id === brandPlan[idx]
                                );
                                label = bObj?.name ?? brandPlan[idx];
                              } else if (batchDiversity === "rotate-styles") {
                                label =
                                  STYLE_SHORT[stylePlan[idx]] ?? stylePlan[idx];
                              } else {
                                label = `${STYLE_SHORT[stylePlan[0]] ?? "Style"} • ${CAP_SHORT[idx % CAP_SHORT.length]}`;
                              }
                              return (
                                <span
                                  key={idx}
                                  style={{
                                    fontSize: 10.5,
                                    padding: "3px 7px",
                                    borderRadius: 6,
                                    background: "var(--surface)",
                                    border: "1px solid var(--border)",
                                    color: "var(--text)",
                                    fontWeight: 600,
                                  }}
                                >
                                  <span
                                    style={{
                                      color: "var(--accent-ink)",
                                      fontWeight: 800,
                                    }}
                                  >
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
              </div>

              {/* AI Automation Settings */}
              <div className="card">
                <h2 className="card-title">
                  <Sliders size={16} />{" "}
                  {bi("Pengaturan Otomasi AI", "AI Automation Settings")}
                </h2>
                <div className="toggle-list">
                  <label className="toggle-row">
                    <div>
                      <div style={{ fontWeight: 600 }}>
                        {bi(
                          "AI Agent Potong Video Otomatis (Pra-Groq)",
                          "AI Agent Auto Highlight Clipper (Pre-Groq)"
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: "var(--muted)" }}>
                        {bi(
                          "Jika video melebihi durasi target, AI Agent memotong klip terbaiknya terlebih dahulu sebelum Groq STT agar hemat kuota",
                          "If video exceeds target duration, AI Agent extracts the best clip before Groq STT to save quota"
                        )}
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
                      <div style={{ fontWeight: 600 }}>
                        {bi(
                          "AI Text Behind Subject (Tulisan di Belakang Orang)",
                          "AI Text Behind Subject (3-Layer Depth Mask)"
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: "var(--muted)" }}>
                        {bi(
                          "Memisahkan tubuh pembicara otomatis secara lokal (Robust Video Matting) agar teks & grafis lewat di belakang kepala/bahu (+15–45 dtk render)",
                          "Locally isolates speaker foreground (Robust Video Matting) so kinetic text & graphics pass behind head/shoulders (+15–45s)"
                        )}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={enableTextBehindSubject}
                      onChange={(e) =>
                        setEnableTextBehindSubject(e.target.checked)
                      }
                    />
                  </label>

                  <label className="toggle-row">
                    <div>
                      <div style={{ fontWeight: 600 }}>
                        Auto Retake &amp; Silence Cut
                      </div>
                      <div style={{ fontSize: 12, color: "var(--muted)" }}>
                        {bi(
                          "Buang jeda hening & pilih otomatis take terbaik dari kalimat yang diulang",
                          "Remove long pauses & automatically pick the best take from repeated lines"
                        )}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={enableRetake}
                      onChange={(e) => setEnableRetake(e.target.checked)}
                    />
                  </label>

                  <div
                    style={{
                      borderRadius: 9,
                      background: "var(--panel)",
                      border: `1px solid ${enableAutoBroll && allowAutoBroll ? "rgba(217, 107, 56, 0.45)" : "var(--border)"}`,
                      overflow: "hidden",
                      opacity: allowAutoBroll ? 1 : 0.65,
                    }}
                  >
                    <label
                      className="toggle-row"
                      style={{
                        border: "none",
                        borderRadius: 0,
                        background: "transparent",
                        cursor: allowAutoBroll ? "pointer" : "not-allowed",
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
                          {bi(
                            "Auto B-Roll Kontekstual oleh AI Agent (Opsional)",
                            "Contextual Auto B-Roll by AI Agent (Optional)"
                          )}
                          {!allowAutoBroll && (
                            <span className="badge neutral" style={{ fontSize: 10, color: "var(--accent)" }}>
                              🔒 STUDIO / AGENCY
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 12, color: "var(--muted)" }}>
                          {allowAutoBroll
                            ? bi(
                                "AI otomatis mencari stock video internet atau generate B-roll sendiri yang cocok dengan topik pembicaraan",
                                "AI automatically searches internet stock footage or generates custom B-roll matching the spoken topic"
                              )
                            : bi(
                                "Upgrade ke paket STUDIO atau AGENCY untuk mengaktifkan Auto B-Roll AI otomatis.",
                                "Upgrade to STUDIO or AGENCY plan to unlock AI Contextual Auto B-Roll."
                              )}
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        disabled={!allowAutoBroll}
                        checked={allowAutoBroll && enableAutoBroll}
                        onChange={(e) => {
                          if (allowAutoBroll) setEnableAutoBroll(e.target.checked);
                        }}
                      />
                    </label>

                    {enableAutoBroll && (
                      <div
                        style={{
                          padding: "10px 12px 12px",
                          borderTop: "1px solid var(--border)",
                          display: "flex",
                          flexDirection: "column",
                          gap: 10,
                        }}
                      >
                        <div className="grid-even">
                          <div className="field" style={{ marginBottom: 0 }}>
                            <label>
                              {bi("Sumber Auto B-Roll", "Auto B-Roll Source")}
                            </label>
                            <select
                              className="select"
                              value={autoBrollMode}
                              onChange={(e) =>
                                setAutoBrollMode(
                                  e.target.value as Exclude<AutoBRollMode, "off">
                                )
                              }
                            >
                              <option value="hybrid">
                                {bi(
                                  "Hybrid Pintar (Stock Internet + AI Motion) — Rekomendasi",
                                  "Smart Hybrid (Internet Stock + AI Motion) — Recommended"
                                )}
                              </option>
                              <option value="stock">
                                {bi(
                                  "Stock Internet Saja (Pexels / Pixabay / Openverse CC)",
                                  "Internet Stock Only (Pexels / Pixabay / Openverse CC)"
                                )}
                              </option>
                              <option value="ai-motion">
                                {bi(
                                  "AI Generate — Cinematic Motion (Cepat & Hemat)",
                                  "AI Generate — Cinematic Motion (Fast & Lightweight)"
                                )}
                              </option>
                              <option value="ai-video">
                                {bi(
                                  "AI Generate — Full AI Video (Gemini Omni 1.2 Flash)",
                                  "AI Generate — Full AI Video (Gemini Omni 1.2 Flash)"
                                )}
                              </option>
                            </select>
                          </div>

                          <div className="field" style={{ marginBottom: 0 }}>
                            <label>
                              {bi(
                                "Maksimal Klip B-Roll / Video",
                                "Max B-Roll Clips / Video"
                              )}
                            </label>
                            <select
                              className="select"
                              value={autoBrollCount}
                              onChange={(e) =>
                                setAutoBrollCount(Number(e.target.value))
                              }
                            >
                              <option value={1}>
                                {bi("1 klip B-roll (Ringan)", "1 B-roll clip (Light)")}
                              </option>
                              <option value={2}>
                                {bi("2 klip B-roll", "2 B-roll clips")}
                              </option>
                              <option value={3}>
                                {bi("3 klip B-roll (Seimbang)", "3 B-roll clips (Balanced)")}
                              </option>
                              <option value={4}>
                                {bi("4 klip B-roll", "4 B-roll clips")}
                              </option>
                              <option value={5}>
                                {bi("5 klip B-roll (Padat)", "5 B-roll clips (Dense)")}
                              </option>
                            </select>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <label className="toggle-row">
                    <div>
                      <div style={{ fontWeight: 600 }}>
                        {bi(
                          "Hybrid Ilustrasi Flat-Vector (80/20)",
                          "Hybrid Flat-Vector Illustrations (80/20)"
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: "var(--muted)" }}>
                        {bi(
                          "Ikon vektor bersih + fallback ilustrasi custom Gemini saat analogi spesifik",
                          "Clean vector icons + custom Gemini illustration fallback for specific analogies"
                        )}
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
                      <div style={{ fontWeight: 600 }}>
                        {bi(
                          "Visual QA Otomatis (Gemini Vision)",
                          "Auto Visual QA (Gemini Vision)"
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: "var(--muted)" }}>
                        {bi(
                          "Periksa keyframe otomatis agar teks tidak menabrak wajah atau keluar safe zone",
                          "Automatically inspect keyframes so text never overlaps faces or exits safe zones"
                        )}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={enableQa}
                      onChange={(e) => setEnableQa(e.target.checked)}
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* RIGHT (Sticky): Live Preview Gambaran Render */}
            <div style={{ position: "sticky", top: 0 }}>
              {activeBrandObj && (
                <StyleLivePreview
                  brand={activeBrandObj}
                  styleMode={styleMode}
                  editingStyle={editingStyle}
                  variationSeed={variationSeed}
                  aspectRatio={aspectRatio}
                  isActive={isActive && step === 2}
                  onShuffleSeed={() =>
                    setVariationSeed(Math.floor(1000 + Math.random() * 899999))
                  }
                />
              )}
            </div>
          </div>

          <div className="wizard-footer">
            <button
              type="button"
              className="btn"
              onClick={() => setStep(1)}
            >
              <ArrowLeft size={15} />
              {bi("Kembali ke Footage & Rasio", "Back to Footage & Ratio")}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setStep(3)}
            >
              {bi("Lanjut: Pengaturan Export Final", "Next: Final Export")}
              <ArrowRight size={15} />
            </button>
          </div>
        </>
      )}

      {/* ================================================================= */}
      {/* STEP 3: RINGKASAN, PENGATURAN EXPORT FINAL & MULAI AUTO EDIT      */}
      {/* ================================================================= */}
      {step === 3 && (
        <>
          <div className="grid-2" style={{ alignItems: "start" }}>
            {/* LEFT: Summary + Final Export Settings + Submit */}
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              {/* Review Summary Card with quick Back/Edit links */}
              <div className="card">
                <h2 className="card-title">
                  <CheckCircle2 size={16} />{" "}
                  {bi("Ringkasan Pilihanmu", "Your Configuration Summary")}
                </h2>
                <div
                  style={{ display: "flex", flexDirection: "column", gap: 8 }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      padding: "9px 12px",
                      borderRadius: 9,
                      background: "var(--panel)",
                      border: "1px solid var(--border)",
                      fontSize: 12.5,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700 }}>
                        {bi("Footage & Rasio Output", "Footage & Output Ratio")}
                      </div>
                      <div style={{ color: "var(--muted)", marginTop: 2 }}>
                        {videoFiles.length > 0
                          ? `${videoFiles.length} ${bi("file lokal", "local file(s)")}`
                          : ""}
                        {videoFiles.length > 0 && youtubeItems.length > 0
                          ? " + "
                          : ""}
                        {youtubeItems.length > 0
                          ? `${youtubeItems.length} YouTube`
                          : ""}
                        {!hasFootage
                          ? bi("Belum ada footage dipilih", "No footage selected")
                          : ""}{" "}
                        • <strong>{aspectRatio}</strong> ({ratioMeta.dims}) •{" "}
                        {clipCount} {bi("video", "video(s)")} (~{targetClipSec}s)
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setStep(1)}
                    >
                      {bi("Ubah", "Edit")}
                    </button>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      padding: "9px 12px",
                      borderRadius: 9,
                      background: "var(--panel)",
                      border: "1px solid var(--border)",
                      fontSize: 12.5,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700 }}>
                        {bi(
                          "Brand Kit, Gaya & Otomasi AI",
                          "Brand Kit, Style & AI Automation"
                        )}
                      </div>
                      <div style={{ color: "var(--muted)", marginTop: 2 }}>
                        <strong>{activeBrandObj?.name ?? brandId}</strong> •{" "}
                        {styleMode === "generative"
                          ? `Generative (${editingStyle})`
                          : bi("Template Statis", "Static Template")}{" "}
                        •{" "}
                        {enableAutoBroll
                          ? `Auto B-Roll (${autoBrollMode}, max ${autoBrollCount})`
                          : bi("Auto B-Roll: Off", "Auto B-Roll: Off")}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setStep(2)}
                    >
                      {bi("Ubah", "Edit")}
                    </button>
                  </div>
                </div>
              </div>

              {/* Final Export Settings Card */}
              <div className="card">
                <h2 className="card-title">
                  <Film size={16} />{" "}
                  {bi(
                    `Pengaturan Export Final (${exportOpts.format.toUpperCase()} • CRF ${exportOpts.crf})`,
                    `Final Export Settings (${exportOpts.format.toUpperCase()} • CRF ${exportOpts.crf})`
                  )}
                </h2>

                <label className="toggle-row" style={{ marginBottom: 14 }}>
                  <div>
                    <div style={{ fontWeight: 600 }}>
                      {bi("Langsung Render Final", "Render Final Immediately")}
                    </div>
                    <div style={{ fontSize: 12, color: "var(--muted)" }}>
                      {bi(
                        "Matikan jika ingin meninjau/edit subtitle & timeline terlebih dahulu sebelum render",
                        "Turn off if you want to review/edit subtitles & timeline before final rendering"
                      )}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={renderNow}
                    onChange={(e) => setRenderNow(e.target.checked)}
                  />
                </label>

                {renderNow && (
                  <ExportSettingsPanel
                    value={exportOpts}
                    onChange={setExportOpts}
                    compact
                  />
                )}

                {error && (
                  <div
                    style={{
                      marginTop: 14,
                      padding: "10px 12px",
                      borderRadius: 8,
                      background: "var(--danger-soft)",
                      color: "var(--danger-ink)",
                      fontSize: 12.5,
                    }}
                  >
                    {error}
                  </div>
                )}

                <div
                  style={{
                    display: "flex",
                    gap: 10,
                    marginTop: 18,
                    alignItems: "center",
                  }}
                >
                  <button
                    type="button"
                    className="btn"
                    disabled={isRunning}
                    onClick={() => setStep(2)}
                  >
                    <ArrowLeft size={15} />
                    {bi("Kembali", "Back")}
                  </button>
                  <button
                    className="btn btn-primary"
                    style={{ flex: 1, padding: "13px 18px" }}
                    disabled={submitting || isRunning || !hasFootage}
                    onClick={() => void handleSubmit()}
                  >
                    <Wand2 size={16} />
                    {isRunning
                      ? bi("Sedang Memproses...", "Processing...")
                      : renderNow
                        ? clipCount > 1
                          ? bi(
                              `Mulai Auto Edit & Export ${clipCount} Video (${exportOpts.format.toUpperCase()})`,
                              `Start Auto Edit & Export ${clipCount} Videos (${exportOpts.format.toUpperCase()})`
                            )
                          : bi(
                              `Mulai Auto Edit & Export ${exportOpts.format.toUpperCase()}`,
                              `Start Auto Edit & Export ${exportOpts.format.toUpperCase()}`
                            )
                        : clipCount > 1
                          ? bi(
                              `Buat ${clipCount} Draft Timeline`,
                              `Generate ${clipCount} Draft Timelines`
                            )
                          : bi(
                              "Buat Draft Timeline Saja",
                              "Generate Draft Timeline Only"
                            )}
                  </button>
                </div>
              </div>
            </div>

            {/* RIGHT: Live Job Progress & Console */}
            <div className="card">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 12,
                }}
              >
                <h2 className="card-title" style={{ marginBottom: 0 }}>
                  <Sparkles size={16} />{" "}
                  {activeJob
                    ? `Progress: ${activeJob.projectId}`
                    : bi("Status & Log Pipeline AI", "AI Pipeline Status & Logs")}
                </h2>
                {activeJob && (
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
                      ? bi("SELESAI", "DONE")
                      : activeJob.status === "failed"
                        ? bi("GAGAL", "FAILED")
                        : `${activeJob.progress}%`}
                  </span>
                )}
              </div>

              {activeJob ? (
                <>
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

                  <div className="log-box" style={{ maxHeight: 340 }}>
                    {activeJob.logs.length > 0
                      ? activeJob.logs.join("\n")
                      : bi(
                          "Menunggu log pipeline...",
                          "Waiting for pipeline logs..."
                        )}
                  </div>

                  {activeJob.completedProjectIds &&
                  activeJob.completedProjectIds.length > 0 ? (
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns:
                          activeJob.completedProjectIds.length > 1
                            ? "repeat(2, minmax(0, 1fr))"
                            : "minmax(0, 1fr)",
                        gap: 8,
                        marginTop: 12,
                      }}
                    >
                      {activeJob.completedProjectIds.map((pid, idx) => (
                        <button
                          key={pid}
                          className="btn btn-primary btn-sm"
                          style={{
                            width: "100%",
                            minWidth: 0,
                            overflow: "hidden",
                            padding: "8px 10px",
                          }}
                          title={pid}
                          onClick={() => onOpenProject(pid)}
                        >
                          <Play size={12} style={{ flexShrink: 0 }} />
                          <span
                            style={{
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {activeJob.completedProjectIds!.length > 1
                              ? `${bi("Lihat Video", "Open Video")} #${idx + 1}`
                              : `${bi("Lihat Video", "Open Video")} (${pid})`}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    activeJob.status === "completed" && (
                      <button
                        className="btn btn-primary"
                        style={{
                          width: "100%",
                          minWidth: 0,
                          overflow: "hidden",
                          marginTop: 12,
                        }}
                        title={activeJob.projectId}
                        onClick={() => onOpenProject(activeJob.projectId)}
                      >
                        <Play size={14} style={{ flexShrink: 0 }} />
                        <span
                          style={{
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {bi("Buka Hasil Proyek", "Open Project Result")} (
                          {activeJob.projectId})
                        </span>
                      </button>
                    )
                  )}
                </>
              ) : (
                <div
                  style={{
                    padding: "28px 18px",
                    textAlign: "center",
                    borderRadius: 10,
                    background: "var(--panel)",
                    border: "1px dashed var(--border-strong)",
                    color: "var(--muted)",
                    fontSize: 13,
                    lineHeight: 1.6,
                  }}
                >
                  <Wand2
                    size={24}
                    color="var(--accent)"
                    style={{ marginBottom: 8 }}
                  />
                  <div
                    style={{
                      fontWeight: 700,
                      color: "var(--text)",
                      marginBottom: 4,
                    }}
                  >
                    {bi(
                      "Siap Memulai Auto Edit",
                      "Ready to Start Auto Edit"
                    )}
                  </div>
                  <div>
                    {bi(
                      "Periksa kembali pengaturan export di sebelah kiri, lalu klik tombol Mulai Auto Edit & Export. Progres dan log AI real-time akan muncul di sini.",
                      "Review your export settings on the left, then click Start Auto Edit & Export. Real-time AI progress and logs will appear here."
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
