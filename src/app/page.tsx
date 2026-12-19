"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BattleView } from "@/components/BattleView";
import { CampaignMap } from "@/components/CampaignMap";
import { Lobby2P } from "@/components/Lobby2P";
import { MainMenu } from "@/components/MainMenu";
import { PortraitGuard } from "@/components/PortraitGuard";
import { UpgradeShop } from "@/components/UpgradeShop";
import {
  buildStageEnemyLoadout,
  CampaignStageConfig,
  computeStarsForCastleHp,
  getCampaignStage,
} from "@/data/campaignStages";
import { assets } from "@/game/assets";
import { sfx } from "@/game/audio";
import {
  buildLoadout,
  computeMiscMetrics,
  createInitialProgress,
  getHeroXpToNext,
} from "@/game/data";
import { loadProgress, saveProgress } from "@/game/storage";
import {
  ArenaId,
  GameMode,
  MatchSummaryStats,
  PlayerLoadout,
  PlayerProgress,
  Side,
} from "@/game/types";
import { WebRTCPeerManager } from "@/net/peerManager";

type AppScreen = "menu" | "campaign_map" | "upgrades" | "lobby2p" | "battle";

interface ActiveBattleConfig {
  mode: GameMode;
  arena: ArenaId;
  stageNumber?: number;
  campaignStage?: CampaignStageConfig;
  leftLoadout: PlayerLoadout;
  rightLoadout: PlayerLoadout;
  localSide: Side;
  aiEnabled: boolean;
  aiIntervalSec?: number;
}

