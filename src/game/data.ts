import {
  ArenaId,
  BowTierId,
  CampaignStage,
  ComputedHeroStats,
  ComputedUnitStats,
  EmoteId,
  FairnessMode,
  HeroDefinition,
  HeroId,
  HeroStatsAllocation,
  MiscUpgradesProgress,
  PlayerLoadout,
  PlayerProgress,
  SkillDefinition,
  SkillId,
  UnitDefinition,
  UnitId,
} from "./types";

export const WORLD_WIDTH = 2400;
export const WORLD_HEIGHT = 460;
export const GROUND_Y = 368;
export const AIR_Y = 195;
export const LEFT_CASTLE_X = 135;
export const RIGHT_CASTLE_X = WORLD_WIDTH - 135;
export const CASTLE_FRONT_OFFSET = 86;
export const FIXED_DT = 1 / 60;
export const SUDDEN_DEATH_TIME_SEC = 180; // 3:00 Solar Overdrive

export const EMOTES: Record<EmoteId, { id: EmoteId; icon: string; label: string }> = {
  laugh: { id: "laugh", icon: "😂", label: "Laughing Mask" },
  drum: { id: "drum", icon: "🥁", label: "War Drum" },
  sweat: { id: "sweat", icon: "😅", label: "Close Call" },
  crown: { id: "crown", icon: "👑", label: "GG Crown" },
};

export const EMOTE_ORDER: EmoteId[] = ["laugh", "drum", "sweat", "crown"];

export const MANA_LEVELS: { level: number; maxMana: number; regen: number; upgradeCost: number }[] = [
  { level: 1, maxMana: 200, regen: 17, upgradeCost: 95 },
  { level: 2, maxMana: 350, regen: 26, upgradeCost: 200 },
  { level: 3, maxMana: 550, regen: 37, upgradeCost: 340 },
  { level: 4, maxMana: 800, regen: 52, upgradeCost: 530 },
  { level: 5, maxMana: 1150, regen: 70, upgradeCost: 800 },
  { level: 6, maxMana: 1650, regen: 95, upgradeCost: 0 },
];

export const ARENAS: Record<
  ArenaId,
  { id: ArenaId; name: string; subtitle: string; bgPath: string; groundTop: string; groundBottom: string; skyTint: string }
> = {
  classic: {
    id: "classic",
    name: "Classic Cartoon Plains",
    subtitle: "Sketchbook hills & nostalgic Cartoon Wars battlefield",
    bgPath: "/assets/bg/bg_classic.jpg",
    groundTop: "#52a840",
    groundBottom: "#3a2d22",
    skyTint: "#f2f4ec",
  },
  aztec: {
    id: "aztec",
    name: "Tenochtitlan Sun-Steppe",
    subtitle: "Stepped pyramids, marigold dusk & obsidian trails",
    bgPath: "/assets/bg/bg_aztec.jpg",
    groundTop: "#c47d3b",
    groundBottom: "#402418",
    skyTint: "#d4733b",
  },
  african: {
    id: "african",
    name: "Great Zimbabwe Citadel",
    subtitle: "Monolith stone walls & golden acacia savanna",
    bgPath: "/assets/bg/bg_african.jpg",
    groundTop: "#b88a3c",
    groundBottom: "#3d2817",
    skyTint: "#d99d43",
  },
};

