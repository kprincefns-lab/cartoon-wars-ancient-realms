import type Peer from "peerjs";
import type { DataConnection } from "peerjs";
import { ClientMessage, HostMessage } from "@/game/types";
import { WssRelayClient } from "./wssRelay";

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

export type TransportKind = "none" | "p2p" | "relay";

export interface PeerEvents {
  onStatusChange?: (status: PeerConnectionStatus, detail?: string, transport?: TransportKind) => void;
  onHostMessage?: (msg: HostMessage) => void;
  onClientMessage?: (msg: ClientMessage) => void;
  onRttUpdate?: (rttMs: number) => void;
}

// Fast, verified STUN servers only (removed dead TURN credentials that stalled mobile ICE gathering for 15s;
// cellular symmetric NATs seamlessly use our TLS WSS Relay transport over port 443/8084!).
const RTC_CONFIG: RTCConfiguration = {
  iceCandidatePoolSize: 4,
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" },
    { urls: "stun:global.stun.twilio.com:3478" },
  ],
};

function relayTopics(code: string) {
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return {
    c2h: `cwar/v2/${clean}/c2h`,
    h2c: `cwar/v2/${clean}/h2c`,
  };
}

export class WebRTCPeerManager {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private relay: WssRelayClient | null = null;
  private activeTransport: TransportKind = "none";
  private role: "host" | "guest" | null = null;
  private events: PeerEvents;
  private pingInterval: ReturnType<typeof setInterval> | null = null;
  private signalingReconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private sessionSeq = 0;
  private status: PeerConnectionStatus = "idle";
  private statusDetail = "";
  private lastRemoteActivityMs = 0;
  private hostRelayGuestConnected = false;
  private guestRelayConnected = false;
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

  getTransport(): TransportKind {
    return this.activeTransport;
  }

  getStatus() {
    return { status: this.status, detail: this.statusDetail, transport: this.activeTransport };
  }

  isConnected(): boolean {
    if (this.activeTransport === "p2p") {
      return Boolean(this.conn && this.conn.open);
    }
    if (this.activeTransport === "relay") {
      return Boolean(this.relay?.isOpen() && (this.role === "host" ? this.hostRelayGuestConnected : this.guestRelayConnected));
    }
    return false;
  }

  private emitStatus(status: PeerConnectionStatus, detail: string) {
    this.status = status;
    this.statusDetail = detail;
    this.events.onStatusChange?.(status, detail, this.activeTransport);
  }

