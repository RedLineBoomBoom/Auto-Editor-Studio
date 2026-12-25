import fs from "node:fs";
import path from "node:path";
import type { BrandKit } from "../schema/brand.js";
import type { TimelineEDL } from "../schema/timeline.js";
import { ensureDir, getAppConfig } from "../utils/config.js";
import { createGeminiClient } from "../utils/gemini.js";

/**
 * Hybrid 80/20 asset resolver:
 * Most floating-insight cards use crisp Lucide SVGs. For the <= 20% of cards
 * where AI Director requested a custom flat-vector illustration ("imagePrompt"),
 * generate a palette-matched spot illustration via Gemini Image API.
 */
export async function resolveHybridIllustrations(opts: {
  timeline: TimelineEDL;
  brand: BrandKit;
  workDir: string;
  skipImageGen?: boolean;
}): Promise<TimelineEDL> {
  if (opts.skipImageGen) return opts.timeline;

  const cfg = getAppConfig();
  if (!cfg.geminiApiKey) return opts.timeline;

  const assetDir = ensureDir(path.join(opts.workDir, "generated_assets"));
  const usesNanoBanana3 = cfg.geminiImageModel.includes("nano-banana-3");
  const ai = createGeminiClient(usesNanoBanana3 ? "v1beta" : undefined);

  const updatedGraphics = await Promise.all(
    opts.timeline.graphics.map(async (g) => {
      if (g.type !== "floating-insight" || !g.imagePrompt || g.imagePath) {
        return g;
      }

      const outFile = path.join(assetDir, `${g.id}.png`);
      if (fs.existsSync(outFile)) {
        return { ...g, imagePath: outFile };
      }

      try {
        const prompt = [
          `Minimalist editorial flat-vector spot illustration of: ${g.imagePrompt}.`,
          `Style: clean geometric line art with restrained fills, modern magazine icon, zero text, zero drop shadow, centered on clean solid background matching ${opts.brand.colors.accentSoft}.`,
          `Color palette restricted to ${opts.brand.colors.accent} and ${opts.brand.colors.textPrimary}.`,
        ].join(" ");

        const response = await ai.interactions.create({
          model: cfg.geminiImageModel,
          input: prompt,
          response_modalities: ["image"],
          response_format: usesNanoBanana3
            ? {
                type: "image",
                background: "transparent",
                mime_type: "image/png",
                aspect_ratio: "1:1",
                image_size: "1K",
              }
            : {
                type: "image",
                aspect_ratio: "1:1",
              },
          store: false,
        } as never);

        const imgData = (
          response as unknown as {
            output_image?: { data?: string };
          }
        ).output_image?.data;

        if (imgData) {
          fs.writeFileSync(outFile, Buffer.from(imgData, "base64"));
          return { ...g, imagePath: outFile };
        }
      } catch (err) {
        console.warn(
          `[assets] Fallback to SVG icon for ${g.id}: ${err instanceof Error ? err.message : String(err)}`
        );
      }

      return g;
    })
  );

  return { ...opts.timeline, graphics: updatedGraphics };
}
