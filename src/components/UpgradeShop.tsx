"use client";

import { useState } from "react";
import { ArrowLeft, Check, Sparkles, Shield, Swords, Crown, Zap, Lock, Coins } from "lucide-react";
import {
  computeCastleMetrics,
  computeHeroStats,
  computeMiscMetrics,
  computeUnitStats,
  getBowPowerTier,
  getCastleUpgradeCost,
  getHeroLevelUpCost,
  getMiscUpgradeCost,
  getTechEvolutionCost,
  getUnitUpgradeGoldCost,
  HERO_ORDER,
  HEROES,
  SKILL_ORDER,
  SKILLS,
  UNIT_ORDER,
  UNITS,
} from "@/game/data";
import { sfx } from "@/game/audio";
import { HeroId, HeroStatsAllocation, PlayerProgress, SkillId, UnitId } from "@/game/types";

interface UpgradeShopProps {
  progress: PlayerProgress;
  onUpdateProgress: (next: PlayerProgress) => void;
  onBack: () => void;
}

type ShopTab = "units" | "castle" | "misc" | "heroes" | "skills";

export function UpgradeShop({ progress, onUpdateProgress, onBack }: UpgradeShopProps) {
  const [tab, setTab] = useState<ShopTab>("units");
  const [selectedUnit, setSelectedUnit] = useState<UnitId>(progress.equippedUnits[0] || "swordsman");
  const [selectedHero, setSelectedHero] = useState<HeroId>(progress.equippedHero);

  // --- Unit Actions ---
  const uDef = UNITS[selectedUnit];
  const uProg = progress.units[selectedUnit];
  const uStats = computeUnitStats(selectedUnit, uProg.level, uProg.tech);
  const uGoldCost = getUnitUpgradeGoldCost(uProg.level);
  const nextTech = uProg.tech < 3 ? ((uProg.tech + 1) as 2 | 3) : null;
  const techCost = nextTech ? getTechEvolutionCost(nextTech) : null;
  const isEquippedUnit = progress.equippedUnits.includes(selectedUnit);

  const unlockUnit = () => {
    if (progress.gold < uDef.unlockCost) return;
    sfx.playManaChime();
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
    if (!uProg.unlocked || uProg.level >= 15 || progress.gold < uGoldCost) return;
    sfx.playManaChime();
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

  const toggleEquipUnit = () => {
    if (!uProg.unlocked) return;
    if (isEquippedUnit) {
      if (progress.equippedUnits.length <= 1) return;
      onUpdateProgress({
        ...progress,
        equippedUnits: progress.equippedUnits.filter((id) => id !== selectedUnit),
      });
    } else {
      const next = [...progress.equippedUnits];
      if (next.length >= 6) next.pop();
      next.push(selectedUnit);
      onUpdateProgress({ ...progress, equippedUnits: next });
    }
  };

  // --- Castle Actions ---
  const cMetrics = computeCastleMetrics(
    progress.castle.hpLevel,
    progress.castle.bowDamageLevel,
    progress.castle.bowRangeLevel,
    progress.castle.bowRateLevel,
    progress.castle.maxEnergyLevel,
    progress.castle.energyRegenLevel
  );
  const bowTierInfo = getBowPowerTier(progress.castle.bowDamageLevel);

  const upgradeCastleField = (field: keyof PlayerProgress["castle"], maxLv: number) => {
    const curLv = progress.castle[field];
    if (curLv >= maxLv) return;
    const cost = getCastleUpgradeCost(curLv);
    if (progress.gold < cost) return;
    sfx.playManaChime();
    onUpdateProgress({
      ...progress,
      gold: progress.gold - cost,
      castle: { ...progress.castle, [field]: curLv + 1 },
    });
  };

  // --- Misc CW2 Utility Actions ---
  const miscMetrics = computeMiscMetrics(progress.misc);

  const upgradeMiscField = (field: keyof PlayerProgress["misc"]) => {
    const curLv = progress.misc[field];
    if (curLv >= 10) return;
    const cost = getMiscUpgradeCost(curLv);
    if (progress.gold < cost) return;
    sfx.playManaChime();
    onUpdateProgress({
      ...progress,
      gold: progress.gold - cost,
      misc: { ...progress.misc, [field]: curLv + 1 },
    });
  };

  // --- Hero Actions ---
  const hDef = HEROES[selectedHero];
  const hProg = progress.heroes[selectedHero];
  const hStats = computeHeroStats(selectedHero, hProg.level, hProg.stats);
  const hLvCost = getHeroLevelUpCost(hProg.level);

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
      <header className="flex shrink-0 items-center justify-between border-b-2 border-[#111] bg-[#1c1612] px-3 py-1.5">
        <div className="flex items-center gap-2">
          <button
            data-testid="btn-shop-back"
            onClick={onBack}
            className="ink-btn flex items-center gap-1 rounded-lg bg-[#2e261f] px-2.5 py-1 text-xs font-black text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> BACK
          </button>
          <h1 className="hidden md:block text-sm font-black uppercase tracking-wide text-[#f5b935]">
            War Foundry
          </h1>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-1">
          {(
            [
              ["units", "Units", Swords],
              ["castle", "Castle", Shield],
              ["misc", "Economy", Coins],
              ["heroes", "Heroes", Crown],
              ["skills", "Skills", Zap],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              data-testid={`tab-${key}`}
              onClick={() => setTab(key)}
              className={`ink-btn flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] sm:text-[11px] font-black uppercase ${
                tab === key ? "bg-[#f5b935] text-[#111]" : "bg-[#29221c] text-[#e6dac3]"
              }`}
            >
              <Icon className="h-3 w-3 sm:h-3.5 sm:w-3.5" /> {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 rounded-lg border-2 border-[#111] bg-[#120e0b] px-2.5 py-1 text-xs font-black">
          <span className="text-[#ffd166]">🪙 {progress.gold.toLocaleString()}</span>
          <span className="text-[#3fe0a8]">💎 {progress.stones}</span>
        </div>
      </header>

      {/* Main Tab Body */}
      <div className="min-h-0 flex-1 overflow-hidden p-2.5">
        {/* UNITS TAB */}
        {tab === "units" && (
          <div className="grid h-full grid-cols-12 gap-3">
            <div className="no-scrollbar col-span-7 grid grid-cols-4 gap-2 overflow-y-auto pr-1 content-start">
              {UNIT_ORDER.map((id) => {
                const def = UNITS[id];
                const up = progress.units[id];
                const eq = progress.equippedUnits.includes(id);
                const active = selectedUnit === id;
                return (
                  <button
                    key={id}
                    onClick={() => setSelectedUnit(id)}
                    className={`ink-btn relative flex flex-col items-center rounded-xl p-1.5 text-center ${
                      active
                        ? "bg-[#382d20] ring-2 ring-[#f5b935]"
                        : up.unlocked
                        ? "bg-[#211b16] hover:bg-[#2c241d]"
                        : "bg-[#171310] opacity-70"
                    }`}
                  >
                    {eq && (
                      <span className="absolute right-1 top-1 rounded bg-[#22c55e] px-1 text-[8px] font-black text-[#111]">
                        IN DECK
                      </span>
                    )}
                    {!up.unlocked && (
                      <Lock className="absolute left-1.5 top-1.5 h-3 w-3 text-[#f5b935]" />
                    )}
                    <img
                      src={`/assets/sprites/${def.spriteKey}.png`}
                      alt={def.names[0]}
                      className="h-11 w-11 object-contain"
                    />
                    <div className="mt-0.5 line-clamp-1 text-[10px] font-black leading-tight text-white">
                      {def.names[up.tech - 1]}
                    </div>
                    <div className="text-[9px] font-bold text-[#f5b935]">
                      {up.unlocked ? `Lv.${up.level} • T${up.tech}` : `🪙 ${def.unlockCost}`}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="ink-panel col-span-5 flex flex-col justify-between rounded-2xl bg-[#1e1813] p-3">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 border-[#111] bg-[#2c241d]">
                      <img
                        src={`/assets/sprites/${uDef.spriteKey}.png`}
                        alt={uDef.names[uProg.tech - 1]}
                        className="h-12 w-12 object-contain"
                      />
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-[#f5b935] px-1.5 py-0.5 text-[9px] font-black uppercase text-[#111]">
                          {uDef.cultureTag}
                        </span>
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#3fe0a8]">
                          {uDef.lane} • {uDef.role}
                        </span>
                      </div>
                      <h2 className="mt-0.5 text-sm font-black text-white">
                        {uDef.names[uProg.tech - 1]}
                      </h2>
                      <div className="text-[11px] font-bold text-[#ffd166]">
                        Lv.{uProg.level}/15 • Tech Tier {uProg.tech}/3
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-[#14100d] p-2 text-center text-[10px]">
                  <div>
                    <div className="text-white/55">HP</div>
                    <div className="font-black text-[#4ade80]">{uStats.maxHp}</div>
                  </div>
                  <div>
                    <div className="text-white/55">ATK</div>
                    <div className="font-black text-[#fb923c]">{uStats.atk}</div>
                  </div>
                  <div>
                    <div className="text-white/55">MANA</div>
                    <div className="font-black text-[#38bdf8]">{uStats.manaCost}</div>
                  </div>
                  <div>
                    <div className="text-white/55">RANGE</div>
                    <div className="font-black text-white">{uDef.range}</div>
                  </div>
                  <div>
                    <div className="text-white/55">SPEED</div>
                    <div className="font-black text-white">{uDef.speed}</div>
                  </div>
                  <div>
                    <div className="text-white/55">ANTI-AIR</div>
                    <div className="font-black text-white">{uDef.targetAir ? "YES" : "NO"}</div>
                  </div>
                </div>
              </div>

              <div className="mt-2 flex flex-col gap-1.5">
                {!uProg.unlocked ? (
                  <button
                    onClick={unlockUnit}
                    disabled={progress.gold < uDef.unlockCost}
                    className="ink-btn w-full rounded-xl bg-[#f5b935] py-2 text-xs font-black text-[#111] disabled:opacity-40"
                  >
                    UNLOCK WARRIOR (🪙 {uDef.unlockCost})
                  </button>
                ) : (
                  <>
                    <div className="flex gap-2">
                      <button
                        data-testid="btn-upgrade-unit"
                        onClick={upgradeUnit}
                        disabled={uProg.level >= 15 || progress.gold < uGoldCost}
                        className="ink-btn flex-1 rounded-xl bg-[#2563eb] py-2 text-xs font-black text-white disabled:opacity-40"
                      >
                        {uProg.level >= 15 ? "MAX LEVEL" : `LEVEL UP (🪙 ${uGoldCost})`}
                      </button>
                      <button
                        onClick={toggleEquipUnit}
                        className={`ink-btn rounded-xl px-3 py-2 text-xs font-black ${
                          isEquippedUnit ? "bg-[#22c55e] text-[#111]" : "bg-[#352c24] text-white"
                        }`}
                      >
                        {isEquippedUnit ? "EQUIPPED ✓" : "EQUIP"}
                      </button>
                    </div>

                    {nextTech && techCost && (
                      <button
                        onClick={evolveUnit}
                        disabled={
                          uProg.level < techCost.minLevel ||
                          progress.gold < techCost.gold ||
                          progress.stones < techCost.stones
                        }
                        className="ink-btn flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#1ea87c] to-[#f5b935] py-1.5 text-[11px] font-black text-[#111] disabled:opacity-40"
                      >
                        <Sparkles className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          EVOLVE TECH {nextTech} (Lv.{techCost.minLevel} • 🪙{techCost.gold} • 💎{techCost.stones})
                        </span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* CASTLE & EVOLVING BOW TIERS TAB */}
        {tab === "castle" && (
          <div className="grid h-full grid-cols-12 gap-2.5">
            <div className="ink-panel col-span-4 flex flex-col items-center justify-between rounded-2xl bg-[#1e1813] p-3 text-center">
              <div className="flex flex-wrap items-center justify-center gap-1">
                <span className="rounded-full bg-[#f5b935] px-2 py-0.5 text-[9px] font-black uppercase text-[#111]">
                  Citadel Tier {cMetrics.tier}/3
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
                className="my-1 h-28 w-auto object-contain drop-shadow-[0_6px_8px_rgba(0,0,0,0.8)]"
              />
              <div className="w-full rounded-xl border border-white/10 bg-[#14100d] p-2 text-left">
                <div className="text-[9px] font-black uppercase text-[#f5b935]">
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

            <div className="no-scrollbar col-span-8 grid grid-cols-3 gap-2 overflow-y-auto content-start">
              {(
                [
                  ["hpLevel", "Fortress HP", `${cMetrics.maxHp} HP`, "Fortifies walls & Castle Tiers", 15],
                  ["bowDamageLevel", "Bow Power", `${cMetrics.bowDamage} DMG`, bowTierInfo.description, 20],
                  ["bowRangeLevel", "Turret Range", `${cMetrics.bowRangeSpeed} vel`, "Extends ballistic reach across map", 15],
                  ["bowRateLevel", "Fire Rate", `${(1 / cMetrics.bowFireDelay).toFixed(1)}/s`, "Faster turret draw & Auto-Bow cadence", 15],
                  ["maxEnergyLevel", "Max Energy", `${cMetrics.bowMaxEnergy} EN`, "Larger yellow Castle Energy pool", 15],
                  ["energyRegenLevel", "Energy Regen", `+${cMetrics.bowEnergyRegen.toFixed(0)}/s`, "Faster recharge between volleys", 15],
                ] as const
              ).map(([field, title, val, desc, maxLv]) => {
                const lv = progress.castle[field];
                const cost = getCastleUpgradeCost(lv);
                return (
                  <div key={field} className="ink-panel flex flex-col justify-between rounded-xl bg-[#1e1813] p-2.5">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-black text-[#f5b935]">{title}</span>
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-black">
                          Lv.{lv}/{maxLv}
                        </span>
                      </div>
                      <div className="mt-1 text-base font-black text-white">{val}</div>
                      <p className="mt-0.5 line-clamp-2 text-[9px] leading-tight text-[#e6dac3]/70">{desc}</p>
                    </div>
                    <button
                      data-testid={`btn-castle-${field}`}
                      onClick={() => upgradeCastleField(field, maxLv)}
                      disabled={lv >= maxLv || progress.gold < cost}
                      className="ink-btn mt-2 w-full rounded-lg bg-[#2563eb] py-1.5 text-[10px] font-black text-white disabled:opacity-40"
                    >
                      {lv >= maxLv ? "MAXED" : `UPGRADE (🪙 ${cost})`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* MISC / ECONOMY TAB (Classic CW2 Utility Upgrades) */}
        {tab === "misc" && (
          <div className="flex h-full flex-col justify-between">
            <div className="mb-2 flex items-center justify-between text-xs text-[#e6dac3]/85">
              <span>
                Classic <strong className="text-[#f5b935]">Cartoon Wars 2</strong> economy &amp; cooldown upgrades apply permanently across Campaign, Hero Raid, and Bring-Your-Army PvP.
              </span>
            </div>
            <div className="grid flex-1 grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(
                [
                  [
                    "unitCooldownLevel",
                    "Unit Cool-Time",
                    `-${Math.round((1 - miscMetrics.unitCooldownMult) * 100)}% CD`,
                    "Shortens spawn card cooldowns so you can push harder late-game.",
                    "⏱️",
                  ],
                  [
                    "goldBonusLevel",
                    "Gold Drop Bonus",
                    `+${Math.round((miscMetrics.goldBonusMult - 1) * 100)}% Gold`,
                    "Increases Gold earned from every enemy warrior defeated in battle.",
                    "🪙",
                  ],
                  [
                    "baseMaxManaLevel",
                    "Base Max Mana",
                    `+${miscMetrics.baseMaxManaBonus} Mana`,
                    "Expands your starting and boosted Mana capacity across all Lv.1–6 tiers.",
                    "💧",
                  ],
                  [
                    "baseManaRegenLevel",
                    "Base Mana Regen",
                    `+${miscMetrics.baseManaRegenBonus}/s`,
                    "Boosts your starting Mana regeneration before Mana Booster upgrades.",
                    "⚡",
                  ],
                ] as const
              ).map(([field, title, val, desc, emoji]) => {
                const lv = progress.misc[field];
                const cost = getMiscUpgradeCost(lv);
                return (
                  <div
                    key={field}
                    className="ink-panel flex flex-col justify-between rounded-2xl bg-[#1e1813] p-3"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-xl">{emoji}</span>
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-black text-[#f5b935]">
                          Lv.{lv}/10
                        </span>
                      </div>
                      <h3 className="mt-1.5 text-xs font-black uppercase text-white">{title}</h3>
                      <div className="mt-0.5 text-lg font-black text-[#3fe0a8]">{val}</div>
                      <p className="mt-1 text-[10px] leading-snug text-[#e6dac3]/75">{desc}</p>
                    </div>
                    <button
                      data-testid={`btn-misc-${field}`}
                      onClick={() => upgradeMiscField(field)}
                      disabled={lv >= 10 || progress.gold < cost}
                      className="ink-btn mt-2 w-full rounded-xl bg-[#2563eb] py-1.5 text-xs font-black text-white disabled:opacity-40"
                    >
                      {lv >= 10 ? "MAXED" : `UPGRADE (🪙 ${cost})`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* HEROES TAB */}
        {tab === "heroes" && (
          <div className="grid h-full grid-cols-12 gap-3">
            <div className="no-scrollbar col-span-5 flex flex-col gap-2 overflow-y-auto pr-1">
              {HERO_ORDER.map((hid) => {
                const hd = HEROES[hid];
                const hp = progress.heroes[hid];
                const eq = progress.equippedHero === hid;
                const sel = selectedHero === hid;
                return (
                  <button
                    key={hid}
                    onClick={() => setSelectedHero(hid)}
                    className={`ink-btn flex items-center gap-2.5 rounded-xl p-2 text-left ${
                      sel ? "bg-[#382d20] ring-2 ring-[#f5b935]" : "bg-[#211b16]"
                    }`}
                  >
                    <img
                      src={`/assets/sprites/${hd.spriteKey}.png`}
                      alt={hd.name}
                      className="h-11 w-11 shrink-0 object-contain"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-black text-white">{hd.name}</span>
                        {eq && (
                          <span className="rounded bg-[#22c55e] px-1 text-[8px] font-black text-[#111]">
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-bold text-[#f5b935]">
                        {hp.unlocked ? `Lv.${hp.level} • ${hd.cultureTag}` : `Locked • 🪙 ${hd.unlockCost}`}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="ink-panel col-span-7 flex flex-col justify-between rounded-2xl bg-[#1e1813] p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src={`/assets/sprites/${hDef.spriteKey}.png`}
                    alt={hDef.name}
                    className="h-14 w-14 rounded-xl border-2 border-[#111] bg-[#2a221b] p-1 object-contain"
                  />
                  <div>
                    <h2 className="text-sm font-black text-white">{hDef.name}</h2>
                    <div className="text-[11px] font-bold text-[#3fe0a8]">
                      Skill: {hDef.skillName} — {hDef.skillDesc}
                    </div>
                  </div>
                </div>
                {hProg.unlocked && (
                  <button
                    onClick={() => onUpdateProgress({ ...progress, equippedHero: selectedHero })}
                    className={`ink-btn shrink-0 rounded-lg px-3 py-1.5 text-xs font-black ${
                      progress.equippedHero === selectedHero
                        ? "bg-[#22c55e] text-[#111]"
                        : "bg-[#f5b935] text-[#111]"
                    }`}
                  >
                    {progress.equippedHero === selectedHero ? "ACTIVE ✓" : "SELECT HERO"}
                  </button>
                )}
              </div>

              <div className="my-1.5 rounded-xl border border-white/10 bg-[#14100d] p-2">
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="font-black uppercase text-[#f5b935]">Hero Stat Distribution</span>
                  <span className="font-black text-[#3fe0a8]">
                    Unspent Points: {hProg.unspentPoints}
                  </span>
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
                    <div key={k} className="flex flex-col items-center rounded-lg bg-[#221b16] p-1.5 text-center">
                      <span className="text-[9px] font-bold text-white/60">{lbl}</span>
                      <span className="text-xs font-black text-white">{val}</span>
                      <button
                        disabled={!hProg.unlocked || hProg.unspentPoints <= 0}
                        onClick={() => allocateHeroStat(k)}
                        className="mt-1 w-full rounded bg-[#f5b935] py-0.5 text-[10px] font-black text-[#111] disabled:opacity-25"
                      >
                        +1 ({hProg.stats[k]})
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {!hProg.unlocked ? (
                <button
                  onClick={unlockHero}
                  disabled={progress.gold < hDef.unlockCost}
                  className="ink-btn w-full rounded-xl bg-[#f5b935] py-2 text-xs font-black text-[#111] disabled:opacity-40"
                >
                  RECRUIT HERO (🪙 {hDef.unlockCost})
                </button>
              ) : (
                <button
                  onClick={levelUpHero}
                  disabled={hProg.level >= 20 || progress.gold < hLvCost}
                  className="ink-btn w-full rounded-xl bg-[#2563eb] py-2 text-xs font-black text-white disabled:opacity-40"
                >
                  {hProg.level >= 20
                    ? "MAX HERO LEVEL"
                    : `LEVEL UP HERO TO LV.${hProg.level + 1} (+3 STAT PTS) • 🪙 ${hLvCost}`}
                </button>
              )}
            </div>
          </div>
        )}

        {/* SKILLS TAB */}
        {tab === "skills" && (
          <div className="flex h-full flex-col justify-between">
            <div className="mb-2 text-xs text-[#e6dac3]/80">
              Equip up to <strong className="text-[#f5b935]">3 Active Battle Skills</strong> for your hotbar ({progress.equippedSkills.length}/3 equipped).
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
