import { CampaignStageConfig } from "@/data/campaignStages";
import { sfx } from "@/game/audio";
import {
  AIR_Y,
  CASTLE_FRONT_OFFSET,
  computeUnitStats,
  GROUND_Y,
  RIGHT_CASTLE_X,
  UNITS,
} from "@/game/data";
import type { BattleEngine } from "@/game/engine";
import { triggerHaptic } from "@/lib/device";
import { UnitId } from "@/game/types";

export class CampaignAIDirector {
  private stage: CampaignStageConfig;
  private spawnTimer = 1.6;
  private skillTimer: number;
  private firedWaveIndices = new Set<number>();
  private bossSpawned = false;

  constructor(stage: CampaignStageConfig) {
    this.stage = stage;
    this.skillTimer = stage.aiSkillCooldown > 0 ? Math.max(7, stage.aiSkillCooldown * 0.65) : 9999;
  }

  initEngineOverrides(engine: BattleEngine) {
    const right = engine.right;
    right.castleHp = this.stage.enemyCastleHp;
    right.castleMaxHp = this.stage.enemyCastleHp;
    right.castleTier = this.stage.enemyCastleTier;
    right.manaRegen = Number((right.manaRegen * this.stage.aiManaRegenMult).toFixed(1));
    right.autoBowEnabled = this.stage.aiBowEnabled;
  }

  step(engine: BattleEngine, dt: number) {
    const right = engine.right;

    // 1. Evaluate Scripted Wave & Boss Triggers based on Enemy Castle HP %
    const hpRatio = right.castleHp / Math.max(1, right.castleMaxHp);
    this.stage.waveTriggers.forEach((wt, idx) => {
      if (!this.firedWaveIndices.has(idx) && hpRatio <= wt.hpThreshold) {
        this.firedWaveIndices.add(idx);
        this.triggerWave(engine, wt.bannerText, wt.units, Boolean(wt.spawnBoss));
      }
    });

    // Also auto-summon Boss on Boss stages after 24s if player is turtling before hitting HP threshold
    if (this.stage.boss && !this.bossSpawned && engine.time >= 24) {
      const bossWaveIdx = this.stage.waveTriggers.findIndex((w) => w.spawnBoss);
      if (bossWaveIdx >= 0 && !this.firedWaveIndices.has(bossWaveIdx)) {
        this.firedWaveIndices.add(bossWaveIdx);
        const wt = this.stage.waveTriggers[bossWaveIdx];
        this.triggerWave(engine, wt.bannerText, wt.units, true);
      } else {
        this.spawnBossUnit(engine, `⚠️ BOSS APPROACHING: ${this.stage.boss.name.toUpperCase()}!`);
      }
    }

    // 2. Boss Periodic Abilities (e.g., Act II Golden Colossus Impi Escorts & Shockwave, Act III Dragon Escorts)
    if (this.stage.boss?.periodicSummon) {
      const ps = this.stage.boss.periodicSummon;
      const bossEnt = engine.entities.find((e) => e.side === "right" && e.isBoss && e.hp > 0);
      if (bossEnt) {
        bossEnt.bossAbilityTimer = (bossEnt.bossAbilityTimer ?? ps.intervalSec) - dt;
        if (bossEnt.bossAbilityTimer <= 0) {
          bossEnt.bossAbilityTimer = ps.intervalSec;
          for (let i = 0; i < ps.count; i++) {
            this.forceSpawnEnemyUnit(engine, ps.unitId, bossEnt.x + 28 + i * 24);
          }
          if (ps.shockwaveDmg) {
            engine.triggerBossShockwave(bossEnt, ps.shockwaveDmg, this.stage.boss.auraColor);
          }
        }
      }
    }

    // 3. Enemy Hero Summon (when stage defines one)
    if (this.stage.enemyHero && !right.heroAlive && right.heroRespawnCd <= 0 && engine.time > 6) {
      engine.summonHero("right", false);
    }

    // 4. Smart AI Mana Booster progression (scales with stage difficulty)
    const maxAiManaLv = Math.min(6, Math.max(2, Math.ceil(this.stage.stage / 3) + 1));
    if (right.manaLevel < maxAiManaLv && engine.time > right.manaLevel * 16) {
      const cost = engine.getManaUpgradeCost("right");
      if (right.mana >= cost + 50) {
        engine.upgradeMana("right");
      }
    }

    // 5. Regular Tactical Unit Spawning
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = this.stage.aiIntervalSec * (0.76 + Math.random() * 0.44);
      const affordable = right.loadout.deck.filter((d) => {
        const u = UNITS[d.id];
        return right.mana >= u.manaCost && (right.unitCooldowns[d.id] ?? 0) <= 0;
      });
      if (affordable.length > 0) {
        const pick = affordable[Math.floor(Math.random() * affordable.length)];
        engine.spawnUnit("right", pick.id);
      }
    }