export const UNITS: Record<UnitId, UnitDefinition> = {
  swordsman: {
    id: "swordsman",
    names: ["Macuahuitl Blade", "Obsidian Slasher", "Sun-Jaguar Champion"],
    cultureTag: "Aztec",
    role: "Fast Melee",
    lane: "ground",
    manaCost: 35,
    cooldown: 1.15,
    baseHp: 125,
    baseAtk: 24,
    attackRate: 1.35,
    range: 42,
    speed: 78,
    targetAir: false,
    kbResist: 0.1,
    unlockCost: 0,
    spriteKey: "unit_swordsman",
    accentColor: "#e65032",
    renderHeight: 62,
  },
  spearman: {
    id: "spearman",
    names: ["Zulu Assegai", "Impi Shield-Lancer", "Royal Lion Phalanx"],
    cultureTag: "Zulu",
    role: "Reach Melee",
    lane: "ground",
    manaCost: 55,
    cooldown: 1.75,
    baseHp: 195,
    baseAtk: 30,
    attackRate: 1.15,
    range: 72,
    speed: 68,
    targetAir: false,
    kbResist: 0.35,
    unlockCost: 0,
    spriteKey: "unit_spearman",
    accentColor: "#e5a935",
    renderHeight: 66,
  },
  archer: {
    id: "archer",
    names: ["Nubian Bowman", "Kushite Deadeye", "Golden Sun-Archer"],
    cultureTag: "Kushite",
    role: "Anti-Air Ranged",
    lane: "ground",
    manaCost: 65,
    cooldown: 1.9,
    baseHp: 105,
    baseAtk: 27,
    attackRate: 1.1,
    range: 270,
    speed: 60,
    targetAir: true,
    kbResist: 0.05,
    projectileType: "arrow",
    unlockCost: 0,
    spriteKey: "unit_archer",
    accentColor: "#f0c84b",
    renderHeight: 62,
  },
  shield_guard: {
    id: "shield_guard",
    names: ["Benin Bronze Guard", "Brass Juggernaut", "Oba's Aegis"],
    cultureTag: "Benin",
    role: "Heavy Tank",
    lane: "ground",
    manaCost: 110,
    cooldown: 3.3,
    baseHp: 490,
    baseAtk: 34,
    attackRate: 0.85,
    range: 48,
    speed: 46,
    targetAir: false,
    kbResist: 0.84,
    unlockCost: 0,
    spriteKey: "unit_shield_guard",
    accentColor: "#cd8434",
    renderHeight: 74,
  },
  assassin: {
    id: "assassin",
    names: ["Shadow Jaguar", "Tezcatlipoca Stalker", "Eclipse Phantom"],
    cultureTag: "Aztec",
    role: "Speed Assassin",
    lane: "ground",
    manaCost: 95,
    cooldown: 2.5,
    baseHp: 160,
    baseAtk: 56,
    attackRate: 1.65,
    range: 44,
    speed: 126,
    targetAir: false,
    kbResist: 0.15,
    unlockCost: 220,
    spriteKey: "unit_assassin",
    accentColor: "#22b588",
    renderHeight: 60,
  },
  gunner: {
    id: "gunner",
    names: ["Obsidian Blaster", "Solar Flintlock", "Ashanti Marksman"],
    cultureTag: "Ashanti",
    role: "Rapid Ranged",
    lane: "ground",
    manaCost: 135,
    cooldown: 3.0,
    baseHp: 170,
    baseAtk: 42,
    attackRate: 1.55,
    range: 290,
    speed: 58,
    targetAir: true,
    kbResist: 0.2,
    projectileType: "bullet",
    unlockCost: 340,
    spriteKey: "unit_gunner",
    accentColor: "#f59d2a",
    renderHeight: 64,
  },
  wizard: {
    id: "wizard",
    names: ["Griot Storm-Caller", "Timbuktu Arcanist", "Thunder Sovereign"],
    cultureTag: "Mali",
    role: "AoE Mage",
    lane: "ground",
    manaCost: 175,
    cooldown: 4.3,
    baseHp: 195,
    baseAtk: 64,
    attackRate: 0.85,
    range: 255,
    speed: 50,
    targetAir: true,
    kbResist: 0.2,
    aoeRadius: 86,
    projectileType: "lightning",
    unlockCost: 0,
    spriteKey: "unit_wizard",
    accentColor: "#38d6f5",
    renderHeight: 68,
  },
  golem: {
    id: "golem",
    names: ["Olmec Basalt Golem", "Jade Monolith", "Teotihuacan Colossus"],
    cultureTag: "Olmec",
    role: "Siege Titan",
    lane: "ground",
    manaCost: 260,
    cooldown: 6.2,
    baseHp: 1050,
    baseAtk: 96,
    attackRate: 0.62,
    range: 64,
    speed: 32,
    targetAir: false,
    kbResist: 0.95,
    aoeRadius: 72,
    unlockCost: 520,
    spriteKey: "unit_golem",
    accentColor: "#2cc990",
    renderHeight: 96,
  },
  angel: {
    id: "angel",
    names: ["Quetzal Sun-Wing", "Feathered Seraph", "Dawn Sky-Guardian"],
    cultureTag: "Aztec",
    role: "Air Healer/Strike",
    lane: "air",
    manaCost: 215,
    cooldown: 5.0,
    baseHp: 300,
    baseAtk: 50,
    attackRate: 1.0,
    range: 210,
    speed: 78,
    targetAir: true,
    kbResist: 0.35,
    healPulse: 36,
    projectileType: "orb",
    unlockCost: 0,
    spriteKey: "unit_angel",
    accentColor: "#3fe0a8",
    renderHeight: 74,
  },
  aircraft: {
    id: "aircraft",
    names: ["Mali Wind-Glider", "Golden Sky-Hawk", "Sun-Chariot Gunship"],
    cultureTag: "Mali",
    role: "Air Superiority",
    lane: "air",
    manaCost: 285,
    cooldown: 6.0,
    baseHp: 440,
    baseAtk: 78,
    attackRate: 1.25,
    range: 255,
    speed: 90,
    targetAir: true,
    kbResist: 0.65,
    aoeRadius: 55,
    projectileType: "bullet",
    unlockCost: 650,
    spriteKey: "unit_aircraft",
    accentColor: "#f7c948",
    renderHeight: 78,
  },
  drummer: {
    id: "drummer",
    names: ["Talking-Drum Herald", "War-Chant Griot", "Spirit Drummer"],
    cultureTag: "West African",
    role: "Haste Aura Support",
    lane: "ground",
    manaCost: 120,
    cooldown: 3.9,
    baseHp: 225,
    baseAtk: 20,
    attackRate: 1.0,
    range: 160,
    speed: 56,
    targetAir: false,
    kbResist: 0.25,
    auraBuff: true,
    projectileType: "orb",
    unlockCost: 260,
    spriteKey: "unit_drummer",
    accentColor: "#ff9b3d",
    renderHeight: 64,
  },
  bomber: {
    id: "bomber",
    names: ["Sun-Pot Sapper", "Cinder-Mask Runner", "Solar Supernova"],
    cultureTag: "Aztec",
    role: "Explosive AoE",
    lane: "ground",
    manaCost: 145,
    cooldown: 3.7,
    baseHp: 145,
    baseAtk: 185,
    attackRate: 1.0,
    range: 52,
    speed: 112,
    targetAir: false,
    kbResist: 0.3,
    aoeRadius: 115,
    suicideBomber: true,
    unlockCost: 300,
    spriteKey: "unit_bomber",
    accentColor: "#ff5722",
    renderHeight: 62,
  },
};

