import { assets } from "./assets";
import { ARENAS, EMOTES, GROUND_Y, LEFT_CASTLE_X, RIGHT_CASTLE_X, WORLD_HEIGHT, WORLD_WIDTH } from "./data";
import { BattleEngine } from "./engine";
import { BattleEntity, Side } from "./types";

export interface RenderViewport {
  cameraX: number; // world left X
  zoom: number; // 0.75..1.35
  playerSide: Side;
  aiming: boolean;
  aimAngle: number;
  aimPower: number;
}

export function renderBattleCanvas(
  ctx: CanvasRenderingContext2D,
  cssWidth: number,
  cssHeight: number,
  engine: BattleEngine,
  vp: RenderViewport
) {
  ctx.save();
  const arena = ARENAS[engine.arena];

  // Tactile camera micro-shake on explosions, meteors, and castle hits
  const shakeX = engine.cameraShake > 0.2 ? (Math.random() - 0.5) * engine.cameraShake * 1.4 : 0;
  const shakeY = engine.cameraShake > 0.2 ? (Math.random() - 0.5) * engine.cameraShake * 1.1 : 0;
  ctx.translate(shakeX, shakeY);

  const baseScale = (cssHeight / WORLD_HEIGHT) * vp.zoom;
  const visibleWorldW = cssWidth / baseScale;
  const maxCamX = Math.max(0, WORLD_WIDTH - visibleWorldW);
  const camX = Math.max(0, Math.min(maxCamX, vp.cameraX));

  // 1. Parallax Painted Background
  ctx.fillStyle = arena.skyTint;
  ctx.fillRect(-16, -16, cssWidth + 32, cssHeight + 32);

  const bgImg = assets.get(`bg_${engine.arena}`);
  if (bgImg) {
    const parallaxSpan = Math.max(1, maxCamX);
    const pRatio = camX / parallaxSpan;
    const drawH = cssHeight;
    const drawW = Math.max(cssWidth * 1.45, (bgImg.naturalWidth / bgImg.naturalHeight) * drawH);
    const offsetX = -pRatio * (drawW - cssWidth);
    ctx.drawImage(bgImg, offsetX, 0, drawW, drawH);
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, cssHeight);
    grad.addColorStop(0, arena.skyTint);
    grad.addColorStop(0.75, arena.groundTop);
    grad.addColorStop(1, arena.groundBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cssWidth, cssHeight);
  }

  // Subtle Crimson-Gold Solar Overdrive Sky Glow during Sudden Death
  if (engine.suddenDeath) {
    ctx.fillStyle = `rgba(255, 72, 20, ${0.11 + Math.sin(engine.time * 5) * 0.04})`;
    ctx.fillRect(0, 0, cssWidth, cssHeight);
  }

  // Enter World Coordinate Space (anchor ground cleanly near bottom even when zoomed)
  ctx.scale(baseScale, baseScale);
  const verticalOffset = cssHeight / baseScale - WORLD_HEIGHT;
  ctx.translate(-camX, verticalOffset * 0.92);

  // 2. Subtle Ground Depth Accent
  const gGrad = ctx.createLinearGradient(0, GROUND_Y - 6, 0, WORLD_HEIGHT + 90);
  gGrad.addColorStop(0, "rgba(0,0,0,0)");
  gGrad.addColorStop(0.22, "rgba(0,0,0,0.16)");
  gGrad.addColorStop(1, "rgba(12,8,6,0.68)");
  ctx.fillStyle = gGrad;
  ctx.fillRect(0, GROUND_Y - 6, WORLD_WIDTH, WORLD_HEIGHT - GROUND_Y + 96);

  const midX = WORLD_WIDTH * 0.5;
  ctx.fillStyle = "rgba(255,215,102,0.55)";
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 2;
  ctx.fillRect(midX - 4, GROUND_Y - 12, 8, 18);
  ctx.strokeRect(midX - 4, GROUND_Y - 12, 8, 18);

  // 3. Castles + Mana Towers + Emote Speech Bubbles
  drawCastle(ctx, engine, "left", vp.playerSide === "left");
  drawCastle(ctx, engine, "right", vp.playerSide === "right");

  // 4. Manual Bow Aiming Trajectory Preview
  if (vp.aiming) {
    drawAimTrajectory(ctx, engine, vp.playerSide, vp.aimAngle, vp.aimPower);
  }

  // 5. Entities sorted by Y
  const sorted = engine.entities.slice().sort((a, b) => a.y - b.y);
  for (const e of sorted) {
    drawEntity(ctx, e, vp.playerSide);
  }

  // 6. Projectiles (including Evolving Bow Power Tiers: Fire, Frost/Jade, Solar Missile)
  for (const p of engine.projectiles) {
    ctx.save();
    if (p.kind === "meteor") {
      const radGrad = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 34);
      radGrad.addColorStop(0, "#fff8d6");
      radGrad.addColorStop(0.45, "#ff7b00");
      radGrad.addColorStop(1, "rgba(255,60,0,0)");
      ctx.fillStyle = radGrad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#2b160d";
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (p.kind === "solar_missile") {
      const ang = Math.atan2(p.vy, p.vx);
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);
      // Glowing tail flame
      ctx.fillStyle = "#ff5c28";
      ctx.beginPath();
      ctx.moveTo(-12, -5);
      ctx.lineTo(-24 - Math.random() * 6, 0);
      ctx.lineTo(-12, 5);
      ctx.closePath();
      ctx.fill();
      // Obsidian missile body
      ctx.fillStyle = "#1f1a17";
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-12, -5.5, 22, 11, 4);
      ctx.fill();
      ctx.stroke();
      // Gold nose cone
      ctx.fillStyle = "#ffd166";
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(8, -5.5);
      ctx.lineTo(8, 5.5);
      ctx.closePath();
      ctx.fill();
    } else if (p.kind === "solar_breath") {
      const radGrad = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 26);
      radGrad.addColorStop(0, "#fff8d6");
      radGrad.addColorStop(0.5, "#fb923c");
      radGrad.addColorStop(1, "rgba(255,92,40,0)");
      ctx.fillStyle = radGrad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 26, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === "poison_dart") {
      const ang = Math.atan2(p.vy, p.vx);
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);
      ctx.strokeStyle = "#111111";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(10, 0);
      ctx.stroke();
      ctx.strokeStyle = "#22e58b";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-9, 0);
      ctx.lineTo(9, 0);
      ctx.stroke();
    } else if (
      p.kind === "bow_arrow" ||
      p.kind === "arrow" ||
      p.kind === "fire_arrow" ||
      p.kind === "frost_arrow"
    ) {
      const ang = Math.atan2(p.vy, p.vx);
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);
      // Elemental glow aura for Fire & Frost/Jade arrows
      if (p.kind === "fire_arrow" || p.kind === "frost_arrow") {
        ctx.fillStyle = p.kind === "fire_arrow" ? "rgba(255,115,21,0.45)" : "rgba(46,230,197,0.45)";
        ctx.beginPath();
        ctx.ellipse(2, 0, 17, 6.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = "#111111";
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-14, 0);
      ctx.lineTo(12, 0);
      ctx.stroke();
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-13, 0);
      ctx.lineTo(11, 0);
      ctx.stroke();
      ctx.fillStyle = p.kind === "fire_arrow" ? "#ffd166" : p.kind === "frost_arrow" ? "#e0fff9" : "#ffffff";
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.lineTo(7, -4.5);
      ctx.lineTo(7, 4.5);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = p.color;
      ctx.strokeStyle = "#111111";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.kind === "orb" ? 6.5 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // 7. Particles & Lightning Beams
  for (const pt of engine.particles) {
    const t = Math.max(0, pt.life / pt.maxLife);
    ctx.save();
    ctx.globalAlpha = t;
    if (pt.kind === "ring") {
      const curR = pt.size * (1 - t * 0.65);
      ctx.strokeStyle = pt.color;
      ctx.lineWidth = 4 * t + 1;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, Math.max(4, curR), 0, Math.PI * 2);
      ctx.stroke();
    } else if (pt.kind === "lightning_beam" && pt.tx !== undefined && pt.ty !== undefined) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 6 * t;
      drawJaggedBolt(ctx, pt.x, pt.y, pt.tx, pt.ty);
      ctx.strokeStyle = pt.color;
      ctx.lineWidth = 2.5 * t;
      drawJaggedBolt(ctx, pt.x, pt.y, pt.tx, pt.ty);
    } else if (pt.kind === "ember" || pt.kind === "frost" || pt.kind === "poison" || pt.kind === "heal") {
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * t + 1, 0, Math.PI * 2);
      ctx.fill();
    } else if (pt.kind === "slash_arc") {
      const ang = pt.angle ?? 0;
      ctx.translate(pt.x, pt.y);
      ctx.rotate(ang);
      ctx.strokeStyle = "#111111";
      ctx.lineWidth = 9 * t + 2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, 0, pt.size * (1.05 - t * 0.25), -1.05, 1.05);
      ctx.stroke();
      ctx.strokeStyle = pt.color;
      ctx.lineWidth = 5 * t + 1;
      ctx.beginPath();
      ctx.arc(0, 0, pt.size * (1.05 - t * 0.25), -1.02, 1.02);
      ctx.stroke();
    } else if (pt.kind === "pierce_line") {
      const ang = pt.angle ?? 0;
      const len = pt.size * (1.2 - t * 0.35);
      ctx.translate(pt.x, pt.y);
      ctx.rotate(ang);
      ctx.fillStyle = "#111111";
      ctx.beginPath();
      ctx.moveTo(0, -5 * t);
      ctx.lineTo(len + 12, 0);
      ctx.lineTo(0, 5 * t);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.moveTo(4, -3 * t);
      ctx.lineTo(len + 8, 0);
      ctx.lineTo(4, 3 * t);
      ctx.closePath();
      ctx.fill();
    } else if (pt.kind === "shield_wave") {
      const ang = pt.angle ?? 0;
      ctx.translate(pt.x, pt.y);
      ctx.rotate(ang);
      ctx.strokeStyle = "#111111";
      ctx.lineWidth = 10 * t + 2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(-10, 0, pt.size * (1.15 - t * 0.35), -0.82, 0.82);
      ctx.stroke();
      ctx.strokeStyle = pt.color;
      ctx.lineWidth = 5.5 * t + 1;
      ctx.beginPath();
      ctx.arc(-10, 0, pt.size * (1.15 - t * 0.35), -0.78, 0.78);
      ctx.stroke();
    } else if (pt.kind === "dust_cloud") {
      const rad = pt.size * (1.4 - t * 0.5);
      ctx.fillStyle = pt.color;
      ctx.globalAlpha = t * 0.65;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, Math.max(2, rad), 0, Math.PI * 2);
      ctx.fill();
    } else if (pt.kind === "feather_burst") {
      ctx.translate(pt.x, pt.y);
      ctx.rotate((pt.angle ?? 0) + (1 - t) * 4);
      ctx.fillStyle = pt.color;
      ctx.strokeStyle = "#111111";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, pt.size, pt.size * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size * 0.5, pt.y - pt.size * 0.5, pt.size, pt.size);
    }
    ctx.restore();
  }

  // 8. Floating Combat Numbers & Callouts
  for (const ft of engine.floatingTexts) {
    const t = Math.max(0, ft.life / ft.maxLife);
    ctx.save();
    ctx.globalAlpha = Math.min(1, t * 1.4);
    ctx.font = `900 ${Math.round(16 * ft.scale)}px "Trebuchet MS", sans-serif`;
    ctx.textAlign = "center";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#111111";
    ctx.strokeText(ft.text, ft.x, ft.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
    ctx.restore();
  }

  ctx.restore();
}

