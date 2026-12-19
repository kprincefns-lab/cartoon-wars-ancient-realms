// Production-grade Web Audio Sound Manager for Cartoon Wars: Ancient Realms
// Features: iOS/Android unlock, visibilitychange auto-pause, DynamicsCompressorNode anti-clipping,
// polyphony capping + cooldowns + ±8% pitch randomization, gapless looping BGM with 600ms crossfades.

export type SfxKey =
  | "bow_release"
  | "arrow_hit"
  | "bow_fire"
  | "bow_frost"
  | "bow_missile"
  | "sword_clash"
  | "spear_thrust"
  | "heavy_slam"
  | "poison_dart"
  | "lightning_zap"
  | "dragon_breath"
  | "unit_death"
  | "unit_spawn_drum"
  | "mana_upgrade"
  | "gold_coin"
  | "upgrade_buy"
  | "ui_tap"
  | "castle_hit"
  | "castle_collapse"
  | "skill_meteor"
  | "hero_summon"
  | "boss_horn"
  | "sudden_death";

export type MusicTrackKey = "lobby" | "battle" | "intense";
export type StingerKey = "victory" | "defeat";

const MUSIC_PATHS: Record<MusicTrackKey, string> = {
  lobby: "/audio/music/bgm_lobby_map.mp3",
  battle: "/audio/music/bgm_battle_standard.mp3",
  intense: "/audio/music/bgm_battle_intense.mp3",
};

const STINGER_PATHS: Record<StingerKey, string> = {
  victory: "/audio/music/stinger_victory_triumph.mp3",
  defeat: "/audio/music/stinger_defeat.mp3",
};

interface SfxRule {
  maxConcurrent: number;
  cooldownMs: number;
  pitchJitter: number; // e.g. 0.08 = ±8%
  gain: number;
}

const DEFAULT_RULE: SfxRule = { maxConcurrent: 3, cooldownMs: 50, pitchJitter: 0.08, gain: 0.85 };

const SFX_RULES: Partial<Record<SfxKey, Partial<SfxRule>>> = {
  bow_release: { maxConcurrent: 3, cooldownMs: 55, pitchJitter: 0.08, gain: 0.72 },
  arrow_hit: { maxConcurrent: 3, cooldownMs: 48, pitchJitter: 0.08, gain: 0.65 },
  bow_fire: { maxConcurrent: 3, cooldownMs: 60, pitchJitter: 0.07, gain: 0.78 },
  bow_frost: { maxConcurrent: 3, cooldownMs: 60, pitchJitter: 0.07, gain: 0.78 },
  bow_missile: { maxConcurrent: 2, cooldownMs: 85, pitchJitter: 0.06, gain: 0.92 },
  sword_clash: { maxConcurrent: 3, cooldownMs: 52, pitchJitter: 0.08, gain: 0.66 },
  spear_thrust: { maxConcurrent: 3, cooldownMs: 55, pitchJitter: 0.08, gain: 0.68 },
  heavy_slam: { maxConcurrent: 2, cooldownMs: 80, pitchJitter: 0.06, gain: 0.88 },
  poison_dart: { maxConcurrent: 3, cooldownMs: 55, pitchJitter: 0.08, gain: 0.72 },
  lightning_zap: { maxConcurrent: 2, cooldownMs: 75, pitchJitter: 0.07, gain: 0.82 },
  dragon_breath: { maxConcurrent: 2, cooldownMs: 120, pitchJitter: 0.05, gain: 0.9 },
  unit_death: { maxConcurrent: 3, cooldownMs: 55, pitchJitter: 0.08, gain: 0.68 },
  unit_spawn_drum: { maxConcurrent: 2, cooldownMs: 55, pitchJitter: 0.06, gain: 0.78 },
  mana_upgrade: { maxConcurrent: 1, cooldownMs: 120, pitchJitter: 0.0, gain: 0.9 },
  gold_coin: { maxConcurrent: 3, cooldownMs: 55, pitchJitter: 0.06, gain: 0.65 },
  upgrade_buy: { maxConcurrent: 2, cooldownMs: 80, pitchJitter: 0.03, gain: 0.88 },
  ui_tap: { maxConcurrent: 2, cooldownMs: 40, pitchJitter: 0.04, gain: 0.6 },
  castle_hit: { maxConcurrent: 2, cooldownMs: 85, pitchJitter: 0.06, gain: 0.88 },
  castle_collapse: { maxConcurrent: 1, cooldownMs: 400, pitchJitter: 0.0, gain: 1.0 },
  skill_meteor: { maxConcurrent: 2, cooldownMs: 150, pitchJitter: 0.04, gain: 0.95 },
  hero_summon: { maxConcurrent: 1, cooldownMs: 250, pitchJitter: 0.0, gain: 0.92 },
  boss_horn: { maxConcurrent: 1, cooldownMs: 500, pitchJitter: 0.0, gain: 1.0 },
  sudden_death: { maxConcurrent: 1, cooldownMs: 500, pitchJitter: 0.0, gain: 0.98 },
};

