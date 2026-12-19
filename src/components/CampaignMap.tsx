"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Crown,
  Gift,
  Lock,
  Shield,
  Skull,
  Star,
  Swords,
  X,
} from "lucide-react";
import { AudioControls } from "@/components/AudioControls";
import { FullscreenButton } from "@/components/FullscreenControls";
import {
  CAMPAIGN_ACTS,
  CAMPAIGN_STAGES_18,
  CampaignStageConfig,
  getActStarsEarned,
} from "@/data/campaignStages";
import { sfx } from "@/game/audio";
import { UNITS } from "@/game/data";
import { PlayerProgress } from "@/game/types";

interface CampaignMapProps {
  progress: PlayerProgress;
  onUpdateProgress: (next: PlayerProgress) => void;
  onStartStage: (stage: CampaignStageConfig) => void;
  onEditDeck: () => void;
  onBack: () => void;
}

const DIFF_STYLES: Record<CampaignStageConfig["difficulty"], string> = {
  Normal: "bg-[#22c55e] text-[#111]",
  Hard: "bg-[#f5b935] text-[#111]",
  Elite: "bg-[#a855f7] text-white",
  BOSS: "bg-[#ef4444] text-white",
};

export function CampaignMap({
  progress,
  onUpdateProgress,
  onStartStage,
  onEditDeck,
  onBack,
}: CampaignMapProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ active: boolean; startX: number; scrollLeft: number; moved: boolean }>({
    active: false,
    startX: 0,
    scrollLeft: 0,
    moved: false,
  });

  const frontierStage = Math.min(18, Math.max(1, progress.highestStage));
  const initialAct = (CAMPAIGN_STAGES_18[frontierStage - 1]?.act ?? 1) as 1 | 2 | 3;

  const [activeAct, setActiveAct] = useState<1 | 2 | 3>(initialAct);
  const [selectedStage, setSelectedStage] = useState<CampaignStageConfig | null>(null);
  const [chestToast, setChestToast] = useState<string | null>(null);

  const totalStars = Object.values(progress.stageStars || {}).reduce((acc, s) => acc + s, 0);
  const actInfo = CAMPAIGN_ACTS[activeAct];
  const actStars = getActStarsEarned(activeAct, progress.stageStars || {});
  const actChestClaimed = (progress.claimedActChests || []).includes(activeAct);
  const canClaimActChest = !actChestClaimed && actStars >= actInfo.chestStarsRequired;

  const scrollToAct = (act: 1 | 2 | 3, smooth = true) => {
    setActiveAct(act);
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const frac = act === 1 ? 0 : act === 2 ? 0.48 : 1;
    el.scrollTo({ left: maxScroll * frac, behavior: smooth ? "smooth" : "auto" });
  };

  useEffect(() => {
    scrollToAct(initialAct, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleScroll = () => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = Math.max(1, el.scrollWidth - el.clientWidth);
    const frac = el.scrollLeft / maxScroll;
    const nextAct: 1 | 2 | 3 = frac < 0.32 ? 1 : frac < 0.72 ? 2 : 3;
    if (nextAct !== activeAct) setActiveAct(nextAct);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    const el = scrollerRef.current;
    if (!el) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      scrollLeft: el.scrollLeft,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || !scrollerRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    if (Math.abs(dx) > 6) dragRef.current.moved = true;
    scrollerRef.current.scrollLeft = dragRef.current.scrollLeft - dx;
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleClaimActChest = () => {
    if (!canClaimActChest) return;
    sfx.playUpgradeBuy();
    sfx.playGoldCoin();
    onUpdateProgress({
      ...progress,
      gold: progress.gold + actInfo.chestGold,
      stones: progress.stones + actInfo.chestStones,
      claimedActChests: [...(progress.claimedActChests || []), activeAct],
    });
    setChestToast(`ACT ${activeAct} MASTERY CHEST: +${actInfo.chestGold}G & +${actInfo.chestStones}💎!`);
    setTimeout(() => setChestToast(null), 3200);
  };

  const isFirstClearRemaining = selectedStage
    ? !(progress.claimedFirstClears || []).includes(selectedStage.stage)
    : false;

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#0d0b09] text-[#f4ead5]">
      {/* Top Bar: Back + Act I/II/III Jump Tabs + Mastery Chest + Stars + Fullscreen */}
      <header className="relative z-20 flex shrink-0 items-center justify-between gap-2 border-b-2 border-[#111] bg-[#1a1410]/95 px-2.5 py-1.5">
        <div className="flex items-center gap-1.5">
          <button
            data-testid="btn-map-back"
            onClick={onBack}
            className="ink-btn flex items-center gap-1 rounded-lg bg-[#2e261f] px-2 py-1 text-[11px] font-black text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> MENU
          </button>

          {/* Act Jump Tabs */}
          <div className="flex items-center gap-1">
            {([1, 2, 3] as const).map((a) => (
              <button
                key={a}
                data-testid={`btn-act-tab-${a}`}
                onClick={() => scrollToAct(a, true)}
                className={`ink-btn rounded-lg px-2 py-1 text-[10px] font-black uppercase ${
                  activeAct === a ? "bg-[#f5b935] text-[#111]" : "bg-[#29211a] text-[#e6dac3]"
                }`}
              >
                ACT {a === 1 ? "I" : a === 2 ? "II" : "III"}
              </button>
            ))}
          </div>
        </div>

        {/* Center/Right: Act Mastery Chest + Total Stars + Currencies + Fullscreen */}
        <div className="flex items-center gap-1.5">
          <button
            data-testid="btn-act-chest"
            onClick={handleClaimActChest}
            disabled={!canClaimActChest}
            title={`Earn ${actInfo.chestStarsRequired}/18 Stars in Act ${activeAct} for +${actInfo.chestGold}G & +${actInfo.chestStones} Stones`}
            className={`ink-btn flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-black ${
              canClaimActChest
                ? "bg-gradient-to-r from-[#f5b935] to-[#1ea87c] text-[#111] animate-pulse"
                : actChestClaimed
                ? "bg-[#1a3324] text-[#4ade80]"
                : "bg-[#261f19] text-[#e6dac3]/80"
            }`}
          >
            <Gift className="h-3.5 w-3.5" />
            <span>
              {actChestClaimed
                ? `ACT ${activeAct} ✓`
                : `ACT ${activeAct}: ${actStars}/${actInfo.chestStarsRequired}★`}
            </span>
          </button>

          <div
            data-testid="total-stars-badge"
            className="flex items-center gap-1 rounded-lg border-2 border-[#111] bg-[#120e0b] px-2 py-1 text-[10px] font-black text-[#ffd166]"
          >
            <Star className="h-3 w-3 fill-[#ffd166] text-[#ffd166]" />
            <span>{totalStars}/54</span>
          </div>

          <div className="hidden sm:flex items-center gap-1.5 rounded-lg border-2 border-[#111] bg-[#120e0b] px-2 py-1 text-[10px] font-black">
            <span className="text-[#ffd166]">🪙{progress.gold.toLocaleString()}</span>
            <span className="text-[#3fe0a8]">💎{progress.stones}</span>
          </div>

          <AudioControls progress={progress} onUpdateProgress={onUpdateProgress} compact />
          <FullscreenButton compact />
        </div>
      </header>

      {/* Mastery Chest Toast */}
      {chestToast && (
        <div className="pointer-events-none absolute left-1/2 top-12 z-40 -translate-x-1/2 rounded-full border-2 border-[#111] bg-[#f5b935] px-4 py-1 text-xs font-black text-[#111] shadow-xl">
          🎁 {chestToast}
        </div>
      )}

      {/* Horizontally Pannable Panoramic World Map */}
      <div
        ref={scrollerRef}
        data-testid="campaign-map-scroller"
        onScroll={handleScroll}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className="no-scrollbar relative min-h-0 flex-1 w-full cursor-grab overflow-x-auto overflow-y-hidden active:cursor-grabbing"
      >
        <div className="relative h-full min-w-[1680px] w-[220%]">
          {/* Illustrated 3-Act Fantasy-Cartoon Map */}
          <img
            src="/assets/maps/campaign_world_map.png"
            alt="Campaign World Map"
            draggable={false}
            className="pointer-events-none h-full w-full object-cover select-none"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/35" />

          {/* Floating Act Region Banners */}
          {([1, 2, 3] as const).map((a) => {
            const leftPct = a === 1 ? 16 : a === 2 ? 50 : 84;
            return (
              <div
                key={a}
                className="pointer-events-none absolute top-2 -translate-x-1/2 rounded-full border-2 border-[#111] bg-[#14100d]/85 px-3 py-0.5 text-[10px] font-black uppercase tracking-wider shadow-md"
                style={{ left: `${leftPct}%`, color: CAMPAIGN_ACTS[a].themeColor }}
              >
                {CAMPAIGN_ACTS[a].title}
              </div>
            );
          })}

          {/* SVG Winding Path Connecting All 18 Nodes */}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            {CAMPAIGN_STAGES_18.slice(0, -1).map((st, idx) => {
              const next = CAMPAIGN_STAGES_18[idx + 1];
              const unlocked = next.stage <= progress.highestStage;
              return (
                <g key={st.code}>
                  <line
                    x1={st.mapPos.xPct}
                    y1={st.mapPos.yPct}
                    x2={next.mapPos.xPct}
                    y2={next.mapPos.yPct}
                    stroke="#111111"
                    strokeWidth="1.25"
                    strokeLinecap="round"
                    opacity={0.75}
                  />
                  <line
                    x1={st.mapPos.xPct}
                    y1={st.mapPos.yPct}
                    x2={next.mapPos.xPct}
                    y2={next.mapPos.yPct}
                    stroke={unlocked ? "#ffd166" : "#7a7267"}
                    strokeWidth="0.55"
                    strokeDasharray={unlocked ? "none" : "1.2 1.2"}
                    strokeLinecap="round"
                  />
                </g>
              );
            })}
          </svg>

          {/* 18 Interactive Stage Nodes */}
          {CAMPAIGN_STAGES_18.map((st) => {
            const unlocked = st.stage <= progress.highestStage;
            const stars = progress.stageStars?.[st.stage] ?? 0;
            const completed = stars > 0;
            const isFrontier = st.stage === frontierStage;
            const isBoss = st.difficulty === "BOSS";
            const isSelected = selectedStage?.stage === st.stage;

            return (
              <div
                key={st.code}
                className="absolute -translate-x-1/2 -translate-y-1/2"
                style={{ left: `${st.mapPos.xPct}%`, top: `${st.mapPos.yPct}%` }}
              >
                {/* Pulsing Frontier Ring */}
                {isFrontier && (
                  <span className="pointer-events-none absolute -inset-2 rounded-full border-2 border-[#ffd166] bg-[#ffd166]/20 animate-ping" />
                )}

                <button
                  data-testid={`stage-node-${st.code}`}
                  disabled={!unlocked}
                  onClick={() => {
                    if (dragRef.current.moved || !unlocked) return;
                    sfx.playSpawnPop();
                    setSelectedStage(st);
                  }}
                  className={`ink-btn relative flex flex-col items-center justify-center rounded-full font-black transition ${
                    isBoss ? "h-12 w-12" : "h-9 w-9"
                  } ${
                    !unlocked
                      ? "cursor-not-allowed bg-[#24201c]/90 text-white/40"
                      : isBoss
                      ? "bg-gradient-to-b from-[#ef4444] to-[#991b1b] text-[#ffd166] ring-2 ring-[#f59e0b]"
                      : completed
                      ? "bg-gradient-to-b from-[#22c55e] to-[#15803d] text-[#111]"
                      : "bg-gradient-to-b from-[#f5b935] to-[#d97706] text-[#111]"
                  } ${isSelected ? "scale-110 ring-3 ring-white" : ""}`}
                >
                  {!unlocked ? (
                    <Lock className="h-3.5 w-3.5" />
                  ) : isBoss ? (
                    <>
                      <Skull className="h-4 w-4" />
                      <span className="text-[9px] leading-none">{st.code}</span>
                    </>
                  ) : (
                    <span className="text-[11px] leading-none">{st.code}</span>
                  )}
                </button>

                {/* Earned 1-3 Stars Pill */}
                {completed && (
                  <div
                    data-testid={`stage-stars-${st.code}`}
                    className="pointer-events-none mt-0.5 flex items-center justify-center gap-0.5 rounded-full border border-[#111] bg-[#14100d]/90 px-1.5 py-0.5"
                  >
                    {[1, 2, 3].map((n) => (
                      <Star
                        key={n}
                        className={`h-2.5 w-2.5 ${
                          n <= stars ? "fill-[#ffd166] text-[#ffd166]" : "text-white/25"
                        }`}
                      />
                    ))}
                  </div>
                )}

                {isBoss && unlocked && !completed && (
                  <div className="pointer-events-none mt-0.5 whitespace-nowrap rounded bg-[#991b1b] px-1.5 py-0.5 text-center text-[8px] font-black uppercase text-[#ffd166] border border-[#111]">
                    BOSS
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Stage Briefing Drawer (Compact Non-Overlapping Right Overlay Card) */}
      {selectedStage && (
        <div
          data-testid="stage-briefing-drawer"
          className="ink-panel absolute bottom-2 right-2 top-[48px] z-30 flex w-[286px] sm:w-[312px] flex-col justify-between rounded-2xl bg-[#1a1410]/96 p-3 backdrop-blur-md"
        >
          <div className="flex flex-col gap-2 overflow-y-auto no-scrollbar">
            {/* Header */}
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="rounded bg-[#f5b935] px-1.5 py-0.5 text-[9px] font-black text-[#111]">
                    STAGE {selectedStage.code}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[9px] font-black uppercase ${
                      DIFF_STYLES[selectedStage.difficulty]
                    }`}
                  >
                    {selectedStage.difficulty}
                  </span>
                  <span className="text-[9px] font-bold text-white/60">
                    Lv.{selectedStage.enemyUnitLevel} • T{selectedStage.enemyTechTier}
                  </span>
                </div>
                <h2 className="mt-1 text-sm font-black leading-tight text-white">
                  {selectedStage.name}
                </h2>
                <p className="mt-0.5 text-[10px] leading-snug text-[#e6dac3]/80">
                  {selectedStage.subtitle}
                </p>
              </div>
              <button
                onClick={() => setSelectedStage(null)}
                className="ink-btn flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#2e261f] text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Enemy Intel Preview */}
            <div className="rounded-xl border border-white/10 bg-[#120e0b] p-2">
              <div className="mb-1 flex items-center justify-between text-[9px] font-black uppercase text-[#f5b935]">
                <span>Enemy Intel</span>
                <span className="text-white/65">Castle {selectedStage.enemyCastleHp} HP</span>
              </div>
              <div className="flex items-center gap-1.5">
                {selectedStage.previewUnits.map((uid) => {
                  const u = UNITS[uid];
                  return (
                    <div
                      key={uid}
                      className="flex flex-1 flex-col items-center rounded-lg bg-[#211b16] p-1 text-center"
                    >
                      <img
                        src={`/assets/sprites/${u.spriteKey}.png`}
                        alt={u.names[0]}
                        className="h-9 w-9 object-contain"
                      />
                      <span className="mt-0.5 line-clamp-1 text-[8px] font-black text-white/90">
                        {u.names[0].split(" ")[0]}
                      </span>
                    </div>
                  );
                })}
              </div>
              {selectedStage.boss && (
                <div className="mt-1.5 flex items-center gap-1.5 rounded-lg border border-[#ef4444]/60 bg-[#3b1515] px-2 py-1 text-[9px] font-black text-[#ffd166]">
                  <Crown className="h-3.5 w-3.5 shrink-0 text-[#ef4444]" />
                  <span className="truncate">BOSS: {selectedStage.boss.name}</span>
                </div>
              )}
            </div>

            {/* First-Clear vs Repeat Farm Rewards */}
            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              <div
                className={`rounded-xl border p-1.5 ${
                  isFirstClearRemaining
                    ? "border-[#f5b935]/60 bg-[#2b2113]"
                    : "border-white/10 bg-[#14100d] opacity-65"
                }`}
              >
                <div className="text-[8px] font-black uppercase text-[#f5b935]">
                  {isFirstClearRemaining ? "First-Clear Bonus" : "First Clear ✓"}
                </div>
                <div className="mt-0.5 font-black text-white">
                  🪙{selectedStage.firstClearGold} &nbsp; 💎{selectedStage.firstClearStones}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#14100d] p-1.5">
                <div className="text-[8px] font-black uppercase text-[#3fe0a8]">Repeat Farm</div>
                <div className="mt-0.5 font-black text-white">
                  🪙{selectedStage.repeatGold} &nbsp; 💎{selectedStage.repeatStones}
                </div>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="mt-2 flex gap-1.5">
            <button
              data-testid="btn-briefing-edit-deck"
              onClick={onEditDeck}
              className="ink-btn flex items-center justify-center gap-1 rounded-xl bg-[#2563eb] px-2.5 py-2 text-[10px] font-black uppercase text-white"
            >
              <Shield className="h-3.5 w-3.5" /> DECK
            </button>
            <button
              data-testid="btn-briefing-start"
              onClick={() => onStartStage(selectedStage)}
              className="ink-btn flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#f5b935] to-[#e86f25] py-2 text-xs font-black uppercase text-[#111]"
            >
              <Swords className="h-4 w-4" /> START BATTLE
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
