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
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  Swords,
} from "lucide-react";
import { assets } from "@/game/assets";
import { sfx } from "@/game/audio";
import {
  FIXED_DT,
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
  GameMode,
  MatchSummaryStats,
  PlayerLoadout,
  Side,
  SkillId,
  UnitId,
} from "@/game/types";
import { WebRTCPeerManager } from "@/net/peerManager";

interface BattleViewProps {
  mode: GameMode;
  arena: ArenaId;
  stageNumber?: number;
  leftLoadout: PlayerLoadout;
  rightLoadout: PlayerLoadout;
  localSide: Side; // 'left' for Solo & Host; 'right' for 2P Guest
  aiEnabled: boolean;
  aiIntervalSec?: number;
  peerManager?: WebRTCPeerManager;
  muted: boolean;
  onToggleMute: () => void;
  onBattleFinished: (result: {
    won: boolean;
    mode: GameMode;
    stageNumber?: number;
    stats: MatchSummaryStats;
  }) => { rewardGold: number; rewardStones: number };
  onExit: () => void;
}

interface HudSnapshot {
  leftHp: number;
  leftMaxHp: number;
  rightHp: number;
  rightMaxHp: number;
  mana: number;
  maxMana: number;
  manaLevel: number;
  manaRegen: number;
  bowEnergy: number;
  unitCooldowns: Record<string, number>;
  skillCooldowns: Record<string, number>;
  heroAlive: boolean;
  heroRespawnCd: number;
  heroManualMode: boolean;
  heroSkillCd: number;
  winner: Side | null;
  minimapUnits: { x: number; side: Side; hero: boolean }[];
}

