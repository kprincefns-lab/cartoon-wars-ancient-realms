import { CampaignStageConfig } from "@/data/campaignStages";
import { CampaignAIDirector } from "@/engine/campaignAI";
import { CombatContext, DamageFxOptions, executePhysicalAttack, spawnPhysicalAttackVfx } from "@/engine/combat";
import { triggerHaptic } from "@/lib/device";
import { sfx } from "./audio";
import {
  AIR_Y,
  CASTLE_FRONT_OFFSET,
  computeCastleMetrics,
  computeHeroStats,
  computeMiscMetrics,
  computeUnitStats,
  getBowPowerTier,
  GROUND_Y,
  HEROES,
  LEFT_CASTLE_X,
  MANA_LEVELS,
  RIGHT_CASTLE_X,
  SKILLS,
  SUDDEN_DEATH_TIME_SEC,
  UNITS,
  WORLD_WIDTH,
} from "./data";
import {
  ArenaId,
  BattleEntity,
  BattleParticle,
  BattleProjectile,
  CompactBattleSnapshot,
  EmoteId,
  FloatingText,
  GameMode,
  MatchSummaryStats,
  PhysicalAttackStyle,
  PlayerLoadout,
  Side,
  SideBattleState,
  SkillId,
  UnitId,
} from "./types";

export interface EngineConfig {
  mode: GameMode;
  arena: ArenaId;
  leftLoadout: PlayerLoadout;
  rightLoadout: PlayerLoadout;
  aiEnabled: boolean;
  aiIntervalSec?: number;
  campaignStage?: CampaignStageConfig;
  isGuestMirror?: boolean;
}

const GRAVITY_BOW = 540;

export class BattleEngine {
  readonly mode: GameMode;
  readonly arena: ArenaId;
  readonly aiEnabled: boolean;
  readonly isGuestMirror: boolean;
  private aiIntervalSec: number;
  private aiSpawnTimer = 1.6;
  private aiSkillTimer = 9.0;
  private campaignDirector: CampaignAIDirector | null = null;

  tick = 0;
  time = 0;
  suddenDeath = false;
  winner: Side | null = null;
  nextUid = 1;
  cameraShake = 0;
  activeWarningBanner: { text: string; timer: number } | null = null;

  left: SideBattleState;
  right: SideBattleState;

  entities: BattleEntity[] = [];
  projectiles: BattleProjectile[] = [];
  particles: BattleParticle[] = [];
  floatingTexts: FloatingText[] = [];

  private pendingNetEvents: CompactBattleSnapshot["events"] = [];
  private interpTargets = new Map<number, { x: number; y: number }>();

  constructor(cfg: EngineConfig) {
    this.mode = cfg.mode;
    this.arena = cfg.arena;
    this.aiEnabled = cfg.aiEnabled;
    this.aiIntervalSec = cfg.aiIntervalSec ?? 2.5;
    this.isGuestMirror = Boolean(cfg.isGuestMirror);

    this.left = this.createSideState("left", cfg.leftLoadout);
    this.right = this.createSideState("right", cfg.rightLoadout);

    if (cfg.campaignStage && cfg.aiEnabled && !this.isGuestMirror) {
      this.campaignDirector = new CampaignAIDirector(cfg.campaignStage);
      this.campaignDirector.initEngineOverrides(this);
    }

    if ((this.mode === "hero_raid" || this.mode === "pvp_hero") && !this.isGuestMirror) {
      this.left.mana = 140;
      this.right.mana = 140;
      this.summonHero("left", true);
      this.summonHero("right", false);
      this.left.heroManualMode = true;
      if (this.mode === "pvp_hero") {
        this.right.heroManualMode = true;
      }
    }
  }

  private createSideState(side: Side, loadout: PlayerLoadout): SideBattleState {
    const cm = computeCastleMetrics(
      loadout.castleHpLv,
      loadout.bowDamageLv,
      loadout.bowRangeLv,
      loadout.bowRateLv,
      loadout.maxEnergyLv ?? 1,
      loadout.energyRegenLv ?? 1,
      loadout.castleArmorLv ?? 1
    );
    const misc = computeMiscMetrics(
      loadout.misc ?? {
        unitCooldownLevel: 1,
        goldBonusLevel: 1,
        baseMaxManaLevel: 1,
        baseManaRegenLevel: 1,
        manaBoosterEffLevel: 1,
        stoneDropLevel: 1,
      }
    );
    const isHeroMode = this.mode === "hero_raid" || this.mode === "pvp_hero";
    const maxHp = isHeroMode ? Math.round(cm.maxHp * 0.7) : cm.maxHp;
    const m0 = MANA_LEVELS[0];

    return {
      side,
      name: loadout.name,
      castleHp: maxHp,
      castleMaxHp: maxHp,
      castleArmorDr: cm.armorDr,
      castleTier: cm.tier,
      castleShieldTimer: 0,
      bowDamage: cm.bowDamage,
      bowRangeSpeed: cm.bowRangeSpeed,
      bowFireDelay: cm.bowFireDelay,
      bowFireCooldown: 0,
      bowTier: cm.bowTier.id,
      bowMultiShot: cm.bowMultiShot,
      bowEnergy: cm.bowMaxEnergy,
      bowMaxEnergy: cm.bowMaxEnergy,
      bowEnergyRegen: cm.bowEnergyRegen,
      energyRegenPauseTimer: 0,
      bowAimAngle: side === "left" ? -0.45 : Math.PI + 0.45,
      autoBowEnabled: loadout.autoBowInitial ?? true,
      autoBowCooling: false,
      manualOverrideTimer: 0,
      mana: 95,
      manaLevel: 1,
      maxMana: m0.maxMana + misc.baseMaxManaBonus,
      manaRegen: m0.regen + misc.baseManaRegenBonus,
      manaBoosterCostMult: misc.manaBoosterCostMult,
      manaBoosterBonusMult: misc.manaBoosterBonusMult,
      unitCooldownMult: misc.unitCooldownMult,
      goldBonusMult: misc.goldBonusMult,
      unitCooldowns: {},
      skillCooldowns: {},
      heroRespawnCd: 0,
      heroAlive: false,
      heroManualMode: false,
      hasteGlobalTimer: 0,
      activeEmote: null,
      unitsSpawned: 0,
      unitsKilled: 0,
      arrowsLanded: 0,
      damageDealt: 0,
      killGoldEarned: 0,
      loadout,
    };
  }

  getSide(side: Side): SideBattleState {
    return side === "left" ? this.left : this.right;
  }

  getEnemySide(side: Side): SideBattleState {
    return side === "left" ? this.right : this.left;
  }

  /**
   * Hard spawn-gate X boundary: no Hero or unit can ever walk, dash, or leap
   * behind either castle's spawn point (so newly spawned defenders ALWAYS spawn
   * behind/at their own gate facing incoming attackers, never past them!).
   */
  clampEntityX(side: Side, x: number): number {
    const leftSpawnX = LEFT_CASTLE_X + CASTLE_FRONT_OFFSET + 6;
    const rightSpawnX = RIGHT_CASTLE_X - CASTLE_FRONT_OFFSET - 6;
    const minX = side === "left" ? leftSpawnX : leftSpawnX + 24;
    const maxX = side === "left" ? rightSpawnX - 24 : rightSpawnX;
    return Math.max(minX, Math.min(maxX, x));
  }

  getManaUpgradeCost(side: Side): number {
    const st = this.getSide(side);
    if (st.manaLevel >= MANA_LEVELS.length) return 0;
    const baseCost = MANA_LEVELS[st.manaLevel - 1]?.upgradeCost ?? 0;
    return Math.max(25, Math.round(baseCost * (st.manaBoosterCostMult || 1)));
  }

  addShake(amount: number) {
    this.cameraShake = Math.min(14, Math.max(this.cameraShake, amount));
  }

  setAutoBow(side: Side, enabled: boolean) {
    const st = this.getSide(side);
    st.autoBowEnabled = enabled;
    if (!enabled) {
      st.autoBowCooling = false;
    }
  }

  notifyManualAim(side: Side) {
    const st = this.getSide(side);
    st.manualOverrideTimer = 1.5;
  }

  triggerEmote(side: Side, emote: EmoteId) {
    const st = this.getSide(side);
    st.activeEmote = { emote, timer: 3.2 };
    this.recordNetEvent({
      t: "emote",
      x: side === "left" ? LEFT_CASTLE_X : RIGHT_CASTLE_X,
      y: GROUND_Y - 220,
      v: `${side}:${emote}`,
    });
    sfx.playEmotePop();
  }

  forceSuddenDeath() {
    if (!this.suddenDeath) {
      this.activateSuddenDeath();
    }
  }

  showWarningBanner(text: string, durationSec = 3.8) {
    this.activeWarningBanner = { text, timer: durationSec };
  }

  triggerBossWaveNow() {
    this.campaignDirector?.triggerBossWaveNow(this);
  }

  triggerBossShockwave(boss: BattleEntity, damage: number, color: string) {
    this.spawnRing(boss.x, boss.y - 36, color, 195);
    this.pushText(boss.x, boss.y - boss.renderHeight - 16, "BOSS SHOCKWAVE!", color, 1.35);
    this.applyAoEDamage("right", boss.x, boss.y, 195, damage, true, -240, { stun: 0.4 });
    this.addShake(8);
    sfx.playExplosion();
  }

  getActiveBoss(): { name: string; hp: number; maxHp: number; color: string } | null {
    const b = this.entities.find((e) => e.isBoss && e.hp > 0);
    if (!b) return null;
    return {
      name: b.bossName || "BOSS",
      hp: Math.max(0, Math.ceil(b.hp)),
      maxHp: Math.max(1, Math.ceil(b.maxHp)),
      color: b.bossAuraColor || "#ff5c28",
    };
  }

  private activateSuddenDeath() {
    this.suddenDeath = true;
    this.addShake(9);
    this.pushText(WORLD_WIDTH * 0.5, 130, "SOLAR OVERDRIVE! 2x MANA!", "#ff5c28", 1.5);
    this.recordNetEvent({ t: "sudden_death", x: WORLD_WIDTH * 0.5, y: 130, c: "#ff5c28", v: "SOLAR OVERDRIVE!" });
    sfx.playSuddenDeath();
    sfx.playMusic("intense");
    triggerHaptic([25, 40, 25]);
  }

  // --- Commands ---

  spawnUnit(side: Side, unitId: UnitId): boolean {
    if (this.winner || this.isGuestMirror) return false;
    const st = this.getSide(side);
    const entry = st.loadout.deck.find((d) => d.id === unitId);
    if (!entry) return false;
    const def = UNITS[unitId];
    const stats = computeUnitStats(unitId, entry.level, entry.tech);
    if ((st.unitCooldowns[unitId] ?? 0) > 0) return false;
    if (st.mana < stats.manaCost) return false;

    st.mana = Math.max(0, st.mana - stats.manaCost);
    const sdMult = this.suddenDeath ? 0.75 : 1.0;
    st.unitCooldowns[unitId] = Math.max(0.45, stats.cooldown * st.unitCooldownMult * sdMult);
    st.unitsSpawned += 1;

    const spawnX = side === "left" ? LEFT_CASTLE_X + CASTLE_FRONT_OFFSET + 6 : RIGHT_CASTLE_X - CASTLE_FRONT_OFFSET - 6;
    const yJitter = def.lane === "ground" ? (Math.random() - 0.5) * 14 : (Math.random() - 0.5) * 28;
    const y = (def.lane === "ground" ? GROUND_Y : AIR_Y) + yJitter;

    const baseDr = (entry.tech === 3 ? 0.14 : entry.tech === 2 ? 0.07 : 0) + (def.frontalDr ?? 0);

    this.entities.push({
      uid: this.nextUid++,
      side,
      kind: "unit",
      unitId,
      level: entry.level,
      tech: entry.tech,
      lane: def.lane,
      x: spawnX,
      y,
      vx: 0,
      hp: stats.maxHp,
      maxHp: stats.maxHp,
      atk: stats.atk,
      critChance: stats.critChance,
      defReduction: Math.min(0.65, baseDr),
      range: def.range,
      speed: stats.speed,
      attackRate: def.attackRate * (entry.tech === 3 ? 1.12 : entry.tech === 2 ? 1.05 : 1),
      attackCd: 0.15,
      targetAir: def.targetAir,
      kbResist: stats.kbResist,
      hitFlash: 0,
      animTime: Math.random() * 6,
      attackAnim: 0,
      auraTimer: 0.6,
      healTimer: 2.2,
      hasteBuffTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      burnTickAcc: 0,
      poisonStacks: 0,
      poisonTimer: 0,
      poisonDpsPerStack: 0,
      poisonTickAcc: 0,
      slowTimer: 0,
      stunTimer: 0,
      invulnTimer: 0,
      heroSkillCd: 0,
      heroSkillLevel: 1,
      spriteKey: def.spriteKey,
      renderHeight: def.renderHeight,
      accentColor: def.accentColor,
    });

    if (side === "left") sfx.playSpawnPop();
    return true;
  }

