export type Side = "left" | "right";
export type Lane = "ground" | "air";
export type ArenaId = "classic" | "aztec" | "african" | "meroe" | "chinampa" | "benin" | "caldera";
export type PhysicalAttackStyle =
  | "cleave"
  | "pierce"
  | "shield_bash"
  | "ground_slam"
  | "flurry"
  | "trample_charge"
  | "aerial_dive"
  | "ranged";
export type GameMode = "campaign" | "quick" | "hero_raid" | "pvp_castle" | "pvp_hero";
export type FairnessMode = "balanced" | "unlocked";
export type CameraMode = "free" | "frontline" | "hero";
export type EmoteId = "laugh" | "drum" | "sweat" | "crown";
export type BowTierId = "single" | "double" | "triple" | "fire" | "frost" | "missile";

export type UnitId =
  | "swordsman"
  | "spearman"
  | "archer"
  | "shield_guard"
  | "assassin"
  | "gunner"
  | "wizard"
  | "golem"
  | "angel"
  | "aircraft"
  | "drummer"
  | "bomber"
  | "eagle_dancer"
  | "impi_wall"
  | "blowgunner"
  | "war_rhino"
  | "berserker"
  | "flame_chariot"
  | "thunder_shaman"
  | "sun_dragon";

export type HeroId =
  | "classic_hero"
  | "aztec_jaguar"
  | "zulu_lion"
  | "obsidian_gunner"
  | "mali_sage"
  | "mansa_guard"
  | "tlaloc_rain";

export type SkillId =
  | "solar_meteor"
  | "thunderstorm"
  | "mana_surge"
  | "war_drums"
  | "castle_repair";

export interface UnitDefinition {
  id: UnitId;
  names: [string, string, string]; // Tech 1, Tech 2, Tech 3
  cultureTag: string;
  role: string;
  attackStyle: PhysicalAttackStyle;
  tags: string[]; // GROUND, AIR, ANTI-AIR, TANK, AOE, POISON, etc.
  lane: Lane;
  manaCost: number;
  cooldown: number; // seconds
  baseHp: number;
  baseAtk: number;
  baseCrit: number; // 0..1
  attackRate: number; // attacks per second
  range: number; // world px
  speed: number; // world px/s
  targetAir: boolean;
  kbResist: number; // 0..1
  aoeRadius?: number;
  healPulse?: number;
  auraBuff?: boolean;
  suicideBomber?: boolean;
  frontalDr?: number; // extra damage reduction for phalanx walls
  poisonDps?: number; // stacking poison DoT
  lifesteal?: number; // fraction of damage healed
  frenzyLowHp?: boolean; // attacks faster as HP drops
  fireWhileMoving?: boolean; // shoots twin fire arrows while advancing
  chainTargets?: number; // chain lightning targets + stun
  solarBreath?: boolean; // sweeping solar breath AoE + burn
  projectileType?: "arrow" | "bullet" | "lightning" | "orb" | "poison_dart" | "fire_arrow" | "solar_breath";
  unlockCost: number; // 0 if unlocked initially
  spriteKey: string;
  accentColor: string;
  renderHeight: number;
}

export interface HeroStatsAllocation {
  hp: number;
  atk: number;
  def: number;
  spd: number;
  skill: number;
}

export interface HeroProgress {
  unlocked: boolean;
  level: number; // 1..20
  xp: number;
  unspentPoints: number;
  skillLevel: number; // 1..5
  stats: HeroStatsAllocation;
}

export interface HeroDefinition {
  id: HeroId;
  name: string;
  title: string;
  cultureTag: string;
  attackStyle: PhysicalAttackStyle;
  description: string;
  passiveName: string;
  passiveDesc: string;
  skillName: string;
  skillDesc: string;
  skillCooldown: number;
  baseHp: number;
  baseAtk: number;
  attackRate: number;
  range: number;
  speed: number;
  targetAir: boolean;
  unlockCost: number;
  spriteKey: string;
  accentColor: string;
  renderHeight: number;
}

export interface SkillDefinition {
  id: SkillId;
  name: string;
  description: string;
  manaCost: number;
  cooldown: number;
  color: string;
  icon: string;
}