export const UNIT_ORDER: UnitId[] = [
  "swordsman",
  "spearman",
  "archer",
  "shield_guard",
  "assassin",
  "gunner",
  "wizard",
  "drummer",
  "bomber",
  "angel",
  "golem",
  "aircraft",
];

export const HEROES: Record<HeroId, HeroDefinition> = {
  classic_hero: {
    id: "classic_hero",
    name: "Captain J Classic",
    title: "Cartoon Wars Legend",
    cultureTag: "Classic",
    description: "Iconic ink stickman blade-master with balanced speed and deadly cleave.",
    skillName: "Ink Whirlwind",
    skillDesc: "Unleashes a 360° blade cyclone damaging & knocking back nearby foes.",
    skillCooldown: 9,
    baseHp: 620,
    baseAtk: 58,
    attackRate: 1.5,
    range: 64,
    speed: 138,
    targetAir: false,
    unlockCost: 0,
    spriteKey: "hero_classic",
    accentColor: "#e63946",
    renderHeight: 82,
  },
  aztec_jaguar: {
    id: "aztec_jaguar",
    name: "Tonatiuh Jaguar-Blade",
    title: "Sun-Fang Champion",
    cultureTag: "Aztec",
    description: "Blazing obsidian macuahuitl duelist with explosive dash strikes.",
    skillName: "Sun-Fang Leap",
    skillDesc: "Surges forward slicing enemies in a golden solar shockwave.",
    skillCooldown: 8.5,
    baseHp: 560,
    baseAtk: 74,
    attackRate: 1.65,
    range: 68,
    speed: 158,
    targetAir: false,
    unlockCost: 0,
    spriteKey: "hero_aztec",
    accentColor: "#1ec98b",
    renderHeight: 86,
  },
  zulu_lion: {
    id: "zulu_lion",
    name: "Shaka Lion-Spear",
    title: "Royal Impi Vanguard",
    cultureTag: "Zulu",
    description: "Unbreakable shield-bearer with colossal health and piercing royal spear.",
    skillName: "Impi Shockwave",
    skillDesc: "Slams shield & spear to hurl back enemies and restore 15% Hero HP.",
    skillCooldown: 10,
    baseHp: 820,
    baseAtk: 56,
    attackRate: 1.25,
    range: 86,
    speed: 124,
    targetAir: false,
    unlockCost: 350,
    spriteKey: "hero_zulu",
    accentColor: "#f5b935",
    renderHeight: 86,
  },
  obsidian_gunner: {
    id: "obsidian_gunner",
    name: "Amina Solar-Gunner",
    title: "Warrior Queen Marksman",
    cultureTag: "Hausa-Kush",
    description: "Long-range anti-air sharpshooter firing piercing solar-obsidian rounds.",
    skillName: "Solar Barrage",
    skillDesc: "Fires a rapid 5-bolt fan volley hitting both ground and flying foes.",
    skillCooldown: 9.5,
    baseHp: 520,
    baseAtk: 64,
    attackRate: 1.5,
    range: 310,
    speed: 132,
    targetAir: true,
    unlockCost: 480,
    spriteKey: "hero_gunner",
    accentColor: "#ff922b",
    renderHeight: 84,
  },
  mali_sage: {
    id: "mali_sage",
    name: "Mansa Storm-Sage",
    title: "Timbuktu Archmage",
    cultureTag: "Mali",
    description: "Floating mystic wielding chain lightning and devastating sky-strikes.",
    skillName: "Sky-Split Bolt",
    skillDesc: "Calls down 4 thunderbolts onto enemy ground & air formations.",
    skillCooldown: 10.5,
    baseHp: 540,
    baseAtk: 70,
    attackRate: 1.15,
    range: 270,
    speed: 128,
    targetAir: true,
    unlockCost: 600,
    spriteKey: "hero_sage",
    accentColor: "#38d6f5",
    renderHeight: 88,
  },
};