  upgradeMana(side: Side): boolean {
    if (this.winner || this.isGuestMirror) return false;
    const st = this.getSide(side);
    if (st.manaLevel >= MANA_LEVELS.length) return false;
    const cost = this.getManaUpgradeCost(side);
    if (st.mana < cost) return false;

    st.mana = Math.max(0, st.mana - cost);
    // Hard invariant: manaLevel is strictly monotonic and clamped 1..6
    st.manaLevel = Math.min(MANA_LEVELS.length, Math.max(st.manaLevel + 1, 2));

    const next = MANA_LEVELS[st.manaLevel - 1];
    const misc = computeMiscMetrics(
      st.loadout.misc ?? {
        unitCooldownLevel: 1,
        goldBonusLevel: 1,
        baseMaxManaLevel: 1,
        baseManaRegenLevel: 1,
        manaBoosterEffLevel: 1,
        stoneDropLevel: 1,
      }
    );
    const effMult = st.manaBoosterBonusMult || 1;
    st.maxMana = Math.round(next.maxMana * effMult) + misc.baseMaxManaBonus;
    st.manaRegen = Number((next.regen * effMult + misc.baseManaRegenBonus).toFixed(1));

    const cx = side === "left" ? LEFT_CASTLE_X + 20 : RIGHT_CASTLE_X - 20;
    this.pushText(cx, GROUND_Y - 145, `MANA LV.${st.manaLevel}!`, "#4dd2ff", 1.25);
    this.spawnRing(cx, GROUND_Y - 120, "#4dd2ff", 58);
    this.recordNetEvent({ t: "skill", x: cx, y: GROUND_Y - 120, c: "#4dd2ff", v: `MANA LV.${st.manaLevel}!` });
    sfx.playManaChime();
    return true;
  }

  fireCastleBow(side: Side, angle: number, power = 1, isManual = true): boolean {
    if (this.winner || this.isGuestMirror) return false;
    const st = this.getSide(side);
    const tierInfo = getBowPowerTier(st.loadout.bowDamageLv);
    if (st.bowFireCooldown > 0) return false;
    if (st.bowEnergy < tierInfo.energyCost) return false;

    st.bowEnergy = Math.max(0, st.bowEnergy - tierInfo.energyCost);
    st.bowFireCooldown = st.bowFireDelay;
    st.energyRegenPauseTimer = Math.max(0.45, st.bowFireDelay * 0.92);
    st.bowAimAngle = angle;

    if (isManual) {
      st.manualOverrideTimer = 1.5;
    }

    const clampedPower = Math.max(0.45, Math.min(1.15, power));
    const turretX = side === "left" ? LEFT_CASTLE_X + 34 : RIGHT_CASTLE_X - 34;
    const turretY = GROUND_Y - 146;
    const baseSpeed = st.bowRangeSpeed * clampedPower;

    const shots = tierInfo.shots;
    const projKind: BattleProjectile["kind"] =
      tierInfo.id === "missile"
        ? "solar_missile"
        : tierInfo.id === "frost"
        ? "frost_arrow"
        : tierInfo.id === "fire"
        ? "fire_arrow"
        : "bow_arrow";

    for (let i = 0; i < shots; i++) {
      const spread = shots === 1 ? 0 : (i - (shots - 1) / 2) * (tierInfo.id === "missile" ? 0.08 : 0.055);
      const a = angle + spread;
      const dmgMult = tierInfo.id === "missile" ? 1.25 : shots === 3 ? 0.78 : shots === 2 ? 0.88 : 1.0;

      this.projectiles.push({
        uid: this.nextUid++,
        side,
        kind: projKind,
        x: turretX,
        y: turretY,
        vx: Math.cos(a) * baseSpeed,
        vy: Math.sin(a) * baseSpeed,
        gravity: tierInfo.id === "missile" ? 410 : GRAVITY_BOW,
        damage: Math.round(st.bowDamage * dmgMult),
        aoeRadius: tierInfo.id === "missile" ? 95 : tierInfo.id === "fire" ? 36 : 0,
        targetAir: true,
        pierce: tierInfo.id === "missile" ? 1 : st.loadout.bowDamageLv >= 10 ? 2 : 1,
        color: tierInfo.color,
        life: 3.4,
        hitIds: [],
        fromCastleBow: true,
        burnDps: tierInfo.id === "fire" ? Math.round(st.bowDamage * 0.24) : 0,
        slowDuration: tierInfo.id === "frost" ? 3.4 : 0,
        knockbackForce: tierInfo.id === "missile" ? 235 : 75 + st.loadout.bowDamageLv * 5,
        stunDuration: tierInfo.id === "missile" ? 0.45 : 0,
      });
    }

    this.recordNetEvent({ t: "bow", x: turretX, y: turretY });
    sfx.playBowTier(tierInfo.id);
    return true;
  }

  summonHero(side: Side, manualMode?: boolean): boolean {
    if (this.winner || this.isGuestMirror) return false;
    const st = this.getSide(side);
    if (st.heroAlive || st.heroRespawnCd > 0) return false;
    const hLoad = st.loadout.hero;
    const def = HEROES[hLoad.id];
    const skillLv = hLoad.skillLevel ?? 1;
    const stats = computeHeroStats(hLoad.id, hLoad.level, hLoad.stats, skillLv);

    const spawnX = side === "left" ? LEFT_CASTLE_X + CASTLE_FRONT_OFFSET + 36 : RIGHT_CASTLE_X - CASTLE_FRONT_OFFSET - 36;
    const isManual = manualMode ?? st.heroManualMode;
    st.heroAlive = true;
    st.heroManualMode = isManual;

    this.entities.push({
      uid: this.nextUid++,
      side,
      kind: "hero",
      heroId: hLoad.id,
      level: hLoad.level,
      tech: hLoad.level >= 10 ? 3 : hLoad.level >= 5 ? 2 : 1,
      lane: "ground",
      x: spawnX,
      y: GROUND_Y,
      vx: 0,
      hp: stats.maxHp,
      maxHp: stats.maxHp,
      atk: stats.atk,
      critChance: hLoad.id === "classic_hero" ? 0.34 : 0.24,
      defReduction: stats.defReduction,
      range: def.range,
      speed: stats.speed,
      attackRate: def.attackRate,
      attackCd: 0.1,
      targetAir: def.targetAir,
      kbResist: hLoad.id === "zulu_lion" || hLoad.id === "mansa_guard" ? 0.88 : 0.72,
      hitFlash: 0,
      animTime: 0,
      attackAnim: 0,
      auraTimer: 0.5,
      healTimer: 0,
      hasteBuffTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      burnTickAcc: 0,
      poisonStacks: 0,
      poisonTimer: 0,
      poisonDpsPerStack: 0,
      poisonTickAcc: 0,
      slowTimer: 0,
      stunTimer: 0,
      invulnTimer: 0,
      heroSkillCd: 2.0,
      heroSkillLevel: skillLv,
      spriteKey: def.spriteKey,
      renderHeight: def.renderHeight,
      accentColor: def.accentColor,
      manualControl: isManual,
      moveDir: 0,
      moveX: 0,
      moveY: 0,
      aimAngle: side === "left" ? 0 : Math.PI,
      aimFiring: false,
      dashCd: 0,
      dashTimer: 0,
      dashDirX: 0,
      dashDirY: 0,
    });

    this.pushText(spawnX, GROUND_Y - 105, `${def.name.toUpperCase()}!`, "#ffd166", 1.2);
    this.spawnRing(spawnX, GROUND_Y - 35, def.accentColor, 72);
    this.recordNetEvent({ t: "skill", x: spawnX, y: GROUND_Y - 35, c: def.accentColor, v: def.name });
    sfx.playWarDrum();
    triggerHaptic(18);
    return true;
  }

  setHeroControl(side: Side, moveDir: -1 | 0 | 1, triggerAttack: boolean, triggerSkill: boolean, autoMode: boolean) {
    if (this.winner || this.isGuestMirror) return;
    const st = this.getSide(side);
    st.heroManualMode = !autoMode;
    const hero = this.entities.find((e) => e.side === side && e.kind === "hero");
    if (!hero) return;
    hero.manualControl = !autoMode;
    hero.moveDir = moveDir;
    hero.moveX = moveDir;
    hero.moveY = 0;
    if (triggerAttack && hero.attackCd <= 0) {
      this.performHeroManualAttack(hero);
    }
    if (triggerSkill && hero.heroSkillCd <= 0) {
      this.performHeroSkill(hero);
    }
  }

  setHeroTwinStick(
    side: Side,
    input: {
      moveX: number;
      moveY: number;
      aimAngle: number;
      firing: boolean;
      dash: boolean;
      skill: boolean;
      autoMode: boolean;
    }
  ) {
    if (this.winner || this.isGuestMirror) return;
    const st = this.getSide(side);
    st.heroManualMode = !input.autoMode;
    const hero = this.entities.find((e) => e.side === side && e.kind === "hero");
    if (!hero) return;

    hero.manualControl = !input.autoMode;
    const mag = Math.hypot(input.moveX, input.moveY);
    const clampScale = mag > 1 ? 1 / mag : 1;
    hero.moveX = Number.isFinite(input.moveX) ? input.moveX * clampScale : 0;
    hero.moveY = Number.isFinite(input.moveY) ? input.moveY * clampScale : 0;
    hero.moveDir = hero.moveX > 0.2 ? 1 : hero.moveX < -0.2 ? -1 : 0;
    if (Number.isFinite(input.aimAngle)) {
      hero.aimAngle = input.aimAngle;
    }
    hero.aimFiring = Boolean(input.firing);

    // Dodge Roll / Invulnerability Dash
    if (input.dash && (hero.dashCd ?? 0) <= 0) {
      hero.dashCd = 3.5;
      hero.dashTimer = 0.24;
      hero.invulnTimer = Math.max(hero.invulnTimer, 0.34);
      if (mag > 0.15) {
        hero.dashDirX = hero.moveX / Math.max(0.01, Math.min(1, mag));
        hero.dashDirY = hero.moveY / Math.max(0.01, Math.min(1, mag));
      } else {
        const a = hero.aimAngle ?? (side === "left" ? 0 : Math.PI);
        hero.dashDirX = Math.cos(a) >= 0 ? 1 : -1;
        hero.dashDirY = 0;
      }
      this.pushText(hero.x, hero.y - hero.renderHeight - 10, "DASH!", "#38bdf8", 0.95);
      this.spawnRing(hero.x, hero.y - 34, "#38bdf8", 48);
      for (let i = 0; i < 6; i++) {
        this.particles.push({
          x: hero.x + (Math.random() - 0.5) * 16,
          y: hero.y - 8,
          vx: -(hero.dashDirX ?? 1) * (60 + Math.random() * 60),
          vy: -15 - Math.random() * 25,
          size: 7 + Math.random() * 4,
          color: "#e2e8f0",
          life: 0.28,
          maxLife: 0.28,
          kind: "dust_cloud",
        });
      }
      sfx.playSpawnPop();
      triggerHaptic(14);
    }

    if (input.skill && hero.heroSkillCd <= 0) {
      this.performHeroSkill(hero);
    }
  }

