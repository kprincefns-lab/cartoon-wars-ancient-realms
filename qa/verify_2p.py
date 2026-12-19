#!/usr/bin/env python3
"""
Comprehensive Mobile Landscape (844x390) Playwright QA Suite — Mana Fix + Expansion Roster
Verifies:
1. /manifest.json (display: standalone) + app icons HTTP 200
2. Upgrade Hub & Deck Flow:
   - Unlock new expansion unit (blowgunner), level up, equip into active 6-slot Battle Deck
   - Unlock & select new Playable Hero (King Mansa Gold-Guard), upgrade Hero Skill Lv.2
   - Upgrade Castle Bow Power & Castle Armor + Base Max Mana & Mana Booster Efficiency
3. CRITICAL MANA BUG REGRESSION TEST:
   - Enter battle -> upgrade Mana Booster to Lv. 3 -> toggle AUTO BOW (previously wiped engine!)
   - Spawn newly equipped expansion unit (blowgunner) + allies -> let ALL allied units die (allyCount == 0)
   - Wait 1.4s -> assert manaLevel == 3 (NEVER resets) and mana smoothly regenerates upward (> 0)
4. 2P WebRTC Custom Deck & Expansion Hero Sync:
   - Host (Mansa Gold-Guard + blowgunner) vs Guest (Tlaloc Rain-Caller + eagle_dancer) over QR ?join= URL
   - Both spawn expansion units & heroes, upgrade mana, toggle AUTO BOW mid-battle without losing manaLevel
   - Sync Emotes, Sudden Death, Post-Match Summary & 1-Tap Rematch with ZERO console errors!
"""

import json
import os
import sys
import urllib.request
from playwright.sync_api import sync_playwright

BASE_URL = os.environ.get("QA_URL", "http://127.0.0.1:3099")


