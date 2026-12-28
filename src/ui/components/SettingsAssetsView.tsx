import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  FolderOpen,
  Globe,
  KeyRound,
  LogOut,
  Moon,
  Music,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Sun,
  Upload,
  Volume2,
} from "lucide-react";
import { useI18n } from "../i18n";
import {
  apiJson,
  type AssetsInventory,
  type LicenseStatus,
  type SettingsState,
} from "../types";

export const SettingsAssetsView: React.FC<{
  settings: SettingsState | null;
  licenseStatus?: LicenseStatus | null;
  isActive: boolean;
  onRefresh: () => Promise<void>;
  onLicenseChanged?: (next: LicenseStatus) => void;
}> = ({ settings, licenseStatus, isActive, onRefresh, onLicenseChanged }) => {
  const { t, bi, lang, setLang, theme, setTheme } = useI18n();

  const [geminiKey, setGeminiKey] = useState("");
  const [groqKey, setGroqKey] = useState("");
  const [deepgramKey, setDeepgramKey] = useState("");
  const [openaiKey, setOpenaiKey] = useState("");
  const [pexelsKey, setPexelsKey] = useState("");
  const [pixabayKey, setPixabayKey] = useState("");
  const [sttProvider, setSttProvider] = useState<SettingsState["sttProvider"]>("groq");
  const [directorModel, setDirectorModel] = useState("gemini-helium");
  const [imageModel, setImageModel] = useState("gemini-nano-banana-2.1");
  const [videoModel, setVideoModel] = useState("gemini-omni-1.2-flash");
  const [encoder, setEncoder] = useState<SettingsState["ffmpegEncoder"]>("auto");
  const [perfMode, setPerfMode] = useState<"auto" | "low" | "balanced" | "fast">("auto");
  const [outputDir, setOutputDir] = useState("");
  const [pickingFolder, setPickingFolder] = useState(false);
  const [savingFolder, setSavingFolder] = useState(false);
  const [folderMsg, setFolderMsg] = useState<string | null>(null);
  const [folderErr, setFolderErr] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [assets, setAssets] = useState<AssetsInventory | null>(null);
  const [uploadKind, setUploadKind] = useState<"sfx" | "bgm">("sfx");
  const [uploadBucket, setUploadBucket] = useState("soft_pop");
  const [assetMsg, setAssetMsg] = useState<string | null>(null);
  const auditionAudioRef = useRef<HTMLAudioElement | null>(null);

  const [copiedHwid, setCopiedHwid] = useState(false);
  const [showSwitchKey, setShowSwitchKey] = useState(false);
  const [newLicenseKey, setNewLicenseKey] = useState("");
  const [licenseBusy, setLicenseBusy] = useState(false);
  const [licenseMsg, setLicenseMsg] = useState<string | null>(null);
  const [licenseErr, setLicenseErr] = useState<string | null>(null);

  const handleCopyHwid = async () => {
    if (!licenseStatus?.hwid) return;
    try {
      await navigator.clipboard.writeText(licenseStatus.hwid);
      setCopiedHwid(true);
      setTimeout(() => setCopiedHwid(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleSwitchLicenseKey = async () => {
    const cleaned = newLicenseKey.trim();
    if (!cleaned) return;
    setLicenseBusy(true);
    setLicenseErr(null);
    setLicenseMsg(null);
    try {
      const res = await apiJson<{ ok: boolean; status: LicenseStatus }>(
        "/api/license/activate",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key: cleaned }),
        }
      );
      if (res.status.licensed) {
        onLicenseChanged?.(res.status);
        setNewLicenseKey("");
        setShowSwitchKey(false);
        setLicenseMsg(
          bi("License Key berhasil diperbarui!", "License Key updated!")
        );
      }
    } catch (err) {
      setLicenseErr(err instanceof Error ? err.message : String(err));
    } finally {
      setLicenseBusy(false);
    }
  };

  const handleSyncLicense = async () => {
    setLicenseBusy(true);
    setLicenseErr(null);
    setLicenseMsg(null);
    try {
      const res = await apiJson<{
        synced: boolean;
        upgraded?: boolean;
        revoked?: boolean;
        status: LicenseStatus;
        message?: string;
      }>("/api/license/sync", { method: "POST" });
      if (res.status) {
        onLicenseChanged?.(res.status);
      }
      if (res.revoked) {
        setLicenseErr(res.message ?? bi("Lisensi telah dinonaktifkan.", "License was revoked."));
      } else if (res.synced) {
        setLicenseMsg(
          res.message ??
            bi("Status lisensi berhasil disinkronkan.", "License status synced.")
        );
      } else {
        setLicenseMsg(
          res.message ??
            bi("Status lisensi sudah terbaru.", "License status is up to date.")
        );
      }
    } catch (err) {
      setLicenseErr(err instanceof Error ? err.message : String(err));
    } finally {
      setLicenseBusy(false);
    }
  };

  const handleDeactivateLicense = async () => {
    const ok = window.confirm(
      bi(
        "Nonaktifkan lisensi di komputer ini? Anda harus memasukkan License Key lagi untuk membuka aplikasi.",
        "Deactivate license on this PC? You will need to enter a License Key again to unlock the app."
      )
    );
    if (!ok) return;
    setLicenseBusy(true);
    try {
      const res = await apiJson<{ ok: boolean; status: LicenseStatus }>(
        "/api/license/deactivate",
        { method: "POST" }
      );
      onLicenseChanged?.(res.status);
    } finally {
      setLicenseBusy(false);
    }
  };

  const stopAuditionAudio = () => {
    if (auditionAudioRef.current) {
      auditionAudioRef.current.pause();
      auditionAudioRef.current.src = "";
      auditionAudioRef.current = null;
    }
  };

  useEffect(() => {
    if (!isActive) stopAuditionAudio();
    return () => stopAuditionAudio();
  }, [isActive]);

  const loadAssets = async () => {
    const data = await apiJson<AssetsInventory>("/api/assets");
    setAssets(data);
  };

  useEffect(() => {
    if (settings) {
      setSttProvider(settings.sttProvider);
      setDirectorModel(settings.geminiDirectorModel);
      setImageModel(settings.geminiImageModel);
      setVideoModel(settings.geminiVideoModel ?? "gemini-omni-1.2-flash");
      setEncoder(settings.ffmpegEncoder);
      setPerfMode(settings.perfMode ?? "auto");
      setOutputDir(settings.outputDir ?? settings.defaultOutputDir ?? "");
    }
  }, [settings]);

  useEffect(() => {
    void loadAssets();
  }, []);

  const isCustomOutputDir = Boolean(
    settings?.outputDir &&
      settings?.defaultOutputDir &&
      settings.outputDir.toLowerCase() !== settings.defaultOutputDir.toLowerCase()
  );

  const saveOutputFolder = async (nextDir: string) => {
    setSavingFolder(true);
    setFolderMsg(null);
    setFolderErr(null);
    try {
      const res = await apiJson<{ ok: boolean; outputDir: string }>("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ outputDir: nextDir }),
      });
      setOutputDir(res.outputDir);
      setFolderMsg(t("outputFolderSaved"));
      await onRefresh();
    } catch (err) {
      setFolderErr(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingFolder(false);
    }
  };

  const handleBrowseFolder = async () => {
    setPickingFolder(true);
    setFolderErr(null);
    setFolderMsg(null);
    try {
      const res = await apiJson<{ path: string | null }>("/api/system/pick-folder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ initialDir: outputDir || settings?.outputDir }),
      });
      if (res.path) {
        setOutputDir(res.path);
        await saveOutputFolder(res.path);
      }
    } catch (err) {
      setFolderErr(err instanceof Error ? err.message : String(err));
    } finally {
      setPickingFolder(false);
    }
  };

  const handleOpenOutputFolder = async () => {
    await apiJson("/api/system/open-output-folder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dir: outputDir || settings?.outputDir }),
    });
  };

  const handleResetOutputFolder = async () => {
    await saveOutputFolder("");
  };

  const handleSaveSettings = async () => {
    setSavedMsg(null);
    await apiJson("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        geminiApiKey: geminiKey,
        groqApiKey: groqKey,
        deepgramApiKey: deepgramKey,
        openaiApiKey: openaiKey,
        pexelsApiKey: pexelsKey,
        pixabayApiKey: pixabayKey,
        sttProvider,
        geminiDirectorModel: directorModel,
        geminiVisionModel: directorModel,
        geminiImageModel: imageModel,
        geminiVideoModel: videoModel,
        ffmpegEncoder: encoder,
        perfMode,
        outputDir,
      }),
    });
    setGeminiKey("");
    setGroqKey("");
    setDeepgramKey("");
    setOpenaiKey("");
    setPexelsKey("");
    setPixabayKey("");
    setSavedMsg(
      bi(
        "Pengaturan disimpan ke .env dan langsung aktif.",
        "Settings saved to .env and active immediately."
      )
    );
    await onRefresh();
  };

  const playAudio = (relPath: string) => {
    if (!isActive) return;
    stopAuditionAudio();
    const audio = new Audio(`/api/assets/play?rel=${encodeURIComponent(relPath)}`);
    auditionAudioRef.current = audio;
    audio.onended = () => {
      if (auditionAudioRef.current === audio) auditionAudioRef.current = null;
    };
    void audio.play();
  };

  const handleUploadAsset = async (file: File | null) => {
    if (!file) return;
    setAssetMsg(null);
    const form = new FormData();
    form.append("file", file);
    form.append("kind", uploadKind);
    form.append("bucket", uploadBucket);
    const res = await fetch("/api/assets/upload", { method: "POST", body: form });
    if (res.ok) {
      setAssetMsg(
        bi(
          `Berhasil mengunggah ${file.name} ke ${uploadKind}/${uploadBucket}.`,
          `Uploaded ${file.name} to ${uploadKind}/${uploadBucket}.`
        )
      );
      await loadAssets();
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t("settingsTitle")}</h1>
          <p className="page-subtitle">{t("settingsSubtitle")}</p>
        </div>
      </div>

      {/* LICENSE & HARDWARE ID CARD (hidden while pre-1.0.0 open beta flag is off) */}
      {licenseStatus && licenseStatus.licensingEnabled !== false && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
              marginBottom: 14,
            }}
          >
            <h2 className="card-title" style={{ marginBottom: 0 }}>
              <ShieldCheck size={16} />{" "}
              {bi("Lisensi & Proteksi Perangkat (HWID)", "License & Device Protection (HWID)")}
            </h2>
            {licenseStatus.license && (
              <span className="badge ok">
                {licenseStatus.license.tier} •{" "}
                {licenseStatus.license.expiresAt
                  ? `${licenseStatus.license.daysRemaining ?? 0} ${bi("hari tersisa", "days left")}`
                  : "LIFETIME"}
              </span>
            )}
          </div>

          <div className="grid-even" style={{ marginBottom: 12 }}>
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 9,
                background: "var(--surface-2)",
                border: "1px solid var(--border)",
                fontSize: 12.5,
                lineHeight: 1.65,
              }}
            >
              <div>
                <span style={{ color: "var(--muted)" }}>{bi("Pemilik:", "Licensed to:")} </span>
                <strong>{licenseStatus.license?.name ?? "-"}</strong>
              </div>
              <div>
                <span style={{ color: "var(--muted)" }}>ID: </span>
                <code>{licenseStatus.license?.id ?? "-"}</code>{" "}
                <span style={{ color: "var(--muted)", marginLeft: 8 }}>Key: </span>
                <code>{licenseStatus.license?.keyPreview ?? "-"}</code>
              </div>
              <div>
                <span style={{ color: "var(--muted)" }}>{bi("Kunci Perangkat:", "Device Lock:")} </span>
                <span>
                  {licenseStatus.license?.hwidBound
                    ? bi("Terkunci khusus PC ini (HWID Bound)", "Locked to this PC (HWID Bound)")
                    : bi("Lisensi Fleksibel (ANY HWID)", "Flexible License (ANY HWID)")}
                </span>
              </div>
            </div>

            <div
              style={{
                padding: "10px 12px",
                borderRadius: 9,
                background: "var(--surface-2)",
                border: "1px solid var(--border)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <div>
                <div style={{ fontSize: 11.5, color: "var(--muted)", marginBottom: 4 }}>
                  {bi("Device ID (HWID) PC Ini:", "This PC's Device ID (HWID):")}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <code
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: "var(--accent)",
                      letterSpacing: "0.05em",
                    }}
                  >
                    {licenseStatus.hwid}
                  </code>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={handleCopyHwid}
                  >
                    {copiedHwid ? <Check size={12} /> : <Copy size={12} />}
                    {copiedHwid ? bi("Disalin", "Copied") : bi("Salin", "Copy")}
                  </button>
                </div>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={licenseBusy}
                  onClick={handleSyncLicense}
                  title={bi(
                    "Cek apakah admin sudah meng-upgrade paket lisensi Anda tanpa perlu ganti key",
                    "Check if your license tier has been upgraded without changing your key"
                  )}
                >
                  <RefreshCw size={12} />{" "}
                  {bi("Cek Upgrade", "Check Upgrade")}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setShowSwitchKey((v) => !v)}
                >
                  <KeyRound size={12} />{" "}
                  {bi("Ganti License Key", "Switch License Key")}
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  disabled={licenseBusy}
                  onClick={handleDeactivateLicense}
                >
                  <LogOut size={12} />{" "}
                  {bi("Nonaktifkan", "Deactivate")}
                </button>
              </div>
            </div>
          </div>

          {showSwitchKey && (
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <input
                className="input"
                value={newLicenseKey}
                onChange={(e) => setNewLicenseKey(e.target.value)}
                placeholder="AES-4K9M-8P2X-7R1Q"
                style={{ flex: 1, fontFamily: "var(--font-mono, monospace)", fontSize: 12 }}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={licenseBusy}
                onClick={handleSwitchLicenseKey}
              >
                <Check size={13} /> {bi("Terapkan", "Apply")}
              </button>
            </div>
          )}

          {licenseMsg && (
            <div className="banner-ok" style={{ marginTop: 10 }}>
              {licenseMsg}
            </div>
          )}
          {licenseErr && (
            <div className="banner-err" style={{ marginTop: 10 }}>
              {licenseErr}
            </div>
          )}
        </div>
      )}

      {/* TOP FULL-WIDTH CARD: Appearance (Dark/Light), Language (ID/EN), and Output Folder */}
      <div className="card" style={{ marginBottom: 20 }}>
        <h2 className="card-title">
          <Sliders size={16} /> {t("appPrefsTitle")}
        </h2>

        <div className="grid-even" style={{ marginBottom: 16 }}>
          {/* Dark / Light Mode */}
          <div className="field" style={{ marginBottom: 0 }}>
            <label>{t("themeLabel")}</label>
            <div className="seg-toggle">
              <button
                type="button"
                className={`seg-btn ${theme === "dark" ? "active" : ""}`}
                onClick={() => setTheme("dark")}
              >
                <Moon size={14} /> {t("themeDark")}
              </button>
              <button
                type="button"
                className={`seg-btn ${theme === "light" ? "active" : ""}`}
                onClick={() => setTheme("light")}
              >
                <Sun size={14} /> {t("themeLight")}
              </button>
            </div>
          </div>

          {/* Language: Bahasa Indonesia / English */}
          <div className="field" style={{ marginBottom: 0 }}>
            <label>
              <Globe size={12} style={{ verticalAlign: "-1px", marginRight: 4 }} />
              {t("langLabel")}
            </label>
            <div className="seg-toggle">
              <button
                type="button"
                className={`seg-btn ${lang === "id" ? "active" : ""}`}
                onClick={() => setLang("id")}
              >
                <Globe size={14} /> {t("langId")}
              </button>
              <button
                type="button"
                className={`seg-btn ${lang === "en" ? "active" : ""}`}
                onClick={() => setLang("en")}
              >
                <Globe size={14} /> {t("langEn")}
              </button>
            </div>
          </div>
        </div>

        {/* Project Output Folder Setting */}
        <div className="field" style={{ marginBottom: 0 }}>
          <label>
            {t("outputFolderLabel")}{" "}
            <span className={`badge ${isCustomOutputDir ? "ok" : "neutral"}`}>
              {isCustomOutputDir
                ? t("outputFolderCustomTag")
                : t("outputFolderDefaultTag")}
            </span>
          </label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input
              className="input"
              style={{ flex: "1 1 320px", fontFamily: "var(--font-mono)", fontSize: 12.5 }}
              value={outputDir}
              placeholder={settings?.defaultOutputDir ?? ""}
              onChange={(e) => setOutputDir(e.target.value)}
            />
            <button
              type="button"
              className="btn"
              disabled={pickingFolder || savingFolder}
              onClick={() => void handleBrowseFolder()}
            >
              <FolderOpen size={14} />{" "}
              {pickingFolder ? t("pickingFolder") : t("browse")}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={savingFolder}
              onClick={() => void saveOutputFolder(outputDir)}
            >
              <Save size={14} /> {t("applyFolder")}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => void handleOpenOutputFolder()}
              title={t("openFolder")}
            >
              {t("open")}
            </button>
            {isCustomOutputDir && (
              <button
                type="button"
                className="btn"
                disabled={savingFolder}
                onClick={() => void handleResetOutputFolder()}
                title={settings?.defaultOutputDir}
              >
                <RotateCcw size={13} /> {t("resetDefault")}
              </button>
            )}
          </div>
          <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 4 }}>
            {t("outputFolderHint")}
          </div>
          {folderMsg && (
            <div
              style={{
                marginTop: 8,
                padding: "7px 11px",
                borderRadius: 8,
                background: "var(--success-soft)",
                color: "var(--success-ink)",
                fontSize: 12,
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Check size={14} /> {folderMsg}
            </div>
          )}
          {folderErr && (
            <div
              style={{
                marginTop: 8,
                padding: "7px 11px",
                borderRadius: 8,
                background: "var(--danger-soft)",
                color: "var(--danger-ink)",
                fontSize: 12,
              }}
            >
              {folderErr}
            </div>
          )}
        </div>
      </div>

      <div className="grid-2">
        {/* LEFT: API Keys & Engine */}
        <div className="card">
          <h2 className="card-title">
            <KeyRound size={16} />{" "}
            {bi("Koneksi AI & Transkrip (.env)", "AI & Transcription Connections (.env)")}
          </h2>

          <div className="field">
            <label>
              GEMINI_API_KEY{" "}
              <span className={`badge ${settings?.hasGeminiKey ? "ok" : "warn"}`}>
                {settings?.hasGeminiKey ? t("connected") : t("notFilled")}
              </span>
            </label>
            <input
              type="password"
              className="input"
              placeholder={
                settings?.hasGeminiKey
                  ? bi(
                      "Kosongkan jika tidak ingin mengganti key tersimpan",
                      "Leave blank to keep existing saved key"
                    )
                  : bi("Masukkan Gemini API key...", "Enter Gemini API key...")
              }
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
            />
          </div>

          <div className="field">
            <label>
              GROQ_API_KEY ({bi("Default STT Indo-English", "Default Indo-English STT")}){" "}
              <span className={`badge ${settings?.hasGroqKey ? "ok" : "warn"}`}>
                {settings?.hasGroqKey ? t("connected") : t("notFilled")}
              </span>
            </label>
            <input
              type="password"
              className="input"
              placeholder={
                settings?.hasGroqKey
                  ? bi(
                      "Kosongkan jika tidak ingin mengganti key tersimpan",
                      "Leave blank to keep existing saved key"
                    )
                  : bi("Masukkan Groq API key...", "Enter Groq API key...")
              }
              value={groqKey}
              onChange={(e) => setGroqKey(e.target.value)}
            />
          </div>

          <div className="grid-even">
            <div className="field">
              <label>
                DEEPGRAM_API_KEY{" "}
                <span className={`badge ${settings?.hasDeepgramKey ? "ok" : "neutral"}`}>
                  {settings?.hasDeepgramKey ? t("active") : t("optional")}
                </span>
              </label>
              <input
                type="password"
                className="input"
                placeholder={bi("Opsional...", "Optional...")}
                value={deepgramKey}
                onChange={(e) => setDeepgramKey(e.target.value)}
              />
            </div>
            <div className="field">
              <label>
                OPENAI_API_KEY{" "}
                <span className={`badge ${settings?.hasOpenaiKey ? "ok" : "neutral"}`}>
                  {settings?.hasOpenaiKey ? t("active") : t("optional")}
                </span>
              </label>
              <input
                type="password"
                className="input"
                placeholder={bi("Opsional...", "Optional...")}
                value={openaiKey}
                onChange={(e) => setOpenaiKey(e.target.value)}
              />
            </div>
          </div>

          <div className="grid-even">
            <div className="field">
              <label>{bi("Provider STT Aktif", "Active STT Provider")}</label>
              <select
                className="select"
                value={sttProvider}
                onChange={(e) =>
                  setSttProvider(e.target.value as SettingsState["sttProvider"])
                }
              >
                <option value="groq">
                  {bi(
                    "Groq Whisper (Default — Cepat & Akurat)",
                    "Groq Whisper (Default — Fast & Accurate)"
                  )}
                </option>
                <option value="deepgram">Deepgram Nova-3</option>
                <option value="gemini">Gemini Transcribe 1</option>
                <option value="openai">OpenAI Whisper</option>
              </select>
            </div>
            <div className="field">
              <label>{bi("Encoder Video FFmpeg", "FFmpeg Video Encoder")}</label>
              <select
                className="select"
                value={encoder}
                onChange={(e) =>
                  setEncoder(e.target.value as SettingsState["ffmpegEncoder"])
                }
              >
                <option value="auto">
                  {bi("Auto (GPU NVENC jika tersedia)", "Auto (GPU NVENC if available)")}
                </option>
                <option value="nvenc">NVIDIA NVENC (GPU)</option>
                <option value="libx264">libx264 (CPU)</option>
              </select>
            </div>
          </div>

          <div className="grid-even">
            <div className="field">
              <label>
                PEXELS_API_KEY ({bi("Auto B-Roll Stock", "Auto B-Roll Stock")}){" "}
                <span className={`badge ${settings?.hasPexelsKey ? "ok" : "neutral"}`}>
                  {settings?.hasPexelsKey ? t("active") : t("optional")}
                </span>
              </label>
              <input
                type="password"
                className="input"
                placeholder={
                  settings?.hasPexelsKey
                    ? bi("Kosongkan untuk mempertahankan key", "Leave blank to keep saved key")
                    : bi("Gratis dari pexels.com/api", "Free from pexels.com/api")
                }
                value={pexelsKey}
                onChange={(e) => setPexelsKey(e.target.value)}
              />
            </div>
            <div className="field">
              <label>
                PIXABAY_API_KEY ({bi("Auto B-Roll Stock", "Auto B-Roll Stock")}){" "}
                <span className={`badge ${settings?.hasPixabayKey ? "ok" : "neutral"}`}>
                  {settings?.hasPixabayKey ? t("active") : t("optional")}
                </span>
              </label>
              <input
                type="password"
                className="input"
                placeholder={
                  settings?.hasPixabayKey
                    ? bi("Kosongkan untuk mempertahankan key", "Leave blank to keep saved key")
                    : bi("Gratis dari pixabay.com/api/docs", "Free from pixabay.com/api/docs")
                }
                value={pixabayKey}
                onChange={(e) => setPixabayKey(e.target.value)}
              />
            </div>
          </div>

          <div className="grid-even">
            <div className="field">
              <label>{bi("Model AI Director & Vision QA", "AI Director & Vision QA Model")}</label>
              <input
                className="input"
                value={directorModel}
                onChange={(e) => setDirectorModel(e.target.value)}
              />
            </div>
            <div className="field">
              <label>{bi("Model Ilustrasi & Motion B-Roll", "Illustration & Motion B-Roll Model")}</label>
              <input
                className="input"
                value={imageModel}
                onChange={(e) => setImageModel(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label>{bi("Model AI Video B-Roll (Full Video Generation)", "AI Video B-Roll Model (Full Video Generation)")}</label>
            <input
              className="input"
              value={videoModel}
              onChange={(e) => setVideoModel(e.target.value)}
            />
          </div>

          <div className="field">
            <label>
              {bi("Mode Performa Render & RAM", "Render Performance & RAM Mode")}{" "}
              {settings?.hardware && (
                <span className="badge neutral" style={{ marginLeft: 6 }}>
                  PC: {settings.hardware.totalRamGb} GB RAM •{" "}
                  {settings.hardware.cpuThreads} Threads
                </span>
              )}
            </label>
            <select
              className="select"
              value={perfMode}
              onChange={(e) =>
                setPerfMode(
                  e.target.value as "auto" | "low" | "balanced" | "fast"
                )
              }
            >
              <option value="auto">
                {bi(
                  "Otomatis sesuai spek PC (Rekomendasi)",
                  "Automatic based on PC specs (Recommended)"
                )}
              </option>
              <option value="low">
                {bi(
                  "Hemat RAM / Spek Rendah (4–8 GB RAM • 1 Worker • Cache 96 MB)",
                  "Low RAM / Light Specs (4–8 GB RAM • 1 Worker • 96 MB Cache)"
                )}
              </option>
              <option value="balanced">
                {bi(
                  "Seimbang (8–16 GB RAM • 2 Worker • Cache 192 MB)",
                  "Balanced (8–16 GB RAM • 2 Workers • 192 MB Cache)"
                )}
              </option>
              <option value="fast">
                {bi(
                  "Performa Tinggi (>16 GB RAM • hingga 4 Worker)",
                  "High Performance (>16 GB RAM • up to 4 Workers)"
                )}
              </option>
            </select>
            {settings?.hardware && (
              <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 4 }}>
                {bi("Aktif saat ini:", "Currently active:")} {settings.hardware.label}
              </div>
            )}
          </div>

          {savedMsg && (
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
                gap: 6,
              }}
            >
              <Check size={14} /> {savedMsg}
            </div>
          )}

          <button
            className="btn btn-primary"
            onClick={() => void handleSaveSettings()}
          >
            <Save size={15} /> {bi("Simpan Pengaturan", "Save Settings")}
          </button>
        </div>

        {/* RIGHT: SFX & BGM Library */}
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div className="card">
            <h2 className="card-title">
              <Volume2 size={16} />{" "}
              {bi("Micro-SFX Bawaan & Custom", "Built-in & Custom Micro-SFX")}
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {assets?.sfx.map((s) => (
                <div
                  key={s.category}
                  style={{
                    padding: "10px 12px",
                    borderRadius: 8,
                    background: "var(--panel)",
                    border: "1px solid var(--border)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>{s.category}</div>
                      <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                        {s.customFiles.length > 0
                          ? bi(
                              `${s.customFiles.length} file SFX studio aktif (dirotasi otomatis)`,
                              `${s.customFiles.length} active studio SFX files (auto-rotated)`
                            )
                          : bi(
                              "Menggunakan micro-SFX sintetis bawaan",
                              "Using built-in synthesized micro-SFX"
                            )}
                      </div>
                    </div>
                    {s.builtIn && (
                      <button
                        className="btn btn-sm"
                        onClick={() =>
                          playAudio(
                            s.customFiles[0]?.relPath ?? s.builtIn!.relPath
                          )
                        }
                      >
                        <Volume2 size={13} /> {t("test")}
                      </button>
                    )}
                  </div>
                  {s.customFiles.length > 0 && (
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 5,
                        marginTop: 8,
                      }}
                    >
                      {s.customFiles.map((cf) => (
                        <button
                          key={cf.relPath}
                          type="button"
                          onClick={() => playAudio(cf.relPath)}
                          style={{
                            padding: "3px 8px",
                            borderRadius: 6,
                            border: "1px solid var(--border-strong)",
                            background: "var(--surface)",
                            fontSize: 11,
                            color: "var(--text)",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                          title={`${bi("Putar", "Play")} ${cf.relPath}`}
                        >
                          <Volume2 size={10} color="var(--accent)" />
                          {cf.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <h2 className="card-title">
              <Music size={16} />{" "}
              {bi("Unggah Koleksi SFX / BGM Pribadi", "Upload Custom SFX / BGM")}
            </h2>
            <div className="grid-even">
              <div className="field">
                <label>{bi("Jenis Aset", "Asset Type")}</label>
                <select
                  className="select"
                  value={uploadKind}
                  onChange={(e) => {
                    const next = e.target.value as "sfx" | "bgm";
                    setUploadKind(next);
                    setUploadBucket(next === "sfx" ? "soft_pop" : "warm");
                  }}
                >
                  <option value="sfx">Sound Effect (SFX)</option>
                  <option value="bgm">Background Music (BGM)</option>
                </select>
              </div>
              <div className="field">
                <label>{bi("Kategori / Mood", "Category / Mood")}</label>
                <select
                  className="select"
                  value={uploadBucket}
                  onChange={(e) => setUploadBucket(e.target.value)}
                >
                  {uploadKind === "sfx" ? (
                    <>
                      <option value="soft_pop">soft_pop</option>
                      <option value="mech_tick">mech_tick</option>
                      <option value="air_whoosh">air_whoosh</option>
                      <option value="counter_click">counter_click</option>
                      <option value="subtle_riser">subtle_riser</option>
                      <option value="chapter_chime">chapter_chime</option>
                    </>
                  ) : (
                    <>
                      <option value="warm">warm</option>
                      <option value="corporate">corporate</option>
                      <option value="calm">calm</option>
                      <option value="minimal">minimal</option>
                    </>
                  )}
                </select>
              </div>
            </div>

            <label
              className="btn"
              style={{ width: "100%", justifyContent: "center" }}
            >
              <Upload size={15} />{" "}
              {bi("Pilih File Audio (.wav / .mp3)", "Choose Audio File (.wav / .mp3)")}
              <input
                type="file"
                accept="audio/*"
                hidden
                onChange={(e) => void handleUploadAsset(e.target.files?.[0] ?? null)}
              />
            </label>

            {assetMsg && (
              <div style={{ marginTop: 10, fontSize: 12, color: "var(--success-ink)" }}>
                {assetMsg}
              </div>
            )}

            {assets && (
              <div style={{ marginTop: 14 }}>
                <div style={{ fontSize: 11.5, color: "var(--muted)", marginBottom: 6 }}>
                  {bi("BGM TERSEDIA:", "AVAILABLE BGM:")}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {assets.bgm.map((b) => (
                    <span
                      key={b.mood}
                      className={`badge ${b.files.length > 0 ? "ok" : "neutral"}`}
                    >
                      {b.mood}: {b.files.length} {bi("track", "tracks")}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
