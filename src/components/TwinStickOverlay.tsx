"use client";

import { useCallback, useRef, useState } from "react";
import { Crosshair, LayoutGrid, Sparkles, Wind } from "lucide-react";

export interface TwinStickState {
  moveX: number;
  moveY: number;
  aimAngle: number;
  firing: boolean;
}

interface TwinStickOverlayProps {
  heroName: string;
  heroHp: number;
  heroMaxHp: number;
  heroAlive: boolean;
  heroRespawnCd: number;
  heroSkillName: string;
  heroSkillCd: number;
  heroSkillMaxCd: number;
  dashCd: number;
  dashMaxCd: number;
  defaultAimAngle: number;
  mana: number;
  maxMana: number;
  manaLevel: number;
  canUpgradeMana: boolean;
  manaUpgradeCost: number;
  onStickChange: (state: TwinStickState) => void;
  onTriggerDash: () => void;
  onTriggerSkill: () => void;
  onUpgradeMana: () => void;
  onSwitchToUnitCards: () => void;
}

const MAX_STICK_RADIUS = 44;

function CooldownRing({ ratio, color }: { ratio: number; color: string }) {
  const r = 20;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - Math.max(0, Math.min(1, ratio)));
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 48 48">
      <circle cx="24" cy="24" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="3.5" />
      {ratio > 0 && (
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="3.5"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

export function TwinStickOverlay({
  heroName,
  heroHp,
  heroMaxHp,
  heroAlive,
  heroRespawnCd,
  heroSkillName,
  heroSkillCd,
  heroSkillMaxCd,
  dashCd,
  dashMaxCd,
  defaultAimAngle,
  mana,
  maxMana,
  manaLevel,
  canUpgradeMana,
  manaUpgradeCost,
  onStickChange,
  onTriggerDash,
  onTriggerSkill,
  onUpgradeMana,
  onSwitchToUnitCards,
}: TwinStickOverlayProps) {
  const leftPointerId = useRef<number | null>(null);
  const rightPointerId = useRef<number | null>(null);
  const leftOrigin = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const rightOrigin = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const stateRef = useRef<TwinStickState>({
    moveX: 0,
    moveY: 0,
    aimAngle: defaultAimAngle,
    firing: false,
  });

  const [leftKnob, setLeftKnob] = useState<{ active: boolean; ox: number; oy: number; dx: number; dy: number }>({
    active: false,
    ox: 74,
    oy: 92,
    dx: 0,
    dy: 0,
  });

  const [rightKnob, setRightKnob] = useState<{ active: boolean; dx: number; dy: number; angle: number }>({
    active: false,
    dx: 0,
    dy: 0,
    angle: defaultAimAngle,
  });

  const emitState = useCallback(() => {
    onStickChange({ ...stateRef.current });
  }, [onStickChange]);

  // --- LEFT THUMB: FLOATING VIRTUAL ANALOG JOYSTICK ---
  const handleLeftDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (leftPointerId.current !== null) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    leftPointerId.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    const ox = Math.max(46, Math.min(rect.width - 46, e.clientX - rect.left));
    const oy = Math.max(46, Math.min(rect.height - 46, e.clientY - rect.top));
    leftOrigin.current = { x: e.clientX, y: e.clientY };
    setLeftKnob({ active: true, ox, oy, dx: 0, dy: 0 });
    stateRef.current.moveX = 0;
    stateRef.current.moveY = 0;
    emitState();
  };

  const handleLeftMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (leftPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    const rawDx = e.clientX - leftOrigin.current.x;
    const rawDy = e.clientY - leftOrigin.current.y;
    const dist = Math.hypot(rawDx, rawDy);
    const clamped = Math.min(MAX_STICK_RADIUS, dist);
    const ang = Math.atan2(rawDy, rawDx);
    const dx = dist > 2 ? Math.cos(ang) * clamped : 0;
    const dy = dist > 2 ? Math.sin(ang) * clamped : 0;

    setLeftKnob((prev) => ({ ...prev, dx, dy }));
    stateRef.current.moveX = Number((dx / MAX_STICK_RADIUS).toFixed(3));
    stateRef.current.moveY = Number((dy / MAX_STICK_RADIUS).toFixed(3));
    emitState();
  };

  const handleLeftUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (leftPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    leftPointerId.current = null;
    setLeftKnob((prev) => ({ ...prev, active: false, dx: 0, dy: 0 }));
    stateRef.current.moveX = 0;
    stateRef.current.moveY = 0;
    emitState();
  };

  // --- RIGHT THUMB: DIRECTIONAL AIM & SHOOT ANALOG PAD ---
  const handleRightDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (rightPointerId.current !== null) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    rightPointerId.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    rightOrigin.current = { x: cx, y: cy };

    const rawDx = e.clientX - cx;
    const rawDy = e.clientY - cy;
    const dist = Math.hypot(rawDx, rawDy);
    const ang = dist > 5 ? Math.atan2(rawDy, rawDx) : stateRef.current.aimAngle;
    const clamped = Math.min(MAX_STICK_RADIUS, dist);
    const dx = dist > 5 ? Math.cos(ang) * clamped : Math.cos(ang) * 14;
    const dy = dist > 5 ? Math.sin(ang) * clamped : Math.sin(ang) * 14;

    setRightKnob({ active: true, dx, dy, angle: ang });
    stateRef.current.aimAngle = ang;
    stateRef.current.firing = true;
    emitState();
  };

  const handleRightMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (rightPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    const rawDx = e.clientX - rightOrigin.current.x;
    const rawDy = e.clientY - rightOrigin.current.y;
    const dist = Math.hypot(rawDx, rawDy);
    const clamped = Math.min(MAX_STICK_RADIUS, dist);
    const ang = dist > 4 ? Math.atan2(rawDy, rawDx) : stateRef.current.aimAngle;
    const dx = Math.cos(ang) * clamped;
    const dy = Math.sin(ang) * clamped;

    setRightKnob({ active: true, dx, dy, angle: ang });
    stateRef.current.aimAngle = ang;
    stateRef.current.firing = true;
    emitState();
  };

  const handleRightUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (rightPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    rightPointerId.current = null;
    setRightKnob((prev) => ({ ...prev, active: false, dx: 0, dy: 0 }));
    stateRef.current.firing = false;
    emitState();
  };

  const hpRatio = Math.max(0, Math.min(1, heroHp / Math.max(1, heroMaxHp)));
  const skillReadyRatio = heroSkillCd <= 0 ? 1 : Math.max(0, 1 - heroSkillCd / Math.max(1, heroSkillMaxCd));
  const dashReadyRatio = dashCd <= 0 ? 1 : Math.max(0, 1 - dashCd / Math.max(1, dashMaxCd));
  const aimingUpAir = rightKnob.active && Math.sin(rightKnob.angle) < -0.32;

  return (
    <>
      {/* FLOATING ANALOG STICKS LAYER (over bottom corners of battlefield canvas) */}
      <div
        data-testid="twin-stick-overlay"
        className="pointer-events-none absolute inset-x-0 bottom-[66px] sm:bottom-[72px] z-25 flex items-end justify-between px-2 pb-1.5"
      >
        {/* LEFT THUMB ZONE: Floating Virtual Analog Movement Joystick */}
        <div
          data-testid="twin-stick-move-zone"
          onPointerDown={handleLeftDown}
          onPointerMove={handleLeftMove}
          onPointerUp={handleLeftUp}
          onPointerCancel={handleLeftUp}
          className="pointer-events-auto relative h-[152px] w-[184px] select-none touch-none"
        >
          {/* Floating Outer Ring + Inner Thumb Nub */}
          <div
            style={{
              left: leftKnob.active ? leftKnob.ox - 48 : 24,
              top: leftKnob.active ? leftKnob.oy - 48 : 48,
            }}
            className={`pointer-events-none absolute flex h-[96px] w-[96px] items-center justify-center rounded-full border-2 transition-opacity ${
              leftKnob.active
                ? "border-[#ffd166] bg-[#14100d]/55 opacity-100 shadow-[0_0_16px_rgba(255,209,102,0.35)]"
                : "border-white/35 bg-[#14100d]/35 opacity-75"
            }`}
          >
            <span className="absolute top-1.5 text-[8px] font-black tracking-widest text-white/55">MOVE</span>
            <div
              style={{
                transform: `translate(${leftKnob.dx}px, ${leftKnob.dy}px)`,
              }}
              className={`h-10 w-10 rounded-full border-2 border-[#111] shadow-lg ${
                leftKnob.active ? "bg-[#f5b935]" : "bg-white/75"
              }`}
            />
          </div>
        </div>

        {/* RIGHT THUMB ZONE: Nested Dash & Skill Buttons + Aim & Shoot Analog Pad */}
        <div className="pointer-events-auto flex items-end gap-2.5 pr-1 select-none touch-none">
          {/* Nested Dash & Hero Active Skill Stack */}
          <div className="mb-2 flex flex-col items-end gap-2">
            {/* Hero Active Skill Button with Cooldown Ring */}
            <button
              data-testid="btn-twinstick-skill"
              type="button"
              disabled={!heroAlive || heroSkillCd > 0}
              onPointerDown={(e) => {
                e.stopPropagation();
                onTriggerSkill();
              }}
              title={heroSkillName}
              className={`relative flex h-12 w-12 flex-col items-center justify-center rounded-full border-2 border-[#111] shadow-lg transition active:scale-95 ${
                heroAlive && heroSkillCd <= 0
                  ? "bg-gradient-to-br from-[#1ea87c] to-[#0f766e] text-white"
                  : "bg-[#1c1612]/90 text-white/50"
              }`}
            >
              <CooldownRing ratio={skillReadyRatio} color="#3fe0a8" />
              <Sparkles className="h-4 w-4" />
              <span className="text-[7px] font-black uppercase leading-none">
                {heroSkillCd > 0 ? `${Math.ceil(heroSkillCd)}s` : "SKILL"}
              </span>
            </button>

            {/* Dash / Dodge Roll Button with Cooldown Ring */}
            <button
              data-testid="btn-twinstick-dash"
              type="button"
              disabled={!heroAlive || dashCd > 0}
              onPointerDown={(e) => {
                e.stopPropagation();
                onTriggerDash();
              }}
              title="Dodge Roll / Dash (Brief Invulnerability)"
              className={`relative flex h-12 w-12 flex-col items-center justify-center rounded-full border-2 border-[#111] shadow-lg transition active:scale-95 ${
                heroAlive && dashCd <= 0
                  ? "bg-gradient-to-br from-[#38bdf8] to-[#0284c7] text-[#111]"
                  : "bg-[#1c1612]/90 text-white/50"
              }`}
            >
              <CooldownRing ratio={dashReadyRatio} color="#38bdf8" />
              <Wind className="h-4 w-4" />
              <span className="text-[7px] font-black uppercase leading-none">
                {dashCd > 0 ? `${dashCd.toFixed(1)}s` : "DASH"}
              </span>
            </button>
          </div>

          {/* Right Thumb Aim & Shoot Analog Pad */}
          <div
            data-testid="twin-stick-aim-pad"
            onPointerDown={handleRightDown}
            onPointerMove={handleRightMove}
            onPointerUp={handleRightUp}
            onPointerCancel={handleRightUp}
            className={`relative mb-1 flex h-[108px] w-[108px] items-center justify-center rounded-full border-2 transition ${
              rightKnob.active
                ? "border-[#ff5c28] bg-[#2a120d]/70 shadow-[0_0_20px_rgba(255,92,40,0.5)]"
                : "border-[#f5b935]/55 bg-[#1a130f]/45"
            }`}
          >
            <span className="pointer-events-none absolute top-1.5 text-[8px] font-black uppercase tracking-wider text-[#ffd166]">
              {aimingUpAir ? "ANTI-AIR ▲" : "AIM / ATK"}
            </span>

            {/* Directional indicator needle when aiming */}
            {rightKnob.active && (
              <div
                style={{ transform: `rotate(${rightKnob.angle}rad)` }}
                className="pointer-events-none absolute h-1 w-[46px] origin-left translate-x-[23px] rounded-full bg-[#ffd166]/85"
              />
            )}

            <div
              style={{ transform: `translate(${rightKnob.dx}px, ${rightKnob.dy}px)` }}
              className={`pointer-events-none flex h-11 w-11 items-center justify-center rounded-full border-2 border-[#111] shadow-lg ${
                rightKnob.active ? "bg-[#ef4444] text-white" : "bg-[#d97706]/85 text-[#111]"
              }`}
            >
              <Crosshair className="h-5 w-5" />
            </div>
          </div>
        </div>
      </div>

      {/* BOTTOM BAR SWAP: Clean Hero Command Strip replacing Unit Cards bar */}
      <div className="pointer-events-auto relative z-20 flex h-[64px] sm:h-[70px] shrink-0 items-center justify-between gap-2 border-t-2 border-[#111] bg-[#14100d] px-2.5 py-1.5">
        {/* Compact Mana Booster Pill */}
        <button
          data-testid="btn-mana-booster"
          onClick={onUpgradeMana}
          disabled={!canUpgradeMana}
          className={`ink-btn flex h-full w-28 shrink-0 flex-col justify-between rounded-xl px-2 py-1 text-left ${
            canUpgradeMana
              ? "bg-gradient-to-b from-[#38bdf8] to-[#0284c7] text-[#111]"
              : "bg-[#1f2937] text-white/85"
          }`}
        >
          <div className="flex items-center justify-between text-[9px] font-black">
            <span>MANA LV.{manaLevel}</span>
            <span>{mana}/{maxMana}</span>
          </div>
          <div className="text-[9px] font-extrabold uppercase opacity-90">
            {manaUpgradeCost > 0 ? `BOOST (${manaUpgradeCost}M)` : "MAX LEVEL"}
          </div>
        </button>

        {/* Center Hero Telemetry & Twin-Stick Status */}
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 rounded-xl border-2 border-[#111] bg-[#1d1712] px-3 py-1">
          <div className="flex items-center justify-between gap-2 text-[10px] font-black">
            <span className="truncate text-[#ffd166]">
              ★ {heroName} • TWIN-STICK MODE
            </span>
            <span className={heroAlive ? "text-[#4ade80]" : "text-[#f87171]"}>
              {heroAlive
                ? `HP ${Math.ceil(heroHp)} / ${heroMaxHp}`
                : `RESPAWNING ${Math.ceil(heroRespawnCd)}s`}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#2b1b1b]">
            <div
              className="h-full bg-gradient-to-r from-[#22c55e] to-[#facc15] transition-all duration-100"
              style={{ width: `${hpRatio * 100}%` }}
            />
          </div>
        </div>

        {/* 1-Tap Return to Unit Cards Bar */}
        <button
          data-testid="btn-exit-hero-ctrl"
          onClick={onSwitchToUnitCards}
          className="ink-btn flex h-full shrink-0 items-center gap-1.5 rounded-xl bg-[#f5b935] px-3.5 text-xs font-black uppercase text-[#111]"
        >
          <LayoutGrid className="h-4 w-4" />
          <span>UNIT CARDS</span>
        </button>
      </div>
    </>
  );
}