export const HERO_ORDER: HeroId[] = [
  "classic_hero",
  "aztec_jaguar",
  "zulu_lion",
  "obsidian_gunner",
  "mali_sage",
];

export const SKILLS: Record<SkillId, SkillDefinition> = {
  solar_meteor: {
    id: "solar_meteor",
    name: "Solar Meteor",
    description: "Drops a blazing Aztec sun-stone onto the densest enemy group for massive AoE damage.",
    manaCost: 115,
    cooldown: 17,
    color: "#ff5c28",
    icon: "☄️",
  },
  thunderstorm: {
    id: "thunderstorm",
    name: "Griot Storm",
    description: "Strikes up to 5 enemies across ground and air with crackling thunderbolts.",
    manaCost: 105,
    cooldown: 15,
    color: "#38d6f5",
    icon: "⚡",
  },
  mana_surge: {
    id: "mana_surge",
    name: "Mana Surge",
    description: "Instantly grants +175 Mana (scales with Mana Booster level) at 0 Mana cost.",
    manaCost: 0,
    cooldown: 21,
    color: "#4d9fff",
    icon: "💧",
  },
  war_drums: {
    id: "war_drums",
    name: "War Drums",
    description: "Inspires all allied units with +45% move & attack speed for 7 seconds.",
    manaCost: 85,
    cooldown: 19,
    color: "#f5b935",
    icon: "🥁",
  },
  castle_repair: {
    id: "castle_repair",
    name: "Citadel Mend",
    description: "Restores 18% Castle Max HP and raises a 5-second defensive barrier.",
    manaCost: 125,
    cooldown: 23,
    color: "#22c55e",
    icon: "🛡️",
  },
};

