"use client";

import { Smartphone } from "lucide-react";

export function PortraitGuard() {
  return (
    <div className="portrait-rotate-overlay fixed inset-0 z-[100] flex-col items-center justify-center bg-[#0d0b09]/95 p-6 text-center backdrop-blur-md">
      <div className="ink-panel flex max-w-xs flex-col items-center gap-4 rounded-2xl bg-[#1b1612] p-6">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-[#111] bg-[#f5b935] text-[#111] animate-pulse">
          <Smartphone className="h-9 w-9 rotate-90" />
        </div>
        <h2 className="text-xl font-black tracking-wide text-[#f5b935]">
          ROTATE PHONE FOR BATTLE
        </h2>
        <p className="text-sm text-[#e6dac3]/85 leading-relaxed">
          Cartoon Wars: Ancient Realms plays best in <strong className="text-white">Landscape Mode</strong> so you have full battlefield vision, bow aiming, and thumb-friendly war controls.
        </p>
      </div>
    </div>
  );
}
