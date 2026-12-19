// High-level game SFX & dynamic music facade backed by Web Audio soundManager (MP3 assets + compressor)
import { MusicTrackKey, soundManager } from "@/audio/soundManager";
import { BowTierId } from "@/game/types";

export const sfx = {
  init() {
    soundManager.initListeners();
    soundManager.preloadCoreSfx();
  },
  unlock() {
    soundManager.unlock();
  },
  applySettings(opts: {
    sfxVolume?: number;
    musicVolume?: number;
    sfxMuted?: boolean;
    musicMuted?: boolean;
  }) {
    soundManager.applySettings(opts);
  },
  setMuted(muted: boolean) {
    soundManager.applySettings({ sfxMuted: muted });
  },

  // Music & Stingers
  playMusic(track: MusicTrackKey) {
    soundManager.playMusic(track, 600);
  },
  stopMusic() {
    soundManager.stopMusic(300);
  },
  playVictory(won: boolean) {
    soundManager.playSfx("castle_collapse");
    soundManager.playStinger(won ? "victory" : "defeat");
  },

  // Archery & Evolving Bow Tiers
  playBowTwang() {
    soundManager.playSfx("bow_release");
  },
  playBowTier(tier: BowTierId) {
    if (tier === "missile") soundManager.playSfx("bow_missile");
    else if (tier === "frost") soundManager.playSfx("bow_frost");
    else if (tier === "fire") soundManager.playSfx("bow_fire");
    else soundManager.playSfx("bow_release");
  },
  playArrowHit() {
    soundManager.playSfx("arrow_hit");
  },

  // Melee & Unit Combat
  playSwordClash() {
    soundManager.playSfx("sword_clash");
  },
  playSpearThrust() {
    soundManager.playSfx("spear_thrust");
  },
  playHeavySlam() {
    soundManager.playSfx("heavy_slam");
  },
  playPoisonDart() {
    soundManager.playSfx("poison_dart");
  },
  playGunshot() {
    soundManager.playSfx("bow_fire", 0.85);
  },
  playLightning() {
    soundManager.playSfx("lightning_zap");
  },
  playDragonBreath() {
    soundManager.playSfx("dragon_breath");
  },
  playUnitDeath() {
    soundManager.playSfx("unit_death");
  },

  // Economy, UI & Spawns
  playSpawnPop() {
    soundManager.playSfx("unit_spawn_drum");
  },
  playManaChime() {
    soundManager.playSfx("mana_upgrade");
  },
  playGoldCoin() {
    soundManager.playSfx("gold_coin");
  },
  playUpgradeBuy() {
    soundManager.playSfx("upgrade_buy");
  },
  playUiTap() {
    soundManager.playSfx("ui_tap");
  },

  // Castle, Skills, Heroes & Events
  playCastleHit() {
    soundManager.playSfx("castle_hit");
  },
  playExplosion() {
    soundManager.playSfx("skill_meteor");
  },
  playWarDrum() {
    soundManager.playSfx("hero_summon");
  },
  playBossHorn() {
    soundManager.playSfx("boss_horn");
  },
  playSuddenDeath() {
    soundManager.playSfx("sudden_death");
  },
  playEmotePop() {
    soundManager.playSfx("ui_tap", 1.15);
  },
};
