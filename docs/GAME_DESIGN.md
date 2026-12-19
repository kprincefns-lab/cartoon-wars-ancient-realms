# Cartoon Wars: Ancient Realms — Game Design & Technical Specification

## 1. Core Identity & Visual Pillar
- **Genre:** 2D Side-Scrolling Tug-of-War Castle Defense RTS + Controllable Hero Mode
- **Inspiration:** Faithful mechanics, pacing, and progression of *Cartoon Wars 2: Heroes*
- **Art Fusion:** Bold black-ink Cartoon Wars stickman/silhouette clarity fused with **Aztec (Mexica)** and **Ancient African (Kushite, Benin, Mali, Zulu)** warrior regalia, gold/jade/bronze trims, stepped sun pyramids, and Great Zimbabwe monolith citadels.
- **Target UX:** Mobile-first **Landscape** (`844×390` iPhone baseline) with responsive desktop support, 60 FPS fixed-timestep `<canvas>` simulation, touch-drag camera & minimap panning, and instant **2-Player Cross-Phone PvP via QR Code (WebRTC DataChannel via PeerJS)**.

---

## 2. Battlefield & Core Simulation Constants
- **World Dimensions:** `WORLD_WIDTH = 2600`, `GROUND_Y = 305`, `AIR_Y = 175` (in virtual canvas world coordinates; viewport dynamically scales height to fit screen cleanly with DPR crispness).
- **Castle Positions:**
  - Left Castle (Player 1 / Host): `x = 120` (front hit edge `x = 205`, unit spawn `x = 215`)
  - Right Castle (Player 2 / Guest or AI): `x = 2480` (front hit edge `x = 2395`, unit spawn `x = 2385`)
- **Fixed Timestep:** `DT = 1 / 60` s (`60 Hz`), clamped frame delta `<= 0.1s` to prevent spiral of death.
- **Ground vs. Air Lanes:**
  - `lane: 'ground' | 'air'`
  - `targetAir: boolean` (ground melee units have `targetAir: false`; ranged archers, gunners, wizards, and air units have `targetAir: true`).
  - Air units fly at `AIR_Y` with smooth sine hover and attack both air and ground threats within range.
- **Knockback & Combat Juice:**
  - Every hit triggers `hitFlash` (0.12s white flash), floating damage numbers, subtle knockback impulse (scaled by `1 - kbResist`), hit-spark particles, and procedural Web Audio SFX.
  - Units reaching enemy castle front edge deal siege attacks directly to castle HP.

---

## 3. Mana & Mana Booster Tower (Levels 1–6)
Mana regenerates continuously and funds unit deployment and active battle skills.

| Mana Lv | Max Mana | Regen / sec | Upgrade Cost |
|--------:|---------:|------------:|-------------:|
| 1 | 200 | 16 | — |
| 2 | 350 | 25 | 100 |
| 3 | 550 | 36 | 210 |
| 4 | 800 | 50 | 360 |
| 5 | 1150 | 68 | 560 |
| 6 (MAX) | 1600 | 92 | 850 |

- In **Castle vs. Castle**, players start at Lv. 1 with `80` mana.
- Tapping the **Mana Booster** button beside the castle upgrades mana tier immediately when `mana >= upgradeCost`.

---

## 4. Manual Castle Turret (Aimable Bow / Obsidian Ballista)
- Touch-and-drag on the battlefield (when not dragging the camera bar / or while dragging from the castle zone / or when Aim Mode is active) displays a dotted parabolic trajectory arc from the castle turret.
- Releasing fires an arrow/obsidian bolt (or multi-arrow spread at high Castle Bow levels) along the parabolic velocity vector.
- **Bow Energy / Cooldown:** Max `100` energy; each shot costs `28` energy; regenerates continuously based on Fire Rate level.
- **Upgrades (Lv. 1–15):**
  - `castleHpLv`: Castle Max HP = `1200 + (lv - 1) * 320`
  - `bowDamageLv`: Arrow Damage = `38 + (lv - 1) * 14` (pierces/splashes slightly at Lv. 6+)
  - `bowRangeLv`: Launch Velocity = `640 + (lv - 1) * 32` px/s (scales reach across the map)
  - `bowRateLv`: Energy Regen = `32 + (lv - 1) * 5.5` /sec (Lv. 8+ fires dual volley!)
- **Castle Visual Evolution:**
  - Tier 1 (`castleHpLv 1–3`): Wooden Palisade / Classic Timber Fort
  - Tier 2 (`castleHpLv 4–7`): Stone Fortress / Carved Monolith Bastion
  - Tier 3 (`castleHpLv 8+`): Gilded Aztec Sun-Pyramid / Great Zimbabwe Bronze Citadel

---

## 5. Unit Roster (12 Units × 3 Tech Tiers)
Every unit upgrades with **Gold (`Lv. 1–15`)** and evolves visually & mechanically at **Tech 2 (`Lv. 5`, costs Enhancement Stones)** and **Tech 3 (`Lv. 10`, costs Enhancement Stones)**.
Stat scaling per level:
- `HP(lv, tech) = baseHp * (1 + (lv - 1) * 0.16) * techMult`
- `ATK(lv, tech) = baseAtk * (1 + (lv - 1) * 0.15) * techMult`
- `techMult`: Tech 1 = `1.00`, Tech 2 = `1.28`, Tech 3 = `1.65`

