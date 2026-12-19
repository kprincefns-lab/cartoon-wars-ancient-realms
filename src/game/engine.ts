import { sfx } from "./audio";
import {
  AIR_Y,
  CASTLE_FRONT_OFFSET,
  computeCastleMetrics,
  computeHeroStats,
  computeUnitStats,
  GROUND_Y,
  HEROES,
  LEFT_CASTLE_X,
  MANA_LEVELS,
  RIGHT_CASTLE_X,
  SKILLS,
  UNITS,
  WORLD_WIDTH,
} from "./data";
import {
  ArenaId,
  BattleEntity,
  BattleParticle,
  BattleProjectile,
  CompactBattleSnapshot,
  FloatingText,
  GameMode,
  MatchSummaryStats,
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
  isGuestMirror?: boolean; // true when Guest phone renders Host snapshots
}

export class BattleEngine {
  readonly mode: GameMode;
  readonly arena: ArenaId;
  readonly aiEnabled: boolean;
  readonly isGuestMirror: boolean;
  private aiIntervalSec: number;
  private aiSpawnTimer = 1.6;
  private aiBowTimer = 2.4;
  private aiSkillTimer = 9.0;

  tick = 0;
  time = 0;
  winner: Side | null = null;
  nextUid = 1;

  left: SideBattleState;
  right: SideBattleState;

  entities: BattleEntity[] = [];
  projectiles: BattleProjectile[] = [];
  particles: BattleParticle[] = [];
  floatingTexts: FloatingText[] = [];

  // Snapshot event queue for WebRTC broadcast
  private pendingNetEvents: CompactBattleSnapshot["events"] = [];
  // Guest interpolation targets
  private interpTargets = new Map<number, { x: number; y: number }>();

