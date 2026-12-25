import { z } from "zod";

export const ExportFormatSchema = z.enum([
  "mp4",
  "mov",
  "mkv",
  "webm",
  "avi",
  "flv",
  "wmv",
]);

export const ExportCodecSchema = z.enum([
  "libx264",
  "h264_nvenc",
  "libx265",
  "libvpx-vp9",
  "prores_ks",
  "mpeg4",
  "wmv2",
]);

export const ExportOptionsSchema = z.object({
  format: ExportFormatSchema.default("mp4"),
  codec: ExportCodecSchema.default("libx264"),
  crf: z.number().int().min(0).max(51).default(18),
});

export type ExportFormat = z.infer<typeof ExportFormatSchema>;
export type ExportCodec = z.infer<typeof ExportCodecSchema>;
export type ExportOptions = z.infer<typeof ExportOptionsSchema>;

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  format: "mp4",
  codec: "libx264",
  crf: 18,
};

/**
 * Resolve compatible video/audio FFmpeg encoding flags for any chosen format + codec + CRF.
 */
export function buildFfmpegExportArgs(opts: ExportOptions): {
  videoArgs: string[];
  audioArgs: string[];
  containerArgs: string[];
} {
  let codec = opts.codec;
  const crf = Math.max(0, Math.min(51, Math.round(opts.crf)));

  // Enforce container compatibility automatically so FFmpeg never fails on invalid container/codec pairs
  if (opts.format === "webm" && codec !== "libvpx-vp9") {
    codec = "libvpx-vp9";
  } else if (opts.format === "wmv" && codec !== "wmv2") {
    codec = "wmv2";
  } else if (opts.format === "flv" && codec !== "libx264" && codec !== "h264_nvenc") {
    codec = "libx264";
  } else if (codec === "prores_ks" && opts.format !== "mov" && opts.format !== "mkv") {
    codec = "libx264";
  }

  let videoArgs: string[];
  switch (codec) {
    case "h264_nvenc":
      videoArgs = [
        "-c:v",
        "h264_nvenc",
        "-preset",
        "p5",
        "-cq",
        String(Math.max(1, crf)),
        "-b:v",
        "0",
        "-pix_fmt",
        "yuv420p",
      ];
      break;
    case "libx265":
      videoArgs = [
        "-c:v",
        "libx265",
        "-preset",
        "medium",
        "-crf",
        String(crf),
        "-tag:v",
        "hvc1",
        "-pix_fmt",
        "yuv420p",
      ];
      break;
    case "libvpx-vp9":
      videoArgs = [
        "-c:v",
        "libvpx-vp9",
        "-crf",
        String(Math.max(4, crf)),
        "-b:v",
        "0",
        "-deadline",
        "good",
        "-cpu-used",
        "2",
        "-pix_fmt",
        "yuv420p",
      ];
      break;
    case "prores_ks":
      videoArgs = [
        "-c:v",
        "prores_ks",
        "-profile:v",
        crf <= 15 ? "3" : "2", // 3 = HQ, 2 = Standard
        "-pix_fmt",
        "yuv422p10le",
      ];
      break;
    case "mpeg4": {
      const qscale = Math.max(1, Math.min(31, Math.round(1 + (crf / 51) * 28)));
      videoArgs = ["-c:v", "mpeg4", "-q:v", String(qscale), "-pix_fmt", "yuv420p"];
      break;
    }
    case "wmv2": {
      const qscale = Math.max(1, Math.min(31, Math.round(1 + (crf / 51) * 28)));
      videoArgs = ["-c:v", "wmv2", "-q:v", String(qscale), "-pix_fmt", "yuv420p"];
      break;
    }
    case "libx264":
    default:
      videoArgs = [
        "-c:v",
        "libx264",
        "-preset",
        crf <= 12 ? "slow" : "medium",
        "-crf",
        String(crf),
        ...(crf === 0 ? ["-qp", "0"] : []),
        "-pix_fmt",
        "yuv420p",
      ];
      break;
  }

  let audioArgs: string[];
  if (opts.format === "webm") {
    audioArgs = ["-c:a", "libopus", "-b:a", "192k"];
  } else if (opts.format === "wmv") {
    audioArgs = ["-c:a", "wmav2", "-b:a", "192k"];
  } else if (opts.format === "avi") {
    audioArgs = ["-c:a", "libmp3lame", "-b:a", "256k"];
  } else if (codec === "prores_ks") {
    audioArgs = ["-c:a", "pcm_s16le"];
  } else {
    audioArgs = ["-c:a", "aac", "-b:a", "256k"];
  }

  const containerArgs =
    opts.format === "mp4" || opts.format === "mov"
      ? ["-movflags", "+faststart"]
      : [];

  return { videoArgs, audioArgs, containerArgs };
}
