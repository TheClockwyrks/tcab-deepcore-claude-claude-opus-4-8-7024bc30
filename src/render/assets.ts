// Loads every produced asset via Vite globs (page-relative URLs). Images are decoded
// into HTMLImageElements; particle systems parsed from JSON; audio URLs handed to the
// audio module.

const imgUrls = import.meta.glob("../../assets/**/*.png", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

const jsonMods = import.meta.glob("../../assets/fx/*.json", {
  eager: true,
  import: "default",
}) as Record<string, any>;

const wavUrls = import.meta.glob("../../assets/audio/*.wav", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

// Frame counts for horizontal sprite-sheet strips.
export const SHEET_FRAMES: Record<string, number> = {
  "miner/idle": 4,
  "miner/walk": 6,
  "miner/drill-down": 4,
  "miner/drill-side": 4,
  "miner/jetpack": 4,
  "miner/fall": 3,
  "miner/hurt": 3,
  "miner/fuel-out": 3,
  "tiles/cracks": 4,
  "tiles/lava": 4,
  "rocket/stages": 6,
};

function keyFromPath(p: string, dir: string): string {
  // ../../assets/tiles/topsoil-1.png  ->  tiles/topsoil-1
  const m = p.split("/assets/")[1];
  return m.replace(/\.(png|json|wav)$/, "");
}

export class Assets {
  images: Record<string, HTMLImageElement> = {};
  systems: Record<string, any> = {};
  audioUrls: Record<string, string> = {};
  ready = false;

  async load(): Promise<void> {
    const promises: Promise<void>[] = [];
    for (const path in imgUrls) {
      const key = keyFromPath(path, "assets");
      const url = imgUrls[path];
      const img = new Image();
      promises.push(
        new Promise<void>((resolve) => {
          img.onload = () => resolve();
          img.onerror = () => resolve();
          img.src = url;
        })
      );
      this.images[key] = img;
    }
    for (const path in jsonMods) {
      const key = keyFromPath(path, "assets");
      this.systems[key] = jsonMods[path];
    }
    for (const path in wavUrls) {
      const key = keyFromPath(path, "assets");
      this.audioUrls[key] = wavUrls[path];
    }
    await Promise.all(promises);
    this.ready = true;
  }

  img(key: string): HTMLImageElement | null {
    return this.images[key] || null;
  }
  system(key: string): any {
    return this.systems[key] || null;
  }

  // Frame count for a sheet key (default 1).
  frames(key: string): number {
    return SHEET_FRAMES[key] || 1;
  }
  // Native frame width of a sheet.
  frameWidth(key: string): number {
    const img = this.images[key];
    if (!img) return 80;
    return img.width / this.frames(key);
  }
}

export const assets = new Assets();
