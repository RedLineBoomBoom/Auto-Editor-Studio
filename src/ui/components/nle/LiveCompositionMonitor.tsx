import React, { useEffect, useMemo, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import { EditorialReel } from "../../../remotion/EditorialReel";
import type { BrandKit, TimelineEDL } from "../../types";

function toBrowserMediaUrl(
  projectId: string,
  rawPath: string | undefined,
  fallbackUrl?: string | null
): string | undefined {
  if (!rawPath) return fallbackUrl ?? undefined;
  if (/^(https?:\/\/|\/api\/|blob:|data:)/i.test(rawPath)) return rawPath;

  const normalized = rawPath.replace(/\\/g, "/");
  // Works for single projects, multi-clip subfolders (clips/clip-N/work/...), AND custom output folders!
  const workIdx = normalized.toLowerCase().lastIndexOf("/work/");
  if (workIdx >= 0) {
    const rel = normalized.slice(workIdx + 1); // "work/..."
    return `/api/projects/${encodeURIComponent(projectId)}/media/${rel
      .split("/")
      .map(encodeURIComponent)
      .join("/")}`;
  }
  const brollIdx = normalized.toLowerCase().lastIndexOf("/broll/");
  if (brollIdx >= 0) {
    const rel = normalized.slice(brollIdx + 1); // "broll/..."
    return `/api/projects/${encodeURIComponent(projectId)}/media/${rel
      .split("/")
      .map(encodeURIComponent)
      .join("/")}`;
  }
  const marker = `/projects/${projectId}/`;
  const idx = normalized.toLowerCase().indexOf(marker.toLowerCase());
  if (idx >= 0) {
    const rel = normalized.slice(idx + marker.length);
    return `/api/projects/${encodeURIComponent(projectId)}/media/${rel
      .split("/")
      .map(encodeURIComponent)
      .join("/")}`;
  }
  return fallbackUrl ?? undefined;
}

export interface LiveCompositionMonitorProps {
  projectId: string;
  timeline: TimelineEDL;
  brand: BrandKit;
  videoSrc: string | null;
  playbackRate: number;
  muted: boolean;
  isActive: boolean;
  previewHeightPx?: number;
  playerRef: React.RefObject<PlayerRef | null>;
  initialFrame: number;
  onFrameUpdate: (frame: number) => void;
  onPlayStateChange: (playing: boolean) => void;
  onMoveWatermark?: (xPct: number | undefined, yPct: number | undefined) => void;
  onMoveCaption?: (offsetX: number, offsetY: number) => void;
}

type MonitorDrag =
  | {
      kind: "watermark";
      startX: number;
      startY: number;
      origXPct: number;
      origYPct: number;
    }
  | {
      kind: "caption";
      startX: number;
      startY: number;
      origOffsetX: number;
      origOffsetY: number;
    };

function defaultWatermarkPct(
  pos: "top-left" | "top-right" | "bottom-left" | "bottom-right" | undefined,
  hasSeriesBadge: boolean
): { x: number; y: number } {
  switch (pos) {
    case "top-right":
      return { x: 84, y: 7.5 };
    case "bottom-left":
      return { x: 16, y: 86 };
    case "bottom-right":
      return { x: 84, y: 86 };
    case "top-left":
    default:
      return { x: 16, y: hasSeriesBadge ? 10.5 : 7.5 };
  }
}

/**
 * 1:1 Pixel-Identical Real-Time Monitor powered directly by Remotion's <Player>
 * rendering the exact same EditorialReel composition used for final MP4 renders.
 */
export const LiveCompositionMonitor: React.FC<LiveCompositionMonitorProps> = ({
  projectId,
  timeline,
  brand,
  videoSrc,
  playbackRate,
  muted,
  isActive,
  previewHeightPx = 490,
  playerRef,
  initialFrame,
  onFrameUpdate,
  onPlayStateChange,
  onMoveWatermark,
  onMoveCaption,
}) => {
  const fps = timeline.fps || 30;
  const durationInFrames = Math.max(1, Math.round(timeline.durationSec * fps));
  const containerRef = useRef<HTMLDivElement | null>(null);
  const monitorDragRef = useRef<MonitorDrag | null>(null);
  const [activeDrag, setActiveDrag] = useState<"watermark" | "caption" | null>(null);
  const [hoveredTarget, setHoveredTarget] = useState<"watermark" | "caption" | null>(null);
  const [snapCenterX, setSnapCenterX] = useState(false);
  const [snapCenterY, setSnapCenterY] = useState(false);

  // Map local Windows paths in TimelineEDL -> browser-streamable /api/projects/.../media/... URLs
  const browserTimeline = useMemo<TimelineEDL>(() => {
    const mappedTalkingHead =
      videoSrc ??
      toBrowserMediaUrl(projectId, timeline.source.talkingHeadUrl) ??
      "";
    return {
      ...timeline,
      source: {
        ...timeline.source,
        talkingHeadUrl: mappedTalkingHead,
        subjectForegroundUrl: timeline.source.subjectForegroundUrl
          ? toBrowserMediaUrl(projectId, timeline.source.subjectForegroundUrl)
          : undefined,
        // Use talkingHeadUrl audio in live preview so SFX edits are auditioned live without double-baking old master
        audioMasterUrl: undefined,
      },
      scenes: timeline.scenes.map((s) => ({
        ...s,
        brollPath: s.brollPath
          ? toBrowserMediaUrl(projectId, s.brollPath)
          : undefined,
      })),
      graphics: timeline.graphics.map((g) => {
        if (g.type === "floating-insight" && g.imagePath) {
          return {
            ...g,
            imagePath: toBrowserMediaUrl(projectId, g.imagePath),
          };
        }
        return g;
      }),
      watermark: timeline.watermark
        ? {
            ...timeline.watermark,
            imagePath: timeline.watermark.imagePath
              ? toBrowserMediaUrl(projectId, timeline.watermark.imagePath)
              : undefined,
          }
        : undefined,
    };
  }, [projectId, timeline, videoSrc]);

  const inputProps = useMemo(
    () => ({
      timeline: browserTimeline,
      brand,
      playAudioInPreview: true,
    }),
    [browserTimeline, brand]
  );

  // Sync mute state imperatively without remounting the Player
  useEffect(() => {
    const p = playerRef.current;
    if (!p) return;
    if (muted) p.mute();
    else p.unmute();
  }, [muted, playerRef]);

  // Keep callback refs fresh so editing timeline items NEVER detaches/re-attaches Player listeners
  const onFrameUpdateRef = useRef(onFrameUpdate);
  const onPlayStateChangeRef = useRef(onPlayStateChange);
  onFrameUpdateRef.current = onFrameUpdate;
  onPlayStateChangeRef.current = onPlayStateChange;

  // Attach native Remotion Player events (frameupdate + seeked keep timeline playhead 100% locked to Player!)
  useEffect(() => {
    if (!isActive) return;
    const p = playerRef.current;
    if (!p) return;

    const handleFrame = (e: { detail: { frame: number } }) => {
      onFrameUpdateRef.current(e.detail.frame);
    };
    const handleSeeked = (e: { detail: { frame: number } }) => {
      onFrameUpdateRef.current(e.detail.frame);
    };
    const handlePlay = () => onPlayStateChangeRef.current(true);
    const handlePause = () => onPlayStateChangeRef.current(false);
    const handleEnded = () => onPlayStateChangeRef.current(false);

    p.addEventListener("frameupdate", handleFrame);
    p.addEventListener("seeked", handleSeeked);
    p.addEventListener("play", handlePlay);
    p.addEventListener("pause", handlePause);
    p.addEventListener("ended", handleEnded);

    return () => {
      p.removeEventListener("frameupdate", handleFrame);
      p.removeEventListener("seeked", handleSeeked);
      p.removeEventListener("play", handlePlay);
      p.removeEventListener("pause", handlePause);
      p.removeEventListener("ended", handleEnded);
    };
  }, [isActive, playerRef, projectId, videoSrc]);

  // Restore last playhead frame cleanly when returning to the Timeline Editor tab
  useEffect(() => {
    if (!isActive || !playerRef.current) return;
    const safeFrame = Math.max(0, Math.min(durationInFrames - 1, initialFrame));
    if (safeFrame > 0) {
      playerRef.current.seekTo(safeFrame);
    }
    // Only run on mount / tab re-activation / project change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, projectId]);

  const compW = timeline.width || 1080;
  const compH = timeline.height || 1920;
  const rawHeight = Math.max(300, Math.min(920, Math.round(previewHeightPx)));
  const rawWidth = Math.round(rawHeight * (compW / compH));
  const maxMonitorWidth = compW > compH ? 760 : 540;
  const monitorWidth = Math.min(rawWidth, maxMonitorWidth);
  const monitorHeight = Math.round(monitorWidth * (compH / compW));

  const onMoveWatermarkRef = useRef(onMoveWatermark);
  const onMoveCaptionRef = useRef(onMoveCaption);
  onMoveWatermarkRef.current = onMoveWatermark;
  onMoveCaptionRef.current = onMoveCaption;

  // Global pointer drag listeners for direct 1:1 Watermark & Subtitle dragging on the preview monitor
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = monitorDragRef.current;
      const box = containerRef.current?.getBoundingClientRect();
      if (!drag || !box || box.width <= 0 || box.height <= 0) return;

      if (drag.kind === "watermark") {
        const dxPct = ((e.clientX - drag.startX) / box.width) * 100;
        const dyPct = ((e.clientY - drag.startY) / box.height) * 100;
        let nextX = Math.max(4, Math.min(96, drag.origXPct + dxPct));
        let nextY = Math.max(3, Math.min(97, drag.origYPct + dyPct));
        const snappedX = !e.altKey && Math.abs(nextX - 50) <= 2.0;
        const snappedY = !e.altKey && Math.abs(nextY - 50) <= 2.0;
        if (snappedX) nextX = 50;
        if (snappedY) nextY = 50;
        setSnapCenterX(snappedX);
        setSnapCenterY(snappedY);
        onMoveWatermarkRef.current?.(
          Number(nextX.toFixed(1)),
          Number(nextY.toFixed(1))
        );
      } else if (drag.kind === "caption") {
        const scaleX = compW / box.width;
        const scaleY = compH / box.height;
        let nextOffX = Math.round(drag.origOffsetX + (e.clientX - drag.startX) * scaleX);
        const nextOffY = Math.max(
          -880,
          Math.min(460, Math.round(drag.origOffsetY + (e.clientY - drag.startY) * scaleY))
        );
        nextOffX = Math.max(-400, Math.min(400, nextOffX));
        const snappedX = !e.altKey && Math.abs(nextOffX) <= 18;
        if (snappedX) nextOffX = 0;
        setSnapCenterX(snappedX);
        setSnapCenterY(false);
        onMoveCaptionRef.current?.(nextOffX, nextOffY);
      }
    };

    const onPointerUp = () => {
      if (monitorDragRef.current) {
        monitorDragRef.current = null;
        setActiveDrag(null);
        setSnapCenterX(false);
        setSnapCenterY(false);
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [compW, compH]);

  // Compute interactive overlay coordinates matching EditorialReel & MixedTypographyCaptions
  const wmText = (
    timeline.watermark?.text !== undefined
      ? timeline.watermark.text
      : brand.creatorHandle
  ).trim();
  const wmImg = timeline.watermark?.imagePath?.trim() || "";
  const hasWatermark = Boolean(wmText || wmImg);
  const wmFallback = defaultWatermarkPct(
    timeline.watermark?.position,
    Boolean(brand.seriesBadge)
  );
  const wmXPct =
    typeof timeline.watermark?.xPct === "number"
      ? timeline.watermark.xPct
      : wmFallback.x;
  const wmYPct =
    typeof timeline.watermark?.yPct === "number"
      ? timeline.watermark.yPct
      : wmFallback.y;
  const wmBoxW = Math.max(
    54,
    Math.min(
      monitorWidth * 0.55,
      Math.round(((timeline.watermark?.sizePx ?? 110) + (wmText ? 90 : 24)) * (monitorWidth / compW))
    )
  );
  const wmBoxH = Math.max(
    28,
    Math.round(((timeline.watermark?.sizePx ?? 110) * 0.65 + 24) * (monitorHeight / compH))
  );

  const hasCaptions = timeline.captions.length > 0;
  const capOffX = timeline.captionOffsetX ?? 0;
  const capOffY = timeline.captionOffsetY ?? 0;
  const capLeftPct = Math.max(12, Math.min(88, 50 + (capOffX / compW) * 100));
  const capBottomPct = Math.max(
    4,
    Math.min(88, (compW > compH ? 11 : 17.5) - (capOffY / compH) * 100)
  );

  return (
    <div
      ref={containerRef}
      data-no-translate="true"
      style={{
        width: monitorWidth,
        height: monitorHeight,
        borderRadius: 18,
        overflow: "hidden",
        position: "relative",
        border: "2px solid var(--border-strong)",
        boxShadow: "var(--phone-shadow)",
        background: "#000",
        flexShrink: 0,
      }}
    >
      {isActive && browserTimeline.source.talkingHeadUrl ? (
        <Player
          ref={playerRef}
          component={EditorialReel}
          inputProps={inputProps}
          durationInFrames={durationInFrames}
          compositionWidth={timeline.width || 1080}
          compositionHeight={timeline.height || 1920}
          fps={fps}
          playbackRate={playbackRate}
          preservePitch={true}
          numberOfSharedAudioTags={2}
          bufferStateDelayInMilliseconds={120}
          initiallyMuted={muted}
          acknowledgeRemotionLicense
          controls={false}
          clickToPlay={true}
          doubleClickToFullscreen={false}
          spaceKeyToPlayOrPause={false}
          loop={false}
          style={{
            width: "100%",
            height: "100%",
          }}
        />
      ) : (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--muted)",
            fontSize: 12,
            padding: 16,
            textAlign: "center",
          }}
        >
          {isActive
            ? "Footage sumber tidak ditemukan untuk proyek ini."
            : "Preview dijeda untuk hemat RAM."}
        </div>
      )}

      {/* Center Magnetic Alignment Guides when dragging Watermark or Subtitle */}
      {isActive && activeDrag && snapCenterX && (
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: 0,
            bottom: 0,
            width: 1.5,
            background: "rgba(56, 189, 248, 0.85)",
            boxShadow: "0 0 8px rgba(56, 189, 248, 0.75)",
            pointerEvents: "none",
            zIndex: 40,
          }}
        />
      )}
      {isActive && activeDrag && snapCenterY && (
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: 0,
            right: 0,
            height: 1.5,
            background: "rgba(56, 189, 248, 0.85)",
            boxShadow: "0 0 8px rgba(56, 189, 248, 0.75)",
            pointerEvents: "none",
            zIndex: 40,
          }}
        />
      )}

      {/* DIRECT DRAG & DROP OVERLAY FOR WATERMARK (Free X/Y placement across entire canvas!) */}
      {isActive && hasWatermark && onMoveWatermark && (
        <div
          onMouseEnter={() => setHoveredTarget("watermark")}
          onMouseLeave={() => setHoveredTarget((h) => (h === "watermark" ? null : h))}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onMoveWatermark(undefined, undefined);
          }}
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setActiveDrag("watermark");
            monitorDragRef.current = {
              kind: "watermark",
              startX: e.clientX,
              startY: e.clientY,
              origXPct: wmXPct,
              origYPct: wmYPct,
            };
          }}
          title="Tarik bebas untuk memindahkan posisi Watermark (double-click untuk reset)"
          style={{
            position: "absolute",
            left: `${wmXPct}%`,
            top: `${wmYPct}%`,
            transform: "translate(-50%, -50%)",
            width: wmBoxW,
            height: wmBoxH,
            borderRadius: 8,
            border:
              activeDrag === "watermark"
                ? "1.5px solid #e67e45"
                : hoveredTarget === "watermark"
                  ? "1.5px dashed rgba(230, 126, 69, 0.85)"
                  : "1.5px dashed transparent",
            background:
              activeDrag === "watermark"
                ? "rgba(230, 126, 69, 0.14)"
                : hoveredTarget === "watermark"
                  ? "rgba(230, 126, 69, 0.08)"
                  : "transparent",
            cursor: activeDrag === "watermark" ? "grabbing" : "grab",
            zIndex: 35,
            touchAction: "none",
            transition: activeDrag ? "none" : "border-color 0.15s ease, background 0.15s ease",
          }}
        >
          {(activeDrag === "watermark" || hoveredTarget === "watermark") && (
            <div
              style={{
                position: "absolute",
                top: -22,
                left: "50%",
                transform: "translateX(-50%)",
                whiteSpace: "nowrap",
                padding: "2px 7px",
                borderRadius: 6,
                background: "rgba(14, 17, 24, 0.9)",
                border: "1px solid rgba(230, 126, 69, 0.65)",
                color: "#ffd3ba",
                fontSize: 10,
                fontWeight: 700,
                pointerEvents: "none",
              }}
            >
              Watermark {Math.round(wmXPct)}% · {Math.round(wmYPct)}%
            </div>
          )}
        </div>
      )}

      {/* DIRECT DRAG & DROP OVERLAY FOR SUBTITLE (Free X/Y positioning with center-snap!) */}
      {isActive && hasCaptions && onMoveCaption && (
        <div
          onMouseEnter={() => setHoveredTarget("caption")}
          onMouseLeave={() => setHoveredTarget((h) => (h === "caption" ? null : h))}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onMoveCaption(0, 0);
          }}
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setActiveDrag("caption");
            monitorDragRef.current = {
              kind: "caption",
              startX: e.clientX,
              startY: e.clientY,
              origOffsetX: capOffX,
              origOffsetY: capOffY,
            };
          }}
          title="Tarik bebas untuk memindahkan posisi Subtitle (double-click untuk reset ke tengah)"
          style={{
            position: "absolute",
            left: `${capLeftPct}%`,
            bottom: `${capBottomPct}%`,
            transform: "translateX(-50%)",
            width: Math.round(monitorWidth * 0.78),
            height: Math.max(46, Math.round(monitorHeight * 0.12)),
            borderRadius: 10,
            border:
              activeDrag === "caption"
                ? "1.5px solid #6ce3b1"
                : hoveredTarget === "caption"
                  ? "1.5px dashed rgba(108, 227, 177, 0.85)"
                  : "1.5px dashed transparent",
            background:
              activeDrag === "caption"
                ? "rgba(46, 168, 119, 0.14)"
                : hoveredTarget === "caption"
                  ? "rgba(46, 168, 119, 0.08)"
                  : "transparent",
            cursor: activeDrag === "caption" ? "grabbing" : "grab",
            zIndex: 34,
            touchAction: "none",
            transition: activeDrag ? "none" : "border-color 0.15s ease, background 0.15s ease",
          }}
        >
          {(activeDrag === "caption" || hoveredTarget === "caption") && (
            <div
              style={{
                position: "absolute",
                top: -22,
                left: "50%",
                transform: "translateX(-50%)",
                whiteSpace: "nowrap",
                padding: "2px 8px",
                borderRadius: 6,
                background: "rgba(14, 17, 24, 0.9)",
                border: "1px solid rgba(108, 227, 177, 0.65)",
                color: "#c8fae5",
                fontSize: 10,
                fontWeight: 700,
                pointerEvents: "none",
              }}
            >
              Geser Subtitle (X: {capOffX}px · Y: {capOffY}px)
            </div>
          )}
        </div>
      )}
    </div>
  );
};