export interface UnitProgress {
  unlocked: boolean;
  level: number; // 1..20
  tech: 1 | 2 | 3; // Evolves at Lv 5 and Lv 10 (+25% spike each)
}

export interface CastleProgress {
  hpLevel: number; // 1..15
  armorLevel: number; // 1..10 (Castle Damage Reduction)
  bowDamageLevel: number; // 1..20 (drives Evolving Bow Power Tiers)
  bowRangeLevel: number; // 1..10
  bowRateLevel: number; // 1..10
  maxEnergyLevel: number; // 1..10
  energyRegenLevel: number; // 1..10
}

export interface MiscUpgradesProgress {
  unitCooldownLevel: number; // 1..10
  goldBonusLevel: number; // 1..10
  baseMaxManaLevel: number; // 1..15
  baseManaRegenLevel: number; // 1..15
  manaBoosterEffLevel: number; // 1..10 (cheaper & stronger Mana Booster Lv 1-6)
  stoneDropLevel: number; // 1..5 (Enhancement Stone drop chance)
}

export interface PlayerProgress {
  version: number;
  playerName: string;
  gold: number;
  stones: number; // Enhancement Stones
  highestStage: number; // 1..18
  stageStars: Record<number, 1 | 2 | 3>;
  claimedFirstClears: number[];
  claimedActChests: (1 | 2 | 3)[];
  castle: CastleProgress;
  misc: MiscUpgradesProgress;
  units: Record<UnitId, UnitProgress>;
  equippedUnits: UnitId[]; // up to 6 active battle deck slots
  heroes: Record<HeroId, HeroProgress>;
  equippedHero: HeroId;
  equippedSkills: SkillId[]; // up to 3
  preferredArena: ArenaId;
  muted: boolean; // SFX muted
  musicMuted: boolean;
  sfxVolume: number; // 0..1 (default 0.8)
  musicVolume: number; // 0..1 (default 0.45)
  autoBowEnabled: boolean;
}

export interface ComputedUnitStats {
  id: UnitId;
  level: number;
  tech: 1 | 2 | 3;
  maxHp: number;
  atk: number;
  critChance: number;
  kbResist: number;
  speed: number;
  manaCost: number;
  cooldown: number;
}

export interface ComputedHeroStats {
  id: HeroId;
  level: number;
  skillLevel: number;
  maxHp: number;
  atk: number;
  defReduction: number; // 0..0.58
  speed: number;
  skillPower: number; // multiplier
  skillCooldown: number;
}

export interface PlayerLoadout {
  name: string;
  castleHpLv: number;
  castleArmorLv: number;
  bowDamageLv: number;
  bowRangeLv: number;
  bowRateLv: number;
  maxEnergyLv: number;
  energyRegenLv: number;
  misc: MiscUpgradesProgress;
  autoBowInitial?: boolean;
  deck: { id: UnitId; level: number; tech: 1 | 2 | 3 }[];
  hero: {
    id: HeroId;
    level: number;
    skillLevel: number;
    stats: HeroStatsAllocation;
  };
  skills: SkillId[];
}

export interface CampaignStage {
  stage: number;
  name: string;
  arena: ArenaId;
  enemyCastleLv: number;
  enemyUnitLv: number;
  enemyTech: 1 | 2 | 3;
  enemyHero: HeroId;
  enemyDeck: UnitId[];
  aiInterval: number;
  rewardGold: number;
  rewardStones: number;
}

