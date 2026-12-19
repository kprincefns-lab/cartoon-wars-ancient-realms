import { ARENAS, HEROES, UNITS } from "./data";
import { ArenaId } from "./types";

export class AssetStore {
  private images = new Map<string, HTMLImageElement>();
  private loaded = false;

  preloadAll(): Promise<void> {
    if (this.loaded || typeof window === "undefined") return Promise.resolve();
    this.loaded = true;

    const entries: [string, string][] = [];
    (Object.keys(ARENAS) as ArenaId[]).forEach((id) => {
      entries.push([`bg_${id}`, ARENAS[id].bgPath]);
    });
    entries.push(["castle_t1", "/assets/sprites/castle_t1.png"]);
    entries.push(["castle_t2", "/assets/sprites/castle_t2.png"]);
    entries.push(["castle_t3", "/assets/sprites/castle_t3.png"]);

    Object.values(UNITS).forEach((u) => {
      entries.push([u.spriteKey, `/assets/sprites/${u.spriteKey}.png`]);
    });
    Object.values(HEROES).forEach((h) => {
      entries.push([h.spriteKey, `/assets/sprites/${h.spriteKey}.png`]);
    });

    const promises = entries.map(
      ([key, url]) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => {
            this.images.set(key, img);
            resolve();
          };
          img.onerror = () => resolve();
          img.src = url;
        })
    );
    return Promise.all(promises).then(() => {});
  }

  get(key: string): HTMLImageElement | null {
    const img = this.images.get(key);
    if (img && img.complete && img.naturalWidth > 0) return img;
    return null;
  }
}

export const assets = new AssetStore();
