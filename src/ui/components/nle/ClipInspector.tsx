import React, { useRef, useState } from "react";
import {
  Copy,
  Film,
  ImagePlus,
  Layers,
  Plus,
  Scissors,
  Shuffle,
  Sliders,
  Subtitles,
  Trash2,
  Volume2,
} from "lucide-react";
import type {
  BrandKit,
  CaptionChunk,
  EditingStyle,
  FacecamBox,
  FramingMode,
  GraphicOverlay,
  LicenseStatus,
  SceneSegment,
  SfxEvent,
  SfxType,
  StyleMode,
  TimelineEDL,
} from "../../types";

export type NleSelection =
  | { kind: "scene"; id: string }
  | { kind: "graphic"; id: string }
  | { kind: "caption"; id: string }
  | { kind: "sfx"; id: string }
  | null;

const SFX_OPTIONS: Array<{ value: SfxType; label: string }> = [
  { value: "none", label: "Tanpa SFX" },
  { value: "soft_pop", label: "Soft Pop" },
  { value: "air_whoosh", label: "Air Whoosh" },
  { value: "mech_tick", label: "Mech Tick" },
  { value: "counter_click", label: "Counter Click" },
  { value: "chapter_chime", label: "Chapter Chime" },
  { value: "subtle_riser", label: "Subtle Riser" },
];

export interface ClipInspectorProps {
  projectId: string;
  timeline: TimelineEDL;
  brands: BrandKit[];
  licenseStatus?: LicenseStatus | null;
  selection: NleSelection;
  currentTimeSec: number;
  onUpdateTimeline: (next: TimelineEDL) => void;
  onSplitSceneAtPlayhead: () => void;
  onAddGraphicAtPlayhead: (type: GraphicOverlay["type"]) => void;
  onAddCaptionAtPlayhead: () => void;
  onAddSfxAtPlayhead: () => void;
  onDeleteSelected: () => void;
  onDuplicateSelected: () => void;
  onAuditionSfx: (type: SfxType) => void;
}