export const SKILL_ORDER: SkillId[] = [
  "solar_meteor",
  "thunderstorm",
  "mana_surge",
  "war_drums",
  "castle_repair",
];

export const CAMPAIGN_STAGES: CampaignStage[] = [
  {
    stage: 1,
    name: "Paper Hills Skirmish",
    arena: "classic",
    enemyCastleLv: 1,
    enemyUnitLv: 1,
    enemyTech: 1,
    enemyHero: "classic_hero",
    enemyDeck: ["swordsman", "spearman", "archer"],
    aiInterval: 3.4,
    rewardGold: 180,
    rewardStones: 2,
  },
  {
    stage: 2,
    name: "Obsidian Border",
    arena: "aztec",
    enemyCastleLv: 2,
    enemyUnitLv: 2,
    enemyTech: 1,
    enemyHero: "aztec_jaguar",
    enemyDeck: ["swordsman", "archer", "assassin", "shield_guard"],
    aiInterval: 3.0,
    rewardGold: 240,
    rewardStones: 2,
  },
  {
    stage: 3,
    name: "Savanna Drums",
    arena: "african",
    enemyCastleLv: 3,
    enemyUnitLv: 3,
    enemyTech: 1,
    enemyHero: "zulu_lion",
    enemyDeck: ["spearman", "archer", "shield_guard", "drummer"],
    aiInterval: 2.8,
    rewardGold: 310,
    rewardStones: 3,
  },
  {
    stage: 4,
    name: "Ink Sky Assault",
    arena: "classic",
    enemyCastleLv: 4,
    enemyUnitLv: 4,
    enemyTech: 1,
    enemyHero: "obsidian_gunner",
    enemyDeck: ["swordsman", "archer", "gunner", "angel", "bomber"],
    aiInterval: 2.6,
    rewardGold: 380,
    rewardStones: 3,
  },
  {
    stage: 5,
    name: "Tenochtitlan Gate (Tech 2)",
    arena: "aztec",
    enemyCastleLv: 5,
    enemyUnitLv: 5,
    enemyTech: 2,
    enemyHero: "aztec_jaguar",
    enemyDeck: ["swordsman", "assassin", "wizard", "bomber", "golem"],
    aiInterval: 2.4,
    rewardGold: 480,
    rewardStones: 5,
  },
  {
    stage: 6,
    name: "Timbuktu Thunder",
    arena: "african",
    enemyCastleLv: 6,
    enemyUnitLv: 6,
    enemyTech: 2,
    enemyHero: "mali_sage",
    enemyDeck: ["spearman", "shield_guard", "wizard", "drummer", "aircraft"],
    aiInterval: 2.25,
    rewardGold: 560,
    rewardStones: 5,
  },
  {
    stage: 7,
    name: "Solar Siege",
    arena: "aztec",
    enemyCastleLv: 7,
    enemyUnitLv: 7,
    enemyTech: 2,
    enemyHero: "obsidian_gunner",
    enemyDeck: ["swordsman", "gunner", "angel", "golem", "bomber", "aircraft"],
    aiInterval: 2.1,
    rewardGold: 660,
    rewardStones: 6,
  },
  {
    stage: 8,
    name: "Bronze Fortress",
    arena: "african",
    enemyCastleLv: 8,
    enemyUnitLv: 8,
    enemyTech: 2,
    enemyHero: "zulu_lion",
    enemyDeck: ["spearman", "shield_guard", "gunner", "wizard", "drummer", "golem"],
    aiInterval: 1.95,
    rewardGold: 780,
    rewardStones: 7,
  },
  {
    stage: 9,
    name: "Eclipse Vanguard (Tech 3)",
    arena: "classic",
    enemyCastleLv: 9,
    enemyUnitLv: 10,
    enemyTech: 3,
    enemyHero: "classic_hero",
    enemyDeck: ["assassin", "gunner", "wizard", "angel", "golem", "aircraft"],
    aiInterval: 1.85,
    rewardGold: 920,
    rewardStones: 9,
  },
  {
    stage: 10,
    name: "Sovereign of Ancient Realms",
    arena: "aztec",
    enemyCastleLv: 11,
    enemyUnitLv: 12,
    enemyTech: 3,
    enemyHero: "mali_sage",
    enemyDeck: ["shield_guard", "assassin", "wizard", "angel", "golem", "aircraft"],
    aiInterval: 1.7,
    rewardGold: 1300,
    rewardStones: 14,
  },
];

