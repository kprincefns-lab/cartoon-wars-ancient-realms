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

export type PeerConnectionStatus = "idle" | "initializing" | "waiting" | "connecting" | "connected" | "error" | "disconnected";

export interface PeerEvents {
  onStatusChange?: (status: PeerConnectionStatus, detail?: string) => void;
  onHostMessage?: (msg: HostMessage) => void;
  onClientMessage?: (msg: ClientMessage) => void;
  onRttUpdate?: (rttMs: number) => void;
}

export class WebRTCPeerManager {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private role: "host" | "guest" | null = null;
  private events: PeerEvents;
  private pingInterval: ReturnType<typeof setInterval> | null = null;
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

  isConnected(): boolean {
    return Boolean(this.conn && this.conn.open);
  }

  async hostRoom(preferredCode?: string): Promise<string> {
    this.destroy();
    this.role = "host";
    this.roomCode = (preferredCode || generateRoomCode()).toUpperCase();
    const peerId = roomCodeToPeerId(this.roomCode);
    this.events.onStatusChange?.("initializing", "Opening WebRTC host room...");

    const { default: PeerClass } = await import("peerjs");

    return new Promise<string>((resolve, reject) => {
      const peer = new PeerClass(peerId, {
        debug: 0,
        config: {
          iceServers: [
            { urls: "stun:stun.l.google.com:19302" },
            { urls: "stun:stun1.l.google.com:19302" },
            { urls: "stun:global.stun.twilio.com:3478" },
          ],
        },
      });
      this.peer = peer;

      peer.on("open", () => {
        this.events.onStatusChange?.("waiting", `Room ${this.roomCode} ready — scan QR to join!`);
        resolve(this.roomCode);
      });

      peer.on("connection", (connection) => {
        if (this.conn && this.conn.open) {
          connection.close();
          return;
        }
        this.bindConnection(connection);
      });

      peer.on("error", (err) => {
        this.events.onStatusChange?.("error", err?.message || "WebRTC Host error");
        reject(err);
      });

      peer.on("disconnected", () => {
        this.events.onStatusChange?.("disconnected", "Signaling server disconnected");
      });
    });
  }

  async joinRoom(code: string): Promise<void> {
    this.destroy();
    this.role = "guest";
    this.roomCode = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const targetPeerId = roomCodeToPeerId(this.roomCode);
    this.events.onStatusChange?.("connecting", `Connecting to room ${this.roomCode}...`);

    const { default: PeerClass } = await import("peerjs");

    return new Promise<void>((resolve, reject) => {
      const peer = new PeerClass({
        debug: 0,
        config: {
          iceServers: [
            { urls: "stun:stun.l.google.com:19302" },
            { urls: "stun:stun1.l.google.com:19302" },
            { urls: "stun:global.stun.twilio.com:3478" },
          ],
        },
      });
      this.peer = peer;

      let settled = false;
      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.events.onStatusChange?.("error", "Connection timed out. Check the Room Code or QR link.");
          reject(new Error("Connection timeout"));
        }
      }, 16000);

      peer.on("open", () => {
        const connection = peer.connect(targetPeerId, { reliable: true, serialization: "json" });
        this.bindConnection(connection, () => {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            resolve();
          }
        });
      });

      peer.on("error", (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          this.events.onStatusChange?.("error", err?.message || "Could not join room");
          reject(err);
        }
      });
    });
  }

  private bindConnection(connection: DataConnection, onOpenCb?: () => void) {
    this.conn = connection;

    connection.on("open", () => {
      this.events.onStatusChange?.("connected", "Connected via WebRTC!");
      if (this.role === "guest") {
        this.startPingLoop();
      }
      onOpenCb?.();
    });

    connection.on("data", (raw) => {
      if (!raw || typeof raw !== "object") return;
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
      this.stopPingLoop();
      this.events.onStatusChange?.("disconnected", "Opponent disconnected");
    });

    connection.on("error", (err) => {
      this.events.onStatusChange?.("error", err?.message || "DataChannel error");
    });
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
      this.conn.send(msg);
    }
  }

  sendToHost(msg: ClientMessage) {
    if (this.conn && this.conn.open) {
      this.conn.send(msg);
    }
  }

  destroy() {
    this.stopPingLoop();
    try {
      this.conn?.close();
    } catch {}
    try {
      this.peer?.destroy();
    } catch {}
    this.conn = null;
    this.peer = null;
    this.role = null;
  }
}