export const ClipInspector: React.FC<ClipInspectorProps> = ({
  projectId,
  timeline,
  brands,
  licenseStatus,
  selection,
  currentTimeSec,
  onUpdateTimeline,
  onSplitSceneAtPlayhead,
  onAddGraphicAtPlayhead,
  onAddCaptionAtPlayhead,
  onAddSfxAtPlayhead,
  onDeleteSelected,
  onDuplicateSelected,
  onAuditionSfx,
}) => {
  const wmFileRef = useRef<HTMLInputElement | null>(null);
  const [uploadingWm, setUploadingWm] = useState(false);
  const [wmErr, setWmErr] = useState<string | null>(null);

  const patchWatermark = (
    patch: Partial<NonNullable<TimelineEDL["watermark"]>>
  ) => {
    const prev = timeline.watermark ?? {
      position: "top-left" as const,
      opacity: 0.88,
      sizePx: 110,
    };
    onUpdateTimeline({
      ...timeline,
      watermark: {
        ...prev,
        ...patch,
      },
    });
  };

  const handleUploadWatermarkImage = async (file: File | null) => {
    if (!file) return;
    setUploadingWm(true);
    setWmErr(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/watermark`,
        { method: "POST", body: form }
      );
      const data = (await res.json()) as {
        imagePath?: string;
        error?: string;
      };
      if (!res.ok || !data.imagePath) {
        throw new Error(data.error ?? "Gagal mengunggah gambar watermark.");
      }
      patchWatermark({ imagePath: data.imagePath });
    } catch (err) {
      setWmErr(err instanceof Error ? err.message : String(err));
    } finally {
      setUploadingWm(false);
      if (wmFileRef.current) wmFileRef.current.value = "";
    }
  };
  const num = (v: string, fallback: number) => {
    const p = parseFloat(v);
    return Number.isFinite(p) ? p : fallback;
  };

  // =========================================================================
  // 1. SCENE INSPECTOR
  // =========================================================================
  if (selection?.kind === "scene") {
    const scene = timeline.scenes.find((s) => s.id === selection.id);
    if (!scene) return null;

    const patchScene = (patch: Partial<SceneSegment>) => {
      onUpdateTimeline({
        ...timeline,
        scenes: timeline.scenes.map((s) =>
          s.id === scene.id ? { ...s, ...patch } : s
        ),
      });
    };

    const curFocusX = scene.focusX ?? timeline.source.faceCenterX ?? 0.5;
    const curFocusY = scene.focusY ?? timeline.source.faceCenterY ?? 0.38;
    const zFrom = scene.zoom?.from ?? 1.0;
    const zTo = scene.zoom?.to ?? 1.04;

    return (
      <div className="nle-inspector-body">
        <div className="nle-inspector-head">
          <div className="nle-inspector-title">
            <Film size={15} color="#6ea8fe" /> Scene ({scene.id})
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={onSplitSceneAtPlayhead}
              title="Potong scene di posisi playhead (S)"
            >
              <Scissors size={12} /> Split
            </button>
            {timeline.scenes.length > 1 && (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={onDeleteSelected}
                title="Hapus scene"
              >
                <Trash2 size={12} />
              </button>
            )}
          </div>
        </div>

        <div className="field">
          <label>Layout Visual</label>
          <div className="preview-pill-row">
            <button
              type="button"
              className={`preview-pill ${scene.layout === "talking-head" ? "active" : ""}`}
              onClick={() => patchScene({ layout: "talking-head" })}
            >
              Full 9:16
            </button>
            <button
              type="button"
              className={`preview-pill ${scene.layout === "editorial-split" ? "active" : ""}`}
              onClick={() => patchScene({ layout: "editorial-split" })}
            >
              Editorial Split
            </button>
          </div>
        </div>

        <div className="grid-even">
          <div className="field">
            <label>Mulai (dtk)</label>
            <input
              type="number"
              step={0.1}
              min={0}
              max={scene.endSec - 0.2}
              className="input"
              value={Number(scene.startSec.toFixed(2))}
              onChange={(e) =>
                patchScene({
                  startSec: Math.max(
                    0,
                    Math.min(scene.endSec - 0.2, num(e.target.value, scene.startSec))
                  ),
                })
              }
            />
          </div>
          <div className="field">
            <label>Akhir (dtk)</label>
            <input
              type="number"
              step={0.1}
              min={scene.startSec + 0.2}
              max={timeline.durationSec}
              className="input"
              value={Number(scene.endSec.toFixed(2))}
              onChange={(e) =>
                patchScene({
                  endSec: Math.min(
                    timeline.durationSec,
                    Math.max(scene.startSec + 0.2, num(e.target.value, scene.endSec))
                  ),
                })
              }
            />
          </div>
        </div>

        <div className="field">
          <label>Posisi Fokus Wajah X ({Math.round(curFocusX * 100)}%)</label>
          <input
            type="range"
            min={0.1}
            max={0.9}
            step={0.01}
            value={curFocusX}
            onChange={(e) => patchScene({ focusX: parseFloat(e.target.value) })}
            style={{ width: "100%" }}
          />
        </div>

        <div className="field">
          <label>Posisi Fokus Wajah Y ({Math.round(curFocusY * 100)}%)</label>
          <input
            type="range"
            min={0.1}
            max={0.8}
            step={0.01}
            value={curFocusY}
            onChange={(e) => patchScene({ focusY: parseFloat(e.target.value) })}
            style={{ width: "100%" }}
          />
        </div>

        <div className="grid-even">
          <div className="field">
            <label>Zoom Awal ({zFrom.toFixed(2)}x)</label>
            <input
              type="range"
              min={1.0}
              max={1.2}
              step={0.01}
              value={zFrom}
              onChange={(e) =>
                patchScene({ zoom: { from: parseFloat(e.target.value), to: zTo } })
              }
              style={{ width: "100%" }}
            />
          </div>
          <div className="field">
            <label>Zoom Akhir ({zTo.toFixed(2)}x)</label>
            <input
              type="range"
              min={1.0}
              max={1.2}
              step={0.01}
              value={zTo}
              onChange={(e) =>
                patchScene({ zoom: { from: zFrom, to: parseFloat(e.target.value) } })
              }
              style={{ width: "100%" }}
            />
          </div>
        </div>

        <div className="field">
          <label>SFX Masuk Scene</label>
          <div style={{ display: "flex", gap: 6 }}>
            <select
              className="select"
              value={scene.sfxOnEnter ?? "none"}
              onChange={(e) =>
                patchScene({ sfxOnEnter: e.target.value as SfxType })
              }
            >
              {SFX_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            {scene.sfxOnEnter && scene.sfxOnEnter !== "none" && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onAuditionSfx(scene.sfxOnEnter)}
                title="Dengarkan SFX"
              >
                <Volume2 size={13} />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. MOTION GRAPHIC INSPECTOR
  // =========================================================================
  if (selection?.kind === "graphic") {
    const g = timeline.graphics.find((item) => item.id === selection.id);
    if (!g) return null;

    const patchGraphic = (updated: GraphicOverlay) => {
      onUpdateTimeline({
        ...timeline,
        graphics: timeline.graphics.map((item) =>
          item.id === g.id ? updated : item
        ),
      });
    };

    return (
      <div className="nle-inspector-body">
        <div className="nle-inspector-head">
          <div className="nle-inspector-title">
            <Layers size={15} color="#ffb895" /> {g.type}
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={onSplitSceneAtPlayhead}
              title="Potong / Split grafis di Playhead (Ctrl+B)"
            >
              <Scissors size={12} /> Split
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={onDuplicateSelected}
              title="Duplikat grafis"
            >
              <Copy size={12} />
            </button>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={onDeleteSelected}
              title="Hapus grafis (Del)"
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>

        <div className="grid-even">
          <div className="field">
            <label>Mulai (dtk)</label>
            <input
              type="number"
              step={0.1}
              className="input"
              value={Number(g.startSec.toFixed(2))}
              onChange={(e) =>
                patchGraphic({
                  ...g,
                  startSec: Math.max(
                    0,
                    Math.min(g.endSec - 0.3, num(e.target.value, g.startSec))
                  ),
                })
              }
            />
          </div>
          <div className="field">
            <label>Akhir (dtk)</label>
            <input
              type="number"
              step={0.1}
              className="input"
              value={Number(g.endSec.toFixed(2))}
              onChange={(e) =>
                patchGraphic({
                  ...g,
                  endSec: Math.min(
                    timeline.durationSec,
                    Math.max(g.startSec + 0.3, num(e.target.value, g.endSec))
                  ),
                })
              }
            />
          </div>
        </div>

        {"position" in g && (
          <div className="field">
            <label>Posisi di Layar</label>
            <select
              className="select"
              value={g.position}
              onChange={(e) =>
                patchGraphic({
                  ...g,
                  position: e.target.value as "top" | "upper-mid",
                } as GraphicOverlay)
              }
            >
              <option value="top">Atas (Top)</option>
              <option value="upper-mid">Tengah Atas (Upper-Mid)</option>
            </select>
          </div>
        )}

        {/* Type-specific live fields */}
        {g.type === "keyword-callout" && (
          <>
            <div className="field">
              <label>Label Kecil (Eyebrow)</label>
              <input
                className="input"
                value={g.eyebrow ?? ""}
                onChange={(e) => patchGraphic({ ...g, eyebrow: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Teks Utama</label>
              <input
                className="input"
                value={g.primaryText}
                onChange={(e) =>
                  patchGraphic({ ...g, primaryText: e.target.value })
                }
              />
            </div>
            <div className="grid-even">
              <div className="field">
                <label>Kata Italic Serif</label>
                <input
                  className="input"
                  value={g.serifWord ?? ""}
                  onChange={(e) =>
                    patchGraphic({ ...g, serifWord: e.target.value })
                  }
                />
              </div>
              <div className="field">
                <label>Kata Aksen</label>
                <input
                  className="input"
                  value={g.accentWord ?? ""}
                  onChange={(e) =>
                    patchGraphic({ ...g, accentWord: e.target.value })
                  }
                />
              </div>
            </div>
          </>
        )}

        {g.type === "chapter-pill" && (
          <div className="grid-even">
            <div className="field">
              <label>Nomor Bab</label>
              <input
                className="input"
                value={g.number}
                onChange={(e) => patchGraphic({ ...g, number: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Judul Bab</label>
              <input
                className="input"
                value={g.label}
                onChange={(e) => patchGraphic({ ...g, label: e.target.value })}
              />
            </div>
          </div>
        )}

        {g.type === "floating-insight" && (
          <>
            <div className="field">
              <label>Eyebrow</label>
              <input
                className="input"
                value={g.eyebrow ?? ""}
                onChange={(e) => patchGraphic({ ...g, eyebrow: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Judul Kartu</label>
              <input
                className="input"
                value={g.title}
                onChange={(e) => patchGraphic({ ...g, title: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Subjudul</label>
              <input
                className="input"
                value={g.subtitle ?? ""}
                onChange={(e) => patchGraphic({ ...g, subtitle: e.target.value })}
              />
            </div>
          </>
        )}

        {g.type === "animated-metric" && (
          <>
            <div className="field">
              <label>Eyebrow</label>
              <input
                className="input"
                value={g.eyebrow ?? ""}
                onChange={(e) => patchGraphic({ ...g, eyebrow: e.target.value })}
              />
            </div>
            <div className="grid-even">
              <div className="field">
                <label>Angka Awal</label>
                <input
                  type="number"
                  className="input"
                  value={g.fromValue}
                  onChange={(e) =>
                    patchGraphic({
                      ...g,
                      fromValue: num(e.target.value, g.fromValue),
                    })
                  }
                />
              </div>
              <div className="field">
                <label>Angka Akhir</label>
                <input
                  type="number"
                  step="any"
                  className="input"
                  value={g.toValue}
                  onChange={(e) =>
                    patchGraphic({
                      ...g,
                      toValue: num(e.target.value, g.toValue),
                    })
                  }
                />
              </div>
            </div>
            <div className="grid-even">
              <div className="field">
                <label>Prefix</label>
                <input
                  className="input"
                  value={g.prefix}
                  onChange={(e) => patchGraphic({ ...g, prefix: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Suffix (cth: Juta, %, x)</label>
                <input
                  className="input"
                  value={g.suffix}
                  onChange={(e) => patchGraphic({ ...g, suffix: e.target.value })}
                />
              </div>
            </div>
            <div className="field">
              <label>Keterangan Bawah</label>
              <input
                className="input"
                value={g.label}
                onChange={(e) => patchGraphic({ ...g, label: e.target.value })}
              />
            </div>
          </>
        )}

        {g.type === "comparison-card" && (
          <>
            <div className="field">
              <label>Judul Perbandingan</label>
              <input
                className="input"
                value={g.title ?? ""}
                onChange={(e) => patchGraphic({ ...g, title: e.target.value })}
              />
            </div>
            <div className="grid-even">
              <div className="field">
                <label>Tag Kiri</label>
                <input
                  className="input"
                  value={g.left.tag}
                  onChange={(e) =>
                    patchGraphic({
                      ...g,
                      left: { ...g.left, tag: e.target.value },
                    })
                  }
                />
              </div>
              <div className="field">
                <label>Tag Kanan (Aksen)</label>
                <input
                  className="input"
                  value={g.right.tag}
                  onChange={(e) =>
                    patchGraphic({
                      ...g,
                      right: { ...g.right, tag: e.target.value },
                    })
                  }
                />
              </div>
            </div>
            <div className="grid-even">
              <div className="field">
                <label>Isi Kiri</label>
                <input
                  className="input"
                  value={g.left.value}
                  onChange={(e) =>
                    patchGraphic({
                      ...g,
                      left: { ...g.left, value: e.target.value },
                    })
                  }
                />
              </div>
              <div className="field">
                <label>Isi Kanan</label>
                <input
                  className="input"
                  value={g.right.value}
                  onChange={(e) =>
                    patchGraphic({
                      ...g,
                      right: { ...g.right, value: e.target.value },
                    })
                  }
                />
              </div>
            </div>
          </>
        )}

        {g.type === "process-flow" && (
          <>
            <div className="field">
              <label>Judul Alur</label>
              <input
                className="input"
                value={g.title ?? ""}
                onChange={(e) => patchGraphic({ ...g, title: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Langkah-langkah ({g.steps.length}/4)</label>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {g.steps.map((st, idx) => (
                  <div key={idx} style={{ display: "flex", gap: 6 }}>
                    <input
                      className="input"
                      value={st.label}
                      onChange={(e) =>
                        patchGraphic({
                          ...g,
                          steps: g.steps.map((s, i) =>
                            i === idx ? { ...s, label: e.target.value } : s
                          ),
                        })
                      }
                    />
                    {g.steps.length > 2 && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() =>
                          patchGraphic({
                            ...g,
                            steps: g.steps.filter((_, i) => i !== idx),
                          })
                        }
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                ))}
                {g.steps.length < 4 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      patchGraphic({
                        ...g,
                        steps: [...g.steps, { label: "Langkah Baru", icon: "Check" }],
                      })
                    }
                  >
                    <Plus size={12} /> Tambah Langkah
                  </button>
                )}
              </div>
            </div>
          </>
        )}

        {g.type === "chat-sequence" && (
          <>
            <div className="grid-even">
              <div className="field">
                <label>Header Chat</label>
                <input
                  className="input"
                  value={g.header ?? ""}
                  onChange={(e) => patchGraphic({ ...g, header: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Badge Status</label>
                <input
                  className="input"
                  value={g.statusBadge ?? ""}
                  onChange={(e) =>
                    patchGraphic({ ...g, statusBadge: e.target.value })
                  }
                />
              </div>
            </div>
            <div className="field">
              <label>Gelembung Pesan ({g.messages.length}/3)</label>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {g.messages.map((m, idx) => (
                  <div key={idx} style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className={`preview-pill ${m.sender === "out" ? "active" : ""}`}
                      style={{ width: 58, flexShrink: 0 }}
                      onClick={() =>
                        patchGraphic({
                          ...g,
                          messages: g.messages.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  sender: item.sender === "in" ? "out" : "in",
                                }
                              : item
                          ),
                        })
                      }
                    >
                      {m.sender === "out" ? "Balas" : "Masuk"}
                    </button>
                    <input
                      className="input"
                      value={m.text}
                      onChange={(e) =>
                        patchGraphic({
                          ...g,
                          messages: g.messages.map((item, i) =>
                            i === idx ? { ...item, text: e.target.value } : item
                          ),
                        })
                      }
                    />
                    {g.messages.length > 1 && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() =>
                          patchGraphic({
                            ...g,
                            messages: g.messages.filter((_, i) => i !== idx),
                          })
                        }
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                ))}
                {g.messages.length < 3 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      patchGraphic({
                        ...g,
                        messages: [
                          ...g.messages,
                          { sender: "out", text: "Pesan lanjutan...", time: "10.03" },
                        ],
                      })
                    }
                  >
                    <Plus size={12} /> Tambah Pesan
                  </button>
                )}
              </div>
            </div>
          </>
        )}

        {g.type === "cta-prompt" && (
          <>
            <div className="field">
              <label>Kata Kunci CTA</label>
              <input
                className="input"
                value={g.keyword}
                onChange={(e) => patchGraphic({ ...g, keyword: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Label Aksi (Pil Bawah)</label>
              <input
                className="input"
                value={g.actionLabel}
                onChange={(e) =>
                  patchGraphic({ ...g, actionLabel: e.target.value })
                }
              />
            </div>
          </>
        )}

        <div className="field">
          <label>Sound Effect Grafis</label>
          <div style={{ display: "flex", gap: 6 }}>
            <select
              className="select"
              value={g.sfx}
              onChange={(e) =>
                patchGraphic({ ...g, sfx: e.target.value as SfxType })
              }
            >
              {SFX_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            {g.sfx !== "none" && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onAuditionSfx(g.sfx)}
              >
                <Volume2 size={13} />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 3. CAPTION INSPECTOR
  // =========================================================================
  if (selection?.kind === "caption") {
    const cap = timeline.captions.find((c) => c.id === selection.id);
    if (!cap) return null;

    const patchCaption = (updated: CaptionChunk) => {
      onUpdateTimeline({
        ...timeline,
        captions: timeline.captions.map((c) => (c.id === cap.id ? updated : c)),
      });
    };

    const cycleStyle = (cur: "normal" | "serif" | "accent") =>
      cur === "normal" ? "serif" : cur === "serif" ? "accent" : "normal";

    return (
      <div className="nle-inspector-body">
        <div className="nle-inspector-head">
          <div className="nle-inspector-title">
            <Subtitles size={15} color="#6ce3b1" /> Subtitle ({cap.id})
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={onSplitSceneAtPlayhead}
              title="Potong / Split subtitle di Playhead (Ctrl+B)"
            >
              <Scissors size={12} /> Split
            </button>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={onDeleteSelected}
              title="Hapus subtitle (Del)"
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>

        <div className="grid-even">
          <div className="field">
            <label>Mulai (dtk)</label>
            <input
              type="number"
              step={0.05}
              className="input"
              value={Number(cap.startSec.toFixed(2))}
              onChange={(e) => {
                const nextStart = Math.max(
                  0,
                  Math.min(cap.endSec - 0.15, num(e.target.value, cap.startSec))
                );
                const delta = nextStart - cap.startSec;
                patchCaption({
                  ...cap,
                  startSec: nextStart,
                  words: cap.words.map((w) => ({
                    ...w,
                    startSec: Math.max(nextStart, w.startSec + delta),
                    endSec: Math.min(cap.endSec, Math.max(nextStart + 0.05, w.endSec + delta)),
                  })),
                });
              }}
            />
          </div>
          <div className="field">
            <label>Akhir (dtk)</label>
            <input
              type="number"
              step={0.05}
              className="input"
              value={Number(cap.endSec.toFixed(2))}
              onChange={(e) => {
                const nextEnd = Math.min(
                  timeline.durationSec,
                  Math.max(cap.startSec + 0.15, num(e.target.value, cap.endSec))
                );
                patchCaption({
                  ...cap,
                  endSec: nextEnd,
                  words: cap.words.map((w, idx) =>
                    idx === cap.words.length - 1 ? { ...w, endSec: nextEnd } : w
                  ),
                });
              }}
            />
          </div>
        </div>

        <div className="field">
          <label>Kata &amp; Gaya Tipografi (klik badge untuk ubah gaya)</label>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {cap.words.map((w, idx) => (
              <div key={idx} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input
                  className="input"
                  value={w.text}
                  onChange={(e) =>
                    patchCaption({
                      ...cap,
                      words: cap.words.map((item, i) =>
                        i === idx ? { ...item, text: e.target.value } : item
                      ),
                    })
                  }
                />
                <button
                  type="button"
                  className={`preview-pill ${w.style !== "normal" ? "active" : ""}`}
                  style={{ width: 68, flexShrink: 0 }}
                  onClick={() =>
                    patchCaption({
                      ...cap,
                      words: cap.words.map((item, i) =>
                        i === idx ? { ...item, style: cycleStyle(item.style) } : item
                      ),
                    })
                  }
                >
                  {w.style === "serif"
                    ? "Serif"
                    : w.style === "accent"
                      ? "Aksen"
                      : "Normal"}
                </button>
                {cap.words.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() =>
                      patchCaption({
                        ...cap,
                        words: cap.words.filter((_, i) => i !== idx),
                      })
                    }
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                patchCaption({
                  ...cap,
                  words: [
                    ...cap.words,
                    {
                      text: "kata",
                      startSec: Math.max(cap.startSec, cap.endSec - 0.3),
                      endSec: cap.endSec,
                      style: "normal",
                    },
                  ],
                })
              }
            >
              <Plus size={12} /> Tambah Kata
            </button>
          </div>
        </div>

        {/* Subtitle On-Screen Position Controls (synced 1:1 with Preview Drag & Drop!) */}
        <div
          style={{
            marginTop: 10,
            padding: "9px 10px",
            borderRadius: 9,
            background: "rgba(46, 168, 119, 0.06)",
            border: "1px solid rgba(46, 168, 119, 0.28)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 6,
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            <span>Posisi Subtitle di Layar</span>
            {((timeline.captionOffsetX ?? 0) !== 0 ||
              (timeline.captionOffsetY ?? 0) !== 0) && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "2px 7px", fontSize: 10 }}
                onClick={() =>
                  onUpdateTimeline({
                    ...timeline,
                    captionOffsetX: 0,
                    captionOffsetY: 0,
                  })
                }
              >
                Reset Tengah
              </button>
            )}
          </div>
          <div className="grid-even">
            <div className="field" style={{ marginBottom: 4 }}>
              <label>Horizontal X ({timeline.captionOffsetX ?? 0}px)</label>
              <input
                type="range"
                min={-360}
                max={360}
                step={5}
                value={timeline.captionOffsetX ?? 0}
                onChange={(e) =>
                  onUpdateTimeline({
                    ...timeline,
                    captionOffsetX: parseInt(e.target.value, 10),
                  })
                }
                style={{ width: "100%" }}
              />
            </div>
            <div className="field" style={{ marginBottom: 4 }}>
              <label>Vertikal Y ({timeline.captionOffsetY ?? 0}px)</label>
              <input
                type="range"
                min={-800}
                max={420}
                step={5}
                value={timeline.captionOffsetY ?? 0}
                onChange={(e) =>
                  onUpdateTimeline({
                    ...timeline,
                    captionOffsetY: parseInt(e.target.value, 10),
                  })
                }
                style={{ width: "100%" }}
              />
            </div>
          </div>
          <div style={{ fontSize: 10.5, color: "var(--muted)" }}>
            Tip: Anda bisa langsung <strong>drag &amp; drop subtitle</strong> di layar preview video (double-click untuk reset).
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 4. SFX INSPECTOR
  // =========================================================================
  if (selection?.kind === "sfx") {
    const sfx = timeline.sfxEvents.find((e) => e.id === selection.id);
    if (!sfx) return null;

    const patchSfx = (patch: Partial<SfxEvent>) => {
      onUpdateTimeline({
        ...timeline,
        sfxEvents: timeline.sfxEvents.map((e) =>
          e.id === sfx.id ? { ...e, ...patch } : e
        ),
      });
    };

    return (
      <div className="nle-inspector-body">
        <div className="nle-inspector-head">
          <div className="nle-inspector-title">
            <Volume2 size={15} color="#f5c969" /> Sound Effect
          </div>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={onDeleteSelected}
          >
            <Trash2 size={12} />
          </button>
        </div>

        <div className="field">
          <label>Jenis Efek Suara</label>
          <div style={{ display: "flex", gap: 6 }}>
            <select
              className="select"
              value={sfx.type}
              onChange={(e) => patchSfx({ type: e.target.value as SfxType })}
            >
              {SFX_OPTIONS.filter((o) => o.value !== "none").map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onAuditionSfx(sfx.type)}
            >
              <Volume2 size={13} /> Putar
            </button>
          </div>
        </div>

        <div className="field">
          <label>Waktu Pemicu (dtk)</label>
          <input
            type="number"
            step={0.05}
            min={0}
            max={timeline.durationSec}
            className="input"
            value={Number(sfx.timeSec.toFixed(2))}
            onChange={(e) =>
              patchSfx({
                timeSec: Math.max(
                  0,
                  Math.min(timeline.durationSec, num(e.target.value, sfx.timeSec))
                ),
              })
            }
          />
        </div>

        <div className="field">
          <label>Volume Relatif ({sfx.gainDb ?? -14} dB)</label>
          <input
            type="range"
            min={-26}
            max={-4}
            step={1}
            value={sfx.gainDb ?? -14}
            onChange={(e) => patchSfx({ gainDb: parseInt(e.target.value, 10) })}
            style={{ width: "100%" }}
          />
        </div>
      </div>
    );
  }

  // =========================================================================
  // 5. DEFAULT PROJECT & QUICK ADD INSPECTOR
  // =========================================================================
  return (
    <div className="nle-inspector-body">
      <div className="nle-inspector-head">
        <div className="nle-inspector-title">
          <Sliders size={15} color="#ffb895" /> Inspector Studio
        </div>
        <span style={{ fontSize: 11, color: "var(--muted)" }}>
          {currentTimeSec.toFixed(2)}s
        </span>
      </div>

      <div className="field">
        <label>Tema Brand Kit (Live Update)</label>
        <select
          className="select"
          value={timeline.brandId}
          onChange={(e) => {
            const allowed = licenseStatus?.entitlements?.allowedBrandIds;
            if (allowed && !allowed.includes(e.target.value)) return;
            onUpdateTimeline({ ...timeline, brandId: e.target.value });
          }}
        >
          {brands.map((b) => {
            const allowed = licenseStatus?.entitlements?.allowedBrandIds;
            const locked = Boolean(allowed && !allowed.includes(b.id));
            return (
              <option key={b.id} value={b.id} disabled={locked}>
                {locked ? `🔒 ${b.name} (PRO)` : b.name}
              </option>
            );
          })}
        </select>
      </div>

      {/* LIVE SMART FRAMING MODE SWITCHER (8 MODES) + FACECAM CROP TUNING */}
      <div
        style={{
          padding: "10px 11px",
          borderRadius: 10,
          background: "rgba(255,255,255,0.025)",
          border: "1px solid var(--border)",
          marginBottom: 12,
        }}
      >
        <div className="field" style={{ marginBottom: 0 }}>
          <label>Mode Framing AI (Live Update)</label>
          <select
            className="select"
            value={timeline.framingMode ?? "auto"}
            onChange={(e) =>
              onUpdateTimeline({
                ...timeline,
                framingMode: e.target.value as FramingMode,
              })
            }
          >
            <option value="auto">Auto (Pintar Otomatis)</option>
            <option value="auto-active-speaker">Auto — ikut yang ngomong</option>
            <option value="auto-stack-2">Auto — tumpuk 2 orang</option>
            <option value="full-1-person">Full 1 orang</option>
            <option value="gaming-full-pip">Gaming full + facecam pojok</option>
            <option value="gaming-split">Gaming split atas-bawah</option>
            <option value="podcast-2-split">Podcast 2 orang atas-bawah</option>
            <option value="full-no-crop">Full tanpa crop (Blur Fill)</option>
          </select>
        </div>

        {(timeline.framingMode === "gaming-full-pip" ||
          timeline.framingMode === "gaming-split") &&
          (() => {
            const fc: FacecamBox = timeline.source.facecamBox ?? {
              x: 0.02,
              y: 0.62,
              w: 0.24,
              h: 0.34,
              corner: "bottom-left",
            };
            const patchFc = (patch: Partial<FacecamBox>) => {
              onUpdateTimeline({
                ...timeline,
                source: {
                  ...timeline.source,
                  hasGamingFacecam: true,
                  facecamBox: { ...fc, ...patch },
                },
              });
            };
            return (
              <div style={{ marginTop: 10, paddingTop: 9, borderTop: "1px dashed var(--border)" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "var(--muted)", marginBottom: 6 }}>
                  Area Kotak Facecam di Video Asli (Live Crop)
                </div>
                <div className="grid-even" style={{ marginBottom: 6 }}>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>X ({Math.round(fc.x * 100)}%)</label>
                    <input
                      type="range"
                      min={0}
                      max={85}
                      value={Math.round(fc.x * 100)}
                      onChange={(e) => patchFc({ x: parseInt(e.target.value, 10) / 100 })}
                      style={{ width: "100%" }}
                    />
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>Y ({Math.round(fc.y * 100)}%)</label>
                    <input
                      type="range"
                      min={0}
                      max={85}
                      value={Math.round(fc.y * 100)}
                      onChange={(e) => patchFc({ y: parseInt(e.target.value, 10) / 100 })}
                      style={{ width: "100%" }}
                    />
                  </div>
                </div>
                <div className="grid-even" style={{ marginBottom: 6 }}>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>Lebar ({Math.round(fc.w * 100)}%)</label>
                    <input
                      type="range"
                      min={10}
                      max={60}
                      value={Math.round(fc.w * 100)}
                      onChange={(e) => patchFc({ w: parseInt(e.target.value, 10) / 100 })}
                      style={{ width: "100%" }}
                    />
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>Tinggi ({Math.round(fc.h * 100)}%)</label>
                    <input
                      type="range"
                      min={12}
                      max={65}
                      value={Math.round(fc.h * 100)}
                      onChange={(e) => patchFc({ h: parseInt(e.target.value, 10) / 100 })}
                      style={{ width: "100%" }}
                    />
                  </div>
                </div>
                {timeline.framingMode === "gaming-full-pip" && (
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>Posisi Pojok PiP</label>
                    <select
                      className="select"
                      value={fc.corner}
                      onChange={(e) =>
                        patchFc({ corner: e.target.value as FacecamBox["corner"] })
                      }
                    >
                      <option value="top-right">Kanan Atas</option>
                      <option value="top-left">Kiri Atas</option>
                    </select>
                  </div>
                )}
              </div>
            );
          })()}
      </div>

      {/* STATIC TEMPLATE vs GENERATIVE STYLE LIVE SWITCHER */}
      <div
        style={{
          padding: "10px 11px",
          borderRadius: 10,
          background: "rgba(255,255,255,0.025)",
          border: "1px solid var(--border)",
          marginBottom: 12,
        }}
      >
        <div
          style={{
            fontSize: 11.5,
            fontWeight: 800,
            color: "var(--text)",
            marginBottom: 8,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span>Mode &amp; Gaya Editing (Live)</span>
          {(timeline.styleMode ?? "static") === "generative" && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: "2px 8px", fontSize: 10.5 }}
              onClick={() =>
                onUpdateTimeline({
                  ...timeline,
                  styleMode: "generative",
                  variationSeed: Math.floor(1000 + Math.random() * 899999),
                })
              }
              title="Acak variasi layout, sudut, arah masuk, & posisi secara real-time"
            >
              <Shuffle size={11} /> Acak Variasi
            </button>
          )}
        </div>

        <div className="preview-pill-row" style={{ marginBottom: 8 }}>
          <button
            type="button"
            className={`preview-pill ${(timeline.styleMode ?? "static") === "static" ? "active" : ""}`}
            onClick={() =>
              onUpdateTimeline({
                ...timeline,
                styleMode: "static" as StyleMode,
                editingStyle: "brand-default",
                variationSeed: 0,
              })
            }
          >
            Template Statis
          </button>
          <button
            type="button"
            disabled={licenseStatus?.entitlements?.allowGenerativeStyle === false}
            style={{
              opacity:
                licenseStatus?.entitlements?.allowGenerativeStyle === false
                  ? 0.5
                  : 1,
              cursor:
                licenseStatus?.entitlements?.allowGenerativeStyle === false
                  ? "not-allowed"
                  : "pointer",
            }}
            className={`preview-pill ${timeline.styleMode === "generative" ? "active" : ""}`}
            onClick={() => {
              if (licenseStatus?.entitlements?.allowGenerativeStyle === false) {
                return;
              }
              onUpdateTimeline({
                ...timeline,
                styleMode: "generative" as StyleMode,
                editingStyle:
                  !timeline.editingStyle ||
                  timeline.editingStyle === "brand-default"
                    ? "dark-spotlight"
                    : timeline.editingStyle,
                variationSeed:
                  timeline.variationSeed && timeline.variationSeed > 0
                    ? timeline.variationSeed
                    : Math.floor(1000 + Math.random() * 899999),
              });
            }}
          >
            {licenseStatus?.entitlements?.allowGenerativeStyle === false
              ? "🔒 Generative (PRO)"
              : "Generative Style"}
          </button>
        </div>

        {timeline.styleMode === "generative" && (
          <div className="field" style={{ marginBottom: 0 }}>
            <label>
              Gaya Editing • Seed #{timeline.variationSeed || 1}
            </label>
            <select
              className="select"
              value={timeline.editingStyle ?? "auto-mix"}
              onChange={(e) =>
                onUpdateTimeline({
                  ...timeline,
                  editingStyle: e.target.value as EditingStyle,
                })
              }
            >
              <option value="auto-mix">AI Smart Mix (Perpaduan Dinamis)</option>
              <option value="dark-spotlight">Dark Spotlight Noir</option>
              <option value="motion-canvas">Motion Canvas Full-Screen</option>
              <option value="paper-collage">Paper Collage Parallax</option>
              <option value="sketch-board">Sketch Board Editorial</option>
              <option value="dome-infographic">Dome Arch Infographic</option>
              <option value="data-cards">Data Cards &amp; Visual Math</option>
              <option value="lime-kinetic">Emerald Lime 2.5D</option>
              <option value="saas-studio">White SaaS Dashboard</option>
              <option value="apple-keynote">Apple Dark Keynote</option>
              <option value="amber-noir">Amber Noir Light-Leak (Text Behind)</option>
              <option value="quiet-luxury">Quiet-Luxury Plum Editorial (Text Behind)</option>
              <option value="kinetic-lime">Kinetic Lime Collage (Text Behind)</option>
              <option value="royal-cobalt">Royal Cobalt Cream Editorial (Text Behind)</option>
              <option value="editorial-split">Editorial Split Variatif</option>
            </select>
          </div>
        )}
      </div>

      {/* WATERMARK (TEXT & CUSTOM IMAGE LOGO) */}
      <div
        style={{
          padding: "10px 11px",
          borderRadius: 10,
          background: "rgba(255,255,255,0.025)",
          border: "1px solid var(--border)",
          marginBottom: 12,
        }}
      >
        <div
          style={{
            fontSize: 11.5,
            fontWeight: 800,
            color: "var(--text)",
            marginBottom: 8,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span>Watermark Video (Teks / Logo)</span>
          {licenseStatus?.entitlements?.forceWatermarkText ? (
            <span className="badge neutral" style={{ fontSize: 10 }}>
              🔒 Wajib (TRIAL)
            </span>
          ) : (
            (timeline.watermark?.text || timeline.watermark?.imagePath) && (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                style={{ padding: "2px 7px", fontSize: 10.5 }}
                onClick={() =>
                  patchWatermark({ text: "", imagePath: undefined })
                }
              >
                Hapus
              </button>
            )
          )}
        </div>

        <div className="field" style={{ marginBottom: 8 }}>
          <label>Teks Watermark (opsional)</label>
          <input
            className="input"
            placeholder="cth: @username (kosong = tanpa teks)"
            value={timeline.watermark?.text ?? ""}
            onChange={(e) => patchWatermark({ text: e.target.value })}
          />
        </div>

        <div className="field" style={{ marginBottom: 8 }}>
          <label>Gambar / Logo Watermark (PNG, WebP, SVG, JPG)</label>
          <input
            ref={wmFileRef}
            type="file"
            accept=".png,.jpg,.jpeg,.webp,.svg,image/*"
            style={{ display: "none" }}
            onChange={(e) =>
              void handleUploadWatermarkImage(e.target.files?.[0] ?? null)
            }
          />
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ flex: 1, justifyContent: "center" }}
              disabled={uploadingWm}
              onClick={() => wmFileRef.current?.click()}
            >
              <ImagePlus size={13} />
              {uploadingWm
                ? "Mengunggah..."
                : timeline.watermark?.imagePath
                  ? "Ganti Gambar Logo"
                  : "Upload Gambar Watermark"}
            </button>
            {timeline.watermark?.imagePath && (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => patchWatermark({ imagePath: undefined })}
                title="Hapus gambar watermark"
              >
                <Trash2 size={12} />
              </button>
            )}
          </div>
          {wmErr && (
            <div style={{ fontSize: 11, color: "#ff9f9f", marginTop: 4 }}>
              {wmErr}
            </div>
          )}
        </div>

        {(timeline.watermark?.text || timeline.watermark?.imagePath) && (
          <>
            <div className="field" style={{ marginBottom: 8 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                <label style={{ marginBottom: 0 }}>Preset Sudut Watermark</label>
                {(typeof timeline.watermark?.xPct === "number" ||
                  typeof timeline.watermark?.yPct === "number") && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: "1px 6px", fontSize: 10 }}
                    onClick={() =>
                      patchWatermark({ xPct: undefined, yPct: undefined })
                    }
                  >
                    Reset Sudut
                  </button>
                )}
              </div>
              <select
                className="select"
                value={timeline.watermark?.position ?? "top-left"}
                onChange={(e) =>
                  patchWatermark({
                    position: e.target.value as
                      | "top-left"
                      | "top-right"
                      | "bottom-left"
                      | "bottom-right",
                    xPct: undefined,
                    yPct: undefined,
                  })
                }
              >
                <option value="top-left">Kiri Atas</option>
                <option value="top-right">Kanan Atas</option>
                <option value="bottom-left">Kiri Bawah</option>
                <option value="bottom-right">Kanan Bawah</option>
              </select>
            </div>
            <div className="grid-even" style={{ marginBottom: 8 }}>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>
                  Posisi X ({Math.round(timeline.watermark?.xPct ?? (timeline.watermark?.position?.includes("right") ? 84 : 16))}%)
                </label>
                <input
                  type="range"
                  min={4}
                  max={96}
                  step={1}
                  value={Math.round(
                    timeline.watermark?.xPct ??
                      (timeline.watermark?.position?.includes("right") ? 84 : 16)
                  )}
                  onChange={(e) =>
                    patchWatermark({
                      xPct: parseInt(e.target.value, 10),
                      yPct:
                        timeline.watermark?.yPct ??
                        (timeline.watermark?.position?.includes("bottom") ? 86 : 8),
                    })
                  }
                  style={{ width: "100%" }}
                />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>
                  Posisi Y ({Math.round(timeline.watermark?.yPct ?? (timeline.watermark?.position?.includes("bottom") ? 86 : 8))}%)
                </label>
                <input
                  type="range"
                  min={3}
                  max={97}
                  step={1}
                  value={Math.round(
                    timeline.watermark?.yPct ??
                      (timeline.watermark?.position?.includes("bottom") ? 86 : 8)
                  )}
                  onChange={(e) =>
                    patchWatermark({
                      xPct:
                        timeline.watermark?.xPct ??
                        (timeline.watermark?.position?.includes("right") ? 84 : 16),
                      yPct: parseInt(e.target.value, 10),
                    })
                  }
                  style={{ width: "100%" }}
                />
              </div>
            </div>
            <div style={{ fontSize: 10.5, color: "var(--muted)", marginBottom: 8 }}>
              Tip: Tarik langsung <strong>Watermark</strong> di layar preview untuk memindahkan bebas ke mana saja.
            </div>
            <div className="grid-even">
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Ukuran ({timeline.watermark?.sizePx ?? 110}px)</label>
                <input
                  type="range"
                  min={40}
                  max={240}
                  step={4}
                  value={timeline.watermark?.sizePx ?? 110}
                  onChange={(e) =>
                    patchWatermark({ sizePx: parseInt(e.target.value, 10) })
                  }
                  style={{ width: "100%" }}
                />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>
                  Opasitas ({Math.round((timeline.watermark?.opacity ?? 0.88) * 100)}%)
                </label>
                <input
                  type="range"
                  min={15}
                  max={100}
                  step={5}
                  value={Math.round((timeline.watermark?.opacity ?? 0.88) * 100)}
                  onChange={(e) =>
                    patchWatermark({
                      opacity: parseInt(e.target.value, 10) / 100,
                    })
                  }
                  style={{ width: "100%" }}
                />
              </div>
            </div>
          </>
        )}
      </div>

      <div className="field">
        <label>Tambah Elemen di Playhead ({currentTimeSec.toFixed(1)}s)</label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onSplitSceneAtPlayhead}
            title="Potong / Split Subtitle, Grafis, atau Scene di posisi playhead (Ctrl+B)"
          >
            <Scissors size={12} /> Split (Ctrl+B)
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onAddCaptionAtPlayhead}
          >
            <Subtitles size={12} /> + Subtitle
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onAddGraphicAtPlayhead("keyword-callout")}
          >
            <Layers size={12} /> + Keyword
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onAddGraphicAtPlayhead("floating-insight")}
          >
            <Layers size={12} /> + Insight Card
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onAddGraphicAtPlayhead("process-flow")}
          >
            <Layers size={12} /> + Process Flow
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onAddGraphicAtPlayhead("animated-metric")}
          >
            <Layers size={12} /> + Metric
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onAddGraphicAtPlayhead("comparison-card")}
          >
            <Layers size={12} /> + Compare
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onAddGraphicAtPlayhead("chat-sequence")}
          >
            <Layers size={12} /> + Chat UI
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onAddGraphicAtPlayhead("cta-prompt")}
          >
            <Layers size={12} /> + CTA Bar
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onAddSfxAtPlayhead}
          >
            <Volume2 size={12} /> + SFX
          </button>
        </div>
      </div>

      <div
        style={{
          marginTop: 10,
          padding: "10px 12px",
          borderRadius: 9,
          background: "rgba(255,255,255,0.03)",
          border: "1px solid var(--border)",
          fontSize: 11.5,
          color: "var(--muted)",
          lineHeight: 1.65,
        }}
      >
        <div style={{ fontWeight: 700, color: "var(--text)", marginBottom: 4 }}>
          Cara Edit Real-Time
        </div>
        <div>• Klik klip mana saja di timeline untuk mengedit propertinya.</div>
        <div>• Geser badan klip ke kiri/kanan untuk memindahkan waktu.</div>
        <div>• Tarik ujung kiri/kanan klip untuk memperpanjang/memotong durasi.</div>
        <div>
          • Shortcut: <code>Space</code> Play/Pause • <code>←/→</code> Geser
          0,1s • <code>Ctrl+B</code> / <code>S</code> Split • <code>Ctrl+Z</code>{" "}
          Undo • <code>Ctrl+S</code> Simpan.
        </div>
      </div>
    </div>
  );
};
