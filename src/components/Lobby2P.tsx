"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { ArrowLeft, Copy, Check, Wifi, Swords, Scale, Flame, Users, Loader2, RefreshCw } from "lucide-react";
import { ARENA_ORDER, ARENAS, buildLoadout } from "@/game/data";
import { ArenaId, FairnessMode, HostMessage, PlayerLoadout, PlayerProgress } from "@/game/types";
import { PeerConnectionStatus, TransportKind, WebRTCPeerManager } from "@/net/peerManager";
import { FullscreenButton, IOSFullscreenTip } from "@/components/FullscreenControls";

interface Lobby2PProps {
  initialMode: "host" | "join";
  initialJoinCode?: string;
  progress: PlayerProgress;
  peerManager: WebRTCPeerManager;
  onStartPvPMatch: (cfg: {
    role: "host" | "guest";
    arena: ArenaId;
    fairness: FairnessMode;
    mode: "pvp_castle" | "pvp_hero";
    hostLoadout: PlayerLoadout;
    guestLoadout: PlayerLoadout;
  }) => void;
  onBack: () => void;
}

export function Lobby2P({
  initialMode,
  initialJoinCode,
  progress,
  peerManager,
  onStartPvPMatch,
  onBack,
}: Lobby2PProps) {
  const [role, setRole] = useState<"host" | "guest">(initialJoinCode || initialMode === "join" ? "guest" : "host");
  const [status, setStatus] = useState<PeerConnectionStatus>("idle");
  const [statusDetail, setStatusDetail] = useState("Initializing...");
  const [roomCode, setRoomCode] = useState(initialJoinCode || "");
  const [joinInput, setJoinInput] = useState(initialJoinCode || "");
  const [arena, setArena] = useState<ArenaId>(progress.preferredArena);
  const [fairness, setFairness] = useState<FairnessMode>("balanced");
  const [matchMode, setMatchMode] = useState<"pvp_castle" | "pvp_hero">("pvp_castle");

  const [opponentName, setOpponentName] = useState<string | null>(null);
  const [guestLoadout, setGuestLoadout] = useState<PlayerLoadout | null>(null);
  const [guestReady, setGuestReady] = useState(false);
  const [hostName, setHostName] = useState(progress.playerName || "Host");
  const [lobbySynced, setLobbySynced] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [rtt, setRtt] = useState<number | null>(null);
  const [transport, setTransport] = useState<TransportKind>("none");

  const joinUrl =
    typeof window !== "undefined" && roomCode
      ? `${window.location.origin}/?join=${roomCode}`
      : "";

  // Wire PeerJS event handlers for Lobby phase
  useEffect(() => {
    const broadcastLobby = (
      a: ArenaId,
      f: FairnessMode,
      m: "pvp_castle" | "pvp_hero",
      gName?: string,
      gReady = false
    ) => {
      if (!peerManager.isConnected()) return;
      peerManager.sendToGuest({
        type: "LOBBY_STATE",
        roomCode: peerManager.roomCode,
        arena: a,
        fairness: f,
        mode: m,
        hostName: progress.playerName || "Player 1",
        hostLoadout: buildLoadout(progress, f),
        guestName: gName,
        guestReady: gReady,
      });
    };

    peerManager.setEvents({
      onStatusChange: (st, detail, tr) => {
        setStatus(st);
        if (detail) setStatusDetail(detail);
        if (tr) setTransport(tr);
        if (st === "connected") {
          if (peerManager.getRole() === "guest") {
            peerManager.sendToHost({
              type: "HELLO",
              name: progress.playerName || "Player 2",
              loadout: buildLoadout(progress, "unlocked"),
            });
          } else if (peerManager.getRole() === "host") {
            // Proactively push current lobby state immediately when Guest opens tunnel
            broadcastLobby(arena, fairness, matchMode, opponentName || undefined, guestReady);
          }
        } else if (st === "waiting" || st === "disconnected" || st === "error") {
          setLobbySynced(false);
          if (peerManager.getRole() === "host" && st === "waiting") {
            setOpponentName(null);
            setGuestReady(false);
          }
        }
      },
      onRttUpdate: (ms) => setRtt(ms),
      onClientMessage: (msg) => {
        if (msg.type === "HELLO") {
          setOpponentName(msg.name);
          setGuestLoadout(msg.loadout);
          setGuestReady(true);
          broadcastLobby(arena, fairness, matchMode, msg.name, true);
        } else if (msg.type === "READY") {
          setGuestReady(msg.ready);
          setGuestLoadout(msg.loadout);
        }
      },
      onHostMessage: (msg: HostMessage) => {
        if (msg.type === "LOBBY_STATE") {
          setLobbySynced(true);
          setRoomCode(msg.roomCode);
          setArena(msg.arena);
          setFairness(msg.fairness);
          setMatchMode(msg.mode);
          setHostName(msg.hostName);
          setGuestReady(msg.guestReady);
        } else if (msg.type === "MATCH_START") {
          onStartPvPMatch({
            role: "guest",
            arena: msg.arena,
            fairness: msg.fairness,
            mode: msg.mode,
            hostLoadout: msg.hostLoadout,
            guestLoadout: msg.guestLoadout,
          });
        }
      },
    });
  }, [peerManager, progress, arena, fairness, matchMode, opponentName, guestReady, onStartPvPMatch]);

  // Repeat Guest HELLO every 1.2s until Host confirms LOBBY_STATE (eliminates handshake races!)
  useEffect(() => {
    if (role !== "guest" || status !== "connected" || lobbySynced) return;
    const iv = setInterval(() => {
      if (peerManager.isConnected()) {
        peerManager.sendToHost({
          type: "HELLO",
          name: progress.playerName || "Player 2",
          loadout: buildLoadout(progress, "unlocked"),
        });
      }
    }, 1200);
    return () => clearInterval(iv);
  }, [role, status, lobbySynced, peerManager, progress]);

  // Auto-host or auto-join on mount
  useEffect(() => {
    let active = true;
    const init = async () => {
      if (role === "host") {
        try {
          const code = await peerManager.hostRoom();
          if (active) setRoomCode(code);
        } catch {
          // status handler surfaces error
        }
      } else if (initialJoinCode) {
        try {
          await peerManager.joinRoom(initialJoinCode);
        } catch {
          // status handler surfaces error
        }
      }
    };
    init();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push updated Host settings to connected Guest whenever Arena/Fairness/Mode changes
  const updateHostSetting = (nextArena: ArenaId, nextFairness: FairnessMode, nextMode: "pvp_castle" | "pvp_hero") => {
    setArena(nextArena);
    setFairness(nextFairness);
    setMatchMode(nextMode);
    if (role === "host" && peerManager.isConnected()) {
      peerManager.sendToGuest({
        type: "LOBBY_STATE",
        roomCode,
        arena: nextArena,
        fairness: nextFairness,
        mode: nextMode,
        hostName: progress.playerName || "Player 1",
        hostLoadout: buildLoadout(progress, nextFairness),
        guestName: opponentName || undefined,
        guestReady,
      });
    }
  };

  const handleSwitchToHost = async () => {
    setRole("host");
    setOpponentName(null);
    setGuestReady(false);
    try {
      const code = await peerManager.hostRoom();
      setRoomCode(code);
    } catch {}
  };

  const handleJoinManual = async (forceRelay = false) => {
    let raw = joinInput.trim();
    const match = raw.match(/[?&]join=([A-Za-z0-9]+)/i);
    if (match) raw = match[1];
    const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (clean.length < 4) return;
    setJoinInput(clean);
    setRole("guest");
    setRoomCode(clean);
    try {
      await peerManager.joinRoom(clean, { forceRelay });
    } catch {}
  };

  const handleCopyLink = () => {
    if (!joinUrl) return;
    navigator.clipboard?.writeText(joinUrl).catch(() => {});
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  const handleLaunchBattle = () => {
    if (role !== "host" || !peerManager.isConnected()) return;
    const hostLoadout = buildLoadout(progress, fairness);
    const resolvedGuestLoadout: PlayerLoadout =
      fairness === "balanced" && guestLoadout
        ? {
            ...guestLoadout,
            castleHpLv: 4,
            castleArmorLv: 3,
            bowDamageLv: 4,
            bowRangeLv: 4,
            bowRateLv: 4,
            maxEnergyLv: 4,
            energyRegenLv: 4,
            misc: {
              unitCooldownLevel: 3,
              goldBonusLevel: 2,
              baseMaxManaLevel: 2,
              baseManaRegenLevel: 2,
              manaBoosterEffLevel: 2,
              stoneDropLevel: 1,
            },
            deck: guestLoadout.deck.map((d) => ({ ...d, level: 5, tech: 2 })),
            hero: {
              ...guestLoadout.hero,
              level: 5,
              skillLevel: 2,
              stats: { hp: 3, atk: 3, def: 2, spd: 2, skill: 2 },
            },
          }
        : guestLoadout || buildLoadout(progress, fairness);

    peerManager.sendToGuest({
      type: "MATCH_START",
      arena,
      fairness,
      mode: matchMode,
      hostLoadout,
      guestLoadout: resolvedGuestLoadout,
    });

    onStartPvPMatch({
      role: "host",
      arena,
      fairness,
      mode: matchMode,
      hostLoadout,
      guestLoadout: resolvedGuestLoadout,
    });
  };

  return (
    <div className="flex h-full w-full flex-col bg-[#120e0b] text-[#f4ead5]">
      {/* Header */}
      <header className="flex shrink-0 items-center justify-between border-b-2 border-[#111] bg-[#1c1612] px-3 py-2">
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              peerManager.destroy();
              onBack();
            }}
            className="ink-btn flex items-center gap-1 rounded-lg bg-[#2e261f] px-2.5 py-1 text-xs font-black text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> MENU
          </button>
          <h1 className="text-sm sm:text-base font-black uppercase text-[#f5b935]">
            2-Player QR WebRTC Arena
          </h1>
        </div>

        {/* Role Switch Pills */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={handleSwitchToHost}
            className={`ink-btn rounded-lg px-3 py-1 text-[11px] font-black uppercase ${
              role === "host" ? "bg-[#f5b935] text-[#111]" : "bg-[#29221c] text-white"
            }`}
          >
            Host Match
          </button>
          <button
            onClick={() => {
              peerManager.destroy();
              setRole("guest");
              setStatus("idle");
              setStatusDetail("Enter a 6-character Room Code or scan Host QR");
            }}
            className={`ink-btn rounded-lg px-3 py-1 text-[11px] font-black uppercase ${
              role === "guest" ? "bg-[#1ea87c] text-[#111]" : "bg-[#29221c] text-white"
            }`}
          >
            Join Room
          </button>
        </div>

        {/* Live Status Pill + iOS Tip + Fullscreen */}
        <div className="flex items-center gap-1.5">
          <IOSFullscreenTip />
          <div
            data-testid="p2p-status"
            className={`flex items-center gap-1.5 rounded-lg border-2 border-[#111] px-2.5 py-1 text-[11px] font-black ${
              status === "connected"
                ? "bg-[#22c55e] text-[#111]"
                : status === "error"
                ? "bg-[#ef4444] text-white"
                : "bg-[#2b241d] text-[#ffd166]"
            }`}
          >
            {status === "connected" ? <Wifi className="h-3.5 w-3.5" /> : <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>
              {status === "connected"
                ? `${transport === "relay" ? "RELAY" : "P2P"} CONNECTED${rtt ? ` (${rtt}ms)` : ""}`
                : status.toUpperCase()}
            </span>
          </div>
          <FullscreenButton />
        </div>
      </header>

      {/* Main Split Lobby */}
      <div className="no-scrollbar grid min-h-0 flex-1 grid-cols-12 gap-2.5 overflow-y-auto p-2.5">
        {/* Left: QR Code / Room Join Panel */}
        <div className="ink-panel col-span-5 flex flex-col items-center justify-between rounded-2xl bg-[#1d1712] p-2.5 text-center">
          {role === "host" ? (
            <>
              <div className="text-[10px] font-black uppercase tracking-wider text-[#f5b935]">
                Scan With Any Phone Camera
              </div>

              <div
                data-testid="qr-code-box"
                className="my-1 flex items-center justify-center rounded-xl border-2 border-[#111] bg-white p-2 shadow-lg"
              >
                {joinUrl ? (
                  <QRCodeSVG value={joinUrl} size={126} level="M" includeMargin={false} />
                ) : (
                  <div className="flex h-[126px] w-[126px] items-center justify-center text-xs font-bold text-[#111]">
                    Generating QR...
                  </div>
                )}
              </div>

              <div className="w-full">
                <div className="flex items-center justify-center gap-2">
                  <span className="text-[10px] font-bold uppercase text-white/60">ROOM CODE</span>
                  <span
                    data-testid="room-code-value"
                    className="rounded-lg border-2 border-[#111] bg-[#111] px-2.5 py-0.5 font-mono text-base font-black tracking-[0.2em] text-[#ffd166]"
                  >
                    {roomCode || "......"}
                  </span>
                  {(status === "error" || status === "disconnected") && (
                    <button
                      data-testid="btn-retry-host"
                      onClick={handleSwitchToHost}
                      className="ink-btn flex items-center gap-1 rounded-lg bg-[#f5b935] px-2 py-1 text-[10px] font-black text-[#111]"
                    >
                      <RefreshCw className="h-3 w-3" /> RETRY
                    </button>
                  )}
                </div>
                <button
                  data-testid="btn-copy-join-url"
                  onClick={handleCopyLink}
                  className="ink-btn mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#2e261f] py-1.5 text-[11px] font-black text-white hover:bg-[#3c3229]"
                >
                  {copiedUrl ? <Check className="h-3.5 w-3.5 text-[#4ade80]" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedUrl ? "JOIN URL COPIED!" : "COPY DIRECT JOIN LINK"}
                </button>
                <div data-testid="join-url-hidden" className="mt-1 truncate text-[9px] text-white/45">
                  {joinUrl}
                </div>
              </div>
            </>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-[#111] bg-[#1ea87c] text-[#111]">
                <Users className="h-6 w-6" />
              </div>
              <div className="text-sm font-black uppercase text-[#3fe0a8]">Join Friend&apos;s Room</div>
              <div className="flex w-full gap-2">
                <input
                  data-testid="input-room-code"
                  type="text"
                  maxLength={8}
                  placeholder="ROOM CODE"
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                  className="flex-1 rounded-xl border-2 border-[#111] bg-[#120e0b] px-3 py-2 text-center font-mono text-base font-black tracking-widest text-[#ffd166] outline-none focus:border-[#3fe0a8]"
                />
                <button
                  data-testid="btn-connect-room"
                  onClick={() => handleJoinManual(false)}
                  className="ink-btn rounded-xl bg-[#1ea87c] px-4 py-2 text-xs font-black text-[#111]"
                >
                  JOIN
                </button>
              </div>
              <p className="text-xs text-[#e6dac3]/80 leading-snug">{statusDetail}</p>
              {(status === "error" || status === "disconnected" || status === "connecting") && (joinInput || roomCode) && (
                <div className="flex items-center gap-2">
                  <button
                    data-testid="btn-retry-join"
                    onClick={() => handleJoinManual(false)}
                    className="ink-btn flex items-center gap-1 rounded-xl bg-[#f5b935] px-3 py-1.5 text-[10px] font-black uppercase text-[#111]"
                  >
                    <RefreshCw className="h-3 w-3" /> RETRY
                  </button>
                  <button
                    data-testid="btn-force-relay"
                    onClick={() => handleJoinManual(true)}
                    className="ink-btn flex items-center gap-1 rounded-xl bg-[#2563eb] px-3 py-1.5 text-[10px] font-black uppercase text-white"
                  >
                    <Wifi className="h-3 w-3" /> CELLULAR RELAY
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Match Configuration & Ready Launch */}
        <div className="ink-panel col-span-7 flex flex-col justify-between rounded-2xl bg-[#1d1712] p-3">
          <div className="flex flex-col gap-2.5">
            {/* Players Connected Banner */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border-2 border-[#111] bg-[#17253b] p-2">
                <div className="text-[9px] font-black uppercase text-[#60a5fa]">LEFT CASTLE (HOST)</div>
                <div className="truncate text-xs font-black text-white">
                  {role === "host" ? progress.playerName : hostName}
                </div>
              </div>
              <div className="rounded-xl border-2 border-[#111] bg-[#361919] p-2">
                <div className="text-[9px] font-black uppercase text-[#f87171]">RIGHT CASTLE (GUEST)</div>
                <div data-testid="guest-slot-name" className="truncate text-xs font-black text-white">
                  {role === "guest"
                    ? progress.playerName
                    : opponentName || "Waiting for Player 2..."}
                </div>
              </div>
            </div>

            {/* Fairness Mode Toggle */}
            <div>
              <div className="mb-1 flex items-center gap-1.5 text-[10px] font-black uppercase text-[#f5b935]">
                <Scale className="h-3.5 w-3.5" /> Match Fairness
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  disabled={role !== "host"}
                  onClick={() => updateHostSetting(arena, "balanced", matchMode)}
                  className={`ink-btn rounded-xl p-2 text-left ${
                    fairness === "balanced" ? "bg-[#1ea87c] text-[#111]" : "bg-[#29211a] text-white/80"
                  }`}
                >
                  <div className="text-xs font-black">Balanced Mode (Default)</div>
                  <div className="text-[10px] font-bold opacity-80">Equal Lv.5 Tech-2 footing for friends</div>
                </button>
                <button
                  disabled={role !== "host"}
                  onClick={() => updateHostSetting(arena, "unlocked", matchMode)}
                  className={`ink-btn rounded-xl p-2 text-left ${
                    fairness === "unlocked" ? "bg-[#f5b935] text-[#111]" : "bg-[#29211a] text-white/80"
                  }`}
                >
                  <div className="text-xs font-black">Bring-Your-Army</div>
                  <div className="text-[10px] font-bold opacity-80">Clash with your upgraded Tech-3 units</div>
                </button>
              </div>
            </div>

            {/* Arena & Mode Row */}
            <div className="flex flex-col gap-2">
              <div>
                <div className="mb-1 flex items-center justify-between text-[10px] font-black uppercase text-white/65">
                  <span>Battlefield Arena (7 Realms)</span>
                  <span className="text-[#ffd166]">{ARENAS[arena].name}</span>
                </div>
                <div className="no-scrollbar flex gap-1 overflow-x-auto pb-0.5">
                  {ARENA_ORDER.map((aid) => (
                    <button
                      key={aid}
                      data-testid={`lobby-arena-${aid}`}
                      disabled={role !== "host"}
                      onClick={() => updateHostSetting(aid, fairness, matchMode)}
                      className={`ink-btn shrink-0 rounded-lg px-2 py-1 text-[9px] font-black uppercase ${
                        arena === aid ? "bg-[#f5b935] text-[#111]" : "bg-[#29211a] text-white/75"
                      }`}
                    >
                      {ARENAS[aid].shortName}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1 text-[10px] font-black uppercase text-white/65">Battle Mode</div>
                <div className="flex gap-1.5">
                  <button
                    disabled={role !== "host"}
                    onClick={() => updateHostSetting(arena, fairness, "pvp_castle")}
                    className={`ink-btn flex flex-1 items-center justify-center gap-1 rounded-lg py-1.5 text-[10px] font-black uppercase ${
                      matchMode === "pvp_castle" ? "bg-[#d93829] text-white" : "bg-[#29211a] text-white/75"
                    }`}
                  >
                    <Swords className="h-3 w-3" /> Castle War
                  </button>
                  <button
                    disabled={role !== "host"}
                    onClick={() => updateHostSetting(arena, fairness, "pvp_hero")}
                    className={`ink-btn flex flex-1 items-center justify-center gap-1 rounded-lg py-1.5 text-[10px] font-black uppercase ${
                      matchMode === "pvp_hero" ? "bg-[#d93829] text-white" : "bg-[#29211a] text-white/75"
                    }`}
                  >
                    <Flame className="h-3 w-3" /> Hero Duel
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Launch / Waiting Button */}
          <div className="mt-2">
            {role === "host" ? (
              <button
                data-testid="btn-start-2p-match"
                disabled={status !== "connected"}
                onClick={handleLaunchBattle}
                className="ink-btn w-full rounded-xl bg-gradient-to-r from-[#f5b935] to-[#e86f25] py-2.5 text-sm font-black uppercase tracking-wider text-[#111] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {status === "connected" ? "⚔️ START 2-PLAYER BATTLE!" : "WAITING FOR PLAYER 2 TO SCAN QR..."}
              </button>
            ) : (
              <div className="rounded-xl border-2 border-[#111] bg-[#14100d] py-2.5 text-center text-xs font-black text-[#3fe0a8]">
                {status === "connected"
                  ? "✓ CONNECTED TO HOST — WAITING FOR HOST TO START MATCH!"
                  : statusDetail}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
