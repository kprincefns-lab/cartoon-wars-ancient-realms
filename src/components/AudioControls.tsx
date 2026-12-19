"use client";

import { Music, Volume2, VolumeX } from "lucide-react";
import { sfx } from "@/game/audio";
import { PlayerProgress } from "@/game/types";

interface AudioControlsProps {
  progress: PlayerProgress;
  onUpdateProgress: (next: PlayerProgress) => void;
  compact?: boolean;
}

export function AudioControls({ progress, onUpdateProgress, compact = false }: AudioControlsProps) {
  const sfxMuted = progress.muted;
  const musicMuted = progress.musicMuted;

  const toggleSfx = () => {
    const nextMuted = !sfxMuted;
    sfx.unlock();
    onUpdateProgress({ ...progress, muted: nextMuted });
    if (!nextMuted) sfx.playUiTap();
  };

  const toggleMusic = () => {
    const nextMuted = !musicMuted;
    sfx.unlock();
    onUpdateProgress({ ...progress, musicMuted: nextMuted });
    sfx.playUiTap();
  };

  const btnSize = compact ? "h-6 w-6" : "h-8 w-8";
  const iconSize = compact ? "h-3 w-3" : "h-4 w-4";

  return (
    <div className="flex items-center gap-1">
      <button
        data-testid="btn-toggle-sfx"
        onClick={toggleSfx}
        title={sfxMuted ? "Unmute SFX" : `Mute SFX (${Math.round((progress.sfxVolume ?? 0.8) * 100)}%)`}
        className={`ink-btn flex ${btnSize} items-center justify-center rounded-lg bg-[#27211c] hover:bg-[#362e27]`}
      >
        {sfxMuted ? (
          <VolumeX className={`${iconSize} text-red-400`} />
        ) : (
          <Volume2 className={`${iconSize} text-[#f5b935]`} />
        )}
      </button>

      <button
        data-testid="btn-toggle-music"
        onClick={toggleMusic}
        title={musicMuted ? "Unmute Music" : `Mute Music (${Math.round((progress.musicVolume ?? 0.45) * 100)}%)`}
        className={`ink-btn relative flex ${btnSize} items-center justify-center rounded-lg bg-[#27211c] hover:bg-[#362e27]`}
      >
        <Music className={`${iconSize} ${musicMuted ? "text-red-400 opacity-55" : "text-[#3fe0a8]"}`} />
        {musicMuted && (
          <span className="pointer-events-none absolute h-[2px] w-4 -rotate-45 bg-red-400" />
        )}
      </button>
    </div>
  );
}