// --- Evolving Bow Power Tiers (Iconic Cartoon Wars 2 Progression) ---

export interface BowTierInfo {
  id: BowTierId;
  name: string;
  shortLabel: string;
  shots: number;
  color: string;
  energyCost: number;
  description: string;
}

export function getBowPowerTier(bowDamageLv: number): BowTierInfo {
  if (bowDamageLv >= 15) {
    return {
      id: "missile",
      name: "Solar-Obsidian Missiles",
      shortLabel: "MISSILE",
      shots: 2,
      color: "#ff5c28",
      energyCost: 30,
      description: "Explosive AoE missiles with heavy knockback & stun",
    };
  }
  if (bowDamageLv >= 12) {
    return {
      id: "frost",
      name: "Frost / Jade Arrows",
      shortLabel: "FROST",
      shots: 3,
      color: "#2ee6c5",
      energyCost: 26,
      description: "3-arrow jade volley chilling & slowing foes by 30%",
    };
  }
  if (bowDamageLv >= 9) {
    return {
      id: "fire",
      name: "Fire Arrows",
      shortLabel: "FIRE",
      shots: 3,
      color: "#ff7315",
      energyCost: 25,
      description: "3-arrow flaming volley applying burning DoT & embers",
    };
  }
  if (bowDamageLv >= 6) {
    return {
      id: "triple",
      name: "Triple Volley",
      shortLabel: "TRIPLE",
      shots: 3,
      color: "#fbbf24",
      energyCost: 24,
      description: "3-arrow fan volley sweeping wide formations",
    };
  }
  if (bowDamageLv >= 3) {
    return {
      id: "double",
      name: "Double Shot",
      shortLabel: "DOUBLE",
      shots: 2,
      color: "#ffd166",
      energyCost: 22,
      description: "2-arrow spread volley for doubled coverage",
    };
  }
  return {
    id: "single",
    name: "Single Arrow",
    shortLabel: "SINGLE",
    shots: 1,
    color: "#fde68a",
    energyCost: 20,
    description: "Classic precision obsidian-tipped war arrow",
  };
}

// --- Formulas ---

export function getTechMultiplier(tech: 1 | 2 | 3): number {
  return tech === 1 ? 1.0 : tech === 2 ? 1.28 : 1.65;
}

export function computeUnitStats(id: UnitId, level: number, tech: 1 | 2 | 3): ComputedUnitStats {
  const def = UNITS[id];
  const tm = getTechMultiplier(tech);
  return {
    id,
    level,
    tech,
    maxHp: Math.round(def.baseHp * (1 + (level - 1) * 0.16) * tm),
    atk: Math.round(def.baseAtk * (1 + (level - 1) * 0.15) * tm),
    manaCost: def.manaCost,
    cooldown: Math.max(0.65, def.cooldown * (tech === 3 ? 0.9 : tech === 2 ? 0.95 : 1)),
  };
}