  castSkill(side: Side, skillId: SkillId): boolean {
    if (this.winner || this.isGuestMirror) return false;
    const st = this.getSide(side);
    const def = SKILLS[skillId];
    if (!def) return false;
    if ((st.skillCooldowns[skillId] ?? 0) > 0) return false;
    if (st.mana < def.manaCost) return false;

    st.mana = Math.max(0, st.mana - def.manaCost);
    st.skillCooldowns[skillId] = def.cooldown;
    triggerHaptic(20);

    const enemies = this.entities.filter((e) => e.side !== side && e.hp > 0);
    const dir = side === "left" ? 1 : -1;

    if (skillId === "mana_surge") {
      const gain = 165 + st.manaLevel * 32;
      st.mana = Math.min(st.maxMana, st.mana + gain);
      const cx = side === "left" ? LEFT_CASTLE_X + 40 : RIGHT_CASTLE_X - 40;
      this.pushText(cx, GROUND_Y - 130, `+${gain} MANA`, "#4dd2ff", 1.3);
      this.spawnRing(cx, GROUND_Y - 100, "#4dd2ff", 65);
      this.recordNetEvent({ t: "skill", x: cx, y: GROUND_Y - 100, c: "#4dd2ff", v: `+${gain} MANA` });
      sfx.playManaChime();
      return true;
    }

    if (skillId === "war_drums") {
      st.hasteGlobalTimer = 7.0;
      const cx = side === "left" ? LEFT_CASTLE_X + 120 : RIGHT_CASTLE_X - 120;
      this.pushText(cx, GROUND_Y - 150, "WAR DRUMS HASTE!", "#f5b935", 1.35);
      this.spawnRing(cx, GROUND_Y - 60, "#f5b935", 110);
      this.recordNetEvent({ t: "skill", x: cx, y: GROUND_Y - 60, c: "#f5b935", v: "WAR DRUMS!" });
      sfx.playWarDrum();
      return true;
    }

    if (skillId === "castle_repair") {
      const heal = Math.round(st.castleMaxHp * 0.18);
      st.castleHp = Math.min(st.castleMaxHp, st.castleHp + heal);
      st.castleShieldTimer = 5.0;
      const cx = side === "left" ? LEFT_CASTLE_X + 15 : RIGHT_CASTLE_X - 15;
      this.pushText(cx, GROUND_Y - 150, `+${heal} CASTLE HP`, "#4ade80", 1.3);
      this.spawnRing(cx, GROUND_Y - 90, "#4ade80", 90);
      this.recordNetEvent({ t: "heal", x: cx, y: GROUND_Y - 90, c: "#4ade80", v: `+${heal}` });
      sfx.playManaChime();
      return true;
    }

    if (skillId === "solar_meteor") {
      let targetX = side === "left" ? WORLD_WIDTH * 0.56 : WORLD_WIDTH * 0.44;
      if (enemies.length > 0) {
        let bestCount = -1;
        for (const e of enemies) {
          const count = enemies.filter((o) => Math.abs(o.x - e.x) < 160).length;
          if (count > bestCount) {
            bestCount = count;
            targetX = e.x;
          }
        }
      }
      const dmg = Math.round(160 + st.loadout.castleHpLv * 28 + st.manaLevel * 22);
      this.projectiles.push({
        uid: this.nextUid++,
        side,
        kind: "meteor",
        x: targetX - dir * 180,
        y: -40,
        vx: dir * 240,
        vy: 560,
        gravity: 120,
        damage: dmg,
        aoeRadius: 175,
        targetAir: true,
        pierce: 99,
        color: "#ff5722",
        life: 2.5,
        hitIds: [],
        stunDuration: 0.75,
      });
      this.pushText(targetX, 120, "SOLAR METEOR!", "#ff6b35", 1.35);
      sfx.playExplosion();
      return true;
    }

    if (skillId === "thunderstorm") {
      const targets = enemies.slice().sort((a, b) => (side === "left" ? a.x - b.x : b.x - a.x)).slice(0, 5);
      const dmg = Math.round(120 + st.loadout.castleHpLv * 22 + st.manaLevel * 18);
      if (targets.length === 0) {
        const fx = WORLD_WIDTH * 0.5;
        this.spawnLightningBeam(fx, 10, fx, GROUND_Y);
        this.recordNetEvent({ t: "bolt", x: fx, y: 10, tx: fx, ty: GROUND_Y, c: "#38d6f5" });
      } else {
        for (const t of targets) {
          this.applyEntityDamage(t, dmg, side, dir * 125, { stun: 0.35 });
          this.spawnLightningBeam(t.x + (Math.random() - 0.5) * 30, 10, t.x, t.y - 24);
          this.recordNetEvent({ t: "bolt", x: t.x, y: 10, tx: t.x, ty: t.y - 24, c: "#38d6f5" });
        }
      }
      this.addShake(5);
      sfx.playLightning();
      return true;
    }

    return false;
  }

  // --- Main Fixed-Timestep Simulation ---

  step(dt: number) {
    if (!Number.isFinite(dt) || dt <= 0) return;

    if (this.cameraShake > 0) {
      this.cameraShake = Math.max(0, this.cameraShake - dt * 26);
    }
    if (this.activeWarningBanner) {
      this.activeWarningBanner.timer -= dt;
      if (this.activeWarningBanner.timer <= 0) this.activeWarningBanner = null;
    }

    if (this.isGuestMirror) {
      this.stepGuestVisuals(dt);
      return;
    }
    if (this.winner) {
      this.stepParticlesAndText(dt);
      return;
    }

    this.tick += 1;
    this.time += dt;

    if (!this.suddenDeath && (this.mode === "pvp_castle" || this.mode === "pvp_hero") && this.time >= SUDDEN_DEATH_TIME_SEC) {
      this.activateSuddenDeath();
    }

    this.stepSideEconomy(this.left, dt);
    this.stepSideEconomy(this.right, dt);

    this.stepAutoBow(this.left);
    this.stepAutoBow(this.right);

    if (this.aiEnabled) {
      if (this.campaignDirector) {
        this.campaignDirector.step(this, dt);
      } else {
        this.stepAI(dt);
      }
    }

    this.stepEntities(dt);
    this.stepProjectiles(dt);
    this.stepParticlesAndText(dt);

    if (this.left.castleHp <= 0) {
      this.left.castleHp = 0;
      this.winner = "right";
      this.addShake(12);
      sfx.playVictory(false);
    } else if (this.right.castleHp <= 0) {
      this.right.castleHp = 0;
      this.winner = "left";
      this.addShake(12);
      sfx.playVictory(true);
    }
  }

  private stepSideEconomy(st: SideBattleState, dt: number) {
    // Hard monotonic & finite invariants for mana and manaLevel
    if (!Number.isFinite(st.manaLevel) || st.manaLevel < 1) st.manaLevel = 1;
    if (!Number.isFinite(st.maxMana) || st.maxMana < 100) st.maxMana = MANA_LEVELS[st.manaLevel - 1].maxMana;
    if (!Number.isFinite(st.manaRegen) || st.manaRegen <= 0) st.manaRegen = MANA_LEVELS[st.manaLevel - 1].regen;
    if (!Number.isFinite(st.mana) || st.mana < 0) st.mana = 0;

    const manaMult = this.suddenDeath ? 2.0 : 1.0;
    st.mana = Math.min(st.maxMana, st.mana + st.manaRegen * manaMult * dt);

    if (st.bowFireCooldown > 0) st.bowFireCooldown = Math.max(0, st.bowFireCooldown - dt);
    if (st.manualOverrideTimer > 0) st.manualOverrideTimer = Math.max(0, st.manualOverrideTimer - dt);

    if (st.energyRegenPauseTimer > 0) {
      st.energyRegenPauseTimer = Math.max(0, st.energyRegenPauseTimer - dt);
    } else {
      st.bowEnergy = Math.min(st.bowMaxEnergy, st.bowEnergy + st.bowEnergyRegen * dt);
    }

    const energyFrac = st.bowEnergy / Math.max(1, st.bowMaxEnergy);
    if (energyFrac < 0.15) {
      st.autoBowCooling = true;
    } else if (st.autoBowCooling && energyFrac >= 0.45) {
      st.autoBowCooling = false;
    }

    if (st.castleShieldTimer > 0) st.castleShieldTimer = Math.max(0, st.castleShieldTimer - dt);
    if (st.hasteGlobalTimer > 0) st.hasteGlobalTimer = Math.max(0, st.hasteGlobalTimer - dt);
    if (st.heroRespawnCd > 0) st.heroRespawnCd = Math.max(0, st.heroRespawnCd - dt);

    if (st.activeEmote) {
      st.activeEmote.timer -= dt;
      if (st.activeEmote.timer <= 0) st.activeEmote = null;
    }

    for (const k of Object.keys(st.unitCooldowns)) {
      if (st.unitCooldowns[k] > 0) st.unitCooldowns[k] = Math.max(0, st.unitCooldowns[k] - dt);
    }
    for (const k of Object.keys(st.skillCooldowns)) {
      if (st.skillCooldowns[k] > 0) st.skillCooldowns[k] = Math.max(0, st.skillCooldowns[k] - dt);
    }
  }

  private stepAutoBow(st: SideBattleState) {
    if (!st.autoBowEnabled || st.autoBowCooling || st.manualOverrideTimer > 0) return;
    if (st.bowFireCooldown > 0) return;
    const tierInfo = getBowPowerTier(st.loadout.bowDamageLv);
    if (st.bowEnergy < tierInfo.energyCost) return;

    const turretX = st.side === "left" ? LEFT_CASTLE_X + 34 : RIGHT_CASTLE_X - 34;
    const turretY = GROUND_Y - 146;
    const maxRangePx = Math.min(1360, st.bowRangeSpeed * 1.5);

    let bestTarget: BattleEntity | null = null;
    let bestScore = Infinity;
    for (const e of this.entities) {
      if (e.side === st.side || e.hp <= 0) continue;
      const dist = Math.abs(e.x - turretX);
      if (dist > maxRangePx || dist < 40) continue;
      const score = dist * (e.lane === "air" ? 0.9 : 1.0);
      if (score < bestScore) {
        bestScore = score;
        bestTarget = e;
      }
    }
    if (!bestTarget) return;

    const enemyDir = bestTarget.side === "left" ? 1 : -1;
    const isMoving = bestTarget.attackAnim <= 0.05 && bestTarget.stunTimer <= 0;
    const slowMult = bestTarget.slowTimer > 0 ? 0.7 : 1.0;
    const estVx = isMoving ? enemyDir * bestTarget.speed * slowMult : 0;

    const g = tierInfo.id === "missile" ? 410 : GRAVITY_BOW;
    const baseDist = Math.abs(bestTarget.x - turretX);
    const flightT = Math.max(0.22, Math.min(1.85, baseDist / (st.bowRangeSpeed * 0.86)));

    const leadX = Math.max(LEFT_CASTLE_X + 40, Math.min(RIGHT_CASTLE_X - 40, bestTarget.x + estVx * flightT));
    const leadY = bestTarget.y - bestTarget.renderHeight * 0.48;

    const dx = leadX - turretX;
    const dy = leadY - turretY;
    const vx = dx / flightT;
    const vy = (dy - 0.5 * g * flightT * flightT) / flightT;
    const speedNeeded = Math.hypot(vx, vy);
    const power = Math.max(0.48, Math.min(1.14, speedNeeded / st.bowRangeSpeed));
    const angle = Math.atan2(vy, vx);

    this.fireCastleBow(st.side, angle, power, false);
  }

  private stepAI(dt: number) {
    const st = this.right;

    if (!st.heroAlive && st.heroRespawnCd <= 0 && this.time > 4) {
      this.summonHero("right", false);
    }

    if (st.manaLevel < 5 && this.time > st.manaLevel * 18) {
      const cost = this.getManaUpgradeCost("right");
      if (st.mana >= cost + 55) {
        this.upgradeMana("right");
      }
    }

    this.aiSpawnTimer -= dt;
    if (this.aiSpawnTimer <= 0) {
      this.aiSpawnTimer = this.aiIntervalSec * (0.78 + Math.random() * 0.45);
      const affordable = st.loadout.deck.filter((d) => {
        const u = UNITS[d.id];
        return st.mana >= u.manaCost && (st.unitCooldowns[d.id] ?? 0) <= 0;
      });
      if (affordable.length > 0) {
        const pick = affordable[Math.floor(Math.random() * affordable.length)];
        this.spawnUnit("right", pick.id);
      }
    }

    this.aiSkillTimer -= dt;
    if (this.aiSkillTimer <= 0) {
      this.aiSkillTimer = 14 + Math.random() * 8;
      const leftUnits = this.entities.filter((e) => e.side === "left");
      if (leftUnits.length >= 3) {
        const s = st.loadout.skills[Math.floor(Math.random() * st.loadout.skills.length)];
        if (s) this.castSkill("right", s);
      }
    }
  }

