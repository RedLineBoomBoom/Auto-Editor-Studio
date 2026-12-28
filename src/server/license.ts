import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type express from "express";
import { ROOT_DIR } from "../utils/config.js";

/**
 * Ed25519 PUBLIC KEY for Auto Editor Studio license verification.
 * Only the matching private key (kept offline in owner's license-keys/private.pem)
 * can mint valid license keys. Knowing this public key cannot forge a license.
 */
const LICENSE_PUBLIC_KEY_PEM = [
  "-----BEGIN PUBLIC KEY-----",
  "MCowBQYDK2VwAyEA4pN+R4bJ4iLPPOX6B/RMBfdAPNsFiw82PF2dbypPv+4=",
  "-----END PUBLIC KEY-----",
].join("\n");

/**
 * Master Licensing Feature Flag.
 * - `false` during pre-1.0.0 open beta releases (all features unlocked, zero activation gate / lock UI).
 * - Flip to `true` when shipping commercial v1.0.0 (or set env AUTO_EDITOR_LICENSING=1 to test locally).
 */
export const LICENSING_ENABLED = process.env.AUTO_EDITOR_LICENSING === "1";

/**
 * Cloudflare Workers License Server URL for automatic zero-HWID activation.
 * After deploying `license-server/` (`npx wrangler deploy`), paste your Worker URL here
 * (e.g. "https://auto-editor-license-server.yourname.workers.dev") and run `npm run build:protected`.
 * Can also be overridden via process.env.AUTO_EDITOR_LICENSE_SERVER_URL.
 */
const DEFAULT_LICENSE_SERVER_URL = "";

function getLicenseServerUrl(): string {
  const raw =
    process.env.AUTO_EDITOR_LICENSE_SERVER_URL ??
    process.env.AUTO_EDITOR_LICENSE_VERIFY_URL ??
    DEFAULT_LICENSE_SERVER_URL;
  return raw.trim().replace(/\/+$/, "");
}

export type LicenseTier = "TRIAL" | "PRO" | "STUDIO" | "AGENCY" | "LIFETIME";

export const TRIAL_ALLOWED_BRAND_IDS = [
  "warm-paper",
  "soft-sand",
  "obsidian-studio",
] as const;

export interface LicenseEntitlements {
  tier: LicenseTier;
  allowedBrandIds: string[] | null; // null = all Brand Kits unlocked
  allowGenerativeStyle: boolean;
  allowAutoBRoll: boolean;
  maxClipCount: number;
  forceWatermarkText: string | null;
}

export function getTierEntitlements(tier: LicenseTier): LicenseEntitlements {
  switch (tier) {
    case "TRIAL":
      return {
        tier,
        allowedBrandIds: [...TRIAL_ALLOWED_BRAND_IDS],
        allowGenerativeStyle: false,
        allowAutoBRoll: false,
        maxClipCount: 1,
        forceWatermarkText: "Auto Editor Studio",
      };
    case "PRO":
      return {
        tier,
        allowedBrandIds: null,
        allowGenerativeStyle: true,
        allowAutoBRoll: false,
        maxClipCount: 3,
        forceWatermarkText: null,
      };
    case "STUDIO":
    case "AGENCY":
    case "LIFETIME":
    default:
      return {
        tier,
        allowedBrandIds: null,
        allowGenerativeStyle: true,
        allowAutoBRoll: true,
        maxClipCount: 10,
        forceWatermarkText: null,
      };
  }
}

export function getActiveEntitlements(): LicenseEntitlements {
  if (!LICENSING_ENABLED) {
    return getTierEntitlements("STUDIO");
  }
  const status = getLicenseStatus();
  if (!status.licensed || !status.license) {
    return getTierEntitlements("TRIAL");
  }
  return getTierEntitlements(status.license.tier);
}

export function enforceTimelineEntitlements<
  T extends {
    brandId: string;
    styleMode?: "static" | "generative";
    watermark?: {
      text?: string;
      imagePath?: string;
      position: "top-left" | "top-right" | "bottom-left" | "bottom-right";
      opacity: number;
      sizePx: number;
      xPct?: number;
      yPct?: number;
    };
  },
