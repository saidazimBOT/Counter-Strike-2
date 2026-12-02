import * as THREE from "three";
import { io, type Socket } from "socket.io-client";
import { useGameStore, type ActorState } from "@/store/gameStore";
import { soundEngine } from "./sound";
import {
  runtimeState,
  spawnBurst,
  spawnDecal,
  spawnExplosion,
  spawnThrowable,
  spawnTracer,
  stopAllFiring,
} from "./runtime";
import type { Team, WeaponId } from "./weapons";

class NetworkManager {
  private socket: Socket | null = null;

  private getServerUrl() {
    if (typeof window === "undefined") return "http://localhost:3001";
    return process.env.NEXT_PUBLIC_SOCKET_URL || `http://${window.location.hostname}:3001`;
  }

  public connect(): Promise<Socket> {
    if (this.socket && this.socket.connected) {
      return Promise.resolve(this.socket);
    }

    return new Promise((resolve, reject) => {
      const socket = io(this.getServerUrl(), {
        transports: ["websocket", "polling"],
        timeout: 4500,
      });

      const onConnect = () => {
        this.socket = socket;
        this.bindListeners(socket);
        resolve(socket);
      };

      const onError = (err: Error) => {
        socket.disconnect();
        reject(err);
      };

      socket.once("connect", onConnect);
      socket.once("connect_error", onError);
    });
  }

  private bindListeners(socket: Socket) {
    socket.off("roomState");
    socket.off("remoteShot");
    socket.off("damageApplied");
    socket.off("remoteThrowable");
    socket.off("c4Planted");
    socket.off("c4Defused");
    socket.off("c4Exploded");
    socket.off("roundStarted");
    socket.off("roundEnded");
    socket.off("playerLeft");

    socket.on("roomState", (room) => {
      const store = useGameStore.getState();
      if (store.mode !== "multiplayer" || store.screen !== "playing") return;

      const nextActors: Record<string, ActorState> = {};
      for (const [id, p] of Object.entries(room.players as Record<string, ActorState>)) {
        nextActors[id] = {
          ...p,
          isLocal: id === store.localId,
        };
      }

      const localActor = nextActors[store.localId];
      store.applyNetworkSnapshot({
        round: room.round,
        ctScore: room.ctScore,
        tScore: room.tScore,
        phase: room.phase,
        roundTimeLeft: room.roundTimeLeft,
        buyTimeLeft: room.buyTimeLeft,
        roundWinner: room.roundWinner,
        roundEndReason: room.roundEndReason,
        c4Planted: room.c4Planted,
        c4Position: room.c4Position,
        c4Site: room.c4Site,
        c4Timer: room.c4Timer,
        c4Exploded: room.c4Exploded,
        actors: nextActors,
        hp: localActor ? localActor.hp : store.hp,
        armor: localActor ? localActor.armor : store.armor,
        alive: localActor ? localActor.alive : store.alive,
        money: localActor ? localActor.money : store.money,
      });
    });

    socket.on("remoteShot", ({ weaponId, start, end, wallNormal }) => {
      spawnTracer(start[0], start[1], start[2], end[0], end[1], end[2]);
      if (wallNormal) {
        spawnDecal(end[0], end[1], end[2], wallNormal[0], wallNormal[1], wallNormal[2]);
        spawnBurst(end[0], end[1], end[2], wallNormal[0], wallNormal[1], wallNormal[2], false);
      }
      const dist = Math.hypot(
        start[0] - runtimeState.playerPos.x,
        start[2] - runtimeState.playerPos.z
      );
      soundEngine.playGunshot(weaponId as WeaponId, Math.max(0.06, 1 - dist / 55));
    });

    socket.on(
      "damageApplied",
      ({
        targetId,
        attackerId,
        weapon,
        headshot,
        died,
        attackerName,
        attackerTeam,
        victimName,
        victimTeam,
        targetHp,
        targetArmor,
      }) => {
        const store = useGameStore.getState();
        if (targetId === store.localId) {
          runtimeState.damageFlash = 0.85;
          runtimeState.hudCallbacks.setDamageFlash?.(0.85);
          runtimeState.cameraShakeIntensity = Math.min(0.6, runtimeState.cameraShakeIntensity + 0.22);
          if (died) {
            stopAllFiring(true);
          }
          useGameStore.setState({
            hp: targetHp,
            armor: targetArmor,
            alive: !died,
            reloading: died ? false : store.reloading,
            adsActive: died ? false : store.adsActive,
          });
        }
        if (attackerId === store.localId) {
          runtimeState.hitmarkerUntil = performance.now() + 170;
          runtimeState.hitmarkerHeadshot = headshot;
          runtimeState.hudCallbacks.setHitmarker?.(true, headshot);
          soundEngine.playHitmarker(headshot);
        }
        if (died) {
          store.addKillFeed({
            attacker: attackerName,
            attackerTeam,
            victim: victimName,
            victimTeam,
            weapon,
            headshot,
          });
        }
      }
    );

    socket.on("remoteThrowable", (payload) => {
      spawnThrowable(
        payload.id,
        payload.type,
        payload.ownerId,
        payload.ownerTeam,
        payload.position[0],
        payload.position[1],
        payload.position[2],
        payload.velocity[0],
        payload.velocity[1],
        payload.velocity[2],
        payload.fuseLeft
      );
    });

    socket.on("c4Planted", ({ position, site }) => {
      soundEngine.playC4CountdownBeep(true);
      runtimeState.c4Timer = 40;
      runtimeState.lastSyncedC4Sec = 40;
      useGameStore.setState({
        c4Planted: true,
        c4Position: position,
        c4Site: site,
        c4Timer: 40,
      });
    });

    socket.on("c4Defused", () => {
      soundEngine.playDefuseComplete();
      useGameStore.setState({ c4Planted: false });
    });

    socket.on("c4Exploded", ({ position }) => {
      soundEngine.playExplosion();
      const pos = position || [0, 0, 0];
      spawnExplosion(pos[0], pos[1], pos[2], 3.2);
      useGameStore.setState({ c4Exploded: true, c4Planted: false });
    });

    socket.on("roundEnded", ({ winner }) => {
      const store = useGameStore.getState();
      soundEngine.playRoundEnd(winner === store.playerTeam);
    });

    socket.on("roundStarted", (room) => {
      const store = useGameStore.getState();
      const me = room.players?.[store.localId];
      if (!me) return;
      stopAllFiring(true);
      runtimeState.playerPos.set(me.position[0], me.position[1], me.position[2]);
      runtimeState.yaw = me.yaw;
      runtimeState.pitch = 0;

      const keptPrimary = store.alive && store.slots[1] ? store.slots[1] : "AssaultRifle_01";
      useGameStore.setState({
        playerTeam: me.team,
        hp: 100,
        alive: true,
        armor: me.armor,
        hasHelmet: me.hasHelmet,
        hasDefuseKit: me.hasDefuseKit,
        money: me.money,
        slots: {
          1: keptPrimary,
          2: "ModularPistol",
          3: "Hand_grenade",
          4: me.hasC4 ? "C4" : null,
        },
        activeSlot: 1,
        c4Planted: false,
        c4Exploded: false,
      });
    });

    socket.on("playerLeft", ({ id }) => {
      useGameStore.getState().removeActor(id);
    });
  }

