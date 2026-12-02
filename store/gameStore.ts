import * as THREE from "three";
import { create } from "zustand";
import {
  GEAR_ITEMS,
  WEAPON_CONFIG,
  type GearId,
  type Team,
  type WeaponId,
  type WeaponSlot,
} from "@/lib/weapons";
import { SPAWN_POINTS } from "@/lib/mapData";
import { soundEngine } from "@/lib/sound";
import { resetEffectsAndThrowables, runtimeState, stopAllFiring } from "@/lib/runtime";

export type BotDifficulty = "easy" | "medium" | "hard";
export type BotFormat = "1v1" | "3v3" | "5v5";
export type GameMode = "bots" | "multiplayer";
export type GameScreen = "menu" | "playing";
export type RoundPhase = "buy" | "live" | "round_end" | "match_end";

export interface ActorState {
  id: string;
  name: string;
  team: Team;
  isBot: boolean;
  isLocal?: boolean;
  alive: boolean;
  hp: number;
  armor: number;
  hasHelmet: boolean;
  hasDefuseKit: boolean;
  kills: number;
  deaths: number;
  assists: number;
  money: number;
  position: [number, number, number];
  yaw: number;
  pitch: number;
  weaponId: WeaponId;
  isCrouching: boolean;
  hasC4: boolean;
  lastShotAt: number;
  spottedUntil: number;
}

export interface DroppedWeapon {
  id: string;
  weaponId: WeaponId;
  position: [number, number, number];
  mag: number;
  reserve: number;
}

export interface KillFeedEntry {
  id: string;
  attacker: string;
  attackerTeam: Team;
  victim: string;
  victimTeam: Team;
  weapon: WeaponId | "C4" | "Hand_grenade" | "Molotov";
  headshot: boolean;
  time: number;
}

export interface WeaponAmmo {
  mag: number;
  reserve: number;
}

export interface HoveredTarget {
  id: string;
  name: string;
  hp: number;
  team: Team;
}

const LOSS_BONUS_TABLE = [1400, 1900, 2400, 2900, 3400];
const BOT_NAMES_T = ["Phoenix", "Viper", "Kestrel", "Balkan", "Sabre", "Razor", "Falcon"];
const BOT_NAMES_CT = ["Seal", "GIGN", "Sas", "Spectre", "Ghost", "Warden", "Echo"];

function createInitialAmmo(): Record<WeaponId, WeaponAmmo> {
  const record = {} as Record<WeaponId, WeaponAmmo>;
  for (const key of Object.keys(WEAPON_CONFIG) as WeaponId[]) {
    record[key] = {
      mag: WEAPON_CONFIG[key].magazineSize,
      reserve: WEAPON_CONFIG[key].reserveAmmo,
    };
  }
  return record;
}

function syncRuntimeActorsFromRecord(actors: Record<string, ActorState>, localId: string) {
  runtimeState.actors.clear();
  for (const a of Object.values(actors)) {
    runtimeState.actors.set(a.id, {
      id: a.id,
      name: a.name,
      team: a.team,
      isBot: a.isBot,
      isLocal: a.id === localId,
      alive: a.alive,
      hp: a.hp,
      armor: a.armor,
      hasHelmet: a.hasHelmet,
      hasDefuseKit: a.hasDefuseKit,
      hasC4: a.hasC4,
      weaponId: a.weaponId,
      position: new THREE.Vector3(a.position[0], a.position[1], a.position[2]),
      velocity: new THREE.Vector3(),
      yaw: a.yaw,
      pitch: a.pitch,
      isCrouching: a.isCrouching,
      lastShotAt: a.lastShotAt,
      lastHitAt: 0,
      reloadingUntil: 0,
      spottedUntil: a.spottedUntil,
    });
  }
}

export interface GameStoreState {
  screen: GameScreen;
  splashDismissed: boolean;
  preloadProgress: number;
  preloadStatus: string;
  preloadReady: boolean;
  worldCompiled: boolean;
  viewmodelCompiled: boolean;
  mode: GameMode;
  difficulty: BotDifficulty;
  botFormat: BotFormat;
  playerName: string;
  playerTeam: Team;
  roomCode: string;
  sensitivity: number;
  pointerLocked: boolean;
  buyMenuOpen: boolean;
  scoreboardOpen: boolean;
  touchControlsEnabled: boolean;
  adsActive: boolean;

  // Match discrete state
  round: number;
  ctScore: number;
  tScore: number;
  phase: RoundPhase;
  roundTimeLeft: number;
  buyTimeLeft: number;
  roundWinner: Team | null;
  roundEndReason: string | null;
  tLossStreak: number;
  ctLossStreak: number;
  halftimeSwapped: boolean;

  // Local player discrete state
  localId: string;
  hp: number;
  armor: number;
  hasHelmet: boolean;
  hasDefuseKit: boolean;
  money: number;
  alive: boolean;
  activeSlot: WeaponSlot;
  slots: {
    1: WeaponId | null;
    2: WeaponId | null;
    3: WeaponId | null;
    4: "C4" | null;
  };
  ammo: Record<WeaponId, WeaponAmmo>;
  reloading: boolean;
  inBuyZone: boolean;
  inPlantZone: "A" | "B" | null;
  hoveredTarget: HoveredTarget | null;

  // C4 discrete state
  c4Planted: boolean;
  c4Position: [number, number, number] | null;
  c4Site: "A" | "B" | null;
  c4Timer: number;
  c4Exploded: boolean;
  c4DroppedPos: [number, number, number] | null;

  // Discrete world collections
  actors: Record<string, ActorState>;
  droppedWeapons: DroppedWeapon[];
  killFeed: KillFeedEntry[];

