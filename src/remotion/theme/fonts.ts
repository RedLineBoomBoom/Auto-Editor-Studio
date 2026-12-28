import * as PlusJakartaSans from "@remotion/google-fonts/PlusJakartaSans";
import * as SpaceGrotesk from "@remotion/google-fonts/SpaceGrotesk";
import * as Inter from "@remotion/google-fonts/Inter";
import * as DMSans from "@remotion/google-fonts/DMSans";
import * as InstrumentSerif from "@remotion/google-fonts/InstrumentSerif";
import * as PlayfairDisplay from "@remotion/google-fonts/PlayfairDisplay";
import * as Newsreader from "@remotion/google-fonts/Newsreader";
import * as Lora from "@remotion/google-fonts/Lora";
import * as Oswald from "@remotion/google-fonts/Oswald";
import * as DancingScript from "@remotion/google-fonts/DancingScript";
import type { BrandKit } from "../../schema/brand.js";

const loadedDisplay = new Map<string, string>();
const loadedSerif = new Map<string, string>();
let loadedCondensed: string | null = null;
let loadedScript: string | null = null;

export function resolveExtendedDepthFonts(): {
  condensedFamily: string;
  scriptFamily: string;
} {
  if (!loadedCondensed) {
    try {
      loadedCondensed = Oswald.loadFont("normal", {
        weights: ["600", "700"],
        subsets: ["latin"],
      }).fontFamily;
    } catch {
      loadedCondensed = "Impact, 'Arial Narrow', sans-serif";
    }
  }
  if (!loadedScript) {
    try {
      loadedScript = DancingScript.loadFont("normal", {
        weights: ["600", "700"],
        subsets: ["latin"],
      }).fontFamily;
    } catch {
      loadedScript = "'Brush Script MT', Georgia, cursive";
    }
  }
  return {
    condensedFamily: loadedCondensed,
    scriptFamily: loadedScript,
  };
}

export function resolveBrandFonts(brand: BrandKit): {
  displayFamily: string;
  serifFamily: string;
} {
  const displayKey = brand.typography.displayFont;
  if (!loadedDisplay.has(displayKey)) {
    let family = `${displayKey}, system-ui, sans-serif`;
    try {
      switch (displayKey) {
        case "Plus Jakarta Sans":
          family = PlusJakartaSans.loadFont("normal", {
            weights: ["500", "700", "800"],
            subsets: ["latin"],
          }).fontFamily;
          break;
        case "Space Grotesk":
          family = SpaceGrotesk.loadFont("normal", {
            weights: ["500", "700"],
            subsets: ["latin"],
          }).fontFamily;
          break;
        case "Inter":
          family = Inter.loadFont("normal", {
            weights: ["500", "700", "800", "900"],
            subsets: ["latin"],
          }).fontFamily;
          break;
        case "DM Sans":
          family = DMSans.loadFont("normal", {
            weights: ["500", "700", "800"],
            subsets: ["latin"],
          }).fontFamily;
          break;
      }
    } catch {
      // Fallback safely to system sans if offline
    }
    loadedDisplay.set(displayKey, family);
  }

  const serifKey = brand.typography.serifFont;
  if (!loadedSerif.has(serifKey)) {
    let family = `${serifKey}, Georgia, serif`;
    try {
      switch (serifKey) {
        case "Instrument Serif":
          family = InstrumentSerif.loadFont("italic", {
            weights: ["400"],
            subsets: ["latin"],
          }).fontFamily;
          break;
        case "Playfair Display":
          // Load BOTH upright (for Didone Quiet-Luxury / Royal Cobalt) and italic weights
          PlayfairDisplay.loadFont("normal", {
            weights: ["600", "700"],
            subsets: ["latin"],
          });
          family = PlayfairDisplay.loadFont("italic", {
            weights: ["600", "700"],
            subsets: ["latin"],
          }).fontFamily;
          break;
        case "Newsreader":
          Newsreader.loadFont("normal", {
            weights: ["500", "600"],
            subsets: ["latin"],
          });
          family = Newsreader.loadFont("italic", {
            weights: ["500", "600"],
            subsets: ["latin"],
          }).fontFamily;
          break;
        case "Lora":
          family = Lora.loadFont("italic", {
            weights: ["500", "700"],
            subsets: ["latin"],
          }).fontFamily;
          break;
      }
    } catch {
      // Fallback safely to Georgia serif if offline
    }
    loadedSerif.set(serifKey, family);
  }

  return {
    displayFamily: loadedDisplay.get(displayKey) ?? "system-ui, sans-serif",
    serifFamily: loadedSerif.get(serifKey) ?? "Georgia, serif",
  };
}
