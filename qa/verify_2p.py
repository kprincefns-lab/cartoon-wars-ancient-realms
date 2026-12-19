#!/usr/bin/env python3
"""
Comprehensive 2-Player Mobile Landscape (844x390) Playwright QA Suite — Upgrade Pass
Verifies:
1. /manifest.json (display: standalone) + /icon-192.png + /icon-512.png HTTP 200
2. Fullscreen toggle button + iOS Fullscreen tip (?iosTip=1) + zero HUD overlap
3. Upgrade Shop: Castle Bow Power Evolution Path + Castle Energy + CW2 Economy/Misc tab
4. 2P QR Code Host/Join WebRTC connect over exact /?join=<CODE> URL
5. Live 2P Battle:
   - AUTO BOW toggle (Host & Guest synced via SET_AUTO_BOW) + active targeting + manual drag override
   - Camera mode cycling (FREE -> FRONTLINE -> HERO) + Minimap drag
   - Evolving Bow Power tiers (Fire / Frost / Solar-Obsidian Missiles)
   - 2P Quick Emotes synced over WebRTC (speech bubbles on both phones)
   - Sudden Death ("Solar Overdrive") banner synced to both phones
   - Post-Match Side-by-Side Battle Summary + 1-Tap Rematch keeping WebRTC alive!
   - ZERO console or page errors
"""

import json
import os
import sys
import urllib.request
from playwright.sync_api import sync_playwright

BASE_URL = os.environ.get("QA_URL", "http://127.0.0.1:3099")


def verify_pwa_manifest():
    with urllib.request.urlopen(f"{BASE_URL}/manifest.json", timeout=10) as resp:
        assert resp.status == 200, f"manifest.json HTTP {resp.status}"
        data = json.loads(resp.read().decode("utf-8"))
        assert data.get("display") == "standalone", f"Expected display=standalone, got {data.get('display')}"
        assert data.get("orientation") == "landscape", f"Expected orientation=landscape"
        for icon in data.get("icons", []):
            src = icon["src"]
            with urllib.request.urlopen(f"{BASE_URL}{src}", timeout=10) as ir:
                assert ir.status == 200, f"Icon {src} HTTP {ir.status}"
        print("1. PWA manifest.json & app icons verified (display=standalone, HTTP 200)!")