  // Actions
  setPreloadState: (progress: number, status: string, ready?: boolean) => void;
  markWorldCompiled: () => void;
  markViewmodelCompiled: () => void;
  dismissSplash: () => void;
  setSensitivity: (s: number) => void;
  setPlayerTeam: (team: Team) => void;
  setDifficulty: (diff: BotDifficulty) => void;
  setBotFormat: (format: BotFormat) => void;
  setPlayerName: (name: string) => void;
  setPointerLocked: (locked: boolean) => void;
  setBuyMenuOpen: (open: boolean) => void;
  setScoreboardOpen: (open: boolean) => void;
  setTouchControlsEnabled: (enabled: boolean) => void;
  setAdsActive: (ads: boolean) => void;
  setHoveredTarget: (target: HoveredTarget | null) => void;
  startOfflineBots: (
    playerName: string,
    team: Team,
    difficulty: BotDifficulty,
    format?: BotFormat
  ) => void;
  startMultiplayerMatch: (
    localId: string,
    playerName: string,
    team: Team,
    roomCode: string
  ) => void;
  returnToMenu: () => void;
  selectSlot: (slot: WeaponSlot) => void;
  quickSwitchWeapon: () => void;
  cycleSlot: (delta: number) => void;
  getActiveWeaponId: () => WeaponId;
  buyWeapon: (weaponId: WeaponId) => boolean;
  buyGear: (gearId: GearId) => boolean;
  dropActiveWeapon: () => DroppedWeapon | null;
  pickupWeapon: (droppedId: string) => void;
  consumeLocalAmmo: () => boolean;
  startReload: () => void;
  completeReload: () => void;
  setZones: (inBuy: boolean, inPlant: "A" | "B" | null) => void;

  // Round / Damage / C4 actions
  applyDamage: (
    targetId: string,
    attackerId: string,
    hpDamage: number,
    armorDamage: number,
    weapon: WeaponId | "C4" | "Hand_grenade" | "Molotov",
    headshot: boolean
  ) => void;
  plantC4: (planterId: string, pos: [number, number, number], site: "A" | "B") => void;
  defuseC4: (defuserId: string) => void;
  explodeC4: () => void;
  tickRoundTimers: (dt: number) => void;
  endRound: (winner: Team, reason: string) => void;
  startNextRound: () => void;

  // Sync / Multiplayer helpers
  upsertActor: (actor: ActorState) => void;
  setActors: (actors: Record<string, ActorState>) => void;
  removeActor: (id: string) => void;
  applyNetworkSnapshot: (snapshot: Partial<GameStoreState>) => void;
  addKillFeed: (entry: Omit<KillFeedEntry, "id" | "time">) => void;
}

