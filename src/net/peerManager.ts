import type Peer from "peerjs";
import type { DataConnection } from "peerjs";
import { ClientMessage, HostMessage } from "@/game/types";

const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateRoomCode(len = 6): string {
  let out = "";
  for (let i = 0; i < len; i++) {
    out += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  }
  return out;
}

export function roomCodeToPeerId(code: string): string {
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return `cwar-${clean}`;
}

export type PeerConnectionStatus =
  | "idle"
  | "initializing"
  | "waiting"
  | "connecting"
  | "connected"
  | "error"
  | "disconnected";

export interface PeerEvents {
  onStatusChange?: (status: PeerConnectionStatus, detail?: string) => void;
  onHostMessage?: (msg: HostMessage) => void;
  onClientMessage?: (msg: ClientMessage) => void;
  onRttUpdate?: (rttMs: number) => void;
}

// Robust STUN + public TURN relays (UDP + TCP/443) so phone-to-phone works across Wi-Fi, 4G/5G cellular & symmetric NATs
const RTC_CONFIG: RTCConfiguration = {
  iceCandidatePoolSize: 4,
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" },
    { urls: "stun:global.stun.twilio.com:3478" },
    {
      urls: [
        "turn:openrelay.metered.ca:80",
        "turn:openrelay.metered.ca:443",
        "turn:openrelay.metered.ca:443?transport=tcp",
      ],
      username: "openrelayproject",
      credential: "openrelayproject",
    },
    {
      urls: [
        "turn:a.relay.metered.ca:80",
        "turn:a.relay.metered.ca:443?transport=tcp",
      ],
      username: "e8dd65b92f6c7a5f6f7d6e65",
      credential: "qF+K6cR8r8+2Z8kZ",
    },
  ],
};

export class WebRTCPeerManager {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private role: "host" | "guest" | null = null;
  private events: PeerEvents;
  private pingInterval: ReturnType<typeof setInterval> | null = null;
  private signalingReconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private sessionSeq = 0; // Prevents stale async PeerJS callbacks from clobbering active sessions
  private status: PeerConnectionStatus = "idle";
  private statusDetail = "";
  roomCode = "";

  constructor(events: PeerEvents) {
    this.events = events;
  }

  setEvents(events: PeerEvents) {
    this.events = events;
  }

  getRole() {
    return this.role;
  }

  getStatus() {
    return { status: this.status, detail: this.statusDetail };
  }

  isConnected(): boolean {
    return Boolean(this.conn && this.conn.open);
  }

  private emitStatus(status: PeerConnectionStatus, detail: string) {
    this.status = status;
    this.statusDetail = detail;
    this.events.onStatusChange?.(status, detail);
  }

  async hostRoom(preferredCode?: string): Promise<string> {
    this.destroy();
    const mySeq = ++this.sessionSeq;
    this.role = "host";
    this.roomCode = (preferredCode || generateRoomCode()).toUpperCase();
    const peerId = roomCodeToPeerId(this.roomCode);
    this.emitStatus("initializing", "Registering room with signaling server...");

    const { default: PeerClass } = await import("peerjs");
    if (mySeq !== this.sessionSeq) return this.roomCode;

    return new Promise<string>((resolve, reject) => {
      let settled = false;
      const peer = new PeerClass(peerId, {
        debug: 0,
        secure: true,
        pingInterval: 10000,
        config: RTC_CONFIG,
      });
      this.peer = peer;

      const openTimeout = setTimeout(() => {
        if (!settled && mySeq === this.sessionSeq) {
          settled = true;
          this.emitStatus("error", "Signaling server timed out. Tap Retry to open a new room.");
          reject(new Error("Host signaling timeout"));
        }
      }, 14000);

      peer.on("open", () => {
        if (mySeq !== this.sessionSeq) return;
        clearTimeout(openTimeout);
        if (!this.isConnected()) {
          this.emitStatus("waiting", `Room ${this.roomCode} ready — scan QR to join!`);
        }
        if (!settled) {
          settled = true;
          resolve(this.roomCode);
        }
      });

      peer.on("connection", (connection) => {
        if (mySeq !== this.sessionSeq) {
          try {
            connection.close();
          } catch {}
          return;
        }
        // Replace any dead/stale half-open connection cleanly; reject if already actively connected
        if (this.conn && this.conn.open) {
          try {
            connection.close();
          } catch {}
          return;
        }
        this.emitStatus("connecting", "Player 2 found! Negotiating WebRTC...");
        this.bindConnection(connection, mySeq);
      });

      peer.on("error", (err) => {
        if (mySeq !== this.sessionSeq) return;
        const errType = (err as { type?: string })?.type || "";
        // If room ID already taken, auto-regenerate a fresh code on initial setup
        if (errType === "unavailable-id" && !settled && !preferredCode) {
          clearTimeout(openTimeout);
          settled = true;
          this.hostRoom(generateRoomCode()).then(resolve).catch(reject);
          return;
        }
        // Don't kill an already-open P2P DataChannel on transient signaling errors!
        if (this.isConnected() && (errType === "network" || errType === "server-error" || errType === "socket-error")) {
          this.scheduleSignalingReconnect(mySeq);
          return;
        }
        clearTimeout(openTimeout);
        this.emitStatus("error", this.friendlyError(err));
        if (!settled) {
          settled = true;
          reject(err);
        }
      });

      peer.on("disconnected", () => {
        if (mySeq !== this.sessionSeq) return;
        // Keep active P2P battle/lobby alive even if signaling WebSocket blips!
        if (!this.isConnected()) {
          this.emitStatus("initializing", "Reconnecting room to signaling server...");
        }
        this.scheduleSignalingReconnect(mySeq);
      });
    });
  }