interface ActiveBgmNode {
  key: MusicTrackKey;
  source: AudioBufferSourceNode;
  gainNode: GainNode;
}

class GameSoundManager {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;

  private bufferCache = new Map<string, AudioBuffer>();
  private loadingPromises = new Map<string, Promise<AudioBuffer | null>>();

  private activeCounts = new Map<string, number>();
  private lastPlayedMs = new Map<string, number>();

  private currentBgm: ActiveBgmNode | null = null;
  private desiredBgm: MusicTrackKey | null = null;
  private activeStinger: AudioBufferSourceNode | null = null;

  private sfxVolume = 0.8;
  private musicVolume = 0.45;
  private sfxMuted = false;
  private musicMuted = false;
  private listenersAttached = false;
  private unlocked = false;

  initListeners() {
    if (typeof window === "undefined" || this.listenersAttached) return;
    this.listenersAttached = true;

    const onGesture = () => {
      this.unlock();
    };
    window.addEventListener("pointerdown", onGesture, { passive: true });
    window.addEventListener("touchstart", onGesture, { passive: true });
    window.addEventListener("keydown", onGesture, { passive: true });

    document.addEventListener("visibilitychange", () => {
      if (!this.ctx) return;
      if (document.visibilityState === "hidden") {
        this.ctx.suspend().catch(() => {});
      } else if (this.unlocked) {
        this.ctx.resume().catch(() => {});
      }
    });
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      const ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 16;
      comp.ratio.value = 6;
      comp.attack.value = 0.004;
      comp.release.value = 0.14;
      comp.connect(ctx.destination);

      const sfxGain = ctx.createGain();
      sfxGain.gain.value = this.sfxMuted ? 0 : this.sfxVolume;
      sfxGain.connect(comp);

      const musicGain = ctx.createGain();
      musicGain.gain.value = this.musicMuted ? 0 : this.musicVolume;
      musicGain.connect(comp);

      this.ctx = ctx;
      this.compressor = comp;
      this.sfxBus = sfxGain;
      this.musicBus = musicGain;
    }
    return this.ctx;
  }

  unlock() {
    this.initListeners();
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }

    if (!this.unlocked) {
      this.unlocked = true;
      // iOS Safari hardware unlock silent tick
      try {
        const silent = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
      } catch {}

      // If a BGM track was queued before user tapped, start it cleanly now!
      if (this.desiredBgm && (!this.currentBgm || this.currentBgm.key !== this.desiredBgm)) {
        const target = this.desiredBgm;
        this.playMusic(target);
      }
    }
  }

  applySettings(opts: {
    sfxVolume?: number;
    musicVolume?: number;
    sfxMuted?: boolean;
    musicMuted?: boolean;
  }) {
    if (typeof opts.sfxVolume === "number") this.sfxVolume = Math.max(0, Math.min(1, opts.sfxVolume));
    if (typeof opts.musicVolume === "number") this.musicVolume = Math.max(0, Math.min(1, opts.musicVolume));
    if (typeof opts.sfxMuted === "boolean") this.sfxMuted = opts.sfxMuted;
    if (typeof opts.musicMuted === "boolean") this.musicMuted = opts.musicMuted;

    if (this.ctx && this.sfxBus) {
      this.sfxBus.gain.setTargetAtTime(this.sfxMuted ? 0 : this.sfxVolume, this.ctx.currentTime, 0.03);
    }
    if (this.ctx && this.musicBus) {
      this.musicBus.gain.setTargetAtTime(this.musicMuted ? 0 : this.musicVolume, this.ctx.currentTime, 0.05);
    }
  }

  private async loadBuffer(url: string): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(url);
    if (cached) return cached;
    const inflight = this.loadingPromises.get(url);
    if (inflight) return inflight;

    const ctx = this.ensureContext();
    if (!ctx) return null;

    const p = fetch(url)
      .then((res) => {
        if (!res.ok) return null;
        return res.arrayBuffer();
      })
      .then((arr) => {
        if (!arr) return null;
        return ctx.decodeAudioData(arr.slice(0));
      })
      .then((decoded) => {
        if (decoded) this.bufferCache.set(url, decoded);
        this.loadingPromises.delete(url);
        return decoded;
      })
      .catch(() => {
        this.loadingPromises.delete(url);
        return null;
      });

    this.loadingPromises.set(url, p);
    return p;
  }

  preloadCoreSfx() {
    if (typeof window === "undefined") return;
    const core: SfxKey[] = [
      "ui_tap",
      "unit_spawn_drum",
      "bow_release",
      "sword_clash",
      "arrow_hit",
      "mana_upgrade",
      "gold_coin",
      "upgrade_buy",
      "unit_death",
      "castle_hit",
    ];
    for (const k of core) {
      this.loadBuffer(`/audio/sfx/${k}.mp3`).catch(() => {});
    }
  }

  playSfx(key: SfxKey, gainScale = 1.0) {
    if (this.sfxMuted || this.sfxVolume <= 0.001) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus) return;
    if (ctx.state === "suspended" && this.unlocked) {
      ctx.resume().catch(() => {});
    }

    const rule: SfxRule = { ...DEFAULT_RULE, ...(SFX_RULES[key] || {}) };
    const now = performance.now();
    const last = this.lastPlayedMs.get(key) ?? 0;
    if (now - last < rule.cooldownMs) return;

    const curActive = this.activeCounts.get(key) ?? 0;
    if (curActive >= rule.maxConcurrent) return;

    this.lastPlayedMs.set(key, now);
    const url = `/audio/sfx/${key}.mp3`;

    const triggerWithBuffer = (buf: AudioBuffer) => {
      if (!this.ctx || !this.sfxBus) return;
      const activeNow = this.activeCounts.get(key) ?? 0;
      if (activeNow >= rule.maxConcurrent) return;

      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const jitter = rule.pitchJitter > 0 ? 1 + (Math.random() * 2 - 1) * rule.pitchJitter : 1;
      src.playbackRate.value = jitter;

      const g = this.ctx.createGain();
      g.gain.value = rule.gain * gainScale;
      src.connect(g).connect(this.sfxBus);

      this.activeCounts.set(key, activeNow + 1);
      src.onended = () => {
        const c = this.activeCounts.get(key) ?? 1;
        this.activeCounts.set(key, Math.max(0, c - 1));
      };
      try {
        src.start(0);
      } catch {
        this.activeCounts.set(key, Math.max(0, (this.activeCounts.get(key) ?? 1) - 1));
      }
    };

    const cached = this.bufferCache.get(url);
    if (cached) {
      triggerWithBuffer(cached);
    } else {
      this.loadBuffer(url).then((buf) => {
        if (buf && performance.now() - now < 300) {
          triggerWithBuffer(buf);
        }
      });
    }
  }

  async playMusic(track: MusicTrackKey, crossfadeMs = 600) {
    this.desiredBgm = track;
    if (this.currentBgm?.key === track) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.musicBus) return;

    const url = MUSIC_PATHS[track];
    const buf = await this.loadBuffer(url);
    if (!buf || this.desiredBgm !== track || !this.ctx || !this.musicBus) return;
    if (this.currentBgm?.key === track) return;

    const now = this.ctx.currentTime;
    const fadeSec = Math.max(0.05, crossfadeMs / 1000);

    // Smoothly fade out outgoing BGM
    const prev = this.currentBgm;
    if (prev) {
      try {
        prev.gainNode.gain.cancelScheduledValues(now);
        prev.gainNode.gain.setValueAtTime(prev.gainNode.gain.value, now);
        prev.gainNode.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
        prev.source.stop(now + fadeSec + 0.05);
      } catch {}
    }

    // Start new gaplessly looping BGM with fade in
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(1.0, now + fadeSec);
    src.connect(g).connect(this.musicBus);
    try {
      src.start(now);
      this.currentBgm = { key: track, source: src, gainNode: g };
    } catch {}
  }

  stopMusic(fadeMs = 350) {
    this.desiredBgm = null;
    if (!this.currentBgm || !this.ctx) return;
    const now = this.ctx.currentTime;
    const fadeSec = Math.max(0.05, fadeMs / 1000);
    const prev = this.currentBgm;
    this.currentBgm = null;
    try {
      prev.gainNode.gain.cancelScheduledValues(now);
      prev.gainNode.gain.setValueAtTime(prev.gainNode.gain.value, now);
      prev.gainNode.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      prev.source.stop(now + fadeSec + 0.05);
    } catch {}
  }

  async playStinger(kind: StingerKey) {
    this.stopMusic(280);
    if (this.musicMuted || this.musicVolume <= 0.001) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.musicBus) return;
    if (this.activeStinger) {
      try {
        this.activeStinger.stop();
      } catch {}
      this.activeStinger = null;
    }

    const buf = await this.loadBuffer(STINGER_PATHS[kind]);
    if (!buf || !this.ctx || !this.musicBus) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = 1.25;
    src.connect(g).connect(this.musicBus);
    this.activeStinger = src;
    src.onended = () => {
      if (this.activeStinger === src) this.activeStinger = null;
    };
    try {
      src.start(0);
    } catch {}
  }
}

export const soundManager = new GameSoundManager();