export interface BattleEntity {
  uid: number;
  side: Side;
  kind: "unit" | "hero";
  unitId?: UnitId;
  heroId?: HeroId;
  level: number;
  tech: 1 | 2 | 3;
  lane: Lane;
  x: number;
  y: number;
  vx: number;
  hp: number;
  maxHp: number;
  atk: number;
  critChance: number;
  defReduction: number;
  range: number;
  speed: number;
  attackRate: number;
  attackCd: number;
  targetAir: boolean;
  kbResist: number;
  hitFlash: number;
  animTime: number;
  attackAnim: number; // 0..1 swing animation
  auraTimer: number;
  healTimer: number;
  hasteBuffTimer: number;
  burnTimer: number;
  burnDps: number;
  burnTickAcc: number;
  poisonStacks: number;
  poisonTimer: number;
  poisonDpsPerStack: number;
  poisonTickAcc: number;
  slowTimer: number;
  stunTimer: number;
  invulnTimer: number; // Golden Aegis invulnerability
  heroSkillCd: number;
  heroSkillLevel: number;
  spriteKey: string;
  renderHeight: number;
  accentColor: string;
  // Campaign Boss metadata
  isBoss?: boolean;
  bossName?: string;
  bossScale?: number;
  bossAuraColor?: string;
  bossAbilityTimer?: number;
  // Hero direct control & Twin-Stick / physical attack runtime state
  manualControl?: boolean;
  moveDir?: -1 | 0 | 1;
  moveX?: number;
  moveY?: number;
  aimAngle?: number;
  aimFiring?: boolean;
  dashCd?: number;
  dashTimer?: number;
  dashDirX?: number;
  dashDirY?: number;
  chargedFirstHit?: boolean;
  diveOffsetY?: number;
  facingDir?: -1 | 1;
}

export interface BattleProjectile {
  uid: number;
  side: Side;
  kind:
    | "bow_arrow"
    | "arrow"
    | "bullet"
    | "lightning"
    | "orb"
    | "meteor"
    | "fire_arrow"
    | "frost_arrow"
    | "solar_missile"
    | "poison_dart"
    | "solar_breath";
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  damage: number;
  aoeRadius: number;
  targetAir: boolean;
  pierce: number;
  color: string;
  life: number;
  hitIds: number[];
  fromCastleBow?: boolean;
  burnDps?: number;
  poisonDps?: number;
  slowDuration?: number;
  knockbackForce?: number;
  stunDuration?: number;
}

export interface BattleParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  kind:
    | "spark"
    | "ring"
    | "lightning_beam"
    | "smoke"
    | "heal"
    | "ember"
    | "frost"
    | "poison"
    | "slash_arc"
    | "pierce_line"
    | "shield_wave"
    | "dust_cloud"
    | "feather_burst";
  tx?: number;
  ty?: number;
  angle?: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface ActiveEmote {
  emote: EmoteId;
  timer: number;
}

export interface SideBattleState {
  side: Side;
  name: string;
  castleHp: number;
  castleMaxHp: number;
  castleArmorDr: number; // 0..0.45 damage reduction
  castleTier: 1 | 2 | 3;
  castleShieldTimer: number;
  bowDamage: number;
  bowRangeSpeed: number;
  bowFireDelay: number;
  bowFireCooldown: number;
  bowTier: BowTierId;
  bowMultiShot: number;
  bowEnergy: number;
  bowMaxEnergy: number;
  bowEnergyRegen: number;
  energyRegenPauseTimer: number;
  bowAimAngle: number;
  autoBowEnabled: boolean;
  autoBowCooling: boolean;
  manualOverrideTimer: number;
  mana: number;
  manaLevel: number; // 1..6 strictly monotonic during active match
  maxMana: number;
  manaRegen: number;
  manaBoosterCostMult: number;
  manaBoosterBonusMult: number;
  unitCooldownMult: number;
  goldBonusMult: number;
  unitCooldowns: Record<string, number>;
  skillCooldowns: Record<string, number>;
  heroRespawnCd: number;
  heroAlive: boolean;
  heroManualMode: boolean;
  hasteGlobalTimer: number;
  activeEmote: ActiveEmote | null;
  unitsSpawned: number;
  unitsKilled: number;
  arrowsLanded: number;
  damageDealt: number;
  killGoldEarned: number;
  loadout: PlayerLoadout;
}

export interface MatchSummaryStats {
  durationSec: number;
  leftSpawned: number;
  rightSpawned: number;
  leftKilled: number;
  rightKilled: number;
  leftArrowsLanded: number;
  rightArrowsLanded: number;
  leftDamage: number;
  rightDamage: number;
  leftCastleHp: number;
  leftCastleMaxHp: number;
  rightCastleHp: number;
  rightCastleMaxHp: number;
  leftKillGold: number;
  rightKillGold: number;
  suddenDeathTriggered: boolean;
}

