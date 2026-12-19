"use client";

import { useState } from "react";
import {
  Swords,
  QrCode,
  Shield,
  Crown,
  Volume2,
  VolumeX,
  Download,
  Upload,
  Flame,
  Sparkles,
  Check,
  X,
  ChevronRight,
} from "lucide-react";
import { ARENAS, CAMPAIGN_STAGES, HEROES } from "@/game/data";
import { exportSaveCode, importSaveCode } from "@/game/storage";
import { ArenaId, CampaignStage, PlayerProgress } from "@/game/types";
import { FullscreenButton, IOSFullscreenTip } from "@/components/FullscreenControls";

interface MainMenuProps {
  progress: PlayerProgress;
  onUpdateProgress: (next: PlayerProgress) => void;
  onStartCampaign: (stage: CampaignStage) => void;
  onStartQuickMatch: (arena: ArenaId) => void;
  onStartHeroRaid: (arena: ArenaId) => void;
  onOpenUpgrades: () => void;
  onOpen2PLobby: (mode: "host" | "join") => void;
}

export function MainMenu({
  progress,
  onUpdateProgress,
  onStartCampaign,
  onStartQuickMatch,
  onStartHeroRaid,
  onOpenUpgrades,
  onOpen2PLobby,
}: MainMenuProps) {
  const [showCampaign, setShowCampaign] = useState(false);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [importText, setImportText] = useState("");
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const arena = ARENAS[progress.preferredArena];
  const hero = HEROES[progress.equippedHero];

  const handleToggleMute = () => {
    onUpdateProgress({ ...progress, muted: !progress.muted });
  };

  const handleCycleArena = (id: ArenaId) => {
    onUpdateProgress({ ...progress, preferredArena: id });
  };

  const handleCopySave = () => {
    const code = exportSaveCode(progress);
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleImportSave = () => {
    const parsed = importSaveCode(importText);
    if (!parsed) {
      setSaveMsg("Invalid save code. Please check and try again.");
      return;
    }
    onUpdateProgress(parsed);
    setSaveMsg("Army save restored successfully!");
    setImportText("");
  };

  return (
    <div className="relative flex h-full w-full flex-col justify-between overflow-hidden bg-[#0d0b09]">
      {/* Painted Arena Backdrop */}
      <div
        className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-55"
        style={{ backgroundImage: `url(${arena.bgPath})` }}
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0d0b09]/92 via-[#0d0b09]/65 to-[#0d0b09]/85" />

      {/* Top HUD Header */}
      <header className="relative z-10 flex items-center justify-between px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div className="ink-panel flex items-center gap-2 rounded-xl bg-[#1b1612]/95 px-3 py-1.5">
            <img
              src={`/assets/sprites/${hero.spriteKey}.png`}
              alt={hero.name}
              className="h-7 w-7 object-contain"
            />
            <div className="leading-tight">
              <div className="text-[11px] font-black uppercase tracking-wider text-[#f5b935]">
                {progress.playerName}
              </div>
              <div className="text-[10px] text-[#e6dac3]/75">
                Stage {progress.highestStage}/10 • {hero.name}
              </div>
            </div>
          </div>

          <div className="ink-panel flex items-center gap-3 rounded-xl bg-[#1b1612]/95 px-3 py-1.5 text-xs font-black">
            <span className="flex items-center gap-1 text-[#ffd166]">
              🪙 {progress.gold.toLocaleString()}
            </span>
            <span className="h-3.5 w-[1.5px] bg-white/15" />
            <span className="flex items-center gap-1 text-[#3fe0a8]">
              💎 {progress.stones}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <IOSFullscreenTip />
          {/* Arena Selector Pills */}
          <div className="hidden sm:flex items-center gap-1 rounded-xl border-2 border-[#111] bg-[#1b1612]/90 p-1">
            {(Object.keys(ARENAS) as ArenaId[]).map((aid) => (
              <button
                key={aid}
                onClick={() => handleCycleArena(aid)}
                className={`rounded-lg px-2.5 py-1 text-[10px] font-black uppercase tracking-wide transition ${
                  progress.preferredArena === aid
                    ? "bg-[#f5b935] text-[#111]"
                    : "text-[#e6dac3]/75 hover:text-white"
                }`}
              >
                {aid === "classic" ? "Classic" : aid === "aztec" ? "Aztec" : "African"}
              </button>
            ))}
          </div>

          <button
            onClick={() => {
              setSaveMsg(null);
              setShowSaveModal(true);
            }}
            title="Export / Import Save"
            className="ink-btn flex h-8 w-8 items-center justify-center rounded-lg bg-[#27211c] text-[#f4ead5] hover:bg-[#362e27]"
          >
            <Download className="h-4 w-4" />
          </button>

          <button
            onClick={handleToggleMute}
            title={progress.muted ? "Unmute SFX" : "Mute SFX"}
            className="ink-btn flex h-8 w-8 items-center justify-center rounded-lg bg-[#27211c] text-[#f4ead5] hover:bg-[#362e27]"
          >
            {progress.muted ? <VolumeX className="h-4 w-4 text-red-400" /> : <Volume2 className="h-4 w-4 text-[#f5b935]" />}
          </button>

          <FullscreenButton />
        </div>
      </header>

      {/* Main Content Split */}
      <main className="no-scrollbar relative z-10 mx-auto flex min-h-0 w-full max-w-5xl flex-1 items-center justify-between gap-3 overflow-y-auto px-4 py-1">
        {/* Left Title & Hero Showcase */}
        <div className="flex max-w-md flex-col gap-2.5">
          <div className="inline-flex w-fit items-center gap-1.5 rounded-full border-2 border-[#111] bg-[#1ea87c] px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-[#111]">
            <Sparkles className="h-3 w-3" /> Cartoon Wars 2 × Aztec &amp; Ancient Africa
          </div>

          <h1
            className="text-3xl sm:text-4xl font-black uppercase leading-[0.95] tracking-tight text-white"
            style={{ textShadow: "3px 3px 0 #111, -1px -1px 0 #111" }}
          >
            CARTOON WARS:
            <span className="block text-[#f5b935]">ANCIENT REALMS</span>
          </h1>

          <p className="text-xs sm:text-sm text-[#f4ead5]/85 leading-snug">
            Command Macuahuitl warriors, Zulu Assegai lancers, Olmec colossi &amp; playable heroes—or scan a{" "}
            <strong className="text-[#ffd166]">QR Code</strong> to battle a friend phone-to-phone!
          </p>

          {/* Featured Hero + Castle Preview Strip */}
          <div className="mt-1 flex items-end gap-3">
            <img
              src={`/assets/sprites/castle_t${progress.castle.hpLevel >= 8 ? 3 : progress.castle.hpLevel >= 4 ? 2 : 1}.png`}
              alt="Castle"
              className="h-20 sm:h-24 w-auto object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.85)]"
            />
            <img
              src={`/assets/sprites/${hero.spriteKey}.png`}
              alt={hero.name}
              className="h-16 sm:h-20 w-auto object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.85)]"
            />
            <img
              src="/assets/sprites/unit_golem.png"
              alt="Olmec Golem"
              className="h-14 sm:h-16 w-auto object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.85)]"
            />
          </div>
        </div>

        {/* Right Action Buttons Grid */}
        <div className="grid w-[310px] sm:w-[360px] shrink-0 grid-cols-2 gap-2.5">
          {/* Primary: 2P QR PvP */}
          <button
            data-testid="btn-host-2p"
            onClick={() => onOpen2PLobby("host")}
            className="ink-btn col-span-2 flex items-center justify-between rounded-xl bg-gradient-to-r from-[#f5b935] to-[#e88a25] px-4 py-3 text-left text-[#111] hover:brightness-105"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border-2 border-[#111] bg-[#fff5d6]">
                <QrCode className="h-6 w-6 text-[#111]" />
              </div>
              <div>
                <div className="text-sm sm:text-base font-black uppercase leading-none">
                  2-Player QR PvP
                </div>
                <div className="mt-0.5 text-[11px] font-bold text-[#111]/80">
                  Host QR Code or Join Friend Instant WebRTC
                </div>
              </div>
            </div>
            <ChevronRight className="h-5 w-5" />
          </button>

          {/* Campaign Mode */}
          <button
            data-testid="btn-campaign"
            onClick={() => setShowCampaign(true)}
            className="ink-btn flex flex-col justify-between rounded-xl bg-[#d93829] p-3 text-left text-white hover:brightness-110"
          >
            <Swords className="h-5 w-5 text-[#ffd166]" />
            <div className="mt-1.5">
              <div className="text-sm font-black uppercase leading-none">Campaign</div>
              <div className="mt-0.5 text-[10px] font-semibold text-white/80">10 Realms &amp; Bosses</div>
            </div>
          </button>

          {/* Hero Raid / Duel */}
          <button
            data-testid="btn-hero-raid"
            onClick={() => onStartHeroRaid(progress.preferredArena)}
            className="ink-btn flex flex-col justify-between rounded-xl bg-[#1ea87c] p-3 text-left text-[#111] hover:brightness-110"
          >
            <Crown className="h-5 w-5 text-[#111]" />
            <div className="mt-1.5">
              <div className="text-sm font-black uppercase leading-none">Hero Raid</div>
              <div className="mt-0.5 text-[10px] font-bold text-[#111]/80">Direct Hero Control</div>
            </div>
          </button>

          {/* Army & Upgrade Shop */}
          <button
            data-testid="btn-upgrades"
            onClick={onOpenUpgrades}
            className="ink-btn flex flex-col justify-between rounded-xl bg-[#2563eb] p-3 text-left text-white hover:brightness-110"
          >
            <Shield className="h-5 w-5 text-[#ffd166]" />
            <div className="mt-1.5">
              <div className="text-sm font-black uppercase leading-none">Upgrades</div>
              <div className="mt-0.5 text-[10px] font-semibold text-white/85">Units, Tech 3 &amp; Castle</div>
            </div>
          </button>

          {/* Quick Skirmish */}
          <button
            data-testid="btn-quick-battle"
            onClick={() => onStartQuickMatch(progress.preferredArena)}
            className="ink-btn flex flex-col justify-between rounded-xl bg-[#2d2620] p-3 text-left text-[#f4ead5] hover:bg-[#3c332b]"
          >
            <Flame className="h-5 w-5 text-[#f5b935]" />
            <div className="mt-1.5">
              <div className="text-sm font-black uppercase leading-none">Quick Match</div>
              <div className="mt-0.5 text-[10px] font-semibold text-[#f4ead5]/70">Instant AI Skirmish</div>
            </div>
          </button>
        </div>
      </main>

      {/* Footer Strip */}
      <footer className="relative z-10 flex items-center justify-between px-4 py-1.5 text-[10px] text-[#e6dac3]/65">
        <span>Arena: <strong className="text-[#f5b935]">{arena.name}</strong></span>
        <span>60 FPS Canvas • WebRTC PeerJS • Zero-Server 2P</span>
      </footer>

      {/* Campaign Stage Modal */}
      {showCampaign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="ink-panel flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl bg-[#1a1511] p-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-black uppercase text-[#f5b935]">Campaign Stages</h2>
                <p className="text-xs text-[#e6dac3]/75">Conquer realms to earn Gold &amp; Enhancement Stones</p>
              </div>
              <button
                onClick={() => setShowCampaign(false)}
                className="ink-btn flex h-8 w-8 items-center justify-center rounded-lg bg-[#2e2721] text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="no-scrollbar grid grid-cols-2 gap-2 overflow-y-auto pr-1">
              {CAMPAIGN_STAGES.map((st) => {
                const unlocked = st.stage <= progress.highestStage;
                return (
                  <button
                    key={st.stage}
                    disabled={!unlocked}
                    onClick={() => {
                      setShowCampaign(false);
                      onStartCampaign(st);
                    }}
                    className={`ink-btn flex items-center justify-between rounded-xl p-2.5 text-left ${
                      unlocked
                        ? "bg-[#282019] text-white hover:bg-[#362c22]"
                        : "cursor-not-allowed bg-[#15120f] text-white/35 opacity-60"
                    }`}
                  >
                    <div>
                      <div className="text-xs font-black text-[#f5b935]">
                        STAGE {st.stage} • {st.arena.toUpperCase()}
                      </div>
                      <div className="text-xs font-bold leading-tight">{st.name}</div>
                      <div className="mt-0.5 text-[10px] text-[#e6dac3]/75">
                        🪙 {st.rewardGold} &nbsp; 💎 {st.rewardStones} &nbsp;• Tech {st.enemyTech}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#f5b935]" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Save Export / Import Modal */}
      {showSaveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="ink-panel flex w-full max-w-md flex-col gap-3 rounded-2xl bg-[#1a1511] p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black uppercase text-[#f5b935]">
                Commander Profile &amp; Save Code
              </h2>
              <button
                onClick={() => setShowSaveModal(false)}
                className="ink-btn flex h-7 w-7 items-center justify-center rounded-lg bg-[#2e2721]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase text-[#e6dac3]/75">Commander Name</label>
              <input
                type="text"
                maxLength={16}
                value={progress.playerName}
                onChange={(e) => onUpdateProgress({ ...progress, playerName: e.target.value })}
                className="mt-1 w-full rounded-lg border-2 border-[#111] bg-[#2a221c] px-3 py-1.5 text-sm font-bold text-white outline-none focus:border-[#f5b935]"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleCopySave}
                className="ink-btn flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#f5b935] py-2 text-xs font-black text-[#111]"
              >
                {copiedCode ? <Check className="h-4 w-4" /> : <Download className="h-4 w-4" />}
                {copiedCode ? "COPIED SAVE CODE!" : "COPY EXPORT CODE"}
              </button>
            </div>

            <div className="border-t border-white/10 pt-2">
              <label className="text-[11px] font-bold uppercase text-[#e6dac3]/75">
                Restore Save Code
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  type="text"
                  placeholder="Paste CWAR1-... code"
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  className="flex-1 rounded-lg border-2 border-[#111] bg-[#2a221c] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#f5b935]"
                />
                <button
                  onClick={handleImportSave}
                  className="ink-btn flex items-center gap-1 rounded-lg bg-[#1ea87c] px-3 py-1.5 text-xs font-black text-[#111]"
                >
                  <Upload className="h-3.5 w-3.5" /> IMPORT
                </button>
              </div>
              {saveMsg && <p className="mt-1.5 text-xs font-bold text-[#ffd166]">{saveMsg}</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