    // 6. Active AI Battle Skills (Act I late / Act II / Act III — e.g. Stage 3-4 Storm of Tlaloc!)
    if (this.stage.aiSkillCooldown > 0 && this.stage.enemySkills.length > 0) {
      this.skillTimer -= dt;
      if (this.skillTimer <= 0) {
        const playerUnits = engine.entities.filter((e) => e.side === "left" && e.hp > 0);
        if (playerUnits.length >= 2) {
          const sk = this.stage.enemySkills[Math.floor(Math.random() * this.stage.enemySkills.length)];
          if (engine.castSkill("right", sk)) {
            this.skillTimer = this.stage.aiSkillCooldown * (0.88 + Math.random() * 0.24);
          } else {
            this.skillTimer = 2.0;
          }
        } else {
          this.skillTimer = 2.5;
        }
      }
    }
  }

  triggerBossWaveNow(engine: BattleEngine) {
    if (!this.stage.boss) return;
    const bossWaveIdx = this.stage.waveTriggers.findIndex((w) => w.spawnBoss);
    if (bossWaveIdx >= 0) {
      this.firedWaveIndices.add(bossWaveIdx);
      const wt = this.stage.waveTriggers[bossWaveIdx];
      this.triggerWave(engine, wt.bannerText, wt.units, true);
    } else {
      this.spawnBossUnit(engine, `⚠️ BOSS APPROACHING: ${this.stage.boss.name.toUpperCase()}!`);
    }
  }

  private triggerWave(engine: BattleEngine, bannerText: string, units: UnitId[], spawnBoss: boolean) {
    engine.showWarningBanner(bannerText, 3.8);
    sfx.playWarDrum();
    triggerHaptic([20, 35, 20]);

    units.forEach((uid, idx) => {
      this.forceSpawnEnemyUnit(engine, uid, RIGHT_CASTLE_X - CASTLE_FRONT_OFFSET - 10 - idx * 24);
    });

    if (spawnBoss && this.stage.boss && !this.bossSpawned) {
      this.spawnBossUnit(engine, bannerText);
    }
  }

  private spawnBossUnit(engine: BattleEngine, bannerText: string) {
    const b = this.stage.boss;
    if (!b || this.bossSpawned) return;
    this.bossSpawned = true;
    engine.showWarningBanner(bannerText, 4.4);

    const def = UNITS[b.baseUnitId];
    const stats = computeUnitStats(b.baseUnitId, this.stage.enemyUnitLevel, this.stage.enemyTechTier);
    const maxHp = Math.round(stats.maxHp * b.hpMultiplier);
    const atk = Math.round(stats.atk * b.atkMultiplier);
    const spawnX = RIGHT_CASTLE_X - CASTLE_FRONT_OFFSET - 18;
    const y = def.lane === "ground" ? GROUND_Y : AIR_Y - 12;

    engine.entities.push({
      uid: engine.nextUid++,
      side: "right",
      kind: "unit",
      unitId: b.baseUnitId,
      level: this.stage.enemyUnitLevel,
      tech: this.stage.enemyTechTier,
      lane: def.lane,
      x: spawnX,
      y,
      vx: 0,
      hp: maxHp,
      maxHp,
      atk,
      critChance: stats.critChance + 0.08,
      defReduction: 0.22,
      range: Math.round(def.range * 1.15),
      speed: Math.max(24, Math.round(stats.speed * 0.85)),
      attackRate: def.attackRate * 0.92,
      attackCd: 0.3,
      targetAir: true,
      kbResist: b.kbResist,
      hitFlash: 0,
      animTime: 0,
      attackAnim: 0,
      auraTimer: 0.6,
      healTimer: 2.5,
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
      renderHeight: Math.round(def.renderHeight * b.scale),
      accentColor: b.auraColor,
      isBoss: true,
      bossName: b.name,
      bossScale: b.scale,
      bossAuraColor: b.auraColor,
      bossAbilityTimer: b.periodicSummon?.intervalSec ?? 12,
    });

    engine.right.unitsSpawned += 1;
    engine.addShake(9);
    sfx.playBossHorn();
    sfx.playMusic("intense");
  }

  private forceSpawnEnemyUnit(engine: BattleEngine, unitId: UnitId, spawnX: number) {
    const def = UNITS[unitId];
    const stats = computeUnitStats(unitId, this.stage.enemyUnitLevel, this.stage.enemyTechTier);
    const yJitter = def.lane === "ground" ? (Math.random() - 0.5) * 14 : (Math.random() - 0.5) * 24;
    const y = (def.lane === "ground" ? GROUND_Y : AIR_Y) + yJitter;
    const baseDr = (this.stage.enemyTechTier === 3 ? 0.14 : this.stage.enemyTechTier === 2 ? 0.07 : 0) + (def.frontalDr ?? 0);

    engine.entities.push({
      uid: engine.nextUid++,
      side: "right",
      kind: "unit",
      unitId,
      level: this.stage.enemyUnitLevel,
      tech: this.stage.enemyTechTier,
      lane: def.lane,
      x: Math.min(RIGHT_CASTLE_X - CASTLE_FRONT_OFFSET - 4, spawnX),
      y,
      vx: 0,
      hp: stats.maxHp,
      maxHp: stats.maxHp,
      atk: stats.atk,
      critChance: stats.critChance,
      defReduction: Math.min(0.65, baseDr),
      range: def.range,
      speed: stats.speed,
      attackRate: def.attackRate,
      attackCd: 0.2,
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
    engine.right.unitsSpawned += 1;
  }
}