>(timeline: T, ent: LicenseEntitlements = getActiveEntitlements()): T {
  const next = { ...timeline };
  if (ent.allowedBrandIds && !ent.allowedBrandIds.includes(next.brandId)) {
    next.brandId = ent.allowedBrandIds[0] ?? "warm-paper";
  }
  if (!ent.allowGenerativeStyle && next.styleMode === "generative") {
    next.styleMode = "static";
  }
  if (ent.forceWatermarkText) {
    next.watermark = {
      text: ent.forceWatermarkText,
      position: "top-left",
      opacity: 0.72,
      sizePx: 28,
    };
  }
  return next;
}

export interface LicensePayload {
  v: 1;
  id: string;
  name: string;
  tier: LicenseTier;
  hwid: string; // Exact "AES-XXXX-XXXX-XXXX-XXXX" or "ANY"
  issuedAt: string;
  expiresAt: string | null;
}

export interface LicenseStatus {
  licensed: boolean;
  licensingEnabled: boolean;
  hwid: string;
  onlineServerConfigured: boolean;
  entitlements?: LicenseEntitlements;
  reason?: string;
  license?: {
    id: string;
    name: string;
    tier: LicenseTier;
    hwidBound: boolean;
    hwid: string;
    issuedAt: string;
    expiresAt: string | null;
    daysRemaining: number | null;
    keyPreview: string;
    shortCode?: string;
    activatedAt: string;
  };
}

interface StoredLicenseFile {
  key: string;
  shortCode?: string;
  activatedAt: string;
  activatedHwid: string;
}

let cachedHwid: string | null = null;

function readWindowsMachineGuid(): string {
  if (process.platform !== "win32") return "";
  try {
    const out = execFileSync(
      "reg",
      [
        "query",
        "HKLM\\SOFTWARE\\Microsoft\\Cryptography",
        "/v",
        "MachineGuid",
      ],
      { encoding: "utf-8", timeout: 3000, windowsHide: true }
    );
    const match = out.match(/MachineGuid\s+REG_SZ\s+([^\r\n]+)/i);
    return match ? match[1].trim() : "";
  } catch {
    return "";
  }
}

function readWindowsBiosUuid(): string {
  if (process.platform !== "win32") return "";
  try {
    const out = execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "(Get-CimInstance -ClassName Win32_ComputerSystemProduct).UUID",
      ],
      { encoding: "utf-8", timeout: 4000, windowsHide: true }
    );
    return out.trim();
  } catch {
    return "";
  }
}

/**
 * Deterministic Windows Hardware ID (HWID) formatted as AES-XXXX-XXXX-XXXX-XXXX.
 */
export function getMachineHwid(): string {
  if (cachedHwid) return cachedHwid;
  const guid = readWindowsMachineGuid();
  const biosUuid = readWindowsBiosUuid();
  const cpuModel = os.cpus()?.[0]?.model ?? "";
  const rawSeed = [
    "auto-editor-studio-hwid-v1",
    process.platform,
    os.arch(),
    guid || os.hostname(),
    biosUuid,
    cpuModel,
  ].join("|");

  const hex = crypto
    .createHash("sha256")
    .update(rawSeed)
    .digest("hex")
    .slice(0, 16)
    .toUpperCase();

  cachedHwid = `AES-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}`;
  return cachedHwid;
}

export function getLicenseFilePath(): string {
  const appData = process.env.APPDATA;
  if (appData && fs.existsSync(appData)) {
    const dir = path.join(appData, "Auto Editor Studio");
    try {
      fs.mkdirSync(dir, { recursive: true });
      return path.join(dir, "license.json");
    } catch {
      // fall back to workspace root
    }
  }
  return path.join(ROOT_DIR, ".license.json");
}

function maskKey(key: string): string {
  const clean = key.trim();
  if (clean.length <= 18) return clean;
  return `${clean.slice(0, 10)}••••${clean.slice(-8)}`;
}