| # | ID | Name (T1 → T2 → T3) | Role / Lane | Mana | CD (s) | Base HP | Base ATK | Range | Spd | Target Air | Special |
|---|----|---------------------|-------------|-----:|-------:|--------:|---------:|------:|----:|:----------:|---------|
| 1 | `swordsman` | Macuahuitl Blade → Obsidian Slasher → Sun-Jaguar Champion | Ground Melee | 35 | 1.2 | 120 | 22 | 38 | 74 | No | Fast spammer |
| 2 | `spearman` | Zulu Assegai → Impi Shield-Lancer → Royal Lion Phalanx | Ground Melee | 55 | 1.8 | 190 | 28 | 66 | 66 | No | Long melee poke + block |
| 3 | `archer` | Nubian Bowman → Kushite Deadeye → Golden Sun-Archer | Ground Ranged | 65 | 2.0 | 100 | 26 | 255 | 58 | Yes | Anti-air arrows |
| 4 | `shield_guard` | Benin Bronze Guard → Brass Juggernaut → Oba's Aegis | Ground Tank | 110 | 3.4 | 460 | 32 | 44 | 44 | No | High knockback resist |
| 5 | `assassin` | Shadow Jaguar → Tezcatlipoca Stalker → Eclipse Phantom | Ground Assassin | 95 | 2.6 | 150 | 54 | 42 | 122 | No | High speed + crit bursts |
| 6 | `gunner` | Obsidian Blaster → Solar Flintlock → Ashanti Cannon-Marksman | Ground Ranged | 135 | 3.2 | 165 | 44 | 270 | 56 | Yes | Rapid fire + piercing shots |
| 7 | `wizard` | Griot Storm-Caller → Timbuktu Arcanist → Thunder Sovereign | Ground Mage | 175 | 4.5 | 185 | 62 | 240 | 48 | Yes | AoE lightning splash (radius 80) |
| 8 | `golem` | Olmec Basalt Golem → Jade Monolith → Teotihuacan Colossus | Ground Siege | 260 | 6.5 | 980 | 95 | 58 | 30 | No | Massive HP, AoE ground slam |
| 9 | `angel` | Quetzal Sun-Wing → Feathered Seraph → Dawn Sky-Guardian | Air Support/Strike | 220 | 5.2 | 290 | 52 | 190 | 76 | Yes | Flies + heals nearby allies on pulse |
| 10 | `aircraft` | Mali Wind-Glider → Golden Sky-Hawk → Sun-Chariot Gunship | Air Striker | 290 | 6.2 | 420 | 78 | 240 | 88 | Yes | Air superiority rapid bolts |
| 11 | `drummer` | Talking-Drum Herald → War-Chant Griot → Ancestral Spirit Drummer | Ground Support | 120 | 4.0 | 210 | 18 | 150 | 54 | No | Aura: +25% speed & +18% ATK nearby |
| 12 | `bomber` | Sun-Pot Sapper → Cinder-Mask Runner → Solar Supernova | Ground AoE Burst | 145 | 3.8 | 130 | 165 | 46 | 106 | No | Detonates in 110px fiery AoE |

---

## 6. Playable Heroes & Hero Direct-Control Mode
Players choose 1 Hero to bring into **Castle vs. Castle** (summonable for 0 mana on cooldown, toggleable Direct Control or Auto-AI) OR battle directly in **Hero Duel / Raid Mode** (controllable hero vs. waves / enemy hero).

### 5 Playable Heroes:
1. **Captain J Classic** (`classic_hero`) — Iconic white Cartoon Wars stickman hero with crimson scarf & twin-slash blade. Balanced stats. Skill: *Ink Whirlwind* (360° rapid cleave).
2. **Tonatiuh Jaguar-Blade** (`aztec_jaguar`) — Aztec Eagle/Jaguar warrior with obsidian macuahuitl & jade plumes. High speed & burst. Skill: *Sun-Fang Leap* (dash-slash + burn).
3. **Shaka Lion-Spear** (`zulu_lion`) — Ancient African royal spearman with cowhide shield & golden lion mantle. High HP & defense. Skill: *Impi Shockwave* (knockback spear thrust + shield buff).
4. **Amina Obsidian-Gunner** (`obsidian_gunner`) — Warrior-queen marksman with gilded solar carbine. Ranged anti-air hero. Skill: *Solar Barrage* (5-shot fan volley).
5. **Mansa Storm-Sage** (`mali_sage`) — Golden Timbuktu mystic with lightning staff. High skill power & AoE. Skill: *Sky-Split Bolt* (chain lightning strike).

