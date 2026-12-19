import { ArenaId, HeroId, PlayerLoadout, SkillId, UnitId } from "@/game/types";

export type StageDifficulty = "Normal" | "Hard" | "Elite" | "BOSS";

export interface WaveTrigger {
  hpThreshold: number; // Triggers when enemy castle HP <= threshold * maxHp (e.g. 0.75, 0.50, 0.25)
  bannerText: string;
  units: UnitId[];
  spawnBoss?: boolean;
}

export interface BossDefinition {
  name: string;
  title: string;
  baseUnitId: UnitId;
  scale: number; // 1.6..1.85
  hpMultiplier: number;
  atkMultiplier: number;
  kbResist: number;
  auraColor: string;
  periodicSummon?: {
    unitId: UnitId;
    count: number;
    intervalSec: number;
    shockwaveDmg?: number;
  };
}

export interface CampaignStageConfig {
  stage: number; // 1..18
  code: string; // "1-1" .. "3-6"
  act: 1 | 2 | 3;
  name: string;
  subtitle: string;
  arena: ArenaId;
  difficulty: StageDifficulty;
  mapPos: { xPct: number; yPct: number }; // Position across panoramic 3-Act map (0..100%)
  enemyCastleHp: number;
  enemyCastleTier: 1 | 2 | 3;
  enemyCastleArmorLv: number;
  enemyUnitLevel: number; // 1..18
  enemyTechTier: 1 | 2 | 3;
  aiManaRegenMult: number;
  aiBowPower: number; // Lv 1..16
  aiBowEnabled: boolean;
  aiSkillCooldown: number; // 0 = no skills
  aiIntervalSec: number;
  enemyHero?: HeroId;
  enemyDeck: UnitId[];
  enemySkills: SkillId[];
  previewUnits: UnitId[];
  waveTriggers: WaveTrigger[];
  boss?: BossDefinition;
  firstClearGold: number;
  firstClearStones: number;
  repeatGold: number;
  repeatStones: number;
}

export interface ActInfo {
  act: 1 | 2 | 3;
  title: string;
  subtitle: string;
  arena: ArenaId;
  themeColor: string;
  chestStarsRequired: number;
  chestGold: number;
  chestStones: number;
  scrollXPct: number;
}

export const CAMPAIGN_ACTS: Record<1 | 2 | 3, ActInfo> = {
  1: {
    act: 1,
    title: "Act I: The Cartoon Plains",
    subtitle: "Onboarding, Mana Rhythm & Core Tactics",
    arena: "classic",
    themeColor: "#22c55e",
    chestStarsRequired: 12,
    chestGold: 950,
    chestStones: 8,
    scrollXPct: 0,
  },
  2: {
    act: 2,
    title: "Act II: Great Zimbabwe & Timbuktu",
    subtitle: "Ancient African Phalanxes, Chariots & Thunder",
    arena: "african",
    themeColor: "#f5b935",
    chestStarsRequired: 12,
    chestGold: 1850,
    chestStones: 14,
    scrollXPct: 33,
  },
  3: {
    act: 3,
    title: "Act III: Tenochtitlan Sun-Steppe",
    subtitle: "Aztec Elites, Solar Storms & Final Sovereign",
    arena: "aztec",
    themeColor: "#ef4444",
    chestStarsRequired: 12,
    chestGold: 3200,
    chestStones: 22,
    scrollXPct: 67,
  },
};