  constructor(cfg: EngineConfig) {
    this.mode = cfg.mode;
    this.arena = cfg.arena;
    this.aiEnabled = cfg.aiEnabled;
    this.aiIntervalSec = cfg.aiIntervalSec ?? 2.5;
    this.isGuestMirror = Boolean(cfg.isGuestMirror);

    this.left = this.createSideState("left", cfg.leftLoadout);
    this.right = this.createSideState("right", cfg.rightLoadout);

    // In Hero Raid or PvP Hero Duel, immediately summon both heroes in the center arena!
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
      loadout.bowRateLv
    );
    const isHeroMode = this.mode === "hero_raid" || this.mode === "pvp_hero";
    const maxHp = isHeroMode ? Math.round(cm.maxHp * 0.7) : cm.maxHp;
    const m0 = MANA_LEVELS[0];
    return {
      side,
      name: loadout.name,
      castleHp: maxHp,
      castleMaxHp: maxHp,
      castleTier: cm.tier,
      castleShieldTimer: 0,
      bowDamage: cm.bowDamage,
      bowRangeSpeed: cm.bowRangeSpeed,
      bowRateRegen: cm.bowRateRegen,
      bowMultiShot: cm.bowMultiShot,
      bowEnergy: 100,
      bowAimAngle: side === "left" ? -0.45 : Math.PI + 0.45,
      mana: 95,
      manaLevel: 1,
      maxMana: m0.maxMana,
      manaRegen: m0.regen,
      unitCooldowns: {},
      skillCooldowns: {},
      heroRespawnCd: 0,
      heroAlive: false,
      heroManualMode: false,
      hasteGlobalTimer: 0,
      unitsSpawned: 0,
      unitsKilled: 0,
      damageDealt: 0,
      loadout,
    };
  }

  getSide(side: Side): SideBattleState {
    return side === "left" ? this.left : this.right;
  }

  getEnemySide(side: Side): SideBattleState {
    return side === "left" ? this.right : this.left;
  }

  // --- Commands (callable locally or from WebRTC Host handler) ---

  spawnUnit(side: Side, unitId: UnitId): boolean {
    if (this.winner || this.isGuestMirror) return false;
    const st = this.getSide(side);
    const entry = st.loadout.deck.find((d) => d.id === unitId);
    if (!entry) return false;
    const def = UNITS[unitId];
    const stats = computeUnitStats(unitId, entry.level, entry.tech);
    if ((st.unitCooldowns[unitId] ?? 0) > 0) return false;
    if (st.mana < stats.manaCost) return false;

    st.mana -= stats.manaCost;
    st.unitCooldowns[unitId] = stats.cooldown;
    st.unitsSpawned += 1;

    const spawnX = side === "left" ? LEFT_CASTLE_X + CASTLE_FRONT_OFFSET + 6 : RIGHT_CASTLE_X - CASTLE_FRONT_OFFSET - 6;
    const yJitter = def.lane === "ground" ? (Math.random() - 0.5) * 14 : (Math.random() - 0.5) * 28;
    const y = (def.lane === "ground" ? GROUND_Y : AIR_Y) + yJitter;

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
      defReduction: entry.tech === 3 ? 0.14 : entry.tech === 2 ? 0.07 : 0,
      range: def.range,
      speed: def.speed * (entry.tech === 3 ? 1.08 : 1),
      attackRate: def.attackRate * (entry.tech === 3 ? 1.12 : entry.tech === 2 ? 1.05 : 1),
      attackCd: 0.15,
      targetAir: def.targetAir,
      kbResist: def.kbResist,
      hitFlash: 0,
      animTime: Math.random() * 6,
      attackAnim: 0,
      auraTimer: 0.6,
      healTimer: 2.2,
      hasteBuffTimer: 0,
      heroSkillCd: 0,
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
    const cur = MANA_LEVELS[st.manaLevel - 1];
    if (st.mana < cur.upgradeCost) return false;
    st.mana -= cur.upgradeCost;
    st.manaLevel += 1;
    const next = MANA_LEVELS[st.manaLevel - 1];
    st.maxMana = next.maxMana;
    st.manaRegen = next.regen;

    const cx = side === "left" ? LEFT_CASTLE_X + 20 : RIGHT_CASTLE_X - 20;
    this.pushText(cx, GROUND_Y - 145, `MANA LV.${st.manaLevel}!`, "#4dd2ff", 1.25);
    this.spawnRing(cx, GROUND_Y - 120, "#4dd2ff", 58);
    this.recordNetEvent({ t: "skill", x: cx, y: GROUND_Y - 120, c: "#4dd2ff", v: `MANA LV.${st.manaLevel}!` });
    sfx.playManaChime();
    return true;
  }

  fireCastleBow(side: Side, angle: number, power = 1): boolean {
    if (this.winner || this.isGuestMirror) return false;
    const st = this.getSide(side);
    if (st.bowEnergy < 26) return false;
    st.bowEnergy = Math.max(0, st.bowEnergy - 28);
    st.bowAimAngle = angle;

    const clampedPower = Math.max(0.45, Math.min(1.15, power));
    const turretX = side === "left" ? LEFT_CASTLE_X + 34 : RIGHT_CASTLE_X - 34;
    const turretY = GROUND_Y - 146;
    const baseSpeed = st.bowRangeSpeed * clampedPower;

    const shots = st.bowMultiShot;
    for (let i = 0; i < shots; i++) {
      const spread = shots === 1 ? 0 : (i - (shots - 1) / 2) * 0.065;
      const a = angle + spread;
      this.projectiles.push({
        uid: this.nextUid++,
        side,
        kind: "bow_arrow",
        x: turretX,
        y: turretY,
        vx: Math.cos(a) * baseSpeed,
        vy: Math.sin(a) * baseSpeed,
        gravity: 540,
        damage: Math.round(st.bowDamage * (shots > 1 ? 0.86 : 1)),
        aoeRadius: st.loadout.bowDamageLv >= 6 ? 34 : 0,
        targetAir: true,
        pierce: st.loadout.bowDamageLv >= 9 ? 2 : 1,
        color: side === "left" ? "#ffd166" : "#ff6b6b",
        life: 3.4,
        hitIds: [],
      });
    }

    this.recordNetEvent({ t: "bow", x: turretX, y: turretY });
    sfx.playBowTwang();
    return true;
  }

  summonHero(side: Side, manualMode?: boolean): boolean {
    if (this.winner || this.isGuestMirror) return false;
    const st = this.getSide(side);
    if (st.heroAlive || st.heroRespawnCd > 0) return false;
    const hLoad = st.loadout.hero;
    const def = HEROES[hLoad.id];
    const stats = computeHeroStats(hLoad.id, hLoad.level, hLoad.stats);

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
      defReduction: stats.defReduction,
      range: def.range,
      speed: stats.speed,
      attackRate: def.attackRate,
      attackCd: 0.1,
      targetAir: def.targetAir,
      kbResist: 0.72,
      hitFlash: 0,
      animTime: 0,
      attackAnim: 0,
      auraTimer: 0,
      healTimer: 0,
      hasteBuffTimer: 0,
      heroSkillCd: 2.0,
      spriteKey: def.spriteKey,
      renderHeight: def.renderHeight,
      accentColor: def.accentColor,
      manualControl: isManual,
      moveDir: 0,
    });

    this.pushText(spawnX, GROUND_Y - 105, `${def.name.toUpperCase()}!`, "#ffd166", 1.2);
    this.spawnRing(spawnX, GROUND_Y - 35, def.accentColor, 72);
    this.recordNetEvent({ t: "skill", x: spawnX, y: GROUND_Y - 35, c: def.accentColor, v: def.name });
    sfx.playWarDrum();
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
    if (triggerAttack && hero.attackCd <= 0) {
      this.performHeroManualAttack(hero);
    }
    if (triggerSkill && hero.heroSkillCd <= 0) {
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

    st.mana -= def.manaCost;
    st.skillCooldowns[skillId] = def.cooldown;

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
      // Find densest enemy cluster X or default midfield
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
          this.applyEntityDamage(t, dmg, side, dir * 120);
          this.spawnLightningBeam(t.x + (Math.random() - 0.5) * 30, 10, t.x, t.y - 24);
          this.recordNetEvent({ t: "bolt", x: t.x, y: 10, tx: t.x, ty: t.y - 24, c: "#38d6f5" });
        }
      }
      sfx.playLightning();
      return true;
    }

    return false;
  }

  // --- Main Fixed-Timestep Simulation ---

  step(dt: number) {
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

    this.stepSideEconomy(this.left, dt);
    this.stepSideEconomy(this.right, dt);

    if (this.aiEnabled) {
      this.stepAI(dt);
    }

    this.stepEntities(dt);
    this.stepProjectiles(dt);
    this.stepParticlesAndText(dt);

    // Check victory
    if (this.left.castleHp <= 0) {
      this.left.castleHp = 0;
      this.winner = "right";
      sfx.playVictory(false);
    } else if (this.right.castleHp <= 0) {
      this.right.castleHp = 0;
      this.winner = "left";
      sfx.playVictory(true);
    }
  }

  private stepSideEconomy(st: SideBattleState, dt: number) {
    st.mana = Math.min(st.maxMana, st.mana + st.manaRegen * dt);
    st.bowEnergy = Math.min(100, st.bowEnergy + st.bowRateRegen * dt);
    if (st.castleShieldTimer > 0) st.castleShieldTimer = Math.max(0, st.castleShieldTimer - dt);
    if (st.hasteGlobalTimer > 0) st.hasteGlobalTimer = Math.max(0, st.hasteGlobalTimer - dt);
    if (st.heroRespawnCd > 0) st.heroRespawnCd = Math.max(0, st.heroRespawnCd - dt);

    for (const k of Object.keys(st.unitCooldowns)) {
      if (st.unitCooldowns[k] > 0) st.unitCooldowns[k] = Math.max(0, st.unitCooldowns[k] - dt);
    }
    for (const k of Object.keys(st.skillCooldowns)) {
      if (st.skillCooldowns[k] > 0) st.skillCooldowns[k] = Math.max(0, st.skillCooldowns[k] - dt);
    }
  }

  private stepAI(dt: number) {
    const st = this.right;

    // Auto-summon Enemy Hero when ready
    if (!st.heroAlive && st.heroRespawnCd <= 0 && this.time > 4) {
      this.summonHero("right", false);
    }

    // Upgrade Mana Tower smartly when safe
    if (st.manaLevel < 5 && this.time > st.manaLevel * 18) {
      const cost = MANA_LEVELS[st.manaLevel - 1].upgradeCost;
      if (st.mana >= cost + 55) {
        this.upgradeMana("right");
      }
    }

    // Spawn units
    this.aiSpawnTimer -= dt;
    if (this.aiSpawnTimer <= 0) {
      this.aiSpawnTimer = this.aiIntervalSec * (0.78 + Math.random() * 0.45);
      const affordable = st.loadout.deck.filter((d) => {
        const u = UNITS[d.id];
        return st.mana >= u.manaCost && (st.unitCooldowns[d.id] ?? 0) <= 0;
      });
      if (affordable.length > 0) {
        // Weight slightly toward stronger units as mana grows
        const pick = affordable[Math.floor(Math.random() * affordable.length)];
        this.spawnUnit("right", pick.id);
      }
    }

    // Enemy castle bow firing when player units get close
    this.aiBowTimer -= dt;
    if (this.aiBowTimer <= 0 && st.bowEnergy >= 32) {
      const threats = this.entities.filter((e) => e.side === "left" && e.x > RIGHT_CASTLE_X - 740);
      if (threats.length > 0) {
        const t = threats[0];
        const dx = t.x - (RIGHT_CASTLE_X - 34);
        const dy = t.y - 24 - (GROUND_Y - 146);
        const dist = Math.max(120, Math.abs(dx));
        // Compute rough ballistic launch angle to the left
        const elev = -Math.min(0.62, Math.max(0.18, dist / 1450));
        const angle = Math.PI - elev + (dy > 0 ? 0.04 : -0.08);
        this.fireCastleBow("right", angle, Math.min(1.05, Math.max(0.55, dist / 620)));
        this.aiBowTimer = 1.85 + Math.random() * 0.9;
      } else {
        this.aiBowTimer = 0.8;
      }
    }

    // Occasional AI skill cast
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
      if (e.heroSkillCd > 0) e.heroSkillCd = Math.max(0, e.heroSkillCd - dt);

      // Knockback velocity decay
      if (Math.abs(e.vx) > 2) {
        e.x += e.vx * dt;
        e.vx *= Math.pow(0.04, dt);
      } else {
        e.vx = 0;
      }

      const mySideState = this.getSide(e.side);
      const dir = e.side === "left" ? 1 : -1;
      const hasteMult = mySideState.hasteGlobalTimer > 0 || e.hasteBuffTimer > 0 ? 1.42 : 1.0;

      // Support unit passives: Drummer aura & Angel heal pulse
      if (e.kind === "unit" && e.unitId) {
        const def = UNITS[e.unitId];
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

      // Manual Hero Direct Control branch
      if (e.kind === "hero" && e.manualControl) {
        const move = e.moveDir ?? 0;
        if (move !== 0) {
          e.x += move * e.speed * hasteMult * dt;
        }
        // Auto-attack if standing right next to enemy and player isn't holding move away
        const target = this.findNearestTarget(e);
        if (target && e.attackCd <= 0 && move === 0) {
          this.executeEntityAttack(e, target, hasteMult);
        }
        e.x = Math.max(LEFT_CASTLE_X + 60, Math.min(RIGHT_CASTLE_X - 60, e.x));
        continue;
      }

      // Autonomous AI Hero skill auto-cast
      if (e.kind === "hero" && !e.manualControl && e.heroSkillCd <= 0) {
        const nearEnemies = this.entities.filter((o) => o.side !== e.side && o.hp > 0 && Math.abs(o.x - e.x) < e.range + 90);
        if (nearEnemies.length >= 1) {
          this.performHeroSkill(e);
        }
      }

      // Standard Tug-of-War target acquisition
      const enemyCastleFront =
        e.side === "left" ? RIGHT_CASTLE_X - CASTLE_FRONT_OFFSET : LEFT_CASTLE_X + CASTLE_FRONT_OFFSET;
      const distToCastle = Math.abs(enemyCastleFront - e.x);
      const target = this.findNearestTarget(e);

      if (target) {
        if (e.attackCd <= 0) {
          this.executeEntityAttack(e, target, hasteMult);
        }
      } else if (distToCastle <= e.range + 12) {
        if (e.attackCd <= 0) {
          this.executeCastleAttack(e, hasteMult);
        }
      } else {
        e.x += dir * e.speed * hasteMult * dt;
      }

      // Keep inside world bounds
      e.x = Math.max(LEFT_CASTLE_X + 55, Math.min(RIGHT_CASTLE_X - 55, e.x));
    }

    // Remove dead entities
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
          this.spawnDeathParticles(e.x, e.y - e.renderHeight * 0.45, e.accentColor);
          this.recordNetEvent({ t: "death", x: e.x, y: e.y - 25, c: e.accentColor });
        }
      }
      this.entities = this.entities.filter((e) => !deadUids.has(e.uid));
    }
  }

  private findNearestTarget(attacker: BattleEntity): BattleEntity | null {
    const dir = attacker.side === "left" ? 1 : -1;
    let best: BattleEntity | null = null;
    let bestDist = Infinity;

    for (const other of this.entities) {
      if (other.side === attacker.side || other.hp <= 0) continue;
      if (other.lane === "air" && !attacker.targetAir) continue;
      const dx = (other.x - attacker.x) * dir;
      // Allow slight overlap behind (-28px) for melee clashes
      if (dx < -28 || dx > attacker.range) continue;
      const absD = Math.abs(other.x - attacker.x);
      if (absD < bestDist) {
        bestDist = absD;
        best = other;
      }
    }
    return best;
  }

  private executeEntityAttack(attacker: BattleEntity, target: BattleEntity, hasteMult: number) {
    attacker.attackCd = 1 / (attacker.attackRate * hasteMult);
    attacker.attackAnim = 1.0;

    const dir = attacker.side === "left" ? 1 : -1;
    const def = attacker.unitId ? UNITS[attacker.unitId] : null;
    const dmgBoost = attacker.hasteBuffTimer > 0 ? 1.18 : 1.0;
    const finalAtk = Math.round(attacker.atk * dmgBoost);

    // Suicide Bomber detonation!
    if (def?.suicideBomber) {
      this.applyAoEDamage(attacker.side, target.x, target.y, def.aoeRadius ?? 110, finalAtk, true, dir * 210);
      this.spawnRing(target.x, target.y - 20, "#ff5722", def.aoeRadius ?? 110);
      this.recordNetEvent({ t: "aoe", x: target.x, y: target.y - 20, c: "#ff5722" });
      sfx.playExplosion();
      attacker.hp = 0;
      return;
    }

    // Ranged projectile unit or ranged hero
    const projKind = def?.projectileType ?? (attacker.range > 130 ? (attacker.heroId === "mali_sage" ? "lightning" : "bullet") : null);
    if (projKind) {
      const startX = attacker.x + dir * 20;
      const startY = attacker.y - attacker.renderHeight * 0.55;
      const tx = target.x;
      const ty = target.y - target.renderHeight * 0.45;

      if (projKind === "lightning") {
        // Instant AoE lightning strike
        this.spawnLightningBeam(startX, startY, tx, ty);
        this.applyAoEDamage(attacker.side, tx, ty, def?.aoeRadius ?? 82, finalAtk, true, dir * 75);
        this.recordNetEvent({ t: "bolt", x: startX, y: startY, tx, ty, c: "#38d6f5" });
        sfx.playLightning();
      } else {
        const dx = tx - startX;
        const dy = ty - startY;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const speed = projKind === "bullet" ? 660 : 480;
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
        });
        if (projKind === "bullet") sfx.playGunshot();
        else sfx.playBowTwang();
      }
      return;
    }

    // Melee strike (single or Golem AoE slam)
    if (def?.aoeRadius) {
      this.applyAoEDamage(attacker.side, target.x, target.y, def.aoeRadius, finalAtk, false, dir * 160);
      this.spawnRing(target.x, target.y - 12, attacker.accentColor, def.aoeRadius);
      sfx.playExplosion();
    } else {
      this.applyEntityDamage(target, finalAtk, attacker.side, dir * 85);
      sfx.playSwordClash();
    }
  }

  private executeCastleAttack(attacker: BattleEntity, hasteMult: number) {
    attacker.attackCd = 1 / (attacker.attackRate * hasteMult);
    attacker.attackAnim = 1.0;

    const enemySide = this.getEnemySide(attacker.side);
    const shieldMult = enemySide.castleShieldTimer > 0 ? 0.45 : 1.0;
    const def = attacker.unitId ? UNITS[attacker.unitId] : null;
    const dmg = Math.max(1, Math.round(attacker.atk * shieldMult));

    enemySide.castleHp = Math.max(0, enemySide.castleHp - dmg);
    this.getSide(attacker.side).damageDealt += dmg;

    const hitX = attacker.side === "left" ? RIGHT_CASTLE_X - CASTLE_FRONT_OFFSET : LEFT_CASTLE_X + CASTLE_FRONT_OFFSET;
    this.pushText(hitX, GROUND_Y - 120, `-${dmg}`, "#ff4d4d", 1.05);
    this.spawnHitSparks(hitX, GROUND_Y - 75, "#ffd166", 6);
    sfx.playSwordClash();

    if (def?.suicideBomber) {
      this.spawnRing(hitX, GROUND_Y - 60, "#ff5722", 110);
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
      // Whiff swing animation
      hero.attackAnim = 1.0;
      hero.attackCd = 0.35;
      sfx.playSwordClash();
    }
  }

  private performHeroSkill(hero: BattleEntity) {
    if (!hero.heroId) return;
    const def = HEROES[hero.heroId];
    const st = this.getSide(hero.side);
    const stats = computeHeroStats(hero.heroId, hero.level, st.loadout.hero.stats);
    hero.heroSkillCd = def.skillCooldown;
    hero.attackAnim = 1.0;

    const dir = hero.side === "left" ? 1 : -1;
    const skillDmg = Math.round(hero.atk * 2.25 * stats.skillPower);

    this.pushText(hero.x, hero.y - 110, def.skillName.toUpperCase() + "!", def.accentColor, 1.2);
    this.spawnRing(hero.x, hero.y - 36, def.accentColor, 125);
    this.recordNetEvent({ t: "skill", x: hero.x, y: hero.y - 36, c: def.accentColor, v: def.skillName });

    if (hero.heroId === "classic_hero") {
      this.applyAoEDamage(hero.side, hero.x, hero.y, 140, skillDmg, true, dir * 190);
      sfx.playSwordClash();
    } else if (hero.heroId === "aztec_jaguar") {
      hero.x = Math.max(LEFT_CASTLE_X + 70, Math.min(RIGHT_CASTLE_X - 70, hero.x + dir * 125));
      this.applyAoEDamage(hero.side, hero.x, hero.y, 130, skillDmg, true, dir * 210);
      sfx.playExplosion();
    } else if (hero.heroId === "zulu_lion") {
      const heal = Math.round(hero.maxHp * 0.16);
      hero.hp = Math.min(hero.maxHp, hero.hp + heal);
      this.pushText(hero.x, hero.y - 84, `+${heal}`, "#4ade80", 1.0);
      this.applyAoEDamage(hero.side, hero.x + dir * 60, hero.y, 150, Math.round(skillDmg * 0.9), false, dir * 260);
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
        });
      }
      sfx.playGunshot();
    } else if (hero.heroId === "mali_sage") {
      const enemies = this.entities
        .filter((o) => o.side !== hero.side && o.hp > 0)
        .sort((a, b) => Math.abs(a.x - hero.x) - Math.abs(b.x - hero.x))
        .slice(0, 4);
      for (const t of enemies) {
        this.applyEntityDamage(t, Math.round(skillDmg * 0.85), hero.side, dir * 100);
        this.spawnLightningBeam(hero.x, hero.y - 70, t.x, t.y - 25);
        this.recordNetEvent({ t: "bolt", x: hero.x, y: hero.y - 70, tx: t.x, ty: t.y - 25, c: "#38d6f5" });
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
    knockbackVx: number
  ) {
    for (const other of this.entities) {
      if (other.side === attackerSide || other.hp <= 0) continue;
      if (other.lane === "air" && !hitAir) continue;
      const d = Math.hypot(other.x - cx, (other.y - 24) - cy);
      if (d <= radius) {
        this.applyEntityDamage(other, damage, attackerSide, knockbackVx);
      }
    }
  }

  private applyEntityDamage(target: BattleEntity, rawDamage: number, attackerSide: Side, knockbackVx: number) {
    const dmg = Math.max(1, Math.round(rawDamage * (1 - target.defReduction)));
    target.hp -= dmg;
    target.hitFlash = 0.13;
    target.vx += knockbackVx * (1 - target.kbResist);
    this.getSide(attackerSide).damageDealt += dmg;

    this.pushText(target.x + (Math.random() - 0.5) * 14, target.y - target.renderHeight - 4, `${dmg}`, "#ffffff", 0.9);
    this.spawnHitSparks(target.x, target.y - target.renderHeight * 0.5, target.accentColor, 4);
  }

  private stepProjectiles(dt: number) {
    const remaining: BattleProjectile[] = [];

    for (const p of this.projectiles) {
      p.life -= dt;
      if (p.life <= 0) continue;

      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      let expired = false;

      // Meteor ground impact
      if (p.kind === "meteor" && p.y >= GROUND_Y - 12) {
        this.applyAoEDamage(p.side, p.x, GROUND_Y - 25, p.aoeRadius, p.damage, true, (p.side === "left" ? 1 : -1) * 230);
        this.spawnRing(p.x, GROUND_Y - 15, "#ff5722", p.aoeRadius);
        this.spawnHitSparks(p.x, GROUND_Y - 20, "#ffb703", 16);
        this.recordNetEvent({ t: "aoe", x: p.x, y: GROUND_Y - 15, c: "#ff5722" });
        sfx.playExplosion();
        continue;
      }

      // Entity hit test
      for (const e of this.entities) {
        if (e.side === p.side || e.hp <= 0 || p.hitIds.includes(e.uid)) continue;
        if (e.lane === "air" && !p.targetAir) continue;
        const hitW = e.kind === "hero" ? 34 : 26;
        const hitTop = e.y - e.renderHeight;
        if (Math.abs(p.x - e.x) <= hitW && p.y >= hitTop - 10 && p.y <= e.y + 10) {
          p.hitIds.push(e.uid);
          if (p.aoeRadius > 0) {
            this.applyAoEDamage(p.side, p.x, p.y, p.aoeRadius, p.damage, p.targetAir, Math.sign(p.vx) * 90);
            this.spawnRing(p.x, p.y, p.color, p.aoeRadius);
          } else {
            this.applyEntityDamage(e, p.damage, p.side, Math.sign(p.vx) * 65);
          }
          p.pierce -= 1;
          if (p.pierce <= 0) {
            expired = true;
            break;
          }
        }
      }

      if (expired) continue;

      // Enemy castle hit test for bow arrows
      const enemyFront = p.side === "left" ? RIGHT_CASTLE_X - CASTLE_FRONT_OFFSET : LEFT_CASTLE_X + CASTLE_FRONT_OFFSET;
      const hitCastle =
        (p.side === "left" && p.x >= enemyFront) || (p.side === "right" && p.x <= enemyFront);
      if (hitCastle && p.y > GROUND_Y - 210 && p.y < GROUND_Y + 10) {
        const enemySide = this.getEnemySide(p.side);
        const dmg = Math.max(1, Math.round(p.damage * (enemySide.castleShieldTimer > 0 ? 0.45 : 1)));
        enemySide.castleHp = Math.max(0, enemySide.castleHp - dmg);
        this.getSide(p.side).damageDealt += dmg;
        this.pushText(p.x, p.y - 12, `-${dmg}`, "#ffd166", 0.95);
        this.spawnHitSparks(p.x, p.y, "#ffd166", 5);
        continue;
      }

      // Ground stick/expire
      if (p.y >= GROUND_Y + 8 || p.x < 0 || p.x > WORLD_WIDTH) {
        if (p.aoeRadius > 0) {
          this.applyAoEDamage(p.side, p.x, GROUND_Y - 12, p.aoeRadius, Math.round(p.damage * 0.75), false, 0);
          this.spawnRing(p.x, GROUND_Y - 8, p.color, p.aoeRadius);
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
    // Smoothly interpolate entity positions toward latest Host snapshot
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

  // --- Effects Helpers ---

  private pushText(x: number, y: number, text: string, color: string, scale = 1) {
    if (this.floatingTexts.length > 48) this.floatingTexts.shift();
    this.floatingTexts.push({ x, y, vy: -42, text, color, life: 0.85, maxLife: 0.85, scale });
  }

  private spawnHitSparks(x: number, y: number, color: string, count: number) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 140) this.particles.shift();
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
    if (this.pendingNetEvents.length < 16) {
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
      ba: Number(s.bowAimAngle.toFixed(2)),
      mn: Math.round(s.mana),
      ml: s.manaLevel,
      mm: s.maxMana,
      mr: s.manaRegen,
      uc: { ...s.unitCooldowns },
      sc: { ...s.skillCooldowns },
      hr: Number(s.heroRespawnCd.toFixed(1)),
      ha: s.heroAlive,
      hm: s.heroManualMode,
      hg: Number(s.hasteGlobalTimer.toFixed(1)),
    });

    return {
      tick: this.tick,
      time: Number(this.time.toFixed(2)),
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
    this.winner = snap.winner;

    const applySide = (dst: SideBattleState, src: CompactBattleSnapshot["left"]) => {
      dst.castleHp = src.hp;
      dst.castleMaxHp = src.mhp;
      dst.castleTier = src.ct;
      dst.castleShieldTimer = src.cs;
      dst.bowEnergy = src.be;
      dst.bowAimAngle = src.ba;
      dst.mana = src.mn;
      dst.manaLevel = src.ml;
      dst.maxMana = src.mm;
      dst.manaRegen = src.mr;
      dst.unitCooldowns = src.uc;
      dst.skillCooldowns = src.sc;
      dst.heroRespawnCd = src.hr;
      dst.heroAlive = src.ha;
      dst.heroManualMode = src.hm;
      dst.hasteGlobalTimer = src.hg;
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
        // Snap if too far apart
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
          heroSkillCd: ce.hs,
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
      gravity: cp.k === "bow_arrow" || cp.k === "arrow" ? 420 : 0,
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
      leftDamage: Math.round(this.left.damageDealt),
      rightDamage: Math.round(this.right.damageDealt),
    };
  }
}
