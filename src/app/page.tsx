"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BattleView } from "@/components/BattleView";
import { Lobby2P } from "@/components/Lobby2P";
import { MainMenu } from "@/components/MainMenu";
import { PortraitGuard } from "@/components/PortraitGuard";
import { UpgradeShop } from "@/components/UpgradeShop";
import { assets } from "@/game/assets";
import { sfx } from "@/game/audio";
import {
  buildCampaignEnemyLoadout,
  buildLoadout,
  CAMPAIGN_STAGES,
  computeMiscMetrics,
  createInitialProgress,
  getHeroXpToNext,
} from "@/game/data";
import { loadProgress, saveProgress } from "@/game/storage";
import {
  ArenaId,
  CampaignStage,
  GameMode,
  MatchSummaryStats,
  PlayerLoadout,
  PlayerProgress,
  Side,
} from "@/game/types";
import { WebRTCPeerManager } from "@/net/peerManager";

type AppScreen = "menu" | "upgrades" | "lobby2p" | "battle";

interface ActiveBattleConfig {
  mode: GameMode;
  arena: ArenaId;
  stageNumber?: number;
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
  const [lobbyInitialMode, setLobbyInitialMode] = useState<"host" | "join">("host");
  const [joinCodeFromUrl, setJoinCodeFromUrl] = useState<string | undefined>(undefined);
  const [battleCfg, setBattleCfg] = useState<ActiveBattleConfig | null>(null);

  const peerRef = useRef<WebRTCPeerManager | null>(null);
  if (!peerRef.current) {
    peerRef.current = new WebRTCPeerManager({});
  }

  // Hydrate save from localStorage + inspect ?join=<ROOM_CODE> QR deep-link on mount
  useEffect(() => {
    const loaded = loadProgress();
    setProgress(loaded);
    sfx.setMuted(loaded.muted);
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

  const updateProgress = useCallback((next: PlayerProgress) => {
    setProgress(next);
    sfx.setMuted(next.muted);
    saveProgress(next);
  }, []);

  const handleStartCampaign = (stage: CampaignStage) => {
    setBattleCfg({
      mode: "campaign",
      arena: stage.arena,
      stageNumber: stage.stage,
      leftLoadout: buildLoadout(progress, "unlocked"),
      rightLoadout: buildCampaignEnemyLoadout(stage),
      localSide: "left",
      aiEnabled: true,
      aiIntervalSec: stage.aiInterval,
    });
    setScreen("battle");
  };

  const handleStartQuickMatch = (arena: ArenaId) => {
    const stageIdx = Math.min(CAMPAIGN_STAGES.length - 1, Math.max(0, progress.highestStage - 1));
    const refStage = CAMPAIGN_STAGES[stageIdx];
    setBattleCfg({
      mode: "quick",
      arena,
      leftLoadout: buildLoadout(progress, "unlocked"),
      rightLoadout: buildCampaignEnemyLoadout({ ...refStage, arena }),
      localSide: "left",
      aiEnabled: true,
      aiIntervalSec: 2.5,
    });
    setScreen("battle");
  };

  const handleStartHeroRaid = (arena: ArenaId) => {
    const refStage = CAMPAIGN_STAGES[Math.min(4, Math.max(0, progress.highestStage - 1))];
    setBattleCfg({
      mode: "hero_raid",
      arena,
      leftLoadout: buildLoadout(progress, "unlocked"),
      rightLoadout: buildCampaignEnemyLoadout({ ...refStage, arena }),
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

      if (result.mode === "campaign" && result.stageNumber) {
        const st = CAMPAIGN_STAGES.find((c) => c.stage === result.stageNumber);
        if (st) {
          rewardGold = result.won ? st.rewardGold : Math.round(st.rewardGold * 0.3);
          rewardStones = result.won ? st.rewardStones : 1;
        }
      } else if (result.mode === "pvp_castle" || result.mode === "pvp_hero") {
        rewardGold = result.won ? 320 : 140;
        rewardStones = result.won ? 4 : 1;
      }

      const totalGold = rewardGold + (result.killGold || 0);
      const earnedXp = result.won ? 95 : 40;

      setProgress((prev) => {
        const miscM = computeMiscMetrics(prev.misc);
        const bonusStone = Math.random() < miscM.stoneDropChance ? 1 : 0;
        const nextStage =
          result.won && result.mode === "campaign" && result.stageNumber
            ? Math.min(CAMPAIGN_STAGES.length, Math.max(prev.highestStage, result.stageNumber + 1))
            : prev.highestStage;

        // Grant Hero XP & auto-level up active Hero!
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
          highestStage: nextStage,
          heroes: {
            ...prev.heroes,
            [activeHeroId]: nextHero,
          },
        };
        saveProgress(updated);
        return updated;
      });

      return { rewardGold: totalGold, rewardStones };
    },
    []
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
          onStartCampaign={handleStartCampaign}
          onStartQuickMatch={handleStartQuickMatch}
          onStartHeroRaid={handleStartHeroRaid}
          onOpenUpgrades={() => setScreen("upgrades")}
          onOpen2PLobby={(m) => {
            setJoinCodeFromUrl(undefined);
            setLobbyInitialMode(m);
            setScreen("lobby2p");
          }}
        />
      )}

      {screen === "upgrades" && (
        <UpgradeShop
          progress={progress}
          onUpdateProgress={updateProgress}
          onBack={() => setScreen("menu")}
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
            // Clear ?join= param if returning to menu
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
          leftLoadout={battleCfg.leftLoadout}
          rightLoadout={battleCfg.rightLoadout}
          localSide={battleCfg.localSide}
          aiEnabled={battleCfg.aiEnabled}
          aiIntervalSec={battleCfg.aiIntervalSec}
          peerManager={peerRef.current ?? undefined}
          muted={progress.muted}
          autoBowInitial={progress.autoBowEnabled}
          onToggleMute={() => updateProgress({ ...progress, muted: !progress.muted })}
          onToggleAutoBowPersist={(enabled) => updateProgress({ ...progress, autoBowEnabled: enabled })}
          onBattleFinished={handleBattleFinished}
          onExit={() => {
            if (battleCfg.mode === "pvp_castle" || battleCfg.mode === "pvp_hero") {
              peerRef.current?.destroy();
            }
            setScreen("menu");
          }}
        />
      )}
    </div>
  );
}
