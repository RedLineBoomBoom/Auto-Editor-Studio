import { Easing, interpolate } from "remotion";
import type { MotionRegister } from "../../schema/brand.js";

/**
 * Instagram Reels / TikTok / YouTube Shorts 1080x1920 safe zone.
 * Avoids right action rail, bottom caption/audio bar, and top status header.
 */
export const SAFE_ZONE = {
  width: 1080,
  height: 1920,
  top: 168,
  bottom: 400,
  left: 64,
  right: 132,
  contentWidth: 1080 - 64 - 132, // 884px clear horizontal zone
} as const;

/**
 * Hand-shaped cubic-bezier curves from the motion-designer library.
 * Never defaults to generic ease / power3.out.
 */
export const CURVES = {
  // Motion-design signature curves (After Effects 70-90% influence handles)
  kitLand: Easing.bezier(0.1, 0.75, 0.15, 1),
  kitHeavy: Easing.bezier(0.75, 0, 0.18, 1),
  kitWhip: Easing.bezier(0.85, 0, 0.15, 1),
  kitReveal: Easing.bezier(0.22, 1, 0.36, 1),
  kitLeave: Easing.bezier(0.55, 0, 0.9, 0.35),
  kitWind: Easing.bezier(0.45, 0, 0.55, 1),
  kitDrift: Easing.bezier(0.4, 0, 0.6, 1),

  // Material 3 & IBM Carbon systems
  m3EmphasizedDecel: Easing.bezier(0.05, 0.7, 0.1, 1),
  m3EmphasizedAccel: Easing.bezier(0.3, 0, 0.8, 0.15),
  carbonProdEnter: Easing.bezier(0, 0, 0.38, 0.9),
  carbonProdExit: Easing.bezier(0.2, 0, 1, 0.9),
  carbonExprEnter: Easing.bezier(0, 0, 0.3, 1),
  outExpo: Easing.bezier(0.16, 1, 0.3, 1),
} as const;

export interface RegisterMotionProfile {
  enterCard: (t: number) => number;
  enterText: (t: number) => number;
  layoutSwitch: (t: number) => number;
  exit: (t: number) => number;
  weight: number;
  driftPx: number;
}

/**
 * Each visual register moves with its own physical feel.
 */
export function getRegisterMotion(register: MotionRegister): RegisterMotionProfile {
  switch (register) {
    case "premium":
      return {
        enterCard: CURVES.outExpo,
        enterText: CURVES.kitReveal,
        layoutSwitch: CURVES.kitHeavy,
        exit: CURVES.kitLeave,
        weight: 1.25,
        driftPx: 5,
      };
    case "technical":
      return {
        enterCard: CURVES.carbonProdEnter,
        enterText: CURVES.kitReveal,
        layoutSwitch: CURVES.kitWhip,
        exit: CURVES.carbonProdExit,
        weight: 0.82,
        driftPx: 2.5,
      };
    case "calm":
      return {
        enterCard: CURVES.m3EmphasizedDecel,
        enterText: CURVES.kitReveal,
        layoutSwitch: CURVES.kitDrift,
        exit: CURVES.m3EmphasizedAccel,
        weight: 1.15,
        driftPx: 6,
      };
    case "editorial":
    default:
      return {
        enterCard: CURVES.kitLand,
        enterText: CURVES.kitReveal,
        layoutSwitch: CURVES.kitHeavy,
        exit: CURVES.kitLeave,
        weight: 1.0,
        driftPx: 4,
      };
  }
}

/**
 * Distance-driven duration: (9 + 1.15 * sqrt(px)) * weight at 60fps, scaled to composition fps.
 */
export function distanceDurationFrames(
  distancePx: number,
  weight: number,
  fps: number
): number {
  const framesAt60 = (9 + 1.15 * Math.sqrt(Math.max(1, distancePx))) * weight;
  return Math.max(4, Math.round(framesAt60 * (fps / 60)));
}

/**
 * Exits are ~0.65x quicker than entrances and accelerate out.
 */
export function exitDurationFrames(enterFrames: number): number {
  return Math.max(3, Math.round(enterFrames * 0.65));
}

/**
 * Uneven follower reaction offsets (0, 4, 9, 15, 22, 30 frames @ 60fps) scaled to fps.
 * Replaces robotic even staggers.
 */
const REACT_OFFSETS_60 = [0, 4, 9, 15, 22, 30, 39];

export function reactOffsetFrames(index: number, fps: number): number {
  const f60 =
    REACT_OFFSETS_60[index] ??
    REACT_OFFSETS_60[REACT_OFFSETS_60.length - 1] + (index - 6) * 9;
  return Math.round(f60 * (fps / 60));
}

/**
 * Compute normalized entrance [0..1] and exit [0..1] progress for a timed overlay.
 */
export function computeEnvelope(opts: {
  localFrame: number;
  durationFrames: number;
  enterFrames: number;
  enterEase: (t: number) => number;
  exitEase: (t: number) => number;
}): { enter: number; exit: number; visible: boolean } {
  const { localFrame, durationFrames, enterFrames, enterEase, exitEase } = opts;
  if (localFrame < 0 || localFrame > durationFrames) {
    return { enter: 0, exit: 1, visible: false };
  }

  const exitFrames = exitDurationFrames(enterFrames);
  const enter = interpolate(localFrame, [0, enterFrames], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: enterEase,
  });

  const exitStart = Math.max(enterFrames, durationFrames - exitFrames);
  const exit = interpolate(localFrame, [exitStart, durationFrames], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: exitEase,
  });

  return { enter, exit, visible: true };
}

/**
 * Living hold drift: gentle deterministic vertical breath so holds never look dead-static.
 */
export function livingDrift(localFrame: number, fps: number, ampPx: number): number {
  const sec = localFrame / fps;
  return Math.sin(sec * 1.15) * ampPx;
}
