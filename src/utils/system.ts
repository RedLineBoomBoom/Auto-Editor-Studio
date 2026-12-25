import os from "node:os";

export type PerfMode = "auto" | "low" | "balanced" | "fast";

export interface HardwareProfile {
  totalRamGb: number;
  freeRamGb: number;
  cpuThreads: number;
  tier: "low" | "balanced" | "fast";
  mode: PerfMode;
  remotionConcurrency: number;
  offthreadVideoCacheMb: number;
  ffmpegThreads: number;
  ffmpegPreset: "ultrafast" | "veryfast" | "medium";
  label: string;
}

export function getPerfMode(): PerfMode {
  const raw = (process.env.AUTO_EDITOR_PERF_MODE ?? "auto").toLowerCase().trim();
  if (raw === "low" || raw === "balanced" || raw === "fast") return raw;
  return "auto";
}

/**
 * Compute safe render concurrency, Chromium video cache cap, and FFmpeg thread count
 * so Auto Editor Studio runs smoothly on 4 GB / dual-core laptops as well as high-spec PCs.
 */
export function getHardwareProfile(overrideMode?: PerfMode): HardwareProfile {
  const totalRamGb = Math.round((os.totalmem() / (1024 ** 3)) * 10) / 10;
  const freeRamGb = Math.round((os.freemem() / (1024 ** 3)) * 10) / 10;
  const cpuThreads = Math.max(1, os.cpus().length);
  const mode = overrideMode ?? getPerfMode();

  let tier: "low" | "balanced" | "fast";
  if (mode !== "auto") {
    tier = mode;
  } else if (totalRamGb <= 8.5 || cpuThreads <= 4) {
    tier = "low";
  } else if (totalRamGb <= 16.5 || cpuThreads <= 8) {
    tier = "balanced";
  } else {
    tier = "fast";
  }

  if (tier === "low") {
    return {
      totalRamGb,
      freeRamGb,
      cpuThreads,
      tier,
      mode,
      remotionConcurrency: 1,
      offthreadVideoCacheMb: 96,
      ffmpegThreads: Math.max(1, Math.min(2, cpuThreads - 1)),
      ffmpegPreset: "veryfast",
      label: "Hemat RAM / Spek Rendah (1 worker, cache 96 MB)",
    };
  }

  if (tier === "balanced") {
    return {
      totalRamGb,
      freeRamGb,
      cpuThreads,
      tier,
      mode,
      remotionConcurrency: Math.min(2, Math.max(1, Math.floor(cpuThreads / 3))),
      offthreadVideoCacheMb: 192,
      ffmpegThreads: Math.max(2, Math.min(4, cpuThreads - 1)),
      ffmpegPreset: "veryfast",
      label: "Seimbang (2 worker, cache 192 MB)",
    };
  }

  return {
    totalRamGb,
    freeRamGb,
    cpuThreads,
    tier,
    mode,
    remotionConcurrency: Math.min(4, Math.max(2, Math.floor(cpuThreads / 3))),
    offthreadVideoCacheMb: 384,
    ffmpegThreads: Math.max(2, Math.min(6, cpuThreads - 2)),
    ffmpegPreset: "medium",
    label: "Performa Tinggi (hingga 4 worker, cache 384 MB)",
  };
}
