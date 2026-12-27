import React, { useEffect, useMemo } from "react";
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
}) => {
  const fps = timeline.fps || 30;
  const durationInFrames = Math.max(1, Math.round(timeline.durationSec * fps));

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

  // Attach native Remotion Player events (only while tab is active & mounted)
  useEffect(() => {
    if (!isActive) return;
    const p = playerRef.current;
    if (!p) return;

    const handleFrame = (e: { detail: { frame: number } }) => {
      onFrameUpdate(e.detail.frame);
    };
    const handlePlay = () => onPlayStateChange(true);
    const handlePause = () => onPlayStateChange(false);
    const handleEnded = () => onPlayStateChange(false);

    p.addEventListener("frameupdate", handleFrame);
    p.addEventListener("play", handlePlay);
    p.addEventListener("pause", handlePause);
    p.addEventListener("ended", handleEnded);

    return () => {
      p.removeEventListener("frameupdate", handleFrame);
      p.removeEventListener("play", handlePlay);
      p.removeEventListener("pause", handlePause);
      p.removeEventListener("ended", handleEnded);
    };
  }, [isActive, playerRef, onFrameUpdate, onPlayStateChange, projectId, videoSrc]);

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

  return (
    <div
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
    </div>
  );
};
