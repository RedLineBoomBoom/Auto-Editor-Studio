import React, { useEffect, useRef, useState } from "react";
import { Check, KeyRound, Music, Save, Upload, Volume2 } from "lucide-react";
import { apiJson, type AssetsInventory, type SettingsState } from "../types";

export const SettingsAssetsView: React.FC<{
  settings: SettingsState | null;
  isActive: boolean;
  onRefresh: () => Promise<void>;
}> = ({ settings, isActive, onRefresh }) => {
  const [geminiKey, setGeminiKey] = useState("");
  const [groqKey, setGroqKey] = useState("");
  const [deepgramKey, setDeepgramKey] = useState("");
  const [openaiKey, setOpenaiKey] = useState("");
  const [sttProvider, setSttProvider] = useState<SettingsState["sttProvider"]>("groq");
  const [directorModel, setDirectorModel] = useState("gemini-helium");
  const [imageModel, setImageModel] = useState("gemini-nano-banana-2.1");
  const [encoder, setEncoder] = useState<SettingsState["ffmpegEncoder"]>("auto");
  const [perfMode, setPerfMode] = useState<"auto" | "low" | "balanced" | "fast">("auto");
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [assets, setAssets] = useState<AssetsInventory | null>(null);
  const [uploadKind, setUploadKind] = useState<"sfx" | "bgm">("sfx");
  const [uploadBucket, setUploadBucket] = useState("soft_pop");
  const [assetMsg, setAssetMsg] = useState<string | null>(null);
  const auditionAudioRef = useRef<HTMLAudioElement | null>(null);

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
      setEncoder(settings.ffmpegEncoder);
      setPerfMode(settings.perfMode ?? "auto");
    }
  }, [settings]);

  useEffect(() => {
    void loadAssets();
  }, []);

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
        sttProvider,
        geminiDirectorModel: directorModel,
        geminiVisionModel: directorModel,
        geminiImageModel: imageModel,
        ffmpegEncoder: encoder,
        perfMode,
      }),
    });
    setGeminiKey("");
    setGroqKey("");
    setDeepgramKey("");
    setOpenaiKey("");
    setSavedMsg("Pengaturan disimpan ke .env dan langsung aktif.");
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
      setAssetMsg(`Berhasil mengunggah ${file.name} ke ${uploadKind}/${uploadBucket}.`);
      await loadAssets();
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Aset Audio &amp; Pengaturan API</h1>
          <p className="page-subtitle">
            Atur API key tanpa perlu membuka file <code>.env</code>, dengarkan
            micro-SFX bawaan, dan tambahkan koleksi SFX/BGM pribadimu.
          </p>
        </div>
      </div>

      <div className="grid-2">
        {/* LEFT: API Keys & Engine */}
        <div className="card">
          <h2 className="card-title">
            <KeyRound size={16} /> Koneksi AI &amp; Transkrip (.env)
          </h2>

          <div className="field">
            <label>
              GEMINI_API_KEY{" "}
              <span className={`badge ${settings?.hasGeminiKey ? "ok" : "warn"}`}>
                {settings?.hasGeminiKey ? "Terhubung" : "Belum Diisi"}
              </span>
            </label>
            <input
              type="password"
              className="input"
              placeholder={
                settings?.hasGeminiKey
                  ? "Kosongkan jika tidak ingin mengganti key tersimpan"
                  : "Masukkan Gemini API key..."
              }
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
            />
          </div>

          <div className="field">
            <label>
              GROQ_API_KEY (Default STT Indo-English){" "}
              <span className={`badge ${settings?.hasGroqKey ? "ok" : "warn"}`}>
                {settings?.hasGroqKey ? "Terhubung" : "Belum Diisi"}
              </span>
            </label>
            <input
              type="password"
              className="input"
              placeholder={
                settings?.hasGroqKey
                  ? "Kosongkan jika tidak ingin mengganti key tersimpan"
                  : "Masukkan Groq API key..."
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
                  {settings?.hasDeepgramKey ? "Aktif" : "Opsional"}
                </span>
              </label>
              <input
                type="password"
                className="input"
                placeholder="Opsional..."
                value={deepgramKey}
                onChange={(e) => setDeepgramKey(e.target.value)}
              />
            </div>
            <div className="field">
              <label>
                OPENAI_API_KEY{" "}
                <span className={`badge ${settings?.hasOpenaiKey ? "ok" : "neutral"}`}>
                  {settings?.hasOpenaiKey ? "Aktif" : "Opsional"}
                </span>
              </label>
              <input
                type="password"
                className="input"
                placeholder="Opsional..."
                value={openaiKey}
                onChange={(e) => setOpenaiKey(e.target.value)}
              />
            </div>
          </div>

          <div className="grid-even">
            <div className="field">
              <label>Provider STT Aktif</label>
              <select
                className="select"
                value={sttProvider}
                onChange={(e) =>
                  setSttProvider(e.target.value as SettingsState["sttProvider"])
                }
              >
                <option value="groq">Groq Whisper (Default — Cepat &amp; Akurat)</option>
                <option value="deepgram">Deepgram Nova-3</option>
                <option value="gemini">Gemini Transcribe 1</option>
                <option value="openai">OpenAI Whisper</option>
              </select>
            </div>
            <div className="field">
              <label>Encoder Video FFmpeg</label>
              <select
                className="select"
                value={encoder}
                onChange={(e) =>
                  setEncoder(e.target.value as SettingsState["ffmpegEncoder"])
                }
              >
                <option value="auto">Auto (GTX NVENC jika tersedia)</option>
                <option value="nvenc">NVIDIA NVENC (GPU)</option>
                <option value="libx264">libx264 (CPU)</option>
              </select>
            </div>
          </div>

          <div className="grid-even">
            <div className="field">
              <label>Model AI Director &amp; Vision QA</label>
              <input
                className="input"
                value={directorModel}
                onChange={(e) => setDirectorModel(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Model Ilustrasi Fallback (20%)</label>
              <input
                className="input"
                value={imageModel}
                onChange={(e) => setImageModel(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label>
              Mode Performa Render &amp; RAM{" "}
              {settings?.hardware && (
                <span className="badge" style={{ marginLeft: 6 }}>
                  PC: {settings.hardware.totalRamGb} GB RAM •{" "}
                  {settings.hardware.cpuThreads} Thread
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
                Otomatis sesuai spek PC (Rekomendasi)
              </option>
              <option value="low">
                Hemat RAM / Spek Rendah (4–8 GB RAM • 1 Worker • Cache 96 MB)
              </option>
              <option value="balanced">
                Seimbang (8–16 GB RAM • 2 Worker • Cache 192 MB)
              </option>
              <option value="fast">
                Performa Tinggi (&gt;16 GB RAM • hingga 4 Worker)
              </option>
            </select>
            {settings?.hardware && (
              <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 4 }}>
                Aktif saat ini: {settings.hardware.label}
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
                color: "#6ce3b1",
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
            <Save size={15} /> Simpan Pengaturan
          </button>
        </div>

        {/* RIGHT: SFX & BGM Library */}
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div className="card">
            <h2 className="card-title">
              <Volume2 size={16} /> Micro-SFX Bawaan &amp; Custom
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {assets?.sfx.map((s) => (
                <div
                  key={s.category}
                  style={{
                    padding: "10px 12px",
                    borderRadius: 8,
                    background: "#12141a",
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
                          ? `${s.customFiles.length} file SFX studio aktif (dirotasi otomatis)`
                          : "Menggunakan micro-SFX sintetis bawaan"}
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
                        <Volume2 size={13} /> Tes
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
                            background: "rgba(255,255,255,0.04)",
                            fontSize: 11,
                            color: "var(--text)",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                          title={`Putar ${cf.relPath}`}
                        >
                          <Volume2 size={10} color="#ffb895" />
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
              <Music size={16} /> Unggah Koleksi SFX / BGM Pribadi
            </h2>
            <div className="grid-even">
              <div className="field">
                <label>Jenis Aset</label>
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
                <label>Kategori / Mood</label>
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
              <Upload size={15} /> Pilih File Audio (.wav / .mp3)
              <input
                type="file"
                accept="audio/*"
                hidden
                onChange={(e) => void handleUploadAsset(e.target.files?.[0] ?? null)}
              />
            </label>

            {assetMsg && (
              <div style={{ marginTop: 10, fontSize: 12, color: "#6ce3b1" }}>
                {assetMsg}
              </div>
            )}

            {assets && (
              <div style={{ marginTop: 14 }}>
                <div style={{ fontSize: 11.5, color: "var(--muted)", marginBottom: 6 }}>
                  BGM TERSEDIA:
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {assets.bgm.map((b) => (
                    <span
                      key={b.mood}
                      className={`badge ${b.files.length > 0 ? "ok" : "neutral"}`}
                    >
                      {b.mood}: {b.files.length} track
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