  async joinRoom(code: string, attempt = 1): Promise<void> {
    const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (clean.length < 4) {
      this.emitStatus("error", "Please enter a valid 6-character Room Code.");
      throw new Error("Invalid room code");
    }

    if (attempt === 1) {
      this.destroy();
    } else {
      this.cleanupInternalOnly();
    }

    const mySeq = ++this.sessionSeq;
    this.role = "guest";
    this.roomCode = clean;
    const targetPeerId = roomCodeToPeerId(clean);
    const maxAttempts = 3;

    this.emitStatus(
      "connecting",
      attempt === 1
        ? `Connecting to room ${clean}...`
        : `Retrying room ${clean} (attempt ${attempt}/${maxAttempts})...`
    );

    const { default: PeerClass } = await import("peerjs");
    if (mySeq !== this.sessionSeq) return;

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const peer = new PeerClass({
        debug: 0,
        secure: true,
        pingInterval: 10000,
        config: RTC_CONFIG,
      });
      this.peer = peer;

      const attemptTimeoutMs = attempt === 1 ? 11000 : 13000;
      const timeout = setTimeout(() => {
        if (settled || mySeq !== this.sessionSeq) return;
        settled = true;
        if (attempt < maxAttempts) {
          this.joinRoom(clean, attempt + 1).then(resolve).catch(reject);
        } else {
          this.emitStatus(
            "error",
            `Could not reach room ${clean}. Make sure Host is open in the QR Lobby, then tap Retry.`
          );
          reject(new Error("Connection timeout"));
        }
      }, attemptTimeoutMs);

      const retryOrFail = (err: unknown) => {
        if (settled || mySeq !== this.sessionSeq) return;
        clearTimeout(timeout);
        settled = true;
        if (attempt < maxAttempts) {
          setTimeout(() => {
            if (mySeq !== this.sessionSeq) return;
            this.joinRoom(clean, attempt + 1).then(resolve).catch(reject);
          }, 1100);
        } else {
          this.emitStatus("error", this.friendlyError(err));
          reject(err);
        }
      };

      peer.on("open", () => {
        if (mySeq !== this.sessionSeq || settled) return;
        this.emitStatus("connecting", `Room ${clean} located — opening WebRTC tunnel...`);
        const connection = peer.connect(targetPeerId, {
          reliable: true,
          serialization: "json",
        });
        this.bindConnection(
          connection,
          mySeq,
          () => {
            if (!settled && mySeq === this.sessionSeq) {
              settled = true;
              clearTimeout(timeout);
              resolve();
            }
          },
          (iceErr) => {
            retryOrFail(iceErr);
          }
        );
      });

      peer.on("error", (err) => {
        if (mySeq !== this.sessionSeq) return;
        // If already connected via P2P DataChannel, ignore transient signaling errors
        if (this.isConnected()) return;
        retryOrFail(err);
      });

      peer.on("disconnected", () => {
        if (mySeq !== this.sessionSeq) return;
        if (this.isConnected()) {
          this.scheduleSignalingReconnect(mySeq);
        }
      });
    });
  }

  private scheduleSignalingReconnect(mySeq: number) {
    if (this.signalingReconnectTimer) clearTimeout(this.signalingReconnectTimer);
    this.signalingReconnectTimer = setTimeout(() => {
      if (mySeq !== this.sessionSeq || !this.peer || this.peer.destroyed) return;
      try {
        if (this.peer.disconnected) {
          this.peer.reconnect();
        }
      } catch {
        // Ignore reconnect error; next error handler will handle
      }
    }, 1500);
  }

  private bindConnection(
    connection: DataConnection,
    mySeq: number,
    onOpenCb?: () => void,
    onFailCb?: (err: Error) => void
  ) {
    this.conn = connection;

    // Monitor underlying RTCPeerConnection ICE state for early NAT/firewall failure detection
    const attachIceMonitor = () => {
      const pc = (connection as unknown as { peerConnection?: RTCPeerConnection }).peerConnection;
      if (!pc) return;
      pc.addEventListener("iceconnectionstatechange", () => {
        if (mySeq !== this.sessionSeq) return;
        if (pc.iceConnectionState === "failed") {
          if (!connection.open && onFailCb) {
            onFailCb(new Error("WebRTC ICE negotiation failed (NAT/firewall blocked)"));
          } else if (connection.open) {
            this.emitStatus("disconnected", "WebRTC tunnel lost — tap Retry to reconnect.");
          }
        }
      });
    };
    attachIceMonitor();
    setTimeout(attachIceMonitor, 250);

    connection.on("open", () => {
      if (mySeq !== this.sessionSeq) return;
      this.emitStatus("connected", "Connected via WebRTC!");
      if (this.role === "guest") {
        this.startPingLoop();
      }
      onOpenCb?.();
    });

    connection.on("data", (raw) => {
      if (mySeq !== this.sessionSeq || !raw || typeof raw !== "object") return;
      if (this.role === "host") {
        const msg = raw as ClientMessage;
        if (msg.type === "PING") {
          this.sendToGuest({ type: "PONG", t: msg.t });
          return;
        }
        this.events.onClientMessage?.(msg);
      } else {
        const msg = raw as HostMessage;
        if (msg.type === "PONG") {
          const rtt = Math.max(1, Math.round(performance.now() - msg.t));
          this.events.onRttUpdate?.(rtt);
          return;
        }
        this.events.onHostMessage?.(msg);
      }
    });

    connection.on("close", () => {
      if (mySeq !== this.sessionSeq) return;
      this.stopPingLoop();
      this.conn = null;
      if (this.role === "host" && this.peer && !this.peer.destroyed) {
        this.emitStatus("waiting", `Player 2 left — Room ${this.roomCode} still open for rejoin.`);
      } else {
        this.emitStatus("disconnected", "Opponent disconnected.");
      }
    });

    connection.on("error", (err) => {
      if (mySeq !== this.sessionSeq) return;
      if (!connection.open && onFailCb) {
        onFailCb(err instanceof Error ? err : new Error(String(err)));
      } else {
        this.emitStatus("error", this.friendlyError(err));
      }
    });
  }

  private friendlyError(err: unknown): string {
    const e = err as { type?: string; message?: string } | undefined;
    const type = e?.type || "";
    if (type === "peer-unavailable") {
      return `Room ${this.roomCode} not found. Check the code or make sure Host is still in the Lobby.`;
    }
    if (type === "network" || type === "server-error" || type === "socket-error") {
      return "Signaling network hiccup. Check internet connection and tap Retry.";
    }
    if (type === "browser-incompatible") {
      return "This browser does not support WebRTC. Try Safari or Chrome.";
    }
    return e?.message || "Connection interrupted. Tap Retry.";
  }

  private startPingLoop() {
    this.stopPingLoop();
    this.pingInterval = setInterval(() => {
      if (this.isConnected()) {
        this.sendToHost({ type: "PING", t: performance.now() });
      }
    }, 2500);
  }

  private stopPingLoop() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  sendToGuest(msg: HostMessage) {
    if (this.conn && this.conn.open) {
      try {
        this.conn.send(msg);
      } catch {}
    }
  }

  sendToHost(msg: ClientMessage) {
    if (this.conn && this.conn.open) {
      try {
        this.conn.send(msg);
      } catch {}
    }
  }

  private cleanupInternalOnly() {
    this.stopPingLoop();
    if (this.signalingReconnectTimer) {
      clearTimeout(this.signalingReconnectTimer);
      this.signalingReconnectTimer = null;
    }
    try {
      this.conn?.close();
    } catch {}
    try {
      this.peer?.destroy();
    } catch {}
    this.conn = null;
    this.peer = null;
  }

  destroy() {
    this.sessionSeq += 1;
    this.cleanupInternalOnly();
    this.role = null;
    this.status = "idle";
    this.statusDetail = "";
  }
}
