import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Expand,
  Film,
  Minus,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Scissors,
  Sparkles,
} from "lucide-react";
import type {
  GraphicOverlay,
  MasterSourceInfo,
  TimelineEDL,
} from "../types";
import { packTimelineLanes } from "./nle/timelineLanes";

function fmtTime(sec: number, showTenths = true): string {
  const neg = sec < 0;
  const s = Math.abs(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const secStr = showTenths
    ? rem.toFixed(1).padStart(4, "0")
    : String(Math.floor(rem)).padStart(2, "0");
  const core =
    h > 0
      ? `${h}:${String(m).padStart(2, "0")}:${secStr}`
      : `${String(m).padStart(2, "0")}:${secStr}`;
  return neg ? `-${core}` : core;
}

function parseTimeStr(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  const parts = t.split(":").map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function graphicLabel(g: GraphicOverlay): string {
  switch (g.type) {
    case "keyword-callout":
      return g.primaryText || "Hook Judul";
    case "floating-insight":
      return g.title || "Insight";
    case "process-flow":
      return g.title || "Alur Proses";
    case "animated-metric":
      return `${g.prefix ?? ""}${g.toValue}${g.suffix ?? ""}`;
    case "comparison-card":
      return g.title || `${g.left.tag} vs ${g.right.tag}`;
    case "chapter-pill":
      return `${g.number} ${g.label}`;
    case "chat-sequence":
      return g.header || "Chat UI";
    case "cta-prompt":
      return `CTA: ${g.keyword}`;
  }
}

type DragState =
  | { kind: "scrub" }
  | { kind: "trim-start"; origStart: number; origEnd: number; startX: number }
  | { kind: "trim-end"; origStart: number; origEnd: number; startX: number }
  | { kind: "trim-move"; origStart: number; origEnd: number; startX: number }
  | {
      kind: "graphic";
      id: string;
      mode: "move" | "trim-start" | "trim-end";
      origStart: number;
      origEnd: number;
      origLane: number;
      startX: number;
      startY: number;
    };

export const InlineVideoTimeline: React.FC<{
  timeline: TimelineEDL;
  masterSource?: MasterSourceInfo | null;
  currentTimeSec: number;
  isPlaying: boolean;
  busy: boolean;
  onSeek: (sec: number) => void;
  onTogglePlay: () => void;
  onPreviewRangeChange?: (startSec: number, endSec: number) => void;
  onUpdateGraphics: (graphics: GraphicOverlay[]) => void;
  onApplyTrim: (startSec: number, endSec: number, renderAfter: boolean) => Promise<void>;
  onAdjustMasterWindow: (
    startSec: number,
    endSec: number,
    renderAfter: boolean
  ) => Promise<void>;
}> = ({
  timeline,
  masterSource,
  currentTimeSec,
  isPlaying,
  busy,
  onSeek,
  onTogglePlay,
  onPreviewRangeChange,
  onUpdateGraphics,
  onApplyTrim,
  onAdjustMasterWindow,
}) => {
  const dur = Math.max(0.5, timeline.durationSec);
  const canExtendMaster = Boolean(masterSource?.hasMaster);

  // Headroom wing size (seconds of extra master footage visible on left & right of current clip!)
  const [wingCapSec, setWingCapSec] = useState(25);
  const maxExtendBefore = canExtendMaster
    ? Math.max(0, masterSource!.windowStartSec)
    : 0;
  const maxExtendAfter = canExtendMaster
    ? Math.max(0, masterSource!.masterDurationSec - masterSource!.windowEndSec)
    : 0;

  const leftWingSec = canExtendMaster ? Math.min(wingCapSec, maxExtendBefore) : 0;
  const rightWingSec = canExtendMaster ? Math.min(wingCapSec, maxExtendAfter) : 0;

  // Timeline visual range in clip-relative seconds: [-leftWingSec .. dur + rightWingSec]
  const viewMin = -leftWingSec;
  const viewMax = dur + rightWingSec;
  const totalSpan = Math.max(1, viewMax - viewMin);

  // trimStart can go NEGATIVE (extending earlier into master footage!)
  // trimEnd can go > dur (extending later into master footage!)
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(dur);
  const [showMasterPanel, setShowMasterPanel] = useState(false);
  const [manualSceneLanes, setManualSceneLanes] = useState(1);
  const [manualGraphicLanes, setManualGraphicLanes] = useState(1);
  const [pinnedGraphicLanes, setPinnedGraphicLanes] = useState<Record<string, number>>({});
  const [snapGuideSec, setSnapGuideSec] = useState<number | null>(null);

  // Synced manual master inputs
  const [masterStartText, setMasterStartText] = useState(
    fmtTime(masterSource?.windowStartSec ?? 0, false)
  );
  const [masterEndText, setMasterEndText] = useState(
    fmtTime(masterSource?.windowEndSec ?? dur, false)
  );

  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const lastPointerXRef = useRef<number | null>(null);
  const lastAutoSeekMsRef = useRef<number>(0);
  const trimStateRef = useRef({
    wingCapSec: 25,
    trimStart: 0,
    trimEnd: dur,
  });
  trimStateRef.current = { wingCapSec, trimStart, trimEnd };
  const [dragInfo, setDragInfo] = useState<string | null>(null);

  useEffect(() => {
    setTrimStart(0);
    setTrimEnd(timeline.durationSec);
    setWingCapSec(25);
    setManualSceneLanes(1);
    setManualGraphicLanes(1);
    setPinnedGraphicLanes({});
    onPreviewRangeChange?.(0, timeline.durationSec);
  }, [timeline.projectId, timeline.durationSec]);

  useEffect(() => {
    onPreviewRangeChange?.(trimStart, trimEnd);
  }, [trimStart, trimEnd]);

  useEffect(() => {
    if (masterSource) {
      const mStart = Math.max(0, masterSource.windowStartSec + trimStart);
      const mEnd = Math.min(
        masterSource.masterDurationSec,
        masterSource.windowStartSec + trimEnd
      );
      setMasterStartText(fmtTime(mStart, false));
      setMasterEndText(fmtTime(mEnd, false));
    }
  }, [
    timeline.projectId,
    masterSource?.windowStartSec,
    masterSource?.windowEndSec,
    masterSource?.masterDurationSec,
    trimStart,
    trimEnd,
  ]);

  const secToPct = (sec: number) =>
    Math.max(0, Math.min(100, ((sec - viewMin) / totalSpan) * 100));

  const clientXToRelSec = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Number((viewMin + frac * totalSpan).toFixed(2));
  };

  const isTrimDirty = Math.abs(trimStart) > 0.05 || Math.abs(trimEnd - dur) > 0.05;
  const isExtending = trimStart < -0.05 || trimEnd > dur + 0.05;
  const trimDur = Math.max(0, trimEnd - trimStart);
  const trimDelta = trimDur - dur;

  // Silky 60fps proportional-speed Auto-Expand when holding trim handle near left/right edge:
  // Gentle precision speed (~2.5–5s/s) right at the border so you can stop on the exact second,
  // smoothly accelerating only if pushed further past the edge!
  useEffect(() => {
    if (!canExtendMaster) return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const drag = dragRef.current;
      const rect = trackRef.current?.getBoundingClientRect();
      const px = lastPointerXRef.current;

      if (drag && rect && px != null) {
        const edgeZone = 44;
        const { wingCapSec: curCap, trimStart: curStart, trimEnd: curEnd } =
          trimStateRef.current;

        const rightDepth = px - (rect.right - edgeZone);
        const leftDepth = rect.left + edgeZone - px;

        const calcRate = (depthPx: number) => {
          const p = Math.max(0.05, Math.min(1.6, depthPx / edgeZone));
          return 2.4 + 14.0 * p * p; // ~2.5s/s at gentle touch -> ~16s/s at border -> ~38s/s pushed far out
        };

        const throttledSeek = (t: number) => {
          if (now - lastAutoSeekMsRef.current >= 110) {
            lastAutoSeekMsRef.current = now;
            onSeek(t);
          }
        };

        if (drag.kind === "trim-end" && rightDepth > 0 && curEnd < dur + maxExtendAfter) {
          const delta = calcRate(rightDepth) * dt;
          const nextEnd = Number(Math.min(dur + maxExtendAfter, curEnd + delta).toFixed(2));
          const neededCap = Math.min(maxExtendAfter, Math.max(curCap, nextEnd - dur + 3.5));
          trimStateRef.current.trimEnd = nextEnd;
          trimStateRef.current.wingCapSec = neededCap;
          if (neededCap > curCap + 0.02) setWingCapSec(neededCap);
          setTrimEnd(nextEnd);
          throttledSeek(nextEnd);
          setDragInfo(
            `Akhir +${(nextEnd - dur).toFixed(1)}s • Durasi ${fmtTime(nextEnd - curStart)}`
          );
        } else if (drag.kind === "trim-start" && leftDepth > 0 && curStart > -maxExtendBefore) {
          const delta = calcRate(leftDepth) * dt;
          const nextStart = Number(Math.max(-maxExtendBefore, curStart - delta).toFixed(2));
          const neededCap = Math.min(maxExtendBefore, Math.max(curCap, Math.abs(nextStart) + 3.5));
          trimStateRef.current.trimStart = nextStart;
          trimStateRef.current.wingCapSec = neededCap;
          if (neededCap > curCap + 0.02) setWingCapSec(neededCap);
          setTrimStart(nextStart);
          throttledSeek(nextStart);
          setDragInfo(
            `Awal +${Math.abs(nextStart).toFixed(1)}s • Durasi ${fmtTime(curEnd - nextStart)}`
          );
        } else if (drag.kind === "trim-move") {
          const span = curEnd - curStart;
          if (rightDepth > 0 && curEnd < dur + maxExtendAfter) {
            const delta = calcRate(rightDepth) * dt;
            const nextEnd = Number(Math.min(dur + maxExtendAfter, curEnd + delta).toFixed(2));
            const nextStart = Number((nextEnd - span).toFixed(2));
            const neededCap = Math.min(maxExtendAfter, Math.max(curCap, nextEnd - dur + 3.5));
            trimStateRef.current.trimStart = nextStart;
            trimStateRef.current.trimEnd = nextEnd;
            trimStateRef.current.wingCapSec = neededCap;
            if (neededCap > curCap + 0.02) setWingCapSec(neededCap);
            setTrimStart(nextStart);
            setTrimEnd(nextEnd);
            throttledSeek(nextEnd);
            setDragInfo(`Geser kanan • Durasi ${fmtTime(span)}`);
          } else if (leftDepth > 0 && curStart > -maxExtendBefore) {
            const delta = calcRate(leftDepth) * dt;
            const nextStart = Number(Math.max(-maxExtendBefore, curStart - delta).toFixed(2));
            const nextEnd = Number((nextStart + span).toFixed(2));
            const neededCap = Math.min(maxExtendBefore, Math.max(curCap, Math.abs(nextStart) + 3.5));
            trimStateRef.current.trimStart = nextStart;
            trimStateRef.current.trimEnd = nextEnd;
            trimStateRef.current.wingCapSec = neededCap;
            if (neededCap > curCap + 0.02) setWingCapSec(neededCap);
            setTrimStart(nextStart);
            setTrimEnd(nextEnd);
            throttledSeek(nextStart);
            setDragInfo(`Geser kiri • Durasi ${fmtTime(span)}`);
          }
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [canExtendMaster, maxExtendBefore, maxExtendAfter, dur, onSeek]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      const rect = trackRef.current?.getBoundingClientRect();
      if (!drag || !rect || rect.width <= 0) return;
      lastPointerXRef.current = e.clientX;

      if (drag.kind === "scrub") {
        const minScrub = canExtendMaster ? -leftWingSec : 0;
        const maxScrub = canExtendMaster ? dur + rightWingSec : dur;
        const t = Math.max(minScrub, Math.min(maxScrub, clientXToRelSec(e.clientX)));
        onSeek(t);
        setDragInfo(`Playhead ${fmtTime(t)}`);
        return;
      }

      const dxSec = ((e.clientX - drag.startX) / rect.width) * totalSpan;
      const edgeZone = 44;

      if (drag.kind === "trim-start") {
        // When inside the edge auto-expand zone, let the 60fps RAF loop glide smoothly without jumping!
        if (canExtendMaster && e.clientX <= rect.left + edgeZone && trimStateRef.current.trimStart > -maxExtendBefore) {
          return;
        }
        const pointerSec = clientXToRelSec(e.clientX);
        const minAllowed = -leftWingSec;
        const maxAllowed = trimEnd - 1.5;
        const next = Number(
          Math.max(minAllowed, Math.min(maxAllowed, pointerSec)).toFixed(2)
        );
        setTrimStart(next);
        onSeek(next);
        const diffLabel =
          next < -0.05
            ? `+${Math.abs(next).toFixed(1)}s awal`
            : next > 0.05
              ? `-${next.toFixed(1)}s awal`
              : "0.0s";
        setDragInfo(`Awal ${diffLabel} • Durasi ${fmtTime(trimEnd - next)}`);
      } else if (drag.kind === "trim-end") {
        if (canExtendMaster && e.clientX >= rect.right - edgeZone && trimStateRef.current.trimEnd < dur + maxExtendAfter) {
          return;
        }
        const pointerSec = clientXToRelSec(e.clientX);
        const minAllowed = trimStart + 1.5;
        const maxAllowed = dur + rightWingSec;
        const next = Number(
          Math.max(minAllowed, Math.min(maxAllowed, pointerSec)).toFixed(2)
        );
        setTrimEnd(next);
        onSeek(next);
        const extra = next - dur;
        const diffLabel =
          extra > 0.05
            ? `+${extra.toFixed(1)}s akhir`
            : extra < -0.05
              ? `${extra.toFixed(1)}s akhir`
              : "0.0s";
        setDragInfo(`Akhir ${diffLabel} • Durasi ${fmtTime(next - trimStart)}`);
      } else if (drag.kind === "trim-move") {
        const span = drag.origEnd - drag.origStart;
        const minStart = -leftWingSec;
        const maxStart = dur + rightWingSec - span;
        const nextStart = Number(
          Math.max(minStart, Math.min(maxStart, drag.origStart + dxSec)).toFixed(2)
        );
        const nextEnd = Number((nextStart + span).toFixed(2));
        setTrimStart(nextStart);
        setTrimEnd(nextEnd);
        onSeek(nextStart);
        const shift = nextStart;
        setDragInfo(
          `Geser ${shift >= 0 ? "+" : ""}${shift.toFixed(1)}s • Durasi ${fmtTime(span)}`
        );
      } else if (drag.kind === "graphic") {
        let nextS = drag.origStart;
        let nextE = drag.origEnd;
        const span = drag.origEnd - drag.origStart;
        const useSnap = !e.altKey;
        const snapTolSec = Math.max(0.15, (totalSpan * 10) / Math.max(200, rect.width));
        const targets: number[] = [0, dur, currentTimeSec];
        for (const s of timeline.scenes) targets.push(s.startSec, s.endSec);
        for (const c of timeline.captions) targets.push(c.startSec, c.endSec);
        for (const g of timeline.graphics) {
          if (g.id !== drag.id) targets.push(g.startSec, g.endSec);
        }
        const snapVal = (v: number): number | null => {
          if (!useSnap) return null;
          let best: number | null = null;
          let bestD = snapTolSec;
          for (const t of targets) {
            const d = Math.abs(v - t);
            if (d <= bestD) {
              bestD = d;
              best = t;
            }
          }
          return best;
        };
        let snappedAt: number | null = null;

        if (drag.mode === "move") {
          nextS = Number(
            Math.max(0, Math.min(dur - span, drag.origStart + dxSec)).toFixed(2)
          );
          nextE = Number((nextS + span).toFixed(2));
          const sSnap = snapVal(nextS);
          const eSnap = snapVal(nextE);
          if (sSnap != null && (eSnap == null || Math.abs(nextS - sSnap) <= Math.abs(nextE - eSnap))) {
            nextS = Number(Math.max(0, Math.min(dur - span, sSnap)).toFixed(2));
            nextE = Number((nextS + span).toFixed(2));
            snappedAt = nextS;
          } else if (eSnap != null) {
            nextE = Number(Math.max(span, Math.min(dur, eSnap)).toFixed(2));
            nextS = Number((nextE - span).toFixed(2));
            snappedAt = nextE;
          }
          const laneShift = Math.round((e.clientY - drag.startY) / 28);
          if (laneShift !== 0) {
            const targetLane = Math.max(
              0,
              Math.min(Math.max(manualGraphicLanes, 1) + 4, drag.origLane + laneShift)
            );
            setPinnedGraphicLanes((prev) =>
              prev[drag.id] === targetLane ? prev : { ...prev, [drag.id]: targetLane }
            );
          }
        } else if (drag.mode === "trim-start") {
          nextS = Number(
            Math.max(0, Math.min(drag.origEnd - 0.6, drag.origStart + dxSec)).toFixed(2)
          );
          const sSnap = snapVal(nextS);
          if (sSnap != null && sSnap >= 0 && sSnap <= drag.origEnd - 0.6) {
            nextS = Number(sSnap.toFixed(2));
            snappedAt = nextS;
          }
        } else {
          nextE = Number(
            Math.min(dur, Math.max(drag.origStart + 0.6, drag.origEnd + dxSec)).toFixed(2)
          );
          const eSnap = snapVal(nextE);
          if (eSnap != null && eSnap >= drag.origStart + 0.6 && eSnap <= dur) {
            nextE = Number(eSnap.toFixed(2));
            snappedAt = nextE;
          }
        }
        setSnapGuideSec(snappedAt);
        setDragInfo(`Grafis: ${fmtTime(nextS)} – ${fmtTime(nextE)}${snappedAt != null ? " • SNAP" : ""}`);
        onUpdateGraphics(
          timeline.graphics.map((g) =>
            g.id === drag.id ? { ...g, startSec: nextS, endSec: nextE } : g
          )
        );
      }
    };

    const onUp = () => {
      if (dragRef.current) {
        // Snap final preview video frame accurately to the exact stopped handle position!
        if (dragRef.current.kind === "trim-end") {
          onSeek(trimStateRef.current.trimEnd);
        } else if (dragRef.current.kind === "trim-start") {
          onSeek(trimStateRef.current.trimStart);
        }
        dragRef.current = null;
        lastPointerXRef.current = null;
        setDragInfo(null);
        setSnapGuideSec(null);
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [
    dur,
    leftWingSec,
    rightWingSec,
    totalSpan,
    timeline.graphics,
    timeline.scenes,
    timeline.captions,
    currentTimeSec,
    manualGraphicLanes,
    canExtendMaster,
    wingCapSec,
    maxExtendBefore,
    maxExtendAfter,
    trimStart,
    trimEnd,
    onSeek,
    onUpdateGraphics,
  ]);

  // Dynamic zero-overlap multi-lane packing for Inline Timeline (Scene + Motion Graphics)
  const packedInlineScenes = useMemo(() => {
    return packTimelineLanes(
      timeline.scenes.map((sc) => {
        const l = Math.max(0, Math.min(100, ((sc.startSec - viewMin) / totalSpan) * 100));
        const r = Math.max(0, Math.min(100, ((sc.endSec - viewMin) / totalSpan) * 100));
        return { item: sc, id: sc.id, left: l, width: Math.max(0.5, r - l) };
      }),
      { gap: 0.15, manualLanes: manualSceneLanes }
    );
  }, [timeline.scenes, viewMin, totalSpan, manualSceneLanes]);

  const packedInlineGraphics = useMemo(() => {
    return packTimelineLanes(
      timeline.graphics.map((g) => {
        const l = Math.max(0, Math.min(100, ((g.startSec - viewMin) / totalSpan) * 100));
        const r = Math.max(0, Math.min(100, ((g.endSec - viewMin) / totalSpan) * 100));
        return {
          item: g,
          id: g.id,
          left: l,
          width: Math.max(1.8, r - l),
          preferredLane: pinnedGraphicLanes[g.id],
        };
      }),
      { gap: 0.35, manualLanes: manualGraphicLanes }
    );
  }, [timeline.graphics, viewMin, totalSpan, manualGraphicLanes, pinnedGraphicLanes]);

  const handleApplyUnified = async (renderAfter: boolean) => {
    if (isExtending && masterSource?.hasMaster) {
      const mStart = Math.max(0, masterSource.windowStartSec + trimStart);
      const mEnd = Math.min(
        masterSource.masterDurationSec,
        Math.max(mStart + 3, masterSource.windowStartSec + trimEnd)
      );
      await onAdjustMasterWindow(mStart, mEnd, renderAfter);
    } else {
      await onApplyTrim(
        Math.max(0, trimStart),
        Math.min(dur, trimEnd),
        renderAfter
      );
    }
  };

  const nudgeHandles = (dStart: number, dEnd: number) => {
    // Auto-expand wings if user clicks +5s/+10s beyond current wing width
    const desiredStart = trimStart + dStart;
    const desiredEnd = trimEnd + dEnd;
    if (canExtendMaster) {
      const neededWing = Math.max(
        wingCapSec,
        desiredStart < 0 ? Math.ceil(Math.abs(desiredStart) + 10) : wingCapSec,
        desiredEnd > dur ? Math.ceil(desiredEnd - dur + 10) : wingCapSec
      );
      if (neededWing > wingCapSec) setWingCapSec(Math.min(180, neededWing));
    }
    const minS = canExtendMaster ? -maxExtendBefore : 0;
    const maxE = canExtendMaster ? dur + maxExtendAfter : dur;
    const ns = Number(Math.max(minS, Math.min(desiredEnd - 1.5, desiredStart)).toFixed(2));
    const ne = Number(Math.min(maxE, Math.max(ns + 1.5, desiredEnd)).toFixed(2));
    setTrimStart(ns);
    setTrimEnd(ne);
    // Live-preview the newly added/trimmed boundary immediately!
    onSeek(dStart !== 0 ? ns : ne);
  };

  const applyManualMasterRange = async (renderAfter: boolean) => {
    if (!masterSource) return;
    const parsedS = parseTimeStr(masterStartText);
    const parsedE = parseTimeStr(masterEndText);
    const s = parsedS ?? Math.max(0, masterSource.windowStartSec + trimStart);
    const e = parsedE ?? Math.min(masterSource.masterDurationSec, masterSource.windowStartSec + trimEnd);
    const ns = Math.max(0, Math.min(masterSource.masterDurationSec - 3, s));
    const ne = Math.min(masterSource.masterDurationSec, Math.max(ns + 3, e));
    await onAdjustMasterWindow(ns, ne, renderAfter);
  };

  // Ruler ticks spanning [-leftWingSec .. dur + rightWingSec]
  const tickStep = totalSpan <= 25 ? 5 : totalSpan <= 90 ? 10 : totalSpan <= 180 ? 20 : 30;
  const ticks: number[] = [];
  const firstTick = Math.ceil(viewMin / tickStep) * tickStep;
  for (let t = firstTick; t <= viewMax + 0.01; t += tickStep) {
    ticks.push(Number(t.toFixed(1)));
  }

  const clipZeroPct = secToPct(0);
  const clipEndPct = secToPct(dur);
  const playheadPct = secToPct(
    Math.max(viewMin, Math.min(viewMax, currentTimeSec))
  );
  const startPct = secToPct(trimStart);
  const endPct = secToPct(trimEnd);

  return (
    <div className="card" style={{ padding: "14px 16px" }}>
      {/* HEADER TOOLBAR */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
          marginBottom: 11,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            style={{ padding: "6px 10px" }}
            onClick={onTogglePlay}
            title="Putar / Jeda video"
          >
            {isPlaying ? <Pause size={13} /> : <Play size={13} />}
          </button>
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 12.5,
              fontWeight: 700,
              color: "var(--text)",
            }}
          >
            {fmtTime(currentTimeSec)}{" "}
            <span style={{ color: "var(--muted)", fontWeight: 500 }}>
              / {fmtTime(dur)}
            </span>
          </span>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              const next = Math.max(0, Math.min(trimEnd - 1.5, Number(currentTimeSec.toFixed(2))));
              setTrimStart(next);
            }}
            title="Set awal klip di posisi playhead"
          >
            <Scissors size={12} /> Set Awal
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              const next = Math.min(dur, Math.max(trimStart + 1.5, Number(currentTimeSec.toFixed(2))));
              setTrimEnd(next);
            }}
            title="Set akhir klip di posisi playhead"
          >
            <Scissors size={12} /> Set Akhir
          </button>

          {canExtendMaster && (
            <>
              <button
                type="button"
                className="btn btn-sm"
                style={{ color: "var(--success-ink)", borderColor: "rgba(46,168,119,0.4)" }}
                disabled={maxExtendBefore <= 0.5}
                onClick={() => nudgeHandles(-5, 0)}
                title="Tambah 5 detik di bagian awal dari footage asli"
              >
                <Plus size={11} /> 5s Awal
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ color: "var(--success-ink)", borderColor: "rgba(46,168,119,0.4)" }}
                disabled={maxExtendAfter <= 0.5}
                onClick={() => nudgeHandles(0, 5)}
                title="Tambah 5 detik di bagian akhir dari footage asli"
              >
                <Plus size={11} /> 5s Akhir
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  setWingCapSec((w) => (w >= 90 ? 25 : w === 25 ? 60 : 90))
                }
                title="Perlebar ruang tarik kiri/kanan pada timeline"
              >
                <Expand size={11} /> Ruang ±{wingCapSec}s
              </button>
            </>
          )}

          {dragInfo && (
            <span
              style={{
                padding: "3px 9px",
                borderRadius: 6,
                background: "rgba(217, 107, 56, 0.2)",
                border: "1px solid rgba(217, 107, 56, 0.5)",
                color: "var(--accent-ink)",
                fontSize: 11.5,
                fontFamily: "var(--font-mono)",
                fontWeight: 700,
              }}
            >
              {dragInfo}
            </span>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          {canExtendMaster && (
            <button
              type="button"
              className={`btn btn-sm ${showMasterPanel ? "btn-primary" : ""}`}
              onClick={() => setShowMasterPanel((v) => !v)}
              title="Input angka mm:ss bebas dari seluruh rekaman asli"
            >
              Rentang mm:ss
            </button>
          )}
          {isTrimDirty && (
            <>
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={() => {
                  setTrimStart(0);
                  setTrimEnd(dur);
                }}
              >
                <RotateCcw size={12} /> Reset
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={() => void handleApplyUnified(false)}
              >
                {isExtending ? (
                  <>
                    <Plus size={12} /> Terapkan ({fmtTime(trimDur)})
                  </>
                ) : (
                  <>
                    <Scissors size={12} /> Potong ({fmtTime(trimDur)})
                  </>
                )}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={busy}
                onClick={() => void handleApplyUnified(true)}
              >
                <RefreshCw size={12} />{" "}
                {isExtending ? "Terapkan & Render Ulang" : "Potong & Render Ulang"}
              </button>
            </>
          )}
        </div>
      </div>

      {/* INTERACTIVE VISUAL TIMELINE WITH LEFT/RIGHT EXTENDABLE MASTER WINGS */}
      <div
        ref={trackRef}
        style={{
          position: "relative",
          borderRadius: 10,
          background: "var(--track-bg)",
          border: "1px solid var(--border-strong)",
          padding: "0 0 8px 0",
          userSelect: "none",
          overflow: "hidden",
        }}
      >
        {/* 1. CLICKABLE TIME RULER */}
        <div
          onPointerDown={(e) => {
            dragRef.current = { kind: "scrub" };
            const minScrub = canExtendMaster ? -leftWingSec : 0;
            const maxScrub = canExtendMaster ? dur + rightWingSec : dur;
            const t = Math.max(minScrub, Math.min(maxScrub, clientXToRelSec(e.clientX)));
            onSeek(t);
          }}
          style={{
            position: "relative",
            height: 24,
            background: "var(--ruler-bg)",
            borderBottom: "1px solid var(--border)",
            cursor: "ew-resize",
          }}
        >
          {ticks.map((t, idx) => {
            const leftPct = secToPct(t);
            const isExtraWing = t < 0 || t > dur;
            return (
              <div
                key={idx}
                style={{
                  position: "absolute",
                  left: `${leftPct}%`,
                  top: 0,
                  bottom: 0,
                  borderLeft: `1px solid ${isExtraWing ? "rgba(108,227,177,0.22)" : "rgba(255,255,255,0.12)"}`,
                  paddingLeft: 4,
                  fontSize: 10,
                  fontFamily: "var(--font-mono)",
                  color: isExtraWing ? "var(--success-ink)" : "var(--muted)",
                  lineHeight: "24px",
                  pointerEvents: "none",
                }}
              >
                {leftPct < 94
                  ? t < 0
                    ? `${t}s`
                    : t > dur
                      ? `+${Math.round(t - dur)}s`
                      : fmtTime(t, false)
                  : ""}
              </div>
            );
          })}
        </div>

        {/* 2. VIDEO TRIM & EXTEND TRACK (auto-expands if scenes overlap + manual +/-) */}
        <div
          style={{
            position: "relative",
            height: Math.max(46, packedInlineScenes.totalLanes * 34 + 12),
            marginTop: 6,
            background: "rgba(255,255,255,0.02)",
          }}
        >
          {Array.from({ length: packedInlineScenes.totalLanes - 1 }, (_, i) => (
            <div
              key={`is-div-${i}`}
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: (i + 1) * 34 + 4,
                borderTop: "1px dashed rgba(255,255,255,0.08)",
                pointerEvents: "none",
              }}
            />
          ))}
          <div
            style={{
              position: "absolute",
              right: 6,
              top: 4,
              display: "inline-flex",
              gap: 3,
              zIndex: 9,
            }}
          >
            <button
              type="button"
              className="nle-lane-btn"
              onClick={(e) => {
                e.stopPropagation();
                setManualSceneLanes((v) =>
                  Math.min(6, Math.max(v, packedInlineScenes.totalLanes) + 1)
                );
              }}
              title="Tambah baris track scene manual"
            >
              <Plus size={10} />
            </button>
            {packedInlineScenes.totalLanes > packedInlineScenes.usedLanes && (
              <button
                type="button"
                className="nle-lane-btn remove"
                onClick={(e) => {
                  e.stopPropagation();
                  setManualSceneLanes((v) =>
                    Math.max(1, Math.min(v, packedInlineScenes.totalLanes) - 1)
                  );
                }}
                title="Hapus baris track scene kosong"
              >
                <Minus size={10} />
              </button>
            )}
          </div>
          {/* Left Extra Raw Footage Wing (-leftWingSec .. 0) */}
          {leftWingSec > 0 && (
            <div
              style={{
                position: "absolute",
                left: 0,
                width: `${clipZeroPct}%`,
                top: 4,
                bottom: 4,
                background:
                  "repeating-linear-gradient(-45deg, rgba(108,227,177,0.06), rgba(108,227,177,0.06) 6px, rgba(108,227,177,0.02) 6px, rgba(108,227,177,0.02) 12px)",
                borderRight: "1px dashed rgba(108,227,177,0.45)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 10,
                fontWeight: 700,
                color: "rgba(108,227,177,0.65)",
                pointerEvents: "none",
              }}
            >
              {clipZeroPct > 11 ? "◀ Tarik +Awal" : "◀"}
            </div>
          )}

          {/* Right Extra Raw Footage Wing (dur .. dur + rightWingSec) */}
          {rightWingSec > 0 && (
            <div
              style={{
                position: "absolute",
                left: `${clipEndPct}%`,
                right: 0,
                top: 4,
                bottom: 4,
                background:
                  "repeating-linear-gradient(-45deg, rgba(108,227,177,0.06), rgba(108,227,177,0.06) 6px, rgba(108,227,177,0.02) 6px, rgba(108,227,177,0.02) 12px)",
                borderLeft: "1px dashed rgba(108,227,177,0.45)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 10,
                fontWeight: 700,
                color: "rgba(108,227,177,0.65)",
                pointerEvents: "none",
              }}
            >
              {100 - clipEndPct > 11 ? "Tarik +Akhir ▶" : "▶"}
            </div>
          )}

          {/* Current Clip Scene Blocks mapped cleanly into [0 .. dur] (auto-expands if overlapping!) */}
          {packedInlineScenes.items.map(({ item: sc, left: l, width: w, lane }) => {
            const isSplit = sc.layout === "editorial-split";
            const isBroll = sc.layout === "broll-cutaway";
            const rowH = 34;
            return (
              <div
                key={sc.id}
                onClick={() => onSeek(sc.startSec)}
                title={`${isBroll ? `B-Roll: ${sc.brollLabel || "Cutaway"}` : isSplit ? "Cutaway / Grafis" : "Monolog 9:16"} (${fmtTime(sc.startSec)} – ${fmtTime(sc.endSec)})`}
                style={{
                  position: "absolute",
                  left: `${l}%`,
                  width: `${w}%`,
                  top: lane * rowH + 5,
                  height: rowH - 10,
                  borderRadius: 5,
                  background: isBroll
                    ? "rgba(245, 201, 105, 0.2)"
                    : isSplit
                      ? "rgba(110, 168, 254, 0.2)"
                      : "rgba(108, 227, 177, 0.14)",
                  border: `1px solid ${isBroll ? "rgba(245,201,105,0.45)" : isSplit ? "rgba(110,168,254,0.35)" : "rgba(108,227,177,0.28)"}`,
                  display: "flex",
                  alignItems: "center",
                  paddingLeft: 7,
                  fontSize: 10.5,
                  fontWeight: 700,
                  color: isBroll ? "#fde68a" : isSplit ? "#a8ccff" : "#9ae6c7",
                  overflow: "hidden",
                  whiteSpace: "nowrap",
                  cursor: "pointer",
                }}
              >
                <Film size={10} style={{ marginRight: 4, flexShrink: 0 }} />
                {w > 8 ? (isBroll ? sc.brollLabel || "B-Roll" : isSplit ? "Cutaway" : "Monolog") : ""}
              </div>
            );
          })}

          {/* Highlighted GREEN extension zones when dragged OUTWARD past [0 .. dur] */}
          {trimStart < -0.05 && (
            <div
              style={{
                position: "absolute",
                left: `${startPct}%`,
                width: `${Math.max(0.5, clipZeroPct - startPct)}%`,
                top: 4,
                bottom: 4,
                background: "rgba(108, 227, 177, 0.28)",
                pointerEvents: "none",
                zIndex: 5,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 10,
                fontWeight: 800,
                color: "#a7f3d0",
              }}
            >
              +{Math.abs(trimStart).toFixed(1)}s
            </div>
          )}
          {trimEnd > dur + 0.05 && (
            <div
              style={{
                position: "absolute",
                left: `${clipEndPct}%`,
                width: `${Math.max(0.5, endPct - clipEndPct)}%`,
                top: 4,
                bottom: 4,
                background: "rgba(108, 227, 177, 0.28)",
                pointerEvents: "none",
                zIndex: 5,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 10,
                fontWeight: 800,
                color: "#a7f3d0",
              }}
            >
              +{(trimEnd - dur).toFixed(1)}s
            </div>
          )}

          {/* Dimmed RED cut zones when dragged INWARD inside [0 .. dur] */}
          {trimStart > 0.05 && (
            <div
              style={{
                position: "absolute",
                left: `${clipZeroPct}%`,
                width: `${Math.max(0.5, startPct - clipZeroPct)}%`,
                top: 4,
                bottom: 4,
                background:
                  "repeating-linear-gradient(45deg, rgba(0,0,0,0.68), rgba(0,0,0,0.68) 6px, rgba(255,95,95,0.18) 6px, rgba(255,95,95,0.18) 12px)",
                pointerEvents: "none",
                zIndex: 5,
              }}
            />
          )}
          {trimEnd < dur - 0.05 && (
            <div
              style={{
                position: "absolute",
                left: `${endPct}%`,
                width: `${Math.max(0.5, clipEndPct - endPct)}%`,
                top: 4,
                bottom: 4,
                background:
                  "repeating-linear-gradient(45deg, rgba(0,0,0,0.68), rgba(0,0,0,0.68) 6px, rgba(255,95,95,0.18) 6px, rgba(255,95,95,0.18) 12px)",
                pointerEvents: "none",
                zIndex: 5,
              }}
            />
          )}

          {/* Active Selection Frame + Draggable Orange/Emerald Handles */}
          <div
            onPointerDown={(e) => {
              if (e.target !== e.currentTarget) return;
              if (canExtendMaster || isTrimDirty) {
                dragRef.current = {
                  kind: "trim-move",
                  origStart: trimStart,
                  origEnd: trimEnd,
                  startX: e.clientX,
                };
              } else {
                dragRef.current = { kind: "scrub" };
                onSeek(Math.max(0, Math.min(dur, clientXToRelSec(e.clientX))));
              }
            }}
            style={{
              position: "absolute",
              left: `${startPct}%`,
              width: `${Math.max(1.2, endPct - startPct)}%`,
              top: 2,
              bottom: 2,
              borderTop: `2.5px solid ${isExtending ? "#6ce3b1" : "#e67e45"}`,
              borderBottom: `2.5px solid ${isExtending ? "#6ce3b1" : "#e67e45"}`,
              borderRadius: 6,
              cursor: canExtendMaster || isTrimDirty ? "grab" : "pointer",
              zIndex: 7,
            }}
          >
            {/* Left Handle (drag LEFT to ADD, drag RIGHT to CUT) */}
            <div
              onPointerDown={(e) => {
                e.stopPropagation();
                dragRef.current = {
                  kind: "trim-start",
                  origStart: trimStart,
                  origEnd: trimEnd,
                  startX: e.clientX,
                };
              }}
              title="Tarik ke KIRI untuk menambah durasi awal, tarik ke KANAN untuk memotong awal"
              style={{
                position: "absolute",
                left: -2,
                top: -2,
                bottom: -2,
                width: 15,
                borderRadius: "6px 0 0 6px",
                background: trimStart < -0.05 ? "#6ce3b1" : "#e67e45",
                color: "#111",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "ew-resize",
                boxShadow: "0 2px 8px rgba(0,0,0,0.55)",
              }}
            >
              <ChevronLeft size={13} strokeWidth={3} />
            </div>

            {/* Right Handle (drag RIGHT to ADD, drag LEFT to CUT) */}
            <div
              onPointerDown={(e) => {
                e.stopPropagation();
                dragRef.current = {
                  kind: "trim-end",
                  origStart: trimStart,
                  origEnd: trimEnd,
                  startX: e.clientX,
                };
              }}
              title="Tarik ke KANAN untuk menambah durasi akhir, tarik ke KIRI untuk memotong akhir"
              style={{
                position: "absolute",
                right: -2,
                top: -2,
                bottom: -2,
                width: 15,
                borderRadius: "0 6px 6px 0",
                background: trimEnd > dur + 0.05 ? "#6ce3b1" : "#e67e45",
                color: "#111",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "ew-resize",
                boxShadow: "0 2px 8px rgba(0,0,0,0.55)",
              }}
            >
              <ChevronRight size={13} strokeWidth={3} />
            </div>
          </div>
        </div>

        {/* 3. INTERACTIVE MOTION GRAPHICS TRACK (dynamic zero-overlap multi-lane + manual +/-!) */}
        <div
          style={{
            position: "relative",
            height: packedInlineGraphics.totalLanes * 28 + 4,
            marginTop: 5,
            background: "rgba(255,255,255,0.015)",
          }}
        >
          {Array.from({ length: packedInlineGraphics.totalLanes - 1 }, (_, i) => (
            <div
              key={`ig-div-${i}`}
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: (i + 1) * 28 + 2,
                borderTop: "1px dashed rgba(255,255,255,0.08)",
                pointerEvents: "none",
              }}
            />
          ))}
          {packedInlineGraphics.items.map(({ item: g, left: l, width: w, lane }) => {
            return (
              <div
                key={g.id}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  dragRef.current = {
                    kind: "graphic",
                    id: g.id,
                    mode: "move",
                    origStart: g.startSec,
                    origEnd: g.endSec,
                    origLane: lane,
                    startX: e.clientX,
                    startY: e.clientY,
                  };
                  const durG = Math.max(0.1, g.endSec - g.startSec);
                  onSeek(Math.min(g.endSec - 0.05, g.startSec + Math.min(0.45, durG * 0.35)));
                }}
                title={`Geser grafis "${graphicLabel(g)}" (${fmtTime(g.startSec)} – ${fmtTime(g.endSec)})`}
                style={{
                  position: "absolute",
                  left: `${l}%`,
                  width: `${w}%`,
                  top: lane * 28 + 3,
                  height: 23,
                  borderRadius: 5,
                  background: "rgba(217, 107, 56, 0.25)",
                  border: "1px solid rgba(217, 107, 56, 0.58)",
                  color: "#ffd0b6",
                  fontSize: 10,
                  fontWeight: 700,
                  display: "flex",
                  alignItems: "center",
                  padding: "0 8px",
                  overflow: "hidden",
                  whiteSpace: "nowrap",
                  cursor: "grab",
                }}
              >
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    dragRef.current = {
                      kind: "graphic",
                      id: g.id,
                      mode: "trim-start",
                      origStart: g.startSec,
                      origEnd: g.endSec,
                      origLane: lane,
                      startX: e.clientX,
                      startY: e.clientY,
                    };
                  }}
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    bottom: 0,
                    width: 6,
                    cursor: "ew-resize",
                  }}
                />
                <Sparkles size={9} style={{ marginRight: 4, flexShrink: 0 }} />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                  {graphicLabel(g)}
                </span>
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    dragRef.current = {
                      kind: "graphic",
                      id: g.id,
                      mode: "trim-end",
                      origStart: g.startSec,
                      origEnd: g.endSec,
                      origLane: lane,
                      startX: e.clientX,
                      startY: e.clientY,
                    };
                  }}
                  style={{
                    position: "absolute",
                    right: 0,
                    top: 0,
                    bottom: 0,
                    width: 6,
                    cursor: "ew-resize",
                  }}
                />
              </div>
            );
          })}
          {/* Compact manual +/- lane controls for inline graphics track */}
          <div
            style={{
              position: "absolute",
              right: 6,
              top: 4,
              display: "inline-flex",
              gap: 3,
              zIndex: 9,
            }}
          >
            <button
              type="button"
              className="nle-lane-btn"
              onClick={(e) => {
                e.stopPropagation();
                setManualGraphicLanes((v) =>
                  Math.min(8, Math.max(v, packedInlineGraphics.totalLanes) + 1)
                );
              }}
              title="Tambah baris track grafis manual"
            >
              <Plus size={10} />
            </button>
            {packedInlineGraphics.totalLanes > packedInlineGraphics.usedLanes && (
              <button
                type="button"
                className="nle-lane-btn remove"
                onClick={(e) => {
                  e.stopPropagation();
                  setManualGraphicLanes((v) =>
                    Math.max(1, Math.min(v, packedInlineGraphics.totalLanes) - 1)
                  );
                }}
                title="Hapus baris track grafis kosong"
              >
                <Minus size={10} />
              </button>
            )}
          </div>
        </div>

        {/* MAGNETIC SNAP ALIGNMENT GUIDE LINE */}
        {snapGuideSec != null && (
          <div
            style={{
              position: "absolute",
              left: `${secToPct(snapGuideSec)}%`,
              top: 0,
              bottom: 0,
              width: 1.5,
              background: "#38bdf8",
              boxShadow: "0 0 8px rgba(56, 189, 248, 0.85)",
              pointerEvents: "none",
              zIndex: 11,
            }}
          />
        )}

        {/* LIVE PLAYHEAD LINE */}
        <div
          style={{
            position: "absolute",
            left: `${playheadPct}%`,
            top: 0,
            bottom: 0,
            width: 2,
            background: "#ff5c5c",
            pointerEvents: "none",
            zIndex: 12,
          }}
        >
          <div
            style={{
              position: "absolute",
              top: 0,
              left: -5,
              width: 12,
              height: 10,
              borderRadius: "2px 2px 6px 6px",
              background: "#ff5c5c",
            }}
          />
        </div>
      </div>

      {/* FOOTER STATUS */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          marginTop: 8,
          fontSize: 11.5,
          color: "var(--muted)",
          flexWrap: "wrap",
        }}
      >
        <span>
          {canExtendMaster ? (
            <>
              Tarik handle ke <strong style={{ color: "var(--success-ink)" }}>luar (hijau)</strong>{" "}
              untuk <strong>menambah durasi</strong>, ke{" "}
              <strong style={{ color: "var(--accent-ink)" }}>dalam</strong> untuk{" "}
              <strong>memotong</strong>, atau seret bagian tengah untuk{" "}
              <strong>menggeser klip</strong>.
            </>
          ) : (
            <>
              Tarik handle kiri/kanan untuk memotong durasi video, atau geser kotak
              grafis untuk ubah timing.
            </>
          )}
        </span>
        <span style={{ fontFamily: "var(--font-mono)" }}>
          Durasi:{" "}
          <strong style={{ color: isExtending ? "var(--success-ink)" : "var(--text)" }}>
            {fmtTime(trimDur)}
          </strong>
          {isTrimDirty && (
            <span style={{ color: trimDelta >= 0 ? "var(--success-ink)" : "var(--danger-ink)" }}>
              {" "}
              ({trimDelta >= 0 ? "+" : ""}
              {trimDelta.toFixed(1)}s)
            </span>
          )}
          {masterSource?.hasMaster && (
            <span style={{ marginLeft: 8, opacity: 0.78 }}>
              • Asli: {masterStartText}–{masterEndText} /{" "}
              {fmtTime(masterSource.masterDurationSec, false)}
            </span>
          )}
        </span>
      </div>

      {/* OPTIONAL MANUAL MM:SS MASTER RANGE INPUT PANEL */}
      {showMasterPanel && masterSource?.hasMaster && (
        <div
          style={{
            marginTop: 10,
            padding: "11px 13px",
            borderRadius: 10,
            background: "rgba(108, 227, 177, 0.05)",
            border: "1px solid rgba(108, 227, 177, 0.28)",
            display: "flex",
            alignItems: "flex-end",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <div className="field" style={{ marginBottom: 0, width: 120 }}>
            <label>Mulai di Video Asli</label>
            <input
              className="input"
              style={{ padding: "6px 9px", fontSize: 12.5, fontFamily: "var(--font-mono)" }}
              value={masterStartText}
              onChange={(e) => setMasterStartText(e.target.value)}
            />
          </div>
          <div className="field" style={{ marginBottom: 0, width: 120 }}>
            <label>Selesai di Video Asli</label>
            <input
              className="input"
              style={{ padding: "6px 9px", fontSize: 12.5, fontFamily: "var(--font-mono)" }}
              value={masterEndText}
              onChange={(e) => setMasterEndText(e.target.value)}
            />
          </div>
          <div style={{ fontSize: 11.5, color: "var(--muted)", paddingBottom: 7 }}>
            Total video asli: <strong>{fmtTime(masterSource.masterDurationSec, false)}</strong>
          </div>
          <div style={{ marginLeft: "auto", display: "flex", gap: 7 }}>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() => void applyManualMasterRange(false)}
            >
              Ambil Draft Saja
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={busy}
              onClick={() => void applyManualMasterRange(true)}
            >
              <RefreshCw size={12} /> Ambil Rentang &amp; Render
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