  private stepEntities(dt: number) {
    const deadUids = new Set<number>();

    for (const e of this.entities) {
      if (e.hp <= 0) {
        deadUids.add(e.uid);
        continue;
      }
      e.animTime += dt;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.attackCd > 0) e.attackCd = Math.max(0, e.attackCd - dt);
      if (e.attackAnim > 0) e.attackAnim = Math.max(0, e.attackAnim - dt * 3.8);
      if (e.hasteBuffTimer > 0) e.hasteBuffTimer = Math.max(0, e.hasteBuffTimer - dt);
      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
      if (e.stunTimer > 0) e.stunTimer = Math.max(0, e.stunTimer - dt);
      if (e.invulnTimer > 0) e.invulnTimer = Math.max(0, e.invulnTimer - dt);
      if (e.heroSkillCd > 0) e.heroSkillCd = Math.max(0, e.heroSkillCd - dt);
      if ((e.dashCd ?? 0) > 0) e.dashCd = Math.max(0, (e.dashCd ?? 0) - dt);
      if ((e.dashTimer ?? 0) > 0) e.dashTimer = Math.max(0, (e.dashTimer ?? 0) - dt);
      if ((e.diveOffsetY ?? 0) > 0) e.diveOffsetY = Math.max(0, (e.diveOffsetY ?? 0) - dt * 165);

      // Fire Burn DoT
      if (e.burnTimer > 0) {
        e.burnTimer = Math.max(0, e.burnTimer - dt);
        e.burnTickAcc += dt;
        if (Math.random() < 0.24) {
          this.particles.push({
            x: e.x + (Math.random() - 0.5) * 18,
            y: e.y - e.renderHeight * 0.5,
            vx: (Math.random() - 0.5) * 20,
            vy: -35 - Math.random() * 25,
            size: 3.5,
            color: "#ff6b1a",
            life: 0.3,
            maxLife: 0.3,
            kind: "ember",
          });
        }
        if (e.burnTickAcc >= 0.65) {
          e.burnTickAcc = 0;
          if (e.invulnTimer <= 0) {
            const bDmg = Math.max(2, Math.round(e.burnDps * 0.65));
            e.hp -= bDmg;
            e.hitFlash = 0.08;
            this.getEnemySide(e.side).damageDealt += bDmg;
            this.pushText(e.x, e.y - e.renderHeight - 2, `-${bDmg} BURN`, "#ff7b29", 0.78);
            if (e.hp <= 0) {
              deadUids.add(e.uid);
              continue;
            }
          }
        }
      }

      // Stacking Poison DoT (Aztec Blowgun Poisoner)
      if (e.poisonTimer > 0 && e.poisonStacks > 0) {
        e.poisonTimer = Math.max(0, e.poisonTimer - dt);
        e.poisonTickAcc += dt;
        if (Math.random() < 0.24) {
          this.particles.push({
            x: e.x + (Math.random() - 0.5) * 18,
            y: e.y - e.renderHeight * 0.5,
            vx: (Math.random() - 0.5) * 15,
            vy: -25 - Math.random() * 20,
            size: 3.5,
            color: "#22e58b",
            life: 0.32,
            maxLife: 0.32,
            kind: "poison",
          });
        }
        if (e.poisonTickAcc >= 0.7) {
          e.poisonTickAcc = 0;
          if (e.invulnTimer <= 0) {
            const pDmg = Math.max(2, Math.round(e.poisonStacks * e.poisonDpsPerStack * 0.7));
            e.hp -= pDmg;
            this.getEnemySide(e.side).damageDealt += pDmg;
            this.pushText(e.x, e.y - e.renderHeight - 6, `-${pDmg} PSN×${e.poisonStacks}`, "#22e58b", 0.76);
            if (e.hp <= 0) {
              deadUids.add(e.uid);
              continue;
            }
          }
        }
        if (e.poisonTimer <= 0) {
          e.poisonStacks = 0;
        }
      }

      // Knockback velocity decay
      if (Math.abs(e.vx) > 2) {
        e.x += e.vx * dt;
        e.vx *= Math.pow(0.04, dt);
      } else {
        e.vx = 0;
      }

      if (e.stunTimer > 0) {
        e.x = this.clampEntityX(e.side, e.x);
        continue;
      }

      const mySideState = this.getSide(e.side);
      const dir = e.side === "left" ? 1 : -1;
      const slowMult = e.slowTimer > 0 ? 0.7 : 1.0;

      // Obsidian Berserker low-HP frenzy (up to +90% attack speed as HP drops!)
      const def = e.unitId ? UNITS[e.unitId] : null;
      const frenzyMult = def?.frenzyLowHp ? 1 + (1 - Math.max(0, e.hp / Math.max(1, e.maxHp))) * 0.9 : 1.0;
      const hasteMult = (mySideState.hasteGlobalTimer > 0 || e.hasteBuffTimer > 0 ? 1.42 : 1.0) * slowMult;

      // Hero Passive Auras (Tlaloc Mist Slow Aura)
      if (e.kind === "hero" && e.heroId === "tlaloc_rain") {
        e.auraTimer -= dt;
        if (e.auraTimer <= 0) {
          e.auraTimer = 0.85;
          for (const foe of this.entities) {
            if (foe.side !== e.side && foe.hp > 0 && Math.abs(foe.x - e.x) < 260) {
              foe.slowTimer = Math.max(foe.slowTimer, 1.3);
            }
          }
        }
      }

      // Unit Support Passives (Drummer aura & Angel heal pulse)
      if (e.kind === "unit" && def) {
        if (def.auraBuff) {
          e.auraTimer -= dt;
          if (e.auraTimer <= 0) {
            e.auraTimer = 1.4;
            this.spawnRing(e.x, e.y - 24, "#ff9b3d", 110);
            for (const ally of this.entities) {
              if (ally.side === e.side && Math.abs(ally.x - e.x) < 175) {
                ally.hasteBuffTimer = Math.max(ally.hasteBuffTimer, 2.2);
              }
            }
          }
        }
        if (def.healPulse) {
          e.healTimer -= dt;
          if (e.healTimer <= 0) {
            e.healTimer = 3.0;
            const healAmt = Math.round(def.healPulse * (1 + (e.level - 1) * 0.14));
            let healedAny = false;
            for (const ally of this.entities) {
              if (ally.side === e.side && ally.hp > 0 && ally.hp < ally.maxHp && Math.abs(ally.x - e.x) < 185) {
                ally.hp = Math.min(ally.maxHp, ally.hp + healAmt);
                healedAny = true;
              }
            }
            if (healedAny) {
              this.spawnRing(e.x, e.y - 20, "#3fe0a8", 90);
              this.pushText(e.x, e.y - 68, `+${healAmt}`, "#4ade80", 0.9);
            }
          }
        }
      }

      if (e.kind === "hero" && e.manualControl) {
        if ((e.dashTimer ?? 0) > 0) {
          e.x += (e.dashDirX ?? 0) * e.speed * 3.05 * dt;
          e.y += (e.dashDirY ?? 0) * e.speed * 1.15 * dt;
          if (Math.random() < 0.7) {
            this.particles.push({
              x: e.x,
              y: e.y - e.renderHeight * 0.45,
              vx: -(e.dashDirX ?? 0) * 35,
              vy: (Math.random() - 0.5) * 18,
              size: 5,
              color: "#38bdf8",
              life: 0.2,
              maxLife: 0.2,
              kind: "spark",
            });
          }
        } else {
          const mx = e.moveX ?? (e.moveDir ?? 0);
          const my = e.moveY ?? 0;
          if (Math.abs(mx) > 0.04) {
            e.x += mx * e.speed * hasteMult * dt;
          }
          if (Math.abs(my) > 0.04) {
            e.y += my * e.speed * 0.55 * hasteMult * dt;
          }
        }
        // Keep Hero strictly inside spawn-gate X bounds (never past own or enemy base spawner!) and ground band Y
        e.x = this.clampEntityX(e.side, e.x);
        e.y = Math.max(GROUND_Y - 28, Math.min(GROUND_Y + 24, e.y));

        // Right-Thumb Directional Aim & Continuous Attack/Shoot
        if (e.aimFiring && e.attackCd <= 0) {
          this.performHeroTwinStickAttack(e, hasteMult * frenzyMult);
        }
        continue;
      }

      if (e.kind === "hero" && !e.manualControl && e.heroSkillCd <= 0) {
        const nearEnemies = this.entities.filter(
          (o) => o.side !== e.side && o.hp > 0 && Math.abs(o.x - e.x) < e.range + 110
        );
        if (nearEnemies.length >= 1) {
          this.performHeroSkill(e);
        }
      }

      const enemyCastleFront =
        e.side === "left" ? RIGHT_CASTLE_X - CASTLE_FRONT_OFFSET : LEFT_CASTLE_X + CASTLE_FRONT_OFFSET;
      const distToCastle = Math.abs(enemyCastleFront - e.x);
      const target = this.findNearestTarget(e);

      if (target) {
        e.facingDir = target.x === e.x ? dir : target.x > e.x ? 1 : -1;
        if (e.attackCd <= 0) {
          this.executeEntityAttack(e, target, hasteMult * frenzyMult);
        }
        // Nubian Flame-Chariot keeps charging forward while firing twin incendiary arrows, and slams on first close contact!
        if (def?.fireWhileMoving && Math.abs(target.x - e.x) > 72) {
          e.x += e.facingDir * e.speed * 0.72 * hasteMult * dt;
        } else if (def?.fireWhileMoving && !e.chargedFirstHit && Math.abs(target.x - e.x) <= 78 && target.lane === "ground") {
          executePhysicalAttack(this.getCombatContext(), e, target, "trample_charge", Math.round(e.atk * 1.15), false, {
            aoeRadius: 72,
            aimAngle: e.facingDir > 0 ? 0 : Math.PI,
          });
        }
      } else {
        // Check if an enemy Hero or raider slipped behind us near our own base — turn back to intercept!
        const backThreat = this.findBacklineThreat(e);
        if (backThreat) {
          const chaseDir: -1 | 1 = backThreat.x >= e.x ? 1 : -1;
          e.facingDir = chaseDir;
          e.x += chaseDir * e.speed * hasteMult * dt;
        } else if (distToCastle <= e.range + 12) {
          e.facingDir = dir;
          if (e.attackCd <= 0) {
            this.executeCastleAttack(e, hasteMult * frenzyMult);
          }
        } else {
          e.facingDir = dir;
          e.x += dir * e.speed * hasteMult * dt;
        }
      }

      e.x = this.clampEntityX(e.side, e.x);
    }

