import { sfx } from "@/game/audio";
import { BattleEntity, BattleParticle, PhysicalAttackStyle, Side } from "@/game/types";

export interface AttackStyleMeta {
  id: PhysicalAttackStyle;
  shortTag: string;
  label: string;
  icon: string;
  color: string;
  bgClass: string;
  description: string;
}

export const ATTACK_STYLE_META: Record<PhysicalAttackStyle, AttackStyleMeta> = {
  cleave: {
    id: "cleave",
    shortTag: "CLEAVE",
    label: "Wide Cleave / Slash",
    icon: "⚔️",
    color: "#fb923c",
    bgClass: "bg-[#5c2510] text-[#fdba74]",
    description: "Curved blade-arc slash hitting up to 3 clustered frontline foes at once.",
  },
  pierce: {
    id: "pierce",
    shortTag: "PIERCE",
    label: "Piercing Thrust",
    icon: "🔱",
    color: "#facc15",
    bgClass: "bg-[#4a390e] text-[#fde047]",
    description: "Extended horizontal spear lunge piercing past the first foe & ignoring 25% armor.",
  },
  shield_bash: {
    id: "shield_bash",
    shortTag: "SHIELD BASH",
    label: "Shield Bash",
    icon: "🛡️",
    color: "#60a5fa",
    bgClass: "bg-[#153159] text-[#93c5fd]",
    description: "Forward shield-shove wave dealing heavy knockback + 0.6s micro-stun to hold the line.",
  },
  ground_slam: {
    id: "ground_slam",
    shortTag: "SLAM AOE",
    label: "Heavy Ground-Slam",
    icon: "💥",
    color: "#34d399",
    bgClass: "bg-[#114232] text-[#6ee7b7]",
    description: "Overhead crushing earth-shatter shockwave dealing AoE splash, shake & heavy knockback.",
  },
  flurry: {
    id: "flurry",
    shortTag: "FLURRY",
    label: "Twin-Blade Flurry",
    icon: "⚡",
    color: "#f43f5e",
    bgClass: "bg-[#591326] text-[#fda4af]",
    description: "Rapid 3-hit diagonal cross-slash combo shredding single targets (with Berserker lifesteal).",
  },
  trample_charge: {
    id: "trample_charge",
    shortTag: "CHARGE",
    label: "Trample Charge",
    icon: "🦏",
    color: "#eab308",
    bgClass: "bg-[#4d3808] text-[#fef08a]",
    description: "High-speed momentum burst on first contact launching foes back in a massive dust cloud.",
  },
  aerial_dive: {
    id: "aerial_dive",
    shortTag: "DIVE",
    label: "Aerial Dive-Swoop",
    icon: "🦅",
    color: "#2dd4bf",
    bgClass: "bg-[#0e4547] text-[#5eead4]",
    description: "Swoops diagonally downward from the sky lane to slash ground or air foes with feather bursts.",
  },
  ranged: {
    id: "ranged",
    shortTag: "RANGED",
    label: "Ranged / Arcane",
    icon: "🏹",
    color: "#38bdf8",
    bgClass: "bg-[#123854] text-[#7dd3fc]",
    description: "Long-range projectiles, lightning chains, darts, or solar breath striking from afar.",
  },
};

export interface DamageFxOptions {
  isCrit?: boolean;
  burnDps?: number;
  poisonDps?: number;
  slow?: number;
  stun?: number;
  armorPen?: number; // 0..1 fraction of target defReduction ignored
  showStunText?: boolean;
}

export interface CombatContext {
  entities: BattleEntity[];
  pushParticle: (p: BattleParticle) => void;
  spawnRing: (x: number, y: number, color: string, radius: number) => void;
  spawnHitSparks: (x: number, y: number, color: string, count: number) => void;
  pushText: (x: number, y: number, text: string, color: string, scale?: number) => void;
  addShake: (amount: number) => void;
  applyEntityDamage: (
    target: BattleEntity,
    rawDamage: number,
    attackerSide: Side,
    knockbackVx: number,
    fx?: DamageFxOptions
  ) => number;
  applyAoEDamage: (
    attackerSide: Side,
    cx: number,
    cy: number,
    radius: number,
    damage: number,
    hitAir: boolean,
    knockbackVx: number,
    fx?: DamageFxOptions
  ) => void;
  recordPhysicalEvent: (style: PhysicalAttackStyle, x: number, y: number, dir: number, color: string) => void;
}

