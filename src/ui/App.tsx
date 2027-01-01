import React, { Suspense, lazy, useCallback, useEffect, useState } from "react";
import {
  Clapperboard,
  FolderKanban,
  Globe,
  Moon,
  Palette,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from "lucide-react";
import { BrandsView } from "./components/BrandsView";
import { CreateView } from "./components/CreateView";
import { LicenseGate } from "./components/LicenseGate";
import { ProjectsView } from "./components/ProjectsView";
import { SettingsAssetsView } from "./components/SettingsAssetsView";
import { useI18n } from "./i18n";

// Code-split heavy Remotion Player bundle so idle startup RAM stays minimal until user opens Timeline Editor
const TimelineEditorView = lazy(() =>
  import("./components/nle/TimelineEditorView").then((m) => ({
    default: m.TimelineEditorView,
  }))
);
import {
  apiJson,
  type BrandKit,
  type JobState,
  type LicenseStatus,
  type ProjectSummary,
  type SettingsState,
} from "./types";

type TabId = "create" | "projects" | "editor" | "brands" | "settings";

declare global {
  interface Window {
    autoEditorDesktop?: {
      isDesktop: boolean;
      platform: string;
      appVersion: string;
    };
  }
}

export const App: React.FC = () => {
  const { t, lang, setLang, theme, setTheme } = useI18n();
  const isDesktopApp = Boolean(window.autoEditorDesktop?.isDesktop);
  const [tab, setTab] = useState<TabId>("create");
  const [visitedTabs, setVisitedTabs] = useState<Record<TabId, boolean>>({
    create: true,
    projects: false,
    editor: false,
    brands: false,
    settings: false,
  });
  const [brands, setBrands] = useState<BrandKit[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [settings, setSettings] = useState<SettingsState | null>(null);
  const [activeJob, setActiveJob] = useState<JobState | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus | null>(null);

  // Switch tab while lazy-mounting tabs on first visit (keeps visited tabs alive so form state never resets)
  const switchTab = useCallback((next: TabId) => {
    setTab(next);
    setVisitedTabs((prev) => (prev[next] ? prev : { ...prev, [next]: true }));
    if (
      (next === "brands" || next === "projects" || next === "editor") &&
      !document.getElementById("brand-preview-fonts")
    ) {
      const link = document.createElement("link");
      link.id = "brand-preview-fonts";
      link.rel = "stylesheet";
      link.href =
        "https://fonts.googleapis.com/css2?family=DM+Sans:wght@500;700;800&family=Instrument+Serif:ital@1&family=Inter:wght@500;700;800&family=Lora:ital,wght@1,600;1,700&family=Newsreader:ital,wght@1,600;1,700&family=Playfair+Display:ital,wght@1,600;1,700&family=Space+Grotesk:wght@500;700&display=swap";
      document.head.appendChild(link);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    const [bRes, pRes, sRes] = await Promise.all([
      apiJson<{ brands: BrandKit[] }>("/api/brands"),
      apiJson<{ projects: ProjectSummary[] }>("/api/projects"),
      apiJson<SettingsState>("/api/settings"),
    ]);
    setBrands(bRes.brands);
    setProjects(pRes.projects);
    setSettings(sRes);
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const lic = await apiJson<LicenseStatus>("/api/license/status");
        setLicenseStatus(lic);
        if (lic.licensed) {
          await refreshAll();
          // Silently sync in the background when commercial licensing is enabled
          if (lic.licensingEnabled && lic.license?.shortCode) {
            void apiJson<{ synced: boolean; status: LicenseStatus }>(
              "/api/license/sync",
              { method: "POST" }
            )
              .then((res) => {
                if (res.synced && res.status) {
                  setLicenseStatus(res.status);
                }
              })
              .catch(() => undefined);
          }
        }
      } catch {
        setLicenseStatus({
          licensed: false,
          hwid: "UNKNOWN",
          reason: "Tidak dapat memverifikasi status lisensi dari server lokal.",
        });
      }
    })();
  }, [refreshAll]);

  // Subscribe to SSE updates whenever a job is active
  const watchJob = useCallback(
    (job: JobState) => {
      setActiveJob(job);
      if (job.status === "completed" || job.status === "failed") return;
      let lastDoneCount = job.completedProjectIds?.length ?? 0;
      const es = new EventSource(`/api/jobs/${job.id}/events`);
      es.onmessage = (ev) => {
        const updated = JSON.parse(ev.data) as JobState;
        setActiveJob(updated);
        const curDoneCount = updated.completedProjectIds?.length ?? 0;
        if (curDoneCount > lastDoneCount) {
          lastDoneCount = curDoneCount;
          void refreshAll();
        }
        if (updated.status === "completed" || updated.status === "failed") {
          es.close();
          void refreshAll();
        }
      };
      es.onerror = () => {
        es.close();
      };
    },
    [refreshAll]
  );

  // Re-attach to any in-flight or latest job on initial load / browser refresh
  useEffect(() => {
    if (!licenseStatus?.licensed) return;
    void (async () => {
      try {
        const res = await apiJson<{ jobs: JobState[] }>("/api/jobs");
        const running = res.jobs.find((j) => j.status === "running");
        if (running) {
          watchJob(running);
        } else if (res.jobs[0]) {
          setActiveJob(res.jobs[0]);
        }
      } catch {
        // ignore startup race
      }
    })();
  }, [watchJob, licenseStatus?.licensed]);

  const openProject = (projectId: string) => {
    setSelectedProjectId(projectId);
    switchTab("projects");
  };

  const openInEditor = (projectId: string) => {
    setSelectedProjectId(projectId);
    switchTab("editor");
  };

  if (!licenseStatus) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "var(--bg)",
          color: "var(--muted)",
          fontSize: 13,
        }}
      >
        Memverifikasi lisensi Auto Editor Studio...
      </div>
    );
  }

  if (licenseStatus.licensingEnabled !== false && !licenseStatus.licensed) {
    return (
      <LicenseGate
        status={licenseStatus}
        onActivated={(next) => {
          setLicenseStatus(next);
          void refreshAll();
        }}
      />
    );
  }

  return (
    <div className={`desktop-root ${isDesktopApp ? "is-desktop" : ""}`}>
      {isDesktopApp && (
        <header className="desktop-titlebar">
          <div className="desktop-titlebar-left">
            <span className="desktop-titlebar-icon">
              <Clapperboard size={13} />
            </span>
            <span className="desktop-titlebar-name">Auto Editor Studio</span>
            <span className="desktop-titlebar-badge">Desktop App</span>
          </div>
          {activeJob && activeJob.status === "running" && (
            <div className="desktop-titlebar-status">
              <span className="dot ok" />
              {activeJob.stage} ({activeJob.progress}%)
            </div>
          )}
        </header>
      )}
      <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-header">
          <div className="brand-mark">
            <Clapperboard size={18} />
          </div>
          <div>
            <div className="brand-title">Auto Editor</div>
            <div className="brand-sub">AI Studio • v0.5.0</div>
          </div>
        </div>

        <nav className="nav-list">
          <button
            className={`nav-btn ${tab === "create" ? "active" : ""}`}
            onClick={() => switchTab("create")}
          >
            <Sparkles size={16} />
            {t("navCreate")}
          </button>
          <button
            className={`nav-btn ${tab === "projects" ? "active" : ""}`}
            onClick={() => switchTab("projects")}
          >
            <FolderKanban size={16} />
            {t("navProjects")} ({projects.length})
          </button>
          <button
            className={`nav-btn ${tab === "editor" ? "active" : ""}`}
            onClick={() => switchTab("editor")}
          >
            <SlidersHorizontal size={16} />
            {t("navEditor")}
          </button>
          <button
            className={`nav-btn ${tab === "brands" ? "active" : ""}`}
            onClick={() => switchTab("brands")}
          >
            <Palette size={16} />
            {t("navBrands")} ({brands.length})
          </button>
          <button
            className={`nav-btn ${tab === "settings" ? "active" : ""}`}
            onClick={() => switchTab("settings")}
          >
            <Settings size={16} />
            {t("navSettings")}
          </button>
        </nav>

        <div className="sidebar-footer">
          {/* Quick Theme Light-Switch & Language Switcher right in the sidebar */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
            <button
              type="button"
              role="switch"
              aria-checked={theme === "light"}
              aria-label={t("themeLabel")}
              className={`theme-switch ${theme === "light" ? "is-light" : ""}`}
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              title={
                theme === "dark"
                  ? "Dark Mode → Light Mode"
                  : "Light Mode → Dark Mode"
              }
            >
              <span className="theme-switch-icon moon">
                <Moon size={12} />
              </span>
              <span className="theme-switch-icon sun">
                <Sun size={12} />
              </span>
              <span className="theme-switch-knob">
                {theme === "light" ? <Sun size={12} /> : <Moon size={12} />}
              </span>
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ flex: 1, height: 30, padding: "0 10px", fontSize: 11.5 }}
              onClick={() => setLang(lang === "id" ? "en" : "id")}
              title={t("langLabel")}
            >
              <Globe size={13} />
              {lang === "id" ? "ID" : "EN"}
            </button>
          </div>
          <div className="status-row">
            <span>
              <span className={`dot ${settings?.hasGeminiKey ? "ok" : "warn"}`} />
              Gemini AI
            </span>
            <span>{settings?.hasGeminiKey ? t("statusReady") : t("statusNotSet")}</span>
          </div>
          <div className="status-row">
            <span>
              <span
                className={`dot ${
                  settings?.hasGroqKey ||
                  settings?.hasDeepgramKey ||
                  settings?.hasOpenaiKey ||
                  (settings?.sttProvider === "gemini" && settings?.hasGeminiKey)
                    ? "ok"
                    : "warn"
                }`}
              />
              STT ({settings?.sttProvider ?? "groq"})
            </span>
            <span>
              {settings?.hasGroqKey || settings?.hasDeepgramKey
                ? t("statusReady")
                : t("statusNotSet")}
            </span>
          </div>
          {activeJob && activeJob.status === "running" && (
            <div style={{ marginTop: 4 }}>
              <div
                style={{
                  fontSize: 11,
                  color: "var(--accent-ink)",
                  fontWeight: 600,
                  marginBottom: 4,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {activeJob.stage}
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${activeJob.progress}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </aside>

      <main className="main-content">
        <div style={{ display: tab === "create" ? "block" : "none" }}>
          <CreateView
            brands={brands}
            settings={settings}
            licenseStatus={licenseStatus}
            activeJob={activeJob}
            isActive={tab === "create"}
            onStartJob={watchJob}
            onOpenProject={openProject}
            onGoSettings={() => switchTab("settings")}
          />
        </div>
        {visitedTabs.projects && (
          <div style={{ display: tab === "projects" ? "block" : "none" }}>
            <ProjectsView
              projects={projects}
              brands={brands}
              initialSelectedId={selectedProjectId}
              activeJob={activeJob}
              isActive={tab === "projects"}
              onStartJob={watchJob}
              onOpenInEditor={openInEditor}
              onRefresh={refreshAll}
            />
          </div>
        )}
        {visitedTabs.editor && (
          <div style={{ display: tab === "editor" ? "block" : "none" }}>
            <Suspense
              fallback={
                <div className="card" style={{ padding: 36, textAlign: "center", color: "var(--muted)" }}>
                  {t("loadingEditor")}
                </div>
              }
            >
              <TimelineEditorView
                projects={projects}
                brands={brands}
                licenseStatus={licenseStatus}
                initialProjectId={selectedProjectId}
                activeJob={activeJob}
                isActive={tab === "editor"}
                onStartJob={watchJob}
                onRefresh={refreshAll}
              />
            </Suspense>
          </div>
        )}
        {visitedTabs.brands && (
          <div style={{ display: tab === "brands" ? "block" : "none" }}>
            <BrandsView
              brands={brands}
              isActive={tab === "brands"}
              onRefresh={refreshAll}
            />
          </div>
        )}
        {visitedTabs.settings && (
          <div style={{ display: tab === "settings" ? "block" : "none" }}>
            <SettingsAssetsView
              settings={settings}
              licenseStatus={licenseStatus}
              isActive={tab === "settings"}
              onRefresh={refreshAll}
              onLicenseChanged={setLicenseStatus}
            />
          </div>
        )}
      </main>
      </div>
    </div>
  );
};
