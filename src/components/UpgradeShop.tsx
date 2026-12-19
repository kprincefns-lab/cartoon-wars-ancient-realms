"use client";

import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Sparkles,
  Shield,
  Swords,
  Crown,
  Zap,
  Lock,
  Coins,
  RotateCcw,
  FlaskConical,
} from "lucide-react";
import { ATTACK_STYLE_META } from "@/engine/combat";
import {
  computeCastleMetrics,
  computeHeroStats,
  computeMiscMetrics,
  computeUnitStats,
  EVOLUTION_ROWS,
  getBowPowerTier,
  getCastleUpgradeCost,
  getHeroLevelUpCost,
  getHeroSkillUpgradeCost,
  getHeroXpToNext,
  getMiscUpgradeCost,
  getTechEvolutionCost,
  getUnitUpgradeGoldCost,
  HERO_ORDER,
  HEROES,
  SKILL_ORDER,
  SKILLS,
  UNITS,
} from "@/game/data";
import { sfx } from "@/game/audio";
import { HeroId, HeroStatsAllocation, PlayerProgress, SkillId, UnitId } from "@/game/types";

interface UpgradeShopProps {
  progress: PlayerProgress;
  onUpdateProgress: (next: PlayerProgress) => void;
  onBack: () => void;
}

type ShopTab = "units" | "heroes" | "castle" | "misc" | "skills";

const TAG_COLORS: Record<string, string> = {
  GROUND: "bg-[#3f342b] text-[#e6dac3]",
  AIR: "bg-[#0e4a5c] text-[#67e8f9]",
  "ANTI-AIR": "bg-[#1d3b66] text-[#93c5fd]",
  TANK: "bg-[#4a3717] text-[#fcd34d]",
  AOE: "bg-[#5c2314] text-[#fdba74]",
  POISON: "bg-[#134e2a] text-[#4ade80]",
  BURN: "bg-[#662312] text-[#fb923c]",
  STUN: "bg-[#163a5f] text-[#38bdf8]",
  LIFESTEAL: "bg-[#591627] text-[#fda4af]",
  BOSS: "bg-[#5e3b09] text-[#fde047]",
  FAST: "bg-[#144d42] text-[#5eead4]",
  CRIT: "bg-[#4d1c2e] text-[#f9a8d4]",
  HEAL: "bg-[#14532d] text-[#86efac]",
  SUPPORT: "bg-[#573413] text-[#fed7aa]",
  REACH: "bg-[#3d3522] text-[#fef08a]",
};