export default function HomePage() {
  const [progress, setProgress] = useState<PlayerProgress>(() => createInitialProgress());
  const [hydrated, setHydrated] = useState(false);
  const [screen, setScreen] = useState<AppScreen>("menu");
  const [returnFromUpgrades, setReturnFromUpgrades] = useState<AppScreen>("menu");
  const [lobbyInitialMode, setLobbyInitialMode] = useState<"host" | "join">("host");
  const [joinCodeFromUrl, setJoinCodeFromUrl] = useState<string | undefined>(undefined);
  const [battleCfg, setBattleCfg] = useState<ActiveBattleConfig | null>(null);

  const peerRef = useRef<WebRTCPeerManager | null>(null);
  if (!peerRef.current) {
    peerRef.current = new WebRTCPeerManager({});
  }

  useEffect(() => {
    const loaded = loadProgress();
    setProgress(loaded);
    sfx.init();
    sfx.applySettings({
      sfxMuted: loaded.muted,
      musicMuted: loaded.musicMuted,
      sfxVolume: loaded.sfxVolume,
      musicVolume: loaded.musicVolume,
    });
    assets.preloadAll();
    setHydrated(true);

    const params = new URLSearchParams(window.location.search);
    const join = params.get("join");
    if (join && join.trim().length >= 4) {
      setJoinCodeFromUrl(join.trim().toUpperCase());
      setLobbyInitialMode("join");
      setScreen("lobby2p");
    }

    return () => {
      peerRef.current?.destroy();
    };
  }, []);

  // Dynamic Music State Machine: smooth 600ms crossfade between Lobby/Map/Shop and Battle tracks
  useEffect(() => {
    if (!hydrated) return;
    if (screen === "menu" || screen === "campaign_map" || screen === "upgrades" || screen === "lobby2p") {
      sfx.playMusic("lobby");
    }
  }, [screen, hydrated]);

  const updateProgress = useCallback((next: PlayerProgress) => {
    setProgress(next);
    sfx.applySettings({
      sfxMuted: next.muted,
      musicMuted: next.musicMuted,
      sfxVolume: next.sfxVolume,
      musicVolume: next.musicVolume,
    });
    saveProgress(next);
  }, []);

  const handleStartCampaignStage = useCallback(
    (stage: CampaignStageConfig) => {
      setBattleCfg({
        mode: "campaign",
        arena: stage.arena,
        stageNumber: stage.stage,
        campaignStage: stage,
        leftLoadout: buildLoadout(progress, "unlocked"),
        rightLoadout: buildStageEnemyLoadout(stage),
        localSide: "left",
        aiEnabled: true,
        aiIntervalSec: stage.aiIntervalSec,
      });
      setScreen("battle");
    },
    [progress]
  );

  const handleStartQuickMatch = (arena: ArenaId) => {
    const refStage = getCampaignStage(Math.min(18, Math.max(1, progress.highestStage)));
    setBattleCfg({
      mode: "quick",
      arena,
      leftLoadout: buildLoadout(progress, "unlocked"),
      rightLoadout: buildStageEnemyLoadout({ ...refStage, arena }),
      localSide: "left",
      aiEnabled: true,
      aiIntervalSec: 2.5,
    });
    setScreen("battle");
  };

  const handleStartHeroRaid = (arena: ArenaId) => {
    const refStage = getCampaignStage(Math.min(6, Math.max(1, progress.highestStage)));
    setBattleCfg({
      mode: "hero_raid",
      arena,
      leftLoadout: buildLoadout(progress, "unlocked"),
      rightLoadout: buildStageEnemyLoadout({ ...refStage, arena }),
      localSide: "left",
      aiEnabled: true,
      aiIntervalSec: 3.1,
    });
    setScreen("battle");
  };

  const handleBattleFinished = useCallback(
    (result: { won: boolean; mode: GameMode; stageNumber?: number; killGold: number; stats: MatchSummaryStats }) => {
      let rewardGold = result.won ? 240 : 85;
      let rewardStones = result.won ? 3 : 1;
      let earnedStars: 1 | 2 | 3 | undefined;
      let isFirstClear = false;

      if (result.mode === "campaign" && result.stageNumber) {
        const st = getCampaignStage(result.stageNumber);
        const alreadyCleared = (progress.claimedFirstClears || []).includes(st.stage);
        if (result.won) {
          isFirstClear = !alreadyCleared;
          rewardGold = isFirstClear ? st.firstClearGold : st.repeatGold;
          rewardStones = isFirstClear ? st.firstClearStones : st.repeatStones;
          earnedStars = computeStarsForCastleHp(result.stats.leftCastleHp, result.stats.leftCastleMaxHp);
        } else {
          rewardGold = Math.round(st.repeatGold * 0.45);
          rewardStones = 0;
        }
      } else if (result.mode === "pvp_castle" || result.mode === "pvp_hero") {
        rewardGold = result.won ? 320 : 140;
        rewardStones = result.won ? 4 : 1;
      }

      const totalGold = rewardGold + (result.killGold || 0);
      const earnedXp = result.won ? 95 : 40;

      setProgress((prev) => {
        const miscM = computeMiscMetrics(prev.misc);
        const bonusStone = result.won && Math.random() < miscM.stoneDropChance ? 1 : 0;

        let nextHighest = prev.highestStage;
        const nextStageStars = { ...(prev.stageStars || {}) };
        let nextClaimed = prev.claimedFirstClears || [];

        if (result.won && result.mode === "campaign" && result.stageNumber) {
          nextHighest = Math.min(18, Math.max(prev.highestStage, result.stageNumber + 1));
          const prevStar = nextStageStars[result.stageNumber] ?? 0;
          if (earnedStars && earnedStars > prevStar) {
            nextStageStars[result.stageNumber] = earnedStars;
          }
          if (!nextClaimed.includes(result.stageNumber)) {
            nextClaimed = [...nextClaimed, result.stageNumber];
          }
        }

        // Grant Hero XP & auto-level active Hero
        const activeHeroId = prev.equippedHero;
        const curHero = prev.heroes[activeHeroId];
        let nextHero = curHero;
        if (curHero && curHero.unlocked) {
          let xp = curHero.xp + earnedXp;
          let level = curHero.level;
          let pts = curHero.unspentPoints;
          while (level < 20 && xp >= getHeroXpToNext(level)) {
            xp -= getHeroXpToNext(level);
            level += 1;
            pts += 3;
          }
          nextHero = { ...curHero, xp, level, unspentPoints: pts };
        }

        const updated: PlayerProgress = {
          ...prev,
          gold: prev.gold + totalGold,
          stones: prev.stones + rewardStones + bonusStone,
          highestStage: nextHighest,
          stageStars: nextStageStars,
          claimedFirstClears: nextClaimed,
          heroes: {
            ...prev.heroes,
            [activeHeroId]: nextHero,
          },
        };
        saveProgress(updated);
        return updated;
      });

      return { rewardGold: totalGold, rewardStones, earnedStars, isFirstClear };
    },
    [progress.claimedFirstClears]
  );

  if (!hydrated) {
    return (
      <div className="app-viewport flex items-center justify-center bg-[#0d0b09] text-sm font-black tracking-widest text-[#f5b935]">
        LOADING ANCIENT REALMS...
      </div>
    );
  }

  return (
    <div className="app-viewport bg-[#0d0b09]">
      <PortraitGuard />

      {screen === "menu" && (
        <MainMenu
          progress={progress}
          onUpdateProgress={updateProgress}
          onOpenCampaignMap={() => setScreen("campaign_map")}
          onStartQuickMatch={handleStartQuickMatch}
          onStartHeroRaid={handleStartHeroRaid}
          onOpenUpgrades={() => {
            setReturnFromUpgrades("menu");
            setScreen("upgrades");
          }}
          onOpen2PLobby={(m) => {
            setJoinCodeFromUrl(undefined);
            setLobbyInitialMode(m);
            setScreen("lobby2p");
          }}
        />
      )}

      {screen === "campaign_map" && (
        <CampaignMap
          progress={progress}
          onUpdateProgress={updateProgress}
          onStartStage={handleStartCampaignStage}
          onEditDeck={() => {
            setReturnFromUpgrades("campaign_map");
            setScreen("upgrades");
          }}
          onBack={() => setScreen("menu")}
        />
      )}

      {screen === "upgrades" && (
        <UpgradeShop
          progress={progress}
          onUpdateProgress={updateProgress}
          onBack={() => setScreen(returnFromUpgrades)}
        />
      )}

      {screen === "lobby2p" && peerRef.current && (
        <Lobby2P
          initialMode={lobbyInitialMode}
          initialJoinCode={joinCodeFromUrl}
          progress={progress}
          peerManager={peerRef.current}
          onStartPvPMatch={(cfg) => {
            setBattleCfg({
              mode: cfg.mode,
              arena: cfg.arena,
              leftLoadout: cfg.hostLoadout,
              rightLoadout: cfg.guestLoadout,
              localSide: cfg.role === "host" ? "left" : "right",
              aiEnabled: false,
            });
            setScreen("battle");
          }}
          onBack={() => {
            if (window.location.search.includes("join=")) {
              window.history.replaceState({}, "", window.location.pathname);
            }
            setScreen("menu");
          }}
        />
      )}

      {screen === "battle" && battleCfg && (
        <BattleView
          mode={battleCfg.mode}
          arena={battleCfg.arena}
          stageNumber={battleCfg.stageNumber}
          campaignStage={battleCfg.campaignStage}
          leftLoadout={battleCfg.leftLoadout}
          rightLoadout={battleCfg.rightLoadout}
          localSide={battleCfg.localSide}
          aiEnabled={battleCfg.aiEnabled}
          aiIntervalSec={battleCfg.aiIntervalSec}
          peerManager={peerRef.current ?? undefined}
          muted={progress.muted}
          musicMuted={progress.musicMuted}
          autoBowInitial={progress.autoBowEnabled}
          onToggleMute={() => updateProgress({ ...progress, muted: !progress.muted })}
          onToggleMusicMute={() => updateProgress({ ...progress, musicMuted: !progress.musicMuted })}
          onToggleAutoBowPersist={(enabled) => updateProgress({ ...progress, autoBowEnabled: enabled })}
          onBattleFinished={handleBattleFinished}
          onNextStage={(nextNum) => handleStartCampaignStage(getCampaignStage(nextNum))}
          onExit={() => {
            if (battleCfg.mode === "pvp_castle" || battleCfg.mode === "pvp_hero") {
              peerRef.current?.destroy();
              setScreen("menu");
            } else if (battleCfg.mode === "campaign") {
              setScreen("campaign_map");
            } else {
              setScreen("menu");
            }
          }}
        />
      )}
    </div>
  );
}