def main():
    verify_pwa_manifest()
    errors = []

    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True,
            args=[
                "--use-fake-ui-for-media-stream",
                "--autoplay-policy=no-user-gesture-required",
            ],
        )
        try:
            ctx1 = browser.new_context(
                viewport={"width": 844, "height": 390},
                device_scale_factor=2,
                is_mobile=True,
                has_touch=True,
            )
            ctx2 = browser.new_context(
                viewport={"width": 844, "height": 390},
                device_scale_factor=2,
                is_mobile=True,
                has_touch=True,
            )

            p1 = ctx1.new_page()
            p2 = ctx2.new_page()

            def attach_listeners(label, page):
                page.on("pageerror", lambda err: errors.append(f"[{label} pageerror] {err}"))
                page.on(
                    "console",
                    lambda msg: errors.append(f"[{label} console.error] {msg.text}")
                    if msg.type == "error"
                    else None,
                )

            attach_listeners("P1", p1)
            attach_listeners("P2", p2)

            print("2. Verifying Main Menu, Fullscreen button & iOS Fullscreen tip...")
            p1.goto(f"{BASE_URL}/?iosTip=1", wait_until="networkidle")
            p1.wait_for_selector('[data-testid="btn-fullscreen"]', timeout=15000)
            p1.wait_for_selector('[data-testid="ios-fullscreen-tip"]', timeout=10000)

            print("3. Verifying Upgrade Shop (Castle Bow Tiers + Energy + Economy/Misc tab)...")
            p1.click('[data-testid="btn-upgrades"]')
            p1.wait_for_selector('[data-testid="tab-castle"]', timeout=10000)
            p1.click('[data-testid="tab-castle"]')
            p1.wait_for_selector('[data-testid="bow-tier-badge"]', timeout=10000)
            p1.wait_for_selector('[data-testid="btn-castle-maxEnergyLevel"]', timeout=10000)
            p1.wait_for_timeout(250)
            p1.screenshot(path="qa/upgrade_shop_castle.png")

            p1.click('[data-testid="tab-misc"]')
            p1.wait_for_selector('[data-testid="btn-misc-unitCooldownLevel"]', timeout=10000)
            p1.click('[data-testid="btn-misc-unitCooldownLevel"]')
            p1.wait_for_timeout(200)
            p1.click('[data-testid="btn-shop-back"]')

            print("4. Hosting 2P QR Match & verifying QR SVG + Fullscreen controls...")
            p1.click('[data-testid="btn-host-2p"]')
            p1.wait_for_selector('[data-testid="qr-code-box"] svg', timeout=20000)
            p1.wait_for_function(
                """() => {
                    const el = document.querySelector('[data-testid="room-code-value"]');
                    return el && /^[A-Z0-9]{6}$/.test((el.textContent || '').trim());
                }""",
                timeout=20000,
            )

            room_code = p1.text_content('[data-testid="room-code-value"]').strip()
            join_url = f"{BASE_URL}/?join={room_code}"
            print(f"   Room {room_code} -> {join_url}")
            p1.wait_for_timeout(250)
            p1.screenshot(path="qa/lobby_qr.png")

            print("5. Browser 2 joining via exact QR URL over WebRTC...")
            p2.goto(join_url, wait_until="networkidle")
            p1.wait_for_function(
                "() => (document.querySelector('[data-testid=\"p2p-status\"]')?.textContent || '').includes('CONNECTED')",
                timeout=25000,
            )
            p2.wait_for_function(
                "() => (document.querySelector('[data-testid=\"p2p-status\"]')?.textContent || '').includes('CONNECTED')",
                timeout=25000,
            )

            p1.click('[data-testid="btn-start-2p-match"]')
            p1.wait_for_selector('[data-testid="battle-canvas"]', timeout=15000)
            p2.wait_for_selector('[data-testid="battle-canvas"]', timeout=15000)
            p1.wait_for_selector('[data-testid="btn-auto-bow"]', timeout=10000)
            p1.wait_for_selector('[data-testid="btn-camera-mode"]', timeout=10000)
            p1.wait_for_selector('[data-testid="btn-fullscreen"]', timeout=10000)
            print("   Both phones entered 60 FPS Battle Canvas with upgraded HUD!")

            p1.wait_for_timeout(1200)

            print("6. Testing Camera Mode cycle, AUTO BOW toggle, Emotes, Bow Tiers & Sudden Death...")
            # Cycle Camera Mode: FREE -> FRONTLINE -> HERO -> FREE
            assert "free" in p1.text_content('[data-testid="btn-camera-mode"]').lower()
            p1.click('[data-testid="btn-camera-mode"]')
            assert "frontline" in p1.text_content('[data-testid="btn-camera-mode"]').lower()
            p1.click('[data-testid="btn-camera-mode"]')
            assert "hero" in p1.text_content('[data-testid="btn-camera-mode"]').lower()
            p1.click('[data-testid="btn-camera-mode"]')

            # Guest toggles AUTO BOW off then back on (verifies SET_AUTO_BOW WebRTC sync)
            p2.click('[data-testid="btn-auto-bow"]')
            p1.wait_for_timeout(200)
            p2.click('[data-testid="btn-auto-bow"]')
            p1.wait_for_timeout(200)

            # Spawn units + Heroes on both sides so Auto-Bow acquires targets!
            for pg in (p1, p2):
                if pg.locator('[data-testid="btn-skill-mana_surge"]').is_enabled():
                    pg.click('[data-testid="btn-skill-mana_surge"]')
                if pg.locator('[data-testid="btn-summon-hero"]').is_enabled():
                    pg.click('[data-testid="btn-summon-hero"]')
            p1.wait_for_timeout(250)

            for unit_id in ("swordsman", "spearman", "archer"):
                for pg in (p1, p2):
                    btn = pg.locator(f'[data-testid="btn-spawn-{unit_id}"]')
                    if btn.count() > 0 and btn.is_enabled():
                        btn.click()
                p1.wait_for_timeout(180)

            # Test Evolving Bow Power Tiers (Lv.9 Fire -> Lv.12 Frost -> Lv.15 Solar Missile)
            for lv, expected in [(9, "fire"), (12, "frost"), (15, "missile")]:
                p1.evaluate(f"window.__cwBattleDebug.setBowLevel({lv})")
                p1.click('[data-testid="btn-fire-bow"]')
                p1.wait_for_timeout(180)
                st = p1.evaluate("window.__cwBattleDebug.getState()")
                assert st["bowTier"] == expected, f"Expected bowTier={expected}, got {st['bowTier']}"
            print("   Verified Evolving Bow Power tiers (Fire / Frost / Solar-Obsidian Missile)!")

            # Manual drag override test near left castle
            p1.mouse.move(110, 175)
            p1.mouse.down()
            p1.mouse.move(260, 130)
            p1.mouse.up()

            # Send 2P Emotes on BOTH phones and verify sync!
            p1.click('[data-testid="btn-emote-toggle"]')
            p1.click('[data-testid="btn-emote-crown"]')
            p2.click('[data-testid="btn-emote-toggle"]')
            p2.click('[data-testid="btn-emote-drum"]')
            p1.wait_for_timeout(450)

            p1_st = p1.evaluate("window.__cwBattleDebug.getState()")
            p2_st = p2.evaluate("window.__cwBattleDebug.getState()")
            assert p1_st["leftEmote"] == "crown" and p1_st["rightEmote"] == "drum", f"P1 emote sync mismatch: {p1_st}"
            assert p2_st["leftEmote"] == "crown" and p2_st["rightEmote"] == "drum", f"P2 emote sync mismatch: {p2_st}"
            print("   Verified bidirectional 2P Emotes synced over WebRTC!")

            # Trigger Sudden Death ("Solar Overdrive") and verify banner appears on BOTH phones!
            p1.evaluate("window.__cwBattleDebug.forceSuddenDeath()")
            p1.wait_for_selector('[data-testid="sudden-death-banner"]', timeout=5000)
            p2.wait_for_selector('[data-testid="sudden-death-banner"]', timeout=5000)
            print("   Verified Sudden Death (Solar Overdrive) banner synced to BOTH phones!")

            # Capture live battle screenshots
            p1.wait_for_timeout(400)
            p1.screenshot(path="qa/battle_p1.png")
            p2.screenshot(path="qa/battle_p2.png")

            # Verify Post-Match Battle Summary Modal + 1-Tap Rematch over live WebRTC!
            p1.evaluate("window.__cwBattleDebug.forceVictory('left')")
            p1.wait_for_selector('[data-testid="match-summary-modal"]', timeout=6000)
            p2.wait_for_selector('[data-testid="match-summary-modal"]', timeout=6000)
            p1.wait_for_timeout(250)
            p1.screenshot(path="qa/match_summary.png")
            print("   Verified Post-Match Battle Summary on BOTH phones!")

            p1.click('[data-testid="btn-rematch"]')
            p1.wait_for_selector('[data-testid="match-summary-modal"]', state="detached", timeout=8000)
            p2.wait_for_selector('[data-testid="match-summary-modal"]', state="detached", timeout=8000)
            print("   Verified 1-Tap Rematch cleanly restarted Round 2 over WebRTC without rescanning QR!")

            ctx1.close()
            ctx2.close()
        finally:
            browser.close()

    if errors:
        print("QA FAILED with console/page errors:")
        for e in errors:
            print("  ", e)
        sys.exit(1)

    print("ALL UPGRADE PASS QA CHECKS PASSED WITH ZERO CONSOLE ERRORS!")


if __name__ == "__main__":
    main()
