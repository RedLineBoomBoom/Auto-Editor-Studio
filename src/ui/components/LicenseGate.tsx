import React, { useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Copy,
  KeyRound,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { useI18n } from "../i18n";
import { apiJson, type LicenseStatus } from "../types";

export const LicenseGate: React.FC<{
  status: LicenseStatus;
  onActivated: (next: LicenseStatus) => void;
}> = ({ status, onActivated }) => {
  const { bi } = useI18n();
  const [keyInput, setKeyInput] = useState("");
  const [activating, setActivating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showDeviceInfo, setShowDeviceInfo] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCopyHwid = async () => {
    try {
      await navigator.clipboard.writeText(status.hwid);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = keyInput.trim();
    if (!cleaned) {
      setErrorMsg(
        bi(
          "Tempel License Key terlebih dahulu.",
          "Please paste your License Key first."
        )
      );
      return;
    }
    setActivating(true);
    setErrorMsg(null);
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
        onActivated(res.status);
      } else {
        setErrorMsg(
          res.status.reason ??
            bi("License Key tidak valid.", "Invalid License Key.")
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setActivating(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        background: "var(--bg)",
        color: "var(--text)",
      }}
    >
      <div
        className="card"
        style={{
          width: "100%",
          maxWidth: 490,
          padding: "28px 30px",
          border: "1px solid var(--border-strong)",
          boxShadow: "0 24px 64px rgba(0, 0, 0, 0.42)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            marginBottom: 20,
          }}
        >
          <div className="brand-mark" style={{ width: 42, height: 42 }}>
            <Clapperboard size={20} />
          </div>
          <div>
            <div style={{ fontSize: 19, fontWeight: 800, letterSpacing: "-0.02em" }}>
              Auto Editor Studio
            </div>
            <div style={{ fontSize: 12.5, color: "var(--muted)" }}>
              {bi(
                "Masukkan License Key untuk membuka aplikasi",
                "Enter your License Key to unlock the app"
              )}
            </div>
          </div>
          <span
            className="pill"
            style={{
              marginLeft: "auto",
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <Lock size={12} />
            {bi("Aktivasi", "Activate")}
          </span>
        </div>

        <form onSubmit={handleActivate}>
          <div className="field" style={{ marginBottom: 14 }}>
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                marginBottom: 6,
              }}
            >
              <KeyRound size={14} />
              {bi("License Key", "License Key")}
            </label>
            <input
              className="input"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="AES-4K9M-8P2X-7R1Q"
              autoFocus
              style={{
                fontFamily: "var(--font-mono, monospace)",
                fontSize: 14,
                padding: "11px 13px",
                letterSpacing: "0.04em",
              }}
            />
            <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 6 }}>
              {bi(
                "Perangkat ini akan terdaftar secara otomatis begitu License Key diaktifkan.",
                "This computer will be bound automatically once your License Key is activated."
              )}
            </div>
          </div>

          {errorMsg && (
            <div
              className="banner-err"
              style={{ marginBottom: 14, fontSize: 12.5 }}
            >
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary"
            disabled={activating}
            style={{ width: "100%", justifyContent: "center", padding: "11px 16px" }}
          >
            <ShieldCheck size={16} />
            {activating
              ? bi("Mengaktifkan lisensi...", "Activating license...")
              : bi("Aktifkan Auto Editor Studio", "Activate Auto Editor Studio")}
          </button>
        </form>

        {/* Optional collapsible Device Info (hidden by default so buyers never get confused by HWID) */}
        <div
          style={{
            marginTop: 18,
            paddingTop: 14,
            borderTop: "1px solid var(--border)",
          }}
        >
          <button
            type="button"
            onClick={() => setShowDeviceInfo((v) => !v)}
            style={{
              background: "transparent",
              border: "none",
              padding: 0,
              color: "var(--muted)",
              fontSize: 12,
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              cursor: "pointer",
            }}
          >
            {showDeviceInfo ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            {bi("Info Perangkat / Aktivasi Offline", "Device Info / Offline Activation")}
          </button>

          {showDeviceInfo && (
            <div
              style={{
                marginTop: 10,
                padding: "10px 12px",
                borderRadius: 9,
                background: "var(--surface-2)",
                border: "1px solid var(--border)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <div>
                  <div style={{ fontSize: 11, color: "var(--muted)" }}>
                    Device ID (HWID)
                  </div>
                  <code
                    style={{
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: "var(--accent)",
                      letterSpacing: "0.05em",
                    }}
                  >
                    {status.hwid}
                  </code>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleCopyHwid}
                >
                  {copied ? <Check size={12} /> : <Copy size={12} />}
                  {copied ? bi("Disalin", "Copied") : bi("Salin", "Copy")}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