function buildOfflineActors(
  playerName: string,
  playerTeam: Team,
  format: BotFormat
): Record<string, ActorState> {
  const actors: Record<string, ActorState> = {};

  let tIdx = 0;
  let ctIdx = 0;

  const localSpawn =
    playerTeam === "T" ? SPAWN_POINTS.T[tIdx++] : SPAWN_POINTS.CT[ctIdx++];
  actors["local"] = {
    id: "local",
    name: playerName || "Operator",
    team: playerTeam,
    isBot: false,
    isLocal: true,
    alive: true,
    hp: 100,
    armor: 50,
    hasHelmet: false,
    hasDefuseKit: playerTeam === "CT",
    kills: 0,
    deaths: 0,
    assists: 0,
    money: 4500,
    position: [...localSpawn],
    yaw: playerTeam === "T" ? 0 : Math.PI,
    pitch: 0,
    weaponId: "AssaultRifle_01",
    isCrouching: false,
    hasC4: playerTeam === "T",
    lastShotAt: 0,
    spottedUntil: 0,
  };

  const teamSize = format === "1v1" ? 1 : format === "3v3" ? 3 : 5;
  const tCountNeeded = teamSize - (playerTeam === "T" ? 1 : 0);
  const ctCountNeeded = teamSize - (playerTeam === "CT" ? 1 : 0);

  for (let i = 0; i < tCountNeeded; i++) {
    const id = `bot_t_${i + 1}`;
    const sp = SPAWN_POINTS.T[tIdx % SPAWN_POINTS.T.length];
    tIdx++;
    actors[id] = {
      id,
      name: `BOT ${BOT_NAMES_T[i % BOT_NAMES_T.length]}`,
      team: "T",
      isBot: true,
      alive: true,
      hp: 100,
      armor: 0,
      hasHelmet: false,
      hasDefuseKit: false,
      kills: 0,
      deaths: 0,
      assists: 0,
      money: 4500,
      position: [...sp],
      yaw: 0,
      pitch: 0,
      weaponId: "ModularPistol",
      isCrouching: false,
      hasC4: false,
      lastShotAt: 0,
      spottedUntil: 0,
    };
  }

  for (let i = 0; i < ctCountNeeded; i++) {
    const id = `bot_ct_${i + 1}`;
    const sp = SPAWN_POINTS.CT[ctIdx % SPAWN_POINTS.CT.length];
    ctIdx++;
    actors[id] = {
      id,
      name: `BOT ${BOT_NAMES_CT[i % BOT_NAMES_CT.length]}`,
      team: "CT",
      isBot: true,
      alive: true,
      hp: 100,
      armor: 0,
      hasHelmet: false,
      hasDefuseKit: false,
      kills: 0,
      deaths: 0,
      assists: 0,
      money: 4500,
      position: [...sp],
      yaw: Math.PI,
      pitch: 0,
      weaponId: "ModularPistol",
      isCrouching: false,
      hasC4: false,
      lastShotAt: 0,
      spottedUntil: 0,
    };
  }

  const tActors = Object.values(actors).filter((a) => a.team === "T");
  if (tActors.length > 0 && !tActors.some((a) => a.hasC4)) {
    tActors[0].hasC4 = true;
  }

  return actors;
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  screen: "menu",
  splashDismissed: false,
  preloadProgress: 1,
  preloadStatus: "Loading 3D Weapons...",
  preloadReady: false,
  worldCompiled: false,
  viewmodelCompiled: false,
  mode: "bots",
  difficulty: "medium",
  botFormat: "5v5",
  playerName: "Operator",
  playerTeam: "T",
  roomCode: "",
  sensitivity: 1.0,
  pointerLocked: false,
  buyMenuOpen: false,
  scoreboardOpen: false,
  touchControlsEnabled: false,
  adsActive: false,

  round: 1,
  ctScore: 0,
  tScore: 0,
  phase: "buy",
  roundTimeLeft: 115,
  buyTimeLeft: 8,
  roundWinner: null,
  roundEndReason: null,
  tLossStreak: 0,
  ctLossStreak: 0,
  halftimeSwapped: false,

  localId: "local",
  hp: 100,
  armor: 50,
  hasHelmet: false,
  hasDefuseKit: false,
  money: 4500,
  alive: true,
  activeSlot: 1,
  slots: {
    1: "AssaultRifle_01",
    2: "ModularPistol",
    3: "Hand_grenade",
    4: "C4",
  },
  ammo: createInitialAmmo(),
  reloading: false,
  inBuyZone: true,
  inPlantZone: null,
  hoveredTarget: null,

  c4Planted: false,
  c4Position: null,
  c4Site: null,
  c4Timer: 40,
  c4Exploded: false,
  c4DroppedPos: null,

  actors: {},
  droppedWeapons: [],
  killFeed: [],

  setPreloadState: (progress, status, ready) =>
    set((s) => ({
      preloadProgress: Math.max(s.preloadProgress, Math.min(100, progress)),
      preloadStatus: status,
      preloadReady: ready ?? s.preloadReady,
    })),
  markWorldCompiled: () => set({ worldCompiled: true }),
  markViewmodelCompiled: () => set({ viewmodelCompiled: true }),
  dismissSplash: () => {
    stopAllFiring(true);
    set({ splashDismissed: true, adsActive: false });
  },
  setSensitivity: (sensitivity) => set({ sensitivity }),
  setPlayerTeam: (playerTeam) => set({ playerTeam }),
  setDifficulty: (difficulty) => set({ difficulty }),
  setBotFormat: (botFormat) => set({ botFormat }),
  setPlayerName: (playerName) => set({ playerName }),
  setPointerLocked: (pointerLocked) => {
    if (!pointerLocked) {
      stopAllFiring(true);
    }
    set({ pointerLocked, adsActive: pointerLocked ? get().adsActive : false });
  },
  setBuyMenuOpen: (buyMenuOpen) => {
    stopAllFiring(buyMenuOpen);
    set({ buyMenuOpen, adsActive: false });
  },
  setScoreboardOpen: (scoreboardOpen) => set({ scoreboardOpen }),
  setTouchControlsEnabled: (touchControlsEnabled) => {
    stopAllFiring(true);
    set({ touchControlsEnabled, adsActive: false });
  },
  setAdsActive: (adsActive) => set({ adsActive }),

  setHoveredTarget: (target) => {
    const cur = get().hoveredTarget;
    if (cur === null && target === null) return;
    if (
      cur &&
      target &&
      cur.id === target.id &&
      cur.hp === target.hp &&
      cur.team === target.team
    ) {
      return;
    }
    set({ hoveredTarget: target });
  },

  startOfflineBots: (playerName, team, difficulty, format = "5v5") => {
    const actors = buildOfflineActors(playerName, team, format);
    const localHasC4 = actors["local"]?.hasC4 ?? false;

    stopAllFiring(true);
    resetEffectsAndThrowables();
    syncRuntimeActorsFromRecord(actors, "local");

    runtimeState.roundTimeLeft = 115;
    runtimeState.buyTimeLeft = 8;
    runtimeState.c4Timer = 40;
    runtimeState.lastSyncedRoundSec = 115;
    runtimeState.lastSyncedBuySec = 8;
    runtimeState.lastSyncedC4Sec = 40;
    runtimeState.lastWeaponSlot = 2;
    runtimeState.reloadElapsed = 0;
    runtimeState.reloadProgress = 0;
    runtimeState.damageFlash = 0;

    set({
      screen: "playing",
      mode: "bots",
      difficulty,
      botFormat: format,
      playerName: playerName || "Operator",
      playerTeam: team,
      roomCode: "",
      localId: "local",
      round: 1,
      ctScore: 0,
      tScore: 0,
      phase: "buy",
      roundTimeLeft: 115,
      buyTimeLeft: 8,
      roundWinner: null,
      roundEndReason: null,
      tLossStreak: 0,
      ctLossStreak: 0,
      halftimeSwapped: false,
      hp: 100,
      armor: 50,
      hasHelmet: false,
      hasDefuseKit: team === "CT",
      money: 4500,
      alive: true,
      activeSlot: 1,
      slots: {
        1: "AssaultRifle_01",
        2: "ModularPistol",
        3: "Hand_grenade",
        4: localHasC4 ? "C4" : null,
      },
      ammo: createInitialAmmo(),
      reloading: false,
      hoveredTarget: null,
      adsActive: false,
      buyMenuOpen: false,
      scoreboardOpen: false,
      c4Planted: false,
      c4Position: null,
      c4Site: null,
      c4Timer: 40,
      c4Exploded: false,
      c4DroppedPos: null,
      actors,
      droppedWeapons: [],
      killFeed: [],
    });
  },

  startMultiplayerMatch: (localId, playerName, team, roomCode) => {
    stopAllFiring(true);
    resetEffectsAndThrowables();
    runtimeState.actors.clear();
    runtimeState.roundTimeLeft = 115;
    runtimeState.buyTimeLeft = 15;
    runtimeState.c4Timer = 40;
    runtimeState.lastSyncedRoundSec = 115;
    runtimeState.lastSyncedBuySec = 15;
    runtimeState.lastSyncedC4Sec = 40;
    runtimeState.lastWeaponSlot = 2;

    set({
      screen: "playing",
      mode: "multiplayer",
      playerName,
      playerTeam: team,
      roomCode,
      localId,
      round: 1,
      ctScore: 0,
      tScore: 0,
      phase: "buy",
      roundTimeLeft: 115,
      buyTimeLeft: 15,
      roundWinner: null,
      roundEndReason: null,
      tLossStreak: 0,
      ctLossStreak: 0,
      halftimeSwapped: false,
      hp: 100,
      armor: 50,
      hasHelmet: false,
      hasDefuseKit: team === "CT",
      money: 4500,
      alive: true,
      activeSlot: 1,
      slots: {
        1: "AssaultRifle_01",
        2: "ModularPistol",
        3: "Hand_grenade",
        4: team === "T" ? "C4" : null,
      },
      ammo: createInitialAmmo(),
      reloading: false,
      hoveredTarget: null,
      adsActive: false,
      buyMenuOpen: false,
      scoreboardOpen: false,
      c4Planted: false,
      c4Position: null,
      c4Site: null,
      c4Timer: 40,
      c4Exploded: false,
      c4DroppedPos: null,
      droppedWeapons: [],
      killFeed: [],
    });
  },

  returnToMenu: () => {
    stopAllFiring(true);
    resetEffectsAndThrowables();
    runtimeState.actors.clear();
    set({
      screen: "menu",
      buyMenuOpen: false,
      scoreboardOpen: false,
      pointerLocked: false,
      adsActive: false,
      hoveredTarget: null,
    });
  },

  selectSlot: (slot) => {
    const s = get();
    const wid = s.slots[slot];
    if (!wid || slot === s.activeSlot) return;

    stopAllFiring(false);
    runtimeState.lastWeaponSlot = s.activeSlot;
    runtimeState.reloadElapsed = 0;
    runtimeState.reloadProgress = 0;
    runtimeState.hudCallbacks.setActionProgress?.(null, 0);

    const ra = runtimeState.actors.get(s.localId);
    if (ra) ra.weaponId = wid;

    const localActor = s.actors[s.localId];
    set({
      activeSlot: slot,
      reloading: false,
      adsActive: false,
      actors: localActor
        ? { ...s.actors, [s.localId]: { ...localActor, weaponId: wid } }
        : s.actors,
    });
  },

  quickSwitchWeapon: () => {
    const s = get();
    const target = runtimeState.lastWeaponSlot;
    if (target !== s.activeSlot && s.slots[target]) {
      s.selectSlot(target);
      return;
    }
    const fallback: WeaponSlot = s.activeSlot === 1 ? 2 : s.slots[1] ? 1 : 2;
    if (s.slots[fallback]) {
      s.selectSlot(fallback);
    }
  },

  cycleSlot: (delta) => {
    const s = get();
    const order: WeaponSlot[] = ([1, 2, 3, 4] as WeaponSlot[]).filter(
      (sl) => s.slots[sl] !== null
    );
    if (order.length <= 1) return;
    const idx = order.indexOf(s.activeSlot);
    const nextIdx = (idx + (delta > 0 ? 1 : -1) + order.length) % order.length;
    get().selectSlot(order[nextIdx]);
  },

  getActiveWeaponId: () => {
    const s = get();
    return s.slots[s.activeSlot] ?? s.slots[2] ?? "ModularPistol";
  },

  buyWeapon: (weaponId) => {
    const s = get();
    const w = WEAPON_CONFIG[weaponId];
    if (!w || !s.alive) {
      soundEngine.playBuyClick(false);
      return false;
    }
    if (w.team !== "BOTH" && w.team !== s.playerTeam) {
      soundEngine.playBuyClick(false);
      return false;
    }
    if (s.money < w.price) {
      soundEngine.playBuyClick(false);
      return false;
    }

    if (w.slot !== s.activeSlot) {
      runtimeState.lastWeaponSlot = s.activeSlot;
    }
    stopAllFiring(false);
    runtimeState.reloadElapsed = 0;
    runtimeState.reloadProgress = 0;

    const ra = runtimeState.actors.get(s.localId);
    if (ra) ra.weaponId = weaponId;

    const nextSlots = { ...s.slots, [w.slot]: weaponId };
    const nextAmmo = {
      ...s.ammo,
      [weaponId]: { mag: w.magazineSize, reserve: w.reserveAmmo },
    };
    const localActor = s.actors[s.localId];
    soundEngine.playBuyClick(true);

    set({
      money: s.money - w.price,
      slots: nextSlots,
      ammo: nextAmmo,
      activeSlot: w.slot,
      reloading: false,
      actors: localActor
        ? {
            ...s.actors,
            [s.localId]: {
              ...localActor,
              money: s.money - w.price,
              weaponId,
            },
          }
        : s.actors,
    });
    return true;
  },

  buyGear: (gearId) => {
    const s = get();
    const g = GEAR_ITEMS[gearId];
    if (!g || !s.alive) {
      soundEngine.playBuyClick(false);
      return false;
    }
    if (g.team !== "BOTH" && g.team !== s.playerTeam) {
      soundEngine.playBuyClick(false);
      return false;
    }

    let cost = g.price;
    if (gearId === "kevlar_helmet" && s.armor >= 100 && !s.hasHelmet) cost = 350;
    if (gearId === "kevlar" && s.armor >= 100) {
      soundEngine.playBuyClick(false);
      return false;
    }
    if (gearId === "kevlar_helmet" && s.armor >= 100 && s.hasHelmet) {
      soundEngine.playBuyClick(false);
      return false;
    }
    if (gearId === "defuse_kit" && s.hasDefuseKit) {
      soundEngine.playBuyClick(false);
      return false;
    }
    if (s.money < cost) {
      soundEngine.playBuyClick(false);
      return false;
    }

    soundEngine.playBuyClick(true);
    const localActor = s.actors[s.localId];
    const nextArmor = gearId === "kevlar" || gearId === "kevlar_helmet" ? 100 : s.armor;
    const nextHelmet = gearId === "kevlar_helmet" ? true : s.hasHelmet;
    const nextKit = gearId === "defuse_kit" ? true : s.hasDefuseKit;
    const nextMoney = s.money - cost;

    const ra = runtimeState.actors.get(s.localId);
    if (ra) {
      ra.armor = nextArmor;
      ra.hasHelmet = nextHelmet;
      ra.hasDefuseKit = nextKit;
    }

    set({
      money: nextMoney,
      armor: nextArmor,
      hasHelmet: nextHelmet,
      hasDefuseKit: nextKit,
      actors: localActor
        ? {
            ...s.actors,
            [s.localId]: {
              ...localActor,
              money: nextMoney,
              armor: nextArmor,
              hasHelmet: nextHelmet,
              hasDefuseKit: nextKit,
            },
          }
        : s.actors,
    });
    return true;
  },

  dropActiveWeapon: () => {
    const s = get();
    if (!s.alive) return null;
    const wid = s.slots[s.activeSlot];
    if (!wid || s.activeSlot === 3) return null;
    if (s.activeSlot === 2 && !s.slots[1]) return null;

    stopAllFiring(false);

    const pos: [number, number, number] = [
      runtimeState.playerPos.x - Math.sin(runtimeState.yaw) * 1.2,
      0.15,
      runtimeState.playerPos.z - Math.cos(runtimeState.yaw) * 1.2,
    ];

    const localActor = s.actors[s.localId];

    if (s.activeSlot === 4 && wid === "C4") {
      const fallbackSlot: WeaponSlot = s.slots[1] ? 1 : 2;
      const fallbackWep = s.slots[fallbackSlot] ?? "ModularPistol";
      const ra = runtimeState.actors.get(s.localId);
      if (ra) {
        ra.hasC4 = false;
        ra.weaponId = fallbackWep;
      }
      set({
        slots: { ...s.slots, 4: null },
        activeSlot: fallbackSlot,
        c4DroppedPos: pos,
        actors: localActor
          ? {
              ...s.actors,
              [s.localId]: {
                ...localActor,
                hasC4: false,
                weaponId: fallbackWep,
              },
            }
          : s.actors,
      });
      return null;
    }

    const ammoInfo = s.ammo[wid];
    const dropped: DroppedWeapon = {
      id: `drop_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      weaponId: wid,
      position: pos,
      mag: ammoInfo?.mag ?? WEAPON_CONFIG[wid].magazineSize,
      reserve: ammoInfo?.reserve ?? WEAPON_CONFIG[wid].reserveAmmo,
    };

    const nextSlots = { ...s.slots, [s.activeSlot]: null };
    const fallbackSlot: WeaponSlot = nextSlots[1] ? 1 : 2;
    const fallbackWeapon = nextSlots[fallbackSlot] ?? "ModularPistol";
    const ra = runtimeState.actors.get(s.localId);
    if (ra) ra.weaponId = fallbackWeapon;

    set({
      slots: nextSlots,
      activeSlot: fallbackSlot,
      droppedWeapons: [...s.droppedWeapons, dropped],
      actors: localActor
        ? {
            ...s.actors,
            [s.localId]: { ...localActor, weaponId: fallbackWeapon },
          }
        : s.actors,
    });
    return dropped;
  },

  pickupWeapon: (droppedId) => {
    const s = get();
    const drop = s.droppedWeapons.find((d) => d.id === droppedId);
    if (!drop || !s.alive) return;
    const def = WEAPON_CONFIG[drop.weaponId];
    if (s.slots[def.slot]) return;

    set({
      slots: { ...s.slots, [def.slot]: drop.weaponId },
      ammo: {
        ...s.ammo,
        [drop.weaponId]: { mag: drop.mag, reserve: drop.reserve },
      },
      droppedWeapons: s.droppedWeapons.filter((d) => d.id !== droppedId),
    });
    soundEngine.playBuyClick(true);
  },

  consumeLocalAmmo: () => {
    const s = get();
    const wid = s.slots[s.activeSlot];
    if (!wid) return false;
    const cur = s.ammo[wid];
    if (!cur || cur.mag <= 0) return false;

    if (WEAPON_CONFIG[wid].category === "grenade") {
      const nextSlot: WeaponSlot = s.slots[1] ? 1 : 2;
      const nextWep = s.slots[nextSlot] ?? "ModularPistol";
      const ra = runtimeState.actors.get(s.localId);
      if (ra) ra.weaponId = nextWep;
      set({
        slots: { ...s.slots, 3: null },
        activeSlot: nextSlot,
        ammo: { ...s.ammo, [wid]: { mag: 0, reserve: 0 } },
      });
      return true;
    }

    set({
      ammo: {
        ...s.ammo,
        [wid]: { ...cur, mag: cur.mag - 1 },
      },
    });
    return true;
  },

  startReload: () => {
    const s = get();
    const wid = s.slots[s.activeSlot];
    if (!wid || s.reloading) return;
    const def = WEAPON_CONFIG[wid];
    if (def.magazineSize === 0 || def.category === "grenade" || def.category === "c4") return;
    const cur = s.ammo[wid];
    if (!cur || cur.mag >= def.magazineSize || cur.reserve <= 0) return;

    stopAllFiring(false);
    runtimeState.reloadElapsed = 0;
    runtimeState.reloadProgress = 0;
    soundEngine.playReload();
    set({ reloading: true, adsActive: false });
  },

  completeReload: () => {
    const s = get();
    const wid = s.slots[s.activeSlot];
    runtimeState.reloadElapsed = 0;
    runtimeState.reloadProgress = 0;
    runtimeState.hudCallbacks.setActionProgress?.(null, 0);

    if (!wid) {
      set({ reloading: false });
      return;
    }
    const def = WEAPON_CONFIG[wid];
    const cur = s.ammo[wid];
    if (!cur) {
      set({ reloading: false });
      return;
    }
    const needed = def.magazineSize - cur.mag;
    const transfer = Math.min(needed, cur.reserve);
    set({
      reloading: false,
      ammo: {
        ...s.ammo,
        [wid]: { mag: cur.mag + transfer, reserve: cur.reserve - transfer },
      },
    });
  },

  setZones: (inBuyZone, inPlantZone) => set({ inBuyZone, inPlantZone }),

  addKillFeed: (entry) =>
    set((s) => ({
      killFeed: [
        {
          ...entry,
          id: `kf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          time: performance.now(),
        },
        ...s.killFeed,
      ].slice(0, 6),
    })),

  applyDamage: (targetId, attackerId, hpDamage, armorDamage, weapon, headshot) => {
    const s = get();
    const target = s.actors[targetId];
    const raTarget = runtimeState.actors.get(targetId);
    if (!target || !raTarget || !raTarget.alive) return;

    const attacker = s.actors[attackerId];
    const nextHp = Math.max(0, raTarget.hp - hpDamage);
    const nextArmor = Math.max(0, raTarget.armor - armorDamage);
    const died = nextHp === 0;

    raTarget.hp = nextHp;
    raTarget.armor = nextArmor;
    raTarget.alive = !died;
    if (!died && hpDamage > 0) {
      raTarget.lastHitAt = performance.now();
    }
    if (died) raTarget.hasC4 = false;

    const updatedActors = { ...s.actors };
    updatedActors[targetId] = {
      ...target,
      position: [raTarget.position.x, raTarget.position.y, raTarget.position.z],
      hp: nextHp,
      armor: nextArmor,
      alive: !died,
      deaths: died ? target.deaths + 1 : target.deaths,
      hasC4: died ? false : target.hasC4,
    };

    let c4DroppedPos = s.c4DroppedPos;
    if (died && target.hasC4 && !s.c4Planted) {
      c4DroppedPos = [raTarget.position.x, 0.12, raTarget.position.z];
    }

    let nextLocalMoney = s.money;
    if (died && attacker && attacker.id !== target.id && attacker.team !== target.team) {
      const reward =
        weapon === "Hand_grenade" || weapon === "Molotov" || weapon === "C4"
          ? 300
          : WEAPON_CONFIG[weapon]?.killReward ?? 300;
      updatedActors[attackerId] = {
        ...attacker,
        kills: attacker.kills + 1,
        money: Math.min(16000, attacker.money + reward),
      };
      if (attackerId === s.localId) {
        nextLocalMoney = updatedActors[attackerId].money;
      }
    }

    const isLocalTarget = targetId === s.localId;
    if (isLocalTarget) {
      runtimeState.damageFlash = 0.85;
      runtimeState.hudCallbacks.setDamageFlash?.(0.85);
      if (died) {
        stopAllFiring(true);
      }
    }

    set({
      actors: updatedActors,
      hp: isLocalTarget ? nextHp : s.hp,
      armor: isLocalTarget ? nextArmor : s.armor,
      alive: isLocalTarget ? !died : s.alive,
      reloading: isLocalTarget && died ? false : s.reloading,
      adsActive: isLocalTarget && died ? false : s.adsActive,
      money: nextLocalMoney,
      c4DroppedPos,
    });

    if (died) {
      get().addKillFeed({
        attacker: attacker?.name ?? "World",
        attackerTeam: attacker?.team ?? (target.team === "T" ? "CT" : "T"),
        victim: target.name,
        victimTeam: target.team,
        weapon,
        headshot,
      });

      if (s.mode === "bots" && s.phase === "live") {
        const allRuntime = Array.from(runtimeState.actors.values());
        const aliveT = allRuntime.filter((a) => a.team === "T" && a.alive).length;
        const aliveCT = allRuntime.filter((a) => a.team === "CT" && a.alive).length;
        if (aliveT === 0 && !s.c4Planted) {
          get().endRound("CT", "All Terrorists eliminated");
        } else if (aliveCT === 0) {
          get().endRound("T", "All Counter-Terrorists eliminated");
        }
      }
    }
  },

  plantC4: (planterId, pos, site) => {
    const s = get();
    if (s.c4Planted || s.phase !== "live") return;
    const planter = s.actors[planterId];
    const raPlanter = runtimeState.actors.get(planterId);
    if (raPlanter) raPlanter.hasC4 = false;

    const updatedActors = { ...s.actors };
    let nextMoney = s.money;

    if (planter) {
      updatedActors[planterId] = {
        ...planter,
        hasC4: false,
        money: Math.min(16000, planter.money + 300),
      };
      if (planterId === s.localId) {
        nextMoney = updatedActors[planterId].money;
      }
    }

    runtimeState.c4Timer = 40;
    runtimeState.lastSyncedC4Sec = 40;
    runtimeState.plantingHoldTime = 0;
    runtimeState.hudCallbacks.setActionProgress?.(null, 0);
    soundEngine.playC4CountdownBeep(true);

    set({
      c4Planted: true,
      c4Position: pos,
      c4Site: site,
      c4Timer: 40,
      c4DroppedPos: null,
      money: nextMoney,
      slots: planterId === s.localId ? { ...s.slots, 4: null } : s.slots,
      activeSlot:
        planterId === s.localId && s.activeSlot === 4
          ? s.slots[1]
            ? 1
            : 2
          : s.activeSlot,
      actors: updatedActors,
    });
  },

  defuseC4: (defuserId) => {
    const s = get();
    if (!s.c4Planted || s.phase !== "live") return;
    soundEngine.playDefuseComplete();
    runtimeState.defusingHoldTime = 0;
    runtimeState.hudCallbacks.setActionProgress?.(null, 0);

    const defuser = s.actors[defuserId];
    if (defuser) {
      const updated = {
        ...s.actors,
        [defuserId]: { ...defuser, money: Math.min(16000, defuser.money + 300) },
      };
      set({
        actors: updated,
        money: defuserId === s.localId ? updated[defuserId].money : s.money,
      });
    }
    set({ c4Planted: false });
    get().endRound("CT", "Bomb has been defused");
  },

  explodeC4: () => {
    const s = get();
    if (!s.c4Planted || s.c4Exploded) return;
    const c4Pos = s.c4Position ?? [0, 0, 0];
    soundEngine.playExplosion();

    for (const actor of Array.from(runtimeState.actors.values())) {
      if (!actor.alive) continue;
      const dx = actor.position.x - c4Pos[0];
      const dz = actor.position.z - c4Pos[2];
      const dist = Math.hypot(dx, dz);
      if (dist < 26) {
        const dmg = Math.round(Math.max(15, (1 - dist / 26) * 280));
        get().applyDamage(actor.id, actor.id, dmg, 0, "C4", false);
      }
    }

    set({ c4Exploded: true, c4Planted: false });
    if (s.mode === "bots" && s.phase === "live") {
      get().endRound("T", "Target successfully bombed");
    }
  },

  /**
   * High-frequency timer tick that ONLY updates Zustand when an integer second changes!
   */
  tickRoundTimers: (rawDt) => {
    const dt = Number.isFinite(rawDt) ? Math.min(Math.max(rawDt, 0), 0.05) : 0.016;
    const s = get();
    if (s.screen !== "playing") return;

    if (s.mode === "multiplayer") {
      if (s.c4Planted && runtimeState.c4Timer > 0) {
        runtimeState.c4Timer = Math.max(0, runtimeState.c4Timer - dt);
        const sec = Math.ceil(runtimeState.c4Timer);
        if (sec !== runtimeState.lastSyncedC4Sec) {
          runtimeState.lastSyncedC4Sec = sec;
          set({ c4Timer: sec });
        }
      }
      return;
    }

    if (s.phase === "buy") {
      runtimeState.buyTimeLeft = Math.max(0, runtimeState.buyTimeLeft - dt);
      runtimeState.roundTimeLeft = Math.max(0, runtimeState.roundTimeLeft - dt);
      const bSec = Math.ceil(runtimeState.buyTimeLeft);
      const rSec = Math.ceil(runtimeState.roundTimeLeft);

      if (runtimeState.buyTimeLeft <= 0) {
        runtimeState.lastSyncedBuySec = 0;
        runtimeState.lastSyncedRoundSec = rSec;
        set({ buyTimeLeft: 0, roundTimeLeft: rSec, phase: "live" });
      } else if (
        bSec !== runtimeState.lastSyncedBuySec ||
        rSec !== runtimeState.lastSyncedRoundSec
      ) {
        runtimeState.lastSyncedBuySec = bSec;
        runtimeState.lastSyncedRoundSec = rSec;
        set({ buyTimeLeft: bSec, roundTimeLeft: rSec });
      }
      return;
    }

    if (s.phase === "live") {
      if (s.c4Planted) {
        runtimeState.c4Timer = Math.max(0, runtimeState.c4Timer - dt);
        const cSec = Math.ceil(runtimeState.c4Timer);
        if (cSec !== runtimeState.lastSyncedC4Sec) {
          runtimeState.lastSyncedC4Sec = cSec;
          set({ c4Timer: cSec });
        }
        if (runtimeState.c4Timer <= 0) {
          get().explodeC4();
        }
      } else {
        runtimeState.roundTimeLeft = Math.max(0, runtimeState.roundTimeLeft - dt);
        const rSec = Math.ceil(runtimeState.roundTimeLeft);
        if (rSec !== runtimeState.lastSyncedRoundSec) {
          runtimeState.lastSyncedRoundSec = rSec;
          set({ roundTimeLeft: rSec });
        }
        if (runtimeState.roundTimeLeft <= 0) {
          get().endRound("CT", "Round time expired");
        }
      }
      return;
    }

    if (s.phase === "round_end") {
      runtimeState.roundTimeLeft = Math.max(0, runtimeState.roundTimeLeft - dt);
      const rSec = Math.ceil(runtimeState.roundTimeLeft);
      if (rSec !== runtimeState.lastSyncedRoundSec) {
        runtimeState.lastSyncedRoundSec = rSec;
        set({ roundTimeLeft: rSec });
      }
      if (runtimeState.roundTimeLeft <= 0) {
        get().startNextRound();
      }
    }
  },

  endRound: (winner, reason) => {
    const s = get();
    if (s.phase === "round_end" || s.phase === "match_end") return;

    const nextCtScore = winner === "CT" ? s.ctScore + 1 : s.ctScore;
    const nextTScore = winner === "T" ? s.tScore + 1 : s.tScore;
    const nextTLoss = winner === "T" ? 0 : Math.min(4, s.tLossStreak + 1);
    const nextCTLoss = winner === "CT" ? 0 : Math.min(4, s.ctLossStreak + 1);

    const tReward = winner === "T" ? 3250 : LOSS_BONUS_TABLE[nextTLoss - 1] ?? 1400;
    const ctReward = winner === "CT" ? 3250 : LOSS_BONUS_TABLE[nextCTLoss - 1] ?? 1400;

    const updatedActors: Record<string, ActorState> = {};
    for (const [id, actor] of Object.entries(s.actors)) {
      const bonus = actor.team === "T" ? tReward : ctReward;
      updatedActors[id] = {
        ...actor,
        money: Math.min(16000, actor.money + bonus),
      };
    }

    const matchOver =
      nextCtScore >= 13 || nextTScore >= 13 || (nextCtScore === 12 && nextTScore === 12);
    soundEngine.playRoundEnd(winner === s.playerTeam);
    stopAllFiring(true);

    runtimeState.roundTimeLeft = matchOver ? 0 : 4.5;
    runtimeState.lastSyncedRoundSec = Math.ceil(runtimeState.roundTimeLeft);

    set({
      phase: matchOver ? "match_end" : "round_end",
      roundWinner: winner,
      roundEndReason: reason,
      ctScore: nextCtScore,
      tScore: nextTScore,
      tLossStreak: nextTLoss,
      ctLossStreak: nextCTLoss,
      roundTimeLeft: runtimeState.lastSyncedRoundSec,
      buyMenuOpen: false,
      hoveredTarget: null,
      actors: updatedActors,
      money: updatedActors[s.localId]?.money ?? s.money,
    });
  },

  startNextRound: () => {
    const s = get();
    const nextRound = s.round + 1;
    let shouldSwap = false;
    let playerTeam = s.playerTeam;
    let ctScore = s.ctScore;
    let tScore = s.tScore;
    let halftimeSwapped = s.halftimeSwapped;

    if (nextRound === 13 && !s.halftimeSwapped) {
      shouldSwap = true;
      halftimeSwapped = true;
      playerTeam = s.playerTeam === "T" ? "CT" : "T";
      const tmp = ctScore;
      ctScore = tScore;
      tScore = tmp;
    }

    let tIdx = 0;
    let ctIdx = 0;
    const nextActors: Record<string, ActorState> = {};

    for (const [id, actor] of Object.entries(s.actors)) {
      const ra = runtimeState.actors.get(id);
      const wasAlive = ra ? ra.alive : actor.alive;
      const curWeaponId = ra ? ra.weaponId : actor.weaponId;
      const curArmor = ra ? ra.armor : actor.armor;

      const team: Team = shouldSwap ? (actor.team === "T" ? "CT" : "T") : actor.team;
      const sp =
        team === "T"
          ? SPAWN_POINTS.T[tIdx++ % SPAWN_POINTS.T.length]
          : SPAWN_POINTS.CT[ctIdx++ % SPAWN_POINTS.CT.length];

      const keptPrimary =
        !shouldSwap && wasAlive && WEAPON_CONFIG[curWeaponId]?.slot === 1 ? curWeaponId : null;

      nextActors[id] = {
        ...actor,
        team,
        alive: true,
        hp: 100,
        armor: shouldSwap ? 0 : wasAlive ? curArmor : 0,
        hasHelmet: shouldSwap ? false : wasAlive ? actor.hasHelmet : false,
        hasDefuseKit: shouldSwap ? false : team === "CT" && wasAlive ? actor.hasDefuseKit : false,
        money: shouldSwap ? 4500 : actor.money,
        position: [...sp],
        yaw: team === "T" ? 0 : Math.PI,
        pitch: 0,
        weaponId: keptPrimary ?? "ModularPistol",
        isCrouching: false,
        hasC4: false,
      };
    }

    const tList = Object.values(nextActors).filter((a) => a.team === "T");
    if (tList.length > 0) {
      const carrier =
        nextActors[s.localId]?.team === "T" ? nextActors[s.localId] : tList[0];
      carrier.hasC4 = true;
    }

    const localAfter = nextActors[s.localId];
    const keptSlot1 = !shouldSwap && s.alive ? s.slots[1] : null;
    const keptSlot2 = !shouldSwap && s.alive && s.slots[2] ? s.slots[2] : "ModularPistol";
    const keptSlot3 = !shouldSwap && s.alive && s.slots[3] ? s.slots[3] : "Hand_grenade";
    const nextSlots = {
      1: keptSlot1,
      2: keptSlot2,
      3: keptSlot3,
      4: localAfter?.hasC4 ? ("C4" as const) : null,
    };

    const nextActiveSlot: WeaponSlot = nextSlots[1] ? 1 : 2;
    if (localAfter) {
      localAfter.weaponId = nextSlots[nextActiveSlot] ?? "ModularPistol";
    }

    stopAllFiring(true);
    resetEffectsAndThrowables();
    syncRuntimeActorsFromRecord(nextActors, s.localId);

    runtimeState.roundTimeLeft = 115;
    runtimeState.buyTimeLeft = 8;
    runtimeState.c4Timer = 40;
    runtimeState.lastSyncedRoundSec = 115;
    runtimeState.lastSyncedBuySec = 8;
    runtimeState.lastSyncedC4Sec = 40;
    runtimeState.reloadElapsed = 0;
    runtimeState.reloadProgress = 0;
    runtimeState.damageFlash = 0;

    set({
      round: nextRound,
      playerTeam,
      ctScore,
      tScore,
      halftimeSwapped,
      phase: "buy",
      roundTimeLeft: 115,
      buyTimeLeft: 8,
      roundWinner: null,
      roundEndReason: null,
      hp: 100,
      armor: localAfter?.armor ?? 0,
      hasHelmet: localAfter?.hasHelmet ?? false,
      hasDefuseKit: localAfter?.hasDefuseKit ?? false,
      money: localAfter?.money ?? 4500,
      alive: true,
      slots: nextSlots,
      activeSlot: nextActiveSlot,
      ammo: createInitialAmmo(),
      reloading: false,
      hoveredTarget: null,
      adsActive: false,
      c4Planted: false,
      c4Position: null,
      c4Site: null,
      c4Timer: 40,
      c4Exploded: false,
      c4DroppedPos: null,
      actors: nextActors,
      droppedWeapons: [],
    });
  },

  upsertActor: (actor) =>
    set((s) => ({
      actors: { ...s.actors, [actor.id]: actor },
    })),

  setActors: (actors) => set({ actors }),

  removeActor: (id) => {
    runtimeState.actors.delete(id);
    set((s) => {
      const next = { ...s.actors };
      delete next[id];
      return { actors: next };
    });
  },

  applyNetworkSnapshot: (snapshot) => {
    const s = get();
    if (snapshot.actors) {
      for (const a of Object.values(snapshot.actors)) {
        if (a.id === s.localId) continue;
        const existing = runtimeState.actors.get(a.id);
        if (existing) {
          existing.position.set(a.position[0], a.position[1], a.position[2]);
          existing.yaw = a.yaw;
          existing.pitch = a.pitch;
          existing.weaponId = a.weaponId;
          existing.isCrouching = a.isCrouching;
          existing.alive = a.alive;
          existing.hp = a.hp;
          existing.armor = a.armor;
          existing.hasC4 = a.hasC4;
          existing.lastShotAt = a.lastShotAt;
          existing.spottedUntil = a.spottedUntil;
        } else {
          runtimeState.actors.set(a.id, {
            id: a.id,
            name: a.name,
            team: a.team,
            isBot: a.isBot,
            isLocal: false,
            alive: a.alive,
            hp: a.hp,
            armor: a.armor,
            hasHelmet: a.hasHelmet,
            hasDefuseKit: a.hasDefuseKit,
            hasC4: a.hasC4,
            weaponId: a.weaponId,
            position: new THREE.Vector3(...a.position),
            velocity: new THREE.Vector3(),
            yaw: a.yaw,
            pitch: a.pitch,
            isCrouching: a.isCrouching,
            lastShotAt: a.lastShotAt,
            lastHitAt: 0,
            reloadingUntil: 0,
            spottedUntil: a.spottedUntil,
          });
        }
      }
    }
    set((prev) => ({ ...prev, ...snapshot }));
  },
}));