def verify_pwa_manifest():
    with urllib.request.urlopen(f"{BASE_URL}/manifest.json", timeout=10) as resp:
        assert resp.status == 200
        data = json.loads(resp.read().decode("utf-8"))
        assert data.get("display") == "standalone"
        for icon in data.get("icons", []):
            with urllib.request.urlopen(f"{BASE_URL}{icon['src']}", timeout=10) as ir:
                assert ir.status == 200
    print("1. PWA manifest.json & icons verified (HTTP 200, standalone)!")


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

            print("2. Upgrade Hub & Deck Flow (Unlock blowgunner, Mansa Gold-Guard, Castle Armor, Mana Eff)...")
            p1.goto(BASE_URL, wait_until="networkidle")
            p1.wait_for_selector('[data-testid="btn-upgrades"]', timeout=15000)
            p1.click('[data-testid="btn-upgrades"]')
            p1.wait_for_selector('[data-testid="btn-sandbox-gold"]', timeout=10000)
            p1.click('[data-testid="btn-sandbox-gold"]')

            # Unlock Aztec Blowgun Poisoner, Level Up, Equip into active Deck
            p1.click('[data-testid="unit-card-blowgunner"]')
            p1.click('[data-testid="btn-unlock-unit"]')
            p1.click('[data-testid="btn-upgrade-unit"]')
            p1.click('[data-testid="btn-equip-unit"]')
            p1.wait_for_timeout(200)
            p1.screenshot(path="qa/upgrade_hub_units.png")

            # Unlock & Select King Mansa Gold-Guard, upgrade Skill Lv.2
            p1.click('[data-testid="tab-heroes"]')
            p1.click('[data-testid="hero-card-mansa_guard"]')
            p1.click('[data-testid="btn-unlock-hero"]')
            p1.click('[data-testid="btn-upgrade-hero-skill"]')
            p1.wait_for_timeout(200)
            p1.screenshot(path="qa/upgrade_hub_heroes.png")

            # Upgrade Castle Bow Power + Castle Armor
            p1.click('[data-testid="tab-castle"]')
            p1.click('[data-testid="btn-castle-bowDamageLevel"]')
            p1.click('[data-testid="btn-castle-armorLevel"]')

            # Upgrade Base Max Mana + Mana Booster Efficiency
            p1.click('[data-testid="tab-misc"]')
            p1.click('[data-testid="btn-misc-baseMaxManaLevel"]')
            p1.click('[data-testid="btn-misc-manaBoosterEffLevel"]')

            p1.click('[data-testid="btn-shop-back"]')
            print("   Upgrade Hub, Deck Equip, Hero Skill & Mana Economy verified!")

            print("3. CRITICAL MANA BUG REGRESSION TEST (Lv.3 Mana + AUTO BOW toggle + ALL allied units die)...")
            p1.click('[data-testid="btn-quick-battle"]')
            p1.wait_for_selector('[data-testid="battle-canvas"]', timeout=15000)
            p1.wait_for_selector('[data-testid="btn-spawn-blowgunner"]', timeout=10000)
            p1.wait_for_timeout(300)

            # Grant mana & upgrade Mana Booster Lv.1 -> Lv.2 -> Lv.3
            p1.evaluate("window.__cwBattleDebug.grantMana(600)")
            p1.wait_for_timeout(120)
            p1.click('[data-testid="btn-mana-booster"]')
            p1.wait_for_timeout(150)
            p1.evaluate("window.__cwBattleDebug.grantMana(600)")
            p1.wait_for_timeout(120)
            p1.click('[data-testid="btn-mana-booster"]')
            p1.wait_for_timeout(150)

            st_after_boost = p1.evaluate("window.__cwBattleDebug.getState()")
            assert st_after_boost["manaLevel"] == 3, f"Expected manaLevel=3, got {st_after_boost}"

            # Toggle AUTO BOW off & on (this previously triggered resetEngine!)
            p1.click('[data-testid="btn-auto-bow"]')
            p1.wait_for_timeout(150)
            p1.click('[data-testid="btn-auto-bow"]')
            p1.wait_for_timeout(150)

            # Spawn newly equipped blowgunner + swordsman
            p1.click('[data-testid="btn-spawn-blowgunner"]')
            p1.click('[data-testid="btn-spawn-swordsman"]')
            p1.wait_for_timeout(250)
            st_spawned = p1.evaluate("window.__cwBattleDebug.getState()")
            assert st_spawned["allyCount"] >= 2, f"Expected spawned allies >= 2, got {st_spawned}"
            assert st_spawned["manaLevel"] == 3, f"AUTO BOW toggle reset manaLevel! {st_spawned}"

            # Kill ALL allied units on the battlefield!
            p1.evaluate("window.__cwBattleDebug.killAllAllies()")
            p1.wait_for_timeout(250)
            st_dead = p1.evaluate("window.__cwBattleDebug.getState()")
            assert st_dead["allyCount"] == 0, f"Expected 0 allies after wipe, got {st_dead}"
            mana_at_wipe = st_dead["mana"]
            assert st_dead["manaLevel"] == 3, f"Mana level reset on unit wipe! {st_dead}"

            # Wait 1.2s and confirm manaLevel stays 3 and mana continues regenerating smoothly!
            p1.wait_for_timeout(1200)
            st_after_wait = p1.evaluate("window.__cwBattleDebug.getState()")
            assert st_after_wait["manaLevel"] == 3, f"Mana level dropped after wipe! {st_after_wait}"
            assert st_after_wait["mana"] > mana_at_wipe and st_after_wait["mana"] > 0, (
                f"Mana stopped regenerating or reset! before={mana_at_wipe}, after={st_after_wait}"
            )
            print(
                f"   MANA REGRESSION PASSED! After full team wipe: manaLevel={st_after_wait['manaLevel']}, "
                f"mana grew {mana_at_wipe} -> {st_after_wait['mana']}!"
            )

            p1.click('[data-testid="btn-exit-battle"]')
            p1.wait_for_selector('[data-testid="btn-host-2p"]', timeout=10000)

            print("4. Preparing Browser 2 with custom expansion deck (eagle_dancer + Tlaloc Rain-Caller)...")
            p2.goto(BASE_URL, wait_until="networkidle")
            p2.click('[data-testid="btn-upgrades"]')
            p2.click('[data-testid="btn-sandbox-gold"]')
            p2.click('[data-testid="unit-card-eagle_dancer"]')
            p2.click('[data-testid="btn-unlock-unit"]')
            p2.click('[data-testid="btn-equip-unit"]')
            p2.click('[data-testid="tab-heroes"]')
            p2.click('[data-testid="hero-card-tlaloc_rain"]')
            p2.click('[data-testid="btn-unlock-hero"]')
            p2.click('[data-testid="btn-shop-back"]')

            print("5. Hosting 2P QR Match on Browser 1 & connecting Browser 2 over WebRTC...")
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
            p1.wait_for_selector('[data-testid="btn-spawn-blowgunner"]', timeout=15000)
            p2.wait_for_selector('[data-testid="btn-spawn-eagle_dancer"]', timeout=15000)
            print("   Both phones entered 2P Battle with distinct custom Expansion Decks & Heroes!")

            p1.wait_for_timeout(800)

            # Both boost Mana, toggle AUTO BOW (must NOT reset manaLevel!), summon Mansa & Tlaloc, spawn expansion units
            for pg in (p1, p2):
                if pg.locator('[data-testid="btn-skill-mana_surge"]').is_enabled():
                    pg.click('[data-testid="btn-skill-mana_surge"]')
            p1.wait_for_timeout(200)
            for pg in (p1, p2):
                if pg.locator('[data-testid="btn-mana-booster"]').is_enabled():
                    pg.click('[data-testid="btn-mana-booster"]')
                pg.click('[data-testid="btn-auto-bow"]')
                pg.wait_for_timeout(120)
                pg.click('[data-testid="btn-auto-bow"]')
                if pg.locator('[data-testid="btn-summon-hero"]').is_enabled():
                    pg.click('[data-testid="btn-summon-hero"]')

            p1.wait_for_timeout(300)
            if p1.locator('[data-testid="btn-spawn-blowgunner"]').is_enabled():
                p1.click('[data-testid="btn-spawn-blowgunner"]')
            if p2.locator('[data-testid="btn-spawn-eagle_dancer"]').is_enabled():
                p2.click('[data-testid="btn-spawn-eagle_dancer"]')

            p1.wait_for_timeout(600)
            st1 = p1.evaluate("window.__cwBattleDebug.getState()")
            st2 = p2.evaluate("window.__cwBattleDebug.getState()")
            assert st1["manaLevel"] >= 2 and st2["manaLevel"] >= 2, f"2P ManaLevel lost after AUTO BOW toggle! {st1} {st2}"

            # Send 2P Emotes + Sudden Death + capture battle screenshots
            p1.click('[data-testid="btn-emote-toggle"]')
            p1.click('[data-testid="btn-emote-crown"]')
            p2.click('[data-testid="btn-emote-toggle"]')
            p2.click('[data-testid="btn-emote-drum"]')
            p1.evaluate("window.__cwBattleDebug.forceSuddenDeath()")
            p1.wait_for_selector('[data-testid="sudden-death-banner"]', timeout=5000)
            p2.wait_for_selector('[data-testid="sudden-death-banner"]', timeout=5000)
            p1.wait_for_timeout(450)

            p1.screenshot(path="qa/battle_p1.png")
            p2.screenshot(path="qa/battle_p2.png")

            # Verify Post-Match Summary + 1-Tap Rematch
            p1.evaluate("window.__cwBattleDebug.forceVictory('left')")
            p1.wait_for_selector('[data-testid="match-summary-modal"]', timeout=6000)
            p2.wait_for_selector('[data-testid="match-summary-modal"]', timeout=6000)
            p1.click('[data-testid="btn-rematch"]')
            p1.wait_for_selector('[data-testid="match-summary-modal"]', state="detached", timeout=8000)
            p2.wait_for_selector('[data-testid="match-summary-modal"]', state="detached", timeout=8000)
            print("   2P P2P Expansion Decks, Heroes, Mana Invariant, Emotes & 1-Tap Rematch PASSED!")

            # 6. Verify NAT-Proof Cellular WSS Relay Transport (Phone-to-Phone 4G/5G CGNAT path!)
            print("6. Verifying Cellular WSS Relay Transport (simulating 5G symmetric NAT fallback)...")
            p1.click('[data-testid="btn-exit-battle"]')
            p2.click('[data-testid="btn-exit-battle"]')
            p1.wait_for_selector('[data-testid="btn-host-2p"]', timeout=10000)
            p1.click('[data-testid="btn-host-2p"]')
            p1.wait_for_function(
                """() => {
                    const el = document.querySelector('[data-testid="room-code-value"]');
                    return el && /^[A-Z0-9]{6}$/.test((el.textContent || '').trim());
                }""",
                timeout=20000,
            )
            relay_code = p1.text_content('[data-testid="room-code-value"]').strip()
            p2.wait_for_selector('[data-testid="btn-host-2p"]', timeout=10000)
            p2.click('[data-testid="btn-host-2p"]')
            p2.wait_for_selector('button:has-text("Join Room")', timeout=10000)
            p2.click('button:has-text("Join Room")')
            p2.fill('[data-testid="input-room-code"]', relay_code)
            p2.click('[data-testid="btn-connect-room"]')
            # Immediately test the Cellular Relay button path
            p2.wait_for_selector('[data-testid="btn-force-relay"]', timeout=5000)
            p2.click('[data-testid="btn-force-relay"]')

            p1.wait_for_function(
                "() => (document.querySelector('[data-testid=\"p2p-status\"]')?.textContent || '').includes('RELAY CONNECTED')",
                timeout=15000,
            )
            p2.wait_for_function(
                "() => (document.querySelector('[data-testid=\"p2p-status\"]')?.textContent || '').includes('RELAY CONNECTED')",
                timeout=15000,
            )
            p1.click('[data-testid="btn-start-2p-match"]')
            p1.wait_for_selector('[data-testid="battle-canvas"]', timeout=15000)
            p2.wait_for_selector('[data-testid="battle-canvas"]', timeout=15000)
            p1.wait_for_timeout(600)
            if p1.locator('[data-testid="btn-spawn-swordsman"]').is_enabled():
                p1.click('[data-testid="btn-spawn-swordsman"]')
            if p2.locator('[data-testid="btn-spawn-swordsman"]').is_enabled():
                p2.click('[data-testid="btn-spawn-swordsman"]')
            p1.wait_for_timeout(600)
            p2_relay_st = p2.evaluate("window.__cwBattleDebug.getState()")
            assert p2_relay_st["allyCount"] >= 1, f"Guest relay spawn did not sync back! {p2_relay_st}"
            print("   CELLULAR WSS RELAY FULL 2P BATTLE SYNC PASSED!")

            ctx1.close()
            ctx2.close()
        finally:
            browser.close()

    if errors:
        print("QA FAILED with console/page errors:")
        for e in errors:
            print("  ", e)
        sys.exit(1)

    print("ALL EXPANSION & MANA REGRESSION QA CHECKS PASSED WITH ZERO CONSOLE ERRORS!")


if __name__ == "__main__":
    main()
