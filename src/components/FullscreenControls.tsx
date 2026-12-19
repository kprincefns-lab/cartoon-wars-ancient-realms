"use client";

import { useEffect, useState } from "react";
import { Maximize2, Minimize2, Smartphone, Share, PlusSquare, X } from "lucide-react";
import {
  isFullscreenActive,
  isIOSSafariNonStandalone,
  toggleAppFullscreen,
} from "@/lib/device";

export function FullscreenButton({
  className = "",
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const [fs, setFs] = useState(false);

  useEffect(() => {
    const sync = () => setFs(isFullscreenActive());
    sync();
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("webkitfullscreenchange", sync);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("webkitfullscreenchange", sync);
    };
  }, []);

  const handleClick = async () => {
    const next = await toggleAppFullscreen();
    setFs(next);
  };

  return (
    <button
      data-testid="btn-fullscreen"
      onClick={handleClick}
      title={fs ? "Exit Fullscreen" : "Enter Fullscreen"}
      className={`ink-btn flex items-center justify-center rounded-lg bg-[#27211c] text-[#f5b935] hover:bg-[#362e27] ${
        compact ? "h-6 w-6" : "h-8 w-8"
      } ${className}`}
    >
      {fs ? (
        <Minimize2 className={compact ? "h-3 w-3" : "h-4 w-4"} />
      ) : (
        <Maximize2 className={compact ? "h-3 w-3" : "h-4 w-4"} />
      )}
    </button>
  );
}

export function IOSFullscreenTip() {
  const [showPill, setShowPill] = useState(false);
  const [openModal, setOpenModal] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const dismissed = window.sessionStorage.getItem("cwar_ios_tip_dismissed") === "1";
    const forcePreview = new URLSearchParams(window.location.search).get("iosTip") === "1";
    if (!dismissed && (isIOSSafariNonStandalone() || forcePreview)) {
      setShowPill(true);
    }
  }, []);

  if (!showPill) return null;

  return (
    <>
      <div
        data-testid="ios-fullscreen-tip"
        className="flex items-center gap-1 rounded-lg border-2 border-[#111] bg-[#1ea87c] px-2 py-1 text-[10px] font-black text-[#111]"
      >
        <button
          onClick={() => setOpenModal(true)}
          className="flex items-center gap-1 whitespace-nowrap"
        >
          <Smartphone className="h-3 w-3" />
          <span>Play Fullscreen (No Top Bar)</span>
        </button>
        <button
          aria-label="Dismiss iOS Fullscreen tip"
          onClick={() => {
            window.sessionStorage.setItem("cwar_ios_tip_dismissed", "1");
            setShowPill(false);
          }}
          className="ml-0.5 rounded bg-[#111]/15 p-0.5 hover:bg-[#111]/25"
        >
          <X className="h-2.5 w-2.5" />
        </button>
      </div>

      {openModal && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="ink-panel flex w-full max-w-sm flex-col gap-3 rounded-2xl bg-[#1b1511] p-4 text-left">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black uppercase text-[#f5b935]">
                iPhone True Fullscreen Mode
              </h3>
              <button
                onClick={() => setOpenModal(false)}
                className="ink-btn flex h-7 w-7 items-center justify-center rounded-lg bg-[#2e261f] text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[#e6dac3]/85 leading-relaxed">
              iOS Safari hides its browser bars completely when launched from your Home Screen:
            </p>
            <ol className="flex flex-col gap-2 text-xs font-bold text-white">
              <li className="flex items-center gap-2 rounded-lg bg-[#28201a] p-2">
                <Share className="h-4 w-4 shrink-0 text-[#38bdf8]" />
                <span>1. Tap the <strong>Share</strong> icon in Safari.</span>
              </li>
              <li className="flex items-center gap-2 rounded-lg bg-[#28201a] p-2">
                <PlusSquare className="h-4 w-4 shrink-0 text-[#f5b935]" />
                <span>2. Tap <strong>Add to Home Screen</strong>.</span>
              </li>
              <li className="flex items-center gap-2 rounded-lg bg-[#28201a] p-2">
                <Smartphone className="h-4 w-4 shrink-0 text-[#4ade80]" />
                <span>3. Launch <strong>Ancient Realms</strong> from your Home Screen icon!</span>
              </li>
            </ol>
            <button
              onClick={() => setOpenModal(false)}
              className="ink-btn w-full rounded-xl bg-[#f5b935] py-2 text-xs font-black uppercase text-[#111]"
            >
              GOT IT
            </button>
          </div>
        </div>
      )}
    </>
  );
}
