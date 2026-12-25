import React from "react";
import { Composition } from "remotion";
import defaultBrand from "../../presets/brands/warm-paper.json";
import { BrandKitSchema, type BrandKit } from "../schema/brand.js";
import type { TimelineEDL } from "../schema/timeline.js";
import { EditorialReel, type EditorialReelProps } from "./EditorialReel.js";

const SAMPLE_TIMELINE: TimelineEDL = {
  version: "1.0",
  projectId: "sample-preview",
  brandId: "warm-paper",
  styleMode: "static",
  editingStyle: "brand-default",
  variationSeed: 0,
  fps: 30,
  width: 1080,
  height: 1920,
  durationSec: 12,
  source: {
    talkingHeadUrl: "",
    sourceAspect: "9:16",
    faceCenterX: 0.5,
    faceCenterY: 0.36,
  },
  scenes: [
    {
      id: "scene-1",
      startSec: 0,
      endSec: 6,
      layout: "editorial-split",
      zoom: { from: 1.0, to: 1.04 },
      sfxOnEnter: "none",
    },
    {
      id: "scene-2",
      startSec: 6,
      endSec: 12,
      layout: "talking-head",
      zoom: { from: 1.02, to: 1.07 },
      sfxOnEnter: "air_whoosh",
    },
  ],
  cameraShots: [],
  captions: [
    {
      id: "cap-1",
      startSec: 0.2,
      endSec: 3.2,
      words: [
        { text: "Sistem", startSec: 0.2, endSec: 0.8, style: "normal" },
        { text: "yang", startSec: 0.8, endSec: 1.2, style: "serif" },
        { text: "rapi", startSec: 1.2, endSec: 1.8, style: "accent" },
        { text: "mengalahkan", startSec: 1.8, endSec: 2.5, style: "normal" },
        { text: "lembur.", startSec: 2.5, endSec: 3.2, style: "serif" },
      ],
    },
  ],
  graphics: [
    {
      id: "g-1",
      type: "keyword-callout",
      startSec: 0.2,
      endSec: 3.6,
      position: "top",
      eyebrow: "PRINSIP KERJA",
      primaryText: "BANGUN",
      serifWord: "sistem,",
      accentWord: "BUKAN LEMBUR",
      treatment: "mask-rise",
      sfx: "air_whoosh",
    },
    {
      id: "g-2",
      type: "animated-metric",
      startSec: 6.4,
      endSec: 10.6,
      position: "upper-mid",
      eyebrow: "EFISIENSI PRODUKSI",
      prefix: "",
      fromValue: 1,
      toValue: 10,
      suffix: "x",
      decimals: 0,
      label: "lebih cepat tanpa mengorbankan rasa",
      sfx: "counter_click",
    },
  ],
  sfxEvents: [],
};

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="EditorialReel"
      component={EditorialReel as unknown as React.FC<Record<string, unknown>>}
      durationInFrames={360}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={
        {
          timeline: SAMPLE_TIMELINE,
          brand: BrandKitSchema.parse(defaultBrand),
          playAudioInPreview: true,
        } satisfies EditorialReelProps
      }
      calculateMetadata={({ props }) => {
        const typed = props as unknown as EditorialReelProps;
        const fps = typed.timeline?.fps ?? 30;
        const durationSec = typed.timeline?.durationSec ?? 12;
        return {
          fps,
          width: typed.timeline?.width ?? 1080,
          height: typed.timeline?.height ?? 1920,
          durationInFrames: Math.max(30, Math.ceil(durationSec * fps)),
        };
      }}
    />
  );
};