export function verifySignedLicenseKey(
  rawKey: string,
  machineHwid = getMachineHwid()
): { valid: true; payload: LicensePayload } | { valid: false; reason: string } {
  const cleaned = rawKey.trim().replace(/\s+/g, "");
  const parts = cleaned.split(".");
  if (parts.length !== 3 || parts[0] !== "AES1") {
    return {
      valid: false,
      reason: "Format License Key tidak valid (harus diawali AES1.).",
    };
  }

  const [, payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) {
    return { valid: false, reason: "License Key tidak lengkap." };
  }

  let sigOk = false;
  try {
    const sigBuf = Buffer.from(sigB64, "base64url");
    sigOk = crypto.verify(
      null,
      Buffer.from(payloadB64, "utf-8"),
      LICENSE_PUBLIC_KEY_PEM,
      sigBuf
    );
  } catch {
    sigOk = false;
  }

  if (!sigOk) {
    return {
      valid: false,
      reason: "Tanda tangan kriptografi License Key tidak valid atau telah diubah.",
    };
  }

  let payload: LicensePayload;
  try {
    const jsonStr = Buffer.from(payloadB64, "base64url").toString("utf-8");
    payload = JSON.parse(jsonStr) as LicensePayload;
  } catch {
    return { valid: false, reason: "Payload License Key rusak." };
  }

  if (payload.v !== 1 || !payload.id || !payload.name || !payload.tier) {
    return { valid: false, reason: "Struktur lisensi tidak dikenali." };
  }

  // Verify Hardware ID binding
  const boundHwid = (payload.hwid || "ANY").trim().toUpperCase();
  if (boundHwid !== "ANY" && boundHwid !== machineHwid.toUpperCase()) {
    return {
      valid: false,
      reason: `License Key ini terkunci untuk perangkat lain (${boundHwid}). Device ID PC ini: ${machineHwid}.`,
    };
  }

  // Verify expiration date
  if (payload.expiresAt) {
    const expMs = Date.parse(payload.expiresAt);
    if (!Number.isFinite(expMs) || Date.now() > expMs) {
      return {
        valid: false,
        reason: `Masa aktif lisensi telah berakhir pada ${payload.expiresAt.slice(0, 10)}.`,
      };
    }
  }

  return { valid: true, payload };
}

function readStoredLicense(): StoredLicenseFile | null {
  const candidates = [
    getLicenseFilePath(),
    path.join(ROOT_DIR, ".license.json"),
  ];
  for (const fp of candidates) {
    try {
      if (!fs.existsSync(fp)) continue;
      const parsed = JSON.parse(fs.readFileSync(fp, "utf-8")) as Partial<StoredLicenseFile>;
      if (parsed && typeof parsed.key === "string" && parsed.key.trim()) {
        return {
          key: parsed.key.trim(),
          shortCode:
            typeof parsed.shortCode === "string" && parsed.shortCode.trim()
              ? parsed.shortCode.trim()
              : undefined,
          activatedAt: parsed.activatedAt ?? new Date().toISOString(),
          activatedHwid: parsed.activatedHwid ?? getMachineHwid(),
        };
      }
    } catch {
      // ignore corrupted file and try next
    }
  }
  return null;
}

export function getLicenseStatus(): LicenseStatus {
  if (!LICENSING_ENABLED) {
    return {
      licensed: true,
      licensingEnabled: false,
      hwid: "",
      onlineServerConfigured: false,
      entitlements: getTierEntitlements("STUDIO"),
    };
  }

  const hwid = getMachineHwid();
  const onlineServerConfigured = Boolean(getLicenseServerUrl());
  const stored = readStoredLicense();
  if (!stored) {
    return {
      licensed: false,
      licensingEnabled: true,
      hwid,
      onlineServerConfigured,
      reason: "Aplikasi belum diaktivasi. Masukkan License Key resmi untuk melanjutkan.",
    };
  }

  const check = verifySignedLicenseKey(stored.key, hwid);
  if (!check.valid) {
    return {
      licensed: false,
      licensingEnabled: true,
      hwid,
      onlineServerConfigured,
      reason: check.reason,
    };
  }

  const { payload } = check;
  let daysRemaining: number | null = null;
  if (payload.expiresAt) {
    const msLeft = Date.parse(payload.expiresAt) - Date.now();
    daysRemaining = Math.max(0, Math.ceil(msLeft / (1000 * 60 * 60 * 24)));
  }

  return {
    licensed: true,
    licensingEnabled: true,
    hwid,
    onlineServerConfigured,
    entitlements: getTierEntitlements(payload.tier),
    license: {
      id: payload.id,
      name: payload.name,
      tier: payload.tier,
      hwidBound: payload.hwid.toUpperCase() !== "ANY",
      hwid: payload.hwid.toUpperCase(),
      issuedAt: payload.issuedAt,
      expiresAt: payload.expiresAt,
      daysRemaining,
      keyPreview: stored.shortCode ?? maskKey(stored.key),
      shortCode: stored.shortCode,
      activatedAt: stored.activatedAt,
    },
  };
}