  async hostRoom(preferredCode?: string): Promise<string> {
    this.destroy();
    const mySeq = ++this.sessionSeq;
    this.role = "host";
    this.roomCode = (preferredCode || generateRoomCode()).toUpperCase();
    const peerId = roomCodeToPeerId(this.roomCode);
    const topics = relayTopics(this.roomCode);

    this.emitStatus("initializing", "Opening room (P2P + Cellular Relay)...");

    // 1. Start WSS Cellular Relay listener in parallel so ANY phone on 4G/5G/CGNAT can connect even if WebRTC ICE fails!
    const relay = new WssRelayClient();
    this.relay = relay;
    const relayReadyPromise = relay
      .connect(
        topics.c2h,
        (raw) => {
          if (mySeq !== this.sessionSeq || !raw || typeof raw !== "object") return;
          this.handleIncomingClientPayload(raw as ClientMessage, "relay");
        },
        () => {
          if (mySeq !== this.sessionSeq) return;
          if (this.activeTransport === "relay" && this.hostRelayGuestConnected) {
            this.hostRelayGuestConnected = false;
            this.activeTransport = "none";
            this.emitStatus("disconnected", "Relay connection interrupted.");
          }
        }
      )
      .catch(() => {});

    // 2. Start WebRTC PeerJS listener in parallel for ~10ms LAN/Wi-Fi P2P
    const { default: PeerClass } = await import("peerjs");
    if (mySeq !== this.sessionSeq) return this.roomCode;

    return new Promise<string>((resolve, reject) => {
      let settled = false;
      const markReady = () => {
        if (mySeq !== this.sessionSeq) return;
        if (!this.isConnected()) {
          this.emitStatus("waiting", `Room ${this.roomCode} ready — scan QR on any phone or tablet!`);
        }
        if (!settled) {
          settled = true;
          resolve(this.roomCode);
        }
      };

      // If WSS Relay opens quickly even while PeerJS is still handshaking, Host room is already joinable!
      relayReadyPromise.then(() => {
        if (relay.isOpen() && !settled && mySeq === this.sessionSeq) {
          setTimeout(() => {
            if (!settled && mySeq === this.sessionSeq) markReady();
          }, 900);
        }
      });

      const peer = new PeerClass(peerId, {
        debug: 0,
        secure: true,
        pingInterval: 10000,
        config: RTC_CONFIG,
      });
      this.peer = peer;

      const openTimeout = setTimeout(() => {
        if (!settled && mySeq === this.sessionSeq) {
          if (relay.isOpen()) {
            markReady();
          } else {
            settled = true;
            this.emitStatus("error", "Signaling timed out. Tap Retry to open a new room.");
            reject(new Error("Host signaling timeout"));
          }
        }
      }, 12000);

      peer.on("open", () => {
        clearTimeout(openTimeout);
        markReady();
      });

      peer.on("connection", (connection) => {
        if (mySeq !== this.sessionSeq) {
          try {
            connection.close();
          } catch {}
          return;
        }
        // FIX ZOMBIE CONNECTIONS: If a previous tablet/phone closed its tab silently (stale > 4s),
        // cleanly replace the dead zombie connection so the new phone connects immediately!
        const staleMs = Date.now() - this.lastRemoteActivityMs;
        if (this.conn && this.conn.open && this.lastRemoteActivityMs > 0 && staleMs < 4500) {
          // Active live peer already connected — close duplicate
          try {
            connection.close();
          } catch {}
          return;
        }
        if (this.conn) {
          try {
            this.conn.close();
          } catch {}
          this.conn = null;
        }
        this.emitStatus("connecting", "Player 2 joining via WebRTC...");
        this.bindP2PConnection(connection, mySeq);
      });

      peer.on("error", (err) => {
        if (mySeq !== this.sessionSeq) return;
        const errType = (err as { type?: string })?.type || "";
        if (errType === "unavailable-id" && !settled && !preferredCode) {
          clearTimeout(openTimeout);
          settled = true;
          this.hostRoom(generateRoomCode()).then(resolve).catch(reject);
          return;
        }
        // If WSS Relay is open or we're already connected, do NOT error out Host!
        if (this.isConnected() || relay.isOpen()) {
          this.scheduleSignalingReconnect(mySeq);
          if (!settled) markReady();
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
        this.scheduleSignalingReconnect(mySeq);
      });
    });
  }

  async joinRoom(code: string, options?: { forceRelay?: boolean }): Promise<void> {
    const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (clean.length < 4) {
      this.emitStatus("error", "Please enter a valid 6-character Room Code.");
      throw new Error("Invalid room code");
    }

    this.destroy();
    const mySeq = ++this.sessionSeq;
    this.role = "guest";
    this.roomCode = clean;

    if (options?.forceRelay) {
      return this.connectGuestViaRelay(clean, mySeq);
    }

    // Try fast WebRTC P2P first (4.5s window), then AUTOMATICALLY switch to Cellular WSS Relay if carrier NAT blocks P2P!
    this.emitStatus("connecting", `Connecting to room ${clean} (P2P)...`);
    try {
      await this.tryGuestP2P(clean, mySeq, 4500);
      return;
    } catch {
      if (mySeq !== this.sessionSeq) return;
      // Cleanly close stalled WebRTC attempt and auto-fallback to NAT-proof Cellular WSS Relay!
      this.cleanupP2POnly();
      this.emitStatus("connecting", `NAT detected — switching room ${clean} to Cellular Relay...`);
      return this.connectGuestViaRelay(clean, mySeq);
    }
  }

  private async tryGuestP2P(clean: string, mySeq: number, timeoutMs: number): Promise<void> {
    const targetPeerId = roomCodeToPeerId(clean);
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

      const timer = setTimeout(() => {
        if (!settled && mySeq === this.sessionSeq) {
          settled = true;
          reject(new Error("P2P timeout — falling back to relay"));
        }
      }, timeoutMs);

      const fail = (err: unknown) => {
        if (!settled && mySeq === this.sessionSeq) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      };

      peer.on("open", () => {
        if (mySeq !== this.sessionSeq || settled) return;
        const connection = peer.connect(targetPeerId, {
          reliable: true,
          serialization: "json",
        });
        this.bindP2PConnection(
          connection,
          mySeq,
          () => {
            if (!settled && mySeq === this.sessionSeq) {
              settled = true;
              clearTimeout(timer);
              resolve();
            }
          },
          (iceErr) => fail(iceErr)
        );
      });

      peer.on("error", (err) => {
        if (mySeq !== this.sessionSeq) return;
        if (this.isConnected()) return;
        fail(err);
      });
    });
  }

  private async connectGuestViaRelay(clean: string, mySeq: number): Promise<void> {
    const topics = relayTopics(clean);
    const relay = new WssRelayClient();
    this.relay = relay;

    await relay.connect(
      topics.h2c,
      (raw) => {
        if (mySeq !== this.sessionSeq || !raw || typeof raw !== "object") return;
        this.handleIncomingHostPayload(raw as HostMessage);
      },
      () => {
        if (mySeq !== this.sessionSeq) return;
        if (this.activeTransport === "relay") {
          this.guestRelayConnected = false;
          this.activeTransport = "none";
          this.emitStatus("disconnected", "Cellular Relay disconnected. Tap Retry.");
        }
      }
    );

    if (mySeq !== this.sessionSeq) {
      relay.close();
      return;
    }

    // Verify Host is alive on this room code by sending PING and awaiting PONG (up to 7s)
    this.activeTransport = "relay";
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const sendProbe = () => {
        if (mySeq === this.sessionSeq && relay.isOpen()) {
          relay.publish(topics.c2h, { type: "PING", t: performance.now() } satisfies ClientMessage);
        }
      };

      const origOnRtt = this.events.onRttUpdate;
      const checkTimer = setInterval(() => {
        if (this.guestRelayConnected) {
          if (!settled) {
            settled = true;
            clearInterval(checkTimer);
            clearTimeout(failTimer);
            resolve();
          }
        } else {
          sendProbe();
        }
      }, 900);

      const failTimer = setTimeout(() => {
        if (!settled && mySeq === this.sessionSeq) {
          settled = true;
          clearInterval(checkTimer);
          this.activeTransport = "none";
          relay.close();
          this.emitStatus(
            "error",
            `Room ${clean} did not respond. Make sure Host is open in the QR Lobby, then tap Retry.`
          );
          reject(new Error("Relay host timeout"));
        }
      }, 7500);

      // Keep existing RTT callback intact
      void origOnRtt;
      sendProbe();
    });
  }

  private handleIncomingClientPayload(msg: ClientMessage, via: "p2p" | "relay") {
    this.lastRemoteActivityMs = Date.now();

    if (via === "relay") {
      // Promote relay to active transport if P2P isn't actively open
      if (this.activeTransport !== "p2p" || !this.conn?.open) {
        const wasConnected = this.hostRelayGuestConnected;
        this.activeTransport = "relay";
        this.hostRelayGuestConnected = true;
        if (!wasConnected) {
          this.emitStatus("connected", "Connected via Cellular Relay!");
        }
      }
    }

    if (msg.type === "PING") {
      this.sendToGuest({ type: "PONG", t: msg.t });
      return;
    }
    this.events.onClientMessage?.(msg);
  }

  private handleIncomingHostPayload(msg: HostMessage) {
    this.lastRemoteActivityMs = Date.now();
    if (this.activeTransport === "relay" && !this.guestRelayConnected) {
      this.guestRelayConnected = true;
      this.emitStatus("connected", "Connected via Cellular Relay!");
      this.startPingLoop();
    }
    if (msg.type === "PONG") {
      const rtt = Math.max(1, Math.round(performance.now() - msg.t));
      this.events.onRttUpdate?.(rtt);
      return;
    }
    this.events.onHostMessage?.(msg);
  }

  private scheduleSignalingReconnect(mySeq: number) {
    if (this.signalingReconnectTimer) clearTimeout(this.signalingReconnectTimer);
    this.signalingReconnectTimer = setTimeout(() => {
      if (mySeq !== this.sessionSeq || !this.peer || this.peer.destroyed) return;
      try {
        if (this.peer.disconnected) {
          this.peer.reconnect();
        }
      } catch {}
    }, 1500);
  }

  private bindP2PConnection(
    connection: DataConnection,
    mySeq: number,
    onOpenCb?: () => void,
    onFailCb?: (err: Error) => void
  ) {
    this.conn = connection;

    const attachIceMonitor = () => {
      const pc = (connection as unknown as { peerConnection?: RTCPeerConnection }).peerConnection;
      if (!pc) return;
      pc.addEventListener("iceconnectionstatechange", () => {
        if (mySeq !== this.sessionSeq) return;
        if (pc.iceConnectionState === "failed") {
          if (!connection.open && onFailCb) {
            onFailCb(new Error("WebRTC ICE negotiation failed"));
          } else if (connection.open && this.activeTransport === "p2p") {
            this.emitStatus("disconnected", "WebRTC tunnel lost.");
          }
        }
      });
    };
    attachIceMonitor();
    setTimeout(attachIceMonitor, 250);

    connection.on("open", () => {
      if (mySeq !== this.sessionSeq) return;
      this.activeTransport = "p2p";
      this.lastRemoteActivityMs = Date.now();
      this.emitStatus("connected", "Connected via WebRTC P2P!");
      if (this.role === "guest") {
        this.startPingLoop();
      }
      onOpenCb?.();
    });

    connection.on("data", (raw) => {
      if (mySeq !== this.sessionSeq || !raw || typeof raw !== "object") return;
      if (this.role === "host") {
        this.handleIncomingClientPayload(raw as ClientMessage, "p2p");
      } else {
        this.handleIncomingHostPayload(raw as HostMessage);
      }
    });

    connection.on("close", () => {
      if (mySeq !== this.sessionSeq) return;
      this.stopPingLoop();
      this.conn = null;
      if (this.activeTransport === "p2p") {
        this.activeTransport = "none";
        if (this.role === "host" && (this.peer?.destroyed === false || this.relay?.isOpen())) {
          this.emitStatus("waiting", `Player 2 left — Room ${this.roomCode} still open for rejoin.`);
        } else {
          this.emitStatus("disconnected", "Opponent disconnected.");
        }
      }
    });

    connection.on("error", (err) => {
      if (mySeq !== this.sessionSeq) return;
      if (!connection.open && onFailCb) {
        onFailCb(err instanceof Error ? err : new Error(String(err)));
      } else if (this.activeTransport === "p2p") {
        this.emitStatus("error", this.friendlyError(err));
      }
    });
  }

  private friendlyError(err: unknown): string {
    const e = err as { type?: string; message?: string } | undefined;
    const type = e?.type || "";
    if (type === "peer-unavailable") {
      return `Room ${this.roomCode} not found. Check the code or make sure Host is in the Lobby.`;
    }
    if (type === "network" || type === "server-error" || type === "socket-error") {
      return "Network hiccup. Check internet connection and tap Retry.";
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
    if (this.activeTransport === "p2p" && this.conn && this.conn.open) {
      try {
        this.conn.send(msg);
      } catch {}
    } else if (this.activeTransport === "relay" && this.relay?.isOpen()) {
      this.relay.publish(relayTopics(this.roomCode).h2c, msg);
    }
  }

  sendToHost(msg: ClientMessage) {
    if (this.activeTransport === "p2p" && this.conn && this.conn.open) {
      try {
        this.conn.send(msg);
      } catch {}
    } else if (this.activeTransport === "relay" && this.relay?.isOpen()) {
      this.relay.publish(relayTopics(this.roomCode).c2h, msg);
    }
  }

  private cleanupP2POnly() {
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
    this.stopPingLoop();
    if (this.signalingReconnectTimer) {
      clearTimeout(this.signalingReconnectTimer);
      this.signalingReconnectTimer = null;
    }
    this.cleanupP2POnly();
    try {
      this.relay?.close();
    } catch {}
    this.relay = null;
    this.activeTransport = "none";
    this.hostRelayGuestConnected = false;
    this.guestRelayConnected = false;
    this.lastRemoteActivityMs = 0;
    this.role = null;
    this.status = "idle";
    this.statusDetail = "";
  }
}