function drawJaggedBolt(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  const segs = 5;
  for (let i = 1; i < segs; i++) {
    const f = i / segs;
    const jx = (Math.random() - 0.5) * 26;
    const jy = (Math.random() - 0.5) * 12;
    ctx.lineTo(x1 + (x2 - x1) * f + jx, y1 + (y2 - y1) * f + jy);
  }
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function drawCastle(ctx: CanvasRenderingContext2D, engine: BattleEngine, side: Side, isLocalPlayer: boolean) {
  const st = engine.getSide(side);
  const cx = side === "left" ? LEFT_CASTLE_X : RIGHT_CASTLE_X;
  const flip = side === "right" ? -1 : 1;

  // Mana Booster Crystal Obelisk
  const towerX = side === "left" ? cx - 88 : cx + 88;
  const towerH = 44 + st.manaLevel * 12;
  ctx.save();
  ctx.fillStyle = "#1f2937";
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 3;
  ctx.fillRect(towerX - 13, GROUND_Y - towerH, 26, towerH);
  ctx.strokeRect(towerX - 13, GROUND_Y - towerH, 26, towerH);
  const pulse = 0.78 + Math.sin(engine.time * 5) * 0.22;
  ctx.fillStyle = `rgba(77, 210, 255, ${pulse})`;
  ctx.beginPath();
  ctx.arc(towerX, GROUND_Y - towerH - 12, 11 + st.manaLevel * 1.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Castle Sprite
  const spriteKey = `castle_t${st.castleTier}`;
  const img = assets.get(spriteKey);
  const drawH = 210 + (st.castleTier - 1) * 16;

  ctx.save();
  ctx.translate(cx, GROUND_Y + 6);
  ctx.scale(flip, 1);

  if (img) {
    const drawW = (img.naturalWidth / img.naturalHeight) * drawH;
    ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
  } else {
    ctx.fillStyle = st.castleTier === 3 ? "#d4a024" : st.castleTier === 2 ? "#6b7280" : "#8b5a2b";
    ctx.strokeStyle = "#111111";
    ctx.lineWidth = 4;
    ctx.fillRect(-72, -drawH, 144, drawH);
    ctx.strokeRect(-72, -drawH, 144, drawH);
  }
  ctx.restore();

  // Defensive Shield Barrier if active
  if (st.castleShieldTimer > 0) {
    ctx.save();
    ctx.strokeStyle = "#4ade80";
    ctx.lineWidth = 5;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.arc(cx, GROUND_Y - 85, 118, -Math.PI * 0.85, Math.PI * 0.05);
    ctx.stroke();
    ctx.restore();
  }

  // Mounted Bow Turret visual + Authentic Yellow/Gold Castle Energy Bar below turret!
  const turretX = side === "left" ? cx + 34 : cx - 34;
  const turretY = GROUND_Y - 146;
  ctx.save();
  ctx.translate(turretX, turretY);
  ctx.rotate(st.bowAimAngle);
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, 18, -1.1, 1.1);
  ctx.stroke();
  ctx.strokeStyle = isLocalPlayer ? "#ffd166" : "#ff6b6b";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 18, -1.1, 1.1);
  ctx.stroke();
  ctx.restore();

  // Distinct CW2 Yellow/Gold Castle Energy Bar directly under the turret
  const enW = 54;
  const enH = 6;
  const enx = turretX - enW * 0.5;
  const eny = turretY + 22;
  const enRatio = Math.max(0, st.bowEnergy / Math.max(1, st.bowMaxEnergy));
  ctx.save();
  ctx.fillStyle = "#111111";
  ctx.fillRect(enx - 2, eny - 2, enW + 4, enH + 4);
  ctx.fillStyle = "#2b2112";
  ctx.fillRect(enx, eny, enW, enH);
  ctx.fillStyle = st.autoBowCooling ? "#f97316" : "#facc15";
  ctx.fillRect(enx, eny, enW * enRatio, enH);
  ctx.restore();

  // Castle HP Bar neatly anchored on foreground stone terrace below the castle gate
  const barW = 128;
  const barH = 13;
  const bx = cx - barW * 0.5;
  const by = GROUND_Y + 14;
  const ratio = Math.max(0, st.castleHp / Math.max(1, st.castleMaxHp));

  ctx.save();
  ctx.fillStyle = "#111111";
  ctx.fillRect(bx - 3, by - 3, barW + 6, barH + 6);
  ctx.fillStyle = "#2d1a1a";
  ctx.fillRect(bx, by, barW, barH);
  ctx.fillStyle = side === "left" ? "#3b82f6" : "#ef4444";
  ctx.fillRect(bx, by, barW * ratio, barH);

  ctx.font = '800 10.5px "Trebuchet MS", sans-serif';
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(`${Math.ceil(st.castleHp)} / ${st.castleMaxHp}`, cx, by + 10.5);
  ctx.restore();

  // 2P Quick Emote Speech Bubble above Castle!
  if (st.activeEmote) {
    const info = EMOTES[st.activeEmote.emote];
    const popScale = Math.min(1, (3.2 - st.activeEmote.timer) * 6 + 0.35);
    const bob = Math.sin(engine.time * 7) * 3;
    const ex = cx + flip * 55;
    const ey = GROUND_Y - drawH + 14 + bob;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.scale(popScale, popScale);
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#111111";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-26, -24, 52, 42, 12);
    ctx.fill();
    ctx.stroke();
    // Speech bubble pointer
    ctx.beginPath();
    ctx.moveTo(-6, 17);
    ctx.lineTo(-14, 27);
    ctx.lineTo(4, 17);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.font = "24px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(info.icon, 0, -2);
    ctx.restore();
  }
}