    if (deadUids.size > 0) {
      for (const e of this.entities) {
        if (deadUids.has(e.uid)) {
          if (e.kind === "hero") {
            const st = this.getSide(e.side);
            st.heroAlive = false;
            st.heroRespawnCd = this.mode === "hero_raid" || this.mode === "pvp_hero" ? 6.0 : 14.0;
          }
          const killerSide = this.getEnemySide(e.side);
          killerSide.unitsKilled += 1;

          // Check King Mansa Gold-Guard Passive (+15% +3%/skillLv Gold aura near Hero!)
          let heroGoldMult = 1.0;
          const mansaHero = this.entities.find(
            (ally) => ally.side === killerSide.side && ally.kind === "hero" && ally.heroId === "mansa_guard" && ally.hp > 0
          );
          if (mansaHero && Math.abs(mansaHero.x - e.x) < 380) {
            heroGoldMult += 0.15 + (mansaHero.heroSkillLevel - 1) * 0.03;
          }

          const baseGoldDrop =
            e.kind === "hero" ? 35 : Math.max(5, Math.round(UNITS[e.unitId ?? "swordsman"].manaCost * 0.14));
          const goldDrop = Math.round(baseGoldDrop * killerSide.goldBonusMult * heroGoldMult);
          killerSide.killGoldEarned += goldDrop;
          this.pushText(e.x, e.y - 46, `+${goldDrop}G`, "#ffd166", 0.85);

          this.spawnDeathParticles(e.x, e.y - e.renderHeight * 0.45, e.accentColor);
          this.recordNetEvent({ t: "death", x: e.x, y: e.y - 25, c: e.accentColor });
          sfx.playUnitDeath();
          if (killerSide.side === "left") sfx.playGoldCoin();
        }
      }
      this.entities = this.entities.filter((e) => !deadUids.has(e.uid));
    }
  }

  private findNearestTarget(attacker: BattleEntity): BattleEntity | null {
    const dir = attacker.side === "left" ? 1 : -1;
    const ownCastleFront =
      attacker.side === "left" ? LEFT_CASTLE_X + CASTLE_FRONT_OFFSET : RIGHT_CASTLE_X - CASTLE_FRONT_OFFSET;
    const rearReach = Math.max(60, Math.min(attacker.range, 130));
    let best: BattleEntity | null = null;
    let bestScore = Infinity;

    for (const other of this.entities) {
      if (other.side === attacker.side || other.hp <= 0) continue;
      if (other.lane === "air" && !attacker.targetAir) continue;
      const dx = (other.x - attacker.x) * dir;
      const absDist = Math.abs(other.x - attacker.x);
      const nearOwnBase = Math.abs(other.x - ownCastleFront) <= 320;
      const inFrontRange = dx >= -28 && dx <= attacker.range;
      // Allow defenders to turn and engage enemies/Heroes who slipped behind them (always within full range near own base!)
      const inRearRange = dx < -28 && absDist <= (nearOwnBase || other.kind === "hero" ? Math.max(rearReach, attacker.range) : rearReach);
      if (!inFrontRange && !inRearRange) continue;

      let score = absDist;
      // Prioritize base-raiding enemies behind us so Heroes can never bypass defenders unchecked
      if (nearOwnBase && dx < 0) score *= 0.55;
      // Eagle Sky-Dancer dives preferentially at enemy archers and flying units!
      if (attacker.unitId === "eagle_dancer" && (other.lane === "air" || other.range > 140)) {
        score *= 0.65;
      }
      if (score < bestScore) {
        bestScore = score;
        best = other;
      }
    }
    return best;
  }

  /**
   * Detect any enemy (especially an enemy Hero) that slipped behind a defender near
   * the defender's own castle or immediately behind them, so defenders turn around and stop them.
   */
  private findBacklineThreat(defender: BattleEntity): BattleEntity | null {
    const dir = defender.side === "left" ? 1 : -1;
    const ownCastleFront =
      defender.side === "left" ? LEFT_CASTLE_X + CASTLE_FRONT_OFFSET : RIGHT_CASTLE_X - CASTLE_FRONT_OFFSET;
    let best: BattleEntity | null = null;
    let bestDist = Infinity;

    for (const other of this.entities) {
      if (other.side === defender.side || other.hp <= 0) continue;
      if (other.lane === "air" && !defender.targetAir) continue;
      const dx = (other.x - defender.x) * dir;
      if (dx >= 0) continue; // Only check enemies behind this defender
      const dist = Math.abs(other.x - defender.x);
      const threateningOwnBase = Math.abs(other.x - ownCastleFront) <= 340 && Math.abs(defender.x - ownCastleFront) <= 520;
      const nearbyHeroSlip = other.kind === "hero" && dist <= 220;
      if ((threateningOwnBase || nearbyHeroSlip) && dist < bestDist) {
        bestDist = dist;
        best = other;
      }
    }
    return best;
  }

  private executeEntityAttack(attacker: BattleEntity, target: BattleEntity, hasteMult: number) {
    attacker.attackCd = 1 / Math.max(0.25, attacker.attackRate * hasteMult);
    attacker.attackAnim = 1.0;

    const defaultDir = attacker.side === "left" ? 1 : -1;
    const dir: -1 | 1 = target.x === attacker.x ? defaultDir : target.x > attacker.x ? 1 : -1;
    attacker.facingDir = dir;
    const def = attacker.unitId ? UNITS[attacker.unitId] : null;
    const dmgBoost = attacker.hasteBuffTimer > 0 ? 1.18 : 1.0;
    const isCrit = Math.random() < attacker.critChance;
    let finalAtk = Math.round(attacker.atk * dmgBoost * (isCrit ? 1.55 : 1.0));
    if (attacker.heroId === "obsidian_gunner" && target.lane === "air") {
      finalAtk = Math.round(finalAtk * 1.2);
    }

    if (def?.suicideBomber) {
      this.applyAoEDamage(attacker.side, target.x, target.y, def.aoeRadius ?? 110, finalAtk, true, dir * 230, { stun: 0.4 });
      this.spawnRing(target.x, target.y - 20, "#ff5722", def.aoeRadius ?? 110);
      this.addShake(7);
      this.recordNetEvent({ t: "aoe", x: target.x, y: target.y - 20, c: "#ff5722" });
      sfx.playExplosion();
      attacker.hp = 0;
      return;
    }

    // Yoruba Thunder-Shaman: Chain Lightning across 3 targets + brief stun!
    if (def?.chainTargets && def.chainTargets > 1) {
      const startX = attacker.x + dir * 20;
      const startY = attacker.y - attacker.renderHeight * 0.55;
      const chainList = this.entities
        .filter((o) => o.side !== attacker.side && o.hp > 0 && Math.abs(o.x - target.x) < 190)
        .sort((a, b) => Math.abs(a.x - target.x) - Math.abs(b.x - target.x))
        .slice(0, def.chainTargets);
      let prevX = startX;
      let prevY = startY;
      for (const ct of chainList) {
        const ty = ct.y - ct.renderHeight * 0.45;
        this.spawnLightningBeam(prevX, prevY, ct.x, ty);
        this.recordNetEvent({ t: "bolt", x: prevX, y: prevY, tx: ct.x, ty, c: "#38d6f5" });
        this.applyEntityDamage(ct, finalAtk, attacker.side, dir * 70, { isCrit, stun: 0.45 });
        prevX = ct.x;
        prevY = ty;
      }
      sfx.playLightning();
      return;
    }

    // Quetzal Sun-Dragon: Sweeping Solar Breath AoE + Burn DoT!
    if (def?.solarBreath) {
      const startX = attacker.x + dir * 32;
      const startY = attacker.y - attacker.renderHeight * 0.45;
      this.projectiles.push({
        uid: this.nextUid++,
        side: attacker.side,
        kind: "solar_breath",
        x: startX,
        y: startY,
        vx: dir * 440,
        vy: (target.y - startY) * 1.4,
        gravity: 0,
        damage: finalAtk,
        aoeRadius: def.aoeRadius ?? 130,
        targetAir: true,
        pierce: 4,
        color: "#fb923c",
        life: 0.85,
        hitIds: [],
        burnDps: Math.round(finalAtk * 0.25),
        knockbackForce: 145,
      });
      this.addShake(3.5);
      sfx.playDragonBreath();
      return;
    }

    const projKind =
      def?.projectileType ??
      (attacker.range > 130 ? (attacker.heroId === "mali_sage" || attacker.heroId === "tlaloc_rain" ? "lightning" : "bullet") : null);

    if (projKind) {
      const startX = attacker.x + dir * 20;
      const startY = attacker.y - attacker.renderHeight * 0.55;
      const tx = target.x;
      const ty = target.y - target.renderHeight * 0.45;

      if (projKind === "lightning") {
        this.spawnLightningBeam(startX, startY, tx, ty);
        this.applyAoEDamage(attacker.side, tx, ty, def?.aoeRadius ?? 82, finalAtk, true, dir * 75, {
          isCrit,
          slow: attacker.heroId === "tlaloc_rain" ? 2.2 : 0,
        });
        this.recordNetEvent({ t: "bolt", x: startX, y: startY, tx, ty, c: "#38d6f5" });
        sfx.playLightning();
      } else if (projKind === "fire_arrow") {
        // Nubian Flame-Chariot twin incendiary arrows!
        for (const offset of [-0.07, 0.07]) {
          const dx = tx - startX;
          const dy = ty - startY;
          const dist = Math.max(1, Math.hypot(dx, dy));
          const speed = 540;
          this.projectiles.push({
            uid: this.nextUid++,
            side: attacker.side,
            kind: "fire_arrow",
            x: startX,
            y: startY,
            vx: (dx / dist) * speed,
            vy: (dy / dist) * speed - Math.min(95, dist * 0.26) + offset * 280,
            gravity: 340,
            damage: Math.round(finalAtk * 0.65),
            aoeRadius: 26,
            targetAir: true,
            pierce: 1,
            color: "#ff7315",
            life: 1.5,
            hitIds: [],
            burnDps: Math.round(finalAtk * 0.25),
            knockbackForce: 70,
          });
        }
        sfx.playBowTwang();
      } else {
        const dx = tx - startX;
        const dy = ty - startY;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const speed = projKind === "bullet" ? 660 : projKind === "poison_dart" ? 560 : 480;
        const arcLift = projKind === "arrow" ? -Math.min(130, dist * 0.35) : 0;
        this.projectiles.push({
          uid: this.nextUid++,
          side: attacker.side,
          kind: projKind,
          x: startX,
          y: startY,
          vx: (dx / dist) * speed,
          vy: (dy / dist) * speed + arcLift,
          gravity: projKind === "arrow" ? 360 : 0,
          damage: finalAtk,
          aoeRadius: def?.aoeRadius ?? 0,
          targetAir: attacker.targetAir,
          pierce: projKind === "bullet" && attacker.tech >= 2 ? 2 : 1,
          color: attacker.accentColor,
          life: 1.6,
          hitIds: [],
          poisonDps: def?.poisonDps ? Math.round(def.poisonDps * (1 + (attacker.level - 1) * 0.12)) : 0,
          knockbackForce: isCrit ? 120 : 65,
        });
        if (projKind === "bullet") sfx.playGunshot();
        else if (projKind === "poison_dart") sfx.playPoisonDart();
        else sfx.playBowTwang();
      }
      return;
    }

    // 7 Distinct Physical Attack Types (Cleave, Pierce, Shield Bash, Ground-Slam, Flurry, Trample Charge, Aerial Dive)
    const style: PhysicalAttackStyle =
      def?.attackStyle ?? (attacker.heroId ? HEROES[attacker.heroId].attackStyle : "cleave");
    executePhysicalAttack(this.getCombatContext(), attacker, target, style, finalAtk, isCrit, {
      aoeRadius: def?.aoeRadius,
      lifesteal: def?.lifesteal,
      burnDps: attacker.heroId === "aztec_jaguar" ? 16 : 0,
      aimAngle: dir > 0 ? 0 : Math.PI,
    });
  }

  private getCombatContext(): CombatContext {
    return {
      entities: this.entities,
      pushParticle: (p) => {
        if (this.particles.length > 210) this.particles.shift();
        this.particles.push(p);
      },
      spawnRing: (x, y, c, r) => this.spawnRing(x, y, c, r),
      spawnHitSparks: (x, y, c, n) => this.spawnHitSparks(x, y, c, n),
      pushText: (x, y, t, c, s) => this.pushText(x, y, t, c, s),
      addShake: (a) => this.addShake(a),
      applyEntityDamage: (t, raw, side, kb, fx) => this.applyEntityDamage(t, raw, side, kb, fx),
      applyAoEDamage: (side, cx, cy, r, dmg, hitAir, kb, fx) =>
        this.applyAoEDamage(side, cx, cy, r, dmg, hitAir, kb, fx),
      recordPhysicalEvent: (style, x, y, dir, color) =>
        this.recordNetEvent({ t: "physical", x: Math.round(x), y: Math.round(y), tx: dir, c: color, v: style }),
    };
  }

  private performHeroTwinStickAttack(hero: BattleEntity, hasteMult: number) {
    if (!hero.heroId) return;
    const hDef = HEROES[hero.heroId];
    hero.attackCd = 1 / Math.max(0.35, hero.attackRate * hasteMult);
    hero.attackAnim = 1.0;

    const aimAngle = hero.aimAngle ?? (hero.side === "left" ? 0 : Math.PI);
    const cosA = Math.cos(aimAngle);
    const sinA = Math.sin(aimAngle);
    const aimDir = cosA >= 0 ? 1 : -1;
    const isCrit = Math.random() < hero.critChance;
    const finalAtk = Math.round(hero.atk * (isCrit ? 1.5 : 1.0));
    const startX = hero.x + cosA * 26;
    const startY = hero.y - hero.renderHeight * 0.52 + sinA * 18;

    const isRangedHero = hDef.attackStyle === "ranged";
    const aimingUpwardAtAir = sinA < -0.32;

    // Ranged heroes OR melee heroes aiming upward shoot directional anti-air projectiles along aimAngle!
    if (isRangedHero || aimingUpwardAtAir) {
      const projKind: BattleProjectile["kind"] =
        hero.heroId === "mali_sage" || hero.heroId === "tlaloc_rain"
          ? "orb"
          : hero.heroId === "obsidian_gunner"
          ? "bullet"
          : "arrow";
      const speed = projKind === "bullet" ? 720 : projKind === "orb" ? 640 : 620;
      this.projectiles.push({
        uid: this.nextUid++,
        side: hero.side,
        kind: projKind,
        x: startX,
        y: startY,
        vx: cosA * speed,
        vy: sinA * speed,
        gravity: 0,
        damage: aimingUpwardAtAir && !isRangedHero ? Math.round(finalAtk * 0.85) : finalAtk,
        aoeRadius: hero.heroId === "mali_sage" ? 62 : 0,
        targetAir: true,
        pierce: hero.heroId === "obsidian_gunner" ? 2 : 1,
        color: hero.accentColor,
        life: 1.05,
        hitIds: [],
        slowDuration: hero.heroId === "tlaloc_rain" ? 2.2 : 0,
        burnDps: hero.heroId === "aztec_jaguar" ? 14 : 0,
        knockbackForce: isCrit ? 125 : 75,
      });
      if (projKind === "bullet") sfx.playGunshot();
      else if (projKind === "orb") sfx.playLightning();
      else sfx.playBowTwang();
      return;
    }

    // Directional melee combo along aimDir (hits enemies or enemy castle in front of aimed arc)
    const reach = hero.range + 42;
    const target = this.entities
      .filter((o) => {
        if (o.side === hero.side || o.hp <= 0) return false;
        const dx = (o.x - hero.x) * aimDir;
        const dy = Math.abs(o.y - hero.y);
        return dx >= -22 && dx <= reach && dy <= (o.lane === "air" ? 140 : 75);
      })
      .sort((a, b) => Math.abs(a.x - hero.x) - Math.abs(b.x - hero.x))[0];

    const enemyCastleFront =
      hero.side === "left" ? RIGHT_CASTLE_X - CASTLE_FRONT_OFFSET : LEFT_CASTLE_X + CASTLE_FRONT_OFFSET;
    const facingEnemyCastle = (hero.side === "left" && aimDir > 0) || (hero.side === "right" && aimDir < 0);

    if (target) {
      executePhysicalAttack(this.getCombatContext(), hero, target, hDef.attackStyle, finalAtk, isCrit, {
        burnDps: hero.heroId === "aztec_jaguar" ? 16 : 0,
        aimAngle,
      });
    } else if (facingEnemyCastle && Math.abs(enemyCastleFront - hero.x) <= reach + 18) {
      spawnPhysicalAttackVfx(
        (p) => this.particles.push(p),
        (x, y, c, r) => this.spawnRing(x, y, c, r),
        hDef.attackStyle,
        hero.x,
        hero.y,
        aimDir,
        hero.accentColor
      );
      this.executeCastleAttack(hero, hasteMult);
    } else {
      // Crisp directional open-air swing feedback so Twin-Stick attacks always feel responsive!
      spawnPhysicalAttackVfx(
        (p) => this.particles.push(p),
        (x, y, c, r) => this.spawnRing(x, y, c, r),
        hDef.attackStyle,
        hero.x,
        hero.y,
        aimDir,
        hero.accentColor
      );
      sfx.playSwordClash();
    }
  }

  private executeCastleAttack(attacker: BattleEntity, hasteMult: number) {
    attacker.attackCd = 1 / Math.max(0.25, attacker.attackRate * hasteMult);
    attacker.attackAnim = 1.0;

    const enemySide = this.getEnemySide(attacker.side);
    const shieldMult = enemySide.castleShieldTimer > 0 ? 0.45 : 1.0;
    const armorMult = 1 - (enemySide.castleArmorDr ?? 0);
    const def = attacker.unitId ? UNITS[attacker.unitId] : null;
    const dmg = Math.max(1, Math.round(attacker.atk * shieldMult * armorMult));

    enemySide.castleHp = Math.max(0, enemySide.castleHp - dmg);
    this.getSide(attacker.side).damageDealt += dmg;

    const hitX = attacker.side === "left" ? RIGHT_CASTLE_X - CASTLE_FRONT_OFFSET : LEFT_CASTLE_X + CASTLE_FRONT_OFFSET;
    this.pushText(hitX, GROUND_Y - 120, `-${dmg}`, "#ff4d4d", 1.05);
    this.spawnHitSparks(hitX, GROUND_Y - 75, "#ffd166", 6);
    this.addShake(3.5);
    this.recordNetEvent({ t: "shake", x: hitX, y: GROUND_Y - 75 });
    triggerHaptic(12);
    sfx.playCastleHit();

    if (def?.suicideBomber) {
      this.spawnRing(hitX, GROUND_Y - 60, "#ff5722", 110);
      this.addShake(8);
      sfx.playExplosion();
      attacker.hp = 0;
    }
  }

  private performHeroManualAttack(hero: BattleEntity) {
    const target = this.findNearestTarget(hero);
    const enemyCastleFront =
      hero.side === "left" ? RIGHT_CASTLE_X - CASTLE_FRONT_OFFSET : LEFT_CASTLE_X + CASTLE_FRONT_OFFSET;
    if (target) {
      this.executeEntityAttack(hero, target, 1.05);
    } else if (Math.abs(enemyCastleFront - hero.x) <= hero.range + 22) {
      this.executeCastleAttack(hero, 1.05);
    } else {
      hero.attackAnim = 1.0;
      hero.attackCd = 0.35;
      sfx.playSwordClash();
    }
  }

  private performHeroSkill(hero: BattleEntity) {
    if (!hero.heroId) return;
    const def = HEROES[hero.heroId];
    const st = this.getSide(hero.side);
    const skillLv = hero.heroSkillLevel || 1;
    const stats = computeHeroStats(hero.heroId, hero.level, st.loadout.hero.stats, skillLv);
    hero.heroSkillCd = stats.skillCooldown;
    hero.attackAnim = 1.0;

    const dir = hero.side === "left" ? 1 : -1;
    const skillDmg = Math.round(hero.atk * 2.25 * stats.skillPower);

    this.pushText(hero.x, hero.y - 110, def.skillName.toUpperCase() + "!", def.accentColor, 1.2);
    this.spawnRing(hero.x, hero.y - 36, def.accentColor, 130);
    this.addShake(6);
    triggerHaptic(18);
    this.recordNetEvent({ t: "skill", x: hero.x, y: hero.y - 36, c: def.accentColor, v: def.skillName });

    if (hero.heroId === "classic_hero") {
      this.applyAoEDamage(hero.side, hero.x, hero.y, 145, skillDmg, true, dir * 210, { isCrit: true, stun: 0.3 });
      sfx.playSwordClash();
    } else if (hero.heroId === "aztec_jaguar") {
      hero.x = this.clampEntityX(hero.side, hero.x + dir * 125);
      this.applyAoEDamage(hero.side, hero.x, hero.y, 135, skillDmg, true, dir * 220, { burnDps: 24, isCrit: true });
      sfx.playExplosion();
    } else if (hero.heroId === "zulu_lion") {
      const heal = Math.round(hero.maxHp * 0.16);
      hero.hp = Math.min(hero.maxHp, hero.hp + heal);
      this.pushText(hero.x, hero.y - 84, `+${heal}`, "#4ade80", 1.0);
      this.applyAoEDamage(hero.side, hero.x + dir * 60, hero.y, 155, Math.round(skillDmg * 0.9), false, dir * 270, {
        stun: 0.45,
      });
      sfx.playWarDrum();
    } else if (hero.heroId === "obsidian_gunner") {
      const angles = [-0.28, -0.14, 0, 0.14, 0.28];
      for (const a of angles) {
        const baseA = hero.side === "left" ? a : Math.PI - a;
        this.projectiles.push({
          uid: this.nextUid++,
          side: hero.side,
          kind: "bullet",
          x: hero.x + dir * 24,
          y: hero.y - 46,
          vx: Math.cos(baseA) * 690,
          vy: Math.sin(baseA) * 690,
          gravity: 0,
          damage: Math.round(skillDmg * 0.52),
          aoeRadius: 0,
          targetAir: true,
          pierce: 2,
          color: "#ff922b",
          life: 1.4,
          hitIds: [],
          knockbackForce: 110,
        });
      }
      sfx.playGunshot();
    } else if (hero.heroId === "mali_sage") {
      const enemies = this.entities
        .filter((o) => o.side !== hero.side && o.hp > 0)
        .sort((a, b) => Math.abs(a.x - hero.x) - Math.abs(b.x - hero.x))
        .slice(0, 4);
      for (const t of enemies) {
        this.applyEntityDamage(t, Math.round(skillDmg * 0.85), hero.side, dir * 110, { stun: 0.3 });
        this.spawnLightningBeam(hero.x, hero.y - 70, t.x, t.y - 25);
        this.recordNetEvent({ t: "bolt", x: hero.x, y: hero.y - 70, tx: t.x, ty: t.y - 25, c: "#38d6f5" });
      }
      sfx.playLightning();
    } else if (hero.heroId === "mansa_guard") {
      // Golden Aegis: Temporary invulnerability shield + heavy golden AoE shockwave!
      hero.invulnTimer = 3.5 + (skillLv - 1) * 0.5;
      this.spawnRing(hero.x, hero.y - 40, "#facc15", 175);
      this.applyAoEDamage(hero.side, hero.x, hero.y, 175, Math.round(skillDmg * 0.95), true, dir * 280, {
        isCrit: true,
        stun: 0.5,
      });
      sfx.playWarDrum();
    } else if (hero.heroId === "tlaloc_rain") {
      // Monsoon Strike: 5 tracking lightning bolts across the battlefield + chill & stun!
      const enemies = this.entities
        .filter((o) => o.side !== hero.side && o.hp > 0)
        .sort((a, b) => Math.abs(a.x - hero.x) - Math.abs(b.x - hero.x))
        .slice(0, 5);
      for (const t of enemies) {
        this.applyEntityDamage(t, Math.round(skillDmg * 0.82), hero.side, dir * 100, { slow: 3.0, stun: 0.45 });
        this.spawnLightningBeam(t.x + (Math.random() - 0.5) * 28, 12, t.x, t.y - 26);
        this.recordNetEvent({ t: "bolt", x: t.x, y: 12, tx: t.x, ty: t.y - 26, c: "#2dd4bf" });
      }
      sfx.playLightning();
    }
  }

  private applyAoEDamage(
    attackerSide: Side,
    cx: number,
    cy: number,
    radius: number,
    damage: number,
    hitAir: boolean,
    knockbackVx: number,
    fx?: DamageFxOptions
  ) {
    for (const other of this.entities) {
      if (other.side === attackerSide || other.hp <= 0) continue;
      if (other.lane === "air" && !hitAir) continue;
      const d = Math.hypot(other.x - cx, other.y - 24 - cy);
      if (d <= radius) {
        this.applyEntityDamage(other, damage, attackerSide, knockbackVx, fx);
      }
    }
  }

  private applyEntityDamage(
    target: BattleEntity,
    rawDamage: number,
    attackerSide: Side,
    knockbackVx: number,
    fx?: DamageFxOptions
  ): number {
    if (target.invulnTimer > 0) {
      this.pushText(target.x, target.y - target.renderHeight - 6, "AEGIS!", "#facc15", 0.85);
      return 0;
    }

    const effectiveDr = target.defReduction * (1 - (fx?.armorPen ?? 0));
    const dmg = Math.max(1, Math.round(rawDamage * (1 - effectiveDr)));
    target.hp -= dmg;
    target.hitFlash = 0.14;
    target.vx += knockbackVx * (1 - target.kbResist);
    this.getSide(attackerSide).damageDealt += dmg;

    if (fx?.burnDps && fx.burnDps > 0) {
      target.burnTimer = Math.max(target.burnTimer, 3.6);
      target.burnDps = Math.max(target.burnDps, fx.burnDps);
      this.pushText(target.x, target.y - target.renderHeight - 16, "BURN!", "#ff7315", 0.82);
    }
    if (fx?.poisonDps && fx.poisonDps > 0) {
      target.poisonStacks = Math.min(5, target.poisonStacks + 1);
      target.poisonTimer = 4.2;
      target.poisonDpsPerStack = Math.max(target.poisonDpsPerStack, fx.poisonDps);
      this.pushText(target.x, target.y - target.renderHeight - 16, `POISON ×${target.poisonStacks}`, "#22e58b", 0.8);
    }
    if (fx?.slow && fx.slow > 0) {
      target.slowTimer = Math.max(target.slowTimer, fx.slow);
      this.pushText(target.x, target.y - target.renderHeight - 16, "SLOW!", "#2ee6c5", 0.82);
    }
    if (fx?.stun && fx.stun > 0 && target.kbResist < 0.85) {
      target.stunTimer = Math.max(target.stunTimer, fx.stun * (1 - target.kbResist * 0.55));
      if (fx.showStunText) {
        this.pushText(target.x, target.y - target.renderHeight - 18, "STUN!", "#93c5fd", 0.94);
      }
    }

    if (fx?.isCrit) {
      this.pushText(target.x, target.y - target.renderHeight - 14, `CRIT ${dmg}!`, "#ffd166", 1.12);
    } else {
      this.pushText(target.x + (Math.random() - 0.5) * 14, target.y - target.renderHeight - 4, `${dmg}`, "#ffffff", 0.9);
    }
    this.spawnHitSparks(
      target.x,
      target.y - target.renderHeight * 0.5,
      fx?.isCrit ? "#ffd166" : target.accentColor,
      fx?.isCrit ? 7 : 4
    );
    return dmg;
  }

  private stepProjectiles(dt: number) {
    const remaining: BattleProjectile[] = [];

    for (const p of this.projectiles) {
      p.life -= dt;
      if (p.life <= 0) continue;

      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.kind === "fire_arrow" && Math.random() < 0.65) {
        this.particles.push({
          x: p.x,
          y: p.y,
          vx: -p.vx * 0.08 + (Math.random() - 0.5) * 20,
          vy: -18 - Math.random() * 16,
          size: 3.5,
          color: "#ff7315",
          life: 0.22,
          maxLife: 0.22,
          kind: "ember",
        });
      } else if (p.kind === "frost_arrow" && Math.random() < 0.55) {
        this.particles.push({
          x: p.x,
          y: p.y,
          vx: (Math.random() - 0.5) * 18,
          vy: (Math.random() - 0.5) * 18,
          size: 3.2,
          color: "#2ee6c5",
          life: 0.24,
          maxLife: 0.24,
          kind: "frost",
        });
      } else if (p.kind === "poison_dart" && Math.random() < 0.55) {
        this.particles.push({
          x: p.x,
          y: p.y,
          vx: (Math.random() - 0.5) * 15,
          vy: -10,
          size: 3,
          color: "#22e58b",
          life: 0.22,
          maxLife: 0.22,
          kind: "poison",
        });
      } else if (p.kind === "solar_missile" || p.kind === "solar_breath") {
        this.particles.push({
          x: p.x,
          y: p.y,
          vx: -p.vx * 0.12 + (Math.random() - 0.5) * 35,
          vy: -p.vy * 0.12 + (Math.random() - 0.5) * 35,
          size: p.kind === "solar_breath" ? 7.5 : 5,
          color: Math.random() < 0.5 ? "#ffd166" : "#ff4d2e",
          life: 0.28,
          maxLife: 0.28,
          kind: "ember",
        });
      }

      let expired = false;

      if (p.kind === "meteor" && p.y >= GROUND_Y - 12) {
        this.applyAoEDamage(
          p.side,
          p.x,
          GROUND_Y - 25,
          p.aoeRadius,
          p.damage,
          true,
          (p.side === "left" ? 1 : -1) * 240,
          { burnDps: 18, stun: p.stunDuration ?? 0.6 }
        );
        this.spawnRing(p.x, GROUND_Y - 15, "#ff5722", p.aoeRadius);
        this.spawnHitSparks(p.x, GROUND_Y - 20, "#ffb703", 16);
        this.addShake(10);
        this.recordNetEvent({ t: "aoe", x: p.x, y: GROUND_Y - 15, c: "#ff5722" });
        sfx.playExplosion();
        continue;
      }

      for (const e of this.entities) {
        if (e.side === p.side || e.hp <= 0 || p.hitIds.includes(e.uid)) continue;
        if (e.lane === "air" && !p.targetAir) continue;
        const hitW = e.kind === "hero" ? 34 : 26;
        const hitTop = e.y - e.renderHeight;
        if (Math.abs(p.x - e.x) <= hitW && p.y >= hitTop - 10 && p.y <= e.y + 10) {
          p.hitIds.push(e.uid);
          if (p.fromCastleBow) {
            this.getSide(p.side).arrowsLanded += 1;
            if (p.kind !== "solar_missile") sfx.playArrowHit();
          }
          const kbDir = Math.sign(p.vx) || (p.side === "left" ? 1 : -1);
          const kb = kbDir * (p.knockbackForce ?? 75);
          const fx = {
            isCrit: p.kind === "solar_missile" || p.kind === "solar_breath",
            burnDps: p.burnDps,
            poisonDps: p.poisonDps,
            slow: p.slowDuration,
            stun: p.stunDuration,
          };
          if (p.aoeRadius > 0) {
            this.applyAoEDamage(p.side, p.x, p.y, p.aoeRadius, p.damage, p.targetAir, kb, fx);
            this.spawnRing(p.x, p.y, p.color, p.aoeRadius);
            if (p.kind === "solar_missile" || p.kind === "solar_breath") {
              this.addShake(6);
              this.recordNetEvent({ t: "aoe", x: p.x, y: p.y, c: "#ff5c28" });
              sfx.playExplosion();
            }
          } else {
            this.applyEntityDamage(e, p.damage, p.side, kb, fx);
          }
          p.pierce -= 1;
          if (p.pierce <= 0) {
            expired = true;
            break;
          }
        }
      }

      if (expired) continue;

      const enemyFront = p.side === "left" ? RIGHT_CASTLE_X - CASTLE_FRONT_OFFSET : LEFT_CASTLE_X + CASTLE_FRONT_OFFSET;
      const hitCastle =
        (p.side === "left" && p.x >= enemyFront) || (p.side === "right" && p.x <= enemyFront);
      if (hitCastle && p.y > GROUND_Y - 210 && p.y < GROUND_Y + 10) {
        const enemySide = this.getEnemySide(p.side);
        const armorMult = 1 - (enemySide.castleArmorDr ?? 0);
        const dmg = Math.max(1, Math.round(p.damage * (enemySide.castleShieldTimer > 0 ? 0.45 : 1) * armorMult));
        enemySide.castleHp = Math.max(0, enemySide.castleHp - dmg);
        this.getSide(p.side).damageDealt += dmg;
        if (p.fromCastleBow) this.getSide(p.side).arrowsLanded += 1;
        this.pushText(p.x, p.y - 12, `-${dmg}`, "#ffd166", 0.95);
        this.spawnHitSparks(p.x, p.y, p.color, 5);
        this.addShake(3);
        sfx.playCastleHit();
        continue;
      }

      if (p.y >= GROUND_Y + 8 || p.x < 0 || p.x > WORLD_WIDTH) {
        if (p.aoeRadius > 0) {
          this.applyAoEDamage(p.side, p.x, GROUND_Y - 12, p.aoeRadius, Math.round(p.damage * 0.75), false, 0, {
            burnDps: p.burnDps,
            slow: p.slowDuration,
            stun: p.stunDuration,
          });
          this.spawnRing(p.x, GROUND_Y - 8, p.color, p.aoeRadius);
          if (p.kind === "solar_missile") {
            this.addShake(5);
            sfx.playExplosion();
          }
        }
        continue;
      }

      remaining.push(p);
    }

    this.projectiles = remaining;
  }

  private stepParticlesAndText(dt: number) {
    this.particles = this.particles.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) return false;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === "spark") p.vy += 320 * dt;
      return true;
    });

    this.floatingTexts = this.floatingTexts.filter((f) => {
      f.life -= dt;
      if (f.life <= 0) return false;
      f.y += f.vy * dt;
      return true;
    });
  }

  private stepGuestVisuals(dt: number) {
    for (const st of [this.left, this.right]) {
      if (st.activeEmote) {
        st.activeEmote.timer -= dt;
        if (st.activeEmote.timer <= 0) st.activeEmote = null;
      }
    }
    for (const e of this.entities) {
      e.animTime += dt;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.attackAnim > 0) e.attackAnim = Math.max(0, e.attackAnim - dt * 3.5);
      const target = this.interpTargets.get(e.uid);
      if (target) {
        const alpha = Math.min(1, dt * 16);
        e.x += (target.x - e.x) * alpha;
        e.y += (target.y - e.y) * alpha;
      }
    }
    for (const p of this.projectiles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.stepParticlesAndText(dt);
  }

  private pushText(x: number, y: number, text: string, color: string, scale = 1) {
    if (this.floatingTexts.length > 56) this.floatingTexts.shift();
    this.floatingTexts.push({ x, y, vy: -42, text, color, life: 0.85, maxLife: 0.85, scale });
  }

  private spawnHitSparks(x: number, y: number, color: string, count: number) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 170) this.particles.shift();
      const a = Math.random() * Math.PI * 2;
      const sp = 50 + Math.random() * 140;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 60,
        size: 3 + Math.random() * 3,
        color,
        life: 0.28 + Math.random() * 0.16,
        maxLife: 0.44,
        kind: "spark",
      });
    }
  }

  private spawnDeathParticles(x: number, y: number, color: string) {
    this.spawnHitSparks(x, y, color, 8);
    this.spawnRing(x, y, "#ffffff", 34);
  }

  private spawnRing(x: number, y: number, color: string, radius: number) {
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: radius,
      color,
      life: 0.34,
      maxLife: 0.34,
      kind: "ring",
    });
  }

  private spawnLightningBeam(x: number, y: number, tx: number, ty: number) {
    this.particles.push({
      x,
      y,
      tx,
      ty,
      vx: 0,
      vy: 0,
      size: 4,
      color: "#38d6f5",
      life: 0.22,
      maxLife: 0.22,
      kind: "lightning_beam",
    });
  }

  private recordNetEvent(ev: CompactBattleSnapshot["events"][number]) {
    if (this.pendingNetEvents.length < 18) {
      this.pendingNetEvents.push(ev);
    }
  }

  // --- WebRTC Authoritative Snapshot Export / Guest Apply ---

  exportSnapshot(): CompactBattleSnapshot {
    const events = this.pendingNetEvents;
    this.pendingNetEvents = [];

    const packSide = (s: SideBattleState) => ({
      hp: Math.round(s.castleHp),
      mhp: Math.round(s.castleMaxHp),
      ct: s.castleTier,
      cs: Number(s.castleShieldTimer.toFixed(1)),
      be: Math.round(s.bowEnergy),
      bme: Math.round(s.bowMaxEnergy),
      ba: Number(s.bowAimAngle.toFixed(2)),
      bt: s.bowTier,
      ab: s.autoBowEnabled,
      abc: s.autoBowCooling,
      mn: Math.round(s.mana),
      ml: Math.max(1, s.manaLevel),
      mm: Math.max(100, Math.round(s.maxMana)),
      mr: Math.round(s.manaRegen * (this.suddenDeath ? 2 : 1)),
      mbc: s.manaBoosterCostMult,
      uc: { ...s.unitCooldowns },
      sc: { ...s.skillCooldowns },
      hr: Number(s.heroRespawnCd.toFixed(1)),
      ha: s.heroAlive,
      hm: s.heroManualMode,
      hg: Number(s.hasteGlobalTimer.toFixed(1)),
      em: s.activeEmote ? s.activeEmote.emote : null,
      emt: s.activeEmote ? Number(s.activeEmote.timer.toFixed(1)) : 0,
    });

    return {
      tick: this.tick,
      time: Number(this.time.toFixed(2)),
      suddenDeath: this.suddenDeath,
      winner: this.winner,
      left: packSide(this.left),
      right: packSide(this.right),
      entities: this.entities.map((e) => ({
        u: e.uid,
        s: e.side === "left" ? 0 : 1,
        k: e.kind === "unit" ? 0 : 1,
        id: e.kind === "unit" ? (e.unitId ?? "swordsman") : (e.heroId ?? "classic_hero"),
        lv: e.level,
        t: e.tech,
        ln: e.lane === "ground" ? 0 : 1,
        x: Math.round(e.x),
        y: Math.round(e.y),
        hp: Math.round(e.hp),
        mhp: Math.round(e.maxHp),
        aa: Number(e.attackAnim.toFixed(2)),
        hf: Number(e.hitFlash.toFixed(2)),
        hs: Number(e.heroSkillCd.toFixed(1)),
        sk: e.spriteKey,
        rh: e.renderHeight,
        ac: e.accentColor,
        hb: e.hasteBuffTimer > 0 ? 1 : 0,
        st:
          (e.burnTimer > 0 ? 1 : 0) |
          (e.slowTimer > 0 ? 2 : 0) |
          (e.stunTimer > 0 ? 4 : 0) |
          (e.poisonStacks > 0 ? 8 : 0) |
          (e.invulnTimer > 0 ? 16 : 0) |
          ((e.dashTimer ?? 0) > 0 ? 32 : 0),
        aim: e.kind === "hero" && e.aimAngle !== undefined ? Number(e.aimAngle.toFixed(2)) : undefined,
        af: e.kind === "hero" ? (e.aimFiring ? 1 : 0) : undefined,
        dc: e.kind === "hero" ? Number((e.dashCd ?? 0).toFixed(1)) : undefined,
        dy: e.diveOffsetY && e.diveOffsetY > 1 ? Math.round(e.diveOffsetY) : undefined,
      })),
      projectiles: this.projectiles.map((p) => ({
        u: p.uid,
        s: p.side === "left" ? 0 : 1,
        k: p.kind,
        x: Math.round(p.x),
        y: Math.round(p.y),
        vx: Math.round(p.vx),
        vy: Math.round(p.vy),
        c: p.color,
      })),
      events,
    };
  }

  applySnapshot(snap: CompactBattleSnapshot) {
    this.tick = snap.tick;
    this.time = snap.time;
    this.suddenDeath = snap.suddenDeath;
    this.winner = snap.winner;

    const applySide = (dst: SideBattleState, src: CompactBattleSnapshot["left"]) => {
      if (!src) return;
      if (Number.isFinite(src.hp)) dst.castleHp = src.hp;
      if (Number.isFinite(src.mhp) && src.mhp > 0) dst.castleMaxHp = src.mhp;
      if (src.ct) dst.castleTier = src.ct;
      if (Number.isFinite(src.cs)) dst.castleShieldTimer = src.cs;
      if (Number.isFinite(src.be)) dst.bowEnergy = src.be;
      if (Number.isFinite(src.bme) && src.bme > 0) dst.bowMaxEnergy = src.bme;
      if (Number.isFinite(src.ba)) dst.bowAimAngle = src.ba;
      if (src.bt) dst.bowTier = src.bt;
      if (typeof src.ab === "boolean") dst.autoBowEnabled = src.ab;
      if (typeof src.abc === "boolean") dst.autoBowCooling = src.abc;

      // Hard invariant on Guest mirror: manaLevel never regresses to 0; mana never NaN
      if (Number.isFinite(src.ml) && src.ml >= 1) {
        dst.manaLevel = Math.max(dst.manaLevel, src.ml);
      }
      if (Number.isFinite(src.mm) && src.mm >= 100) dst.maxMana = src.mm;
      if (Number.isFinite(src.mr) && src.mr > 0) dst.manaRegen = src.mr;
      if (Number.isFinite(src.mn) && src.mn >= 0) dst.mana = Math.min(dst.maxMana, src.mn);
      if (Number.isFinite(src.mbc) && src.mbc > 0) dst.manaBoosterCostMult = src.mbc;

      if (src.uc) dst.unitCooldowns = src.uc;
      if (src.sc) dst.skillCooldowns = src.sc;
      if (Number.isFinite(src.hr)) dst.heroRespawnCd = src.hr;
      dst.heroAlive = Boolean(src.ha);
      dst.heroManualMode = Boolean(src.hm);
      if (Number.isFinite(src.hg)) dst.hasteGlobalTimer = src.hg;
      dst.activeEmote = src.em ? { emote: src.em, timer: src.emt } : null;
    };

    applySide(this.left, snap.left);
    applySide(this.right, snap.right);

    const prevMap = new Map(this.entities.map((e) => [e.uid, e]));
    const nextEntities: BattleEntity[] = [];
    this.interpTargets.clear();

    for (const ce of snap.entities) {
      const existing = prevMap.get(ce.u);
      this.interpTargets.set(ce.u, { x: ce.x, y: ce.y });
      if (existing) {
        existing.hp = ce.hp;
        existing.maxHp = ce.mhp;
        existing.attackAnim = ce.aa;
        existing.hitFlash = ce.hf;
        existing.heroSkillCd = ce.hs;
        existing.hasteBuffTimer = ce.hb > 0 ? 1 : 0;
        existing.burnTimer = ce.st & 1 ? 1 : 0;
        existing.slowTimer = ce.st & 2 ? 1 : 0;
        existing.stunTimer = ce.st & 4 ? 1 : 0;
        existing.poisonStacks = ce.st & 8 ? 1 : 0;
        existing.invulnTimer = ce.st & 16 ? 1 : 0;
        existing.dashTimer = ce.st & 32 ? 0.2 : 0;
        if (ce.aim !== undefined) existing.aimAngle = ce.aim;
        if (ce.af !== undefined) existing.aimFiring = ce.af === 1;
        if (ce.dc !== undefined) existing.dashCd = ce.dc;
        existing.diveOffsetY = ce.dy ?? 0;
        if (Math.abs(existing.x - ce.x) > 150) {
          existing.x = ce.x;
          existing.y = ce.y;
        }
        nextEntities.push(existing);
      } else {
        nextEntities.push({
          uid: ce.u,
          side: ce.s === 0 ? "left" : "right",
          kind: ce.k === 0 ? "unit" : "hero",
          unitId: ce.k === 0 ? (ce.id as UnitId) : undefined,
          heroId: ce.k === 1 ? (ce.id as BattleEntity["heroId"]) : undefined,
          level: ce.lv,
          tech: ce.t,
          lane: ce.ln === 0 ? "ground" : "air",
          x: ce.x,
          y: ce.y,
          vx: 0,
          hp: ce.hp,
          maxHp: ce.mhp,
          atk: 0,
          critChance: 0.1,
          defReduction: 0,
          range: 40,
          speed: 60,
          attackRate: 1,
          attackCd: 0,
          targetAir: false,
          kbResist: 0,
          hitFlash: ce.hf,
          animTime: Math.random() * 5,
          attackAnim: ce.aa,
          auraTimer: 0,
          healTimer: 0,
          hasteBuffTimer: ce.hb > 0 ? 1 : 0,
          burnTimer: ce.st & 1 ? 1 : 0,
          burnDps: 0,
          burnTickAcc: 0,
          poisonStacks: ce.st & 8 ? 1 : 0,
          poisonTimer: ce.st & 8 ? 1 : 0,
          poisonDpsPerStack: 0,
          poisonTickAcc: 0,
          slowTimer: ce.st & 2 ? 1 : 0,
          stunTimer: ce.st & 4 ? 1 : 0,
          invulnTimer: ce.st & 16 ? 1 : 0,
          heroSkillCd: ce.hs,
          heroSkillLevel: 1,
          dashTimer: ce.st & 32 ? 0.2 : 0,
          dashCd: ce.dc ?? 0,
          aimAngle: ce.aim,
          aimFiring: ce.af === 1,
          diveOffsetY: ce.dy ?? 0,
          spriteKey: ce.sk,
          renderHeight: ce.rh,
          accentColor: ce.ac,
        });
      }
    }
    this.entities = nextEntities;

    this.projectiles = snap.projectiles.map((cp) => ({
      uid: cp.u,
      side: cp.s === 0 ? "left" : "right",
      kind: cp.k,
      x: cp.x,
      y: cp.y,
      vx: cp.vx,
      vy: cp.vy,
      gravity:
        cp.k === "bow_arrow" || cp.k === "arrow" || cp.k === "fire_arrow" || cp.k === "frost_arrow" ? 420 : 0,
      damage: 0,
      aoeRadius: 0,
      targetAir: true,
      pierce: 1,
      color: cp.c,
      life: 1,
      hitIds: [],
    }));

    for (const ev of snap.events) {
      if (ev.t === "aoe") {
        this.spawnRing(ev.x, ev.y, ev.c || "#ff5722", 120);
        this.spawnHitSparks(ev.x, ev.y, ev.c || "#ffb703", 10);
        this.addShake(7);
        sfx.playExplosion();
      } else if (ev.t === "bolt" && ev.tx !== undefined && ev.ty !== undefined) {
        this.spawnLightningBeam(ev.x, ev.y, ev.tx, ev.ty);
        sfx.playLightning();
      } else if (ev.t === "skill" || ev.t === "heal") {
        this.spawnRing(ev.x, ev.y, ev.c || "#4dd2ff", 78);
        if (ev.v) this.pushText(ev.x, ev.y - 25, ev.v, ev.c || "#ffd166", 1.15);
        sfx.playManaChime();
      } else if (ev.t === "bow") {
        sfx.playBowTwang();
      } else if (ev.t === "death") {
        this.spawnDeathParticles(ev.x, ev.y, ev.c || "#ffffff");
        sfx.playUnitDeath();
      } else if (ev.t === "shake") {
        this.addShake(3.5);
        sfx.playCastleHit();
      } else if (ev.t === "sudden_death") {
        this.addShake(9);
        this.pushText(ev.x, ev.y, "SOLAR OVERDRIVE! 2x MANA!", "#ff5c28", 1.45);
        sfx.playSuddenDeath();
        sfx.playMusic("intense");
      } else if (ev.t === "physical" && ev.v) {
        spawnPhysicalAttackVfx(
          (p) => this.particles.push(p),
          (x, y, c, r) => this.spawnRing(x, y, c, r),
          ev.v as PhysicalAttackStyle,
          ev.x,
          ev.y,
          ev.tx ?? 1,
          ev.c || "#ffd166"
        );
      }
    }
  }

  getSummaryStats(): MatchSummaryStats {
    return {
      durationSec: Math.round(this.time),
      leftSpawned: this.left.unitsSpawned,
      rightSpawned: this.right.unitsSpawned,
      leftKilled: this.left.unitsKilled,
      rightKilled: this.right.unitsKilled,
      leftArrowsLanded: this.left.arrowsLanded,
      rightArrowsLanded: this.right.arrowsLanded,
      leftDamage: Math.round(this.left.damageDealt),
      rightDamage: Math.round(this.right.damageDealt),
      leftCastleHp: Math.round(this.left.castleHp),
      leftCastleMaxHp: Math.round(this.left.castleMaxHp),
      rightCastleHp: Math.round(this.right.castleHp),
      rightCastleMaxHp: Math.round(this.right.castleMaxHp),
      leftKillGold: this.left.killGoldEarned,
      rightKillGold: this.right.killGoldEarned,
      suddenDeathTriggered: this.suddenDeath,
    };
  }
}
