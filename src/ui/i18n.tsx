import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { attachAutoTranslator } from "./autoTranslate";

export type AppLang = "id" | "en";
export type AppTheme = "dark" | "light";

const STORAGE_LANG_KEY = "auto_editor_lang";
const STORAGE_THEME_KEY = "auto_editor_theme";

function readInitialLang(): AppLang {
  try {
    const raw = localStorage.getItem(STORAGE_LANG_KEY);
    if (raw === "en" || raw === "id") return raw;
  } catch {
    // ignore storage restriction
  }
  return "id";
}

function readInitialTheme(): AppTheme {
  try {
    const raw = localStorage.getItem(STORAGE_THEME_KEY);
    if (raw === "light" || raw === "dark") return raw;
  } catch {
    // ignore storage restriction
  }
  return "dark";
}

const DICT = {
  // Navigation & App Shell
  navCreate: { id: "Edit Video Baru", en: "New Video Edit" },
  navProjects: { id: "Proyek & Hasil", en: "Projects & Output" },
  navEditor: { id: "Timeline Editor", en: "Timeline Editor" },
  navBrands: { id: "Brand Kits", en: "Brand Kits" },
  navSettings: { id: "Aset & Pengaturan", en: "Assets & Settings" },
  statusReady: { id: "Siap", en: "Ready" },
  statusNotSet: { id: "Belum diset", en: "Not set" },
  loadingEditor: {
    id: "Memuat engine Timeline Editor 1:1...",
    en: "Loading 1:1 Timeline Editor engine...",
  },

  // Common buttons
  save: { id: "Simpan", en: "Save" },
  saved: { id: "Tersimpan", en: "Saved" },
  refresh: { id: "Refresh", en: "Refresh" },
  delete: { id: "Hapus", en: "Delete" },
  cancel: { id: "Batal", en: "Cancel" },
  openFolder: { id: "Buka Folder Output", en: "Open Output Folder" },
  browse: { id: "Pilih Folder...", en: "Browse..." },
  open: { id: "Buka", en: "Open" },
  resetDefault: { id: "Reset Default", en: "Reset Default" },
  test: { id: "Tes", en: "Test" },
  connected: { id: "Terhubung", en: "Connected" },
  notFilled: { id: "Belum Diisi", en: "Not Set" },
  active: { id: "Aktif", en: "Active" },
  optional: { id: "Opsional", en: "Optional" },

  // Settings — Appearance, Language & Output Folder
  settingsTitle: {
    id: "Aset Audio & Pengaturan Aplikasi",
    en: "Audio Assets & App Settings",
  },
  settingsSubtitle: {
    id: "Atur tema gelap/terang, bahasa aplikasi, folder output proyek, API key, serta koleksi SFX/BGM pribadimu.",
    en: "Configure dark/light theme, app language, project output folder, API keys, and your personal SFX/BGM collection.",
  },
  appPrefsTitle: {
    id: "Tampilan, Bahasa & Folder Output",
    en: "Appearance, Language & Output Folder",
  },
  themeLabel: { id: "Tema Aplikasi", en: "App Theme" },
  themeDark: { id: "Dark Mode", en: "Dark Mode" },
  themeLight: { id: "Light Mode", en: "Light Mode" },
  langLabel: { id: "Bahasa Aplikasi", en: "App Language" },
  langId: { id: "Bahasa Indonesia", en: "Bahasa Indonesia" },
  langEn: { id: "English", en: "English" },
  outputFolderLabel: {
    id: "Folder Output Final Render Proyek",
    en: "Project Final Render Output Folder",
  },
  outputFolderHint: {
    id: "Semua proyek baru dan hasil final render MP4/MOV akan disimpan di folder ini. Perubahan langsung aktif tanpa restart.",
    en: "All new projects and final rendered MP4/MOV exports are saved inside this folder. Takes effect immediately without restarting.",
  },
  outputFolderDefaultTag: { id: "Default", en: "Default" },
  outputFolderCustomTag: { id: "Custom", en: "Custom" },
  applyFolder: { id: "Terapkan Folder", en: "Apply Folder" },
  outputFolderSaved: {
    id: "Folder output diperbarui dan langsung aktif.",
    en: "Output folder updated and active immediately.",
  },
  pickingFolder: { id: "Membuka dialog...", en: "Opening dialog..." },
} as const;

export type I18nKey = keyof typeof DICT;

interface I18nContextValue {
  lang: AppLang;
  setLang: (next: AppLang) => void;
  theme: AppTheme;
  setTheme: (next: AppTheme) => void;
  t: (key: I18nKey) => string;
  bi: (idText: string, enText: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [lang, setLangState] = useState<AppLang>(readInitialLang);
  const [theme, setThemeState] = useState<AppTheme>(readInitialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(STORAGE_LANG_KEY, lang);
    } catch {
      // ignore
    }
    return attachAutoTranslator(lang);
  }, [lang]);

  const setLang = useCallback((next: AppLang) => {
    setLangState(next);
  }, []);

  const setTheme = useCallback((next: AppTheme) => {
    setThemeState(next);
  }, []);

  const t = useCallback(
    (key: I18nKey) => DICT[key][lang],
    [lang]
  );

  const bi = useCallback(
    (idText: string, enText: string) => (lang === "en" ? enText : idText),
    [lang]
  );

  const value = useMemo<I18nContextValue>(
    () => ({ lang, setLang, theme, setTheme, t, bi }),
    [lang, setLang, theme, setTheme, t, bi]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used inside <I18nProvider>");
  }
  return ctx;
}