### Hero Stat Allocation:
- Heroes gain XP / Level Up with Gold (`Lv. 1–20`), granting **+3 Stat Points per level** allocatable into:
  - **HP** (+45 max HP / pt)
  - **Attack** (+7 base ATK / pt)
  - **Defense** (+3% damage reduction / pt, capped at 55%)
  - **Speed** (+4 move speed / pt)
  - **Skill Power** (+10% active hero skill damage / pt)

---

## 7. Active Battle Skills (Hotbar — Equip up to 3)
1. **Solar Meteor** (`solar_meteor`) — Cost: 120 Mana, CD: 18s. Calls a blazing Aztec sun-stone onto the densest enemy cluster for heavy AoE damage + stun.
2. **Griot Thunderstorm** (`thunderstorm`) — Cost: 110 Mana, CD: 16s. Strikes up to 5 enemies across ground & air with chain lightning.
3. **Gold-to-Mana Surge** (`mana_surge`) — Cost: 0 Mana, CD: 22s. Instantly injects `+180` Mana (scales with Mana Lv).
4. **War Drum Haste** (`war_drums`) — Cost: 90 Mana, CD: 20s. Boosts all allied units' movement & attack speed by +45% for 7 seconds.
5. **Stone-Mason Repair** (`castle_repair`) — Cost: 130 Mana, CD: 24s. Restores 18% of your Castle's Max HP and grants a brief damage shield.

---

## 8. Arenas (Selectable in Single-Player & 2P Lobby)
1. **Classic Cartoon Plains** (`classic`) — Crisp sketchbook paper sky, rolling green ink-outlined hills, nostalgic Cartoon Wars vibe.
2. **Tenochtitlan Sun-Steppe** (`aztec`) — Stepped Aztec pyramids, marigold banners, golden volcanic twilight, obsidian monoliths.
3. **Great Zimbabwe & Timbuktu Citadel** (`african`) — Sweeping dry-stone fortress walls, golden acacia savanna sunset, warm bronze skies.

---

## 9. Progression, Economy & Persistence
- Stored in `localStorage` under `cw_ancient_realms_save_v1` with **Base64 Export / Import Save Code** modal.
- **Campaign Mode (10 Stages):** Escalating enemy armies across all 3 realms, culminating in Boss Castle sieges. First-clear bonus awards extra **Enhancement Stones**.
- **Hero Raid Mode:** Fast-paced direct-control hero skirmish against enemy hero + reinforcements for Gold & Stones.
- **2P PvP Rewards:** Both players earn Gold (winner gets bonus + Enhancement Stones) after finishing a 2P match.

---

## 10. 2-Player Cross-Phone QR WebRTC Protocol (`peerjs`)
- **Peer ID Format:** `cwar-<6-CHAR-UPPERCASE-CODE>` (using unambiguous alphabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`).
- **QR Code URL:** `${window.location.origin}/?join=${roomCode}`
- **Authoritative Model:** Host (`side: 'left'`) runs the 60 FPS simulation; Guest (`side: 'right'`) receives 25 Hz compact snapshots and smoothly interpolates entity positions while playing local predicted SFX/visual feedback.

### WebRTC Message Schema (JSON over reliable/ordered DataChannel)
```ts
// Guest -> Host
type ClientMessage =
  | { type: 'HELLO'; name: string; loadout: PlayerLoadout }
  | { type: 'READY'; ready: boolean; loadout: PlayerLoadout }
  | { type: 'CMD_SPAWN'; unitId: UnitId }
  | { type: 'CMD_UPGRADE_MANA' }
  | { type: 'CMD_FIRE_BOW'; angle: number; power: number }
  | { type: 'CMD_CAST_SKILL'; skillId: SkillId }
  | { type: 'CMD_SUMMON_HERO' }
  | { type: 'CMD_HERO_INPUT'; moveDir: -1 | 0 | 1; attack: boolean; skill: boolean; autoMode: boolean }
  | { type: 'CMD_REMATCH' }
  | { type: 'PING'; t: number };

// Host -> Guest
type HostMessage =
  | { type: 'LOBBY_STATE'; roomCode: string; arena: ArenaId; fairness: 'balanced' | 'unlocked'; mode: 'castle' | 'hero_duel'; hostName: string; hostLoadout: PlayerLoadout; guestName?: string; guestReady: boolean }
  | { type: 'MATCH_START'; arena: ArenaId; fairness: 'balanced' | 'unlocked'; mode: 'castle' | 'hero_duel'; hostLoadout: PlayerLoadout; guestLoadout: PlayerLoadout; seed: number }
  | { type: 'STATE_SNAPSHOT'; snap: CompactBattleSnapshot }
  | { type: 'MATCH_OVER'; winner: 'left' | 'right'; stats: MatchSummaryStats }
  | { type: 'REMATCH_START' }
  | { type: 'PONG'; t: number };
```

### Fairness Toggle
- **Balanced Mode (Default):** Normalizes both players' castle levels to Lv. 4, unit levels to Lv. 5 (Tech 2), and heroes to Lv. 5 with balanced stats, while keeping each player's chosen deck, hero, and active skills!
- **Bring-Your-Army Mode:** Uses each player's actual persistent upgrades, Tech-3 evolutions, and allocated Hero stats.