function drawAimTrajectory(
  ctx: CanvasRenderingContext2D,
  engine: BattleEngine,
  side: Side,
  angle: number,
  power: number
) {
  const st = engine.getSide(side);
  const startX = side === "left" ? LEFT_CASTLE_X + 34 : RIGHT_CASTLE_X - 34;
  const startY = GROUND_Y - 146;
  const speed = st.bowRangeSpeed * Math.max(0.45, Math.min(1.15, power));
  const vx = Math.cos(angle) * speed;
  const vy = Math.sin(angle) * speed;
  const g = st.bowTier === "missile" ? 410 : 540;

  ctx.save();
  for (let i = 1; i <= 14; i++) {
    const t = i * 0.085;
    const px = startX + vx * t;
    const py = startY + vy * t + 0.5 * g * t * t;
    if (py > GROUND_Y + 6) break;
    ctx.globalAlpha = Math.max(0.18, 1 - i * 0.06);
    ctx.fillStyle = "#111111";
    ctx.beginPath();
    ctx.arc(px, py, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.arc(px, py, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawEntity(ctx: CanvasRenderingContext2D, e: BattleEntity, playerSide: Side) {
  const img = assets.get(e.spriteKey);
  const isRight = e.side === "right";
  let flip = e.facingDir ?? (isRight ? -1 : 1);
  if (e.kind === "hero" && e.manualControl) {
    if (e.aimFiring && e.aimAngle !== undefined) {
      flip = Math.cos(e.aimAngle) >= 0 ? 1 : -1;
    } else if (e.moveX && Math.abs(e.moveX) > 0.12) {
      flip = e.moveX >= 0 ? 1 : -1;
    }
  }
  const diveY = e.diveOffsetY ?? 0;
  const drawY = e.y + diveY;

  const slowFactor = e.slowTimer > 0 ? 0.65 : 1.0;
  const walkSpeed = (e.lane === "air" ? 4.5 : 10.5) * slowFactor;
  const bob =
    e.stunTimer > 0
      ? 0
      : e.lane === "air"
      ? Math.sin(e.animTime * walkSpeed) * 6
      : Math.abs(Math.sin(e.animTime * walkSpeed)) * 4.5;
  const attackSwing = e.attackAnim > 0 ? Math.sin(e.attackAnim * Math.PI) : 0;
  const stretchX = 1 + attackSwing * 0.14 - (e.lane === "ground" ? Math.sin(e.animTime * walkSpeed) * 0.04 : 0);
  const stretchY = 1 - attackSwing * 0.08 + (e.lane === "ground" ? Math.sin(e.animTime * walkSpeed) * 0.04 : 0);
  const tilt = e.stunTimer > 0 ? -0.18 : attackSwing * 0.24;

  // Ground shadow
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.34)";
  const shadowScale = e.lane === "air" ? 0.6 : 1;
  ctx.beginPath();
  ctx.ellipse(e.x, GROUND_Y + 2, 20 * shadowScale, 5.5 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Team ring
  ctx.save();
  const teamColor = e.side === "left" ? "#3b82f6" : "#ef4444";
  ctx.strokeStyle = e.isBoss ? (e.bossAuraColor || "#ff5c28") : teamColor;
  ctx.lineWidth = e.isBoss ? 5 : e.kind === "hero" ? 3.5 : 2.2;
  ctx.globalAlpha = 0.9;
  ctx.beginPath();
  ctx.ellipse(e.x, e.y + 1, e.isBoss ? 44 : e.kind === "hero" ? 26 : 18, e.isBoss ? 10 : 5.5, 0, 0, Math.PI * 2);
  ctx.stroke();

  if (e.isBoss) {
    // Dramatic pulsing golden/crimson Boss Aura!
    const bossColor = e.bossAuraColor || "#ff5c28";
    const pulseR = e.renderHeight * (0.52 + Math.sin(e.animTime * 5.5) * 0.05);
    const rad = ctx.createRadialGradient(
      e.x,
      e.y - e.renderHeight * 0.48,
      pulseR * 0.2,
      e.x,
      e.y - e.renderHeight * 0.48,
      pulseR
    );
    rad.addColorStop(0, "rgba(255, 209, 102, 0.28)");
    rad.addColorStop(0.65, "rgba(239, 68, 68, 0.18)");
    rad.addColorStop(1, "rgba(239, 68, 68, 0)");
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(e.x, e.y - e.renderHeight * 0.48, pulseR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = bossColor;
    ctx.lineWidth = 3.5;
    ctx.globalAlpha = 0.72 + Math.sin(e.animTime * 7) * 0.22;
    ctx.beginPath();
    ctx.arc(e.x, e.y - e.renderHeight * 0.48, pulseR * 0.9, 0, Math.PI * 2);
    ctx.stroke();
  } else if (e.tech >= 2 || e.kind === "hero") {
    const auraColor = e.kind === "hero" ? "#ffd166" : e.tech === 3 ? "#22e5a5" : "#f5b935";
    ctx.strokeStyle = auraColor;
    ctx.lineWidth = e.tech === 3 || e.kind === "hero" ? 2.5 : 1.6;
    ctx.globalAlpha = 0.42 + Math.sin(e.animTime * 6) * 0.18;
    ctx.beginPath();
    ctx.arc(e.x, e.y - e.renderHeight * 0.48, e.renderHeight * 0.48, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Hero Passive Aura rings (Mansa Gold-Guard & Tlaloc Mist) + Golden Aegis Invuln Dome
  if (e.invulnTimer > 0) {
    ctx.save();
    ctx.fillStyle = "rgba(250, 204, 21, 0.24)";
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(e.x, e.y - e.renderHeight * 0.48, e.renderHeight * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else if (e.kind === "hero" && e.heroId === "tlaloc_rain") {
    ctx.save();
    ctx.strokeStyle = "rgba(45, 212, 191, 0.32)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(e.x, e.y + 1, 88, 16, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Hero Twin-Stick Directional Aiming Reticle / Arc
  if (e.kind === "hero" && e.aimFiring && e.aimAngle !== undefined) {
    const cx = e.x;
    const cy = drawY - e.renderHeight * 0.52;
    const a = e.aimAngle;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    // Dashed directional sightline
    ctx.strokeStyle = "rgba(255, 209, 102, 0.85)";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.lineTo(106, 0);
    ctx.stroke();
    ctx.setLineDash([]);
    // Crisp aiming chevron reticle
    ctx.fillStyle = "#ffd166";
    ctx.strokeStyle = "#111111";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(118, 0);
    ctx.lineTo(98, -8);
    ctx.lineTo(103, 0);
    ctx.lineTo(98, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Subtle directional cone arc around Hero
    ctx.strokeStyle = e.accentColor;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.arc(0, 0, 44, -0.45, 0.45);
    ctx.stroke();
    ctx.restore();
  }

  // Sprite
  ctx.save();
  ctx.translate(e.x, drawY - bob);
  ctx.scale(flip * stretchX, stretchY);
  ctx.rotate(tilt);

  if ((e.dashTimer ?? 0) > 0) {
    ctx.globalAlpha = 0.78;
    ctx.filter = "brightness(1.45) saturate(1.4)";
  } else if (e.hitFlash > 0) {
    ctx.filter = "brightness(2.6) contrast(1.2)";
  } else if (e.poisonStacks > 0) {
    ctx.filter = "hue-rotate(80deg) saturate(1.55) brightness(1.08)";
  } else if (e.slowTimer > 0) {
    ctx.filter = "hue-rotate(155deg) saturate(1.4) brightness(1.15)";
  } else if (e.burnTimer > 0) {
    ctx.filter = "sepia(0.5) saturate(2.1) brightness(1.1)";
  } else if (e.hasteBuffTimer > 0) {
    ctx.filter = "saturate(1.45) brightness(1.12)";
  }

  const drawH = e.renderHeight * (e.tech === 3 ? 1.1 : e.tech === 2 ? 1.05 : 1);
  if (img) {
    const drawW = (img.naturalWidth / img.naturalHeight) * drawH;
    ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
  }
  ctx.restore();

  // Compact HP Bar + Status Badges
  const barW = e.kind === "hero" ? 48 : 32;
  const barH = e.kind === "hero" ? 6 : 4;
  const bx = e.x - barW * 0.5;
  const by = drawY - drawH - bob - 11;
  const hpRatio = Math.max(0, e.hp / Math.max(1, e.maxHp));

  if (hpRatio < 0.999 || e.kind === "hero" || e.burnTimer > 0 || e.slowTimer > 0) {
    ctx.save();
    ctx.fillStyle = "#111111";
    ctx.fillRect(bx - 1.5, by - 1.5, barW + 3, barH + 3);
    ctx.fillStyle = "#2b1b1b";
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = e.side === playerSide ? "#22c55e" : "#ef4444";
    ctx.fillRect(bx, by, barW * hpRatio, barH);

    if (e.isBoss) {
      ctx.font = '900 11px "Trebuchet MS", sans-serif';
      ctx.textAlign = "center";
      ctx.strokeStyle = "#111111";
      ctx.lineWidth = 3.5;
      ctx.strokeText("👑 BOSS", e.x, by - 5);
      ctx.fillStyle = "#ff6b35";
      ctx.fillText("👑 BOSS", e.x, by - 5);
    } else if (e.kind === "hero") {
      ctx.font = '900 10px "Trebuchet MS", sans-serif';
      ctx.textAlign = "center";
      ctx.strokeStyle = "#111111";
      ctx.lineWidth = 3;
      ctx.strokeText("★ HERO", e.x, by - 4);
      ctx.fillStyle = "#ffd166";
      ctx.fillText("★ HERO", e.x, by - 4);
    } else if (e.tech >= 2) {
      ctx.fillStyle = e.tech === 3 ? "#22e5a5" : "#ffd166";
      ctx.font = "900 9px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(e.tech === 3 ? "★★★" : "★★", e.x, by - 3);
    }
    ctx.restore();
  }
}