export function getUnitUpgradeGoldCost(level: number): number {
  return Math.round(70 + level * 55 + Math.pow(level, 1.55) * 18);
}

export function getTechEvolutionCost(nextTech: 2 | 3): { gold: number; stones: number; minLevel: number } {
  return nextTech === 2
    ? { gold: 250, stones: 3, minLevel: 5 }
    : { gold: 650, stones: 8, minLevel: 10 };
}

export function getCastleUpgradeCost(level: number): number {
  return Math.round(85 + level * 65 + Math.pow(level, 1.5) * 20);
}

export function getMiscUpgradeCost(level: number): number {
  return Math.round(110 + level * 85 + Math.pow(level, 1.55) * 26);
}

export function computeMiscMetrics(misc: MiscUpgradesProgress) {
  return {
    unitCooldownMult: Math.max(0.55, Number((1 - (misc.unitCooldownLevel - 1) * 0.045).toFixed(3))),
    goldBonusMult: Number((1 + (misc.goldBonusLevel - 1) * 0.14).toFixed(2)),
    baseMaxManaBonus: (misc.baseMaxManaLevel - 1) * 28,
    baseManaRegenBonus: Number(((misc.baseManaRegenLevel - 1) * 2.2).toFixed(1)),
  };
}

export function computeCastleMetrics(
  hpLv: number,
  dmgLv: number,
  rangeLv: number,
  rateLv: number,
  maxEnergyLv = 1,
  energyRegenLv = 1
) {
  const tier: 1 | 2 | 3 = hpLv >= 8 ? 3 : hpLv >= 4 ? 2 : 1;
  const bowTier = getBowPowerTier(dmgLv);
  return {
    maxHp: 1200 + (hpLv - 1) * 320,
    tier,
    bowDamage: 40 + (dmgLv - 1) * 13,
    bowRangeSpeed: 680 + (rangeLv - 1) * 34,
    bowFireDelay: Math.max(0.28, 0.72 - (rateLv - 1) * 0.03),
    bowTier,
    bowMultiShot: bowTier.shots,
    bowMaxEnergy: 100 + (maxEnergyLv - 1) * 18,
    bowEnergyRegen: 28 + (energyRegenLv - 1) * 4.5,
  };
}

export function computeHeroStats(id: HeroId, level: number, alloc: HeroStatsAllocation): ComputedHeroStats {
  const def = HEROES[id];
  return {
    id,
    level,
    maxHp: Math.round(def.baseHp + (level - 1) * 55 + alloc.hp * 48),
    atk: Math.round(def.baseAtk + (level - 1) * 7 + alloc.atk * 8),
    defReduction: Math.min(0.55, alloc.def * 0.032),
    speed: def.speed + alloc.spd * 4.5,
    skillPower: 1 + alloc.skill * 0.12 + (level - 1) * 0.04,
  };
}

export function getHeroLevelUpCost(level: number): number {
  return Math.round(120 + level * 85 + Math.pow(level, 1.5) * 22);
}

export function createInitialProgress(): PlayerProgress {
  const units = {} as PlayerProgress["units"];
  for (const id of UNIT_ORDER) {
    units[id] = {
      unlocked: UNITS[id].unlockCost === 0,
      level: 1,
      tech: 1,
    };
  }
  const heroes = {} as PlayerProgress["heroes"];
  for (const id of HERO_ORDER) {
    heroes[id] = {
      unlocked: HEROES[id].unlockCost === 0,
      level: 1,
      unspentPoints: 3,
      stats: { hp: 0, atk: 0, def: 0, spd: 0, skill: 0 },
    };
  }
  return {
    version: 2,
    playerName: "Commander",
    gold: 420,
    stones: 5,
    highestStage: 1,
    castle: {
      hpLevel: 1,
      bowDamageLevel: 1,
      bowRangeLevel: 1,
      bowRateLevel: 1,
      maxEnergyLevel: 1,
      energyRegenLevel: 1,
    },
    misc: {
      unitCooldownLevel: 1,
      goldBonusLevel: 1,
      baseMaxManaLevel: 1,
      baseManaRegenLevel: 1,
    },
    units,
    equippedUnits: ["swordsman", "spearman", "archer", "shield_guard", "wizard", "angel"],
    heroes,
    equippedHero: "aztec_jaguar",
    equippedSkills: ["solar_meteor", "thunderstorm", "mana_surge"],
    preferredArena: "aztec",
    muted: false,
    autoBowEnabled: true,
  };
}

