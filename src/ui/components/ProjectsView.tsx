import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Download,
  ExternalLink,
  Eye,
  Film,
  FolderOpen,
  RefreshCw,
  Save,
  Sliders,
  Subtitles,
  Trash2,
  Zap,
} from "lucide-react";
import {
  apiJson,
  type BrandKit,
  type ExportOptions,
  type GraphicOverlay,
  type JobState,
  type ProjectDetail,
  type ProjectSummary,
  type TimelineEDL,
} from "../types";
import { useI18n } from "../i18n";
import { ExportSettingsPanel } from "./ExportSettingsPanel";
import { InlineVideoTimeline } from "./InlineVideoTimeline";
import { SubtitleEditor } from "./SubtitleEditor";

function computeLiveObjectPosX(
  focusX: number,
  sourceAspect: "9:16" | "16:9" | "other",
  w: number,
  h: number
): number {
  if (sourceAspect !== "16:9") return Math.round(focusX * 100);
  const renderedW = h * (16 / 9);
  if (renderedW <= w + 1) return 50;
  const p = (focusX * renderedW - w / 2) / (renderedW - w);
  return Math.round(Math.max(0, Math.min(1, p)) * 1000) / 10;
}

export const ProjectsView: React.FC<{
  projects: ProjectSummary[];
  brands: BrandKit[];
  initialSelectedId: string | null;
  activeJob: JobState | null;
  isActive: boolean;
  onStartJob: (job: JobState) => void;
  onOpenInEditor?: (projectId: string) => void;
  onRefresh: () => Promise<void>;
}> = ({
  projects,
  brands,
  initialSelectedId,
  activeJob,
  isActive,
  onStartJob,
  onOpenInEditor,
  onRefresh,
}) => {
  const { bi, t } = useI18n();
  const [selectedId, setSelectedId] = useState<string | null>(
    initialSelectedId ?? projects[0]?.id ?? null
  );
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [draftTimeline, setDraftTimeline] = useState<TimelineEDL | null>(null);
  const [edlText, setEdlText] = useState("");
  const [overrideBrandId, setOverrideBrandId] = useState("");
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Live Preview, Subtitle Editor & Export Settings state
  const [editorTab, setEditorTab] = useState<"subtitles" | "export" | "json">(
    "subtitles"
  );
  const [exportOpts, setExportOpts] = useState<ExportOptions>({
    format: "mp4",
    codec: "libx264",
    crf: 18,
  });
  const [fastExporting, setFastExporting] = useState(false);
  const [playerMode, setPlayerMode] = useState<"final" | "live">("final");
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const [subDirty, setSubDirty] = useState(false);
  const [subUndoStack, setSubUndoStack] = useState<TimelineEDL["captions"][]>([]);
  const [subRedoStack, setSubRedoStack] = useState<TimelineEDL["captions"][]>([]);
  const lastCaptionTextPushRef = useRef<number>(0);
  const [savingSub, setSavingSub] = useState(false);
  const [trimming, setTrimming] = useState(false);
  const [draggingCaptionY, setDraggingCaptionY] = useState(false);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [previewRange, setPreviewRange] = useState<{ start: number; end: number }>({
    start: 0,
    end: 0,
  });
  const videoRef = useRef<HTMLVideoElement>(null);
  const lastSavedTimeRef = useRef<number>(0);
  const pendingSeekVideoTimeRef = useRef<number | null>(null);
  const lastSrcRef = useRef<string | null>(null);

  // Group projects by folderId while preserving newest-first server order
  const projectGroups = useMemo(() => {
    const map = new Map<string, { folderId: string; items: ProjectSummary[] }>();
    for (const p of projects) {
      const key = p.folderId || p.id;
      const existing = map.get(key);
      if (existing) {
        existing.items.push(p);
      } else {
        map.set(key, { folderId: key, items: [p] });
      }
    }
    return Array.from(map.values());
  }, [projects]);

  // Auto-expand the folder of an explicitly navigated project (e.g. from Edit Video Baru)
  useEffect(() => {
    if (!initialSelectedId) return;
    const found = projects.find((p) => p.id === initialSelectedId);
    if (found?.folderId) {
      setExpandedFolders((prev) => ({ ...prev, [found.folderId!]: true }));
    }
  }, [initialSelectedId, projects]);

  const toggleFolder = (folderId: string) => {
    setExpandedFolders((prev) => ({ ...prev, [folderId]: !prev[folderId] }));
  };

  // Sync when navigated explicitly from another tab (e.g. "Buka Proyek")
  useEffect(() => {
    if (initialSelectedId) setSelectedId(initialSelectedId);
  }, [initialSelectedId]);

  // Fallback to first project only when nothing is selected or the selected one was deleted
  useEffect(() => {
    if (projects.length === 0) return;
    if (!selectedId || !projects.some((p) => p.id === selectedId)) {
      setSelectedId(projects[0].id);
    }
  }, [projects, selectedId]);

  const loadDetail = async (id: string) => {
    try {
      const data = await apiJson<ProjectDetail>(
        `/api/projects/${encodeURIComponent(id)}`
      );
      setDetail(data);
      setDraftTimeline(data.timeline);
      setEdlText(data.timeline ? JSON.stringify(data.timeline, null, 2) : "");
      setOverrideBrandId(data.timeline?.brandId ?? "warm-paper");
      setPreviewRange({ start: 0, end: data.timeline?.durationSec ?? 0 });
      setCurrentTimeSec(0);
      setSubDirty(false);
      setErrorMsg(null);
      if (!data.hasFinalMp4 && data.roughCutUrl) {
        setPlayerMode("live");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    if (selectedId) void loadDetail(selectedId);
    else {
      setDetail(null);
      setDraftTimeline(null);
    }
  }, [selectedId, projects]);

  // Reload latest saved timeline when returning from Timeline Editor (if no unsaved local subtitle edits)
  const subDirtyRef = useRef(subDirty);
  subDirtyRef.current = subDirty;
  useEffect(() => {
    if (isActive && selectedId && !subDirtyRef.current) {
      void loadDetail(selectedId);
    }
  }, [isActive, selectedId]);

  useEffect(() => {
    if (!activeJob || activeJob.projectId !== selectedId) return;
    if (activeJob.status === "running") {
      setErrorMsg(null);
      setStatusMsg(`${activeJob.stage} (${activeJob.progress}%)`);
    } else if (activeJob.status === "completed") {
      setErrorMsg(null);
      setStatusMsg(
        activeJob.stage || "Render selesai — video final sudah diperbarui."
      );
      if (selectedId) {
        void loadDetail(selectedId);
        void onRefresh();
      }
    } else if (activeJob.status === "failed") {
      setStatusMsg(null);
      setErrorMsg(activeJob.error || "Proses render/penyesuaian durasi gagal.");
    }
  }, [activeJob, selectedId]);

  // Immediately stop & release video decoder memory whenever user leaves this tab or window hides
  useEffect(() => {
    const releaseVideo = () => {
      const v = videoRef.current;
      if (v) {
        lastSavedTimeRef.current = v.currentTime || 0;
        v.pause();
        v.removeAttribute("src");
        v.load();
      }
      setIsVideoPlaying(false);
    };

    if (!isActive) {
      releaseVideo();
      setLightboxUrl(null);
      return;
    }

    const onVisChange = () => {
      if (document.hidden && videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
        setIsVideoPlaying(false);
      }
    };
    document.addEventListener("visibilitychange", onVisChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisChange);
      releaseVideo();
    };
  }, [isActive]);

  const clipDur = draftTimeline?.durationSec ?? 0;
  const masterOffset = detail?.masterSource?.windowStartSec ?? 0;
  const canStreamMaster = Boolean(
    detail?.masterSource?.hasMaster &&
      detail.masterSource.knownWindow &&
      detail.masterSource.masterVideoUrl
  );
  const isRangeExtended =
    canStreamMaster &&
    (previewRange.start < -0.05 || previewRange.end > clipDur + 0.05);
  // Only stream the uncut master video when the playhead is ACTUALLY outside [0..clipDur]!
  // Inside [0..clipDur], always play roughcut/final so subtitles stay 100% lip-synced!
  const isPlayheadInMasterWing =
    canStreamMaster &&
    (currentTimeSec < -0.05 || currentTimeSec > clipDur + 0.05);
  const isRangeTrimmed =
    clipDur > 0 &&
    !isRangeExtended &&
    (previewRange.start > 0.05 || previewRange.end < clipDur - 0.05);

  const liveVideoSrc = isPlayheadInMasterWing
    ? detail?.masterSource?.masterVideoUrl ?? null
    : playerMode === "live" && detail?.roughCutUrl
      ? detail.roughCutUrl
      : detail?.finalUrl ?? detail?.roughCutUrl ?? null;

  // Sync playhead smoothly during playback AND auto-stop at previewRange.end when previewing a new duration
  useEffect(() => {
    if (!isActive || !isVideoPlaying) return;
    let rafId = 0;
    const tick = () => {
      const v = videoRef.current;
      if (v && !v.paused && !v.ended) {
        const relT = isPlayheadInMasterWing ? v.currentTime - masterOffset : v.currentTime;
        setCurrentTimeSec((prev) => (Math.abs(relT - prev) > 0.012 ? relT : prev));

        const hasActiveRange =
          clipDur > 0 &&
          (Math.abs(previewRange.start) > 0.05 ||
            Math.abs(previewRange.end - clipDur) > 0.05);
        if (hasActiveRange && relT >= previewRange.end - 0.04) {
          v.pause();
          setIsVideoPlaying(false);
          setCurrentTimeSec(previewRange.end);
          return;
        }
        rafId = requestAnimationFrame(tick);
      } else {
        setIsVideoPlaying(false);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    isActive,
    isVideoPlaying,
    isPlayheadInMasterWing,
    masterOffset,
    clipDur,
    previewRange.start,
    previewRange.end,
  ]);

  const handleSeek = (relSec: number) => {
    const needsMaster =
      canStreamMaster && (relSec < -0.05 || relSec > clipDur + 0.05);
    const targetSrc = needsMaster
      ? detail?.masterSource?.masterVideoUrl ?? null
      : detail?.roughCutUrl ?? detail?.finalUrl ?? null;
    const targetVideoTime = needsMaster
      ? Math.max(0, masterOffset + relSec)
      : Math.max(0, relSec);

    setCurrentTimeSec(relSec);

    if (!needsMaster && playerMode !== "live" && detail?.roughCutUrl) {
      pendingSeekVideoTimeRef.current = targetVideoTime;
      setPlayerMode("live");
      return;
    }

    if (targetSrc !== lastSrcRef.current) {
      pendingSeekVideoTimeRef.current = targetVideoTime;
      return;
    }

    if (videoRef.current && videoRef.current.readyState >= 1) {
      videoRef.current.currentTime = targetVideoTime;
    } else {
      pendingSeekVideoTimeRef.current = targetVideoTime;
    }
  };

  const handleCaptionsChange = (
    nextCaptions: TimelineEDL["captions"],
    immediateSnapshot = true
  ) => {
    if (!draftTimeline) return;
    const now = Date.now();
    if (immediateSnapshot || now - lastCaptionTextPushRef.current > 650) {
      const snap = structuredClone(draftTimeline.captions);
      setSubUndoStack((u) => [...u.slice(-49), snap]);
      setSubRedoStack([]);
      lastCaptionTextPushRef.current = now;
    }
    const updated: TimelineEDL = { ...draftTimeline, captions: nextCaptions };
    setDraftTimeline(updated);
    setEdlText(JSON.stringify(updated, null, 2));
    setSubDirty(true);
    if (playerMode !== "live" && detail?.roughCutUrl) {
      setPlayerMode("live");
    }
  };

  const handleUndoCaptions = () => {
    if (!draftTimeline || subUndoStack.length === 0) return;
    const prevCaps = subUndoStack[subUndoStack.length - 1];
    setSubUndoStack((u) => u.slice(0, -1));
    setSubRedoStack((r) => [...r, structuredClone(draftTimeline.captions)]);
    const updated: TimelineEDL = { ...draftTimeline, captions: prevCaps };
    setDraftTimeline(updated);
    setEdlText(JSON.stringify(updated, null, 2));
    setSubDirty(true);
  };

  const handleRedoCaptions = () => {
    if (!draftTimeline || subRedoStack.length === 0) return;
    const nextCaps = subRedoStack[subRedoStack.length - 1];
    setSubRedoStack((r) => r.slice(0, -1));
    setSubUndoStack((u) => [...u, structuredClone(draftTimeline.captions)]);
    const updated: TimelineEDL = { ...draftTimeline, captions: nextCaps };
    setDraftTimeline(updated);
    setEdlText(JSON.stringify(updated, null, 2));
    setSubDirty(true);
  };

  const handleStartCaptionYDrag = (e: React.PointerEvent) => {
    if (!draftTimeline) return;
    e.preventDefault();
    e.stopPropagation();
    setDraggingCaptionY(true);
    const startY = e.clientY;
    const origOffsetY = draftTimeline.captionOffsetY ?? 0;
    const scaleTo1920 = 1920 / 498;

    const onMove = (ev: PointerEvent) => {
      const nextOffset = Math.max(
        -600,
        Math.min(400, Math.round(origOffsetY + (ev.clientY - startY) * scaleTo1920))
      );
      setDraftTimeline((prev) => {
        if (!prev) return prev;
        const updated = { ...prev, captionOffsetY: nextOffset };
        setEdlText(JSON.stringify(updated, null, 2));
        return updated;
      });
      setSubDirty(true);
    };

    const onUp = () => {
      setDraggingCaptionY(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleSaveSubtitles = async () => {
    if (!selectedId || !draftTimeline) return;
    setSavingSub(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiJson<{ timeline: TimelineEDL }>(
        `/api/projects/${encodeURIComponent(selectedId)}/timeline`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(draftTimeline),
        }
      );
      setDraftTimeline(res.timeline);
      setEdlText(JSON.stringify(res.timeline, null, 2));
      setSubDirty(false);
      setStatusMsg(
        "Perubahan subtitle tersimpan! Klik 'Render Ulang MP4' untuk menyimpan ke video final."
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingSub(false);
    }
  };

  const handleSaveTimelineJson = async () => {
    if (!selectedId) return;
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const parsed = JSON.parse(edlText);
      const res = await apiJson<{ timeline: TimelineEDL }>(
        `/api/projects/${encodeURIComponent(selectedId)}/timeline`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(parsed),
        }
      );
      setDraftTimeline(res.timeline);
      setEdlText(JSON.stringify(res.timeline, null, 2));
      setSubDirty(false);
      setStatusMsg("timeline.json tersimpan & SFX otomatis disinkronkan.");
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRerender = async () => {
    if (!selectedId) return;
    if (subDirty && draftTimeline) {
      await handleSaveSubtitles();
    }
    setErrorMsg(null);
    setStatusMsg(
      `Memulai render ulang (${exportOpts.format.toUpperCase()} • CRF ${exportOpts.crf})...`
    );
    try {
      const res = await apiJson<{ job: JobState }>(
        `/api/jobs/render/${encodeURIComponent(selectedId)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            brandId: overrideBrandId,
            exportOptions: exportOpts,
          }),
        }
      );
      onStartJob(res.job);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleFastExport = async () => {
    if (!selectedId) return;
    setFastExporting(true);
    setErrorMsg(null);
    setStatusMsg(
      `Mengekspor cepat ke ${exportOpts.format.toUpperCase()} (${exportOpts.codec}, CRF ${exportOpts.crf})...`
    );
    try {
      const res = await apiJson<{
        file: { name: string; format: string; sizeMb: number; url: string };
      }>(`/api/projects/${encodeURIComponent(selectedId)}/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(exportOpts),
      });
      setStatusMsg(
        `Export selesai: ${res.file.name} (${res.file.sizeMb} MB) siap diunduh.`
      );
      await loadDetail(selectedId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setFastExporting(false);
    }
  };

  const handleOpenFolder = async () => {
    if (!selectedId) return;
    await apiJson(
      `/api/projects/${encodeURIComponent(selectedId)}/open-folder`,
      { method: "POST" }
    );
  };

  const handleOpenStudio = async () => {
    if (!selectedId) return;
    setStatusMsg("Membuka Remotion Studio di jendela baru...");
    await apiJson(
      `/api/projects/${encodeURIComponent(selectedId)}/open-studio`,
      { method: "POST" }
    );
  };

  const handleDelete = async (id: string) => {
    if (
      !window.confirm(`Hapus proyek "${id}" beserta seluruh file outputnya?`)
    ) {
      return;
    }
    await apiJson(`/api/projects/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    setSelectedId(null);
    await onRefresh();
  };

  const handleTogglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      const hasCustomRange =
        clipDur > 0 &&
        (Math.abs(previewRange.start) > 0.05 ||
          Math.abs(previewRange.end - clipDur) > 0.05);
      if (
        hasCustomRange &&
        (currentTimeSec < previewRange.start - 0.1 ||
          currentTimeSec >= previewRange.end - 0.15)
      ) {
        handleSeek(previewRange.start);
        setTimeout(() => {
          void videoRef.current?.play();
        }, 60);
        return;
      }
      void v.play();
    } else {
      v.pause();
    }
  };

  const handleInlineGraphicsChange = (nextGraphics: GraphicOverlay[]) => {
    if (!draftTimeline) return;
    const next = { ...draftTimeline, graphics: nextGraphics };
    setDraftTimeline(next);
    setEdlText(JSON.stringify(next, null, 2));
    setSubDirty(true);
  };

  const releaseActiveVideoLock = () => {
    const v = videoRef.current;
    if (v) {
      v.pause();
      v.removeAttribute("src");
      v.load();
    }
    setIsVideoPlaying(false);
  };

  const handleApplyInlineTrim = async (
    startSec: number,
    endSec: number,
    renderAfter: boolean
  ) => {
    if (!selectedId) return;
    releaseActiveVideoLock(); // Free Windows file handle on roughcut.mp4 / final.mp4 immediately!
    setTrimming(true);
    setErrorMsg(null);
    setStatusMsg(
      renderAfter
        ? "Memotong durasi langsung dari video final (tanpa render ulang penuh)..."
        : "Memotong durasi video & menyinkronkan subtitle/grafis..."
    );
    try {
      const res = await apiJson<{
        timeline: TimelineEDL;
        job?: JobState | null;
        fastTrimmed?: boolean;
      }>(`/api/projects/${encodeURIComponent(selectedId)}/trim-duration`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startSec,
          endSec,
          renderAfter,
          brandId: overrideBrandId,
          exportOptions: exportOpts,
        }),
      });
      setDraftTimeline(res.timeline);
      setEdlText(JSON.stringify(res.timeline, null, 2));
      setSubDirty(false);
      setSubUndoStack([]);
      setSubRedoStack([]);
      setCurrentTimeSec(0);
      if (res.job) {
        onStartJob(res.job);
      } else if (res.fastTrimmed) {
        setPlayerMode("final");
        setStatusMsg(
          `Durasi dipotong langsung dari video final (${res.timeline.durationSec.toFixed(1)}s) tanpa merender ulang keseluruhan video!`
        );
      } else {
        setPlayerMode("live");
        setStatusMsg(
          `Durasi berhasil dipotong menjadi ${res.timeline.durationSec.toFixed(1)}s! Klik 'Render Ulang' untuk menyimpan ke MP4 final.`
        );
      }
      await loadDetail(selectedId);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setTrimming(false);
    }
  };

  const handleAdjustMasterWindow = async (
    startSec: number,
    endSec: number,
    renderAfter: boolean
  ) => {
    if (!selectedId) return;
    releaseActiveVideoLock(); // Free Windows file handle on roughcut.mp4 / final.mp4 immediately!
    setTrimming(true);
    setErrorMsg(null);
    setStatusMsg("Memproses tambahan durasi (Mode Delta-Only — video lama dipertahankan)...");
    try {
      const res = await apiJson<{ job: JobState }>(
        `/api/projects/${encodeURIComponent(selectedId)}/adjust-source-window`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            startSec,
            endSec,
            renderAfter,
            brandId: overrideBrandId,
            exportOptions: exportOpts,
          }),
        }
      );
      onStartJob(res.job);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setTrimming(false);
    }
  };

  // Resolve active brand, scene, cameraShot, and caption chunk for LIVE preview overlay
  const activeBrand =
    brands.find((b) => b.id === overrideBrandId) ??
    brands.find((b) => b.id === draftTimeline?.brandId) ??
    brands[0];

  const activeScene = draftTimeline?.scenes.find(
    (s) => currentTimeSec >= s.startSec && currentTimeSec < s.endSec
  );
  const activeShot = draftTimeline?.cameraShots?.find(
    (sh) => currentTimeSec >= sh.startSec && currentTimeSec < sh.endSec
  );
  const activeCaption = draftTimeline?.captions.find(
    (c) => currentTimeSec >= c.startSec && currentTimeSec <= c.endSec
  );

  const isLive =
    isRangeExtended || (playerMode === "live" && Boolean(detail?.roughCutUrl));
  const isLiveSplit = isLive && activeScene?.layout === "editorial-split";

  const liveFocusX =
    activeShot?.focusX ??
    activeScene?.focusX ??
    draftTimeline?.source.faceCenterX ??
    0.5;
  const liveFocusY =
    activeShot?.focusY ??
    activeScene?.focusY ??
    draftTimeline?.source.faceCenterY ??
    0.36;

  // Phone frame is 280x498 (~0.259 scale of 1080x1920)
  const previewPosX = computeLiveObjectPosX(
    liveFocusX,
    draftTimeline?.source.sourceAspect ?? "9:16",
    isLiveSplit ? 252 : 280,
    isLiveSplit ? 142 : 498
  );

  const displayFontCss = activeBrand
    ? `"${activeBrand.typography.displayFont}", system-ui, sans-serif`
    : "var(--font-sans)";
  const serifFontCss = activeBrand
    ? `"${activeBrand.typography.serifFont}", Georgia, serif`
    : "var(--font-serif)";

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{bi("Proyek & Hasil Video", "Projects & Rendered Videos")}</h1>
          <p className="page-subtitle">
            {bi(
              "Putar hasil render MP4, edit subtitle manual dengan Live Preview real-time, ganti tema Brand Kit, lalu render ulang.",
              "Play rendered MP4s, edit subtitles manually with real-time Live Preview, switch Brand Kit themes, and re-render."
            )}
          </p>
        </div>
        <button className="btn" onClick={() => void onRefresh()}>
          <RefreshCw size={15} />
          {t("refresh")}
        </button>
      </div>

      {projects.length === 0 ? (
        <div className="card" style={{ textAlign: "center", padding: 48 }}>
          <div style={{ fontWeight: 700, fontSize: 16 }}>
            {bi("Belum ada proyek", "No projects yet")}
          </div>
          <div style={{ color: "var(--muted)", fontSize: 13.5, marginTop: 6 }}>
            {bi(
              "Masuk ke menu Edit Video Baru untuk memproses video pertama atau jalankan Tes Demo Offline.",
              "Open New Video Edit to process your first video or run the Offline Demo."
            )}
          </div>
        </div>
      ) : (
        <div className="projects-layout">
          {/* Project List (multi-video folders rendered as compact collapsible dropdowns!) */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {projectGroups.map((group) => {
              if (group.items.length === 1) {
                const p = group.items[0];
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`brand-card ${selectedId === p.id ? "selected" : ""}`}
                    onClick={() => {
                      setStatusMsg(null);
                      setErrorMsg(null);
                      setSelectedId(p.id);
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <span
                        style={{
                          fontWeight: 700,
                          fontSize: 13.5,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {p.displayTitle || p.id}
                      </span>
                      <span className={`badge ${p.hasFinalMp4 ? "ok" : "warn"}`}>
                        {p.hasFinalMp4 ? "MP4" : "DRAFT"}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: "var(--muted)" }}>
                      {p.brandId} • {p.durationSec.toFixed(1)}s • {p.graphicsCount}{" "}
                      grafis
                    </div>
                  </button>
                );
              }

              const hasSelectedChild = group.items.some((it) => it.id === selectedId);
              const isOpen = Boolean(expandedFolders[group.folderId]);
              const readyCount = group.items.filter((it) => it.hasFinalMp4).length;

              return (
                <div
                  key={group.folderId}
                  style={{
                    borderRadius: 12,
                    border: `1px solid ${hasSelectedChild ? "var(--accent)" : "var(--border)"}`,
                    background: hasSelectedChild
                      ? "rgba(217, 107, 56, 0.06)"
                      : "var(--panel)",
                    overflow: "hidden",
                  }}
                >
                  {/* Collapsible Folder Dropdown Header */}
                  <button
                    type="button"
                    onClick={() => toggleFolder(group.folderId)}
                    style={{
                      width: "100%",
                      padding: "11px 12px",
                      background: "transparent",
                      border: "none",
                      color: "var(--text)",
                      cursor: "pointer",
                      textAlign: "left",
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 6,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          minWidth: 0,
                          flex: 1,
                        }}
                      >
                        {isOpen ? (
                          <ChevronDown size={14} color="var(--accent-ink)" style={{ flexShrink: 0 }} />
                        ) : (
                          <ChevronRight size={14} color="var(--muted)" style={{ flexShrink: 0 }} />
                        )}
                        <FolderOpen size={13} color="var(--accent-ink)" style={{ flexShrink: 0 }} />
                        <span
                          style={{
                            fontWeight: 800,
                            fontSize: 13,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                          title={group.folderId}
                        >
                          {group.folderId}
                        </span>
                      </div>
                      <span className="badge ok" style={{ flexShrink: 0 }}>
                        {group.items.length} {bi("Video", "Videos")}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: "var(--muted)",
                        paddingLeft: 20,
                      }}
                    >
                      {readyCount}/{group.items.length} {bi("siap MP4 • klik untuk", "MP4 ready • click to")}{" "}
                      {isOpen ? bi("tutup", "collapse") : bi("lihat daftar", "expand")}
                    </div>
                  </button>

                  {/* Compact Child Video Items inside Dropdown */}
                  {isOpen && (
                    <div
                      style={{
                        borderTop: "1px solid var(--border)",
                        padding: "6px",
                        display: "flex",
                        flexDirection: "column",
                        gap: 4,
                        background: "var(--track-bg)",
                      }}
                    >
                      {group.items.map((p, idx) => {
                        const active = selectedId === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setStatusMsg(null);
                              setErrorMsg(null);
                              setSelectedId(p.id);
                            }}
                            style={{
                              width: "100%",
                              padding: "7px 9px",
                              borderRadius: 8,
                              border: `1px solid ${active ? "var(--accent)" : "transparent"}`,
                              background: active
                                ? "rgba(217, 107, 56, 0.16)"
                                : "rgba(255, 255, 255, 0.02)",
                              color: "var(--text)",
                              cursor: "pointer",
                              textAlign: "left",
                              display: "flex",
                              flexDirection: "column",
                              gap: 2,
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 6,
                              }}
                            >
                              <span
                                style={{
                                  fontWeight: active ? 800 : 600,
                                  fontSize: 12.2,
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                  flex: 1,
                                }}
                                title={p.displayTitle || p.id}
                              >
                                <span style={{ color: "var(--accent-ink)", marginRight: 5 }}>
                                  {String(idx + 1).padStart(2, "0")}
                                </span>
                                {p.displayTitle || p.id}
                              </span>
                              <span
                                className={`badge ${p.hasFinalMp4 ? "ok" : "warn"}`}
                                style={{ fontSize: 9.5, padding: "1px 5px" }}
                              >
                                {p.hasFinalMp4 ? "MP4" : "DRAFT"}
                              </span>
                            </div>
                            <div
                              style={{
                                fontSize: 10.5,
                                color: "var(--muted)",
                                paddingLeft: 19,
                              }}
                            >
                              {p.durationSec.toFixed(1)}s • {p.graphicsCount} grafis •{" "}
                              {p.brandId}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Detail Studio */}
          {detail && (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <div
                className="card"
                style={{
                  display: "flex",
                  gap: 24,
                  alignItems: "flex-start",
                  flexWrap: "wrap",
                }}
              >
                {/* 9:16 Phone Preview + Mode Switcher */}
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                    <button
                      type="button"
                      className={`preview-pill ${playerMode === "final" ? "active" : ""}`}
                      disabled={!detail.finalUrl}
                      onClick={() => setPlayerMode("final")}
                    >
                      <Film size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
                      Final MP4
                    </button>
                    <button
                      type="button"
                      className={`preview-pill ${playerMode === "live" ? "active" : ""}`}
                      disabled={!detail.roughCutUrl}
                      onClick={() => setPlayerMode("live")}
                      title="Putar video bersih dengan subtitle hasil edit secara real-time"
                    >
                      <Eye size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
                      Live Subtitle
                    </button>
                  </div>

                  <div
                    className="phone-frame"
                    style={{
                      position: "relative",
                      width:
                        draftTimeline && draftTimeline.width > draftTimeline.height
                          ? 420
                          : draftTimeline && draftTimeline.width === draftTimeline.height
                            ? 310
                            : 280,
                      aspectRatio: draftTimeline
                        ? `${draftTimeline.width} / ${draftTimeline.height}`
                        : "9 / 16",
                      backgroundColor:
                        isLiveSplit && activeBrand
                          ? activeBrand.colors.canvasBg
                          : "#000",
                    }}
                  >
                    {liveVideoSrc && isActive ? (
                      <>
                        <video
                          ref={videoRef}
                          key={liveVideoSrc}
                          src={liveVideoSrc}
                          preload="metadata"
                          controls
                          playsInline
                          onPlay={() => setIsVideoPlaying(true)}
                          onPause={() => {
                            setIsVideoPlaying(false);
                            if (
                              videoRef.current &&
                              pendingSeekVideoTimeRef.current === null
                            ) {
                              const rawT = videoRef.current.currentTime;
                              setCurrentTimeSec(
                                isPlayheadInMasterWing ? rawT - masterOffset : rawT
                              );
                            }
                          }}
                          onEnded={() => setIsVideoPlaying(false)}
                          onSeeked={() => {
                            if (
                              videoRef.current &&
                              pendingSeekVideoTimeRef.current === null
                            ) {
                              const rawT = videoRef.current.currentTime;
                              setCurrentTimeSec(
                                isPlayheadInMasterWing ? rawT - masterOffset : rawT
                              );
                            }
                          }}
                          onLoadedMetadata={() => {
                            lastSrcRef.current = liveVideoSrc;
                            if (!videoRef.current) return;
                            const v = videoRef.current;
                            if (pendingSeekVideoTimeRef.current !== null) {
                              const target = Math.max(
                                0,
                                Math.min(
                                  v.duration || Infinity,
                                  pendingSeekVideoTimeRef.current
                                )
                              );
                              v.currentTime = target;
                              pendingSeekVideoTimeRef.current = null;
                              return;
                            }
                            if (isPlayheadInMasterWing) {
                              const target = Math.max(
                                0,
                                Math.min(
                                  v.duration || Infinity,
                                  masterOffset + currentTimeSec
                                )
                              );
                              v.currentTime = target;
                              return;
                            }
                            if (
                              lastSavedTimeRef.current > 0 &&
                              lastSavedTimeRef.current <
                                (v.duration || Infinity)
                            ) {
                              v.currentTime = lastSavedTimeRef.current;
                              setCurrentTimeSec(lastSavedTimeRef.current);
                            }
                          }}
                          style={
                            isLive
                              ? isLiveSplit
                                ? {
                                    position: "absolute",
                                    left: 14,
                                    top: 238,
                                    width: 252,
                                    height: 142,
                                    borderRadius: activeBrand
                                      ? Math.round(
                                          activeBrand.frameStyle.cornerRadius * 0.55
                                        )
                                      : 10,
                                    objectFit: "cover",
                                    objectPosition: `${previewPosX}% ${Math.round(liveFocusY * 100)}%`,
                                  }
                                : {
                                    width: "100%",
                                    height: "100%",
                                    objectFit: "cover",
                                    objectPosition: `${previewPosX}% ${Math.round(liveFocusY * 100)}%`,
                                  }
                              : undefined
                          }
                        />

                        {/* Live Badge + Real-time Subtitle Overlay in Live Mode */}
                        {isLive && (
                          <div
                            style={{
                              position: "absolute",
                              top: 10,
                              right: 10,
                              padding: "2px 7px",
                              borderRadius: 99,
                              background: isRangeExtended
                                ? "rgba(16, 185, 129, 0.92)"
                                : isRangeTrimmed
                                  ? "rgba(234, 88, 12, 0.92)"
                                  : "rgba(217, 107, 56, 0.9)",
                              color: "#fff",
                              fontSize: 9.5,
                              fontWeight: 800,
                              letterSpacing: "0.05em",
                              pointerEvents: "none",
                            }}
                          >
                            {isRangeExtended
                              ? currentTimeSec < 0 || currentTimeSec > clipDur
                                ? `PREVIEW +TAMBAH (${Math.floor((masterOffset + currentTimeSec) / 60)}:${String(Math.floor(Math.max(0, masterOffset + currentTimeSec) % 60)).padStart(2, "0")})`
                                : "LIVE PREVIEW DURASI BARU"
                              : isRangeTrimmed
                                ? "PREVIEW POTONG DURASI"
                                : "LIVE SUBTITLE"}
                          </div>
                        )}

                        {isLive && activeCaption && activeBrand && (
                          <div
                            onPointerDown={handleStartCaptionYDrag}
                            onDoubleClick={() => {
                              if (!draftTimeline) return;
                              const updated = { ...draftTimeline, captionOffsetY: 0 };
                              setDraftTimeline(updated);
                              setEdlText(JSON.stringify(updated, null, 2));
                              setSubDirty(true);
                            }}
                            title="Tarik ke atas/bawah untuk menggeser posisi vertikal subtitle (double-click untuk reset)"
                            style={{
                              position: "absolute",
                              left: 14,
                              right: 14,
                              ...(isLiveSplit &&
                              draftTimeline?.source.sourceAspect === "16:9"
                                ? { top: 392 }
                                : { bottom: 98 }),
                              transform: `translateY(${Math.round(((draftTimeline?.captionOffsetY ?? 0) * 498) / 1920)}px)`,
                              textAlign: "center",
                              lineHeight: 1.15,
                              pointerEvents: "auto",
                              cursor: draggingCaptionY ? "grabbing" : "ns-resize",
                              userSelect: "none",
                              touchAction: "none",
                              padding: "4px 6px",
                              borderRadius: 8,
                              border: draggingCaptionY
                                ? "1px dashed #e67e45"
                                : "1px dashed transparent",
                              background: draggingCaptionY
                                ? "rgba(217, 107, 56, 0.14)"
                                : "transparent",
                            }}
                          >
                            <span data-no-translate="true">
                            {activeCaption.words.map((w, idx) => {
                              const isSpoken = currentTimeSec >= w.startSec - 0.03;
                              const isSerif = w.style === "serif";
                              const isAccent = w.style === "accent";
                              const onCanvas =
                                isLiveSplit &&
                                draftTimeline?.source.sourceAspect === "16:9";
                              const color = onCanvas
                                ? isAccent
                                  ? activeBrand.colors.accent
                                  : activeBrand.colors.textPrimary
                                : isAccent
                                  ? activeBrand.colors.captionHighlight
                                  : activeBrand.colors.captionText;
                              const basePx = Math.round(
                                16.5 * activeBrand.typography.captionScale
                              );

                              return (
                                <span
                                  key={`${activeCaption.id}-live-${idx}`}
                                  style={{
                                    display: "inline-block",
                                    marginRight: 4,
                                    fontFamily: isSerif
                                      ? serifFontCss
                                      : displayFontCss,
                                    fontStyle: isSerif ? "italic" : "normal",
                                    fontWeight: isSerif
                                      ? 700
                                      : isAccent
                                        ? 900
                                        : 800,
                                    fontSize: isSerif
                                      ? Math.round(basePx * 1.15)
                                      : isAccent
                                        ? Math.round(basePx * 1.07)
                                        : basePx,
                                    color,
                                    opacity: isSpoken
                                      ? 1
                                      : onCanvas
                                        ? 0.45
                                        : 0.72,
                                    WebkitTextStroke: onCanvas
                                      ? "0px transparent"
                                      : "2px rgba(10, 12, 16, 0.92)",
                                    paintOrder: "stroke fill",
                                    textShadow: onCanvas
                                      ? "none"
                                      : "0 2px 6px rgba(0,0,0,0.8)",
                                  }}
                                >
                                  {w.text}
                                </span>
                              );
                            })}
                            </span>
                          </div>
                        )}
                      </>
                    ) : (
                      <div
                        style={{
                          height: "100%",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          padding: 20,
                          textAlign: "center",
                          color: "var(--muted)",
                          fontSize: 13,
                        }}
                      >
                        Draft timeline belum dirender menjadi MP4.
                      </div>
                    )}
                  </div>
                </div>

                {/* Controls & QA Stills */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                      marginBottom: 14,
                    }}
                  >
                    <div>
                      <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>
                        {detail.displayTitle || detail.id}
                      </h2>
                      {detail.folderId && detail.outputFileName && (
                        <div
                          style={{
                            fontSize: 11.5,
                            color: "var(--accent-ink)",
                            marginTop: 2,
                          }}
                        >
                          📁 {detail.folderId}/{detail.outputFileName}
                        </div>
                      )}
                      <div
                        style={{
                          fontSize: 12.5,
                          color: "var(--muted)",
                          marginTop: 3,
                        }}
                      >
                        {draftTimeline
                          ? `${draftTimeline.durationSec.toFixed(1)}s • ${draftTimeline.scenes.length} scene • ${draftTimeline.graphics.length} motion graphics • ${draftTimeline.captions.length} baris subtitle`
                          : "Timeline tidak tersedia"}
                      </div>
                    </div>
                    <button
                      className="btn btn-danger btn-sm"
                      onClick={() => void handleDelete(detail.id)}
                    >
                      <Trash2 size={14} /> {t("delete")}
                    </button>
                  </div>

                  {/* Quick Brand Switcher + Re-render */}
                  <div
                    style={{
                      display: "flex",
                      gap: 10,
                      alignItems: "center",
                      flexWrap: "wrap",
                      marginBottom: 14,
                    }}
                  >
                    <select
                      className="select"
                      style={{ width: 210 }}
                      value={overrideBrandId}
                      onChange={(e) => setOverrideBrandId(e.target.value)}
                    >
                      {brands.map((b) => (
                        <option key={b.id} value={b.id}>
                          Tema: {b.name}
                        </option>
                      ))}
                    </select>

                    <button
                      className="btn btn-primary"
                      disabled={activeJob?.status === "running"}
                      onClick={() => void handleRerender()}
                    >
                      <RefreshCw size={15} />
                      {bi("Render Ulang", "Re-render")} ({exportOpts.format.toUpperCase()})
                    </button>

                    {onOpenInEditor && (
                      <button
                        className="btn"
                        onClick={async () => {
                          // Auto-save any unsaved live subtitle changes before jumping into Timeline Editor
                          if (subDirty) {
                            await handleSaveSubtitles();
                          }
                          onOpenInEditor(detail.id);
                        }}
                        title={bi(
                          "Buka di Timeline Editor multi-track real-time (otomatis menyimpan perubahan subtitle)",
                          "Open in real-time multi-track Timeline Editor (auto-saves pending subtitle edits)"
                        )}
                      >
                        <Sliders size={15} />
                        Timeline Editor
                      </button>
                    )}

                    <button
                      className="btn"
                      onClick={() => void handleOpenFolder()}
                    >
                      <FolderOpen size={15} />
                      {t("openFolder")}
                    </button>

                    <button
                      className="btn"
                      onClick={() => void handleOpenStudio()}
                    >
                      <ExternalLink size={15} />
                      Remotion Studio
                    </button>
                  </div>

                  {activeJob &&
                    activeJob.projectId === detail.id &&
                    activeJob.status === "running" && (
                      <div style={{ marginBottom: 14 }}>
                        <div
                          style={{
                            fontSize: 12,
                            color: "var(--accent-ink)",
                            marginBottom: 5,
                          }}
                        >
                          {activeJob.stage} ({activeJob.progress}%)
                        </div>
                        <div className="progress-track">
                          <div
                            className="progress-fill"
                            style={{ width: `${activeJob.progress}%` }}
                          />
                        </div>
                      </div>
                    )}

                  {statusMsg && (
                    <div
                      style={{
                        marginBottom: 12,
                        padding: "8px 12px",
                        borderRadius: 8,
                        background: "var(--success-soft)",
                        color: "var(--success-ink)",
                        fontSize: 12.5,
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <Check size={14} /> {statusMsg}
                    </div>
                  )}

                  {errorMsg && (
                    <div
                      style={{
                        marginBottom: 12,
                        padding: "8px 12px",
                        borderRadius: 8,
                        background: "var(--danger-soft)",
                        color: "var(--danger-ink)",
                        fontSize: 12.5,
                      }}
                    >
                      {errorMsg}
                    </div>
                  )}

                  {/* Exported Files Download Bar */}
                  {detail.exportedFiles && detail.exportedFiles.length > 0 && (
                    <div style={{ marginBottom: 14 }}>
                      <div
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          color: "var(--muted)",
                          marginBottom: 6,
                        }}
                      >
                        FILE HASIL EXPORT
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {detail.exportedFiles.map((ef) => (
                          <a
                            key={ef.name}
                            href={ef.url}
                            download={`${detail.id}.${ef.format}`}
                            className="btn btn-sm"
                            style={{ textDecoration: "none" }}
                          >
                            <Download size={13} />
                            {ef.name} ({ef.sizeMb} MB)
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* QA Keyframe Strip (rendered only while tab is active to save decoded image RAM) */}
                  {isActive && detail.qaStills.length > 0 && (
                    <div>
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color: "var(--muted)",
                          marginBottom: 8,
                        }}
                      >
                        SAMPLE QA KEYFRAMES (klik untuk perbesar)
                      </div>
                      <div className="qa-strip">
                        {detail.qaStills.map((st) => (
                          <div
                            key={st.name}
                            className="qa-thumb"
                            onClick={() => setLightboxUrl(st.url)}
                            title={st.name}
                          >
                            <img
                              src={st.url}
                              alt={st.name}
                              loading="lazy"
                              decoding="async"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* INLINE LIVE VIDEO TIMELINE & DURATION TRIMMER */}
              {draftTimeline && (
                <InlineVideoTimeline
                  timeline={draftTimeline}
                  masterSource={detail.masterSource}
                  currentTimeSec={currentTimeSec}
                  isPlaying={isVideoPlaying}
                  busy={trimming || activeJob?.status === "running"}
                  onSeek={handleSeek}
                  onTogglePlay={handleTogglePlay}
                  onPreviewRangeChange={(s, e) => setPreviewRange({ start: s, end: e })}
                  onUpdateGraphics={handleInlineGraphicsChange}
                  onApplyTrim={handleApplyInlineTrim}
                  onAdjustMasterWindow={handleAdjustMasterWindow}
                />
              )}

              {/* Tabbed Subtitle Live Editor & Raw Timeline JSON */}
              <div className="card">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    marginBottom: 14,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${editorTab === "subtitles" ? "btn-primary" : ""}`}
                      onClick={() => setEditorTab("subtitles")}
                    >
                      <Subtitles size={14} /> Editor Subtitle (Live)
                      {subDirty ? " •" : ""}
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${editorTab === "export" ? "btn-primary" : ""}`}
                      onClick={() => setEditorTab("export")}
                    >
                      <Sliders size={14} /> Format &amp; Kualitas Export ({exportOpts.format.toUpperCase()})
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${editorTab === "json" ? "btn-primary" : ""}`}
                      onClick={() => setEditorTab("json")}
                    >
                      <Code2 size={14} /> Timeline JSON
                    </button>
                  </div>

                  {editorTab === "json" && (
                    <button
                      className="btn btn-sm"
                      onClick={() => void handleSaveTimelineJson()}
                    >
                      <Save size={14} /> Simpan Perubahan EDL
                    </button>
                  )}
                </div>

                {editorTab === "subtitles" && draftTimeline ? (
                  <SubtitleEditor
                    captions={draftTimeline.captions}
                    currentTimeSec={currentTimeSec}
                    durationSec={draftTimeline.durationSec}
                    isPlaying={isVideoPlaying}
                    isActive={isActive && editorTab === "subtitles"}
                    canUndo={subUndoStack.length > 0}
                    canRedo={subRedoStack.length > 0}
                    dirty={subDirty}
                    saving={savingSub}
                    onChange={handleCaptionsChange}
                    onUndo={handleUndoCaptions}
                    onRedo={handleRedoCaptions}
                    onSeek={handleSeek}
                    onSave={() => void handleSaveSubtitles()}
                  />
                ) : editorTab === "export" ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    <ExportSettingsPanel
                      value={exportOpts}
                      onChange={setExportOpts}
                    />
                    <div
                      style={{
                        display: "flex",
                        gap: 10,
                        flexWrap: "wrap",
                        paddingTop: 8,
                        borderTop: "1px solid var(--border)",
                      }}
                    >
                      {detail.canFastExport && (
                        <button
                          className="btn btn-primary"
                          disabled={fastExporting || activeJob?.status === "running"}
                          onClick={() => void handleFastExport()}
                          title="Konversi langsung dari hasil render terakhir tanpa re-render Remotion (~3-10 detik)"
                        >
                          <Zap size={15} />
                          {fastExporting
                            ? "Sedang Mengekspor..."
                            : `Export Cepat ke ${exportOpts.format.toUpperCase()} (CRF ${exportOpts.crf})`}
                        </button>
                      )}
                      <button
                        className="btn"
                        disabled={activeJob?.status === "running"}
                        onClick={() => void handleRerender()}
                      >
                        <RefreshCw size={15} />
                        Render Penuh Ulang ke {exportOpts.format.toUpperCase()}
                      </button>
                    </div>
                  </div>
                ) : (
                  <textarea
                    className="textarea"
                    rows={16}
                    value={edlText}
                    onChange={(e) => setEdlText(e.target.value)}
                  />
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {lightboxUrl && (
        <div className="modal-backdrop" onClick={() => setLightboxUrl(null)}>
          <img className="modal-img" src={lightboxUrl} alt="QA Frame" />
        </div>
      )}
    </div>
  );
};