/**
 * Spawn visual particles for a physical attack style (reusable on both Host and Guest mirror!)
 */
export function spawnPhysicalAttackVfx(
  pushParticle: (p: BattleParticle) => void,
  spawnRing: (x: number, y: number, color: string, radius: number) => void,
  style: PhysicalAttackStyle,
  x: number,
  y: number,
  dir: number,
  color: string
) {
  if (style === "cleave") {
    pushParticle({
      x: x + dir * 24,
      y: y - 34,
      vx: dir * 25,
      vy: 0,
      size: 46,
      color: "#fff4d2",
      life: 0.22,
      maxLife: 0.22,
      kind: "slash_arc",
      angle: dir > 0 ? 0 : Math.PI,
    });
    pushParticle({
      x: x + dir * 28,
      y: y - 34,
      vx: dir * 32,
      vy: 0,
      size: 38,
      color,
      life: 0.2,
      maxLife: 0.2,
      kind: "slash_arc",
      angle: dir > 0 ? 0.12 : Math.PI - 0.12,
    });
  } else if (style === "pierce") {
    pushParticle({
      x: x + dir * 16,
      y: y - 34,
      tx: x + dir * 108,
      ty: y - 34,
      vx: dir * 60,
      vy: 0,
      size: 92,
      color: "#fef08a",
      life: 0.2,
      maxLife: 0.2,
      kind: "pierce_line",
      angle: dir > 0 ? 0 : Math.PI,
    });
  } else if (style === "shield_bash") {
    pushParticle({
      x: x + dir * 26,
      y: y - 34,
      vx: dir * 95,
      vy: 0,
      size: 44,
      color: "#60a5fa",
      life: 0.28,
      maxLife: 0.28,
      kind: "shield_wave",
      angle: dir > 0 ? 0 : Math.PI,
    });
    spawnRing(x + dir * 32, y - 30, "#93c5fd", 48);
  } else if (style === "ground_slam") {
    spawnRing(x + dir * 28, y - 6, color, 96);
    spawnRing(x + dir * 28, y - 6, "#ffd166", 62);
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      pushParticle({
        x: x + dir * 24 + (Math.random() - 0.5) * 32,
        y: y - 4,
        vx: side * (55 + Math.random() * 95),
        vy: -45 - Math.random() * 65,
        size: 8 + Math.random() * 6,
        color: "#d6c5a7",
        life: 0.36 + Math.random() * 0.18,
        maxLife: 0.54,
        kind: "dust_cloud",
      });
    }
  } else if (style === "flurry") {
    const angles = [-0.65, 0.55, -0.15];
    for (let i = 0; i < angles.length; i++) {
      pushParticle({
        x: x + dir * (22 + i * 7),
        y: y - 34 + (i - 1) * 8,
        vx: dir * 35,
        vy: 0,
        size: 32,
        color: i === 1 ? "#ffffff" : color,
        life: 0.18 + i * 0.04,
        maxLife: 0.26,
        kind: "slash_arc",
        angle: (dir > 0 ? 0 : Math.PI) + angles[i],
      });
    }
  } else if (style === "trample_charge") {
    spawnRing(x + dir * 34, y - 12, "#facc15", 88);
    for (let i = 0; i < 10; i++) {
      pushParticle({
        x: x + dir * 10 + (Math.random() - 0.5) * 28,
        y: y - 4,
        vx: -dir * (40 + Math.random() * 110),
        vy: -25 - Math.random() * 55,
        size: 9 + Math.random() * 7,
        color: "#e6d2b5",
        life: 0.42 + Math.random() * 0.16,
        maxLife: 0.58,
        kind: "dust_cloud",
      });
    }
  } else if (style === "aerial_dive") {
    pushParticle({
      x: x + dir * 20,
      y: y - 16,
      vx: dir * 50,
      vy: 30,
      size: 42,
      color: "#5eead4",
      life: 0.24,
      maxLife: 0.24,
      kind: "slash_arc",
      angle: dir > 0 ? 0.55 : Math.PI - 0.55,
    });
    for (let i = 0; i < 6; i++) {
      pushParticle({
        x: x + (Math.random() - 0.5) * 20,
        y: y - 28 + (Math.random() - 0.5) * 20,
        vx: (Math.random() - 0.5) * 120,
        vy: -20 - Math.random() * 75,
        size: 6 + Math.random() * 3,
        color: i % 2 === 0 ? "#2dd4bf" : "#fef08a",
        life: 0.48 + Math.random() * 0.2,
        maxLife: 0.68,
        kind: "feather_burst",
        angle: Math.random() * Math.PI * 2,
      });
    }
  }
}