export function BattleView({
  mode,
  arena,
  stageNumber,
  leftLoadout,
  rightLoadout,
  localSide,
  aiEnabled,
  aiIntervalSec,
  peerManager,
  muted,
  onToggleMute,
  onBattleFinished,
  onExit,
}: BattleViewProps) {
  const isPvP = mode === "pvp_castle" || mode === "pvp_hero";
  const isHost = isPvP && localSide === "left";
  const isGuest = isPvP && localSide === "right";

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<BattleEngine | null>(null);
  const cameraXRef = useRef<number>(localSide === "left" ? 0 : WORLD_WIDTH - 920);
  const zoomRef = useRef<number>(1.0);
  const pausedRef = useRef<boolean>(false);
  const rewardClaimedRef = useRef<boolean>(false);

  // Touch / Mouse interaction refs
  const aimModeRef = useRef<boolean>(false);
  const draggingRef = useRef<{
    mode: "pan" | "aim";
    startX: number;
    startY: number;
    startCamX: number;
    aimAngle: number;
    aimPower: number;
  } | null>(null);

  // Hero direct-control refs
  const heroDirRef = useRef<-1 | 0 | 1>(0);

  const [paused, setPaused] = useState(false);
  const [aimMode, setAimMode] = useState(false);
  const [zoomUi, setZoomUi] = useState(1.0);
  const [rewards, setRewards] = useState<{ gold: number; stones: number } | null>(null);
  const [matchKey, setMatchKey] = useState(0);
  const [rematchRequested, setRematchRequested] = useState(false);

  const myLoadout = localSide === "left" ? leftLoadout : rightLoadout;
  const myHeroDef = HEROES[myLoadout.hero.id];

  const [hud, setHud] = useState<HudSnapshot>({
    leftHp: 1200,
    leftMaxHp: 1200,
    rightHp: 1200,
    rightMaxHp: 1200,
    mana: 95,
    maxMana: 200,
    manaLevel: 1,
    manaRegen: 17,
    bowEnergy: 100,
    unitCooldowns: {},
    skillCooldowns: {},
    heroAlive: false,
    heroRespawnCd: 0,
    heroManualMode: false,
    heroSkillCd: 0,
    winner: null,
    minimapUnits: [],
  });

  // Helper to instantiate fresh BattleEngine
  const resetEngine = useCallback(() => {
    rewardClaimedRef.current = false;
    setRewards(null);
    setRematchRequested(false);
    setPaused(false);
    pausedRef.current = false;
    cameraXRef.current = localSide === "left" ? 0 : Math.max(0, WORLD_WIDTH - 920);

    engineRef.current = new BattleEngine({
      mode,
      arena,
      leftLoadout,
      rightLoadout,
      aiEnabled,
      aiIntervalSec,
      isGuestMirror: isGuest,
    });
  }, [mode, arena, leftLoadout, rightLoadout, aiEnabled, aiIntervalSec, isGuest, localSide]);

  // Initialize engine & preload assets
  useEffect(() => {
    assets.preloadAll();
    resetEngine();
  }, [resetEngine, matchKey]);

  // Wire WebRTC messages for live PvP battle
  useEffect(() => {
    if (!isPvP || !peerManager) return;

    peerManager.setEvents({
      onClientMessage: (msg) => {
        const eng = engineRef.current;
        if (!eng || !isHost) return;
        if (msg.type === "CMD_SPAWN") eng.spawnUnit("right", msg.unitId);
        else if (msg.type === "CMD_UPGRADE_MANA") eng.upgradeMana("right");
        else if (msg.type === "CMD_FIRE_BOW") eng.fireCastleBow("right", msg.angle, msg.power);
        else if (msg.type === "CMD_CAST_SKILL") eng.castSkill("right", msg.skillId);
        else if (msg.type === "CMD_SUMMON_HERO") eng.summonHero("right");
        else if (msg.type === "CMD_HERO_INPUT") {
          eng.setHeroControl("right", msg.moveDir, msg.attack, msg.skill, msg.autoMode);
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
        } else if (msg.type === "MATCH_OVER") {
          eng.winner = msg.winner;
          if (!rewardClaimedRef.current) {
            rewardClaimedRef.current = true;
            const r = onBattleFinished({
              won: msg.winner === "right",
              mode,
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

  // 60 FPS Fixed-Timestep Simulation + DPR Canvas Loop + 25Hz Host Snapshot Broadcast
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

      // Host broadcasts compact snapshot at 25 Hz
      if (isHost && peerManager?.isConnected()) {
        netSyncTimer += rawDt;
        if (netSyncTimer >= 0.04) {
          netSyncTimer = 0;
          peerManager.sendToGuest({
            type: "STATE_SNAPSHOT",
            snap: eng.exportSnapshot(),
          });
        }
      }

      // Trigger reward & Match Over broadcast once on victory
      if (eng.winner && !rewardClaimedRef.current && !isGuest) {
        rewardClaimedRef.current = true;
        const stats = eng.getSummaryStats();
        if (isHost && peerManager?.isConnected()) {
          peerManager.sendToGuest({ type: "MATCH_OVER", winner: eng.winner, stats });
        }
        const r = onBattleFinished({
          won: eng.winner === localSide,
          mode,
          stageNumber,
          stats,
        });
        setRewards({ gold: r.rewardGold, stones: r.rewardStones });
      }

      // Render crisp DPR Canvas
      const rect = canvas.getBoundingClientRect();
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

      // Sync React HUD at ~15 Hz to keep UI ultra-responsive with zero layout thrash
      hudTimer += rawDt;
      if (hudTimer >= 0.065) {
        hudTimer = 0;
        const myState = eng.getSide(localSide);
        const myHero = eng.entities.find((e) => e.side === localSide && e.kind === "hero");
        setHud({
          leftHp: Math.ceil(eng.left.castleHp),
          leftMaxHp: eng.left.castleMaxHp,
          rightHp: Math.ceil(eng.right.castleHp),
          rightMaxHp: eng.right.castleMaxHp,
          mana: Math.floor(myState.mana),
          maxMana: myState.maxMana,
          manaLevel: myState.manaLevel,
          manaRegen: myState.manaRegen,
          bowEnergy: Math.floor(myState.bowEnergy),
          unitCooldowns: { ...myState.unitCooldowns },
          skillCooldowns: { ...myState.skillCooldowns },
          heroAlive: myState.heroAlive,
          heroRespawnCd: myState.heroRespawnCd,
          heroManualMode: myState.heroManualMode,
          heroSkillCd: myHero?.heroSkillCd ?? 0,
          winner: eng.winner,
          minimapUnits: eng.entities.map((e) => ({ x: e.x, side: e.side, hero: e.kind === "hero" })),
        });
      }
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [isHost, isGuest, localSide, mode, stageNumber, peerManager, onBattleFinished]);

  // --- Player Command Dispatchers (works locally or sends via WebRTC for Guest) ---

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

  const cmdFireBow = (angle: number, power: number) => {
    sfx.unlock();
    if (isGuest) {
      peerManager?.sendToHost({ type: "CMD_FIRE_BOW", angle, power });
      sfx.playBowTwang();
    } else {
      engineRef.current?.fireCastleBow(localSide, angle, power);
    }
  };

  const cmdQuickVolley = () => {
    // Smart auto-aim bow shot toward nearest enemy unit in range!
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
      cmdFireBow(angle, power);
    } else {
      const angle = localSide === "left" ? -0.42 : Math.PI + 0.42;
      cmdFireBow(angle, 0.92);
    }
  };

  const cmdCastSkill = (skillId: SkillId) => {
    sfx.unlock();
    if (isGuest) {
      peerManager?.sendToHost({ type: "CMD_CAST_SKILL", skillId });
    } else {
      engineRef.current?.castSkill(localSide, skillId);
    }
  };

  const cmdSummonHero = () => {
    sfx.unlock();
    if (isGuest) {
      peerManager?.sendToHost({ type: "CMD_SUMMON_HERO" });
    } else {
      engineRef.current?.summonHero(localSide);
    }
  };

  const cmdHeroInput = (moveDir: -1 | 0 | 1, attack: boolean, skill: boolean, autoMode: boolean) => {
    heroDirRef.current = moveDir;
    if (isGuest) {
      peerManager?.sendToHost({ type: "CMD_HERO_INPUT", moveDir, attack, skill, autoMode });
    } else {
      engineRef.current?.setHeroControl(localSide, moveDir, attack, skill, autoMode);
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

  // --- Pointer / Touch Handlers for Canvas (Aim Bow OR Pan Camera) ---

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
      cmdFireBow(drag.aimAngle, drag.aimPower);
    }
    draggingRef.current = null;
  };

  const handleMinimapJump = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cRect = canvas.getBoundingClientRect();
    const scale = (cRect.height / WORLD_HEIGHT) * zoomRef.current;
    const visW = cRect.width / scale;
    cameraXRef.current = Math.max(0, Math.min(WORLD_WIDTH - visW, frac * WORLD_WIDTH - visW * 0.5));
  };

  const adjustZoom = (delta: number) => {
    const next = Math.max(0.8, Math.min(1.3, Number((zoomRef.current + delta).toFixed(2))));
    zoomRef.current = next;
    setZoomUi(next);
  };

  const nextManaInfo = hud.manaLevel < MANA_LEVELS.length ? MANA_LEVELS[hud.manaLevel - 1] : null;
  const canUpgradeMana = Boolean(nextManaInfo && hud.mana >= nextManaInfo.upgradeCost);

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#0d0b09]">
      {/* Battlefield Viewport (100% unobstructed above the bottom command tray) */}
      <div className="relative min-h-0 flex-1 w-full overflow-hidden">
        {/* Fullscreen 60 FPS Game Canvas */}
        <canvas
          ref={canvasRef}
          data-testid="battle-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="block h-full w-full cursor-grab active:cursor-grabbing"
        />

        {/* TOP HUD BAR: Castle HPs + Interactive Minimap + Utility Controls */}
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

        {/* Center Interactive Minimap + Controls */}
        <div className="pointer-events-auto flex flex-col items-center gap-1">
          <div
            onPointerDown={handleMinimapJump}
            title="Tap minimap to pan battlefield"
            className="relative h-6 w-44 sm:w-64 cursor-pointer overflow-hidden rounded-lg border-2 border-[#111] bg-[#16120f]/90"
          >
            {/* Castle markers */}
            <div className="absolute left-1 top-1 h-4 w-2 rounded-sm bg-[#3b82f6]" />
            <div className="absolute right-1 top-1 h-4 w-2 rounded-sm bg-[#ef4444]" />
            {/* Live unit dots */}
            {hud.minimapUnits.map((u, idx) => (
              <div
                key={idx}
                className={`absolute top-1/2 -translate-y-1/2 rounded-full ${
                  u.side === "left" ? "bg-[#60a5fa]" : "bg-[#f87171]"
                } ${u.hero ? "h-2.5 w-2.5 ring-1 ring-[#ffd166]" : "h-1.5 w-1.5"}`}
                style={{ left: `${(u.x / WORLD_WIDTH) * 100}%` }}
              />
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => adjustZoom(-0.1)}
              className="ink-btn flex h-6 w-6 items-center justify-center rounded bg-[#231d18]/90 text-white"
              title="Zoom Out"
            >
              <ZoomOut className="h-3 w-3" />
            </button>
            <span className="rounded bg-black/65 px-1.5 py-0.5 text-[9px] font-black text-[#e6dac3]">
              {Math.round(zoomUi * 100)}%
            </span>
            <button
              onClick={() => adjustZoom(0.1)}
              className="ink-btn flex h-6 w-6 items-center justify-center rounded bg-[#231d18]/90 text-white"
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
                className="ink-btn flex h-6 w-6 items-center justify-center rounded bg-[#231d18]/90 text-[#f5b935]"
              >
                {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
              </button>
            )}
            <button
              onClick={onToggleMute}
              className="ink-btn flex h-6 w-6 items-center justify-center rounded bg-[#231d18]/90 text-white"
            >
              {muted ? <VolumeX className="h-3 w-3 text-red-400" /> : <Volume2 className="h-3 w-3 text-[#f5b935]" />}
            </button>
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

        {/* FLOATING BOW & HERO DIRECT-CONTROL OVERLAY (docked cleanly under top HP bars in open sky so battlefield lane is 100% unobstructed) */}
        <div className="pointer-events-none absolute inset-x-2 top-[46px] sm:top-[52px] z-20 flex items-start justify-between">
        {/* Left side: Bow Turret Quick Fire + Aim Mode Toggle */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            data-testid="btn-fire-bow"
            onClick={cmdQuickVolley}
            disabled={hud.bowEnergy < 26}
            className="ink-btn flex items-center gap-1.5 rounded-xl bg-[#d97706] px-2.5 py-1.5 text-[11px] font-black text-[#111] disabled:opacity-45"
          >
            🏹 VOLLEY
            <span className="rounded bg-[#111] px-1 text-[9px] text-[#ffd166]">{hud.bowEnergy}%</span>
          </button>

          <button
            onClick={() => {
              const next = !aimMode;
              setAimMode(next);
              aimModeRef.current = next;
            }}
            className={`ink-btn flex items-center gap-1 rounded-xl px-2 py-1.5 text-[10px] font-black ${
              aimMode ? "bg-[#f5b935] text-[#111]" : "bg-[#1d1713]/90 text-white"
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" /> {aimMode ? "AIMING" : "DRAG AIM"}
          </button>
        </div>

        {/* Right side: Hero Summon / Direct Control Mini-Pad */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          {!hud.heroAlive ? (
            <button
              data-testid="btn-summon-hero"
              disabled={hud.heroRespawnCd > 0}
              onClick={cmdSummonHero}
              className="ink-btn flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#f5b935] to-[#1ea87c] px-2.5 py-1.5 text-[11px] font-black text-[#111] disabled:opacity-50"
            >
              <Crown className="h-3.5 w-3.5" />
              {hud.heroRespawnCd > 0 ? `HERO ${Math.ceil(hud.heroRespawnCd)}s` : `SUMMON ${myHeroDef.name.split(" ")[0].toUpperCase()}`}
            </button>
          ) : (
            <div className="flex items-center gap-1 rounded-xl border-2 border-[#111] bg-[#16120e]/92 p-1">
              <button
                onClick={() => cmdHeroInput(0, false, false, hud.heroManualMode)}
                className={`rounded-lg px-2 py-1 text-[9px] font-black uppercase ${
                  hud.heroManualMode ? "bg-[#f5b935] text-[#111]" : "bg-[#2a221c] text-white"
                }`}
              >
                {hud.heroManualMode ? "MANUAL" : "AUTO"}
              </button>
              {hud.heroManualMode && (
                <>
                  <button
                    onPointerDown={() => cmdHeroInput(-1, false, false, false)}
                    onPointerUp={() => cmdHeroInput(0, false, false, false)}
                    onPointerLeave={() => cmdHeroInput(0, false, false, false)}
                    className="ink-btn flex h-7 w-7 items-center justify-center rounded-lg bg-[#2e261f] text-white"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    onPointerDown={() => cmdHeroInput(1, false, false, false)}
                    onPointerUp={() => cmdHeroInput(0, false, false, false)}
                    onPointerLeave={() => cmdHeroInput(0, false, false, false)}
                    className="ink-btn flex h-7 w-7 items-center justify-center rounded-lg bg-[#2e261f] text-white"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => cmdHeroInput(heroDirRef.current, true, false, false)}
                    className="ink-btn flex h-7 w-7 items-center justify-center rounded-lg bg-[#d93829] text-white"
                  >
                    <Swords className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              <button
                disabled={hud.heroSkillCd > 0}
                onClick={() => cmdHeroInput(heroDirRef.current, false, true, !hud.heroManualMode)}
                className="ink-btn flex h-7 items-center gap-1 rounded-lg bg-[#1ea87c] px-2 text-[10px] font-black text-[#111] disabled:opacity-45"
              >
                <Sparkles className="h-3 w-3" />
                {hud.heroSkillCd > 0 ? `${Math.ceil(hud.heroSkillCd)}s` : "SKILL"}
              </button>
            </div>
          )}
        </div>
      </div>

      </div>

      {/* BOTTOM WAR COMMAND TRAY: Dedicated non-overlapping flex bar */}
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
            {nextManaInfo ? `BOOST (${nextManaInfo.upgradeCost}M)` : "MAX LEVEL"}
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
                className={`ink-btn relative flex h-full min-w-[64px] flex-1 flex-col items-center justify-between overflow-hidden rounded-xl px-1 py-0.5 ${
                  affordable ? "bg-[#2a221b] hover:bg-[#382d23]" : "bg-[#181410] opacity-55"
                }`}
              >
                {cd > 0 && (
                  <div
                    className="pointer-events-none absolute inset-0 bg-black/65 flex items-center justify-center text-xs font-black text-[#ffd166]"
                  >
                    {cd.toFixed(1)}s
                  </div>
                )}
                <img
                  src={`/assets/sprites/${def.spriteKey}.png`}
                  alt={def.names[entry.tech - 1]}
                  className="h-9 w-9 object-contain"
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
                className={`ink-btn relative flex h-full w-14 sm:w-16 flex-col items-center justify-center rounded-xl px-1 ${
                  ready ? "bg-[#312419] hover:brightness-110" : "bg-[#171310] opacity-50"
                }`}
                style={{ borderColor: ready ? sk.color : "#111" }}
              >
                <span className="text-lg leading-none">{sk.icon}</span>
                <span className="mt-0.5 text-[8px] font-black uppercase leading-none text-white">
                  {cd > 0 ? `${Math.ceil(cd)}s` : `${sk.manaCost}M`}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* VICTORY / DEFEAT OVERLAY */}
      {hud.winner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="ink-panel flex w-full max-w-md flex-col items-center gap-3 rounded-2xl bg-[#1b1511] p-5 text-center">
            <div
              className={`rounded-full px-3 py-0.5 text-xs font-black uppercase ${
                hud.winner === localSide ? "bg-[#22c55e] text-[#111]" : "bg-[#ef4444] text-white"
              }`}
            >
              {hud.winner === localSide ? "REALM CONQUERED!" : "CITADEL FALLEN"}
            </div>

            <h2 className="text-3xl font-black uppercase text-[#f5b935]">
              {hud.winner === localSide ? "VICTORY!" : "DEFEAT"}
            </h2>

            {rewards && (
              <div className="flex items-center gap-4 rounded-xl border-2 border-[#111] bg-[#120e0b] px-5 py-2 text-sm font-black">
                <span className="text-[#ffd166]">+{rewards.gold} Gold 🪙</span>
                <span className="text-[#3fe0a8]">+{rewards.stones} Stones 💎</span>
              </div>
            )}

            <div className="flex w-full gap-2">
              <button
                onClick={handleRematch}
                disabled={rematchRequested}
                className="ink-btn flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#f5b935] py-2.5 text-xs font-black uppercase text-[#111] disabled:opacity-60"
              >
                <RotateCcw className="h-4 w-4" />
                {rematchRequested ? "WAITING FOR HOST..." : "REMATCH"}
              </button>
              <button
                onClick={onExit}
                className="ink-btn flex-1 rounded-xl bg-[#2e261f] py-2.5 text-xs font-black uppercase text-white"
              >
                RETURN TO MENU
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
