// Device utilities: Fullscreen API, Landscape orientation lock, Screen Wake Lock, iOS Safari detection, Haptics

interface WebkitFullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface WebkitDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

export function isFullscreenActive(): boolean {
  if (typeof document === "undefined") return false;
  const doc = document as WebkitDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export function canUseFullscreenApi(): boolean {
  if (typeof document === "undefined") return false;
  const el = document.documentElement as WebkitFullscreenElement;
  return Boolean(el.requestFullscreen || el.webkitRequestFullscreen);
}

export async function toggleAppFullscreen(): Promise<boolean> {
  if (typeof document === "undefined") return false;
  const doc = document as WebkitDocument;
  const el = document.documentElement as WebkitFullscreenElement;

  try {
    if (isFullscreenActive()) {
      if (doc.exitFullscreen) {
        await doc.exitFullscreen();
      } else if (doc.webkitExitFullscreen) {
        await doc.webkitExitFullscreen();
      }
      return false;
    } else {
      if (el.requestFullscreen) {
        await el.requestFullscreen();
      } else if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
      }
      try {
        const orient = screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
        if (orient && typeof orient.lock === "function") {
          await orient.lock("landscape");
        }
      } catch {
        // Orientation lock is unsupported or disallowed on some browsers — safe no-op
      }
      return true;
    }
  } catch {
    return isFullscreenActive();
  }
}

export function isIOSSafariNonStandalone(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone =
    Boolean((navigator as unknown as { standalone?: boolean }).standalone) ||
    window.matchMedia?.("(display-mode: standalone)").matches;
  return isIOS && !standalone;
}

export function triggerHaptic(pattern: number | number[] = 15): void {
  if (typeof navigator === "undefined") return;
  try {
    if (typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
    }
  } catch {
    // Unsupported
  }
}

export class WakeLockController {
  private sentinel: WakeLockSentinelLike | null = null;
  private active = false;

  async acquire(): Promise<void> {
    this.active = true;
    if (typeof navigator === "undefined") return;
    const nav = navigator as unknown as { wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> } };
    if (!nav.wakeLock) return;
    try {
      this.sentinel = await nav.wakeLock.request("screen");
    } catch {
      // Permission or battery-saver blocked — ignore gracefully
    }
  }

  async reacquireIfVisible(): Promise<void> {
    if (this.active && typeof document !== "undefined" && document.visibilityState === "visible") {
      await this.acquire();
    }
  }

  async release(): Promise<void> {
    this.active = false;
    if (this.sentinel) {
      try {
        await this.sentinel.release();
      } catch {}
      this.sentinel = null;
    }
  }
}
