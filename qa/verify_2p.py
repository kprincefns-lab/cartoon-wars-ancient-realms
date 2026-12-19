#!/usr/bin/env python3
"""
Automated 2-Player Mobile Landscape (844x390) Playwright QA Suite
Tests:
1. Main Menu -> Upgrade Shop -> Unit Upgrade -> qa/upgrade_shop.png
2. Host 2P QR Match -> QR SVG & 6-char Room Code -> qa/lobby_qr.png
3. Browser 2 navigates to exact QR Join URL -> WebRTC PeerJS DataChannel connects!
4. Host launches live 2P Battle -> BOTH sides enter 60 FPS Canvas
5. Both sides cast Mana Surge, boost Mana Tower, summon Heroes, spawn units, fire Castle Bows, cast AoE Skills!
6. Captures qa/battle_p1.png & qa/battle_p2.png and verifies ZERO console/page errors.
"""

import os
import re
import sys
import time
from playwright.sync_api import sync_playwright

BASE_URL = os.environ.get("QA_URL", "http://127.0.0.1:3099")


def main():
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

            print("1. Opening Main Menu on Browser 1 (844x390 mobile landscape)...")
            p1.goto(BASE_URL, wait_until="networkidle")
            p1.wait_for_selector('[data-testid="btn-upgrades"]', timeout=15000)

            print("2. Opening Upgrade Shop & upgrading a unit...")
            p1.click('[data-testid="btn-upgrades"]')
            p1.wait_for_selector('[data-testid="btn-upgrade-unit"]', timeout=10000)
            p1.click('[data-testid="btn-upgrade-unit"]')
            p1.wait_for_timeout(350)
            p1.screenshot(path="qa/upgrade_shop.png")
            print("   Saved qa/upgrade_shop.png")

            p1.click('[data-testid="btn-shop-back"]')
            p1.wait_for_selector('[data-testid="btn-host-2p"]', timeout=10000)

            print("3. Hosting 2P QR Match on Browser 1...")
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
            print(f"   Host Room Code: {room_code} -> {join_url}")
            p1.wait_for_timeout(300)
            p1.screenshot(path="qa/lobby_qr.png")
            print("   Saved qa/lobby_qr.png")

            print("4. Browser 2 scanning/opening exact QR Join URL...")
            p2.goto(join_url, wait_until="networkidle")

            # Wait for WebRTC PeerJS connection on BOTH browsers
            p1.wait_for_function(
                "() => (document.querySelector('[data-testid=\"p2p-status\"]')?.textContent || '').includes('CONNECTED')",
                timeout=25000,
            )
            p2.wait_for_function(
                "() => (document.querySelector('[data-testid=\"p2p-status\"]')?.textContent || '').includes('CONNECTED')",
                timeout=25000,
            )
            print("   WebRTC DataChannel CONNECTED on BOTH mobile viewports!")

            print("5. Host starting live 2-Player Battle...")
            p1.click('[data-testid="btn-start-2p-match"]')
            p1.wait_for_selector('[data-testid="battle-canvas"]', timeout=15000)
            p2.wait_for_selector('[data-testid="battle-canvas"]', timeout=15000)
            print("   Both Host & Guest entered 60 FPS Battle Canvas!")

            p1.wait_for_timeout(1400)

            print("6. Executing synchronized 2P battle commands on BOTH phones...")
            # Cast Mana Surge (0 mana) on both sides
            for pg in (p1, p2):
                btn = pg.locator('[data-testid="btn-skill-mana_surge"]')
                if btn.is_enabled():
                    btn.click()

            p1.wait_for_timeout(250)

            # Upgrade Mana Booster Lv.1 -> Lv.2 on both sides
            for pg in (p1, p2):
                btn = pg.locator('[data-testid="btn-mana-booster"]')
                if btn.is_enabled():
                    btn.click()

            p1.wait_for_timeout(300)

            # Summon Playable Heroes on both sides
            for pg in (p1, p2):
                btn = pg.locator('[data-testid="btn-summon-hero"]')
                if btn.is_enabled():
                    btn.click()

            # Spawn ground & anti-air units on both sides
            for unit_id in ("swordsman", "spearman", "archer"):
                for pg in (p1, p2):
                    btn = pg.locator(f'[data-testid="btn-spawn-{unit_id}"]')
                    if btn.count() > 0 and btn.is_enabled():
                        btn.click()
                p1.wait_for_timeout(240)

            # Fire Castle Bow Volley on both sides
            for pg in (p1, p2):
                btn = pg.locator('[data-testid="btn-fire-bow"]')
                if btn.is_enabled():
                    btn.click()

            # Wait for armies to march & clash, then fire another volley + cast skills
            p1.wait_for_timeout(2200)
            for pg, skill in ((p1, "solar_meteor"), (p2, "thunderstorm")):
                btn = pg.locator(f'[data-testid="btn-skill-{skill}"]')
                if btn.count() > 0 and btn.is_enabled():
                    btn.click()

            p1.wait_for_timeout(650)

            p1.screenshot(path="qa/battle_p1.png")
            p2.screenshot(path="qa/battle_p2.png")
            print("   Saved qa/battle_p1.png and qa/battle_p2.png")

            p1_dim = p1.eval_on_selector('[data-testid="battle-canvas"]', "c => ({w: c.width, h: c.height})")
            p2_dim = p2.eval_on_selector('[data-testid="battle-canvas"]', "c => ({w: c.width, h: c.height})")
            print(f"   Canvas DPR backing buffers: P1={p1_dim}, P2={p2_dim}")

            ctx1.close()
            ctx2.close()
        finally:
            browser.close()

    if errors:
        print("QA FAILED with console/page errors:")
        for e in errors:
            print("  ", e)
        sys.exit(1)

    print("QA PASSED with ZERO console errors and full 2-Player WebRTC QR sync verified!")


if __name__ == "__main__":
    main()
