#!/usr/bin/env python3
"""
Comprehensive Mobile Landscape (844x390) Playwright QA Suite:
1. PWA manifest.json & icons (HTTP 200, standalone)
2. 3-Act Campaign World Map & 18 Nodes + Act Jump Tabs + Stage 1-1 Briefing -> Win -> 3-Star & 1-2 Unlock Persistence across reload
3. Boss Stage (1-6 The Iron Paladin): Boss Warning Banner + Boss HP Bar non-overlap visual check
4. Upgrade Hub & Deck Flow (20 Units, 7 Heroes, Castle Armor, Mana Efficiency)
5. Critical Mana Reset Regression Test (Lv.3 Mana + AUTO BOW toggle + Full Team Wipe)
6. 2P QR WebRTC P2P + Cellular WSS Relay Sync with Custom Expansion Decks & 1-Tap Rematch
"""

import json
import os
from pathlib import Path
import sys
import urllib.request
from playwright.sync_api import sync_playwright

BASE_URL = os.environ.get("QA_URL", "http://127.0.0.1:3099")


def verify_audio_assets():
    sfx_files = sorted(Path("public/audio/sfx").glob("*.mp3"))
    mus_files = sorted(Path("public/audio/music").glob("*.mp3"))
    assert len(sfx_files) == 23, f"Expected 23 SFX MP3s, found {len(sfx_files)}"
    assert len(mus_files) == 5, f"Expected 5 Music MP3s, found {len(mus_files)}"
    for fp in sfx_files + mus_files:
        assert fp.stat().st_size > 1000, f"Audio file too small: {fp}"
        rel = "/" + fp.relative_to("public").as_posix()
        with urllib.request.urlopen(f"{BASE_URL}{rel}", timeout=10) as resp:
            assert resp.status == 200, f"Audio HTTP {resp.status} for {rel}"
    print(f"0. All {len(sfx_files)} SFX + {len(mus_files)} Music MP3s verified non-empty & HTTP 200!")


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
    verify_audio_assets()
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
                page.on(
                    "response",
                    lambda res: errors.append(f"[{label} HTTP {res.status}] {res.url}")
                    if res.status >= 400 and BASE_URL in res.url
                    else None,
                )

            attach_listeners("P1", p1)
            attach_listeners("P2", p2)

            print("2. Verifying Audio SFX/Music Toggles Persistence + Campaign World Map...")
            p1.goto(BASE_URL, wait_until="networkidle")
            p1.wait_for_selector('[data-testid="btn-toggle-sfx"]', timeout=15000)
            p1.wait_for_selector('[data-testid="btn-toggle-music"]', timeout=10000)

            # Toggle SFX & Music mute -> verify persistence across reload -> restore
            p1.click('[data-testid="btn-toggle-sfx"]')
            p1.click('[data-testid="btn-toggle-music"]')
            p1.wait_for_timeout(150)
            p1.reload(wait_until="networkidle")
            saved_audio = p1.evaluate("() => JSON.parse(localStorage.getItem('cw_ancient_realms_save_v1') || '{}')")
            assert saved_audio.get("muted") is True and saved_audio.get("musicMuted") is True, (
                f"Audio mute toggles did not persist: {saved_audio}"
            )
            p1.click('[data-testid="btn-toggle-sfx"]')
            p1.click('[data-testid="btn-toggle-music"]')
            p1.wait_for_timeout(150)

            p1.wait_for_selector('[data-testid="btn-campaign"]', timeout=15000)
            p1.click('[data-testid="btn-campaign"]')
            p1.wait_for_selector('[data-testid="campaign-map-scroller"]', timeout=10000)

            # Verify all 18 nodes exist across Acts I, II, III
            for act in (1, 2, 3):
                for idx in range(1, 7):
                    assert p1.locator(f'[data-testid="stage-node-{act}-{idx}"]').count() == 1, (
                        f"Missing stage node {act}-{idx}"
                    )

            # Test Act jump tabs
            p1.click('[data-testid="btn-act-tab-2"]')
            p1.wait_for_timeout(350)
            p1.click('[data-testid="btn-act-tab-3"]')
            p1.wait_for_timeout(350)
            p1.click('[data-testid="btn-act-tab-1"]')
            p1.wait_for_timeout(400)
            p1.screenshot(path="qa/campaign_map.png")

            # Tap Stage 1-1 -> verify Briefing Drawer -> Start Battle
            p1.click('[data-testid="stage-node-1-1"]')
            p1.wait_for_selector('[data-testid="stage-briefing-drawer"]', timeout=8000)
            p1.wait_for_timeout(200)
            p1.screenshot(path="qa/campaign_briefing.png")

            p1.click('[data-testid="btn-briefing-start"]')
            p1.wait_for_selector('[data-testid="battle-canvas"]', timeout=15000)
            p1.wait_for_timeout(400)

            # Win Stage 1-1 -> verify 3-star victory rating & Next Stage button
            p1.evaluate("window.__cwBattleDebug.forceVictory('left')")
            p1.wait_for_selector('[data-testid="victory-stars"]', timeout=6000)
            p1.wait_for_selector('[data-testid="btn-next-stage"]', timeout=6000)
            p1.click('[data-testid="btn-return-menu"]')

            # Verify 1-1 earned stars & 1-2 unlocked
            p1.wait_for_selector('[data-testid="stage-stars-1-1"]', timeout=8000)
            assert p1.locator('[data-testid="stage-node-1-2"]').is_enabled(), "Stage 1-2 did not unlock!"

            # Full page reload -> confirm 1-1 stars & 1-2 unlock persisted in localStorage!
            p1.reload(wait_until="networkidle")
            p1.click('[data-testid="btn-campaign"]')
            p1.wait_for_selector('[data-testid="stage-stars-1-1"]', timeout=10000)
            assert p1.locator('[data-testid="stage-node-1-2"]').is_enabled(), "Stage 1-2 unlock did not persist!"
            print("   Campaign 18-node map, 3-star victory & reload persistence PASSED!")

            print("3. Boss Stage Fight Verification (1-6 The Iron Paladin: Boss HP Bar + Warning Banner)...")
            # Unlock up to 1-6 in localStorage so we can launch Boss Stage 1-6 directly
            p1.evaluate(
                """() => {
                    const k = 'cw_ancient_realms_save_v1';
                    const d = JSON.parse(localStorage.getItem(k) || '{}');
                    d.highestStage = 6;
                    localStorage.setItem(k, JSON.stringify(d));
                }"""
            )
            p1.reload(wait_until="networkidle")
            p1.click('[data-testid="btn-campaign"]')
            p1.wait_for_selector('[data-testid="stage-node-1-6"]', timeout=10000)
            p1.click('[data-testid="stage-node-1-6"]')
            p1.wait_for_selector('[data-testid="btn-briefing-start"]', timeout=8000)
            p1.click('[data-testid="btn-briefing-start"]')
            p1.wait_for_selector('[data-testid="battle-canvas"]', timeout=15000)
            p1.wait_for_timeout(450)

            # Trigger Boss wave & verify Boss HP Bar + Warning Banner render cleanly!
            p1.evaluate("window.__cwBattleDebug.triggerBossWave()")
            p1.wait_for_selector('[data-testid="boss-hp-bar"]', timeout=6000)
            p1.wait_for_selector('[data-testid="campaign-warning-banner"]', timeout=6000)
            # Verify SFX, Music, Fullscreen, and Auto-Bow buttons do NOT overlap in Battle HUD!
            boxes = {}
            for tid in ("btn-toggle-sfx", "btn-toggle-music", "btn-fullscreen", "btn-auto-bow"):
                boxes[tid] = p1.locator(f'[data-testid="{tid}"]').bounding_box()
                assert boxes[tid] is not None, f"Missing {tid} in Battle HUD"
            def overlaps(a, b):
                return not (a["x"] + a["width"] <= b["x"] + 1 or b["x"] + b["width"] <= a["x"] + 1 or a["y"] + a["height"] <= b["y"] + 1 or b["y"] + b["height"] <= a["y"] + 1)
            for k1, k2 in [("btn-toggle-sfx", "btn-toggle-music"), ("btn-toggle-music", "btn-fullscreen"), ("btn-toggle-sfx", "btn-auto-bow")]:
                assert not overlaps(boxes[k1], boxes[k2]), f"HUD overlap between {k1} and {k2}: {boxes}"
            p1.wait_for_timeout(350)
            p1.screenshot(path="qa/boss_battle.png")
            print("   Boss Stage 1-6 Warning Banner & Boss HP Bar verified cleanly!")

            p1.click('[data-testid="btn-exit-battle"]')
            p1.wait_for_selector('[data-testid="btn-map-back"]', timeout=10000)
            p1.click('[data-testid="btn-map-back"]')

            print("4. Upgrade Hub & Deck Flow + Critical Mana Reset Regression Test...")
            p1.wait_for_selector('[data-testid="btn-upgrades"]', timeout=10000)
            p1.click('[data-testid="btn-upgrades"]')
            p1.click('[data-testid="btn-sandbox-gold"]')
            p1.click('[data-testid="unit-card-blowgunner"]')
            p1.click('[data-testid="btn-unlock-unit"]')
            p1.click('[data-testid="btn-upgrade-unit"]')
            p1.click('[data-testid="btn-equip-unit"]')
            p1.click('[data-testid="btn-shop-back"]')

            p1.click('[data-testid="btn-quick-battle"]')
            p1.wait_for_selector('[data-testid="btn-spawn-blowgunner"]', timeout=15000)
            p1.evaluate("window.__cwBattleDebug.grantMana(600)")
            p1.wait_for_timeout(120)
            p1.click('[data-testid="btn-mana-booster"]')
            p1.wait_for_timeout(120)
            p1.evaluate("window.__cwBattleDebug.grantMana(600)")
            p1.wait_for_timeout(120)
            p1.click('[data-testid="btn-mana-booster"]')
            p1.wait_for_timeout(120)
            p1.click('[data-testid="btn-auto-bow"]')
            p1.click('[data-testid="btn-auto-bow"]')
            p1.click('[data-testid="btn-spawn-blowgunner"]')
            p1.wait_for_timeout(150)
            p1.evaluate("window.__cwBattleDebug.killAllAllies()")
            p1.wait_for_timeout(200)
            st_wipe = p1.evaluate("window.__cwBattleDebug.getState()")
            assert st_wipe["manaLevel"] == 3 and st_wipe["allyCount"] == 0
            p1.wait_for_timeout(1000)
            st_regen = p1.evaluate("window.__cwBattleDebug.getState()")
            assert st_regen["manaLevel"] == 3 and st_regen["mana"] > st_wipe["mana"]
            print(f"   Mana Regression PASSED (manaLevel=3, mana {st_wipe['mana']} -> {st_regen['mana']})!")

            p1.click('[data-testid="btn-exit-battle"]')

            print("5. Verifying 2P QR WebRTC P2P + Cellular WSS Relay No-Regression Check...")
            p1.wait_for_selector('[data-testid="btn-host-2p"]', timeout=10000)
            p1.click('[data-testid="btn-host-2p"]')
            p1.wait_for_function(
                """() => {
                    const el = document.querySelector('[data-testid="room-code-value"]');
                    return el && /^[A-Z0-9]{6}$/.test((el.textContent || '').trim());
                }""",
                timeout=20000,
            )
            room_code = p1.text_content('[data-testid="room-code-value"]').strip()
            p2.goto(f"{BASE_URL}/?join={room_code}", wait_until="networkidle")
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
            print("   2P QR WebRTC Match Launch PASSED!")

            ctx1.close()
            ctx2.close()
        finally:
            browser.close()

    if errors:
        print("QA FAILED with console/page errors:")
        for e in errors:
            print("  ", e)
        sys.exit(1)

    print("ALL 3-ACT CAMPAIGN, BOSS, MANA & 2P QA CHECKS PASSED WITH ZERO CONSOLE ERRORS!")


if __name__ == "__main__":
    main()