export async function activateLicenseKey(
  rawKey: string,
  shortCodeOverride?: string
): Promise<LicenseStatus> {
  const hwid = getMachineHwid();
  const serverBase = getLicenseServerUrl();
  const onlineServerConfigured = Boolean(serverBase);
  const cleaned = rawKey.trim().replace(/\s+/g, "");

  // Automatic zero-HWID activation via Cloudflare Workers License Server for short keys (e.g. AES-4K9M-8P2X-7R1Q)
  if (!cleaned.startsWith("AES1.")) {
    if (!serverBase) {
      return {
        licensed: false,
        licensingEnabled: LICENSING_ENABLED,
        hwid,
        onlineServerConfigured,
        reason:
          "Server aktivasi online belum diatur. Gunakan License Key offline (AES1....) atau hubungi pemilik software.",
      };
    }

    const activateUrl = serverBase.endsWith("/api/activate")
      ? serverBase
      : `${serverBase}/api/activate`;

    try {
      const resp = await fetch(activateUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          licenseKey: cleaned.toUpperCase(),
          hwid,
          deviceName: os.hostname(),
          appVersion: "0.4.0",
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        valid?: boolean;
        signedKey?: string;
        code?: string;
        error?: string;
      };
      if (!resp.ok || !data.valid || !data.signedKey) {
        return {
          licensed: false,
          licensingEnabled: LICENSING_ENABLED,
          hwid,
          onlineServerConfigured,
          reason: data.error ?? "License Key ditolak oleh server aktivasi.",
        };
      }
      return activateLicenseKey(data.signedKey, data.code ?? cleaned.toUpperCase());
    } catch (err) {
      return {
        licensed: false,
        licensingEnabled: LICENSING_ENABLED,
        hwid,
        onlineServerConfigured,
        reason: `Gagal menghubungi server aktivasi (cek koneksi internet): ${
          err instanceof Error ? err.message : String(err)
        }`,
      };
    }
  }

  const check = verifySignedLicenseKey(cleaned, hwid);
  if (!check.valid) {
    return {
      licensed: false,
      licensingEnabled: LICENSING_ENABLED,
      hwid,
      onlineServerConfigured,
      reason: check.reason,
    };
  }

  const record: StoredLicenseFile = {
    key: cleaned,
    shortCode: shortCodeOverride,
    activatedAt: new Date().toISOString(),
    activatedHwid: hwid,
  };

  const targetPath = getLicenseFilePath();
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, JSON.stringify(record, null, 2), "utf-8");

  return getLicenseStatus();
}