  public async createRoom(playerName: string, team: Team) {
    const socket = await this.connect();
    return new Promise<{ ok: boolean; roomCode?: string; playerId?: string; room?: Record<string, unknown>; error?: string }>(
      (resolve) => {
        socket.emit("createRoom", { playerName, team }, (res: { ok: boolean; roomCode?: string; playerId?: string; room?: Record<string, unknown>; error?: string }) => resolve(res));
      }
    );
  }

  public async joinRoom(roomCode: string, playerName: string, team: Team) {
    const socket = await this.connect();
    return new Promise<{ ok: boolean; roomCode?: string; playerId?: string; room?: Record<string, unknown>; error?: string }>(
      (resolve) => {
        socket.emit("joinRoom", { roomCode, playerName, team }, (res: { ok: boolean; roomCode?: string; playerId?: string; room?: Record<string, unknown>; error?: string }) => resolve(res));
      }
    );
  }

  public sendPlayerState(payload: {
    position: [number, number, number];
    yaw: number;
    pitch: number;
    weaponId: WeaponId;
    isCrouching: boolean;
    money: number;
    armor: number;
    hasHelmet: boolean;
    hasDefuseKit: boolean;
  }) {
    this.socket?.emit("playerState", payload);
  }

  public sendShot(payload: {
    weaponId: WeaponId;
    start: [number, number, number];
    end: [number, number, number];
    wallNormal: [number, number, number] | null;
  }) {
    this.socket?.emit("playerShot", payload);
  }

  public sendHit(payload: {
    targetId: string;
    hpDamage: number;
    armorDamage: number;
    weapon: WeaponId;
    headshot: boolean;
  }) {
    this.socket?.emit("playerHit", payload);
  }

  public sendThrowable(payload: unknown) {
    this.socket?.emit("throwGrenade", payload);
  }

  public sendC4Plant(position: [number, number, number], site: "A" | "B") {
    this.socket?.emit("c4Plant", { position, site });
  }

  public sendC4Defuse() {
    this.socket?.emit("c4Defuse");
  }

  public disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }
}

export const networkManager = new NetworkManager();
