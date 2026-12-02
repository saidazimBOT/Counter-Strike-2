"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Crosshair,
  Globe,
  Laptop,
  Play,
  RotateCw,
  Settings,
  Shield,
  Sliders,
  Smartphone,
  Swords,
  Users,
} from "lucide-react";
import { useGameStore, type BotDifficulty, type BotFormat } from "@/store/gameStore";
import { WEAPON_CONFIG, type Team } from "@/lib/weapons";
import { networkManager } from "@/lib/network";
import { soundEngine } from "@/lib/sound";
import { runtimeState, safeRequestPointerLock, stopAllFiring } from "@/lib/runtime";
import { resetBotBrains } from "@/lib/botAI";

type LobbyTab = "play" | "loadout" | "settings";

export function MainMenu() {
  const [activeTab, setActiveTab] = useState<LobbyTab>("play");
  const [playMode, setPlayMode] = useState<"bots" | "multiplayer">("bots");
  const [roomInput, setRoomInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const playerName = useGameStore((s) => s.playerName);
  const playerTeam = useGameStore((s) => s.playerTeam);
  const difficulty = useGameStore((s) => s.difficulty);
  const botFormat = useGameStore((s) => s.botFormat);
  const sensitivity = useGameStore((s) => s.sensitivity);
  const touchControlsEnabled = useGameStore((s) => s.touchControlsEnabled);

  const setPlayerName = useGameStore((s) => s.setPlayerName);
  const setPlayerTeam = useGameStore((s) => s.setPlayerTeam);
  const setDifficulty = useGameStore((s) => s.setDifficulty);
  const setBotFormat = useGameStore((s) => s.setBotFormat);
  const setSensitivity = useGameStore((s) => s.setSensitivity);
  const setTouchControlsEnabled = useGameStore((s) => s.setTouchControlsEnabled);
  const startOfflineBots = useGameStore((s) => s.startOfflineBots);
  const startMultiplayerMatch = useGameStore((s) => s.startMultiplayerMatch);

  // Drag-to-rotate 3D Lobby agent
  const draggingRef = useRef(false);
  const lastXRef = useRef(0);

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    lastXRef.current = e.clientX;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const dx = e.clientX - lastXRef.current;
    lastXRef.current = e.clientX;
    runtimeState.lobbyAgentYaw += dx * 0.011;
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore if capture already released
    }
  };

  const handlePlayMatch = () => {
    stopAllFiring(true);
    soundEngine.unlock();
    resetBotBrains();
    startOfflineBots(playerName.trim() || "Operator", playerTeam, difficulty, botFormat);

    if (!touchControlsEnabled) {
      safeRequestPointerLock(document.getElementById("game-canvas-container"));
    }
  };

  const handleCreateRoom = async () => {
    setError(null);
    setLoading(true);
    try {
      soundEngine.unlock();
      const res = await networkManager.createRoom(playerName.trim() || "Operator", playerTeam);
      if (res.ok && res.roomCode && res.playerId) {
        startMultiplayerMatch(
          res.playerId,
          playerName.trim() || "Operator",
          playerTeam,
          res.roomCode
        );
        if (!touchControlsEnabled) {
          safeRequestPointerLock(document.getElementById("game-canvas-container"));
        }
      } else {
        setError(res.error || "Failed to create room");
      }
    } catch {
      setError("Could not connect to Socket.io server on port 3001. Run `node server/index.js`.");
    } finally {
      setLoading(false);
    }
  };

  const handleJoinRoom = async () => {
    if (!roomInput.trim()) {
      setError("Enter a 6-character room code");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      soundEngine.unlock();
      const res = await networkManager.joinRoom(
        roomInput.trim().toUpperCase(),
        playerName.trim() || "Operator",
        playerTeam
      );
      if (res.ok && res.roomCode && res.playerId) {
        startMultiplayerMatch(
          res.playerId,
          playerName.trim() || "Operator",
          playerTeam,
          res.roomCode
        );
        if (!touchControlsEnabled) {
          safeRequestPointerLock(document.getElementById("game-canvas-container"));
        }
      } else {
        setError(res.error || "Failed to join room");
      }
    } catch {
      setError("Could not connect to Socket.io server on port 3001. Run `node server/index.js`.");
    } finally {
      setLoading(false);
    }
  };

  const loadoutWeapons = useMemo(
    () =>
      Object.values(WEAPON_CONFIG).filter(
        (w) => w.category !== "c4" && (w.team === "BOTH" || w.team === playerTeam)
      ),
    [playerTeam]
  );

  const isCT = playerTeam === "CT";

  return (
    <div className="pointer-events-none relative flex h-screen w-screen flex-col justify-between overflow-hidden select-none">
      {/* Interactive Drag-to-Rotate Layer behind HUD */}
      <div
        onPointerDown={handleDragStart}
        onPointerMove={handleDragMove}
        onPointerUp={handleDragEnd}
        onPointerCancel={handleDragEnd}
        className="pointer-events-auto absolute inset-0 z-0 cursor-grab active:cursor-grabbing"
        title="Drag to rotate 3D agent"
      />

      {/* Top & Bottom Subtle Gradient Vignettes (keep 3D city & tank clearly visible) */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-24 bg-gradient-to-b from-black/75 via-black/30 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-36 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />

      {/* Top Navigation Bar (Translucent Dark Glass) */}
      <header className="pointer-events-auto relative z-20 flex h-14 items-center justify-between border-b border-white/10 bg-slate-950/75 px-4 backdrop-blur-md sm:px-8">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded bg-gradient-to-br from-orange-500 to-amber-400 text-slate-950 shadow-md shadow-orange-500/25">
            <Crosshair className="h-5 w-5 stroke-[2.5]" />
          </div>
          <div className="hidden sm:block">
            <span className="text-sm font-black tracking-[0.2em] text-white uppercase">
              COUNTER-STRIKE <span className="text-orange-400">2</span>
            </span>
          </div>
        </div>

        {/* CS2-Style Center Navigation Tabs */}
        <nav className="flex h-full items-center gap-1 sm:gap-2">
          {(
            [
              { id: "play", label: "PLAY", icon: Swords },
              { id: "loadout", label: "LOADOUT", icon: Shield },
              { id: "settings", label: "SETTINGS", icon: Settings },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`relative flex h-full items-center gap-2 px-4 text-xs font-black tracking-[0.2em] uppercase transition sm:px-6 sm:text-sm ${
                  active ? "text-white" : "text-slate-400 hover:text-slate-100"
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? "text-orange-400" : ""}`} />
                {label}
                {active && (
                  <span className="absolute inset-x-2 bottom-0 h-0.5 bg-gradient-to-r from-orange-500 via-amber-400 to-orange-500" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Callsign & Team Pill */}
        <div className="flex items-center gap-2.5">
          <div
            className={`hidden md:flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${
              isCT
                ? "border-sky-500/40 bg-sky-950/50 text-sky-300"
                : "border-orange-500/40 bg-orange-950/50 text-orange-300"
            }`}
          >
            {isCT ? "CT • SWAT" : "T • TERRORIST"}
          </div>
          <div className="rounded border border-white/10 bg-white/5 px-3 py-1 text-xs font-bold text-slate-200">
            {playerName || "Operator"}
          </div>
        </div>
      </header>

      {/* Center Content Area (Loadout / Settings overlays, or clean 3D Agent stage on PLAY) */}
      <div className="pointer-events-none relative z-20 flex flex-1 items-center justify-center px-4">
        {activeTab === "play" && (
          <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 flex items-center gap-2 rounded-full border border-white/10 bg-black/45 px-3.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-300 backdrop-blur-sm">
            <RotateCw className="h-3 w-3 text-orange-400" />
            Drag to Rotate {isCT ? "CT SWAT" : "T Soldier"} • DE_DUST2
          </div>
        )}

        {activeTab === "loadout" && (
          <div className="pointer-events-auto max-h-[68vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-white/15 bg-slate-950/85 p-5 shadow-2xl backdrop-blur-xl">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <h2 className="text-base font-black uppercase tracking-[0.18em] text-white">
                  Tactical Arsenal — {isCT ? "Counter-Terrorist" : "Terrorist"}
                </h2>
                <p className="text-xs text-slate-400">
                  Press <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200">B</kbd>{" "}
                  in-match to purchase rifles, SMGs, sniper, sidearms & utility
                </p>
              </div>
              <div className="flex rounded-lg border border-white/10 bg-black/50 p-1">
                {(["CT", "T"] as Team[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setPlayerTeam(t)}
                    className={`rounded px-3 py-1 text-xs font-black uppercase tracking-wider transition ${
                      playerTeam === t
                        ? t === "CT"
                          ? "bg-sky-500 text-slate-950"
                          : "bg-orange-500 text-slate-950"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {t === "CT" ? "CT (SWAT)" : "T (Terrorist)"}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {loadoutWeapons.map((w) => (
                <div
                  key={w.id}
                  className="flex flex-col justify-between rounded-lg border border-white/10 bg-slate-900/75 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-white">{w.name}</span>
                    <span className="font-mono text-xs font-bold text-emerald-400">
                      {w.price === 0 ? "STARTER" : `$${w.price}`}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">{w.description}</p>
                  <div className="mt-2 flex items-center justify-between border-t border-white/5 pt-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <span>
                      DMG {w.damage}
                      {w.pellets > 1 ? `×${w.pellets}` : ""}
                    </span>
                    <span>
                      MAG {w.magazineSize}/{w.reserveAmmo}
                    </span>
                    <span>SLOT {w.slot}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "settings" && (
          <div className="pointer-events-auto w-full max-w-xl rounded-xl border border-white/15 bg-slate-950/85 p-6 shadow-2xl backdrop-blur-xl">
            <div className="mb-5 flex items-center gap-2.5 border-b border-white/10 pb-3">
              <Sliders className="h-5 w-5 text-orange-400" />
              <h2 className="text-base font-black uppercase tracking-[0.18em] text-white">
                Player & Control Settings
              </h2>
            </div>

            <div className="space-y-5">
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-widest text-slate-400">
                  Player Callsign
                </label>
                <input
                  type="text"
                  maxLength={18}
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="Operator"
                  className="w-full rounded-lg border border-white/15 bg-black/60 px-3.5 py-2.5 text-sm font-semibold text-white outline-none focus:border-orange-400"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-widest text-slate-400">
                  <span>Aim Sensitivity</span>
                  <span className="font-mono text-sm font-black text-orange-400">
                    {sensitivity.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min="0.2"
                  max="2.5"
                  step="0.05"
                  value={sensitivity}
                  onChange={(e) => setSensitivity(parseFloat(e.target.value))}
                  className="w-full accent-orange-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-widest text-slate-400">
                  Control Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTouchControlsEnabled(false)}
                    className={`flex items-center justify-center gap-2 rounded-lg border py-2.5 text-xs font-bold uppercase tracking-wider transition ${
                      !touchControlsEnabled
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                        : "border-white/10 bg-black/50 text-slate-400 hover:text-white"
                    }`}
                  >
                    <Laptop className="h-4 w-4" />
                    PC / Laptop
                  </button>
                  <button
                    type="button"
                    onClick={() => setTouchControlsEnabled(true)}
                    className={`flex items-center justify-center gap-2 rounded-lg border py-2.5 text-xs font-bold uppercase tracking-wider transition ${
                      touchControlsEnabled
                        ? "border-orange-400 bg-orange-500/20 text-orange-300"
                        : "border-white/10 bg-black/50 text-slate-400 hover:text-white"
                    }`}
                  >
                    <Smartphone className="h-4 w-4" />
                    Phone / Mobile
                  </button>
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-black/50 p-3.5 text-xs text-slate-300">
                <div className="mb-1 font-bold uppercase tracking-wider text-orange-400">
                  Controls Reference
                </div>
                <p className="leading-relaxed text-slate-400">
                  <strong className="text-slate-200">PC:</strong> WASD Move • Left-Click Shoot •
                  Right-Click ADS • Shift Walk • Ctrl/C Crouch • R Reload • Q Quick-Switch • B Buy
                  Menu • E Plant/Defuse • Tab Scoreboard
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Control Dock (Centered & Clean) */}
      {activeTab === "play" && (
        <footer className="pointer-events-none relative z-20 px-4 pb-5 sm:px-8 sm:pb-6">
          <div className="mx-auto flex max-w-6xl flex-col items-center justify-center gap-4 lg:flex-row lg:items-end">
            {/* Side / Inline Match Settings Panel */}
            <div className="pointer-events-auto w-full max-w-2xl rounded-xl border border-white/12 bg-slate-950/80 p-3.5 shadow-2xl backdrop-blur-xl">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
                <span className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-300">
                  Match Settings • DE_DUST2
                </span>
                <div className="flex rounded-md border border-white/10 bg-black/60 p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPlayMode("bots");
                      setError(null);
                    }}
                    className={`rounded px-2.5 py-1 text-[10px] font-black uppercase tracking-wider transition ${
                      playMode === "bots"
                        ? "bg-orange-500 text-slate-950"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Offline Bots
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlayMode("multiplayer");
                      setError(null);
                    }}
                    className={`flex items-center gap-1 rounded px-2.5 py-1 text-[10px] font-black uppercase tracking-wider transition ${
                      playMode === "multiplayer"
                        ? "bg-sky-500 text-slate-950"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    <Globe className="h-3 w-3" />
                    Multiplayer
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {/* Team Selector (Immediately swaps 3D Lobby Agent) */}
                <div>
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    Team
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPlayerTeam("CT")}
                      className={`flex items-center justify-center gap-1 rounded-md border py-2 text-[11px] font-black uppercase tracking-wider transition ${
                        playerTeam === "CT"
                          ? "border-sky-400 bg-sky-500/25 text-sky-200 shadow-[0_0_15px_rgba(56,189,248,0.25)]"
                          : "border-white/10 bg-black/50 text-slate-400 hover:border-white/25 hover:text-white"
                      }`}
                    >
                      <Shield className="h-3.5 w-3.5" />
                      CT (SWAT)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPlayerTeam("T")}
                      className={`flex items-center justify-center gap-1 rounded-md border py-2 text-[11px] font-black uppercase tracking-wider transition ${
                        playerTeam === "T"
                          ? "border-orange-400 bg-orange-500/25 text-orange-200 shadow-[0_0_15px_rgba(249,115,22,0.25)]"
                          : "border-white/10 bg-black/50 text-slate-400 hover:border-white/25 hover:text-white"
                      }`}
                    >
                      <Users className="h-3.5 w-3.5" />
                      T (Terror)
                    </button>
                  </div>
                </div>

                {/* Bot Count Selector: 1v1, 3v3, 5v5 */}
                <div>
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    Bot Count
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(["1v1", "3v3", "5v5"] as BotFormat[]).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setBotFormat(fmt)}
                        className={`rounded-md border py-2 text-[11px] font-black uppercase tracking-wider transition ${
                          botFormat === fmt
                            ? "border-orange-400 bg-orange-500/25 text-orange-200"
                            : "border-white/10 bg-black/50 text-slate-400 hover:border-white/25 hover:text-white"
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Bot Difficulty Selector: EASY (Oson) | NORMAL | HARD (Qiyin) */}
                <div>
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    Bot Difficulty
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: "easy", label: "EASY", sub: "Oson" },
                        { id: "medium", label: "NORMAL", sub: "O'rta" },
                        { id: "hard", label: "HARD", sub: "Qiyin" },
                      ] as { id: BotDifficulty; label: string; sub: string }[]
                    ).map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setDifficulty(d.id)}
                        className={`flex flex-col items-center justify-center rounded-md border py-1 text-[10px] font-black uppercase tracking-wider transition ${
                          difficulty === d.id
                            ? "border-orange-400 bg-orange-500/25 text-orange-200"
                            : "border-white/10 bg-black/50 text-slate-400 hover:border-white/25 hover:text-white"
                        }`}
                      >
                        <span>{d.label}</span>
                        <span className="text-[8px] font-semibold opacity-75">{d.sub}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {playMode === "multiplayer" && (
                <div className="mt-3 flex flex-col gap-2 border-t border-white/10 pt-3 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleCreateRoom}
                    className="rounded-md bg-sky-500 px-4 py-2 text-xs font-black uppercase tracking-wider text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
                  >
                    {loading ? "Connecting..." : "Create Room"}
                  </button>
                  <div className="flex flex-1 items-center gap-2">
                    <input
                      type="text"
                      maxLength={6}
                      value={roomInput}
                      onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                      placeholder="6-CHAR CODE"
                      className="w-full rounded-md border border-white/15 bg-black/70 px-3 py-1.5 font-mono text-xs font-bold uppercase tracking-widest text-white outline-none focus:border-sky-400"
                    />
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleJoinRoom}
                      className="shrink-0 rounded-md bg-orange-500 px-4 py-2 text-xs font-black uppercase tracking-wider text-slate-950 transition hover:bg-orange-400 disabled:opacity-50"
                    >
                      Join Room
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <div className="mt-2 rounded border border-red-500/40 bg-red-950/60 px-3 py-1.5 text-[11px] font-medium text-red-300">
                  {error}
                </div>
              )}
            </div>

            {/* Bottom-Center Control Mode Toggle + Glowing PLAY Button */}
            <div className="pointer-events-auto flex w-full max-w-sm flex-col items-stretch gap-2.5">
              {/* Control Mode Toggle Above PLAY */}
              <div className="rounded-xl border border-white/12 bg-slate-950/85 p-1.5 shadow-xl backdrop-blur-xl">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTouchControlsEnabled(false)}
                    className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-[10px] font-black uppercase tracking-wider transition ${
                      !touchControlsEnabled
                        ? "bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/30"
                        : "text-slate-400 hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    <Laptop className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">PC / LAPTOP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTouchControlsEnabled(true)}
                    className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-[10px] font-black uppercase tracking-wider transition ${
                      touchControlsEnabled
                        ? "bg-orange-500 text-slate-950 shadow-md shadow-orange-500/30"
                        : "text-slate-400 hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">PHONE / MOBILE</span>
                  </button>
                </div>
                <div className="mt-1 text-center text-[9px] font-semibold tracking-wider text-slate-400">
                  {touchControlsEnabled
                    ? "Touch Joystick + On-Screen Fire/ADS Buttons"
                    : "Mouse Pointer Lock + WASD Keyboard Controls"}
                </div>
              </div>

              {/* Large Glowing CS2 Green/Orange PLAY Button */}
              <button
                type="button"
                onClick={handlePlayMatch}
                className="group relative flex items-center justify-center gap-3 overflow-hidden rounded-xl border border-emerald-300/60 bg-gradient-to-r from-emerald-500 via-emerald-400 to-orange-500 px-8 py-4 text-lg font-black uppercase tracking-[0.26em] text-slate-950 shadow-[0_0_35px_rgba(16,185,129,0.5)] transition-all hover:scale-[1.02] hover:shadow-[0_0_48px_rgba(249,115,22,0.6)] active:scale-[0.98]"
              >
                <Play className="h-5 w-5 fill-current transition-transform group-hover:translate-x-0.5" />
                PLAY
              </button>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
