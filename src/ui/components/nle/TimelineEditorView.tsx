import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PlayerRef } from "@remotion/player";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Film,
  Layers,
  Magnet,
  Minus,
  Pause,
  Play,
  Plus,
  Redo2,
  RefreshCw,
  Save,
  Scissors,
  SkipBack,
  SkipForward,
  Subtitles,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useI18n } from "../../i18n";
import {
  apiJson,
  type BrandKit,
  type CaptionChunk,
  type GraphicOverlay,
  type JobState,
  type LicenseStatus,
  type ProjectDetail,
  type ProjectSummary,
  type SceneSegment,
  type SfxType,
  type TimelineEDL,
} from "../../types";
import { ClipInspector, type NleSelection } from "./ClipInspector";
import { LiveCompositionMonitor } from "./LiveCompositionMonitor";
import { packTimelineLanes } from "./timelineLanes";

type TrackKind = "graphic" | "caption" | "scene" | "sfx";

const TRACK_ROW_HEIGHT: Record<TrackKind, number> = {
  graphic: 52,
  caption: 46,
  scene: 48,
  sfx: 34,
};

function fmtTimecode(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  return `${String(mins).padStart(2, "0")}:${rem.toFixed(2).padStart(5, "0")}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function graphicLabel(g: GraphicOverlay): string {
  switch (g.type) {
    case "keyword-callout":
      return g.primaryText || g.accentWord || "Keyword";
    case "process-flow":
      return g.title || `${g.steps.length} Langkah`;
    case "comparison-card":
      return g.title || `${g.left.tag} vs ${g.right.tag}`;
    case "animated-metric":
      return `${g.prefix}${g.toValue}${g.suffix} ${g.eyebrow ?? ""}`.trim();
    case "floating-insight":
      return g.title;
    case "chapter-pill":
      return `${g.number} ${g.label}`;
    case "chat-sequence":
      return g.header || g.messages[0]?.text || "Chat Sequence";
    case "cta-prompt":
      return `CTA: ${g.keyword}`;
  }
}

function makeDefaultGraphic(
  type: GraphicOverlay["type"],
  startSec: number,
  maxDur: number
): GraphicOverlay {
  const id = `g-${Date.now().toString(36).slice(-4)}`;
  const start = round2(Math.max(0, Math.min(maxDur - 0.8, startSec)));
  const end = round2(Math.min(maxDur, start + 3.5));

  switch (type) {
    case "keyword-callout":
      return {
        id,
        type: "keyword-callout",
        startSec: start,
        endSec: end,
        position: "top",
        eyebrow: "POIN PENTING",
        primaryText: "FOKUS PADA",
        serifWord: "kualitas",
        accentWord: "UTAMA",
        treatment: "mask-rise",
        sfx: "air_whoosh",
      };
    case "process-flow":
      return {
        id,
        type: "process-flow",
        startSec: start,
        endSec: round2(Math.min(maxDur, start + 5)),
        position: "top",
        title: "LANGKAH KERJA",
        steps: [
          { label: "Langkah Pertama", icon: "Sparkles" },
          { label: "Langkah Kedua", icon: "Check" },
          { label: "Hasil Akhir", icon: "TrendingUp" },
        ],
        sfx: "mech_tick",
      };
    case "comparison-card":
      return {
        id,
        type: "comparison-card",
        startSec: start,
        endSec: round2(Math.min(maxDur, start + 4.5)),
        position: "top",
        title: "PERBANDINGAN",
        left: { tag: "BIASA", value: "Cara lama" },
        right: { tag: "EFEKTIF", value: "Cara baru" },
        sfx: "soft_pop",
      };
    case "animated-metric":
      return {
        id,
        type: "animated-metric",
        startSec: start,
        endSec: end,
        position: "upper-mid",
        eyebrow: "STATISTIK",
        prefix: "",
        fromValue: 0,
        toValue: 100,
        suffix: "%",
        decimals: 0,
        label: "Peningkatan performa",
        sfx: "counter_click",
      };
    case "chapter-pill":
      return {
        id,
        type: "chapter-pill",
        startSec: start,
        endSec: round2(Math.min(maxDur, start + 2.8)),
        number: "01",
        label: "Bagian Baru",
        sfx: "chapter_chime",
      };
    case "chat-sequence":
      return {
        id,
        type: "chat-sequence",
        startSec: start,
        endSec: round2(Math.min(maxDur, start + 4.8)),
        position: "top",
        header: "CONTOH OBROLAN",
        messages: [
          { sender: "in", text: "Berapa harganya kak?", time: "10.01" },
          { sender: "out", text: "Ada paket hemat siap kirim!", time: "10.02" },
        ],
        statusBadge: "RESPONS CEPAT",
        sfx: "soft_pop",
      };
    case "cta-prompt":
      return {
        id,
        type: "cta-prompt",
        startSec: start,
        endSec: round2(Math.min(maxDur, start + 3.6)),
        position: "top",
        keyword: "TEMPLATE",
        actionLabel: "Komen di bawah • Link via DM",
        sfx: "soft_pop",
      };
    case "floating-insight":
    default:
      return {
        id,
        type: "floating-insight",
        startSec: start,
        endSec: end,
        position: "upper-mid",
        icon: "Lightbulb",
        eyebrow: "INSIGHT",
        title: "Poin Utama",
        subtitle: "Penjelasan singkat yang jelas",
        sfx: "soft_pop",
      };
  }
}

type DragState =
  | {
      mode: "scrub";
      trackRectLeft: number;
    }
  | {
      mode: "resize-preview";
      startClientY: number;
      origHeight: number;
    }
  | {
      mode: "minimap";
      barRectLeft: number;
      barWidth: number;
      thumbGrabOffsetPx: number;
      thumbWidthPx: number;
    }
  | {
      mode: "move" | "trim-start" | "trim-end";
      kind: "scene" | "graphic" | "caption" | "sfx";
      id: string;
      startClientX: number;
      startClientY: number;
      origLane: number;
      origStart: number;
      origEnd: number;
      snapshot: TimelineEDL;
      hasMoved: boolean;
    };

export const TimelineEditorView: React.FC<{
  projects: ProjectSummary[];
  brands: BrandKit[];
  licenseStatus?: LicenseStatus | null;
  initialProjectId: string | null;
  activeJob: JobState | null;
  isActive: boolean;
  onStartJob: (job: JobState) => void;
  onRefresh: () => Promise<void>;
}> = ({
  projects,
  brands,
  licenseStatus,
  initialProjectId,
  activeJob,
  isActive,
  onStartJob,
  onRefresh,
}) => {
  const { bi, t } = useI18n();
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    initialProjectId ?? projects[0]?.id ?? null
  );
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [timeline, setTimeline] = useState<TimelineEDL | null>(null);
  const [undoStack, setUndoStack] = useState<TimelineEDL[]>([]);
  const [redoStack, setRedoStack] = useState<TimelineEDL[]>([]);
  const [dirty, setDirty] = useState(false);

  const [selection, setSelection] = useState<NleSelection>(null);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [sfxPreviewEnabled, setSfxPreviewEnabled] = useState(true);
  const [autoFollowPlayhead, setAutoFollowPlayhead] = useState(true);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [snapGuideSec, setSnapGuideSec] = useState<number | null>(null);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [pxPerSec, setPxPerSec] = useState(88);
  const [manualLanes, setManualLanes] = useState<Record<TrackKind, number>>({
    graphic: 1,
    caption: 1,
    scene: 1,
    sfx: 1,
  });
  const [pinnedLanes, setPinnedLanes] = useState<Record<string, number>>({});
  const [previewHeightPx, setPreviewHeightPx] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem("nle_preview_height_px"));
      if (Number.isFinite(saved) && saved >= 320 && saved <= 880) return saved;
    } catch {
      // ignore storage errors
    }
    return 490;
  });
  const [resizingPreview, setResizingPreview] = useState(false);
  const [scrollLeftPx, setScrollLeftPx] = useState(0);
  const [viewportWidthPx, setViewportWidthPx] = useState(900);
  const [dragReadout, setDragReadout] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);

  const playerRef = useRef<PlayerRef | null>(null);
  const lastPointerDraggedRef = useRef(false);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  const minimapBarRef = useRef<HTMLDivElement | null>(null);
  const lanesRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const lastSavedFrameRef = useRef<number>(0);
  const lastPlaybackTimeRef = useRef<number>(0);
  const auditionAudioRef = useRef<HTMLAudioElement | null>(null);

  // Sync only when explicitly opened from another tab with a specific project
  useEffect(() => {
    if (initialProjectId) setSelectedProjectId(initialProjectId);
  }, [initialProjectId]);

  // Fallback to first project only when none selected or previous was deleted
  useEffect(() => {
    if (projects.length === 0) return;
    if (!selectedProjectId || !projects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, selectedProjectId]);

  const loadProject = useCallback(async (id: string, preservePlayhead = false) => {
    try {
      const data = await apiJson<ProjectDetail>(
        `/api/projects/${encodeURIComponent(id)}`
      );
      setDetail(data);
      setTimeline(data.timeline);
      setUndoStack([]);
      setRedoStack([]);
      setDirty(false);
      setSelection(null);
      if (!preservePlayhead) {
        setCurrentTimeSec(0);
        lastSavedFrameRef.current = 0;
        lastPlaybackTimeRef.current = 0;
      } else if (data.timeline) {
        const fps = data.timeline.fps || 30;
        const maxDur = data.timeline.durationSec;
        const clampedSec = Math.max(0, Math.min(maxDur, lastPlaybackTimeRef.current));
        setCurrentTimeSec(clampedSec);
        lastPlaybackTimeRef.current = clampedSec;
        lastSavedFrameRef.current = Math.max(
          0,
          Math.min(Math.round(maxDur * fps) - 1, Math.round(clampedSec * fps))
        );
      }
      setStatusMsg(null);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    if (selectedProjectId) void loadProject(selectedProjectId, false);
    else {
      setDetail(null);
      setTimeline(null);
    }
  }, [selectedProjectId, loadProject]);

  // Always reload latest saved timeline.json from disk when returning to Timeline Editor
  // (so subtitle / trim / extend edits saved in Projects & Results appear immediately!)
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => {
    if (isActive && selectedProjectId && !dirtyRef.current) {
      void loadProject(selectedProjectId, true);
    }
  }, [isActive, selectedProjectId, loadProject]);

  // Audition SFX cleanly (only 1 active audio, released when leaving tab)
  const playSfxAudition = useCallback(
    (type: SfxType) => {
      if (!isActive || type === "none") return;
      if (auditionAudioRef.current) {
        auditionAudioRef.current.pause();
        auditionAudioRef.current.src = "";
      }
      const audio = new Audio(
        `/api/assets/play?rel=${encodeURIComponent(`sfx/generated/${type}.wav`)}`
      );
      audio.volume = 0.45;
      auditionAudioRef.current = audio;
      void audio.play().catch(() => {});
    },
    [isActive]
  );

  // Immediately stop & release Player media decoders whenever leaving Timeline Editor or window hides
  useEffect(() => {
    const releaseMedia = () => {
      const p = playerRef.current;
      if (p) {
        lastSavedFrameRef.current = p.getCurrentFrame() || 0;
        p.pause();
      }
      if (auditionAudioRef.current) {
        auditionAudioRef.current.pause();
        auditionAudioRef.current.src = "";
        auditionAudioRef.current = null;
      }
      setIsPlaying(false);
    };

    if (!isActive) {
      releaseMedia();
      setAddMenuOpen(false);
      return;
    }

    const onVis = () => {
      if (document.hidden && playerRef.current) {
        playerRef.current.pause();
        setIsPlaying(false);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      releaseMedia();
    };
  }, [isActive]);

  // Native frameupdate handler from Remotion <Player> (zero polling, exact frame sync + live SFX preview)
  const handlePlayerFrameUpdate = useCallback(
    (frame: number) => {
      const fps = timeline?.fps || 30;
      const t = frame / fps;
      const prevT = lastPlaybackTimeRef.current;
      if (
        isPlaying &&
        sfxPreviewEnabled &&
        !muted &&
        timeline &&
        t > prevT &&
        t - prevT < 0.25
      ) {
        for (const ev of timeline.sfxEvents) {
          if (ev.type !== "none" && ev.timeSec > prevT && ev.timeSec <= t) {
            playSfxAudition(ev.type);
            break;
          }
        }
      }
      lastPlaybackTimeRef.current = t;
      lastSavedFrameRef.current = frame;
      setCurrentTimeSec(t);
    },
    [isPlaying, sfxPreviewEnabled, muted, timeline, playSfxAudition]
  );

  const commitTimeline = useCallback(
    (next: TimelineEDL, pushHistory = true) => {
      setTimeline((prev) => {
        if (prev && pushHistory) {
          setUndoStack((u) => [...u.slice(-39), prev]);
          setRedoStack([]);
        }
        return next;
      });
      setDirty(true);
    },
    []
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0 || !timeline) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, timeline]);
    setTimeline(prev);
    setDirty(true);
  }, [undoStack, timeline]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0 || !timeline) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, timeline]);
    setTimeline(next);
    setDirty(true);
  }, [redoStack, timeline]);

  const seekTo = useCallback(
    (sec: number) => {
      const fps = timeline?.fps || 30;
      const maxDur = timeline?.durationSec ?? 60;
      const clamped = Math.max(0, Math.min(maxDur, sec));
      const frame = Math.min(
        Math.max(0, Math.round(maxDur * fps) - 1),
        Math.max(0, Math.round(clamped * fps))
      );
      setCurrentTimeSec(clamped);
      lastPlaybackTimeRef.current = clamped;
      lastSavedFrameRef.current = frame;
      if (playerRef.current) {
        playerRef.current.seekTo(frame);
      }
      // If playhead jumped outside visible viewport (e.g. Skip / Arrow step), center it smoothly
      if (autoFollowPlayhead && dragRef.current?.mode !== "scrub") {
        const el = timelineScrollRef.current;
        if (el && el.clientWidth > 0) {
          const playheadX = clamped * pxPerSec;
          const viewStart = el.scrollLeft;
          const viewEnd = viewStart + el.clientWidth;
          if (playheadX < viewStart + 24 || playheadX > viewEnd - 24) {
            const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
            const nextScroll = Math.max(
              0,
              Math.min(maxScroll, playheadX - el.clientWidth / 2)
            );
            el.scrollLeft = nextScroll;
            setScrollLeftPx(el.scrollLeft);
          }
        }
      }
    },
    [timeline?.durationSec, timeline?.fps, autoFollowPlayhead, pxPerSec]
  );

  const togglePlay = useCallback(() => {
    const p = playerRef.current;
    if (!p) return;
    if (p.isPlaying()) {
      p.pause();
    } else {
      const maxFrames = Math.max(1, Math.round((timeline?.durationSec ?? 60) * (timeline?.fps || 30)));
      if (p.getCurrentFrame() >= maxFrames - 2) {
        p.seekTo(0);
      }
      p.play();
    }
  }, [timeline?.durationSec, timeline?.fps]);

  const handleSplitAtPlayhead = useCallback(() => {
    if (!timeline) return;
    const t = round2(currentTimeSec);
    const makeId = (prefix: string) =>
      `${prefix}-${Date.now().toString(36).slice(-4)}-${Math.random()
        .toString(36)
        .slice(2, 5)}`;

    const clampWords = (
      words: CaptionChunk["words"],
      segStart: number,
      segEnd: number
    ): CaptionChunk["words"] => {
      if (words.length === 0) return [];
      const span = Math.max(0.05, segEnd - segStart);
      const step = span / words.length;
      return words.map((w, i) => {
        const origInRange =
          w.startSec >= segStart - 0.05 &&
          w.endSec <= segEnd + 0.05 &&
          w.endSec > w.startSec + 0.02;
        const s = origInRange
          ? round2(Math.max(segStart, Math.min(segEnd - 0.02, w.startSec)))
          : round2(segStart + i * step);
        const e = origInRange
          ? round2(Math.max(s + 0.02, Math.min(segEnd, w.endSec)))
          : round2(segStart + (i + 1) * step);
        return { ...w, startSec: s, endSec: e };
      });
    };

    const splitCaptionChunk = (
      cap: CaptionChunk
    ): [CaptionChunk, CaptionChunk] => {
      const newId = makeId("cap");
      let leftWords: CaptionChunk["words"] = [];
      let rightWords: CaptionChunk["words"] = [];
      if (cap.words.length >= 2) {
        leftWords = cap.words.filter((w) => (w.startSec + w.endSec) / 2 < t);
        rightWords = cap.words.filter((w) => (w.startSec + w.endSec) / 2 >= t);
        if (leftWords.length === 0 || rightWords.length === 0) {
          const midIdx = Math.max(1, Math.floor(cap.words.length / 2));
          leftWords = cap.words.slice(0, midIdx);
          rightWords = cap.words.slice(midIdx);
        }
      } else if (cap.words.length === 1) {
        leftWords = [{ ...cap.words[0] }];
        rightWords = [{ ...cap.words[0] }];
      }
      const first: CaptionChunk = {
        ...cap,
        endSec: t,
        words: clampWords(leftWords, cap.startSec, t),
      };
      const second: CaptionChunk = {
        ...cap,
        id: newId,
        startSec: t,
        words: clampWords(rightWords, t, cap.endSec),
      };
      return [first, second];
    };

    const splitGraphicItem = (
      g: GraphicOverlay
    ): [GraphicOverlay, GraphicOverlay] => {
      const newId = makeId("g");
      const first: GraphicOverlay = { ...g, endSec: t };
      const second: GraphicOverlay = {
        ...structuredClone(g),
        id: newId,
        startSec: t,
      };
      return [first, second];
    };

    const splitSceneItem = (
      s: SceneSegment
    ): [SceneSegment, SceneSegment] => {
      const newId = makeId("scene");
      const first: SceneSegment = { ...s, endSec: t };
      const second: SceneSegment = {
        ...s,
        id: newId,
        startSec: t,
        layout:
          s.layout === "broll-cutaway"
            ? "broll-cutaway"
            : s.layout === "talking-head"
            ? "editorial-split"
            : "talking-head",
        sfxOnEnter: "air_whoosh" as const,
      };
      return [first, second];
    };

    // 1) If a specific clip is selected AND the playhead is inside it, split ONLY that clip
    if (selection?.kind === "caption") {
      const idx = timeline.captions.findIndex(
        (c) => c.id === selection.id && t > c.startSec + 0.08 && t < c.endSec - 0.08
      );
      if (idx >= 0) {
        const [first, second] = splitCaptionChunk(timeline.captions[idx]);
        const nextCaptions = [...timeline.captions];
        nextCaptions.splice(idx, 1, first, second);
        commitTimeline({ ...timeline, captions: nextCaptions });
        setSelection({ kind: "caption", id: second.id });
        setStatusMsg(`Subtitle dipotong di ${t.toFixed(2)}s.`);
        return;
      }
    } else if (selection?.kind === "graphic") {
      const idx = timeline.graphics.findIndex(
        (g) => g.id === selection.id && t > g.startSec + 0.15 && t < g.endSec - 0.15
      );
      if (idx >= 0) {
        const [first, second] = splitGraphicItem(timeline.graphics[idx]);
        const nextGraphics = [...timeline.graphics];
        nextGraphics.splice(idx, 1, first, second);
        commitTimeline({ ...timeline, graphics: nextGraphics });
        setSelection({ kind: "graphic", id: second.id });
        setStatusMsg(`Grafis dipotong di ${t.toFixed(2)}s.`);
        return;
      }
    } else if (selection?.kind === "scene") {
      const idx = timeline.scenes.findIndex(
        (s) => s.id === selection.id && t > s.startSec + 0.25 && t < s.endSec - 0.25
      );
      if (idx >= 0) {
        const [first, second] = splitSceneItem(timeline.scenes[idx]);
        const nextScenes = [...timeline.scenes];
        nextScenes.splice(idx, 1, first, second);
        commitTimeline({ ...timeline, scenes: nextScenes });
        setSelection({ kind: "scene", id: second.id });
        setStatusMsg(`Scene dipotong di ${t.toFixed(2)}s.`);
        return;
      }
    }

    // 2) Otherwise (no clip selected, or playhead is outside the selected clip):
    //    split ALL tracks crossing the playhead (Subtitles, Grafis, Scenes) in one Undo step
    let splitCapCount = 0;
    let splitGfxCount = 0;
    let splitSceneCount = 0;
    let nextSel: NleSelection = null;

    const nextCaptions: CaptionChunk[] = [];
    for (const c of timeline.captions) {
      if (t > c.startSec + 0.08 && t < c.endSec - 0.08) {
        const [first, second] = splitCaptionChunk(c);
        nextCaptions.push(first, second);
        splitCapCount++;
        if (!nextSel) nextSel = { kind: "caption", id: second.id };
      } else {
        nextCaptions.push(c);
      }
    }

    const nextGraphics: GraphicOverlay[] = [];
    for (const g of timeline.graphics) {
      if (t > g.startSec + 0.15 && t < g.endSec - 0.15) {
        const [first, second] = splitGraphicItem(g);
        nextGraphics.push(first, second);
        splitGfxCount++;
        if (!nextSel) nextSel = { kind: "graphic", id: second.id };
      } else {
        nextGraphics.push(g);
      }
    }

    const nextScenes: SceneSegment[] = [];
    for (const s of timeline.scenes) {
      if (t > s.startSec + 0.25 && t < s.endSec - 0.25) {
        const [first, second] = splitSceneItem(s);
        nextScenes.push(first, second);
        splitSceneCount++;
        if (!nextSel) nextSel = { kind: "scene", id: second.id };
      } else {
        nextScenes.push(s);
      }
    }

    const totalSplits = splitCapCount + splitGfxCount + splitSceneCount;
    if (totalSplits === 0) {
      setStatusMsg(
        "Geser playhead ke tengah Subtitle, Grafis, atau Scene untuk split (Ctrl+B)."
      );
      return;
    }

    commitTimeline({
      ...timeline,
      captions: nextCaptions,
      graphics: nextGraphics,
      scenes: nextScenes,
    });
    if (nextSel) setSelection(nextSel);

    const parts: string[] = [];
    if (splitCapCount > 0) parts.push(`${splitCapCount} Subtitle`);
    if (splitGfxCount > 0) parts.push(`${splitGfxCount} Grafis`);
    if (splitSceneCount > 0) parts.push(`${splitSceneCount} Scene`);
    setStatusMsg(`Dipotong di ${t.toFixed(2)}s (${parts.join(", ")}).`);
  }, [timeline, currentTimeSec, selection, commitTimeline]);

  const handleAddGraphicAtPlayhead = useCallback(
    (type: GraphicOverlay["type"]) => {
      if (!timeline) return;
      const g = makeDefaultGraphic(type, currentTimeSec, timeline.durationSec);
      const nextGraphics = [...timeline.graphics, g].sort(
        (a, b) => a.startSec - b.startSec
      );
      const nextSfx =
        g.sfx !== "none"
          ? [
              ...timeline.sfxEvents,
              { id: `sfx-${g.id}`, timeSec: g.startSec, type: g.sfx },
            ].sort((a, b) => a.timeSec - b.timeSec)
          : timeline.sfxEvents;
      commitTimeline({ ...timeline, graphics: nextGraphics, sfxEvents: nextSfx });
      setSelection({ kind: "graphic", id: g.id });
      setAddMenuOpen(false);
    },
    [timeline, currentTimeSec, commitTimeline]
  );

  const handleAddCaptionAtPlayhead = useCallback(() => {
    if (!timeline) return;
    const id = `cap-${Date.now().toString(36).slice(-4)}`;
    const start = round2(Math.max(0, Math.min(timeline.durationSec - 0.5, currentTimeSec)));
    const end = round2(Math.min(timeline.durationSec, start + 1.8));
    const mid = round2((start + end) / 2);
    const nextCap = {
      id,
      startSec: start,
      endSec: end,
      words: [
        { text: "Subtitle", startSec: start, endSec: mid, style: "normal" as const },
        { text: "baru", startSec: mid, endSec: end, style: "accent" as const },
      ],
    };
    commitTimeline({
      ...timeline,
      captions: [...timeline.captions, nextCap].sort(
        (a, b) => a.startSec - b.startSec
      ),
    });
    setSelection({ kind: "caption", id });
  }, [timeline, currentTimeSec, commitTimeline]);

  const handleAddSfxAtPlayhead = useCallback(() => {
    if (!timeline) return;
    const id = `sfx-${Date.now().toString(36).slice(-4)}`;
    const t = round2(Math.max(0, Math.min(timeline.durationSec, currentTimeSec)));
    commitTimeline({
      ...timeline,
      sfxEvents: [
        ...timeline.sfxEvents,
        { id, timeSec: t, type: "soft_pop" as const, gainDb: -14 },
      ].sort((a, b) => a.timeSec - b.timeSec),
    });
    setSelection({ kind: "sfx", id });
    playSfxAudition("soft_pop");
  }, [timeline, currentTimeSec, commitTimeline, playSfxAudition]);

  const handleDeleteSelected = useCallback(() => {
    if (!timeline || !selection) return;
    if (selection.kind === "graphic") {
      commitTimeline({
        ...timeline,
        graphics: timeline.graphics.filter((g) => g.id !== selection.id),
      });
    } else if (selection.kind === "caption") {
      commitTimeline({
        ...timeline,
        captions: timeline.captions.filter((c) => c.id !== selection.id),
      });
    } else if (selection.kind === "sfx") {
      commitTimeline({
        ...timeline,
        sfxEvents: timeline.sfxEvents.filter((s) => s.id !== selection.id),
      });
    } else if (selection.kind === "scene" && timeline.scenes.length > 1) {
      const idx = timeline.scenes.findIndex((s) => s.id === selection.id);
      if (idx >= 0) {
        const nextScenes = timeline.scenes.filter((_, i) => i !== idx);
        // Stitch adjacent boundary so there is no gap in video
        if (idx > 0 && nextScenes[idx - 1]) {
          nextScenes[idx - 1] = {
            ...nextScenes[idx - 1],
            endSec: timeline.scenes[idx].endSec,
          };
        } else if (nextScenes[0]) {
          nextScenes[0] = {
            ...nextScenes[0],
            startSec: timeline.scenes[idx].startSec,
          };
        }
        commitTimeline({ ...timeline, scenes: nextScenes });
      }
    }
    setSelection(null);
  }, [timeline, selection, commitTimeline]);

  const handleDuplicateSelected = useCallback(() => {
    if (!timeline || selection?.kind !== "graphic") return;
    const orig = timeline.graphics.find((g) => g.id === selection.id);
    if (!orig) return;
    const dur = orig.endSec - orig.startSec;
    const newStart = round2(Math.min(timeline.durationSec - 0.5, orig.endSec + 0.3));
    const newEnd = round2(Math.min(timeline.durationSec, newStart + dur));
    const copy: GraphicOverlay = {
      ...structuredClone(orig),
      id: `g-${Date.now().toString(36).slice(-4)}`,
      startSec: newStart,
      endSec: newEnd,
    };
    commitTimeline({
      ...timeline,
      graphics: [...timeline.graphics, copy].sort((a, b) => a.startSec - b.startSec),
    });
    setSelection({ kind: "graphic", id: copy.id });
  }, [timeline, selection, commitTimeline]);

  const handleSave = useCallback(
    async (rebuildSfx = false) => {
      if (!selectedProjectId || !timeline) return;
      setSaving(true);
      setErrorMsg(null);
      try {
        const qs = rebuildSfx ? "" : "?preserveSfx=1";
        const res = await apiJson<{ timeline: TimelineEDL }>(
          `/api/projects/${encodeURIComponent(selectedProjectId)}/timeline${qs}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(timeline),
          }
        );
        setTimeline(res.timeline);
        setDirty(false);
        setStatusMsg(
          rebuildSfx
            ? "Timeline & SFX disinkronkan otomatis lalu disimpan."
            : "Perubahan timeline tersimpan! Klik 'Render Final' untuk ekspor MP4."
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      } finally {
        setSaving(false);
      }
    },
    [selectedProjectId, timeline]
  );

  const handleRenderFinal = async () => {
    if (!selectedProjectId || !timeline) return;
    if (dirty) await handleSave(false);
    const res = await apiJson<{ job: JobState }>(
      `/api/jobs/render/${encodeURIComponent(selectedProjectId)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brandId: timeline.brandId }),
      }
    );
    setStatusMsg("Memulai render MP4 final sesuai timeline terbaru...");
    onStartJob(res.job);
  };

  // Keyboard shortcuts (active ONLY on this tab when not typing inside inputs)
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      const inInput = tag === "input" || tag === "textarea" || tag === "select";

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSave(false);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        if (!inInput) {
          e.preventDefault();
          handleUndo();
        }
        return;
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === "y" ||
          (e.shiftKey && e.key.toLowerCase() === "z"))
      ) {
        if (!inInput) {
          e.preventDefault();
          handleRedo();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        if (!inInput) {
          e.preventDefault();
          handleSplitAtPlayhead();
        }
        return;
      }

      if (inInput) return;

      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        seekTo(currentTimeSec - (e.shiftKey ? 1 : 0.1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        seekTo(currentTimeSec + (e.shiftKey ? 1 : 0.1));
      } else if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSplitAtPlayhead();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (selection) {
          e.preventDefault();
          handleDeleteSelected();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isActive,
    currentTimeSec,
    selection,
    togglePlay,
    seekTo,
    handleSplitAtPlayhead,
    handleDeleteSelected,
    handleUndo,
    handleRedo,
    handleSave,
  ]);

  // Keep custom dark minimap scrollbar synced with scroll viewport size
  useEffect(() => {
    const el = timelineScrollRef.current;
    if (!el || !isActive) return;
    const syncMetrics = () => {
      setViewportWidthPx(el.clientWidth || 900);
      setScrollLeftPx(el.scrollLeft || 0);
    };
    syncMetrics();
    const ro = new ResizeObserver(syncMetrics);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isActive, pxPerSec, timeline?.durationSec]);

  // Direct pointer drag, trim (with 5px anti-misclick threshold), scrub, & minimap pan
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || !timeline) return;

      if (drag.mode === "scrub") {
        if (!lanesRef.current) return;
        const rect = lanesRef.current.getBoundingClientRect();
        const relX = e.clientX - rect.left;
        const targetSec = Math.max(0, Math.min(timeline.durationSec, relX / pxPerSec));
        seekTo(targetSec);
        setDragReadout(`Playhead ${fmtTimecode(targetSec)}`);
        return;
      }

      if (drag.mode === "resize-preview") {
        const nextH = Math.max(
          320,
          Math.min(880, Math.round(drag.origHeight + (e.clientY - drag.startClientY)))
        );
        setPreviewHeightPx(nextH);
        try {
          localStorage.setItem("nle_preview_height_px", String(nextH));
        } catch {
          // ignore
        }
        return;
      }

      if (drag.mode === "minimap") {
        const el = timelineScrollRef.current;
        if (!el) return;
        const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
        const usableBar = Math.max(1, drag.barWidth - drag.thumbWidthPx);
        const nextThumbLeft = Math.max(
          0,
          Math.min(
            usableBar,
            e.clientX - drag.barRectLeft - drag.thumbGrabOffsetPx
          )
        );
        const ratio = nextThumbLeft / usableBar;
        el.scrollLeft = ratio * maxScroll;
        setScrollLeftPx(el.scrollLeft);
        return;
      }

      const rawDxPx = e.clientX - drag.startClientX;
      const rawDyPx = e.clientY - drag.startClientY;
      if (!drag.hasMoved) {
        if (Math.abs(rawDxPx) < 5 && Math.abs(rawDyPx) < 8) return; // anti-misclick deadzone
        drag.hasMoved = true;
      }

      // Allow dragging a clip vertically into another sub-lane of the same track
      if (drag.mode === "move") {
        const rowH = TRACK_ROW_HEIGHT[drag.kind];
        const laneShift = Math.round(rawDyPx / rowH);
        if (laneShift !== 0) {
          const maxLane = Math.max(0, (manualLanes[drag.kind] ?? 1) + 4);
          const targetLane = Math.max(0, Math.min(maxLane, drag.origLane + laneShift));
          const pinKey = `${drag.kind}:${drag.id}`;
          setPinnedLanes((prev) =>
            prev[pinKey] === targetLane ? prev : { ...prev, [pinKey]: targetLane }
          );
        }
      }

      const dxSec = rawDxPx / pxPerSec;
      const maxDur = timeline.durationSec;

      // Collect magnetic snap targets across ALL tracks (Subtitle, Grafis, Scene, SFX, Playhead, 0, end)
      const useSnap = snapEnabled && !e.altKey;
      const snapThresholdSec = Math.max(0.06, 10 / Math.max(20, pxPerSec));
      const snapTargets: number[] = [];
      if (useSnap) {
        snapTargets.push(0, maxDur, currentTimeSec);
        for (const c of drag.snapshot.captions) {
          if (drag.kind === "caption" && c.id === drag.id) continue;
          snapTargets.push(c.startSec, c.endSec);
        }
        for (const g of drag.snapshot.graphics) {
          if (drag.kind === "graphic" && g.id === drag.id) continue;
          snapTargets.push(g.startSec, g.endSec);
        }
        for (const s of drag.snapshot.scenes) {
          if (drag.kind === "scene" && s.id === drag.id) continue;
          snapTargets.push(s.startSec, s.endSec);
        }
        for (const ev of drag.snapshot.sfxEvents) {
          if (drag.kind === "sfx" && ev.id === drag.id) continue;
          if (ev.type !== "none") snapTargets.push(ev.timeSec);
        }
      }

      const findSnap = (val: number): number | null => {
        if (!useSnap) return null;
        let best: number | null = null;
        let bestDist = snapThresholdSec;
        for (const t of snapTargets) {
          const d = Math.abs(val - t);
          if (d <= bestDist) {
            bestDist = d;
            best = t;
          }
        }
        return best;
      };

      if (drag.kind === "sfx") {
        let nextT = round2(Math.max(0, Math.min(maxDur, drag.origStart + dxSec)));
        const snapped = findSnap(nextT);
        if (snapped != null) {
          nextT = round2(Math.max(0, Math.min(maxDur, snapped)));
          setSnapGuideSec(nextT);
        } else {
          setSnapGuideSec(null);
        }
        setDragReadout(`SFX @ ${nextT.toFixed(2)}s${snapped != null ? " • SNAP" : ""}`);
        setTimeline({
          ...drag.snapshot,
          sfxEvents: drag.snapshot.sfxEvents.map((s) =>
            s.id === drag.id ? { ...s, timeSec: nextT } : s
          ),
        });
        setDirty(true);
        return;
      }

      const dur = drag.origEnd - drag.origStart;
      let nextStart = drag.origStart;
      let nextEnd = drag.origEnd;
      let activeSnapAt: number | null = null;

      if (drag.mode === "move") {
        nextStart = round2(Math.max(0, Math.min(maxDur - dur, drag.origStart + dxSec)));
        nextEnd = round2(nextStart + dur);
        const snapS = findSnap(nextStart);
        const snapE = findSnap(nextEnd);
        const distS = snapS != null ? Math.abs(nextStart - snapS) : Infinity;
        const distE = snapE != null ? Math.abs(nextEnd - snapE) : Infinity;
        if (snapS != null && distS <= distE) {
          const clampedS = round2(Math.max(0, Math.min(maxDur - dur, snapS)));
          nextStart = clampedS;
          nextEnd = round2(clampedS + dur);
          activeSnapAt = nextStart;
        } else if (snapE != null) {
          const clampedE = round2(Math.max(dur, Math.min(maxDur, snapE)));
          nextEnd = clampedE;
          nextStart = round2(clampedE - dur);
          activeSnapAt = nextEnd;
        }
      } else if (drag.mode === "trim-start") {
        nextStart = round2(Math.max(0, Math.min(drag.origEnd - 0.25, drag.origStart + dxSec)));
        const snapS = findSnap(nextStart);
        if (snapS != null && snapS >= 0 && snapS <= drag.origEnd - 0.25) {
          nextStart = round2(snapS);
          activeSnapAt = nextStart;
        }
      } else if (drag.mode === "trim-end") {
        nextEnd = round2(Math.min(maxDur, Math.max(drag.origStart + 0.25, drag.origEnd + dxSec)));
        const snapE = findSnap(nextEnd);
        if (snapE != null && snapE >= drag.origStart + 0.25 && snapE <= maxDur) {
          nextEnd = round2(snapE);
          activeSnapAt = nextEnd;
        }
      }

      setSnapGuideSec(activeSnapAt);
      setDragReadout(
        `${nextStart.toFixed(2)}s – ${nextEnd.toFixed(2)}s (${(nextEnd - nextStart).toFixed(2)}s)${activeSnapAt != null ? " • SNAP" : ""}`
      );

      if (drag.kind === "graphic") {
        setTimeline({
          ...drag.snapshot,
          graphics: drag.snapshot.graphics.map((g) =>
            g.id === drag.id ? { ...g, startSec: nextStart, endSec: nextEnd } : g
          ),
        });
        setDirty(true);
      } else if (drag.kind === "caption") {
        const shift = nextStart - drag.origStart;
        const scale =
          drag.origEnd - drag.origStart > 0.05
            ? (nextEnd - nextStart) / (drag.origEnd - drag.origStart)
            : 1;
        setTimeline({
          ...drag.snapshot,
          captions: drag.snapshot.captions.map((c) => {
            if (c.id !== drag.id) return c;
            return {
              ...c,
              startSec: nextStart,
              endSec: nextEnd,
              words: c.words.map((w) => {
                if (drag.mode === "move") {
                  return {
                    ...w,
                    startSec: round2(Math.max(0, w.startSec + shift)),
                    endSec: round2(Math.min(maxDur, w.endSec + shift)),
                  };
                }
                return {
                  ...w,
                  startSec: round2(nextStart + (w.startSec - drag.origStart) * scale),
                  endSec: round2(nextStart + (w.endSec - drag.origStart) * scale),
                };
              }),
            };
          }),
        });
        setDirty(true);
      } else if (drag.kind === "scene") {
        const idx = drag.snapshot.scenes.findIndex((s) => s.id === drag.id);
        if (idx >= 0) {
          const updated = drag.snapshot.scenes.map((s) => ({ ...s }));
          updated[idx].startSec = nextStart;
          updated[idx].endSec = nextEnd;
          if (drag.mode === "trim-start" && idx > 0) {
            updated[idx - 1].endSec = nextStart;
          } else if (drag.mode === "trim-end" && idx < updated.length - 1) {
            updated[idx + 1].startSec = nextEnd;
          }
          setTimeline({ ...drag.snapshot, scenes: updated });
          setDirty(true);
        }
      }
    };

    const onPointerUp = () => {
      const drag = dragRef.current;
      if (drag?.mode === "resize-preview") {
        setResizingPreview(false);
      }
      const wasMoved = Boolean(
        drag &&
          drag.mode !== "scrub" &&
          drag.mode !== "minimap" &&
          drag.mode !== "resize-preview" &&
          drag.hasMoved
      );
      lastPointerDraggedRef.current = wasMoved;
      if (wasMoved && drag && "snapshot" in drag) {
        setUndoStack((u) => [...u.slice(-39), drag.snapshot]);
        setRedoStack([]);
      }
      dragRef.current = null;
      setDragReadout(null);
      setSnapGuideSec(null);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [timeline, pxPerSec, seekTo, manualLanes, snapEnabled, currentTimeSec]);

  const activeBrand = useMemo(() => {
    if (!timeline) return brands[0];
    return brands.find((b) => b.id === timeline.brandId) ?? brands[0];
  }, [brands, timeline]);

  const durationSec = timeline?.durationSec ?? 60;
  // Add half-viewport trailing room so the red playhead stays dead-center all the way to the final frame
  const trackTotalWidth = Math.max(
    920,
    Math.ceil(durationSec * pxPerSec) + Math.max(140, Math.round(viewportWidthPx * 0.5))
  );

  // Smooth Auto-Follow during playback: once playhead reaches/passes center or leaves viewport,
  // lock the red playhead dead-center while the timeline glides continuously underneath!
  useEffect(() => {
    if (!isActive || !isPlaying || !autoFollowPlayhead) return;
    if (dragRef.current?.mode === "scrub" || dragRef.current?.mode === "minimap") return;
    const el = timelineScrollRef.current;
    if (!el || el.clientWidth <= 0) return;

    const viewW = el.clientWidth;
    const halfW = viewW / 2;
    const playheadX = currentTimeSec * pxPerSec;
    const viewStart = el.scrollLeft;
    const viewEnd = viewStart + viewW;
    const maxScroll = Math.max(0, el.scrollWidth - viewW);

    const passedCenter = playheadX >= viewStart + halfW;
    const offScreen = playheadX < viewStart + 24 || playheadX > viewEnd - 24;

    if (passedCenter || offScreen) {
      const targetScroll = Math.max(0, Math.min(maxScroll, playheadX - halfW));
      if (Math.abs(el.scrollLeft - targetScroll) >= 0.5) {
        el.scrollLeft = targetScroll;
        setScrollLeftPx(el.scrollLeft);
      }
    }
  }, [isActive, isPlaying, currentTimeSec, pxPerSec, autoFollowPlayhead]);

  // Reset manual/pinned lanes when switching projects so each project starts clean
  useEffect(() => {
    setManualLanes({ graphic: 1, caption: 1, scene: 1, sfx: 1 });
    setPinnedLanes({});
  }, [selectedProjectId]);

  // Dynamic zero-overlap multi-lane packing for ALL 4 track types (expands 1 -> 2 -> 3... ONLY when overlapping or manually added)
  const packedGraphics = useMemo(() => {
    if (!timeline) return packTimelineLanes<GraphicOverlay>([], { manualLanes: manualLanes.graphic });
    return packTimelineLanes(
      timeline.graphics.map((g) => ({
        item: g,
        id: g.id,
        left: g.startSec * pxPerSec,
        width: Math.max(36, (g.endSec - g.startSec) * pxPerSec),
        preferredLane: pinnedLanes[`graphic:${g.id}`],
      })),
      { gap: 4, manualLanes: manualLanes.graphic }
    );
  }, [timeline, pxPerSec, manualLanes.graphic, pinnedLanes]);

  const packedCaptions = useMemo(() => {
    if (!timeline) return packTimelineLanes<TimelineEDL["captions"][number]>([], { manualLanes: manualLanes.caption });
    return packTimelineLanes(
      timeline.captions.map((c) => ({
        item: c,
        id: c.id,
        left: c.startSec * pxPerSec,
        width: Math.max(32, (c.endSec - c.startSec) * pxPerSec),
        preferredLane: pinnedLanes[`caption:${c.id}`],
      })),
      { gap: 4, manualLanes: manualLanes.caption }
    );
  }, [timeline, pxPerSec, manualLanes.caption, pinnedLanes]);

  const packedScenes = useMemo(() => {
    if (!timeline) return packTimelineLanes<TimelineEDL["scenes"][number]>([], { manualLanes: manualLanes.scene });
    return packTimelineLanes(
      timeline.scenes.map((s) => ({
        item: s,
        id: s.id,
        left: s.startSec * pxPerSec,
        width: Math.max(40, (s.endSec - s.startSec) * pxPerSec),
        preferredLane: pinnedLanes[`scene:${s.id}`],
      })),
      { gap: 3, manualLanes: manualLanes.scene }
    );
  }, [timeline, pxPerSec, manualLanes.scene, pinnedLanes]);

  const packedSfx = useMemo(() => {
    if (!timeline) return packTimelineLanes<TimelineEDL["sfxEvents"][number]>([], { manualLanes: manualLanes.sfx });
    const visible = timeline.sfxEvents.filter((ev) => ev.type !== "none");
    return packTimelineLanes(
      visible.map((ev) => ({
        item: ev,
        id: ev.id,
        left: ev.timeSec * pxPerSec,
        width: Math.max(66, Math.min(110, pxPerSec * 0.85)),
        preferredLane: pinnedLanes[`sfx:${ev.id}`],
      })),
      { gap: 5, manualLanes: manualLanes.sfx }
    );
  }, [timeline, pxPerSec, manualLanes.sfx, pinnedLanes]);

  const addManualLane = (kind: TrackKind, currentTotal: number) => {
    setManualLanes((prev) => ({
      ...prev,
      [kind]: Math.min(12, Math.max(prev[kind], currentTotal) + 1),
    }));
  };

  const removeManualLane = (kind: TrackKind, currentUsed: number, currentTotal: number) => {
    if (currentTotal <= currentUsed) return;
    setManualLanes((prev) => ({
      ...prev,
      [kind]: Math.max(1, currentTotal - 1),
    }));
    // Unpin any clip whose preferredLane was >= new total
    const nextMax = Math.max(0, currentTotal - 2);
    setPinnedLanes((prev) => {
      const next = { ...prev };
      for (const k of Object.keys(next)) {
        if (k.startsWith(`${kind}:`) && next[k] > nextMax) {
          next[k] = nextMax;
        }
      }
      return next;
    });
  };

  const rulerTicks = useMemo(() => {
    const step = pxPerSec >= 110 ? 1 : pxPerSec >= 55 ? 2 : 5;
    const ticks: number[] = [];
    for (let s = 0; s <= Math.ceil(durationSec); s += step) {
      ticks.push(s);
    }
    return ticks;
  }, [durationSec, pxPerSec]);

  const startClipDrag = (
    e: React.PointerEvent,
    mode: "move" | "trim-start" | "trim-end",
    kind: "scene" | "graphic" | "caption" | "sfx",
    id: string,
    origStart: number,
    origEnd: number,
    origLane = 0
  ) => {
    if (!timeline) return;
    e.stopPropagation();
    setSelection({ kind, id });
    dragRef.current = {
      mode,
      kind,
      id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origLane,
      origStart,
      origEnd,
      snapshot: structuredClone(timeline),
      hasMoved: false,
    };
  };

  const scrollTimelineBy = (deltaPx: number) => {
    const el = timelineScrollRef.current;
    if (!el) return;
    el.scrollTo({
      left: Math.max(0, Math.min(el.scrollWidth - el.clientWidth, el.scrollLeft + deltaPx)),
      behavior: "smooth",
    });
  };

  const handleTracksWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = timelineScrollRef.current;
    if (!el) return;
    if (e.ctrlKey) {
      e.preventDefault();
      setPxPerSec((z) =>
        Math.max(26, Math.min(220, Math.round(z + (e.deltaY < 0 ? 16 : -16))))
      );
      return;
    }
    if (Math.abs(e.deltaY) > 0 || Math.abs(e.deltaX) > 0) {
      e.preventDefault();
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      el.scrollLeft += delta;
      setScrollLeftPx(el.scrollLeft);
    }
  };

  const handleFitZoom = () => {
    const usable = Math.max(400, viewportWidthPx - 60);
    setPxPerSec(Math.max(26, Math.min(180, Math.floor(usable / Math.max(1, durationSec)))));
  };

  const maxScrollPx = Math.max(0, trackTotalWidth - viewportWidthPx);
  const thumbWidthPct = Math.max(
    8,
    Math.min(100, (viewportWidthPx / Math.max(1, trackTotalWidth)) * 100)
  );
  const thumbLeftPct =
    maxScrollPx > 0
      ? (scrollLeftPx / maxScrollPx) * (100 - thumbWidthPct)
      : 0;

  const startMinimapDrag = (e: React.PointerEvent, onThumb: boolean) => {
    e.stopPropagation();
    const bar = minimapBarRef.current;
    const scroller = timelineScrollRef.current;
    if (!bar || !scroller) return;
    const rect = bar.getBoundingClientRect();
    const thumbW = (thumbWidthPct / 100) * rect.width;
    const currentThumbLeft = (thumbLeftPct / 100) * rect.width;

    if (!onThumb) {
      const clickRel = e.clientX - rect.left - thumbW / 2;
      const usableBar = Math.max(1, rect.width - thumbW);
      const ratio = Math.max(0, Math.min(1, clickRel / usableBar));
      const maxS = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
      scroller.scrollLeft = ratio * maxS;
      setScrollLeftPx(scroller.scrollLeft);
      dragRef.current = {
        mode: "minimap",
        barRectLeft: rect.left,
        barWidth: rect.width,
        thumbGrabOffsetPx: thumbW / 2,
        thumbWidthPx: thumbW,
      };
      return;
    }

    dragRef.current = {
      mode: "minimap",
      barRectLeft: rect.left,
      barWidth: rect.width,
      thumbGrabOffsetPx: e.clientX - (rect.left + currentThumbLeft),
      thumbWidthPx: thumbW,
    };
  };

  const jumpToClipPreview = (
    startSec: number,
    endSec: number,
    clickClientX?: number,
    preferClickPoint = false
  ) => {
    if (lastPointerDraggedRef.current) {
      lastPointerDraggedRef.current = false;
      return;
    }
    const dur = Math.max(0.05, endSec - startSec);
    if (preferClickPoint && clickClientX != null && lanesRef.current) {
      const rect = lanesRef.current.getBoundingClientRect();
      const clickedSec = (clickClientX - rect.left) / pxPerSec;
      const clamped = Math.max(
        startSec + Math.min(0.08, dur * 0.2),
        Math.min(endSec - Math.min(0.05, dur * 0.2), clickedSec)
      );
      seekTo(clamped);
      return;
    }
    // Jump slightly past entrance animation (~0.45s or 35% of clip) so graphic/subtitle is 100% visible!
    const visibleSec = Math.min(
      endSec - Math.min(0.04, dur * 0.15),
      startSec + Math.min(0.45, dur * 0.35)
    );
    seekTo(Math.max(startSec, visibleSec));
  };

  const startScrub = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!lanesRef.current || !timeline) return;
    const rect = lanesRef.current.getBoundingClientRect();
    // lanesRef is inside .nle-tracks-scroll, so rect.left ALREADY reflects -scrollLeft!
    const relX = e.clientX - rect.left;
    const targetSec = Math.max(0, Math.min(timeline.durationSec, relX / pxPerSec));
    seekTo(targetSec);
    setDragReadout(`Playhead ${fmtTimecode(targetSec)}`);
    dragRef.current = { mode: "scrub", trackRectLeft: rect.left };
  };

  if (projects.length === 0) {
    return (
      <div className="card" style={{ textAlign: "center", padding: 48 }}>
        <div style={{ fontWeight: 700, fontSize: 16 }}>
          {bi("Belum ada proyek untuk diedit di Timeline", "No projects to edit on the Timeline")}
        </div>
        <div style={{ color: "var(--muted)", fontSize: 13.5, marginTop: 6 }}>
          {bi(
            "Buat proyek pertama di menu Edit Video Baru terlebih dahulu, lalu buka di Timeline Editor untuk mengedit secara real-time.",
            "Create your first project under New Video Edit, then open it in Timeline Editor to edit in real time."
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="nle-workspace">
      {/* TOP BAR */}
      <div className="nle-topbar">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontWeight: 800, fontSize: 15 }}>Timeline Editor</span>
          <select
            className="select"
            style={{ width: 250, padding: "6px 10px", fontSize: 12.5 }}
            value={selectedProjectId ?? ""}
            onChange={(e) => setSelectedProjectId(e.target.value)}
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.displayTitle || p.id} ({p.durationSec.toFixed(1)}s)
              </option>
            ))}
          </select>
          {dirty && (
            <span className="badge warn" style={{ fontSize: 10.5 }}>
              {bi("Belum disimpan", "Unsaved")}
            </span>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            title="Undo (Ctrl+Z)"
          >
            <Undo2 size={13} />
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            title="Redo (Ctrl+Y)"
          >
            <Redo2 size={13} />
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setSelection(null)}
            title={bi(
              "Buka pengaturan Brand Kit & Watermark (Teks / Logo)",
              "Open Brand Kit & Watermark (Text / Logo) settings"
            )}
          >
            {bi("Watermark & Tema", "Watermark & Theme")}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={saving || !timeline}
            onClick={() => void handleSave(true)}
            title={bi(
              "Sinkronkan ulang SFX secara otomatis sesuai posisi scene & grafis",
              "Auto-sync SFX events to scene and motion graphic timestamps"
            )}
          >
            Sync SFX
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={saving || !timeline}
            onClick={() => void handleSave(false)}
          >
            <Save size={13} />
            {saving ? bi("Menyimpan...", "Saving...") : t("save")}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={activeJob?.status === "running" || !timeline}
            onClick={() => void handleRenderFinal()}
          >
            <RefreshCw size={13} />
            {bi("Render Final", "Final Render")}
          </button>
        </div>
      </div>

      {/* Feedback / Render Progress Banner */}
      {(statusMsg || errorMsg || (activeJob?.status === "running" && activeJob.projectId === selectedProjectId)) && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            padding: "6px 12px",
            borderRadius: 8,
            background: errorMsg ? "var(--danger-soft)" : "var(--surface)",
            border: "1px solid var(--border)",
            fontSize: 12,
            color: errorMsg ? "var(--danger-ink)" : "var(--success-ink)",
          }}
        >
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {!errorMsg && <Check size={13} />}
            {errorMsg ||
              (activeJob?.status === "running" &&
              activeJob.projectId === selectedProjectId
                ? `${activeJob.stage} (${activeJob.progress}%)`
                : statusMsg)}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: "2px 8px", fontSize: 11 }}
            onClick={() => {
              setStatusMsg(null);
              setErrorMsg(null);
              void onRefresh();
            }}
          >
            Tutup
          </button>
        </div>
      )}

      {/* UPPER WORKSPACE: LIVE MONITOR + CONTEXTUAL INSPECTOR */}
      {timeline && activeBrand ? (
        <>
          <div className="nle-upper">
            {/* Monitor + Transport */}
            <div className="nle-monitor-pane">
              <LiveCompositionMonitor
                projectId={selectedProjectId ?? timeline.projectId}
                timeline={timeline}
                brand={activeBrand}
                videoSrc={detail?.roughCutUrl ?? null}
                playbackRate={playbackRate}
                muted={muted}
                isActive={isActive}
                previewHeightPx={previewHeightPx}
                playerRef={playerRef}
                initialFrame={lastSavedFrameRef.current}
                onFrameUpdate={handlePlayerFrameUpdate}
                onPlayStateChange={setIsPlaying}
                onMoveWatermark={(xPct, yPct) => {
                  setTimeline((prev) => {
                    if (!prev) return prev;
                    const currWm = prev.watermark ?? {
                      position: "top-left" as const,
                      opacity: 0.88,
                      sizePx: 110,
                    };
                    return {
                      ...prev,
                      watermark: { ...currWm, xPct, yPct },
                    };
                  });
                  setDirty(true);
                }}
                onMoveCaption={(offsetX, offsetY) => {
                  setTimeline((prev) =>
                    prev
                      ? { ...prev, captionOffsetX: offsetX, captionOffsetY: offsetY }
                      : prev
                  );
                  setDirty(true);
                }}
              />

              {/* Pro Transport Bar */}
              <div className="nle-transport">
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => seekTo(0)}
                    title="Ke awal (0:00)"
                  >
                    <SkipBack size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => seekTo(currentTimeSec - 0.1)}
                    title="Mundur 0,1 dtk (←)"
                  >
                    <ChevronLeft size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={togglePlay}
                    title="Putar / Jeda (Space)"
                    style={{ minWidth: 38, justifyContent: "center" }}
                  >
                    {isPlaying ? <Pause size={14} /> : <Play size={14} />}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => seekTo(currentTimeSec + 0.1)}
                    title="Maju 0,1 dtk (→)"
                  >
                    <ChevronRight size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => seekTo(durationSec)}
                    title="Ke akhir"
                  >
                    <SkipForward size={13} />
                  </button>
                </div>

                <div className="nle-timecode">
                  <span>{fmtTimecode(currentTimeSec)}</span>
                  <span style={{ color: "var(--muted)" }}>
                    / {fmtTimecode(durationSec)}
                  </span>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <select
                    className="select"
                    style={{ width: 64, padding: "4px 6px", fontSize: 11 }}
                    value={playbackRate}
                    onChange={(e) => setPlaybackRate(parseFloat(e.target.value))}
                    title="Kecepatan putar"
                  >
                    <option value={0.5}>0.5x</option>
                    <option value={1}>1.0x</option>
                    <option value={1.5}>1.5x</option>
                    <option value={2}>2.0x</option>
                  </select>
                  <button
                    type="button"
                    className={`btn btn-sm ${sfxPreviewEnabled ? "btn-accent-soft" : ""}`}
                    onClick={() => setSfxPreviewEnabled((v) => !v)}
                    title="Bunyikan preview SFX saat playback"
                    style={{ fontSize: 11, padding: "4px 8px" }}
                  >
                    SFX {sfxPreviewEnabled ? "ON" : "OFF"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setMuted((m) => !m)}
                    title={muted ? "Unmute" : "Mute"}
                  >
                    {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                  </button>
                </div>
              </div>
            </div>

            {/* Right Contextual Inspector */}
            <div
              className="nle-inspector-pane"
              style={{ maxHeight: previewHeightPx + 78 }}
            >
              <ClipInspector
                projectId={selectedProjectId ?? timeline.projectId}
                timeline={timeline}
                brands={brands}
                licenseStatus={licenseStatus}
                selection={selection}
                currentTimeSec={currentTimeSec}
                onUpdateTimeline={(next) => commitTimeline(next)}
                onSplitSceneAtPlayhead={handleSplitAtPlayhead}
                onAddGraphicAtPlayhead={handleAddGraphicAtPlayhead}
                onAddCaptionAtPlayhead={handleAddCaptionAtPlayhead}
                onAddSfxAtPlayhead={handleAddSfxAtPlayhead}
                onDeleteSelected={handleDeleteSelected}
                onDuplicateSelected={handleDuplicateSelected}
                onAuditionSfx={playSfxAudition}
              />
            </div>
          </div>

          {/* DRAGGABLE VERTICAL SPLITTER TO ENLARGE / SHRINK VIDEO PREVIEW */}
          <div
            className={`nle-v-splitter ${resizingPreview ? "dragging" : ""}`}
            onPointerDown={(e) => {
              e.preventDefault();
              setResizingPreview(true);
              dragRef.current = {
                mode: "resize-preview",
                startClientY: e.clientY,
                origHeight: previewHeightPx,
              };
            }}
            onDoubleClick={() => {
              setPreviewHeightPx(490);
              try {
                localStorage.setItem("nle_preview_height_px", "490");
              } catch {
                // ignore
              }
            }}
            title="Tarik ke bawah untuk memperbesar preview video, tarik ke atas untuk memperkecil (double-click untuk reset)"
          >
            <span className="nle-v-splitter-grip" />
            <span className="nle-v-splitter-hint">
              Tarik ke bawah untuk memperbesar preview ({previewHeightPx}px)
            </span>
          </div>

          {/* BOTTOM INTERACTIVE MULTI-TRACK TIMELINE */}
          <div className="nle-timeline-card">
            {/* Timeline Toolbar */}
            <div className="nle-tl-toolbar">
              <div style={{ display: "flex", alignItems: "center", gap: 6, position: "relative" }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleSplitAtPlayhead}
                  title="Potong / Split Subtitle, Grafis, atau Scene di Playhead (Ctrl+B atau S)"
                >
                  <Scissors size={13} />{" "}
                  {selection?.kind === "caption"
                    ? "Split Subtitle"
                    : selection?.kind === "graphic"
                    ? "Split Grafis"
                    : selection?.kind === "scene"
                    ? "Split Scene"
                    : "Split (Ctrl+B)"}
                </button>

                <div style={{ position: "relative" }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setAddMenuOpen((o) => !o)}
                  >
                    <Plus size={13} /> Grafis
                  </button>
                  {addMenuOpen && (
                    <div className="nle-dropdown">
                      {(
                        [
                          ["keyword-callout", "Keyword Callout"],
                          ["floating-insight", "Floating Insight Card"],
                          ["process-flow", "Process Flow (Langkah)"],
                          ["comparison-card", "Comparison Card (VS)"],
                          ["animated-metric", "Animated Metric (Angka)"],
                          ["chapter-pill", "Chapter Pill (Bab)"],
                          ["chat-sequence", "Chat Sequence (Dialog)"],
                          ["cta-prompt", "CTA Prompt Bar (Komen/DM)"],
                        ] as const
                      ).map(([type, label]) => (
                        <button
                          key={type}
                          type="button"
                          className="nle-dropdown-item"
                          onClick={() => handleAddGraphicAtPlayhead(type)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleAddCaptionAtPlayhead}
                >
                  <Subtitles size={13} /> + Subtitle
                </button>

                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleAddSfxAtPlayhead}
                >
                  <Volume2 size={13} /> + SFX
                </button>

                {selection && (
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={handleDeleteSelected}
                  >
                    <Trash2 size={13} /> Hapus
                  </button>
                )}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {dragReadout && (
                  <span className="nle-drag-readout">{dragReadout}</span>
                )}
                <button
                  type="button"
                  className={`btn btn-sm ${snapEnabled ? "btn-accent-soft" : ""}`}
                  style={{ padding: "4px 8px", fontSize: 11 }}
                  onClick={() => setSnapEnabled((v) => !v)}
                  title={bi(
                    "Aktifkan Snap magnetik saat menggeser/memotong klip (tahan Alt untuk bebas sementara)",
                    "Toggle magnetic snapping when dragging/trimming clips (hold Alt to bypass)"
                  )}
                >
                  <Magnet size={12} />
                  Snap
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${autoFollowPlayhead ? "btn-accent-soft" : ""}`}
                  style={{ padding: "4px 8px", fontSize: 11 }}
                  onClick={() => setAutoFollowPlayhead((v) => !v)}
                  title={bi(
                    "Otomatis geser timeline agar jarum playhead selalu di tengah saat diputar",
                    "Auto-scroll timeline to keep playhead centered during playback"
                  )}
                >
                  <Crosshair size={12} />
                  {bi("Ikuti Jarum", "Auto-Follow")}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: "4px 8px", fontSize: 11 }}
                  onClick={handleFitZoom}
                  title="Tampilkan seluruh durasi video"
                >
                  Fit
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: "4px 8px", fontSize: 11 }}
                  onClick={() => setPxPerSec(90)}
                  title="Zoom nyaman (90 px/dtk)"
                >
                  1×
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: "4px 8px", fontSize: 11 }}
                  onClick={() => setPxPerSec(155)}
                  title="Zoom detail (155 px/dtk)"
                >
                  2×
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setPxPerSec((z) => Math.max(26, z - 18))}
                  title="Zoom Out Timeline"
                >
                  <ZoomOut size={13} />
                </button>
                <input
                  type="range"
                  min={26}
                  max={220}
                  value={pxPerSec}
                  onChange={(e) => setPxPerSec(parseInt(e.target.value, 10))}
                  style={{ width: 105 }}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setPxPerSec((z) => Math.min(220, z + 18))}
                  title="Zoom In Timeline"
                >
                  <ZoomIn size={13} />
                </button>
              </div>
            </div>

            {/* Track Headers + Scrollable Multi-Track Canvas */}
            <div className="nle-tl-body">
              <div className="nle-track-headers">
                <div className="nle-ruler-corner">TIMELINE</div>

                {(
                  [
                    {
                      kind: "graphic" as const,
                      label: bi("Grafis", "Graphics"),
                      icon: <Layers size={13} color="#ffb895" />,
                      packed: packedGraphics,
                    },
                    {
                      kind: "caption" as const,
                      label: "Subtitle",
                      icon: <Subtitles size={13} color="#6ce3b1" />,
                      packed: packedCaptions,
                    },
                    {
                      kind: "scene" as const,
                      label: "Scene",
                      icon: <Film size={13} color="#6ea8fe" />,
                      packed: packedScenes,
                    },
                    {
                      kind: "sfx" as const,
                      label: "SFX",
                      icon: <Volume2 size={13} color="#f5c969" />,
                      packed: packedSfx,
                    },
                  ] as const
                ).map(({ kind, label, icon, packed }) => {
                  const rowH = TRACK_ROW_HEIGHT[kind];
                  const canRemove = packed.totalLanes > packed.usedLanes;
                  return (
                    <div key={`hdr-grp-${kind}`} className="nle-track-group-header">
                      {Array.from({ length: packed.totalLanes }, (_, laneIdx) => (
                        <div
                          key={`hdr-${kind}-${laneIdx}`}
                          className={`nle-track-header lane-${kind} ${laneIdx > 0 ? "sub-lane" : ""}`}
                          style={{ height: rowH }}
                        >
                          <div className="nle-track-header-left">
                            {laneIdx === 0 ? icon : <span style={{ width: 13, display: "inline-block" }} />}
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                              {packed.totalLanes > 1 ? `${label} ${laneIdx + 1}` : label}
                            </span>
                          </div>
                          <div className="nle-track-header-actions">
                            {laneIdx === 0 && (
                              <button
                                type="button"
                                className="nle-lane-btn"
                                onClick={() => addManualLane(kind, packed.totalLanes)}
                                title={bi(
                                  `Tambah baris track ${label} manual`,
                                  `Add manual ${label} track row`
                                )}
                              >
                                <Plus size={11} />
                              </button>
                            )}
                            {laneIdx === packed.totalLanes - 1 && canRemove && (
                              <button
                                type="button"
                                className="nle-lane-btn remove"
                                onClick={() =>
                                  removeManualLane(kind, packed.usedLanes, packed.totalLanes)
                                }
                                title={bi(
                                  `Hapus baris kosong track ${label}`,
                                  `Remove empty ${label} track row`
                                )}
                              >
                                <Minus size={11} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>

              <div
                className="nle-tracks-scroll"
                ref={timelineScrollRef}
                onScroll={(e) => setScrollLeftPx(e.currentTarget.scrollLeft)}
                onWheel={handleTracksWheel}
              >
                <div
                  className="nle-tracks-inner"
                  ref={lanesRef}
                  style={{ width: trackTotalWidth }}
                  onClick={(e) => {
                    setSelection(null);
                    if (lastPointerDraggedRef.current) {
                      lastPointerDraggedRef.current = false;
                      return;
                    }
                    if (lanesRef.current && timeline) {
                      const rect = lanesRef.current.getBoundingClientRect();
                      const targetSec = Math.max(
                        0,
                        Math.min(timeline.durationSec, (e.clientX - rect.left) / pxPerSec)
                      );
                      seekTo(targetSec);
                    }
                  }}
                >
                  {/* Subtle vertical time grid lines across lanes */}
                  <div className="nle-grid-lines" aria-hidden="true">
                    {rulerTicks.map((sec) => (
                      <div
                        key={`grid-${sec}`}
                        className="nle-grid-line"
                        style={{ left: sec * pxPerSec }}
                      />
                    ))}
                  </div>

                  {/* Time Ruler */}
                  <div className="nle-ruler" onPointerDown={startScrub}>
                    {rulerTicks.map((sec) => (
                      <div
                        key={sec}
                        className="nle-ruler-tick"
                        style={{ left: sec * pxPerSec }}
                      >
                        <span>
                          {Math.floor(sec / 60)}:
                          {String(sec % 60).padStart(2, "0")}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* TRACK 1: MOTION GRAPHICS (dynamic multi-lane, zero overlap!) */}
                  <div
                    className="nle-lane lane-graphic"
                    style={{ height: packedGraphics.totalLanes * TRACK_ROW_HEIGHT.graphic }}
                  >
                    {Array.from({ length: packedGraphics.totalLanes - 1 }, (_, i) => (
                      <div
                        key={`div-g-${i}`}
                        className="nle-sublane-divider"
                        style={{ top: (i + 1) * TRACK_ROW_HEIGHT.graphic }}
                      />
                    ))}
                    {packedGraphics.items.map(({ item: g, left, width, lane }) => {
                      const sel =
                        selection?.kind === "graphic" && selection.id === g.id;
                      const top = lane * TRACK_ROW_HEIGHT.graphic + 5;
                      const height = TRACK_ROW_HEIGHT.graphic - 10;
                      return (
                        <div
                          key={g.id}
                          className={`nle-clip graphic ${sel ? "selected" : ""}`}
                          style={{ left, width, top, height }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelection({ kind: "graphic", id: g.id });
                            jumpToClipPreview(g.startSec, g.endSec);
                          }}
                          onPointerDown={(e) =>
                            startClipDrag(e, "move", "graphic", g.id, g.startSec, g.endSec, lane)
                          }
                          title={`${g.type}: ${graphicLabel(g)} (${g.startSec.toFixed(2)}s–${g.endSec.toFixed(2)}s)`}
                        >
                          <div
                            className="nle-trim-handle left"
                            onPointerDown={(e) =>
                              startClipDrag(e, "trim-start", "graphic", g.id, g.startSec, g.endSec, lane)
                            }
                          />
                          <div className="nle-clip-stack">
                            <span className="nle-clip-tag">{g.type}</span>
                            <span className="nle-clip-label">{graphicLabel(g)}</span>
                          </div>
                          <div
                            className="nle-trim-handle right"
                            onPointerDown={(e) =>
                              startClipDrag(e, "trim-end", "graphic", g.id, g.startSec, g.endSec, lane)
                            }
                          />
                        </div>
                      );
                    })}
                  </div>

                  {/* TRACK 2: SUBTITLES (dynamic multi-lane, zero overlap!) */}
                  <div
                    className="nle-lane lane-caption"
                    style={{ height: packedCaptions.totalLanes * TRACK_ROW_HEIGHT.caption }}
                  >
                    {Array.from({ length: packedCaptions.totalLanes - 1 }, (_, i) => (
                      <div
                        key={`div-c-${i}`}
                        className="nle-sublane-divider"
                        style={{ top: (i + 1) * TRACK_ROW_HEIGHT.caption }}
                      />
                    ))}
                    {packedCaptions.items.map(({ item: c, left, width, lane }) => {
                      const sel =
                        selection?.kind === "caption" && selection.id === c.id;
                      const text = c.words.map((w) => w.text).join(" ");
                      const top = lane * TRACK_ROW_HEIGHT.caption + 5;
                      const height = TRACK_ROW_HEIGHT.caption - 10;
                      return (
                        <div
                          key={c.id}
                          className={`nle-clip caption ${sel ? "selected" : ""}`}
                          style={{ left, width, top, height }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelection({ kind: "caption", id: c.id });
                            jumpToClipPreview(c.startSec, c.endSec);
                          }}
                          onPointerDown={(e) =>
                            startClipDrag(e, "move", "caption", c.id, c.startSec, c.endSec, lane)
                          }
                          title={`${text} (${c.startSec.toFixed(2)}s–${c.endSec.toFixed(2)}s)`}
                        >
                          <div
                            className="nle-trim-handle left"
                            onPointerDown={(e) =>
                              startClipDrag(e, "trim-start", "caption", c.id, c.startSec, c.endSec, lane)
                            }
                          />
                          <span className="nle-clip-label">{text}</span>
                          <div
                            className="nle-trim-handle right"
                            onPointerDown={(e) =>
                              startClipDrag(e, "trim-end", "caption", c.id, c.startSec, c.endSec, lane)
                            }
                          />
                        </div>
                      );
                    })}
                  </div>

                  {/* TRACK 3: SCENES (dynamic multi-lane, zero overlap!) */}
                  <div
                    className="nle-lane lane-scene"
                    style={{ height: packedScenes.totalLanes * TRACK_ROW_HEIGHT.scene }}
                  >
                    {Array.from({ length: packedScenes.totalLanes - 1 }, (_, i) => (
                      <div
                        key={`div-s-${i}`}
                        className="nle-sublane-divider"
                        style={{ top: (i + 1) * TRACK_ROW_HEIGHT.scene }}
                      />
                    ))}
                    {packedScenes.items.map(({ item: s, left, width, lane }) => {
                      const sel =
                        selection?.kind === "scene" && selection.id === s.id;
                      const top = lane * TRACK_ROW_HEIGHT.scene + 5;
                      const height = TRACK_ROW_HEIGHT.scene - 10;
                      return (
                        <div
                          key={s.id}
                          className={`nle-clip scene ${s.layout === "editorial-split" ? "split" : ""} ${sel ? "selected" : ""}`}
                          style={{ left, width, top, height }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelection({ kind: "scene", id: s.id });
                            jumpToClipPreview(s.startSec, s.endSec, e.clientX, true);
                          }}
                          onPointerDown={(e) =>
                            startClipDrag(e, "move", "scene", s.id, s.startSec, s.endSec, lane)
                          }
                          title={`${s.id}: ${s.layout} (${s.startSec.toFixed(2)}s–${s.endSec.toFixed(2)}s)`}
                        >
                          <div
                            className="nle-trim-handle left"
                            onPointerDown={(e) =>
                              startClipDrag(e, "trim-start", "scene", s.id, s.startSec, s.endSec, lane)
                            }
                          />
                          <div className="nle-clip-stack">
                            <span className="nle-clip-label">
                              {s.layout === "broll-cutaway"
                                ? `B-Roll: ${s.brollLabel || "Cutaway"}`
                                : s.layout === "editorial-split"
                                  ? "Split Canvas"
                                  : "Full Frame"}
                            </span>
                            <span className="nle-clip-tag">
                              {(s.endSec - s.startSec).toFixed(1)}s
                            </span>
                          </div>
                          <div
                            className="nle-trim-handle right"
                            onPointerDown={(e) =>
                              startClipDrag(e, "trim-end", "scene", s.id, s.startSec, s.endSec, lane)
                            }
                          />
                        </div>
                      );
                    })}
                  </div>

                  {/* TRACK 4: SFX (dynamic multi-lane, 1..N rows automatically + manual!) */}
                  <div
                    className="nle-lane lane-sfx"
                    style={{ height: packedSfx.totalLanes * TRACK_ROW_HEIGHT.sfx }}
                  >
                    {Array.from({ length: packedSfx.totalLanes - 1 }, (_, i) => (
                      <div
                        key={`div-sfx-${i}`}
                        className="nle-sublane-divider"
                        style={{ top: (i + 1) * TRACK_ROW_HEIGHT.sfx }}
                      />
                    ))}
                    {packedSfx.items.map(({ item: ev, left, width, lane }) => {
                      const sel =
                        selection?.kind === "sfx" && selection.id === ev.id;
                      const top = lane * TRACK_ROW_HEIGHT.sfx + 5;
                      const height = TRACK_ROW_HEIGHT.sfx - 10;
                      return (
                        <div
                          key={ev.id}
                          className={`nle-clip sfx ${sel ? "selected" : ""}`}
                          style={{ left, width, top, height }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelection({ kind: "sfx", id: ev.id });
                            if (!lastPointerDraggedRef.current) {
                              seekTo(ev.timeSec);
                            } else {
                              lastPointerDraggedRef.current = false;
                            }
                          }}
                          onPointerDown={(e) =>
                            startClipDrag(
                              e,
                              "move",
                              "sfx",
                              ev.id,
                              ev.timeSec,
                              ev.timeSec + 0.5,
                              lane
                            )
                          }
                          title={`${ev.type} @ ${ev.timeSec.toFixed(2)}s`}
                        >
                          <span className="nle-clip-label">{ev.type}</span>
                        </div>
                      );
                    })}
                  </div>

                  {/* MAGNETIC SNAP ALIGNMENT GUIDE LINE */}
                  {snapGuideSec != null && (
                    <div
                      className="nle-snap-guide"
                      style={{ left: snapGuideSec * pxPerSec }}
                    />
                  )}

                  {/* RED PLAYHEAD LINE */}
                  <div
                    className="nle-playhead"
                    style={{ left: currentTimeSec * pxPerSec }}
                  >
                    <div
                      className="nle-playhead-head"
                      onPointerDown={startScrub}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* PRO DARK INTERACTIVE MINIMAP SCROLLBAR (replaces ugly native white scrollbar!) */}
            <div className="nle-minimap-row">
              <div className="nle-minimap-label">NAVIGASI</div>
              <div className="nle-minimap-controls">
                <button
                  type="button"
                  className="nle-pan-btn"
                  onClick={() => scrollTimelineBy(-Math.round(viewportWidthPx * 0.55))}
                  title="Geser timeline ke kiri"
                >
                  <ChevronLeft size={14} />
                </button>

                <div
                  className="nle-minimap-bar"
                  ref={minimapBarRef}
                  onPointerDown={(e) => startMinimapDrag(e, false)}
                  title="Geser atau klik untuk berpindah bagian timeline (Mouse Wheel juga bisa geser kiri/kanan)"
                >
                  {/* Mini scene & graphic overview bars */}
                  {timeline.scenes.map((s) => (
                    <div
                      key={`mm-s-${s.id}`}
                      className={`nle-mm-scene ${s.layout === "editorial-split" ? "split" : ""}`}
                      style={{
                        left: `${(s.startSec / durationSec) * 100}%`,
                        width: `${Math.max(1, ((s.endSec - s.startSec) / durationSec) * 100)}%`,
                      }}
                    />
                  ))}
                  {timeline.graphics.map((g) => (
                    <div
                      key={`mm-g-${g.id}`}
                      className="nle-mm-graphic"
                      style={{
                        left: `${(g.startSec / durationSec) * 100}%`,
                        width: `${Math.max(0.8, ((g.endSec - g.startSec) / durationSec) * 100)}%`,
                      }}
                    />
                  ))}
                  {/* Red playhead needle on minimap */}
                  <div
                    className="nle-mm-playhead"
                    style={{ left: `${(currentTimeSec / durationSec) * 100}%` }}
                  />

                  {/* Smooth Draggable Dark Studio Thumb */}
                  <div
                    className="nle-minimap-thumb"
                    style={{
                      left: `${thumbLeftPct}%`,
                      width: `${thumbWidthPct}%`,
                    }}
                    onPointerDown={(e) => startMinimapDrag(e, true)}
                  >
                    <span className="nle-mm-grip" />
                  </div>
                </div>

                <button
                  type="button"
                  className="nle-pan-btn"
                  onClick={() => scrollTimelineBy(Math.round(viewportWidthPx * 0.55))}
                  title="Geser timeline ke kanan"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="card" style={{ padding: 32, textAlign: "center", color: "var(--muted)" }}>
          Memuat timeline proyek...
        </div>
      )}
    </div>
  );
};