export async function syncLicenseFromServer(): Promise<{
  synced: boolean;
  upgraded?: boolean;
  revoked?: boolean;
  previousTier?: LicenseTier;
  status: LicenseStatus;
  message?: string;
}> {
  const before = getLicenseStatus();
  const stored = readStoredLicense();
  const serverBase = getLicenseServerUrl();

  if (!stored?.shortCode || !serverBase) {
    return {
      synced: false,
      status: before,
      message: stored?.shortCode
        ? "Server lisensi online belum diatur."
        : "Lisensi aktif saat ini adalah lisensi offline (tidak perlu sinkronisasi online).",
    };
  }

  const hwid = getMachineHwid();
  const activateUrl = serverBase.endsWith("/api/activate")
    ? serverBase
    : `${serverBase}/api/activate`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(activateUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        licenseKey: stored.shortCode,
        hwid,
        deviceName: os.hostname(),
        appVersion: "0.3.0",
      }),
      signal: controller.signal,
    });
    const data = (await resp.json().catch(() => ({}))) as {
      valid?: boolean;
      revoked?: boolean;
      signedKey?: string;
      code?: string;
      error?: string;
    };

    if (resp.status === 403 && data.revoked) {
      // Admin explicitly revoked this key -> clear local license
      const candidates = [
        getLicenseFilePath(),
        path.join(ROOT_DIR, ".license.json"),
      ];
      for (const fp of candidates) {
        try {
          if (fs.existsSync(fp)) fs.rmSync(fp, { force: true });
        } catch {
          // ignore
        }
      }
      return {
        synced: true,
        revoked: true,
        status: getLicenseStatus(),
        message: data.error ?? "License Key telah dinonaktifkan oleh admin.",
      };
    }

    if (!resp.ok || !data.valid || !data.signedKey) {
      return {
        synced: false,
        status: before,
        message: data.error ?? "Gagal menyinkronkan lisensi.",
      };
    }

    const prevTier = before.license?.tier;
    const after = await activateLicenseKey(
      data.signedKey,
      data.code ?? stored.shortCode
    );
    const upgraded = Boolean(
      after.licensed && prevTier && after.license?.tier !== prevTier
    );
    return {
      synced: true,
      upgraded,
      previousTier: prevTier,
      status: after,
      message: upgraded
        ? `Lisensi berhasil diperbarui dari ${prevTier} ke ${after.license?.tier}!`
        : `Lisensi sudah terbaru (${after.license?.tier ?? "-"}).`,
    };
  } catch {
    // Offline or timeout — preserve existing offline Ed25519 certificate untouched
    return {
      synced: false,
      status: before,
      message: "Tidak dapat terhubung ke server (mode offline tetap aktif).",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function deactivateLicense(): Promise<LicenseStatus> {
  const stored = readStoredLicense();
  const hwid = getMachineHwid();
  const serverBase = getLicenseServerUrl();

  // Automatically release this PC's device slot on the Cloudflare server so user can move to another PC
  if (stored?.shortCode && serverBase) {
    const deactUrl = serverBase.endsWith("/api/activate")
      ? serverBase.replace(/\/api\/activate$/, "/api/deactivate")
      : `${serverBase}/api/deactivate`;
    try {
      await fetch(deactUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ licenseKey: stored.shortCode, hwid }),
      });
    } catch {
      // ignore offline deactivation network errors; still clear local file
    }
  }

  const candidates = [
    getLicenseFilePath(),
    path.join(ROOT_DIR, ".license.json"),
  ];
  for (const fp of candidates) {
    try {
      if (fs.existsSync(fp)) fs.rmSync(fp, { force: true });
    } catch {
      // ignore
    }
  }
  return getLicenseStatus();
}

/**
 * Express API middleware enforcing an active, cryptographically valid license
 * on all protected Studio API routes.
 */
export function requireValidLicense(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  if (!LICENSING_ENABLED) {
    next();
    return;
  }

  const p = req.path;
  // Always allow health, license activation endpoints, and read-only settings
  if (
    p === "/api/health" ||
    p.startsWith("/api/license") ||
    (p === "/api/settings" && req.method === "GET")
  ) {
    next();
    return;
  }

  // Only guard /api/* routes (static UI HTML/JS/CSS must still load so Activation Gate can render!)
  if (!p.startsWith("/api/")) {
    next();
    return;
  }

  const status = getLicenseStatus();
  if (!status.licensed) {
    res.status(402).json({
      error: "LICENSE_REQUIRED",
      message:
        status.reason ??
        "Aplikasi belum diaktivasi. Masukkan License Key yang valid.",
      hwid: status.hwid,
    });
    return;
  }

  next();
}