// Compact snapshot sent over WebRTC at ~25Hz from Host to Guest
export interface CompactEntitySnap {
  u: number;
  s: 0 | 1;
  k: 0 | 1;
  id: string;
  lv: number;
  t: 1 | 2 | 3;
  ln: 0 | 1;
  x: number;
  y: number;
  hp: number;
  mhp: number;
  aa: number;
  hf: number;
  hs: number;
  sk: string;
  rh: number;
  ac: string;
  hb: number;
  st: number; // bitmask: 1=burn, 2=slow, 4=stun, 8=poison, 16=invuln, 32=dash
  aim?: number; // hero aim angle
  af?: 0 | 1; // hero firing
  dc?: number; // hero dash cd
  dy?: number; // aerial dive offset Y
}

export interface CompactProjectileSnap {
  u: number;
  s: 0 | 1;
  k: BattleProjectile["kind"];
  x: number;
  y: number;
  vx: number;
  vy: number;
  c: string;
}

export interface CompactSideSnap {
  hp: number;
  mhp: number;
  ct: 1 | 2 | 3;
  cs: number;
  be: number;
  bme: number;
  ba: number;
  bt: BowTierId;
  ab: boolean;
  abc: boolean;
  mn: number;
  ml: number;
  mm: number;
  mr: number;
  mbc: number; // mana booster cost multiplier
  uc: Record<string, number>;
  sc: Record<string, number>;
  hr: number;
  ha: boolean;
  hm: boolean;
  hg: number;
  em: EmoteId | null;
  emt: number;
}

export interface CompactBattleSnapshot {
  tick: number;
  time: number;
  suddenDeath: boolean;
  winner: Side | null;
  left: CompactSideSnap;
  right: CompactSideSnap;
  entities: CompactEntitySnap[];
  projectiles: CompactProjectileSnap[];
  events: {
    t: "hit" | "aoe" | "bolt" | "heal" | "bow" | "skill" | "death" | "shake" | "sudden_death" | "emote" | "physical";
    x: number;
    y: number;
    tx?: number;
    ty?: number;
    c?: string;
    v?: string;
  }[];
}

// WebRTC PeerJS Messages
export type ClientMessage =
  | { type: "HELLO"; name: string; loadout: PlayerLoadout }
  | { type: "READY"; ready: boolean; loadout: PlayerLoadout }
  | { type: "CMD_SPAWN"; unitId: UnitId }
  | { type: "CMD_UPGRADE_MANA" }
  | { type: "CMD_FIRE_BOW"; angle: number; power: number; manual?: boolean }
  | { type: "SET_AUTO_BOW"; enabled: boolean }
  | { type: "CMD_CAST_SKILL"; skillId: SkillId }
  | { type: "CMD_SUMMON_HERO" }
  | { type: "CMD_HERO_INPUT"; moveDir: -1 | 0 | 1; attack: boolean; skill: boolean; autoMode: boolean }
  | {
      type: "HERO_TWIN_STICK";
      moveX: number;
      moveY: number;
      aimAngle: number;
      firing: boolean;
      dash: boolean;
      skill: boolean;
      autoMode: boolean;
    }
  | { type: "SEND_EMOTE"; emote: EmoteId }
  | { type: "CMD_REMATCH" }
  | { type: "PING"; t: number };

export type HostMessage =
  | {
      type: "LOBBY_STATE";
      roomCode: string;
      arena: ArenaId;
      fairness: FairnessMode;
      mode: "pvp_castle" | "pvp_hero";
      hostName: string;
      hostLoadout: PlayerLoadout;
      guestName?: string;
      guestReady: boolean;
    }
  | {
      type: "MATCH_START";
      arena: ArenaId;
      fairness: FairnessMode;
      mode: "pvp_castle" | "pvp_hero";
      hostLoadout: PlayerLoadout;
      guestLoadout: PlayerLoadout;
    }
  | { type: "STATE_SNAPSHOT"; snap: CompactBattleSnapshot }
  | { type: "EMOTE"; side: Side; emote: EmoteId }
  | { type: "MATCH_OVER"; winner: Side; stats: MatchSummaryStats }
  | { type: "REMATCH_START" }
  | { type: "PONG"; t: number };
