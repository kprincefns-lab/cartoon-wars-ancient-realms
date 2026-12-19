"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Crosshair,
  Crown,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  Music,
  ZoomIn,
  ZoomOut,
  Camera,
  Smile,
  Flame,
  Skull,
  Star,
} from "lucide-react";
import { FullscreenButton } from "@/components/FullscreenControls";
import { TwinStickOverlay, TwinStickState } from "@/components/TwinStickOverlay";
import { CampaignStageConfig } from "@/data/campaignStages";
import { assets } from "@/game/assets";
import { sfx } from "@/game/audio";
import {
  EMOTE_ORDER,
  EMOTES,
  FIXED_DT,
  getBowPowerTier,
  GROUND_Y,
  HEROES,
  LEFT_CASTLE_X,
  MANA_LEVELS,
  RIGHT_CASTLE_X,
  SKILLS,
  UNITS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from "@/game/data";
import { BattleEngine } from "@/game/engine";
import { renderBattleCanvas } from "@/game/renderer";
import {
  ArenaId,
  BowTierId,
  CameraMode,
  EmoteId,
  GameMode,
  MatchSummaryStats,
  PlayerLoadout,
  Side,
  SkillId,
  UnitId,
} from "@/game/types";
import { triggerHaptic, WakeLockController } from "@/lib/device";
import { WebRTCPeerManager } from "@/net/peerManager";

interface BattleViewProps {
  mode: GameMode;
  arena: ArenaId;
  stageNumber?: number;
  campaignStage?: CampaignStageConfig;
  leftLoadout: PlayerLoadout;
  rightLoadout: PlayerLoadout;
  localSide: Side; // 'left' for Solo & Host; 'right' for 2P Guest
  aiEnabled: boolean;
  aiIntervalSec?: number;
  peerManager?: WebRTCPeerManager;
  muted: boolean;
  musicMuted: boolean;
  autoBowInitial: boolean;
  onToggleMute: () => void;
  onToggleMusicMute: () => void;
  onToggleAutoBowPersist: (enabled: boolean) => void;
  onBattleFinished: (result: {
    won: boolean;
    mode: GameMode;
    stageNumber?: number;
    killGold: number;
    stats: MatchSummaryStats;
  }) => { rewardGold: number; rewardStones: number; earnedStars?: 1 | 2 | 3; isFirstClear?: boolean };
  onNextStage?: (nextStageNum: number) => void;
  onExit: () => void;
}

interface HudSnapshot {
  timeSec: number;
  suddenDeath: boolean;
  leftHp: number;
  leftMaxHp: number;
  rightHp: number;
  rightMaxHp: number;
  mana: number;
  maxMana: number;
  manaLevel: number;
  manaRegen: number;
  manaUpgradeCost: number;
  bowEnergy: number;
  bowMaxEnergy: number;
  bowTier: BowTierId;
  autoBowEnabled: boolean;
  autoBowCooling: boolean;
  unitCooldowns: Record<string, number>;
  skillCooldowns: Record<string, number>;
  heroAlive: boolean;
  heroRespawnCd: number;
  heroManualMode: boolean;
  heroSkillCd: number;
  heroHp: number;
  heroMaxHp: number;
  heroDashCd: number;
  winner: Side | null;
  warningBanner: string | null;
  activeBoss: { name: string; hp: number; maxHp: number; color: string } | null;
  minimapUnits: { x: number; side: Side; hero: boolean }[];
}

declare global {
  interface Window {
    __cwBattleDebug?: {
      forceSuddenDeath: () => void;
      setBowLevel: (lv: number) => void;
      forceVictory: (winner: Side) => void;
      killAllAllies: () => void;
      grantMana: (amount: number) => void;
      triggerBossWave: () => void;
      getHeroState: () => {
        alive: boolean;
        x: number;
        y: number;
        aimAngle: number;
        aimFiring: boolean;
        dashCd: number;
        manualControl: boolean;
      } | null;
      spawnUnitDirect: (side: Side, unitId: UnitId, x?: number) => void;
      getState: () => {
        autoBowEnabled: boolean;
        autoBowCooling: boolean;
        bowEnergy: number;
        bowMaxEnergy: number;
        bowTier: BowTierId;
        mana: number;
        maxMana: number;
        manaLevel: number;
        allyCount: number;
        arrowsLanded: number;
        projectiles: number;
        suddenDeath: boolean;
        leftEmote: EmoteId | null;
        rightEmote: EmoteId | null;
      };
    };
  }
}

export function BattleView({
  mode,
  arena,
  stageNumber,
  campaignStage,
  leftLoadout,
  rightLoadout,
  localSide,
  aiEnabled,
  aiIntervalSec,
  peerManager,
  muted,
  musicMuted,
  autoBowInitial,
  onToggleMute,
  onToggleMusicMute,
  onToggleAutoBowPersist,
  onBattleFinished,
  onNextStage,
  onExit,
}: BattleViewProps) {
  const isPvP = mode === "pvp_castle" || mode === "pvp_hero";
  const isHost = isPvP && localSide === "left";
  const isGuest = isPvP && localSide === "right";

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<BattleEngine | null>(null);
  const cameraXRef = useRef<number>(localSide === "left" ? 0 : WORLD_WIDTH - 920);
  const zoomRef = useRef<number>(1.0);
  const cameraModeRef = useRef<CameraMode>("free");
  const pausedRef = useRef<boolean>(false);
  const rewardClaimedRef = useRef<boolean>(false);
  const minimapDraggingRef = useRef<boolean>(false);

  const aimModeRef = useRef<boolean>(false);
  const draggingRef = useRef<{
    mode: "pan" | "aim";
    startX: number;
    startY: number;
    startCamX: number;
    aimAngle: number;
    aimPower: number;
  } | null>(null);

  const heroDirRef = useRef<-1 | 0 | 1>(0);
  const twinStickRef = useRef<TwinStickState>({
    moveX: 0,
    moveY: 0,
    aimAngle: localSide === "left" ? 0 : Math.PI,
    firing: false,
  });
  const lastTwinStickSendRef = useRef<number>(0);

  const [paused, setPaused] = useState(false);
  const [heroControlActive, setHeroControlActive] = useState(mode === "hero_raid" || mode === "pvp_hero");
  const [aimMode, setAimMode] = useState(false);
  const [cameraMode, setCameraMode] = useState<CameraMode>("free");
  const [zoomUi, setZoomUi] = useState(1.0);
  const [emoteMenuOpen, setEmoteMenuOpen] = useState(false);
  const [rewards, setRewards] = useState<{
    gold: number;
    stones: number;
    earnedStars?: 1 | 2 | 3;
    isFirstClear?: boolean;
  } | null>(null);
  const [summaryStats, setSummaryStats] = useState<MatchSummaryStats | null>(null);
  const [matchKey, setMatchKey] = useState(0);
  const [rematchRequested, setRematchRequested] = useState(false);
  const [netLostMsg, setNetLostMsg] = useState<string | null>(null);

  const myLoadout = localSide === "left" ? leftLoadout : rightLoadout;
  const myHeroDef = HEROES[myLoadout.hero.id];
  const initialBowTier = getBowPowerTier(myLoadout.bowDamageLv);

  const [hud, setHud] = useState<HudSnapshot>({
    timeSec: 0,
    suddenDeath: false,
    leftHp: 1200,
    leftMaxHp: 1200,
    rightHp: 1200,
    rightMaxHp: 1200,
    mana: 95,
    maxMana: 200,
    manaLevel: 1,
    manaRegen: 17,
    manaUpgradeCost: 95,
    bowEnergy: 100,
    bowMaxEnergy: 100,
    bowTier: initialBowTier.id,
    autoBowEnabled: autoBowInitial,
    autoBowCooling: false,
    unitCooldowns: {},
    skillCooldowns: {},
    heroAlive: false,
    heroRespawnCd: 0,
    heroManualMode: false,
    heroSkillCd: 0,
    heroHp: 0,
    heroMaxHp: 100,
    heroDashCd: 0,
    winner: null,
    warningBanner: null,
    activeBoss: null,
    minimapUnits: [],
  });

  // Screen Wake Lock during active battles so neither phone sleeps mid-match
  useEffect(() => {
    const wl = new WakeLockController();
    wl.acquire();
    const onVis = () => {
      wl.reacquireIfVisible();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      wl.release();
    };
  }, []);

  // Freeze initial match configuration in a ref so toggling AUTO BOW, Mute, or progress NEVER resets BattleEngine mid-match!
  const initCfgRef = useRef({
    mode,
    arena,
    campaignStage,
    leftLoadout,
    rightLoadout,
    aiEnabled,
    aiIntervalSec,
    isGuest,
    localSide,
    autoBowInitial,
    peerManager,
  });
  initCfgRef.current = {
    mode,
    arena,
    campaignStage,
    leftLoadout,
    rightLoadout,
    aiEnabled,
    aiIntervalSec,
    isGuest,
    localSide,
    autoBowInitial,
    peerManager,
  };

  const resetEngine = useCallback(() => {
    const cfg = initCfgRef.current;
    rewardClaimedRef.current = false;
    setRewards(null);
    setSummaryStats(null);
    setRematchRequested(false);
    setPaused(false);
    pausedRef.current = false;
    cameraXRef.current = cfg.localSide === "left" ? 0 : Math.max(0, WORLD_WIDTH - 920);

    const eng = new BattleEngine({
      mode: cfg.mode,
      arena: cfg.arena,
      campaignStage: cfg.campaignStage,
      leftLoadout: {
        ...cfg.leftLoadout,
        autoBowInitial: cfg.localSide === "left" ? cfg.autoBowInitial : cfg.leftLoadout.autoBowInitial,
      },
      rightLoadout: {
        ...cfg.rightLoadout,
        autoBowInitial: cfg.localSide === "right" ? cfg.autoBowInitial : cfg.rightLoadout.autoBowInitial,
      },
      aiEnabled: cfg.aiEnabled,
      aiIntervalSec: cfg.aiIntervalSec,
      isGuestMirror: cfg.isGuest,
    });
    engineRef.current = eng;

    if (cfg.isGuest && cfg.peerManager?.isConnected()) {
      cfg.peerManager.sendToHost({ type: "SET_AUTO_BOW", enabled: cfg.autoBowInitial });
    }
    sfx.playMusic("battle");
  }, []);

  useEffect(() => {
    assets.preloadAll();
    resetEngine();
  }, [resetEngine, matchKey, stageNumber]);

  // Expose safe read/QA test bridge on window for automated Playwright verification
  useEffect(() => {
    window.__cwBattleDebug = {
      forceSuddenDeath: () => engineRef.current?.forceSuddenDeath(),
      setBowLevel: (lv: number) => {
        const eng = engineRef.current;
        if (!eng) return;
        const st = eng.getSide(localSide);
        st.loadout = { ...st.loadout, bowDamageLv: lv };
        st.bowTier = getBowPowerTier(lv).id;
        st.bowEnergy = st.bowMaxEnergy;
        st.bowFireCooldown = 0;
      },
      forceVictory: (w: Side) => {
        const eng = engineRef.current;
        if (!eng) return;
        if (w === "left") eng.right.castleHp = 0;
        else eng.left.castleHp = 0;
      },
      killAllAllies: () => {
        const eng = engineRef.current;
        if (!eng) return;
        for (const e of eng.entities) {
          if (e.side === localSide) e.hp = 0;
        }
      },
      grantMana: (amount: number) => {
        const eng = engineRef.current;
        if (!eng) return;
        const st = eng.getSide(localSide);
        st.mana = Math.min(st.maxMana, st.mana + amount);
      },
      triggerBossWave: () => {
        engineRef.current?.triggerBossWaveNow();
      },
      getHeroState: () => {
        const eng = engineRef.current;
        const h = eng?.entities.find((e) => e.side === localSide && e.kind === "hero");
        if (!h) return null;
        return {
          alive: h.hp > 0,
          x: Math.round(h.x),
          y: Math.round(h.y),
          aimAngle: Number((h.aimAngle ?? 0).toFixed(3)),
          aimFiring: Boolean(h.aimFiring),
          dashCd: Number((h.dashCd ?? 0).toFixed(2)),
          manualControl: Boolean(h.manualControl),
        };
      },
      spawnUnitDirect: (side: Side, unitId: UnitId, x?: number) => {
        const eng = engineRef.current;
        if (!eng) return;
        const st = eng.getSide(side);
        if (!st.loadout.deck.some((d) => d.id === unitId)) {
          st.loadout = { ...st.loadout, deck: [...st.loadout.deck, { id: unitId, level: 5, tech: 2 }] };
        }
        st.mana = st.maxMana;
        st.unitCooldowns[unitId] = 0;
        eng.spawnUnit(side, unitId);
        if (x !== undefined) {
          const spawned = eng.entities[eng.entities.length - 1];
          if (spawned) spawned.x = x;
        }
      },
      getState: () => {
        const eng = engineRef.current;
        const st = eng?.getSide(localSide);
        return {
          autoBowEnabled: st?.autoBowEnabled ?? false,
          autoBowCooling: st?.autoBowCooling ?? false,
          bowEnergy: Math.round(st?.bowEnergy ?? 0),
          bowMaxEnergy: Math.round(st?.bowMaxEnergy ?? 100),
          bowTier: st?.bowTier ?? "single",
          mana: Math.floor(st?.mana ?? 0),
          maxMana: Math.floor(st?.maxMana ?? 200),
          manaLevel: st?.manaLevel ?? 1,
          allyCount: eng?.entities.filter((e) => e.side === localSide && e.hp > 0).length ?? 0,
          arrowsLanded: st?.arrowsLanded ?? 0,
          projectiles: eng?.projectiles.length ?? 0,
          suddenDeath: eng?.suddenDeath ?? false,
          leftEmote: eng?.left.activeEmote?.emote ?? null,
          rightEmote: eng?.right.activeEmote?.emote ?? null,
        };
      },
    };
    return () => {
      delete window.__cwBattleDebug;
    };
  }, [localSide]);

  // Wire WebRTC messages for live PvP battle
  useEffect(() => {
    if (!isPvP || !peerManager) return;

    peerManager.setEvents({
      onStatusChange: (st, detail) => {
        if (st === "disconnected" || st === "error") {
          setNetLostMsg(detail || "Opponent disconnected from match.");
        } else if (st === "connected") {
          setNetLostMsg(null);
        }
      },
      onClientMessage: (msg) => {
        const eng = engineRef.current;
        if (!eng || !isHost) return;
        if (msg.type === "CMD_SPAWN") eng.spawnUnit("right", msg.unitId);
        else if (msg.type === "CMD_UPGRADE_MANA") eng.upgradeMana("right");
        else if (msg.type === "CMD_FIRE_BOW") eng.fireCastleBow("right", msg.angle, msg.power, msg.manual ?? true);
        else if (msg.type === "SET_AUTO_BOW") eng.setAutoBow("right", msg.enabled);
        else if (msg.type === "CMD_CAST_SKILL") eng.castSkill("right", msg.skillId);
        else if (msg.type === "CMD_SUMMON_HERO") eng.summonHero("right");
        else if (msg.type === "CMD_HERO_INPUT") {
          eng.setHeroControl("right", msg.moveDir, msg.attack, msg.skill, msg.autoMode);
        } else if (msg.type === "HERO_TWIN_STICK") {
          eng.setHeroTwinStick("right", msg);
        } else if (msg.type === "SEND_EMOTE") {
          eng.triggerEmote("right", msg.emote);
          peerManager.sendToGuest({ type: "EMOTE", side: "right", emote: msg.emote });
        } else if (msg.type === "CMD_REMATCH") {
          peerManager.sendToGuest({ type: "REMATCH_START" });
          setMatchKey((k) => k + 1);
        }
      },
      onHostMessage: (msg) => {
        const eng = engineRef.current;
        if (!eng || !isGuest) return;
        if (msg.type === "STATE_SNAPSHOT") {
          eng.applySnapshot(msg.snap);
        } else if (msg.type === "EMOTE") {
          eng.getSide(msg.side).activeEmote = { emote: msg.emote, timer: 3.2 };
          sfx.playEmotePop();
        } else if (msg.type === "MATCH_OVER") {
          eng.winner = msg.winner;
          if (!rewardClaimedRef.current) {
            rewardClaimedRef.current = true;
            setSummaryStats(msg.stats);
            const r = onBattleFinished({
              won: msg.winner === "right",
              mode,
              killGold: msg.stats.rightKillGold,
              stats: msg.stats,
            });
            setRewards({ gold: r.rewardGold, stones: r.rewardStones });
            sfx.playVictory(msg.winner === "right");
          }
        } else if (msg.type === "REMATCH_START") {
          setMatchKey((k) => k + 1);
        }
      },
    });
  }, [isPvP, isHost, isGuest, peerManager, mode, onBattleFinished]);

  // 60 FPS Simulation + Smart Camera Modes + DPR Canvas Render + 25Hz Snapshot Sync
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let hudTimer = 0;
    let netSyncTimer = 0;

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      const rawDt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      const eng = engineRef.current;
      const canvas = canvasRef.current;
      if (!eng || !canvas) return;

      if (!pausedRef.current) {
        if (isGuest) {
          eng.step(rawDt);
        } else {
          accumulator += rawDt;
          while (accumulator >= FIXED_DT) {
            eng.step(FIXED_DT);
            accumulator -= FIXED_DT;
          }
        }
      }

      // Host broadcasts compact snapshot at 25 Hz over P2P or 14 Hz over Cellular WSS Relay
      if (isHost && peerManager?.isConnected()) {
        netSyncTimer += rawDt;
        const syncInterval = peerManager.getTransport() === "relay" ? 0.072 : 0.04;
        if (netSyncTimer >= syncInterval) {
          netSyncTimer = 0;
          peerManager.sendToGuest({
            type: "STATE_SNAPSHOT",
            snap: eng.exportSnapshot(),
          });
        }
      }

      // Victory summary & reward trigger
      if (eng.winner && !rewardClaimedRef.current && !isGuest) {
        rewardClaimedRef.current = true;
        const stats = eng.getSummaryStats();
        setSummaryStats(stats);
        if (isHost && peerManager?.isConnected()) {
          peerManager.sendToGuest({ type: "MATCH_OVER", winner: eng.winner, stats });
        }
        const killGold = localSide === "left" ? stats.leftKillGold : stats.rightKillGold;
        const r = onBattleFinished({
          won: eng.winner === localSide,
          mode,
          stageNumber,
          killGold,
          stats,
        });
        setRewards({
          gold: r.rewardGold,
          stones: r.rewardStones,
          earnedStars: r.earnedStars,
          isFirstClear: r.isFirstClear,
        });
      }

      const rect = canvas.getBoundingClientRect();
      const scale = (rect.height / WORLD_HEIGHT) * zoomRef.current;
      const visW = rect.width / Math.max(0.01, scale);
      const maxCam = Math.max(0, WORLD_WIDTH - visW);

      // Smart Camera Follow Modes (FRONTLINE / HERO)
      if (cameraModeRef.current !== "free" && !draggingRef.current && !minimapDraggingRef.current) {
        let focusX: number | null = null;
        if (cameraModeRef.current === "hero") {
          const hero = eng.entities.find((e) => e.side === localSide && e.kind === "hero");
          if (hero) focusX = hero.x;
        }
        if (focusX === null && cameraModeRef.current === "frontline") {
          const allies = eng.entities.filter((e) => e.side === localSide);
          if (allies.length > 0) {
            const lead =
              localSide === "left"
                ? Math.max(...allies.map((a) => a.x))
                : Math.min(...allies.map((a) => a.x));
            focusX = lead;
          }
        }
        if (focusX === null) {
          focusX = localSide === "left" ? LEFT_CASTLE_X + 260 : RIGHT_CASTLE_X - 260;
        }
        const targetCam = Math.max(0, Math.min(maxCam, focusX - visW * 0.5));
        cameraXRef.current += (targetCam - cameraXRef.current) * Math.min(1, rawDt * 5.5);
      }

      // Render crisp DPR Canvas
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.max(1, Math.round(rect.width * dpr));
      const targetH = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.save();
        ctx.scale(dpr, dpr);
        renderBattleCanvas(ctx, rect.width, rect.height, eng, {
          cameraX: cameraXRef.current,
          zoom: zoomRef.current,
          playerSide: localSide,
          aiming: draggingRef.current?.mode === "aim",
          aimAngle: draggingRef.current?.aimAngle ?? (localSide === "left" ? -0.45 : Math.PI + 0.45),
          aimPower: draggingRef.current?.aimPower ?? 1,
        });
        ctx.restore();
      }

      // Sync React HUD at ~15 Hz
      hudTimer += rawDt;
      if (hudTimer >= 0.065) {
        hudTimer = 0;
        const myState = eng.getSide(localSide);
        const myHero = eng.entities.find((e) => e.side === localSide && e.kind === "hero");
        setHud({
          timeSec: Math.floor(eng.time),
          suddenDeath: eng.suddenDeath,
          leftHp: Math.ceil(eng.left.castleHp),
          leftMaxHp: eng.left.castleMaxHp,
          rightHp: Math.ceil(eng.right.castleHp),
          rightMaxHp: eng.right.castleMaxHp,
          mana: Math.floor(myState.mana),
          maxMana: myState.maxMana,
          manaLevel: myState.manaLevel,
          manaRegen: Math.round(myState.manaRegen * (eng.suddenDeath ? 2 : 1)),
          manaUpgradeCost: eng.getManaUpgradeCost(localSide),
          bowEnergy: Math.floor(myState.bowEnergy),
          bowMaxEnergy: Math.floor(myState.bowMaxEnergy),
          bowTier: myState.bowTier,
          autoBowEnabled: myState.autoBowEnabled,
          autoBowCooling: myState.autoBowCooling,
          unitCooldowns: { ...myState.unitCooldowns },
          skillCooldowns: { ...myState.skillCooldowns },
          heroAlive: myState.heroAlive,
          heroRespawnCd: myState.heroRespawnCd,
          heroManualMode: myState.heroManualMode,
          heroSkillCd: myHero?.heroSkillCd ?? 0,
          heroHp: myHero?.hp ?? 0,
          heroMaxHp: myHero?.maxHp ?? myHeroDef.baseHp,
          heroDashCd: myHero?.dashCd ?? 0,
          winner: eng.winner,
          warningBanner: eng.activeWarningBanner?.text ?? null,
          activeBoss: eng.getActiveBoss(),
          minimapUnits: eng.entities.map((e) => ({ x: e.x, side: e.side, hero: e.kind === "hero" })),
        });
      }
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [isHost, isGuest, localSide, mode, stageNumber, peerManager, onBattleFinished]);

  // --- Player Command Dispatchers ---

  const cmdSpawnUnit = (unitId: UnitId) => {
    sfx.unlock();
    if (isGuest) {
      peerManager?.sendToHost({ type: "CMD_SPAWN", unitId });
      sfx.playSpawnPop();
    } else {
      engineRef.current?.spawnUnit(localSide, unitId);
    }
  };

  const cmdUpgradeMana = () => {
    sfx.unlock();
    if (isGuest) {
      peerManager?.sendToHost({ type: "CMD_UPGRADE_MANA" });
      sfx.playManaChime();
    } else {
      engineRef.current?.upgradeMana(localSide);
    }
  };

  const cmdFireBow = (angle: number, power: number, manual = true) => {
    sfx.unlock();
    if (isGuest) {
      peerManager?.sendToHost({ type: "CMD_FIRE_BOW", angle, power, manual });
      sfx.playBowTwang();
    } else {
      engineRef.current?.fireCastleBow(localSide, angle, power, manual);
    }
  };

  const cmdToggleAutoBow = () => {
    sfx.unlock();
    const next = !hud.autoBowEnabled;
    onToggleAutoBowPersist(next);
    if (isGuest) {
      peerManager?.sendToHost({ type: "SET_AUTO_BOW", enabled: next });
      if (engineRef.current) engineRef.current.getSide("right").autoBowEnabled = next;
    } else {
      engineRef.current?.setAutoBow(localSide, next);
    }
    setHud((h) => ({ ...h, autoBowEnabled: next }));
    sfx.playSpawnPop();
  };

  const cmdQuickVolley = () => {
    const eng = engineRef.current;
    if (!eng) return;
    const turretX = localSide === "left" ? LEFT_CASTLE_X + 34 : RIGHT_CASTLE_X - 34;
    const enemies = eng.entities
      .filter((e) => e.side !== localSide && e.hp > 0)
      .sort((a, b) => Math.abs(a.x - turretX) - Math.abs(b.x - turretX));
    if (enemies.length > 0) {
      const target = enemies[0];
      const dist = Math.max(120, Math.abs(target.x - turretX));
      const elev = Math.min(0.65, Math.max(0.18, dist / 1450));
      const angle = localSide === "left" ? -elev : Math.PI + elev;
      const power = Math.min(1.12, Math.max(0.55, dist / 610));
      cmdFireBow(angle, power, true);
    } else {
      const angle = localSide === "left" ? -0.42 : Math.PI + 0.42;
      cmdFireBow(angle, 0.92, true);
    }
  };

  const cmdCastSkill = (skillId: SkillId) => {
    sfx.unlock();
    triggerHaptic(18);
    if (isGuest) {
      peerManager?.sendToHost({ type: "CMD_CAST_SKILL", skillId });
    } else {
      engineRef.current?.castSkill(localSide, skillId);
    }
  };

  const cmdSummonHero = () => {
    sfx.unlock();
    triggerHaptic(15);
    if (isGuest) {
      peerManager?.sendToHost({ type: "CMD_SUMMON_HERO" });
    } else {
      engineRef.current?.summonHero(localSide);
    }
  };

  const cmdHeroInput = (moveDir: -1 | 0 | 1, attack: boolean, skill: boolean, autoMode: boolean) => {
    heroDirRef.current = moveDir;
    if (skill) triggerHaptic(15);
    if (isGuest) {
      peerManager?.sendToHost({ type: "CMD_HERO_INPUT", moveDir, attack, skill, autoMode });
    } else {
      engineRef.current?.setHeroControl(localSide, moveDir, attack, skill, autoMode);
    }
  };

  const dispatchTwinStick = useCallback(
    (
      stick: TwinStickState,
      opts?: { dash?: boolean; skill?: boolean; autoMode?: boolean; immediate?: boolean }
    ) => {
      twinStickRef.current = stick;
      const payload = {
        moveX: stick.moveX,
        moveY: stick.moveY,
        aimAngle: stick.aimAngle,
        firing: stick.firing,
        dash: Boolean(opts?.dash),
        skill: Boolean(opts?.skill),
        autoMode: Boolean(opts?.autoMode),
      };
      if (isGuest) {
        const now = performance.now();
        if (opts?.immediate || opts?.dash || opts?.skill || now - lastTwinStickSendRef.current >= 42) {
          lastTwinStickSendRef.current = now;
          peerManager?.sendToHost({ type: "HERO_TWIN_STICK", ...payload });
        }
      } else {
        engineRef.current?.setHeroTwinStick(localSide, payload);
      }
    },
    [isGuest, localSide, peerManager]
  );

  const toggleHeroControlMode = () => {
    sfx.unlock();
    const next = !heroControlActive;
    if (next) {
      if (!hud.heroAlive && hud.heroRespawnCd <= 0) {
        cmdSummonHero();
      }
      setHeroControlActive(true);
      cameraModeRef.current = "hero";
      setCameraMode("hero");
      dispatchTwinStick(
        { moveX: 0, moveY: 0, aimAngle: localSide === "left" ? 0 : Math.PI, firing: false },
        { autoMode: false, immediate: true }
      );
    } else {
      setHeroControlActive(false);
      dispatchTwinStick(
        { moveX: 0, moveY: 0, aimAngle: localSide === "left" ? 0 : Math.PI, firing: false },
        { autoMode: true, immediate: true }
      );
    }
  };

  const cmdSendEmote = (emote: EmoteId) => {
    sfx.unlock();
    setEmoteMenuOpen(false);
    if (isGuest) {
      peerManager?.sendToHost({ type: "SEND_EMOTE", emote });
      if (engineRef.current) engineRef.current.right.activeEmote = { emote, timer: 3.2 };
      sfx.playEmotePop();
    } else {
      engineRef.current?.triggerEmote(localSide, emote);
      if (isHost && peerManager?.isConnected()) {
        peerManager.sendToGuest({ type: "EMOTE", side: "left", emote });
      }
    }
  };

  const handleRematch = () => {
    if (isPvP && peerManager?.isConnected()) {
      if (isHost) {
        peerManager.sendToGuest({ type: "REMATCH_START" });
        setMatchKey((k) => k + 1);
      } else {
        setRematchRequested(true);
        peerManager.sendToHost({ type: "CMD_REMATCH" });
      }
    } else {
      setMatchKey((k) => k + 1);
    }
  };

  const cycleCameraMode = () => {
    const order: CameraMode[] = ["free", "frontline", "hero"];
    const next = order[(order.indexOf(cameraMode) + 1) % order.length];
    cameraModeRef.current = next;
    setCameraMode(next);
  };

  // --- Pointer / Touch Handlers ---

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { wx: 0, wy: 0 };
    const rect = canvas.getBoundingClientRect();
    const scale = (rect.height / WORLD_HEIGHT) * zoomRef.current;
    const verticalOffset = rect.height / scale - WORLD_HEIGHT;
    const wx = (clientX - rect.left) / scale + cameraXRef.current;
    const wy = (clientY - rect.top) / scale - verticalOffset * 0.92;
    return { wx, wy };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    sfx.unlock();
    e.currentTarget.setPointerCapture(e.pointerId);
    const { wx, wy } = screenToWorld(e.clientX, e.clientY);
    const turretX = localSide === "left" ? LEFT_CASTLE_X + 34 : RIGHT_CASTLE_X - 34;
    const turretY = GROUND_Y - 146;
    const nearCastle = Math.abs(wx - turretX) < 190 && wy < GROUND_Y + 30;

    if (aimModeRef.current || nearCastle) {
      // Immediately override Auto-Bow while player aims manually
      if (!isGuest) engineRef.current?.notifyManualAim(localSide);
      const dx = wx - turretX;
      const dy = wy - turretY;
      const rawAngle = Math.atan2(dy, dx);
      const power = Math.min(1.12, Math.max(0.55, Math.hypot(dx, dy) / 340));
      draggingRef.current = {
        mode: "aim",
        startX: e.clientX,
        startY: e.clientY,
        startCamX: cameraXRef.current,
        aimAngle: rawAngle,
        aimPower: power,
      };
    } else {
      if (cameraModeRef.current !== "free") {
        cameraModeRef.current = "free";
        setCameraMode("free");
      }
      draggingRef.current = {
        mode: "pan",
        startX: e.clientX,
        startY: e.clientY,
        startCamX: cameraXRef.current,
        aimAngle: 0,
        aimPower: 1,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = draggingRef.current;
    if (!drag) return;
    if (drag.mode === "pan") {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const scale = (rect.height / WORLD_HEIGHT) * zoomRef.current;
      const dxWorld = (drag.startX - e.clientX) / scale;
      const maxCam = Math.max(0, WORLD_WIDTH - rect.width / scale);
      cameraXRef.current = Math.max(0, Math.min(maxCam, drag.startCamX + dxWorld));
    } else {
      if (!isGuest) engineRef.current?.notifyManualAim(localSide);
      const { wx, wy } = screenToWorld(e.clientX, e.clientY);
      const turretX = localSide === "left" ? LEFT_CASTLE_X + 34 : RIGHT_CASTLE_X - 34;
      const turretY = GROUND_Y - 146;
      const dx = wx - turretX;
      const dy = wy - turretY;
      drag.aimAngle = Math.atan2(dy, dx);
      drag.aimPower = Math.min(1.15, Math.max(0.5, Math.hypot(dx, dy) / 340));
    }
  };

  const handlePointerUp = () => {
    const drag = draggingRef.current;
    if (drag && drag.mode === "aim") {
      cmdFireBow(drag.aimAngle, drag.aimPower, true);
    }
    draggingRef.current = null;
  };

  const jumpMinimapFromEvent = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cRect = canvas.getBoundingClientRect();
    const scale = (cRect.height / WORLD_HEIGHT) * zoomRef.current;
    const visW = cRect.width / scale;
    cameraXRef.current = Math.max(0, Math.min(WORLD_WIDTH - visW, frac * WORLD_WIDTH - visW * 0.5));
  };

  const handleMinimapDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    minimapDraggingRef.current = true;
    if (cameraModeRef.current !== "free") {
      cameraModeRef.current = "free";
      setCameraMode("free");
    }
    jumpMinimapFromEvent(e);
  };

  const handleMinimapMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!minimapDraggingRef.current) return;
    jumpMinimapFromEvent(e);
  };

  const handleMinimapUp = () => {
    minimapDraggingRef.current = false;
  };

  const adjustZoom = (delta: number) => {
    const next = Math.max(0.8, Math.min(1.3, Number((zoomRef.current + delta).toFixed(2))));
    zoomRef.current = next;
    setZoomUi(next);
  };

  const canUpgradeMana = hud.manaLevel < MANA_LEVELS.length && hud.manaUpgradeCost > 0 && hud.mana >= hud.manaUpgradeCost;
  const bowEnergyPct = Math.round((hud.bowEnergy / Math.max(1, hud.bowMaxEnergy)) * 100);
  const bowTierLabel = hud.bowTier.toUpperCase();
  const mm = String(Math.floor(hud.timeSec / 60)).padStart(1, "0");
  const ss = String(hud.timeSec % 60).padStart(2, "0");

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#0d0b09]">
      {/* Battlefield Viewport (100% unobstructed above the bottom command tray) */}
      <div className="relative min-h-0 flex-1 w-full overflow-hidden">
        <canvas
          ref={canvasRef}
          data-testid="battle-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="block h-full w-full cursor-grab active:cursor-grabbing"
        />

        {/* TOP HUD BAR: Castle HPs + Interactive Drag Minimap + Camera/Zoom/Fullscreen */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-1.5 sm:p-2">
          {/* Left Castle HP */}
          <div className="pointer-events-auto flex w-36 sm:w-44 flex-col gap-0.5 rounded-xl border-2 border-[#111] bg-[#14100d]/90 px-2 py-1">
            <div className="flex items-center justify-between text-[10px] font-black">
              <span className="truncate text-[#60a5fa]">
                {leftLoadout.name} {localSide === "left" ? "(YOU)" : ""}
              </span>
              <span className="text-white">{hud.leftHp}</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#2a1d1d]">
              <div
                className="h-full bg-[#3b82f6] transition-all duration-150"
                style={{ width: `${Math.max(0, (hud.leftHp / Math.max(1, hud.leftMaxHp)) * 100)}%` }}
              />
            </div>
          </div>

          {/* Center Interactive Tap/Drag Minimap + Utility Strip */}
          <div className="pointer-events-auto flex flex-col items-center gap-1">
            <div
              data-testid="battle-minimap"
              onPointerDown={handleMinimapDown}
              onPointerMove={handleMinimapMove}
              onPointerUp={handleMinimapUp}
              onPointerCancel={handleMinimapUp}
              title="Tap or drag minimap to jump across battlefield"
              className="relative h-6 w-48 sm:w-64 cursor-pointer overflow-hidden rounded-lg border-2 border-[#111] bg-[#16120f]/92"
            >
              <div className="absolute left-1 top-1 h-4 w-2 rounded-sm bg-[#3b82f6]" />
              <div className="absolute right-1 top-1 h-4 w-2 rounded-sm bg-[#ef4444]" />
              {hud.minimapUnits.map((u, idx) => (
                <div
                  key={idx}
                  className={`absolute top-1/2 -translate-y-1/2 rounded-full ${
                    u.side === "left" ? "bg-[#60a5fa]" : "bg-[#f87171]"
                  } ${u.hero ? "h-2.5 w-2.5 ring-1 ring-[#ffd166]" : "h-1.5 w-1.5"}`}
                  style={{ left: `${(u.x / WORLD_WIDTH) * 100}%` }}
                />
              ))}
              {/* Match Clock */}
              <div className="pointer-events-none absolute inset-x-0 top-0.5 text-center font-mono text-[9px] font-black text-white/85">
                {mm}:{ss}
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                data-testid="btn-camera-mode"
                onClick={cycleCameraMode}
                title="Cycle Camera Mode (Free / Frontline / Hero)"
                className={`ink-btn flex h-6 items-center gap-1 rounded px-1.5 text-[9px] font-black uppercase ${
                  cameraMode === "free" ? "bg-[#231d18]/92 text-[#e6dac3]" : "bg-[#1ea87c] text-[#111]"
                }`}
              >
                <Camera className="h-3 w-3" />
                {cameraMode}
              </button>
              <button
                onClick={() => adjustZoom(-0.1)}
                className="ink-btn flex h-6 w-6 items-center justify-center rounded bg-[#231d18]/92 text-white"
                title="Zoom Out"
              >
                <ZoomOut className="h-3 w-3" />
              </button>
              <span className="hidden sm:inline rounded bg-black/65 px-1 py-0.5 text-[9px] font-black text-[#e6dac3]">
                {Math.round(zoomUi * 100)}%
              </span>
              <button
                onClick={() => adjustZoom(0.1)}
                className="ink-btn flex h-6 w-6 items-center justify-center rounded bg-[#231d18]/92 text-white"
                title="Zoom In"
              >
                <ZoomIn className="h-3 w-3" />
              </button>
              {!isPvP && (
                <button
                  onClick={() => {
                    const next = !paused;
                    setPaused(next);
                    pausedRef.current = next;
                  }}
                  className="ink-btn flex h-6 w-6 items-center justify-center rounded bg-[#231d18]/92 text-[#f5b935]"
                >
                  {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                </button>
              )}
              <button
                data-testid="btn-toggle-sfx"
                onClick={onToggleMute}
                title={muted ? "Unmute SFX" : "Mute SFX"}
                className="ink-btn flex h-6 w-6 items-center justify-center rounded bg-[#231d18]/92 text-white"
              >
                {muted ? <VolumeX className="h-3 w-3 text-red-400" /> : <Volume2 className="h-3 w-3 text-[#f5b935]" />}
              </button>
              <button
                data-testid="btn-toggle-music"
                onClick={onToggleMusicMute}
                title={musicMuted ? "Unmute Music" : "Mute Music"}
                className="ink-btn relative flex h-6 w-6 items-center justify-center rounded bg-[#231d18]/92 text-white"
              >
                <Music className={`h-3 w-3 ${musicMuted ? "text-red-400 opacity-55" : "text-[#3fe0a8]"}`} />
                {musicMuted && (
                  <span className="pointer-events-none absolute h-[1.5px] w-3.5 -rotate-45 bg-red-400" />
                )}
              </button>
              <FullscreenButton compact />
              <button
                data-testid="btn-exit-battle"
                onClick={onExit}
                className="ink-btn flex h-6 items-center gap-0.5 rounded bg-[#3a201c] px-1.5 text-[9px] font-black text-white"
              >
                <ArrowLeft className="h-3 w-3" /> EXIT
              </button>
            </div>
          </div>

          {/* Right Castle HP */}
          <div className="pointer-events-auto flex w-36 sm:w-44 flex-col gap-0.5 rounded-xl border-2 border-[#111] bg-[#14100d]/90 px-2 py-1">
            <div className="flex items-center justify-between text-[10px] font-black">
              <span className="text-white">{hud.rightHp}</span>
              <span className="truncate text-[#f87171]">
                {rightLoadout.name} {localSide === "right" ? "(YOU)" : ""}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#2a1d1d]">
              <div
                className="ml-auto h-full bg-[#ef4444] transition-all duration-150"
                style={{ width: `${Math.max(0, (hud.rightHp / Math.max(1, hud.rightMaxHp)) * 100)}%` }}
              />
            </div>
          </div>
        </div>

        {/* OPPONENT DISCONNECTED BANNER (PvP) */}
        {isPvP && netLostMsg && !hud.winner && (
          <div className="pointer-events-auto absolute left-1/2 top-1/2 z-40 -translate-x-1/2 -translate-y-1/2">
            <div className="ink-panel flex flex-col items-center gap-2 rounded-2xl bg-[#1c1511]/95 px-5 py-4 text-center">
              <div className="text-sm font-black uppercase text-[#ef4444]">Connection Lost</div>
              <p className="max-w-xs text-xs text-[#e6dac3]/85">{netLostMsg}</p>
              <button
                onClick={onExit}
                className="ink-btn rounded-xl bg-[#f5b935] px-4 py-1.5 text-xs font-black uppercase text-[#111]"
              >
                RETURN TO MENU
              </button>
            </div>
          </div>
        )}

        {/* BOSS HEALTH BAR (pinned cleanly below top minimap/toolbar, zero overlap with minimap or Auto-Bow) */}
        {hud.activeBoss && !hud.winner && (
          <div
            data-testid="boss-hp-bar"
            className="pointer-events-none absolute left-1/2 top-[64px] z-20 -translate-x-1/2 flex w-[235px] sm:w-[290px] flex-col gap-0.5 rounded-xl border-2 border-[#111] bg-[#1a0d0b]/94 px-2.5 py-1 shadow-xl"
          >
            <div className="flex items-center justify-between text-[9px] font-black uppercase">
              <span className="flex items-center gap-1 truncate text-[#ffd166]">
                <Skull className="h-3 w-3 shrink-0 text-[#ef4444]" />
                {hud.activeBoss.name}
              </span>
              <span className="text-white">
                {hud.activeBoss.hp.toLocaleString()} / {hud.activeBoss.maxHp.toLocaleString()}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#2e1513]">
              <div
                className="h-full bg-gradient-to-r from-[#dc2626] via-[#f97316] to-[#facc15] transition-all duration-150"
                style={{ width: `${Math.max(0, (hud.activeBoss.hp / hud.activeBoss.maxHp) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* CAMPAIGN WAVE / BOSS WARNING BANNER */}
        {hud.warningBanner && !hud.winner && (
          <div
            data-testid="campaign-warning-banner"
            className={`pointer-events-none absolute left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full border-2 border-[#111] bg-gradient-to-r from-[#991b1b] via-[#dc2626] to-[#f59e0b] px-3.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-white shadow-xl animate-pulse ${
              hud.activeBoss ? "top-[104px]" : "top-[66px]"
            }`}
          >
            {hud.warningBanner}
          </div>
        )}

        {/* SUDDEN DEATH ("SOLAR OVERDRIVE") BANNER */}
        {hud.suddenDeath && (
          <div
            data-testid="sudden-death-banner"
            className="pointer-events-none absolute left-1/2 top-[68px] z-20 -translate-x-1/2 flex items-center gap-1.5 rounded-full border-2 border-[#111] bg-gradient-to-r from-[#dc2626] via-[#f97316] to-[#facc15] px-3 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#111] shadow-lg animate-pulse"
          >
            <Flame className="h-3.5 w-3.5" />
            SOLAR OVERDRIVE • 2x MANA • -25% CD
          </div>
        )}

        {/* FLOATING BOW ENERGY + AUTO BOW + HERO & EMOTE CONTROLS (open sky corners) */}
        <div className="pointer-events-none absolute inset-x-2 top-[44px] sm:top-[50px] z-20 flex items-start justify-between gap-2">
          {/* Left Sky: Castle Energy Bar + AUTO BOW + Volley + Drag Aim */}
          <div className="pointer-events-auto flex flex-col gap-1">
            <div className="flex items-center gap-1">
              <button
                data-testid="btn-auto-bow"
                onClick={cmdToggleAutoBow}
                className={`ink-btn flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-black uppercase ${
                  hud.autoBowEnabled
                    ? hud.autoBowCooling
                      ? "bg-[#f97316] text-[#111]"
                      : "bg-[#22c55e] text-[#111]"
                    : "bg-[#241e19]/92 text-white/80"
                }`}
              >
                🎯 AUTO BOW {hud.autoBowEnabled ? (hud.autoBowCooling ? "CHG" : "ON") : "OFF"}
              </button>

              <button
                data-testid="btn-fire-bow"
                onClick={cmdQuickVolley}
                disabled={hud.bowEnergy < 20}
                className="ink-btn flex items-center gap-1 rounded-lg bg-[#d97706] px-2 py-1 text-[10px] font-black text-[#111] disabled:opacity-45"
              >
                🏹 VOLLEY
              </button>

              <button
                onClick={() => {
                  const next = !aimMode;
                  setAimMode(next);
                  aimModeRef.current = next;
                }}
                className={`ink-btn flex items-center gap-1 rounded-lg px-1.5 py-1 text-[9px] font-black ${
                  aimMode ? "bg-[#f5b935] text-[#111]" : "bg-[#1d1713]/90 text-white"
                }`}
              >
                <Crosshair className="h-3 w-3" /> {aimMode ? "AIM" : "DRAG"}
              </button>
            </div>

            {/* Distinct Yellow/Gold Castle Energy Bar */}
            <div className="flex w-fit items-center gap-1.5 rounded-lg border-2 border-[#111] bg-[#14100d]/90 px-2 py-0.5">
              <span className="text-[8px] font-black uppercase text-[#facc15]">
                EN {bowEnergyPct}%
              </span>
              <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[#2e2412]">
                <div
                  className={`h-full transition-all duration-100 ${
                    hud.autoBowCooling ? "bg-[#f97316]" : "bg-[#facc15]"
                  }`}
                  style={{ width: `${bowEnergyPct}%` }}
                />
              </div>
              <span
                data-testid="hud-bow-tier"
                className="rounded bg-[#f5b935]/20 px-1 text-[8px] font-black text-[#ffd166]"
              >
                {bowTierLabel}
              </span>
            </div>
          </div>

          {/* Right Sky: Hero Summon / Direct Control + 2P Quick Emotes */}
          <div className="pointer-events-auto flex items-center gap-1.5">
            {/* Quick Emote Pop-up Button */}
            <div className="relative">
              <button
                data-testid="btn-emote-toggle"
                onClick={() => setEmoteMenuOpen((o) => !o)}
                title="Send War Cry Emote"
                className="ink-btn flex h-7 w-7 items-center justify-center rounded-lg bg-[#28201a]/95 text-[#ffd166]"
              >
                <Smile className="h-4 w-4" />
              </button>
              {emoteMenuOpen && (
                <div
                  data-testid="emote-popup"
                  className="ink-panel absolute right-0 top-8 z-30 flex items-center gap-1 rounded-xl bg-[#1a1410] p-1"
                >
                  {EMOTE_ORDER.map((eid) => (
                    <button
                      key={eid}
                      data-testid={`btn-emote-${eid}`}
                      onClick={() => cmdSendEmote(eid)}
                      title={EMOTES[eid].label}
                      className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2b231d] text-lg hover:bg-[#3f332a]"
                    >
                      {EMOTES[eid].icon}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {!hud.heroAlive ? (
              <button
                data-testid="btn-summon-hero"
                disabled={hud.heroRespawnCd > 0}
                onClick={cmdSummonHero}
                className="ink-btn flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#f5b935] to-[#1ea87c] px-2.5 py-1 text-[10px] font-black text-[#111] disabled:opacity-50"
              >
                <Crown className="h-3.5 w-3.5" />
                {hud.heroRespawnCd > 0
                  ? `HERO ${Math.ceil(hud.heroRespawnCd)}s`
                  : `SUMMON ${myHeroDef.name.split(" ")[0].toUpperCase()}`}
              </button>
            ) : (
              <div className="flex items-center gap-1 rounded-xl border-2 border-[#111] bg-[#16120e]/92 p-0.5">
                <button
                  data-testid="btn-toggle-hero-ctrl"
                  onClick={toggleHeroControlMode}
                  className={`ink-btn flex h-6 items-center gap-1 rounded-lg px-2 text-[9px] font-black uppercase ${
                    heroControlActive ? "bg-[#f5b935] text-[#111]" : "bg-[#2563eb] text-white"
                  }`}
                >
                  <Crown className="h-3 w-3" />
                  {heroControlActive ? "TWIN-STICK ON" : "HERO CTRL"}
                </button>
                {!heroControlActive && (
                  <button
                    disabled={hud.heroSkillCd > 0}
                    onClick={() => cmdHeroInput(heroDirRef.current, false, true, !hud.heroManualMode)}
                    className="ink-btn flex h-6 items-center gap-1 rounded-lg bg-[#1ea87c] px-2 text-[9px] font-black text-[#111] disabled:opacity-45"
                  >
                    <Sparkles className="h-3 w-3" />
                    {hud.heroSkillCd > 0 ? `${Math.ceil(hud.heroSkillCd)}s` : "SKILL"}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* BOTTOM COMMAND BAR: Swaps cleanly between Unit Cards and True Twin-Stick Hero Control */}
      {heroControlActive ? (
        <TwinStickOverlay
          heroName={myHeroDef.name}
          heroHp={hud.heroHp}
          heroMaxHp={hud.heroMaxHp}
          heroAlive={hud.heroAlive}
          heroRespawnCd={hud.heroRespawnCd}
          heroSkillName={myHeroDef.skillName}
          heroSkillCd={hud.heroSkillCd}
          heroSkillMaxCd={myHeroDef.skillCooldown}
          dashCd={hud.heroDashCd}
          dashMaxCd={3.5}
          defaultAimAngle={localSide === "left" ? 0 : Math.PI}
          mana={hud.mana}
          maxMana={hud.maxMana}
          manaLevel={hud.manaLevel}
          canUpgradeMana={canUpgradeMana}
          manaUpgradeCost={hud.manaUpgradeCost}
          onStickChange={(st) => dispatchTwinStick(st, { autoMode: false })}
          onTriggerDash={() => dispatchTwinStick(twinStickRef.current, { dash: true, autoMode: false, immediate: true })}
          onTriggerSkill={() =>
            dispatchTwinStick(twinStickRef.current, { skill: true, autoMode: false, immediate: true })
          }
          onUpgradeMana={cmdUpgradeMana}
          onSwitchToUnitCards={toggleHeroControlMode}
        />
      ) : (
        <div className="pointer-events-auto relative z-20 flex h-[64px] sm:h-[70px] shrink-0 items-center justify-between gap-1.5 border-t-2 border-[#111] bg-[#14100d] px-2 py-1">
          {/* Mana Booster Button */}
          <button
            data-testid="btn-mana-booster"
            onClick={cmdUpgradeMana}
            disabled={!canUpgradeMana}
            className={`ink-btn flex h-full w-24 sm:w-28 shrink-0 flex-col justify-between rounded-xl px-2 py-1 text-left ${
              canUpgradeMana
                ? "bg-gradient-to-b from-[#38bdf8] to-[#0284c7] text-[#111]"
                : "bg-[#1f2937] text-white/85"
            }`}
          >
            <div className="flex items-center justify-between text-[10px] font-black">
              <span>MANA LV.{hud.manaLevel}</span>
              <span>+{hud.manaRegen}/s</span>
            </div>
            <div className="text-xs font-black leading-none">
              {hud.mana} / {hud.maxMana}
            </div>
            <div className="text-[9px] font-extrabold uppercase opacity-90">
              {hud.manaLevel < MANA_LEVELS.length ? `BOOST (${hud.manaUpgradeCost}M)` : "MAX LEVEL"}
            </div>
          </button>

          {/* Unit Spawn Deck (6 Slots) */}
          <div className="no-scrollbar flex h-full flex-1 items-center gap-1.5 overflow-x-auto">
            {myLoadout.deck.map((entry, idx) => {
              const def = UNITS[entry.id];
              const cd = hud.unitCooldowns[entry.id] ?? 0;
              const affordable = hud.mana >= def.manaCost && cd <= 0;
              return (
                <button
                  key={`${entry.id}-${idx}`}
                  data-testid={`btn-spawn-${entry.id}`}
                  onClick={() => cmdSpawnUnit(entry.id)}
                  disabled={!affordable}
                  className={`ink-btn relative flex h-full min-w-[60px] flex-1 flex-col items-center justify-between overflow-hidden rounded-xl px-1 py-0.5 ${
                    affordable ? "bg-[#2a221b] hover:bg-[#382d23]" : "bg-[#181410] opacity-55"
                  }`}
                >
                  {cd > 0 && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/65 text-xs font-black text-[#ffd166]">
                      {cd.toFixed(1)}s
                    </div>
                  )}
                  <img
                    src={`/assets/sprites/${def.spriteKey}.png`}
                    alt={def.names[entry.tech - 1]}
                    className="h-8 sm:h-9 w-8 sm:w-9 object-contain"
                  />
                  <div className="flex w-full items-center justify-between px-0.5 text-[9px] font-black leading-none">
                    <span className="truncate text-white/85">{def.names[0].split(" ")[0]}</span>
                    <span className="text-[#38bdf8]">{def.manaCost}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Battle Skills (3 Slots) */}
          <div className="flex h-full shrink-0 items-center gap-1">
            {myLoadout.skills.map((sid) => {
              const sk = SKILLS[sid];
              const cd = hud.skillCooldowns[sid] ?? 0;
              const ready = cd <= 0 && hud.mana >= sk.manaCost;
              return (
                <button
                  key={sid}
                  data-testid={`btn-skill-${sid}`}
                  onClick={() => cmdCastSkill(sid)}
                  disabled={!ready}
                  title={`${sk.name} (${sk.manaCost} Mana)`}
                  className={`ink-btn relative flex h-full w-12 sm:w-16 flex-col items-center justify-center rounded-xl px-1 ${
                    ready ? "bg-[#312419] hover:brightness-110" : "bg-[#171310] opacity-50"
                  }`}
                  style={{ borderColor: ready ? sk.color : "#111" }}
                >
                  <span className="text-base sm:text-lg leading-none">{sk.icon}</span>
                  <span className="mt-0.5 text-[8px] font-black uppercase leading-none text-white">
                    {cd > 0 ? `${Math.ceil(cd)}s` : `${sk.manaCost}M`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* POST-MATCH SIDE-BY-SIDE BATTLE SUMMARY OVERLAY */}
      {hud.winner && (
        <div
          data-testid="match-summary-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm"
        >
          <div className="ink-panel flex w-full max-w-lg flex-col items-center gap-2.5 rounded-2xl bg-[#1b1511] p-4 text-center">
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full px-3 py-0.5 text-[10px] font-black uppercase ${
                  hud.winner === localSide ? "bg-[#22c55e] text-[#111]" : "bg-[#ef4444] text-white"
                }`}
              >
                {hud.winner === localSide ? "REALM CONQUERED!" : "CITADEL FALLEN"}
              </span>
              {summaryStats?.suddenDeathTriggered && (
                <span className="rounded-full bg-[#f97316] px-2.5 py-0.5 text-[10px] font-black uppercase text-[#111]">
                  🔥 SOLAR OVERDRIVE
                </span>
              )}
            </div>

            <h2 className="text-2xl font-black uppercase leading-none text-[#f5b935]">
              {hud.winner === localSide ? "VICTORY!" : "DEFEAT"}
            </h2>

            {rewards?.earnedStars && hud.winner === localSide && (
              <div data-testid="victory-stars" className="flex items-center gap-1.5">
                {[1, 2, 3].map((n) => (
                  <Star
                    key={n}
                    className={`h-6 w-6 ${
                      n <= (rewards.earnedStars ?? 0)
                        ? "fill-[#ffd166] text-[#ffd166] drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]"
                        : "text-white/20"
                    }`}
                  />
                ))}
                {rewards.isFirstClear && (
                  <span className="ml-1 rounded-full bg-[#1ea87c] px-2 py-0.5 text-[9px] font-black uppercase text-[#111]">
                    FIRST CLEAR!
                  </span>
                )}
              </div>
            )}

            {summaryStats && (
              <div className="w-full rounded-xl border-2 border-[#111] bg-[#120e0b] p-2.5 text-[11px]">
                <div className="mb-1.5 grid grid-cols-3 border-b border-white/10 pb-1 font-black">
                  <span className="text-left text-[#60a5fa] truncate">{leftLoadout.name}</span>
                  <span className="text-white/50 text-[10px]">
                    {Math.floor(summaryStats.durationSec / 60)}:{String(summaryStats.durationSec % 60).padStart(2, "0")}
                  </span>
                  <span className="text-right text-[#f87171] truncate">{rightLoadout.name}</span>
                </div>
                {(
                  [
                    ["Units Spawned", summaryStats.leftSpawned, summaryStats.rightSpawned],
                    ["Arrows Landed", summaryStats.leftArrowsLanded, summaryStats.rightArrowsLanded],
                    ["Total Damage", summaryStats.leftDamage.toLocaleString(), summaryStats.rightDamage.toLocaleString()],
                    [
                      "Castle HP Left",
                      `${summaryStats.leftCastleHp}/${summaryStats.leftCastleMaxHp}`,
                      `${summaryStats.rightCastleHp}/${summaryStats.rightCastleMaxHp}`,
                    ],
                  ] as const
                ).map(([label, lVal, rVal]) => (
                  <div key={label} className="grid grid-cols-3 py-0.5 font-bold">
                    <span className="text-left text-white">{lVal}</span>
                    <span className="text-[10px] text-[#e6dac3]/65">{label}</span>
                    <span className="text-right text-white">{rVal}</span>
                  </div>
                ))}
              </div>
            )}

            {rewards && (
              <div className="flex items-center gap-4 rounded-xl border-2 border-[#111] bg-[#15110d] px-4 py-1.5 text-xs font-black">
                <span className="text-[#ffd166]">+{rewards.gold} Gold 🪙</span>
                <span className="text-[#3fe0a8]">+{rewards.stones} Stones 💎</span>
              </div>
            )}

            <div className="flex w-full gap-2">
              {mode === "campaign" &&
                hud.winner === localSide &&
                stageNumber &&
                stageNumber < 18 &&
                onNextStage && (
                  <button
                    data-testid="btn-next-stage"
                    onClick={() => onNextStage(stageNumber + 1)}
                    className="ink-btn flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#22c55e] py-2 text-xs font-black uppercase text-[#111]"
                  >
                    NEXT STAGE →
                  </button>
                )}
              <button
                data-testid="btn-rematch"
                onClick={handleRematch}
                disabled={rematchRequested}
                className="ink-btn flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#f5b935] py-2 text-xs font-black uppercase text-[#111] disabled:opacity-60"
              >
                <RotateCcw className="h-4 w-4" />
                {rematchRequested ? "WAITING FOR HOST..." : isPvP ? "1-TAP REMATCH" : "REPLAY"}
              </button>
              <button
                data-testid="btn-return-menu"
                onClick={onExit}
                className="ink-btn flex-1 rounded-xl bg-[#2e261f] py-2 text-xs font-black uppercase text-white"
              >
                {mode === "campaign" ? "WORLD MAP" : "RETURN TO MENU"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