export const CAMPAIGN_STAGES_18: CampaignStageConfig[] = [
  // =========================================================================
  // ACT I: THE CARTOON PLAINS (Stages 1-1 to 1-6)
  // =========================================================================
  {
    stage: 1,
    code: "1-1",
    act: 1,
    name: "Border Skirmish",
    subtitle: "Classic Swordsmen patrol — master Mana Booster rhythm",
    arena: "classic",
    difficulty: "Normal",
    mapPos: { xPct: 7.5, yPct: 79 },
    enemyCastleHp: 850,
    enemyCastleTier: 1,
    enemyCastleArmorLv: 1,
    enemyUnitLevel: 1,
    enemyTechTier: 1,
    aiManaRegenMult: 0.72,
    aiBowPower: 1,
    aiBowEnabled: false,
    aiSkillCooldown: 0,
    aiIntervalSec: 3.8,
    enemyDeck: ["swordsman"],
    enemySkills: [],
    previewUnits: ["swordsman"],
    waveTriggers: [
      { hpThreshold: 0.5, bannerText: "⚔️ SKIRMISHERS CHARGING!", units: ["swordsman", "swordsman"] },
    ],
    firstClearGold: 260,
    firstClearStones: 3,
    repeatGold: 120,
    repeatStones: 1,
  },
  {
    stage: 2,
    code: "1-2",
    act: 1,
    name: "Volley Line",
    subtitle: "Enemy Archers & Spearmen hold ground — upgrade Bow Power!",
    arena: "classic",
    difficulty: "Normal",
    mapPos: { xPct: 14.5, yPct: 76 },
    enemyCastleHp: 1100,
    enemyCastleTier: 1,
    enemyCastleArmorLv: 1,
    enemyUnitLevel: 2,
    enemyTechTier: 1,
    aiManaRegenMult: 0.8,
    aiBowPower: 1,
    aiBowEnabled: true,
    aiSkillCooldown: 0,
    aiIntervalSec: 3.4,
    enemyDeck: ["swordsman", "spearman", "archer"],
    enemySkills: [],
    previewUnits: ["spearman", "archer", "swordsman"],
    waveTriggers: [
      { hpThreshold: 0.55, bannerText: "🏹 ARCHER VOLLEY LINE!", units: ["spearman", "archer", "archer"] },
    ],
    firstClearGold: 320,
    firstClearStones: 3,
    repeatGold: 145,
    repeatStones: 1,
  },
  {
    stage: 3,
    code: "1-3",
    act: 1,
    name: "Shield & Steel",
    subtitle: "Heavy Bronze Tanks shield ranged backlines",
    arena: "classic",
    difficulty: "Normal",
    mapPos: { xPct: 16.5, yPct: 58 },
    enemyCastleHp: 1380,
    enemyCastleTier: 1,
    enemyCastleArmorLv: 2,
    enemyUnitLevel: 3,
    enemyTechTier: 1,
    aiManaRegenMult: 0.88,
    aiBowPower: 2,
    aiBowEnabled: true,
    aiSkillCooldown: 0,
    aiIntervalSec: 3.1,
    enemyHero: "classic_hero",
    enemyDeck: ["swordsman", "spearman", "archer", "shield_guard"],
    enemySkills: [],
    previewUnits: ["shield_guard", "archer", "spearman"],
    waveTriggers: [
      { hpThreshold: 0.65, bannerText: "🛡️ HEAVY WALL ADVANCING!", units: ["shield_guard", "archer", "archer"] },
      { hpThreshold: 0.3, bannerText: "⚔️ FINAL STAND!", units: ["shield_guard", "swordsman", "spearman"] },
    ],
    firstClearGold: 390,
    firstClearStones: 4,
    repeatGold: 175,
    repeatStones: 1,
  },
  {
    stage: 4,
    code: "1-4",
    act: 1,
    name: "Skies of Ink",
    subtitle: "First heavy Air Wave — bring Anti-Air & Auto-Bow!",
    arena: "classic",
    difficulty: "Hard",
    mapPos: { xPct: 14.0, yPct: 38 },
    enemyCastleHp: 1620,
    enemyCastleTier: 1,
    enemyCastleArmorLv: 2,
    enemyUnitLevel: 4,
    enemyTechTier: 1,
    aiManaRegenMult: 0.94,
    aiBowPower: 3,
    aiBowEnabled: true,
    aiSkillCooldown: 0,
    aiIntervalSec: 2.9,
    enemyHero: "classic_hero",
    enemyDeck: ["swordsman", "archer", "angel", "aircraft"],
    enemySkills: [],
    previewUnits: ["angel", "aircraft", "archer"],
    waveTriggers: [
      { hpThreshold: 0.72, bannerText: "🦅 AIR RAID INCOMING!", units: ["angel", "angel"] },
      { hpThreshold: 0.38, bannerText: "✈️ SKY FLEET DEPLOYED!", units: ["aircraft", "angel", "archer"] },
    ],
    firstClearGold: 460,
    firstClearStones: 4,
    repeatGold: 205,
    repeatStones: 1,
  },
  {
    stage: 5,
    code: "1-5",
    act: 1,
    name: "Shadow Rush",
    subtitle: "Blazing-fast Assassins punish greedy Mana upgrades",
    arena: "classic",
    difficulty: "Hard",
    mapPos: { xPct: 21.5, yPct: 33 },
    enemyCastleHp: 1900,
    enemyCastleTier: 2,
    enemyCastleArmorLv: 2,
    enemyUnitLevel: 5,
    enemyTechTier: 1,
    aiManaRegenMult: 1.0,
    aiBowPower: 4,
    aiBowEnabled: true,
    aiSkillCooldown: 24,
    aiIntervalSec: 2.55,
    enemyHero: "aztec_jaguar",
    enemyDeck: ["swordsman", "assassin", "archer", "bomber"],
    enemySkills: ["war_drums"],
    previewUnits: ["assassin", "bomber", "swordsman"],
    waveTriggers: [
      { hpThreshold: 0.75, bannerText: "⚡ SHADOW ASSASSIN AMBUSH!", units: ["assassin", "assassin", "assassin"] },
      { hpThreshold: 0.35, bannerText: "💣 SAPPER BLITZ!", units: ["assassin", "bomber", "bomber"] },
    ],
    firstClearGold: 540,
    firstClearStones: 5,
    repeatGold: 240,
    repeatStones: 1,
  },
  {
    stage: 6,
    code: "1-6",
    act: 1,
    name: "The Iron Paladin",
    subtitle: "Act I Boss — Giant Benin-Iron Juggernaut leads the stone keep",
    arena: "classic",
    difficulty: "BOSS",
    mapPos: { xPct: 26.5, yPct: 52 },
    enemyCastleHp: 2450,
    enemyCastleTier: 2,
    enemyCastleArmorLv: 3,
    enemyUnitLevel: 6,
    enemyTechTier: 2,
    aiManaRegenMult: 1.08,
    aiBowPower: 5,
    aiBowEnabled: true,
    aiSkillCooldown: 22,
    aiIntervalSec: 2.45,
    enemyHero: "classic_hero",
    enemyDeck: ["swordsman", "spearman", "archer", "shield_guard", "angel"],
    enemySkills: ["war_drums", "castle_repair"],
    previewUnits: ["shield_guard", "angel", "archer"],
    waveTriggers: [
      { hpThreshold: 0.78, bannerText: "⚠️ BOSS APPROACHING: THE IRON PALADIN!", units: ["archer", "spearman"], spawnBoss: true },
      { hpThreshold: 0.4, bannerText: "🛡️ PALADIN REINFORCEMENTS!", units: ["shield_guard", "archer", "angel"] },
    ],
    boss: {
      name: "The Iron Paladin",
      title: "Giant Benin-Iron Juggernaut",
      baseUnitId: "shield_guard",
      scale: 1.72,
      hpMultiplier: 4.0,
      atkMultiplier: 1.75,
      kbResist: 0.96,
      auraColor: "#f59e0b",
    },
    firstClearGold: 850,
    firstClearStones: 8,
    repeatGold: 340,
    repeatStones: 2,
  },

  // =========================================================================
  // ACT II: SAVANNA OF GREAT ZIMBABWE & TIMBUKTU (Stages 2-1 to 2-6)
  // =========================================================================
  {
    stage: 7,
    code: "2-1",
    act: 2,
    name: "Impi Phalanx",
    subtitle: "Dense Zulu Impi Shield-Walls demand AoE & splash fire",
    arena: "african",
    difficulty: "Hard",
    mapPos: { xPct: 34.5, yPct: 56 },
    enemyCastleHp: 2750,
    enemyCastleTier: 2,
    enemyCastleArmorLv: 3,
    enemyUnitLevel: 7,
    enemyTechTier: 2,
    aiManaRegenMult: 1.12,
    aiBowPower: 6,
    aiBowEnabled: true,
    aiSkillCooldown: 22,
    aiIntervalSec: 2.35,
    enemyHero: "zulu_lion",
    enemyDeck: ["impi_wall", "spearman", "archer", "drummer"],
    enemySkills: ["war_drums"],
    previewUnits: ["impi_wall", "spearman", "drummer"],
    waveTriggers: [
      { hpThreshold: 0.7, bannerText: "🛡️ IMPI BULL-HORN PHALANX!", units: ["impi_wall", "impi_wall", "spearman", "drummer"] },
      { hpThreshold: 0.32, bannerText: "🥁 ROYAL ZULU CHARGE!", units: ["impi_wall", "impi_wall", "archer", "drummer"] },
    ],
    firstClearGold: 680,
    firstClearStones: 5,
    repeatGold: 290,
    repeatStones: 2,
  },
  {
    stage: 8,
    code: "2-2",
    act: 2,
    name: "Desert Chariots",
    subtitle: "High-speed Nubian Flame-Chariot raids beneath Meroë pyramids",
    arena: "meroe",
    difficulty: "Hard",
    mapPos: { xPct: 40.5, yPct: 31 },
    enemyCastleHp: 3100,
    enemyCastleTier: 2,
    enemyCastleArmorLv: 4,
    enemyUnitLevel: 8,
    enemyTechTier: 2,
    aiManaRegenMult: 1.16,
    aiBowPower: 7,
    aiBowEnabled: true,
    aiSkillCooldown: 20,
    aiIntervalSec: 2.25,
    enemyHero: "obsidian_gunner",
    enemyDeck: ["flame_chariot", "archer", "gunner", "impi_wall"],
    enemySkills: ["war_drums"],
    previewUnits: ["flame_chariot", "gunner", "impi_wall"],
    waveTriggers: [
      { hpThreshold: 0.72, bannerText: "🔥 FLAME-CHARIOT RAID!", units: ["flame_chariot", "flame_chariot"] },
      { hpThreshold: 0.35, bannerText: "🔥 SCORCHED SAVANNA CHARGE!", units: ["flame_chariot", "flame_chariot", "gunner"] },
    ],
    firstClearGold: 760,
    firstClearStones: 6,
    repeatGold: 325,
    repeatStones: 2,
  },
  {
    stage: 9,
    code: "2-3",
    act: 2,
    name: "Thunder of the Griot",
    subtitle: "Yoruba Thunder-Shamans & Griot Wizards chain stun lightning",
    arena: "meroe",
    difficulty: "Hard",
    mapPos: { xPct: 48.0, yPct: 44 },
    enemyCastleHp: 3450,
    enemyCastleTier: 2,
    enemyCastleArmorLv: 4,
    enemyUnitLevel: 9,
    enemyTechTier: 2,
    aiManaRegenMult: 1.2,
    aiBowPower: 8,
    aiBowEnabled: true,
    aiSkillCooldown: 19,
    aiIntervalSec: 2.2,
    enemyHero: "mali_sage",
    enemyDeck: ["impi_wall", "thunder_shaman", "wizard", "drummer"],
    enemySkills: ["thunderstorm"],
    previewUnits: ["thunder_shaman", "wizard", "drummer"],
    waveTriggers: [
      { hpThreshold: 0.7, bannerText: "⚡ SHANGO STORM-CALLERS!", units: ["impi_wall", "thunder_shaman", "wizard"] },
      { hpThreshold: 0.32, bannerText: "⚡ CHAIN LIGHTNING SURGE!", units: ["thunder_shaman", "thunder_shaman", "wizard"] },
    ],
    firstClearGold: 840,
    firstClearStones: 6,
    repeatGold: 360,
    repeatStones: 2,
  },
  {
    stage: 10,
    code: "2-4",
    act: 2,
    name: "Ivory Stampede",
    subtitle: "Malian War-Rhino Riders smash & trample frontlines",
    arena: "african",
    difficulty: "Elite",
    mapPos: { xPct: 45.5, yPct: 64 },
    enemyCastleHp: 3900,
    enemyCastleTier: 2,
    enemyCastleArmorLv: 5,
    enemyUnitLevel: 10,
    enemyTechTier: 2,
    aiManaRegenMult: 1.25,
    aiBowPower: 9,
    aiBowEnabled: true,
    aiSkillCooldown: 19,
    aiIntervalSec: 2.15,
    enemyHero: "zulu_lion",
    enemyDeck: ["war_rhino", "impi_wall", "flame_chariot", "drummer"],
    enemySkills: ["war_drums", "thunderstorm"],
    previewUnits: ["war_rhino", "flame_chariot", "impi_wall"],
    waveTriggers: [
      { hpThreshold: 0.74, bannerText: "🦏 STAMPEDE INCOMING!", units: ["war_rhino", "drummer", "impi_wall"] },
      { hpThreshold: 0.35, bannerText: "🦏 DOUBLE RHINO BREAKTHROUGH!", units: ["war_rhino", "war_rhino", "flame_chariot"] },
    ],
    firstClearGold: 940,
    firstClearStones: 7,
    repeatGold: 400,
    repeatStones: 2,
  },
  {
    stage: 11,
    code: "2-5",
    act: 2,
    name: "Bronze Citadel Siege",
    subtitle: "Great Walls of Benin monsoon fortress with air cover & Fire Arrows",
    arena: "benin",
    difficulty: "Elite",
    mapPos: { xPct: 51.5, yPct: 78 },
    enemyCastleHp: 4350,
    enemyCastleTier: 3,
    enemyCastleArmorLv: 5,
    enemyUnitLevel: 11,
    enemyTechTier: 2,
    aiManaRegenMult: 1.3,
    aiBowPower: 10,
    aiBowEnabled: true,
    aiSkillCooldown: 18,
    aiIntervalSec: 2.05,
    enemyHero: "mansa_guard",
    enemyDeck: ["shield_guard", "gunner", "thunder_shaman", "war_rhino", "aircraft"],
    enemySkills: ["thunderstorm", "castle_repair"],
    previewUnits: ["shield_guard", "aircraft", "thunder_shaman"],
    waveTriggers: [
      { hpThreshold: 0.72, bannerText: "✈️ CITADEL AIR SUPERIORITY!", units: ["aircraft", "shield_guard", "gunner"] },
      { hpThreshold: 0.35, bannerText: "⚔️ BRONZE LEGION COUNTERATTACK!", units: ["war_rhino", "thunder_shaman", "aircraft"] },
    ],
    firstClearGold: 1050,
    firstClearStones: 8,
    repeatGold: 440,
    repeatStones: 2,
  },
  {
    stage: 12,
    code: "2-6",
    act: 2,
    name: "Golden Colossus of Mali",
    subtitle: "Act II Boss — Colossal Golden Golem summoning Impi escorts & shockwaves",
    arena: "benin",
    difficulty: "BOSS",
    mapPos: { xPct: 57.5, yPct: 71 },
    enemyCastleHp: 5200,
    enemyCastleTier: 3,
    enemyCastleArmorLv: 6,
    enemyUnitLevel: 12,
    enemyTechTier: 2,
    aiManaRegenMult: 1.35,
    aiBowPower: 11,
    aiBowEnabled: true,
    aiSkillCooldown: 17,
    aiIntervalSec: 2.0,
    enemyHero: "mansa_guard",
    enemyDeck: ["impi_wall", "flame_chariot", "thunder_shaman", "war_rhino", "aircraft"],
    enemySkills: ["war_drums", "thunderstorm", "castle_repair"],
    previewUnits: ["golem", "impi_wall", "war_rhino"],
    waveTriggers: [
      { hpThreshold: 0.8, bannerText: "⚠️ BOSS APPROACHING: GOLDEN COLOSSUS OF MALI!", units: ["impi_wall", "thunder_shaman"], spawnBoss: true },
      { hpThreshold: 0.42, bannerText: "👑 GOLDEN GUARD VANGUARD!", units: ["war_rhino", "flame_chariot", "aircraft"] },
    ],
    boss: {
      name: "Golden Colossus of Mali",
      title: "Gilded Monolith & Impi Summoner",
      baseUnitId: "golem",
      scale: 1.75,
      hpMultiplier: 3.6,
      atkMultiplier: 1.65,
      kbResist: 0.98,
      auraColor: "#facc15",
      periodicSummon: {
        unitId: "impi_wall",
        count: 2,
        intervalSec: 11,
        shockwaveDmg: 110,
      },
    },
    firstClearGold: 1550,
    firstClearStones: 12,
    repeatGold: 580,
    repeatStones: 3,
  },

  // =========================================================================
  // ACT III: TENOCHTITLAN SUN-STEPPE (Stages 3-1 to 3-6)
  // =========================================================================
  {
    stage: 13,
    code: "3-1",
    act: 3,
    name: "Venom Canopy",
    subtitle: "Stacking Aztec Blowgun Poisoners across Emerald Chinampa Gardens",
    arena: "chinampa",
    difficulty: "Elite",
    mapPos: { xPct: 66.5, yPct: 78 },
    enemyCastleHp: 5600,
    enemyCastleTier: 3,
    enemyCastleArmorLv: 6,
    enemyUnitLevel: 13,
    enemyTechTier: 3,
    aiManaRegenMult: 1.4,
    aiBowPower: 12,
    aiBowEnabled: true,
    aiSkillCooldown: 17,
    aiIntervalSec: 1.95,
    enemyHero: "aztec_jaguar",
    enemyDeck: ["blowgunner", "golem", "swordsman", "assassin"],
    enemySkills: ["solar_meteor"],
    previewUnits: ["blowgunner", "golem", "assassin"],
    waveTriggers: [
      { hpThreshold: 0.72, bannerText: "☠️ VENOM DART VOLLEY!", units: ["golem", "blowgunner", "blowgunner", "blowgunner"] },
      { hpThreshold: 0.35, bannerText: "🪨 OLMEC JADE COLOSSI!", units: ["golem", "blowgunner", "assassin", "assassin"] },
    ],
    firstClearGold: 1250,
    firstClearStones: 8,
    repeatGold: 520,
    repeatStones: 3,
  },
  {
    stage: 14,
    code: "3-2",
    act: 3,
    name: "Eagle Dive",
    subtitle: "Aggressive Cuāuhtli Eagle Sky-Dancer swarms & Jaguar Runners",
    arena: "chinampa",
    difficulty: "Elite",
    mapPos: { xPct: 72.5, yPct: 62 },
    enemyCastleHp: 6100,
    enemyCastleTier: 3,
    enemyCastleArmorLv: 7,
    enemyUnitLevel: 14,
    enemyTechTier: 3,
    aiManaRegenMult: 1.45,
    aiBowPower: 13,
    aiBowEnabled: true,
    aiSkillCooldown: 16,
    aiIntervalSec: 1.9,
    enemyHero: "aztec_jaguar",
    enemyDeck: ["eagle_dancer", "assassin", "angel", "blowgunner"],
    enemySkills: ["war_drums", "solar_meteor"],
    previewUnits: ["eagle_dancer", "assassin", "angel"],
    waveTriggers: [
      { hpThreshold: 0.74, bannerText: "🦅 EAGLE SKY-DANCER SWARM!", units: ["eagle_dancer", "eagle_dancer", "eagle_dancer"] },
      { hpThreshold: 0.36, bannerText: "🦅 FEATHERED SKY ASSAULT!", units: ["eagle_dancer", "eagle_dancer", "angel", "assassin"] },
    ],
    firstClearGold: 1400,
    firstClearStones: 9,
    repeatGold: 580,
    repeatStones: 3,
  },
  {
    stage: 15,
    code: "3-3",
    act: 3,
    name: "Obsidian Fury",
    subtitle: "Lifesteal Obsidian Berserkers paired with Solar-Obsidian Gunners",
    arena: "aztec",
    difficulty: "Elite",
    mapPos: { xPct: 73.5, yPct: 30 },
    enemyCastleHp: 6700,
    enemyCastleTier: 3,
    enemyCastleArmorLv: 7,
    enemyUnitLevel: 15,
    enemyTechTier: 3,
    aiManaRegenMult: 1.5,
    aiBowPower: 14,
    aiBowEnabled: true,
    aiSkillCooldown: 16,
    aiIntervalSec: 1.85,
    enemyHero: "obsidian_gunner",
    enemyDeck: ["berserker", "gunner", "bomber", "golem"],
    enemySkills: ["war_drums", "solar_meteor"],
    previewUnits: ["berserker", "gunner", "bomber"],
    waveTriggers: [
      { hpThreshold: 0.72, bannerText: "🩸 BERSERKER BLOOD FRENZY!", units: ["berserker", "berserker", "gunner", "gunner"] },
      { hpThreshold: 0.35, bannerText: "💥 OBSIDIAN OVERLOAD!", units: ["golem", "berserker", "berserker", "bomber"] },
    ],
    firstClearGold: 1580,
    firstClearStones: 10,
    repeatGold: 640,
    repeatStones: 3,
  },
  {
    stage: 16,
    code: "3-4",
    act: 3,
    name: "Storm of Tlaloc",
    subtitle: "Enemy AI aggressively rains Thunderstorms & Solar Meteors!",
    arena: "aztec",
    difficulty: "Elite",
    mapPos: { xPct: 82.0, yPct: 53 },
    enemyCastleHp: 7300,
    enemyCastleTier: 3,
    enemyCastleArmorLv: 8,
    enemyUnitLevel: 16,
    enemyTechTier: 3,
    aiManaRegenMult: 1.55,
    aiBowPower: 15,
    aiBowEnabled: true,
    aiSkillCooldown: 12,
    aiIntervalSec: 1.8,
    enemyHero: "tlaloc_rain",
    enemyDeck: ["thunder_shaman", "wizard", "eagle_dancer", "golem", "blowgunner"],
    enemySkills: ["thunderstorm", "solar_meteor"],
    previewUnits: ["wizard", "thunder_shaman", "eagle_dancer"],
    waveTriggers: [
      { hpThreshold: 0.75, bannerText: "⛈️ MONSOON OF TLALOC!", units: ["golem", "thunder_shaman", "wizard"] },
      { hpThreshold: 0.4, bannerText: "☄️ SKY-WRATH BARRAGE!", units: ["eagle_dancer", "eagle_dancer", "wizard", "thunder_shaman"] },
    ],
    firstClearGold: 1780,
    firstClearStones: 11,
    repeatGold: 720,
    repeatStones: 4,
  },
  {
    stage: 17,
    code: "3-5",
    act: 3,
    name: "Twin-Shrine Vanguard",
    subtitle: "Tech-3 Aztec & Ancient African elite legions in the Obsidian Caldera",
    arena: "caldera",
    difficulty: "Elite",
    mapPos: { xPct: 90.0, yPct: 75 },
    enemyCastleHp: 8100,
    enemyCastleTier: 3,
    enemyCastleArmorLv: 8,
    enemyUnitLevel: 17,
    enemyTechTier: 3,
    aiManaRegenMult: 1.62,
    aiBowPower: 16,
    aiBowEnabled: true,
    aiSkillCooldown: 13,
    aiIntervalSec: 1.72,
    enemyHero: "mansa_guard",
    enemyDeck: ["war_rhino", "berserker", "flame_chariot", "thunder_shaman", "eagle_dancer", "aircraft"],
    enemySkills: ["solar_meteor", "thunderstorm", "war_drums"],
    previewUnits: ["war_rhino", "berserker", "flame_chariot"],
    waveTriggers: [
      { hpThreshold: 0.75, bannerText: "⚔️ TWIN-REALM ELITE VANGUARD!", units: ["war_rhino", "berserker", "flame_chariot"] },
      { hpThreshold: 0.45, bannerText: "🦅 SKY & SAVANNA CONVERGENCE!", units: ["aircraft", "eagle_dancer", "thunder_shaman"] },
      { hpThreshold: 0.22, bannerText: "🔥 LAST IMPERIAL GUARD!", units: ["war_rhino", "berserker", "berserker", "aircraft"] },
    ],
    firstClearGold: 2050,
    firstClearStones: 13,
    repeatGold: 820,
    repeatStones: 4,
  },
  {
    stage: 18,
    code: "3-6",
    act: 3,
    name: "Quetzalcoatl Solar Sovereign",
    subtitle: "FINAL BOSS — Giant Quetzal Sun-Dragon in the Obsidian Solar Caldera",
    arena: "caldera",
    difficulty: "BOSS",
    mapPos: { xPct: 93.8, yPct: 31 },
    enemyCastleHp: 9600,
    enemyCastleTier: 3,
    enemyCastleArmorLv: 9,
    enemyUnitLevel: 18,
    enemyTechTier: 3,
    aiManaRegenMult: 1.7,
    aiBowPower: 17,
    aiBowEnabled: true,
    aiSkillCooldown: 12,
    aiIntervalSec: 1.65,
    enemyHero: "tlaloc_rain",
    enemyDeck: ["golem", "berserker", "eagle_dancer", "blowgunner", "thunder_shaman", "sun_dragon"],
    enemySkills: ["solar_meteor", "thunderstorm", "war_drums"],
    previewUnits: ["sun_dragon", "golem", "berserker"],
    waveTriggers: [
      { hpThreshold: 0.82, bannerText: "🔥 FINAL BOSS: QUETZALCOATL SOLAR SOVEREIGN!", units: ["golem", "berserker", "eagle_dancer"], spawnBoss: true },
      { hpThreshold: 0.48, bannerText: "☄️ SUN-TEMPLE ELITE ESCORT!", units: ["war_rhino", "berserker", "thunder_shaman", "eagle_dancer"] },
      { hpThreshold: 0.22, bannerText: "🐉 DAWN OF THE FIFTH SUN!", units: ["golem", "berserker", "sun_dragon"] },
    ],
    boss: {
      name: "Quetzalcoatl Solar Sovereign",
      title: "Giant Feathered Sun-Dragon",
      baseUnitId: "sun_dragon",
      scale: 1.78,
      hpMultiplier: 3.4,
      atkMultiplier: 1.6,
      kbResist: 0.99,
      auraColor: "#ff5c28",
      periodicSummon: {
        unitId: "eagle_dancer",
        count: 2,
        intervalSec: 12,
        shockwaveDmg: 140,
      },
    },
    firstClearGold: 3600,
    firstClearStones: 25,
    repeatGold: 1250,
    repeatStones: 6,
  },
];

