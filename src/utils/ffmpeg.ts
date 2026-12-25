import { spawn } from "node:child_process";

export interface MediaProbe {
  width: number;
  height: number;
  durationSec: number;
  fps: number;
  hasAudio: boolean;
  aspect: "9:16" | "16:9" | "other";
}

export function runProcess(
  command: string,
  args: string[],
  opts?: { captureStderr?: boolean }
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    proc.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    proc.on("error", (err) => reject(err));
    proc.on("close", (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        const tail = stderr.slice(-1600);
        reject(
          new Error(
            `${command} exited with code ${code}.\n${opts?.captureStderr === false ? "" : tail}`
          )
        );
      }
    });
  });
}

export async function runFfmpeg(args: string[]): Promise<string> {
  const { stderr } = await runProcess("ffmpeg", ["-y", "-hide_banner", ...args]);
  return stderr;
}

export async function probeMedia(filePath: string): Promise<MediaProbe> {
  const { stdout } = await runProcess("ffprobe", [
    "-v",
    "quiet",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    filePath,
  ]);

  const parsed = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      width?: number;
      height?: number;
      r_frame_rate?: string;
      tags?: { rotate?: string };
      side_data_list?: Array<{ rotation?: number }>;
    }>;
  };

  const videoStream = parsed.streams?.find((s) => s.codec_type === "video");
  const audioStream = parsed.streams?.find((s) => s.codec_type === "audio");

  let width = videoStream?.width ?? 1080;
  let height = videoStream?.height ?? 1920;

  // Account for mobile rotation metadata
  const tagRotate = Number(videoStream?.tags?.rotate ?? 0);
  const sideRotate = videoStream?.side_data_list?.[0]?.rotation ?? 0;
  const rotation = Math.abs(tagRotate || sideRotate);
  if (rotation === 90 || rotation === 270) {
    [width, height] = [height, width];
  }

  let fps = 30;
  if (videoStream?.r_frame_rate) {
    const [num, den] = videoStream.r_frame_rate.split("/").map(Number);
    if (num && den) fps = num / den;
  }

  const durationSec = Number(parsed.format?.duration ?? 0);
  const ratio = width / Math.max(1, height);
  let aspect: "9:16" | "16:9" | "other" = "other";
  if (Math.abs(ratio - 9 / 16) < 0.12) aspect = "9:16";
  else if (Math.abs(ratio - 16 / 9) < 0.15) aspect = "16:9";

  return {
    width,
    height,
    durationSec,
    fps,
    hasAudio: Boolean(audioStream),
    aspect,
  };
}

let cachedNvencSupport: boolean | null = null;

export async function detectVideoEncoder(
  preference: "auto" | "nvenc" | "libx264"
): Promise<{ codec: string; extraArgs: string[] }> {
  if (preference === "libx264") {
    return { codec: "libx264", extraArgs: ["-preset", "medium", "-crf", "18"] };
  }

  if (cachedNvencSupport === null) {
    try {
      const { stdout } = await runProcess("ffmpeg", [
        "-hide_banner",
        "-encoders",
      ]);
      cachedNvencSupport = stdout.includes("h264_nvenc");
    } catch {
      cachedNvencSupport = false;
    }
  }

  if (cachedNvencSupport) {
    return {
      codec: "h264_nvenc",
      extraArgs: ["-preset", "p5", "-cq", "20", "-b:v", "0"],
    };
  }

  return { codec: "libx264", extraArgs: ["-preset", "medium", "-crf", "18"] };
}
