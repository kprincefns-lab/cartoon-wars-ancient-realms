# Cartoon Wars: Ancient Realms — 2P QR Castle Defense

A mobile-first **2D Tug-of-War Castle Defense RTS** faithfully inspired by **Cartoon Wars 2: Heroes**, upgraded with **instant 2-Player Cross-Phone PvP via QR Code (WebRTC)** and a bold art fusion blending classic black-ink stickman clarity with **Aztec (Mexica)** and **Ancient African (Kushite, Benin, Mali, Zulu)** warriors, castles, and mythology.

## Key Features
- **Faithful Cartoon Wars 2 Gameplay:**
  - 60 FPS fixed-timestep `<canvas>` tug-of-war battle engine with crisp DPR Retina scaling, touch-drag camera panning, pinch/button zoom, and interactive minimap jump.
  - **Mana Booster Tower (Lv. 1–6):** Spend mana mid-battle to permanently expand Max Mana and Mana Regen.
  - **Manual Aimable Castle Turret:** Drag near your castle (or toggle Aim Mode) to preview a parabolic trajectory arc and loose arrows/obsidian bolts, or tap **Volley** for rapid thumb fire.
  - **Ground & Air Combat Lanes:** Melee ground units clash on the battlefield floor while anti-air archers, gunners, wizards, and flying Quetzal/Mali aircraft duel in the skies.
  - **5 Playable Heroes + Direct Control:** Summon *Captain J Classic*, *Tonatiuh Jaguar-Blade*, *Shaka Lion-Spear*, *Amina Solar-Gunner*, or *Mansa Storm-Sage*—toggle Auto-AI or Direct Control with D-pad, attack, and active Hero skills, or play dedicated **Hero Raid / Hero Duel** mode.
  - **Meta-Progression & 3-Tier Tech Evolution:** Earn Gold & Enhancement Stones across 10 Campaign stages, Hero Raid, and PvP; upgrade 12 units (Lv. 1–15), evolve at Tech 2 & Tech 3, evolve Castle architecture (Wooden Palisade → Stone Bastion → Gilded Sun-Pyramid Citadel), and distribute Hero stat points. Saved in `localStorage` with Base64 Export/Import codes.
- **Instant 2-Player Cross-Phone PvP via QR Code (Zero-Server Vercel Ready):**
  - Powered by **WebRTC DataChannels (`peerjs`)** — requires no custom backend or paid WebSocket server.
  - **Balanced Mode (Default):** Equalizes both players to Lv. 5 Tech-2 footing so anyone scanning the QR code for the first time can jump into a fair, competitive match immediately.
  - **Bring-Your-Army Mode:** Clash using your actual upgraded armies, heroes, and Tech-3 evolutions.

## How to Play 2-Player via QR Code
1. **Player 1 (Host):** Open the game on Phone 1 (landscape mode) and tap **2-Player QR PvP**. A 6-character Room Code and scannable **QR Code** appear immediately.
2. **Player 2 (Guest):** Scan the QR code with Phone 2's camera (or copy/open the `/?join=XXXXXX` link). Phone 2 automatically joins the lobby and connects via WebRTC.
3. **Host** chooses **Arena** (*Classic Cartoon Plains*, *Tenochtitlan Sun-Steppe*, or *Great Zimbabwe Citadel*), **Battle Mode** (*Castle War* or *Hero Duel*), and **Fairness** (*Balanced* or *Bring-Your-Army*), then taps **Start 2-Player Battle**.

## Local Development
```bash
npm install
npm run dev
```
Open `http://localhost:3000` in your browser (resize to mobile landscape `844×390` or open on two phones on your network).

### Regenerating Processed Sprites
```bash
python scripts/process_sprites.py
```

## 1-Click Vercel Deployment
This project uses standard Next.js App Router + client-side WebRTC (`peerjs`), so it deploys to **Vercel** with zero backend configuration:

1. Push this repository to GitHub.
2. Import the repository at [vercel.com/new](https://vercel.com/new).
3. Keep default Next.js build settings (`npm run build`) and click **Deploy**.
4. Open your live `https://<your-app>.vercel.app` URL on two phones and scan the QR code to battle!