export function getCampaignStage(stageNum: number): CampaignStageConfig {
  return CAMPAIGN_STAGES_18.find((s) => s.stage === stageNum) ?? CAMPAIGN_STAGES_18[0];
}

export function buildStageEnemyLoadout(stage: CampaignStageConfig): PlayerLoadout {
  return {
    name: `${stage.code} ${stage.name}`,
    castleHpLv: Math.max(1, Math.round((stage.enemyCastleHp - 1200) / 320) + 1),
    castleArmorLv: stage.enemyCastleArmorLv,
    bowDamageLv: stage.aiBowPower,
    bowRangeLv: Math.min(10, Math.max(1, Math.ceil(stage.stage / 2))),
    bowRateLv: Math.min(10, Math.max(1, Math.ceil(stage.stage / 2))),
    maxEnergyLv: Math.min(10, Math.max(1, Math.ceil(stage.stage / 2))),
    energyRegenLv: Math.min(10, Math.max(1, Math.ceil(stage.stage / 2))),
    misc: {
      unitCooldownLevel: Math.min(10, Math.max(1, Math.ceil(stage.stage / 2))),
      goldBonusLevel: 1,
      baseMaxManaLevel: Math.min(15, Math.max(1, Math.ceil(stage.stage * 0.75))),
      baseManaRegenLevel: Math.min(15, Math.max(1, Math.ceil(stage.stage * 0.75))),
      manaBoosterEffLevel: Math.min(10, Math.max(1, Math.ceil(stage.stage / 2))),
      stoneDropLevel: 1,
    },
    autoBowInitial: stage.aiBowEnabled,
    deck: stage.enemyDeck.map((id) => ({
      id,
      level: stage.enemyUnitLevel,
      tech: stage.enemyTechTier,
    })),
    hero: {
      id: stage.enemyHero ?? "classic_hero",
      level: stage.enemyUnitLevel,
      skillLevel: Math.min(5, Math.max(1, Math.ceil(stage.stage / 4))),
      stats: {
        hp: Math.floor(stage.stage * 0.9),
        atk: Math.floor(stage.stage * 0.9),
        def: Math.floor(stage.stage * 0.5),
        spd: Math.floor(stage.stage * 0.4),
        skill: Math.floor(stage.stage * 0.7),
      },
    },
    skills: stage.enemySkills,
  };
}

export function computeStarsForCastleHp(remainingHp: number, maxHp: number): 1 | 2 | 3 {
  const ratio = remainingHp / Math.max(1, maxHp);
  if (ratio >= 0.8) return 3;
  if (ratio >= 0.4) return 2;
  return 1;
}

export function getActStarsEarned(act: 1 | 2 | 3, stageStars: Record<number, 1 | 2 | 3>): number {
  let total = 0;
  for (const st of CAMPAIGN_STAGES_18) {
    if (st.act === act) {
      total += stageStars[st.stage] || 0;
    }
  }
  return total;
}