/**
 * Execute one of the 7 distinct Physical Attack styles for melee units and Heroes.
 */
export function executePhysicalAttack(
  ctx: CombatContext,
  attacker: BattleEntity,
  target: BattleEntity,
  style: PhysicalAttackStyle,
  finalAtk: number,
  isCrit: boolean,
  opts?: {
    aoeRadius?: number;
    lifesteal?: number;
    burnDps?: number;
    aimAngle?: number;
  }
) {
  const dir = opts?.aimAngle !== undefined ? (Math.cos(opts.aimAngle) >= 0 ? 1 : -1) : attacker.side === "left" ? 1 : -1;
  const hitAir = attacker.targetAir || target.lane === "air";

  ctx.recordPhysicalEvent(style, attacker.x, attacker.y, dir, attacker.accentColor);
  spawnPhysicalAttackVfx(ctx.pushParticle, ctx.spawnRing, style, attacker.x, attacker.y, dir, attacker.accentColor);

  // 1. WIDE CLEAVE / SLASH — hits up to 3 clustered frontline enemies in a curved blade arc
  if (style === "cleave") {
    const victims = ctx.entities
      .filter((o) => {
        if (o.side === attacker.side || o.hp <= 0) return false;
        if (o.lane === "air" && !hitAir) return false;
        const dx = (o.x - attacker.x) * dir;
        return dx >= -24 && dx <= attacker.range + 42 && Math.abs(o.y - target.y) <= 78;
      })
      .sort((a, b) => Math.abs(a.x - attacker.x) - Math.abs(b.x - attacker.x))
      .slice(0, 3);

    const list = victims.length > 0 ? victims : [target];
    list.forEach((v, idx) => {
      const dmg = idx === 0 ? finalAtk : Math.max(1, Math.round(finalAtk * 0.72));
      ctx.applyEntityDamage(v, dmg, attacker.side, dir * (isCrit ? 150 : 92), {
        isCrit: isCrit && idx === 0,
        burnDps: opts?.burnDps ?? 0,
      });
    });
    sfx.playSwordClash();
    return;
  }

  // 2. PIERCING THRUST — extended horizontal lunge piercing past 1st enemy + ignores 25% armor
  if (style === "pierce") {
    const lungeRange = attacker.range + 48;
    const victims = ctx.entities
      .filter((o) => {
        if (o.side === attacker.side || o.hp <= 0) return false;
        if (o.lane === "air" && !hitAir) return false;
        const dx = (o.x - attacker.x) * dir;
        return dx >= -16 && dx <= lungeRange && Math.abs(o.y - target.y) <= 58;
      })
      .sort((a, b) => Math.abs(a.x - attacker.x) - Math.abs(b.x - attacker.x))
      .slice(0, 2);

    const list = victims.length > 0 ? victims : [target];
    list.forEach((v, idx) => {
      const dmg = idx === 0 ? finalAtk : Math.max(1, Math.round(finalAtk * 0.78));
      ctx.applyEntityDamage(v, dmg, attacker.side, dir * (isCrit ? 140 : 88), {
        isCrit: isCrit && idx === 0,
        armorPen: 0.25,
      });
    });
    if (list.length > 1) {
      ctx.pushText(target.x + dir * 24, target.y - target.renderHeight - 14, "PIERCE!", "#fef08a", 0.92);
    }
    sfx.playSpearThrust();
    return;
  }

  // 3. SHIELD BASH — forward shield-shove wave with heavy knockback + 0.6s micro-stun ("STUN!")
  if (style === "shield_bash") {
    const bashVictims = ctx.entities
      .filter((o) => {
        if (o.side === attacker.side || o.hp <= 0) return false;
        if (o.lane === "air") return false;
        const dx = (o.x - attacker.x) * dir;
        return dx >= -20 && dx <= attacker.range + 34;
      })
      .sort((a, b) => Math.abs(a.x - attacker.x) - Math.abs(b.x - attacker.x))
      .slice(0, 2);

    const list = bashVictims.length > 0 ? bashVictims : [target];
    for (const v of list) {
      ctx.applyEntityDamage(v, finalAtk, attacker.side, dir * 235, {
        isCrit,
        stun: 0.6,
        showStunText: true,
      });
    }
    ctx.addShake(2.8);
    sfx.playHeavySlam();
    return;
  }

  // 4. HEAVY GROUND-SLAM — overhead crushing earth-shatter AoE + camera micro-shake + heavy knockback
  if (style === "ground_slam") {
    const radius = opts?.aoeRadius ?? (attacker.kind === "hero" ? 115 : 86);
    ctx.applyAoEDamage(attacker.side, target.x, target.y, radius, finalAtk, false, dir * 245, {
      isCrit,
      stun: 0.35,
      showStunText: false,
    });
    ctx.addShake(5.5);
    sfx.playHeavySlam();
    return;
  }

  // 5. TWIN-BLADE FLURRY — rapid 3-hit diagonal cross-slash combo (+ Berserker lifesteal green sparkles)
  if (style === "flurry") {
    let totalDealt = 0;
    const hitMultipliers = [0.38, 0.38, 0.42];
    for (let i = 0; i < hitMultipliers.length; i++) {
      if (target.hp <= 0) break;
      const partDmg = Math.max(1, Math.round(finalAtk * hitMultipliers[i]));
      totalDealt += ctx.applyEntityDamage(target, partDmg, attacker.side, dir * (i === 2 ? 125 : 35), {
        isCrit: isCrit && i === 2,
      });
    }
    if (opts?.lifesteal && totalDealt > 0) {
      const heal = Math.max(2, Math.round(totalDealt * opts.lifesteal));
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
      ctx.pushText(attacker.x, attacker.y - attacker.renderHeight - 6, `+${heal}`, "#4ade80", 0.84);
      for (let i = 0; i < 5; i++) {
        ctx.pushParticle({
          x: attacker.x + (Math.random() - 0.5) * 26,
          y: attacker.y - attacker.renderHeight * 0.5,
          vx: (Math.random() - 0.5) * 35,
          vy: -45 - Math.random() * 35,
          size: 4,
          color: "#4ade80",
          life: 0.35,
          maxLife: 0.35,
          kind: "heal",
        });
      }
    }
    sfx.playSwordClash();
    return;
  }

  // 6. TRAMPLE CHARGE — bonus momentum burst on first contact + heavy knockback + dust cloud
  if (style === "trample_charge") {
    const isChargeHit = !attacker.chargedFirstHit;
    if (isChargeHit) {
      attacker.chargedFirstHit = true;
      ctx.pushText(target.x, target.y - target.renderHeight - 18, "CHARGE!", "#facc15", 1.18);
    }
    const burstDmg = isChargeHit ? Math.round(finalAtk * 1.65) : finalAtk;
    const radius = opts?.aoeRadius ?? 92;
    ctx.applyAoEDamage(attacker.side, target.x, target.y, radius, burstDmg, false, dir * (isChargeHit ? 310 : 195), {
      isCrit: isCrit || isChargeHit,
      stun: isChargeHit ? 0.55 : 0.3,
      showStunText: isChargeHit,
    });
    ctx.addShake(isChargeHit ? 6.5 : 4.0);
    sfx.playHeavySlam();
    return;
  }

  // 7. AERIAL DIVE-SWOOP — swoops diagonally downward from air lane + feather bursts
  if (style === "aerial_dive") {
    attacker.diveOffsetY = target.lane === "ground" ? 56 : 16;
    const dealt = ctx.applyEntityDamage(target, Math.round(finalAtk * 1.1), attacker.side, dir * (isCrit ? 155 : 100), {
      isCrit,
      stun: isCrit ? 0.22 : 0,
    });
    if (dealt > 0 && target.lane === "air") {
      ctx.pushText(target.x, target.y - target.renderHeight - 14, "DIVE!", "#5eead4", 0.92);
    }
    sfx.playSwordClash();
    return;
  }

  // Fallback standard melee hit
  ctx.applyEntityDamage(target, finalAtk, attacker.side, dir * (isCrit ? 150 : 85), { isCrit });
  sfx.playSwordClash();
}