export function UpgradeShop({ progress, onUpdateProgress, onBack }: UpgradeShopProps) {
  const [tab, setTab] = useState<ShopTab>("units");
  const [selectedUnit, setSelectedUnit] = useState<UnitId>(progress.equippedUnits[0] || "swordsman");
  const [selectedHero, setSelectedHero] = useState<HeroId>(progress.equippedHero);

  // --- Sandbox Gold Grant (for family/friends testing builds easily) ---
  const grantSandboxGold = () => {
    sfx.playManaChime();
    onUpdateProgress({
      ...progress,
      gold: progress.gold + 5000,
      stones: progress.stones + 25,
    });
  };

  // --- Unit Actions ---
  const uDef = UNITS[selectedUnit];
  const uProg = progress.units[selectedUnit];
  const uStats = computeUnitStats(selectedUnit, uProg.level, uProg.tech);
  const nextLvStats =
    uProg.level < 20 ? computeUnitStats(selectedUnit, uProg.level + 1, uProg.tech) : null;
  const uGoldCost = getUnitUpgradeGoldCost(uProg.level);
  const nextTech = uProg.tech < 3 ? ((uProg.tech + 1) as 2 | 3) : null;
  const techCost = nextTech ? getTechEvolutionCost(nextTech) : null;
  const isEquippedUnit = progress.equippedUnits.includes(selectedUnit);

  const unlockUnit = () => {
    if (progress.gold < uDef.unlockCost) return;
    sfx.playUpgradeBuy();
    const nextUnits = { ...progress.units, [selectedUnit]: { ...uProg, unlocked: true } };
    const nextDeck =
      progress.equippedUnits.length < 6
        ? [...progress.equippedUnits, selectedUnit]
        : progress.equippedUnits;
    onUpdateProgress({
      ...progress,
      gold: progress.gold - uDef.unlockCost,
      units: nextUnits,
      equippedUnits: nextDeck,
    });
  };

  const upgradeUnit = () => {
    if (!uProg.unlocked || uProg.level >= 20 || progress.gold < uGoldCost) return;
    sfx.playUpgradeBuy();
    onUpdateProgress({
      ...progress,
      gold: progress.gold - uGoldCost,
      units: {
        ...progress.units,
        [selectedUnit]: { ...uProg, level: uProg.level + 1 },
      },
    });
  };

  const evolveUnit = () => {
    if (!nextTech || !techCost) return;
    if (uProg.level < techCost.minLevel || progress.gold < techCost.gold || progress.stones < techCost.stones) return;
    sfx.playWarDrum();
    onUpdateProgress({
      ...progress,
      gold: progress.gold - techCost.gold,
      stones: progress.stones - techCost.stones,
      units: {
        ...progress.units,
        [selectedUnit]: { ...uProg, tech: nextTech },
      },
    });
  };

  const toggleEquipUnit = (uid: UnitId = selectedUnit) => {
    const up = progress.units[uid];
    if (!up?.unlocked) return;
    if (progress.equippedUnits.includes(uid)) {
      if (progress.equippedUnits.length <= 1) return;
      onUpdateProgress({
        ...progress,
        equippedUnits: progress.equippedUnits.filter((id) => id !== uid),
      });
    } else {
      const next = [...progress.equippedUnits];
      if (next.length >= 6) next.pop();
      next.push(uid);
      onUpdateProgress({ ...progress, equippedUnits: next });
    }
    sfx.playSpawnPop();
  };

  // --- Castle Actions ---
  const cMetrics = computeCastleMetrics(
    progress.castle.hpLevel,
    progress.castle.bowDamageLevel,
    progress.castle.bowRangeLevel,
    progress.castle.bowRateLevel,
    progress.castle.maxEnergyLevel,
    progress.castle.energyRegenLevel,
    progress.castle.armorLevel
  );
  const bowTierInfo = getBowPowerTier(progress.castle.bowDamageLevel);

  const upgradeCastleField = (field: keyof PlayerProgress["castle"], maxLv: number) => {
    const curLv = progress.castle[field];
    if (curLv >= maxLv) return;
    const cost = getCastleUpgradeCost(curLv);
    if (progress.gold < cost) return;
    sfx.playUpgradeBuy();
    onUpdateProgress({
      ...progress,
      gold: progress.gold - cost,
      castle: { ...progress.castle, [field]: curLv + 1 },
    });
  };

  // --- Misc CW2 Mana & Economy Actions ---
  const miscMetrics = computeMiscMetrics(progress.misc);

  const upgradeMiscField = (field: keyof PlayerProgress["misc"], maxLv: number) => {
    const curLv = progress.misc[field];
    if (curLv >= maxLv) return;
    const cost = getMiscUpgradeCost(curLv);
    if (progress.gold < cost) return;
    sfx.playUpgradeBuy();
    onUpdateProgress({
      ...progress,
      gold: progress.gold - cost,
      misc: { ...progress.misc, [field]: curLv + 1 },
    });
  };

  // --- Hero Actions ---
  const hDef = HEROES[selectedHero];
  const hProg = progress.heroes[selectedHero];
  const hStats = computeHeroStats(selectedHero, hProg.level, hProg.stats, hProg.skillLevel);
  const hLvCost = getHeroLevelUpCost(hProg.level);
  const hSkillCost = getHeroSkillUpgradeCost(hProg.skillLevel);
  const hXpNeed = getHeroXpToNext(hProg.level);

  const unlockHero = () => {
    if (progress.gold < hDef.unlockCost) return;
    sfx.playWarDrum();
    onUpdateProgress({
      ...progress,
      gold: progress.gold - hDef.unlockCost,
      equippedHero: selectedHero,
      heroes: {
        ...progress.heroes,
        [selectedHero]: { ...hProg, unlocked: true },
      },
    });
  };

  const levelUpHero = () => {
    if (!hProg.unlocked || hProg.level >= 20 || progress.gold < hLvCost) return;
    sfx.playManaChime();
    onUpdateProgress({
      ...progress,
      gold: progress.gold - hLvCost,
      heroes: {
        ...progress.heroes,
        [selectedHero]: {
          ...hProg,
          level: hProg.level + 1,
          unspentPoints: hProg.unspentPoints + 3,
        },
      },
    });
  };

  const upgradeHeroSkill = () => {
    if (!hProg.unlocked || hProg.skillLevel >= 5) return;
    if (progress.gold < hSkillCost.gold || progress.stones < hSkillCost.stones) return;
    sfx.playWarDrum();
    onUpdateProgress({
      ...progress,
      gold: progress.gold - hSkillCost.gold,
      stones: progress.stones - hSkillCost.stones,
      heroes: {
        ...progress.heroes,
        [selectedHero]: {
          ...hProg,
          skillLevel: hProg.skillLevel + 1,
        },
      },
    });
  };

  const allocateHeroStat = (stat: keyof HeroStatsAllocation) => {
    if (!hProg.unlocked || hProg.unspentPoints <= 0) return;
    sfx.playSpawnPop();
    onUpdateProgress({
      ...progress,
      heroes: {
        ...progress.heroes,
        [selectedHero]: {
          ...hProg,
          unspentPoints: hProg.unspentPoints - 1,
          stats: { ...hProg.stats, [stat]: hProg.stats[stat] + 1 },
        },
      },
    });
  };

  const resetHeroStats = () => {
    if (!hProg.unlocked) return;
    const spent =
      hProg.stats.hp + hProg.stats.atk + hProg.stats.def + hProg.stats.spd + hProg.stats.skill;
    if (spent <= 0) return;
    sfx.playSpawnPop();
    onUpdateProgress({
      ...progress,
      heroes: {
        ...progress.heroes,
        [selectedHero]: {
          ...hProg,
          unspentPoints: hProg.unspentPoints + spent,
          stats: { hp: 0, atk: 0, def: 0, spd: 0, skill: 0 },
        },
      },
    });
  };

  // --- Skill Actions ---
  const toggleEquipSkill = (sid: SkillId) => {
    const exists = progress.equippedSkills.includes(sid);
    if (exists) {
      if (progress.equippedSkills.length <= 1) return;
      onUpdateProgress({
        ...progress,
        equippedSkills: progress.equippedSkills.filter((s) => s !== sid),
      });
    } else {
      const next = [...progress.equippedSkills];
      if (next.length >= 3) next.shift();
      next.push(sid);
      onUpdateProgress({ ...progress, equippedSkills: next });
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-[#120e0b] text-[#f4ead5]">
      {/* Top Bar */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b-2 border-[#111] bg-[#1c1612] px-2.5 py-1.5">
        <div className="flex items-center gap-1.5">
          <button
            data-testid="btn-shop-back"
            onClick={onBack}
            className="ink-btn flex items-center gap-1 rounded-lg bg-[#2e261f] px-2 py-1 text-[11px] font-black text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> BACK
          </button>
          <button
            data-testid="btn-sandbox-gold"
            onClick={grantSandboxGold}
            title="Sandbox Mode: +5,000 Gold & +25 Stones to test builds"
            className="ink-btn flex items-center gap-1 rounded-lg bg-[#1ea87c] px-2 py-1 text-[9px] font-black uppercase text-[#111]"
          >
            <FlaskConical className="h-3 w-3" /> +5K TEST
          </button>
        </div>

        {/* 5-Tab Switcher */}
        <div className="flex items-center gap-1">
          {(
            [
              ["units", "Units", Swords],
              ["heroes", "Heroes", Crown],
              ["castle", "Castle", Shield],
              ["misc", "Mana/Eco", Coins],
              ["skills", "Skills", Zap],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              data-testid={`tab-${key}`}
              onClick={() => setTab(key)}
              className={`ink-btn flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-black uppercase ${
                tab === key ? "bg-[#f5b935] text-[#111]" : "bg-[#29221c] text-[#e6dac3]"
              }`}
            >
              <Icon className="h-3 w-3" /> {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 rounded-lg border-2 border-[#111] bg-[#120e0b] px-2 py-1 text-[11px] font-black">
          <span className="text-[#ffd166]">🪙 {progress.gold.toLocaleString()}</span>
          <span className="text-[#3fe0a8]">💎 {progress.stones}</span>
        </div>
      </header>

      {/* Main Tab Body */}
      <div className="min-h-0 flex-1 overflow-hidden p-2">
        {/* TAB 1: UNITS & BATTLE DECK */}
        {tab === "units" && (
          <div className="grid h-full grid-cols-12 gap-2.5">
            {/* Left: Active 6-Slot Deck Bar + 20-Unit Roster Grid */}
            <div className="col-span-7 flex min-h-0 flex-col gap-1.5">
              {/* Active Battle Deck Strip */}
              <div className="flex shrink-0 items-center gap-1.5 rounded-xl border-2 border-[#111] bg-[#1a1410] px-2 py-1">
                <span className="shrink-0 text-[9px] font-black uppercase text-[#f5b935]">
                  DECK {progress.equippedUnits.length}/6
                </span>
                <div className="flex flex-1 items-center gap-1">
                  {Array.from({ length: 6 }).map((_, idx) => {
                    const uid = progress.equippedUnits[idx];
                    if (!uid) {
                      return (
                        <div
                          key={idx}
                          className="flex h-8 flex-1 items-center justify-center rounded-lg border border-dashed border-white/15 text-[8px] text-white/30"
                        >
                          EMPTY
                        </div>
                      );
                    }
                    const d = UNITS[uid];
                    return (
                      <button
                        key={uid}
                        onClick={() => setSelectedUnit(uid)}
                        title={`Inspect ${d.names[0]}`}
                        className={`flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-[#111] px-1 ${
                          selectedUnit === uid ? "bg-[#3d3021] ring-1 ring-[#f5b935]" : "bg-[#261f19]"
                        }`}
                      >
                        <img
                          src={`/assets/sprites/${d.spriteKey}.png`}
                          alt={d.names[0]}
                          className="h-6 w-6 object-contain"
                        />
                        <span className="hidden lg:inline truncate text-[8px] font-black text-white">
                          {d.manaCost}M
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 6 Labeled Horizontal Evolution Rows with Glowing -> Connectors */}
              <div
                data-testid="evolution-rows-container"
                className="no-scrollbar flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto overflow-x-hidden pr-1"
              >
                {EVOLUTION_ROWS.map((row, rowIdx) => (
                  <div
                    key={row.id}
                    data-testid={`evolution-row-${row.id}`}
                    className="rounded-xl border border-white/10 bg-[#17120e] px-2 py-1.5"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="h-2.5 w-1 shrink-0 rounded-full"
                          style={{ backgroundColor: row.accent }}
                        />
                        <span className="truncate text-[9px] font-black uppercase tracking-wide text-[#ffd166]">
                          Row {rowIdx + 1} — {row.title}
                        </span>
                      </div>
                      <span className="hidden sm:inline truncate text-[8px] font-semibold text-white/45">
                        {row.subtitle}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      {row.units.map((id, idx) => {
                        const def = UNITS[id];
                        const up = progress.units[id];
                        const eq = progress.equippedUnits.includes(id);
                        const active = selectedUnit === id;
                        const styleMeta = ATTACK_STYLE_META[def.attackStyle];
                        return (
                          <div key={id} className="flex min-w-0 flex-1 items-center gap-1">
                            <button
                              data-testid={`unit-card-${id}`}
                              onClick={() => setSelectedUnit(id)}
                              className={`ink-btn relative flex min-w-0 flex-1 flex-col items-center rounded-xl px-1 py-1 text-center transition ${
                                active
                                  ? "bg-[#382d20] ring-2 ring-[#f5b935]"
                                  : up.unlocked
                                  ? "bg-[#221c17] hover:bg-[#2c241d]"
                                  : "bg-[#14100d] opacity-75"
                              }`}
                            >
                              {/* Top badges: Lock / Tech Tier / Deck */}
                              <div className="flex w-full items-center justify-between gap-0.5 leading-none">
                                {!up.unlocked ? (
                                  <Lock className="h-2.5 w-2.5 shrink-0 text-[#f5b935]" />
                                ) : (
                                  <span
                                    className={`rounded px-1 text-[7px] font-black ${
                                      up.tech === 3
                                        ? "bg-[#22e5a5] text-[#111]"
                                        : up.tech === 2
                                        ? "bg-[#f5b935] text-[#111]"
                                        : "bg-white/15 text-white/80"
                                    }`}
                                  >
                                    T{up.tech}
                                  </span>
                                )}
                                {eq ? (
                                  <span className="rounded bg-[#22c55e] px-1 text-[6.5px] font-black text-[#111]">
                                    DECK
                                  </span>
                                ) : (
                                  <span className="text-[7px] font-black text-[#38bdf8]">{def.manaCost}M</span>
                                )}
                              </div>

                              <img
                                src={`/assets/sprites/${def.spriteKey}.png`}
                                alt={def.names[0]}
                                className="my-0.5 h-8 w-8 object-contain"
                              />

                              <div className="w-full truncate text-[8px] font-black leading-tight text-white">
                                {def.names[up.tech - 1]}
                              </div>

                              <div className="mt-0.5 flex w-full items-center justify-between gap-0.5">
                                <span
                                  className={`truncate rounded px-1 py-[1px] text-[6.5px] font-black uppercase ${styleMeta.bgClass}`}
                                >
                                  {styleMeta.shortTag}
                                </span>
                                <span className="shrink-0 text-[7.5px] font-black text-[#f5b935]">
                                  {up.unlocked ? `Lv.${up.level}` : `🪙${def.unlockCost}`}
                                </span>
                              </div>
                            </button>

                            {idx < row.units.length - 1 && (
                              <span
                                data-testid={`evo-arrow-${id}`}
                                className="flex shrink-0 items-center justify-center text-[#f5b935] drop-shadow-[0_0_5px_rgba(245,185,53,0.75)]"
                                aria-hidden="true"
                              >
                                <ArrowRight className="h-3.5 w-3.5 stroke-[3]" />
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right: Selected Unit Inspector with Attack Style + Before -> After Stat Preview */}
            <div className="ink-panel col-span-5 flex flex-col justify-between overflow-y-auto no-scrollbar rounded-2xl bg-[#1e1813] p-2">
              <div>
                <div className="flex items-start gap-2">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border-2 border-[#111] bg-[#2c241d]">
                    <img
                      src={`/assets/sprites/${uDef.spriteKey}.png`}
                      alt={uDef.names[uProg.tech - 1]}
                      className="h-10 w-10 object-contain"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="rounded bg-[#f5b935] px-1.5 py-0.5 text-[7.5px] font-black uppercase text-[#111]">
                        {uDef.cultureTag}
                      </span>
                      {uDef.tags.map((tag) => (
                        <span
                          key={tag}
                          className={`rounded px-1 py-0.5 text-[7.5px] font-black uppercase ${
                            TAG_COLORS[tag] || "bg-white/10 text-white"
                          }`}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                    <h2 className="mt-0.5 truncate text-xs font-black text-white">
                      {uDef.names[uProg.tech - 1]}
                    </h2>
                    <div className="text-[9.5px] font-bold text-[#ffd166]">
                      Lv.{uProg.level}/20 • Tech {uProg.tech}/3 • {uDef.manaCost} Mana
                    </div>
                  </div>
                </div>

                {/* Distinct Physical / Ranged Attack Style Banner */}
                <div
                  data-testid="unit-attack-style-banner"
                  className="mt-1.5 flex items-start gap-1.5 rounded-xl border border-white/10 bg-[#14100d] px-2 py-1"
                >
                  <span className="text-sm leading-none">{ATTACK_STYLE_META[uDef.attackStyle].icon}</span>
                  <div className="min-w-0 flex-1 leading-tight">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded px-1 py-0.5 text-[7.5px] font-black uppercase ${
                          ATTACK_STYLE_META[uDef.attackStyle].bgClass
                        }`}
                      >
                        {ATTACK_STYLE_META[uDef.attackStyle].shortTag}
                      </span>
                      <span className="truncate text-[9px] font-black text-white">
                        {ATTACK_STYLE_META[uDef.attackStyle].label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[8.5px] text-[#e6dac3]/75 leading-snug">
                      {ATTACK_STYLE_META[uDef.attackStyle].description}
                    </p>
                  </div>
                </div>

                {/* Before -> After Stat Preview Grid */}
                <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-[#14100d] p-1.5 text-center text-[8.5px]">
                  <div>
                    <div className="text-white/50">HP</div>
                    <div className="font-black text-[#4ade80]">
                      {uStats.maxHp}
                      {nextLvStats && <span className="text-white/60"> → {nextLvStats.maxHp}</span>}
                    </div>
                  </div>
                  <div>
                    <div className="text-white/50">ATK</div>
                    <div className="font-black text-[#fb923c]">
                      {uStats.atk}
                      {nextLvStats && <span className="text-white/60"> → {nextLvStats.atk}</span>}
                    </div>
                  </div>
                  <div>
                    <div className="text-white/50">CRIT %</div>
                    <div className="font-black text-[#f472b6]">
                      {Math.round(uStats.critChance * 100)}%
                      {nextLvStats && (
                        <span className="text-white/60"> → {Math.round(nextLvStats.critChance * 100)}%</span>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-white/50">KB RES</div>
                    <div className="font-black text-[#facc15]">{Math.round(uStats.kbResist * 100)}%</div>
                  </div>
                  <div>
                    <div className="text-white/50">SPEED</div>
                    <div className="font-black text-white">{uStats.speed}</div>
                  </div>
                  <div>
                    <div className="text-white/50">RANGE</div>
                    <div className="font-black text-[#38bdf8]">{uDef.range}</div>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="mt-2 flex flex-col gap-1.5">
                {!uProg.unlocked ? (
                  <button
                    data-testid="btn-unlock-unit"
                    onClick={unlockUnit}
                    disabled={progress.gold < uDef.unlockCost}
                    className="ink-btn w-full rounded-xl bg-[#f5b935] py-2 text-xs font-black text-[#111] disabled:opacity-40"
                  >
                    UNLOCK WARRIOR (🪙 {uDef.unlockCost})
                  </button>
                ) : (
                  <>
                    <div className="flex gap-1.5">
                      <button
                        data-testid="btn-upgrade-unit"
                        onClick={upgradeUnit}
                        disabled={uProg.level >= 20 || progress.gold < uGoldCost}
                        className="ink-btn flex-1 rounded-xl bg-[#2563eb] py-1.5 text-xs font-black text-white disabled:opacity-40"
                      >
                        {uProg.level >= 20 ? "MAX LV.20" : `LEVEL UP (🪙 ${uGoldCost})`}
                      </button>
                      <button
                        data-testid="btn-equip-unit"
                        onClick={() => toggleEquipUnit(selectedUnit)}
                        className={`ink-btn rounded-xl px-3 py-1.5 text-xs font-black ${
                          isEquippedUnit ? "bg-[#22c55e] text-[#111]" : "bg-[#352c24] text-white"
                        }`}
                      >
                        {isEquippedUnit ? "IN DECK ✓" : "EQUIP"}
                      </button>
                    </div>

                    {nextTech && techCost && (
                      <button
                        data-testid="btn-evolve-unit"
                        onClick={evolveUnit}
                        disabled={
                          uProg.level < techCost.minLevel ||
                          progress.gold < techCost.gold ||
                          progress.stones < techCost.stones
                        }
                        className="ink-btn flex w-full items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-[#1ea87c] to-[#f5b935] py-1.5 text-[10px] font-black text-[#111] disabled:opacity-40"
                      >
                        <Sparkles className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          EVOLVE T{nextTech} +25% (Lv.{techCost.minLevel} • 🪙{techCost.gold} • 💎{techCost.stones})
                        </span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: HEROES (7 HEROES, XP, STAT ALLOCATION + RESET, SKILL RANKS LV.1-5) */}
        {tab === "heroes" && (
          <div className="grid h-full grid-cols-12 gap-2.5">
            <div className="no-scrollbar col-span-4 flex flex-col gap-1.5 overflow-y-auto pr-1">
              {HERO_ORDER.map((hid) => {
                const hd = HEROES[hid];
                const hp = progress.heroes[hid];
                const eq = progress.equippedHero === hid;
                const sel = selectedHero === hid;
                return (
                  <button
                    key={hid}
                    data-testid={`hero-card-${hid}`}
                    onClick={() => setSelectedHero(hid)}
                    className={`ink-btn flex items-center gap-2 rounded-xl p-1.5 text-left ${
                      sel ? "bg-[#382d20] ring-2 ring-[#f5b935]" : "bg-[#211b16]"
                    }`}
                  >
                    <img
                      src={`/assets/sprites/${hd.spriteKey}.png`}
                      alt={hd.name}
                      className="h-10 w-10 shrink-0 object-contain"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span className="truncate text-[11px] font-black text-white">{hd.name}</span>
                        {eq && (
                          <span className="rounded bg-[#22c55e] px-1 text-[7px] font-black text-[#111]">
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <div className="text-[9px] font-bold text-[#f5b935]">
                        {hp.unlocked ? `Lv.${hp.level} • Skill Lv.${hp.skillLevel}` : `🔒 🪙 ${hd.unlockCost}`}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="ink-panel col-span-8 flex flex-col justify-between rounded-2xl bg-[#1e1813] p-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <img
                    src={`/assets/sprites/${hDef.spriteKey}.png`}
                    alt={hDef.name}
                    className="h-14 w-14 rounded-xl border-2 border-[#111] bg-[#2a221b] p-1 object-contain"
                  />
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h2 className="text-sm font-black text-white">{hDef.name}</h2>
                      <span className="rounded bg-[#f5b935] px-1.5 py-0.5 text-[8px] font-black text-[#111]">
                        Lv.{hProg.level}/20
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[8px] font-black uppercase ${
                          ATTACK_STYLE_META[hDef.attackStyle].bgClass
                        }`}
                      >
                        {ATTACK_STYLE_META[hDef.attackStyle].icon} {ATTACK_STYLE_META[hDef.attackStyle].shortTag}
                      </span>
                    </div>
                    <div className="text-[10px] font-bold text-[#ffd166]">
                      Passive: {hDef.passiveName} — <span className="text-[#e6dac3]/80 font-normal">{hDef.passiveDesc}</span>
                    </div>
                    <div className="text-[10px] font-bold text-[#3fe0a8]">
                      Active (Lv.{hProg.skillLevel}/5 • {hStats.skillCooldown}s CD): {hDef.skillName} —{" "}
                      <span className="text-[#e6dac3]/80 font-normal">{hDef.skillDesc}</span>
                    </div>
                  </div>
                </div>
                {hProg.unlocked && (
                  <button
                    onClick={() => onUpdateProgress({ ...progress, equippedHero: selectedHero })}
                    className={`ink-btn shrink-0 rounded-lg px-2.5 py-1 text-[10px] font-black ${
                      progress.equippedHero === selectedHero
                        ? "bg-[#22c55e] text-[#111]"
                        : "bg-[#f5b935] text-[#111]"
                    }`}
                  >
                    {progress.equippedHero === selectedHero ? "ACTIVE ✓" : "SELECT"}
                  </button>
                )}
              </div>

              {/* Hero XP Bar */}
              {hProg.unlocked && (
                <div className="mt-1 flex items-center gap-2 text-[9px] font-bold">
                  <span className="text-[#38bdf8]">HERO XP</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#120e0b]">
                    <div
                      className="h-full bg-[#38bdf8]"
                      style={{ width: `${Math.min(100, (hProg.xp / Math.max(1, hXpNeed)) * 100)}%` }}
                    />
                  </div>
                  <span className="text-white/75">
                    {hProg.xp}/{hXpNeed}
                  </span>
                </div>
              )}

              {/* Stat Point Allocation + 1-Tap Reset */}
              <div className="my-1.5 rounded-xl border border-white/10 bg-[#14100d] p-2">
                <div className="mb-1 flex items-center justify-between text-[10px]">
                  <span className="font-black uppercase text-[#f5b935]">
                    Stat Points (Unspent: <strong className="text-[#3fe0a8]">{hProg.unspentPoints}</strong>)
                  </span>
                  <button
                    onClick={resetHeroStats}
                    disabled={!hProg.unlocked}
                    className="flex items-center gap-1 rounded bg-white/10 px-2 py-0.5 text-[9px] font-black text-white/80 hover:bg-white/20 disabled:opacity-30"
                  >
                    <RotateCcw className="h-2.5 w-2.5" /> RESET STATS
                  </button>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {(
                    [
                      ["hp", "HP", hStats.maxHp],
                      ["atk", "ATK", hStats.atk],
                      ["def", "DEF", `${Math.round(hStats.defReduction * 100)}%`],
                      ["spd", "SPD", Math.round(hStats.speed)],
                      ["skill", "SKILL", `${Math.round(hStats.skillPower * 100)}%`],
                    ] as const
                  ).map(([k, lbl, val]) => (
                    <div key={k} className="flex flex-col items-center rounded-lg bg-[#221b16] p-1 text-center">
                      <span className="text-[8px] font-bold text-white/55">{lbl}</span>
                      <span className="text-xs font-black text-white">{val}</span>
                      <button
                        disabled={!hProg.unlocked || hProg.unspentPoints <= 0}
                        onClick={() => allocateHeroStat(k)}
                        className="mt-0.5 w-full rounded bg-[#f5b935] py-0.5 text-[9px] font-black text-[#111] disabled:opacity-25"
                      >
                        +1 ({hProg.stats[k]})
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {!hProg.unlocked ? (
                <button
                  data-testid="btn-unlock-hero"
                  onClick={unlockHero}
                  disabled={progress.gold < hDef.unlockCost}
                  className="ink-btn w-full rounded-xl bg-[#f5b935] py-2 text-xs font-black text-[#111] disabled:opacity-40"
                >
                  RECRUIT HERO (🪙 {hDef.unlockCost})
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={levelUpHero}
                    disabled={hProg.level >= 20 || progress.gold < hLvCost}
                    className="ink-btn rounded-xl bg-[#2563eb] py-1.5 text-[11px] font-black text-white disabled:opacity-40"
                  >
                    {hProg.level >= 20 ? "MAX LV.20" : `TRAIN LV.${hProg.level + 1} (+3 PTS) • 🪙${hLvCost}`}
                  </button>
                  <button
                    data-testid="btn-upgrade-hero-skill"
                    onClick={upgradeHeroSkill}
                    disabled={
                      hProg.skillLevel >= 5 ||
                      progress.gold < hSkillCost.gold ||
                      progress.stones < hSkillCost.stones
                    }
                    className="ink-btn rounded-xl bg-gradient-to-r from-[#1ea87c] to-[#f5b935] py-1.5 text-[11px] font-black text-[#111] disabled:opacity-40"
                  >
                    {hProg.skillLevel >= 5
                      ? "SKILL MAXED"
                      : `SKILL LV.${hProg.skillLevel + 1} (🪙${hSkillCost.gold} 💎${hSkillCost.stones})`}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: CASTLE & BASE ARROWS (7 UPGRADES INCLUDING CASTLE ARMOR) */}
        {tab === "castle" && (
          <div className="grid h-full grid-cols-12 gap-2.5">
            <div className="ink-panel col-span-4 flex flex-col items-center justify-between rounded-2xl bg-[#1e1813] p-2.5 text-center">
              <div className="flex flex-wrap items-center justify-center gap-1">
                <span className="rounded-full bg-[#f5b935] px-2 py-0.5 text-[9px] font-black uppercase text-[#111]">
                  Citadel T{cMetrics.tier}/3
                </span>
                <span
                  data-testid="bow-tier-badge"
                  className="rounded-full px-2 py-0.5 text-[9px] font-black uppercase text-[#111]"
                  style={{ backgroundColor: bowTierInfo.color }}
                >
                  🏹 {bowTierInfo.name}
                </span>
              </div>
              <img
                src={`/assets/sprites/castle_t${cMetrics.tier}.png`}
                alt="Castle Preview"
                className="my-1 h-24 w-auto object-contain drop-shadow-[0_6px_8px_rgba(0,0,0,0.8)]"
              />
              <div className="w-full rounded-xl border border-white/10 bg-[#14100d] p-1.5 text-left">
                <div className="text-[8px] font-black uppercase text-[#f5b935]">
                  Bow Power Evolution Path
                </div>
                <div className="mt-1 grid grid-cols-3 gap-1 text-[8px] font-black">
                  {(
                    [
                      ["Lv.1", "Single", 1],
                      ["Lv.3", "Double", 3],
                      ["Lv.6", "Triple", 6],
                      ["Lv.9", "🔥 Fire", 9],
                      ["Lv.12", "❄️ Frost", 12],
                      ["Lv.15", "🚀 Missile", 15],
                    ] as const
                  ).map(([lvTag, lbl, req]) => (
                    <div
                      key={lvTag}
                      className={`rounded px-1 py-0.5 text-center ${
                        progress.castle.bowDamageLevel >= req
                          ? "bg-[#f5b935] text-[#111]"
                          : "bg-white/5 text-white/45"
                      }`}
                    >
                      {lvTag} {lbl}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="no-scrollbar col-span-8 grid grid-cols-4 gap-1.5 overflow-y-auto content-start">
              {(
                [
                  ["bowDamageLevel", "Bow Power", `${cMetrics.bowDamage} DMG`, bowTierInfo.shortLabel + " arrows", 20],
                  ["bowRangeLevel", "Bow Range", `${cMetrics.bowRangeSpeed} vel`, "Extends turret arc reach", 10],
                  ["bowRateLevel", "Fire Rate", `${(1 / cMetrics.bowFireDelay).toFixed(1)}/s`, "Faster turret draw", 10],
                  ["maxEnergyLevel", "Max Energy", `${cMetrics.bowMaxEnergy} EN`, "Auto-Bow energy tank", 10],
                  ["energyRegenLevel", "Energy Regen", `+${cMetrics.bowEnergyRegen.toFixed(0)}/s`, "Faster volley recharge", 10],
                  ["hpLevel", "Castle HP", `${cMetrics.maxHp} HP`, "Unlocks Citadel Tiers", 15],
                  ["armorLevel", "Castle Armor", `-${Math.round(cMetrics.armorDr * 100)}% DMG`, "Reduces siege damage", 10],
                ] as const
              ).map(([field, title, val, desc, maxLv]) => {
                const lv = progress.castle[field];
                const cost = getCastleUpgradeCost(lv);
                return (
                  <div key={field} className="ink-panel flex flex-col justify-between rounded-xl bg-[#1e1813] p-2">
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-[10px] font-black text-[#f5b935]">{title}</span>
                        <span className="rounded bg-white/10 px-1 text-[8px] font-black">
                          {lv}/{maxLv}
                        </span>
                      </div>
                      <div className="mt-0.5 text-sm font-black text-white">{val}</div>
                      <p className="mt-0.5 line-clamp-2 text-[8px] leading-tight text-[#e6dac3]/70">{desc}</p>
                    </div>
                    <button
                      data-testid={`btn-castle-${field}`}
                      onClick={() => upgradeCastleField(field, maxLv)}
                      disabled={lv >= maxLv || progress.gold < cost}
                      className="ink-btn mt-1.5 w-full rounded-lg bg-[#2563eb] py-1 text-[9px] font-black text-white disabled:opacity-40"
                    >
                      {lv >= maxLv ? "MAXED" : `🪙 ${cost}`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 4: MANA & ECONOMY (6 CLASSIC CW2 UPGRADES) */}
        {tab === "misc" && (
          <div className="grid h-full grid-cols-3 gap-2">
            {(
              [
                [
                  "baseMaxManaLevel",
                  "Base Max Mana",
                  `+${miscMetrics.baseMaxManaBonus} Mana`,
                  "Raises starting & boosted Mana cap across Lv.1–6.",
                  "💧",
                  15,
                ],
                [
                  "baseManaRegenLevel",
                  "Base Mana Regen",
                  `+${miscMetrics.baseManaRegenBonus}/s`,
                  "Increases baseline Mana/sec before Mana Booster.",
                  "⚡",
                  15,
                ],
                [
                  "manaBoosterEffLevel",
                  "Mana Booster Eff.",
                  `-${Math.round((1 - miscMetrics.manaBoosterCostMult) * 100)}% Cost / +${Math.round((miscMetrics.manaBoosterBonusMult - 1) * 100)}%`,
                  "Makes in-match Mana Booster Lv.1–6 cheaper & stronger.",
                  "🔮",
                  10,
                ],
                [
                  "unitCooldownLevel",
                  "Unit Cool-Time",
                  `-${Math.round((1 - miscMetrics.unitCooldownMult) * 100)}% CD`,
                  "Shortens unit card spawn cooldowns for stronger pushes.",
                  "⏱️",
                  10,
                ],
                [
                  "goldBonusLevel",
                  "Gold Drop Bonus",
                  `+${Math.round((miscMetrics.goldBonusMult - 1) * 100)}% Gold`,
                  "Increases Gold dropped by every defeated enemy.",
                  "🪙",
                  10,
                ],
                [
                  "stoneDropLevel",
                  "Stone Drop Chance",
                  `${Math.round(miscMetrics.stoneDropChance * 100)}% Bonus`,
                  "Higher chance for extra Enhancement Stones after battles.",
                  "💎",
                  5,
                ],
              ] as const
            ).map(([field, title, val, desc, emoji, maxLv]) => {
              const lv = progress.misc[field];
              const cost = getMiscUpgradeCost(lv);
              return (
                <div
                  key={field}
                  className="ink-panel flex flex-col justify-between rounded-xl bg-[#1e1813] p-2.5"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-lg">{emoji}</span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-black text-[#f5b935]">
                        Lv.{lv}/{maxLv}
                      </span>
                    </div>
                    <h3 className="mt-0.5 text-[11px] font-black uppercase text-white">{title}</h3>
                    <div className="text-sm font-black text-[#3fe0a8]">{val}</div>
                    <p className="mt-0.5 text-[9px] leading-tight text-[#e6dac3]/75">{desc}</p>
                  </div>
                  <button
                    data-testid={`btn-misc-${field}`}
                    onClick={() => upgradeMiscField(field, maxLv)}
                    disabled={lv >= maxLv || progress.gold < cost}
                    className="ink-btn mt-1.5 w-full rounded-lg bg-[#2563eb] py-1 text-[10px] font-black text-white disabled:opacity-40"
                  >
                    {lv >= maxLv ? "MAXED" : `UPGRADE (🪙 ${cost})`}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 5: SKILLS */}
        {tab === "skills" && (
          <div className="flex h-full flex-col justify-between">
            <div className="mb-2 text-xs text-[#e6dac3]/80">
              Equip up to <strong className="text-[#f5b935]">3 Active Battle Skills</strong> for your hotbar (
              {progress.equippedSkills.length}/3 equipped).
            </div>
            <div className="grid flex-1 grid-cols-5 gap-2.5">
              {SKILL_ORDER.map((sid) => {
                const s = SKILLS[sid];
                const eq = progress.equippedSkills.includes(sid);
                return (
                  <button
                    key={sid}
                    onClick={() => toggleEquipSkill(sid)}
                    className={`ink-btn flex flex-col justify-between rounded-2xl p-3 text-left ${
                      eq ? "bg-[#31261a] ring-2 ring-[#f5b935]" : "bg-[#1e1813]"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-2xl">{s.icon}</span>
                        {eq && (
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#22c55e] text-[#111]">
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        )}
                      </div>
                      <div className="mt-2 text-xs font-black text-white">{s.name}</div>
                      <p className="mt-1 text-[10px] leading-snug text-[#e6dac3]/75">{s.description}</p>
                    </div>
                    <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-1.5 text-[10px] font-black">
                      <span className="text-[#38bdf8]">{s.manaCost} Mana</span>
                      <span className="text-white/60">{s.cooldown}s CD</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
