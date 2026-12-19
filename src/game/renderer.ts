import { assets } from "./assets";
import { ARENAS, GROUND_Y, LEFT_CASTLE_X, RIGHT_CASTLE_X, WORLD_HEIGHT, WORLD_WIDTH } from "./data";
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

  // Scale world vertically so WORLD_HEIGHT fits cleanly inside cssHeight
  const baseScale = (cssHeight / WORLD_HEIGHT) * vp.zoom;
  const visibleWorldW = cssWidth / baseScale;
  const maxCamX = Math.max(0, WORLD_WIDTH - visibleWorldW);
  const camX = Math.max(0, Math.min(maxCamX, vp.cameraX));

  // 1. Parallax Painted Background
  ctx.fillStyle = arena.skyTint;
  ctx.fillRect(0, 0, cssWidth, cssHeight);

  const bgImg = assets.get(`bg_${engine.arena}`);
  if (bgImg) {
    // Tile / stretch smoothly across battlefield with subtle parallax
    const parallaxSpan = Math.max(1, maxCamX);
    const pRatio = camX / parallaxSpan;
    const drawH = cssHeight;
    const drawW = Math.max(cssWidth * 1.45, (bgImg.naturalWidth / bgImg.naturalHeight) * drawH);
    const offsetX = -pRatio * (drawW - cssWidth);
    ctx.drawImage(bgImg, offsetX, 0, drawW, drawH);
  } else {
    // Fallback crisp gradient sky
    const grad = ctx.createLinearGradient(0, 0, 0, cssHeight);
    grad.addColorStop(0, arena.skyTint);
    grad.addColorStop(0.75, arena.groundTop);
    grad.addColorStop(1, arena.groundBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cssWidth, cssHeight);
  }

  // Enter World Coordinate Space (anchor ground cleanly near bottom even when zoomed)
  ctx.scale(baseScale, baseScale);
  const verticalOffset = (cssHeight / baseScale) - WORLD_HEIGHT;
  ctx.translate(-camX, verticalOffset * 0.92);

  // 2. Subtle Ground Depth Accent (preserves the painted arena floor strip underneath)
  const gGrad = ctx.createLinearGradient(0, GROUND_Y - 6, 0, WORLD_HEIGHT + 90);
  gGrad.addColorStop(0, "rgba(0,0,0,0)");
  gGrad.addColorStop(0.22, "rgba(0,0,0,0.16)");
  gGrad.addColorStop(1, "rgba(12,8,6,0.68)");
  ctx.fillStyle = gGrad;
  ctx.fillRect(0, GROUND_Y - 6, WORLD_WIDTH, WORLD_HEIGHT - GROUND_Y + 96);

  // Midfield emblem stone
  const midX = WORLD_WIDTH * 0.5;
  ctx.fillStyle = "rgba(255,215,102,0.55)";
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 2;
  ctx.fillRect(midX - 4, GROUND_Y - 12, 8, 18);
  ctx.strokeRect(midX - 4, GROUND_Y - 12, 8, 18);

  // 3. Castles (Left & Right) + Mana Booster Towers
  drawCastle(ctx, engine, "left", vp.playerSide === "left");
  drawCastle(ctx, engine, "right", vp.playerSide === "right");

  // 4. Manual Bow Aiming Trajectory Preview
  if (vp.aiming) {
    drawAimTrajectory(ctx, engine, vp.playerSide, vp.aimAngle, vp.aimPower);
  }

  // 5. Entities sorted by lane & Y for crisp depth overlap
  const sorted = engine.entities.slice().sort((a, b) => a.y - b.y);
  for (const e of sorted) {
    drawEntity(ctx, e, vp.playerSide);
  }

  // 6. Projectiles
  for (const p of engine.projectiles) {
    ctx.save();
    if (p.kind === "meteor") {
      // Glowing blazing sun-stone meteor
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
    } else if (p.kind === "bow_arrow" || p.kind === "arrow") {
      const ang = Math.atan2(p.vy, p.vx);
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);
      ctx.strokeStyle = "#111111";
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-14, 0);
      ctx.lineTo(12, 0);
      ctx.stroke();
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-13, 0);
      ctx.lineTo(11, 0);
      ctx.stroke();
      // Arrowhead
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.lineTo(7, -4.5);
      ctx.lineTo(7, 4.5);
      ctx.closePath();
      ctx.fill();
    } else {
      // Bullet / Solar Orb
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
    } else {
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size * 0.5, pt.y - pt.size * 0.5, pt.size, pt.size);
    }
    ctx.restore();
  }

  // 8. Floating Combat Numbers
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

  // Mana Booster Crystal Obelisk right behind/beside castle
  const towerX = side === "left" ? cx - 88 : cx + 88;
  const towerH = 44 + st.manaLevel * 12;
  ctx.save();
  ctx.fillStyle = "#1f2937";
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 3;
  ctx.fillRect(towerX - 13, GROUND_Y - towerH, 26, towerH);
  ctx.strokeRect(towerX - 13, GROUND_Y - towerH, 26, towerH);
  // Glowing Mana Gem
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
    // Fallback ink fortress silhouette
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

  // Mounted Bow Turret visual at top parapet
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

  // Castle HP Bar neatly anchored on the foreground terrace below the castle gate (never overlaps top HUD)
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

  ctx.font = '800 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(`${Math.ceil(st.castleHp)} / ${st.castleMaxHp}`, cx, by + 11);
  ctx.restore();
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
  const g = 540;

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
  const flip = isRight ? -1 : 1;

  // Snappy 60 FPS procedural animation: walk bob + squash-and-stretch + attack lunge tilt
  const walkSpeed = e.lane === "air" ? 4.5 : 10.5;
  const bob = e.lane === "air" ? Math.sin(e.animTime * walkSpeed) * 6 : Math.abs(Math.sin(e.animTime * walkSpeed)) * 4.5;
  const attackSwing = e.attackAnim > 0 ? Math.sin(e.attackAnim * Math.PI) : 0;
  const stretchX = 1 + attackSwing * 0.14 - (e.lane === "ground" ? Math.sin(e.animTime * walkSpeed) * 0.04 : 0);
  const stretchY = 1 - attackSwing * 0.08 + (e.lane === "ground" ? Math.sin(e.animTime * walkSpeed) * 0.04 : 0);
  const tilt = attackSwing * 0.24;

  // Shadow on ground
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.34)";
  const shadowScale = e.lane === "air" ? 0.6 : 1;
  ctx.beginPath();
  ctx.ellipse(e.x, GROUND_Y + 2, 20 * shadowScale, 5.5 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Team ring under feet so 2P mirror matches are 100% readable at a glance
  ctx.save();
  const teamColor = e.side === "left" ? "#3b82f6" : "#ef4444";
  ctx.strokeStyle = teamColor;
  ctx.lineWidth = e.kind === "hero" ? 3.5 : 2.2;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.ellipse(e.x, e.y + 1, e.kind === "hero" ? 26 : 18, 5.5, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Tech 2 / Tech 3 evolution aura halo
  if (e.tech >= 2 || e.kind === "hero") {
    const auraColor = e.kind === "hero" ? "#ffd166" : e.tech === 3 ? "#22e5a5" : "#f5b935";
    ctx.strokeStyle = auraColor;
    ctx.lineWidth = e.tech === 3 || e.kind === "hero" ? 2.5 : 1.6;
    ctx.globalAlpha = 0.42 + Math.sin(e.animTime * 6) * 0.18;
    ctx.beginPath();
    ctx.arc(e.x, e.y - e.renderHeight * 0.48, e.renderHeight * 0.48, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Draw Character Sprite
  ctx.save();
  ctx.translate(e.x, e.y - bob);
  ctx.scale(flip * stretchX, stretchY);
  ctx.rotate(tilt);

  if (e.hitFlash > 0) {
    ctx.filter = "brightness(2.6) contrast(1.2)";
  } else if (e.hasteBuffTimer > 0) {
    ctx.filter = "saturate(1.45) brightness(1.12)";
  }

  const drawH = e.renderHeight * (e.tech === 3 ? 1.1 : e.tech === 2 ? 1.05 : 1);
  if (img) {
    const drawW = (img.naturalWidth / img.naturalHeight) * drawH;
    ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
  } else {
    // Crisp stickman fallback if sprite not loaded yet
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#111111";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -drawH + 12, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -drawH + 22);
    ctx.lineTo(0, -16);
    ctx.moveTo(0, -16);
    ctx.lineTo(-9, 0);
    ctx.moveTo(0, -16);
    ctx.lineTo(9, 0);
    ctx.stroke();
  }
  ctx.restore();

  // Compact HP Bar + Hero Crown / Tech Stars
  const barW = e.kind === "hero" ? 48 : 32;
  const barH = e.kind === "hero" ? 6 : 4;
  const bx = e.x - barW * 0.5;
  const by = e.y - drawH - bob - 11;
  const hpRatio = Math.max(0, e.hp / Math.max(1, e.maxHp));

  if (hpRatio < 0.999 || e.kind === "hero") {
    ctx.save();
    ctx.fillStyle = "#111111";
    ctx.fillRect(bx - 1.5, by - 1.5, barW + 3, barH + 3);
    ctx.fillStyle = "#2b1b1b";
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = e.side === playerSide ? "#22c55e" : "#ef4444";
    ctx.fillRect(bx, by, barW * hpRatio, barH);

    if (e.kind === "hero") {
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