export function buildLoadout(progress: PlayerProgress, fairness: FairnessMode = "unlocked"): PlayerLoadout {
  if (fairness === "balanced") {
    return {
      name: progress.playerName || "Commander",
      castleHpLv: 4,
      bowDamageLv: 4, // Double Shot tier in Balanced PvP!
      bowRangeLv: 4,
      bowRateLv: 4,
      maxEnergyLv: 4,
      energyRegenLv: 4,
      misc: {
        unitCooldownLevel: 3,
        goldBonusLevel: 2,
        baseMaxManaLevel: 2,
        baseManaRegenLevel: 2,
      },
      autoBowInitial: progress.autoBowEnabled,
      deck: progress.equippedUnits.slice(0, 6).map((id) => ({ id, level: 5, tech: 2 as const })),
      hero: {
        id: progress.equippedHero,
        level: 5,
        stats: { hp: 3, atk: 3, def: 2, spd: 2, skill: 2 },
      },
      skills: progress.equippedSkills.slice(0, 3),
    };
  }

  const h = progress.heroes[progress.equippedHero];
  return {
    name: progress.playerName || "Commander",
    castleHpLv: progress.castle.hpLevel,
    bowDamageLv: progress.castle.bowDamageLevel,
    bowRangeLv: progress.castle.bowRangeLevel,
    bowRateLv: progress.castle.bowRateLevel,
    maxEnergyLv: progress.castle.maxEnergyLevel,
    energyRegenLv: progress.castle.energyRegenLevel,
    misc: { ...progress.misc },
    autoBowInitial: progress.autoBowEnabled,
    deck: progress.equippedUnits.slice(0, 6).map((id) => ({
      id,
      level: progress.units[id]?.level ?? 1,
      tech: progress.units[id]?.tech ?? 1,
    })),
    hero: {
      id: progress.equippedHero,
      level: h?.level ?? 1,
      stats: h?.stats ?? { hp: 0, atk: 0, def: 0, spd: 0, skill: 0 },
    },
    skills: progress.equippedSkills.slice(0, 3),
  };
}

export function buildCampaignEnemyLoadout(stage: CampaignStage): PlayerLoadout {
  return {
    name: `Stage ${stage.stage} Warlord`,
    castleHpLv: stage.enemyCastleLv,
    bowDamageLv: stage.enemyCastleLv,
    bowRangeLv: Math.max(1, stage.enemyCastleLv - 1),
    bowRateLv: stage.enemyCastleLv,
    maxEnergyLv: stage.enemyCastleLv,
    energyRegenLv: stage.enemyCastleLv,
    misc: {
      unitCooldownLevel: Math.min(8, Math.max(1, Math.ceil(stage.stage / 2))),
      goldBonusLevel: 1,
      baseMaxManaLevel: Math.min(6, Math.max(1, Math.ceil(stage.stage / 2))),
      baseManaRegenLevel: Math.min(6, Math.max(1, Math.ceil(stage.stage / 2))),
    },
    autoBowInitial: true,
    deck: stage.enemyDeck.map((id) => ({
      id,
      level: stage.enemyUnitLv,
      tech: stage.enemyTech,
    })),
    hero: {
      id: stage.enemyHero,
      level: stage.enemyUnitLv,
      stats: {
        hp: stage.stage,
        atk: stage.stage,
        def: Math.floor(stage.stage / 2),
        spd: Math.floor(stage.stage / 2),
        skill: stage.stage,
      },
    },
    skills: ["solar_meteor", "thunderstorm", "war_drums"],
  };
}
