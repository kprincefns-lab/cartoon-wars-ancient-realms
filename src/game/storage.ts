import { createInitialProgress, HERO_ORDER, SKILL_ORDER, UNIT_ORDER } from "./data";
import { PlayerProgress } from "./types";

const STORAGE_KEY = "cw_ancient_realms_save_v1";

export function loadProgress(): PlayerProgress {
  if (typeof window === "undefined") return createInitialProgress();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialProgress();
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
    return mergeWithDefaults(parsed);
  } catch {
    return createInitialProgress();
  }
}

export function saveProgress(progress: PlayerProgress): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // ignore storage quota errors
  }
}

export function exportSaveCode(progress: PlayerProgress): string {
  const json = JSON.stringify(progress);
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return "CWAR1-" + btoa(bin);
}

export function importSaveCode(code: string): PlayerProgress | null {
  try {
    const trimmed = code.trim();
    const payload = trimmed.startsWith("CWAR1-") ? trimmed.slice(6) : trimmed;
    const bin = atob(payload);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<PlayerProgress>;
    if (!parsed || typeof parsed !== "object" || typeof parsed.gold !== "number") {
      return null;
    }
    return mergeWithDefaults(parsed);
  } catch {
    return null;
  }
}

function mergeWithDefaults(partial: Partial<PlayerProgress>): PlayerProgress {
  const base = createInitialProgress();
  const units = { ...base.units };
  if (partial.units) {
    for (const id of UNIT_ORDER) {
      if (partial.units[id]) {
        units[id] = {
          unlocked: Boolean(partial.units[id].unlocked),
          level: Math.max(1, Math.min(20, Number(partial.units[id].level) || 1)),
          tech: ([1, 2, 3].includes(partial.units[id].tech) ? partial.units[id].tech : 1) as 1 | 2 | 3,
        };
      }
    }
  }
  const heroes = { ...base.heroes };
  if (partial.heroes) {
    for (const id of HERO_ORDER) {
      const h = partial.heroes[id];
      if (h) {
        heroes[id] = {
          unlocked: Boolean(h.unlocked),
          level: Math.max(1, Math.min(20, Number(h.level) || 1)),
          xp: Math.max(0, Number(h.xp) || 0),
          unspentPoints: Math.max(0, Number(h.unspentPoints) || 0),
          skillLevel: Math.max(1, Math.min(5, Number(h.skillLevel) || 1)),
          stats: {
            hp: Math.max(0, Number(h.stats?.hp) || 0),
            atk: Math.max(0, Number(h.stats?.atk) || 0),
            def: Math.max(0, Number(h.stats?.def) || 0),
            spd: Math.max(0, Number(h.stats?.spd) || 0),
            skill: Math.max(0, Number(h.stats?.skill) || 0),
          },
        };
      }
    }
  }
  const equippedUnits =
    Array.isArray(partial.equippedUnits) && partial.equippedUnits.length > 0
      ? partial.equippedUnits.filter((u) => UNIT_ORDER.includes(u) && units[u].unlocked).slice(0, 6)
      : base.equippedUnits;
  const equippedSkills =
    Array.isArray(partial.equippedSkills) && partial.equippedSkills.length > 0
      ? partial.equippedSkills.filter((s) => SKILL_ORDER.includes(s)).slice(0, 3)
      : base.equippedSkills;

  const stageStars: Record<number, 1 | 2 | 3> = {};
  if (partial.stageStars && typeof partial.stageStars === "object") {
    for (const [k, v] of Object.entries(partial.stageStars)) {
      const n = Number(k);
      if (n >= 1 && n <= 18 && (v === 1 || v === 2 || v === 3)) {
        stageStars[n] = v;
      }
    }
  }
  const claimedFirstClears = Array.isArray(partial.claimedFirstClears)
    ? partial.claimedFirstClears.map(Number).filter((n) => n >= 1 && n <= 18)
    : [];
  const claimedActChests = Array.isArray(partial.claimedActChests)
    ? partial.claimedActChests.filter((a): a is 1 | 2 | 3 => a === 1 || a === 2 || a === 3)
    : [];

  return {
    ...base,
    ...partial,
    version: 4,
    highestStage: Math.max(1, Math.min(18, Number(partial.highestStage) || 1)),
    stageStars,
    claimedFirstClears,
    claimedActChests,
    musicMuted: typeof partial.musicMuted === "boolean" ? partial.musicMuted : base.musicMuted,
    sfxVolume:
      typeof partial.sfxVolume === "number" && Number.isFinite(partial.sfxVolume)
        ? Math.max(0, Math.min(1, partial.sfxVolume))
        : base.sfxVolume,
    musicVolume:
      typeof partial.musicVolume === "number" && Number.isFinite(partial.musicVolume)
        ? Math.max(0, Math.min(1, partial.musicVolume))
        : base.musicVolume,
    autoBowEnabled: typeof partial.autoBowEnabled === "boolean" ? partial.autoBowEnabled : base.autoBowEnabled,
    castle: {
      hpLevel: Math.max(1, Math.min(15, Number(partial.castle?.hpLevel) || 1)),
      armorLevel: Math.max(1, Math.min(10, Number(partial.castle?.armorLevel) || 1)),
      bowDamageLevel: Math.max(1, Math.min(20, Number(partial.castle?.bowDamageLevel) || 1)),
      bowRangeLevel: Math.max(1, Math.min(10, Number(partial.castle?.bowRangeLevel) || 1)),
      bowRateLevel: Math.max(1, Math.min(10, Number(partial.castle?.bowRateLevel) || 1)),
      maxEnergyLevel: Math.max(1, Math.min(10, Number(partial.castle?.maxEnergyLevel) || 1)),
      energyRegenLevel: Math.max(1, Math.min(10, Number(partial.castle?.energyRegenLevel) || 1)),
    },
    misc: {
      unitCooldownLevel: Math.max(1, Math.min(10, Number(partial.misc?.unitCooldownLevel) || 1)),
      goldBonusLevel: Math.max(1, Math.min(10, Number(partial.misc?.goldBonusLevel) || 1)),
      baseMaxManaLevel: Math.max(1, Math.min(15, Number(partial.misc?.baseMaxManaLevel) || 1)),
      baseManaRegenLevel: Math.max(1, Math.min(15, Number(partial.misc?.baseManaRegenLevel) || 1)),
      manaBoosterEffLevel: Math.max(1, Math.min(10, Number(partial.misc?.manaBoosterEffLevel) || 1)),
      stoneDropLevel: Math.max(1, Math.min(5, Number(partial.misc?.stoneDropLevel) || 1)),
    },
    units,
    heroes,
    equippedUnits: equippedUnits.length > 0 ? equippedUnits : base.equippedUnits,
    equippedSkills: equippedSkills.length > 0 ? equippedSkills : base.equippedSkills,
    equippedHero:
      partial.equippedHero && HERO_ORDER.includes(partial.equippedHero) && heroes[partial.equippedHero].unlocked
        ? partial.equippedHero
        : base.equippedHero,
  };
}
