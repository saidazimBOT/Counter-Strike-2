"use client";

import React, { useEffect, useRef } from "react";
import { Bomb, Crosshair, Heart, Shield, ShoppingBag, Skull, Smartphone, Wrench } from "lucide-react";
import { useGameStore } from "@/store/gameStore";
import { WEAPON_CONFIG, type WeaponSlot } from "@/lib/weapons";
import { runtimeState, safeExitPointerLock, safeRequestPointerLock, stopAllFiring } from "@/lib/runtime";
import { networkManager } from "@/lib/network";
import { Radar } from "./Radar";
import { BuyMenu } from "./BuyMenu";
import { Scoreboard } from "./Scoreboard";
import { MobileControls } from "./MobileControls";

function formatTime(sec: number) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, "0")}`;
}

export function Hud() {
  const ctScore = useGameStore((s) => s.ctScore);
  const tScore = useGameStore((s) => s.tScore);
  const round = useGameStore((s) => s.round);
  const phase = useGameStore((s) => s.phase);
  const roundTimeLeft = useGameStore((s) => s.roundTimeLeft);
  const buyTimeLeft = useGameStore((s) => s.buyTimeLeft);
  const roundWinner = useGameStore((s) => s.roundWinner);
  const roundEndReason = useGameStore((s) => s.roundEndReason);
  const c4Planted = useGameStore((s) => s.c4Planted);
  const c4Site = useGameStore((s) => s.c4Site);
  const hp = useGameStore((s) => s.hp);
  const armor = useGameStore((s) => s.armor);
  const hasHelmet = useGameStore((s) => s.hasHelmet);
  const hasDefuseKit = useGameStore((s) => s.hasDefuseKit);
  const money = useGameStore((s) => s.money);
  const alive = useGameStore((s) => s.alive);
  const playerTeam = useGameStore((s) => s.playerTeam);
  const activeSlot = useGameStore((s) => s.activeSlot);
  const slots = useGameStore((s) => s.slots);
  const ammo = useGameStore((s) => s.ammo);
  const reloading = useGameStore((s) => s.reloading);
  const inPlantZone = useGameStore((s) => s.inPlantZone);
  const hoveredTarget = useGameStore((s) => s.hoveredTarget);
  const actors = useGameStore((s) => s.actors);
  const killFeed = useGameStore((s) => s.killFeed);
  const pointerLocked = useGameStore((s) => s.pointerLocked);
  const buyMenuOpen = useGameStore((s) => s.buyMenuOpen);
  const splashDismissed = useGameStore((s) => s.splashDismissed);
  const touchControlsEnabled = useGameStore((s) => s.touchControlsEnabled);
  const adsActive = useGameStore((s) => s.adsActive);
  const sensitivity = useGameStore((s) => s.sensitivity);
  const mode = useGameStore((s) => s.mode);
  const roomCode = useGameStore((s) => s.roomCode);

  const setSensitivity = useGameStore((s) => s.setSensitivity);
  const setBuyMenuOpen = useGameStore((s) => s.setBuyMenuOpen);
  const setTouchControlsEnabled = useGameStore((s) => s.setTouchControlsEnabled);
  const returnToMenu = useGameStore((s) => s.returnToMenu);

  // Imperative DOM refs updated directly from useFrame (ZERO React re-renders)
  const chTopRef = useRef<HTMLDivElement>(null);
  const chBottomRef = useRef<HTMLDivElement>(null);
  const chLeftRef = useRef<HTMLDivElement>(null);
  const chRightRef = useRef<HTMLDivElement>(null);
  const damageFlashRef = useRef<HTMLDivElement>(null);
  const hitmarkerRef = useRef<HTMLDivElement>(null);
  const actionBoxRef = useRef<HTMLDivElement>(null);
  const actionLabelRef = useRef<HTMLDivElement>(null);
  const actionFillRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    runtimeState.hudCallbacks.setCrosshairGap = (gap: number) => {
      const px = `${gap.toFixed(1)}px`;
      if (chTopRef.current) chTopRef.current.style.bottom = px;
      if (chBottomRef.current) chBottomRef.current.style.top = px;
      if (chLeftRef.current) chLeftRef.current.style.right = px;
      if (chRightRef.current) chRightRef.current.style.left = px;
    };

    runtimeState.hudCallbacks.setDamageFlash = (opacity: number) => {
      if (!damageFlashRef.current) return;
      damageFlashRef.current.style.opacity = opacity > 0.01 ? opacity.toFixed(2) : "0";
    };

    runtimeState.hudCallbacks.setHitmarker = (active: boolean, headshot: boolean) => {
      const el = hitmarkerRef.current;
      if (!el) return;
      el.style.display = active ? "block" : "none";
      el.style.color = headshot ? "#ef4444" : "#ffffff";
      el.style.transform = headshot
        ? "translate(-50%, -50%) scale(1.3)"
        : "translate(-50%, -50%) scale(1)";
    };

    runtimeState.hudCallbacks.setActionProgress = (
      kind: "reload" | "plant" | "defuse" | null,
      p: number
    ) => {
      const box = actionBoxRef.current;
      const label = actionLabelRef.current;
      const fill = actionFillRef.current;
      if (!box || !label || !fill) return;
      if (!kind || p <= 0) {
        box.style.display = "none";
        return;
      }
      box.style.display = "block";
      fill.style.width = `${Math.min(100, Math.max(0, p * 100)).toFixed(1)}%`;
      if (kind === "plant") {
        label.textContent = "Planting C4...";
        label.style.color = "#f87171";
        fill.style.backgroundColor = "#ef4444";
      } else if (kind === "defuse") {
        label.textContent = hasDefuseKit ? "Defusing C4 (Kit 5s)..." : "Defusing C4 (10s)...";
        label.style.color = "#38bdf8";
        fill.style.backgroundColor = "#38bdf8";
      } else {
        label.textContent = "Reloading...";
        label.style.color = "#fcd34d";
        fill.style.backgroundColor = "#fbbf24";
      }
    };

    return () => {
      runtimeState.hudCallbacks.setCrosshairGap = null;
      runtimeState.hudCallbacks.setDamageFlash = null;
      runtimeState.hudCallbacks.setHitmarker = null;
      runtimeState.hudCallbacks.setActionProgress = null;
    };
  }, [hasDefuseKit]);

  const actorList = Object.values(actors);
  const ctActors = actorList.filter((a) => a.team === "CT");
  const tActors = actorList.filter((a) => a.team === "T");

  const activeWeaponId = slots[activeSlot] ?? slots[2] ?? "ModularPistol";
  const activeWeapon = WEAPON_CONFIG[activeWeaponId];
  const curAmmo = ammo[activeWeaponId] ?? { mag: 0, reserve: 0 };

  const lockPointer = () => {
    stopAllFiring(true);
    const el = document.getElementById("game-canvas-container");
    safeRequestPointerLock(el);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-10 select-none">
      {/* Damage Vignette */}
      <div
        ref={damageFlashRef}
        className="fixed inset-0 bg-red-600/40"
        style={{ opacity: 0 }}
      />

      {/* Top Left: Radar + Live FPS */}
      <Radar />

      {/* Top Center: Team Scores, Alive Players, Round Timer / C4 Icon */}
      <div className="fixed left-1/2 top-3 -translate-x-1/2 flex items-center gap-2">
        <div className="hidden sm:flex items-center gap-1 rounded-md border border-sky-500/30 bg-slate-950/75 px-2 py-1.5 backdrop-blur-md">
          {ctActors.map((a) => (
            <div
              key={a.id}
              title={a.name}
              className={`h-6 w-5 rounded-xs flex items-center justify-center text-[10px] font-bold border ${
                a.alive
                  ? "bg-sky-600/40 border-sky-400/60 text-sky-100"
                  : "bg-slate-900/70 border-slate-700/40 text-slate-600"
              }`}
            >
              {a.alive ? "CT" : "✕"}
            </div>
          ))}
        </div>

        <div className="flex items-center overflow-hidden rounded-lg border border-slate-700/70 bg-slate-950/85 shadow-xl backdrop-blur-md">
          <div className="bg-sky-900/60 px-3.5 py-1.5 text-center border-r border-slate-800">
            <div className="text-[10px] font-bold tracking-wider text-sky-300">CT</div>
            <div className="font-mono text-xl font-black leading-none text-white">{ctScore}</div>
          </div>

          <div className="min-w-[82px] px-3 py-1 text-center">
            {c4Planted ? (
              <div className="flex flex-col items-center animate-pulse text-red-500">
                <Bomb className="h-5 w-5" />
                <span className="text-[9px] font-extrabold tracking-widest">SITE {c4Site}</span>
              </div>
            ) : (
              <>
                <div className="font-mono text-lg font-extrabold leading-tight text-slate-100">
                  {formatTime(roundTimeLeft)}
                </div>
                <div className="text-[9px] font-bold uppercase tracking-widest text-slate-400">
                  {phase === "buy" ? `PREP ${Math.ceil(buyTimeLeft)}s` : `RND ${round}`}
                </div>
              </>
            )}
          </div>

          <div className="bg-amber-900/50 px-3.5 py-1.5 text-center border-l border-slate-800">
            <div className="text-[10px] font-bold tracking-wider text-amber-300">T</div>
            <div className="font-mono text-xl font-black leading-none text-white">{tScore}</div>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-1 rounded-md border border-amber-500/30 bg-slate-950/75 px-2 py-1.5 backdrop-blur-md">
          {tActors.map((a) => (
            <div
              key={a.id}
              title={a.name}
              className={`h-6 w-5 rounded-xs flex items-center justify-center text-[10px] font-bold border ${
                a.alive
                  ? "bg-amber-600/40 border-amber-400/60 text-amber-100"
                  : "bg-slate-900/70 border-slate-700/40 text-slate-600"
              }`}
            >
              {a.alive ? "T" : "✕"}
            </div>
          ))}
        </div>
      </div>

      {/* Top Right: Kill Feed & Buy Menu Trigger */}
      <div className="fixed right-4 top-4 flex flex-col items-end gap-1.5">
        <div className="flex items-center gap-2">
          {mode === "multiplayer" && roomCode && (
            <div className="rounded border border-slate-700/70 bg-slate-950/80 px-2.5 py-1 text-[11px] font-semibold text-slate-300">
              ROOM: <span className="font-mono font-bold text-amber-400">{roomCode}</span>
            </div>
          )}
          <button
            onClick={() => {
              stopAllFiring(true);
              safeExitPointerLock();
              setBuyMenuOpen(true);
            }}
            className="pointer-events-auto flex items-center gap-1.5 rounded border border-amber-500/40 bg-slate-950/80 px-2.5 py-1 text-[11px] font-bold uppercase text-amber-300 hover:bg-slate-900 transition"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            Loadout [B]
          </button>
        </div>

        {killFeed.map((kf) => (
          <div
            key={kf.id}
            className="flex items-center gap-2 rounded border border-slate-800/80 bg-slate-950/80 px-3 py-1 text-xs font-semibold shadow"
          >
            <span className={kf.attackerTeam === "CT" ? "text-sky-400" : "text-amber-400"}>
              {kf.attacker}
            </span>
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-300">
              {kf.weapon === "C4"
                ? "C4"
                : kf.weapon === "Hand_grenade"
                  ? "HE"
                  : kf.weapon === "Molotov"
                    ? "FIRE"
                    : WEAPON_CONFIG[kf.weapon]?.shortName ?? kf.weapon}
            </span>
            {kf.headshot && <Skull className="h-3.5 w-3.5 text-red-500" />}
            <span className={kf.victimTeam === "CT" ? "text-sky-400" : "text-amber-400"}>
              {kf.victim}
            </span>
          </div>
        ))}
      </div>

      {/* Sniper Scope Overlay when ADS with AWP */}
      {alive && !buyMenuOpen && adsActive && activeWeaponId === "Sniper_1" && (
        <div className="fixed inset-0 z-10 flex items-center justify-center pointer-events-none">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_28%,rgba(2,6,23,0.98)_31%)]" />
          <div className="relative h-[62vh] w-[62vh] rounded-full border-4 border-slate-900 shadow-[0_0_0_9999px_rgba(2,6,23,0.92)]">
            <div className="absolute left-0 right-0 top-1/2 h-[1px] bg-black/90" />
            <div className="absolute top-0 bottom-0 left-1/2 w-[1px] bg-black/90" />
            <div className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500" />
          </div>
        </div>
      )}

      {/* Classic Crisp CS2 Green Crosshair (4 thin lines + 1px black outline, 60Hz DOM ref) */}
      {alive && !buyMenuOpen && !(adsActive && activeWeaponId === "Sniper_1") && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div
            ref={chTopRef}
            className="absolute left-1/2 w-[2px] h-[9px] -translate-x-1/2"
            style={{
              bottom: "3px",
              backgroundColor: "#22ff44",
              boxShadow: "0 0 0 1px #000000",
            }}
          />
          <div
            ref={chBottomRef}
            className="absolute left-1/2 w-[2px] h-[9px] -translate-x-1/2"
            style={{
              top: "3px",
              backgroundColor: "#22ff44",
              boxShadow: "0 0 0 1px #000000",
            }}
          />
          <div
            ref={chLeftRef}
            className="absolute top-1/2 h-[2px] w-[9px] -translate-y-1/2"
            style={{
              right: "3px",
              backgroundColor: "#22ff44",
              boxShadow: "0 0 0 1px #000000",
            }}
          />
          <div
            ref={chRightRef}
            className="absolute top-1/2 h-[2px] w-[9px] -translate-y-1/2"
            style={{
              left: "3px",
              backgroundColor: "#22ff44",
              boxShadow: "0 0 0 1px #000000",
            }}
          />

          {/* Hitmarker (imperative DOM ref) */}
          <div
            ref={hitmarkerRef}
            className="absolute left-1/2 top-1/2"
            style={{ display: "none", transform: "translate(-50%, -50%)" }}
          >
            <Crosshair className="h-6 w-6 rotate-45" />
          </div>
        </div>
      )}

      {/* Hovered Enemy Health Bar */}
      {alive && !buyMenuOpen && hoveredTarget && (
        <div className="fixed left-1/2 top-[54%] -translate-x-1/2 flex flex-col items-center gap-1 rounded bg-slate-950/80 px-2.5 py-1 border border-red-500/40 shadow">
          <div className="text-[11px] font-bold tracking-wide text-red-400">
            {hoveredTarget.name} <span className="font-mono text-white">({hoveredTarget.hp} HP)</span>
          </div>
          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-red-500"
              style={{ width: `${Math.max(0, Math.min(100, hoveredTarget.hp))}%` }}
            />
          </div>
        </div>
      )}

      {/* Center Contextual Prompts & Imperative Progress Bar */}
      <div className="fixed left-1/2 top-[62%] -translate-x-1/2 flex flex-col items-center gap-2">
        {!alive && phase === "live" && (
          <div className="rounded-md border border-slate-700 bg-slate-950/85 px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-slate-300">
            Spectating Teammates
          </div>
        )}

        {alive && playerTeam === "T" && slots[4] === "C4" && inPlantZone && !c4Planted && (
          <div className="rounded-md border border-red-500/40 bg-slate-950/80 px-4 py-1.5 text-xs font-bold text-red-300">
            Bomb Site {inPlantZone} — Hold <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-white">E</kbd> for 3s to Plant C4
          </div>
        )}

        <div
          ref={actionBoxRef}
          style={{ display: reloading ? "block" : "none" }}
          className="w-56 rounded-md border border-slate-700 bg-slate-950/90 p-2"
        >
          <div
            ref={actionLabelRef}
            className="mb-1 text-center text-[11px] font-bold uppercase tracking-wider text-amber-300"
          >
            Reloading...
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded bg-slate-800">
            <div ref={actionFillRef} className="h-full bg-amber-400" style={{ width: "0%" }} />
          </div>
        </div>
      </div>

      {/* Round End / Match End Banner */}
      {(phase === "round_end" || phase === "match_end") && (
        <div className="fixed left-1/2 top-28 -translate-x-1/2 rounded-xl border border-slate-600/70 bg-slate-950/90 px-8 py-4 text-center shadow-2xl backdrop-blur-md">
          <div
            className={`text-2xl font-black uppercase tracking-widest ${
              roundWinner === "CT" ? "text-sky-400" : "text-amber-400"
            }`}
          >
            {phase === "match_end"
              ? `${roundWinner === "CT" ? "Counter-Terrorists" : "Terrorists"} Win the Match!`
              : `${roundWinner === "CT" ? "Counter-Terrorists" : "Terrorists"} Win`}
          </div>
          <div className="mt-1 text-sm text-slate-300">{roundEndReason}</div>
          {phase === "match_end" && (
            <button
              onClick={() => {
                networkManager.disconnect();
                returnToMenu();
              }}
              className="pointer-events-auto mt-4 rounded-lg bg-amber-500 px-5 py-2 text-sm font-bold text-slate-950 hover:bg-amber-400 transition"
            >
              Return to Main Menu
            </button>
          )}
        </div>
      )}

      {/* Bottom Left: HP, Armor/Helmet, Money */}
      <div className="fixed bottom-4 left-4 flex flex-col gap-2">
        <div className="flex items-center gap-3 rounded-lg border border-slate-700/60 bg-slate-950/80 px-4 py-2.5 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <Heart
              className={`h-5 w-5 ${hp <= 25 ? "text-red-500 animate-pulse" : "text-emerald-400"}`}
            />
            <div>
              <div className="font-mono text-2xl font-black leading-none text-white">{hp}</div>
              <div className="mt-1 h-1.5 w-20 sm:w-24 overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full transition-all ${hp <= 25 ? "bg-red-500" : "bg-emerald-400"}`}
                  style={{ width: `${hp}%` }}
                />
              </div>
            </div>
          </div>

          <div className="h-8 w-px bg-slate-800" />

          <div className="flex items-center gap-2">
            <Shield className={`h-5 w-5 ${armor > 0 ? "text-sky-400" : "text-slate-600"}`} />
            <div>
              <div className="font-mono text-xl font-bold leading-none text-slate-100">{armor}</div>
              <div className="text-[10px] font-semibold uppercase text-slate-400">
                {hasHelmet ? "Kevlar+Helm" : armor > 0 ? "Kevlar" : "No Armor"}
              </div>
            </div>
          </div>

          {hasDefuseKit && (
            <>
              <div className="h-8 w-px bg-slate-800" />
              <div className="flex items-center gap-1 text-sky-400" title="Defuse Kit">
                <Wrench className="h-4 w-4" />
                <span className="text-[10px] font-bold uppercase">Kit</span>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="w-fit rounded-lg border border-emerald-500/30 bg-slate-950/80 px-4 py-1.5 font-mono text-lg sm:text-xl font-black text-emerald-400 backdrop-blur-md">
            ${money.toLocaleString()}
          </div>
          {!touchControlsEnabled && (
            <div className="hidden md:block rounded-md border border-slate-700/60 bg-slate-950/75 px-2.5 py-1.5 text-[10px] font-semibold tracking-wide text-slate-300 backdrop-blur-md">
              Tip: Use <kbd className="rounded bg-slate-800 px-1 py-0.5 font-mono text-amber-300">C</kbd> to crouch (avoids Ctrl+W)
            </div>
          )}
        </div>
      </div>

      {/* Bottom Right: Weapon Slots (1-4) & Ammo Counter */}
      <div className="fixed bottom-4 right-4 flex flex-col items-end gap-2">
        <div className="hidden sm:flex flex-col items-end gap-1">
          {([1, 2, 3, 4] as WeaponSlot[]).map((sl) => {
            const wid = slots[sl];
            if (!wid) return null;
            const active = activeSlot === sl;
            return (
              <div
                key={sl}
                className={`flex items-center gap-2.5 rounded px-3 py-1 text-xs font-bold transition ${
                  active
                    ? "bg-amber-500/25 text-amber-300 border border-amber-400/60"
                    : "bg-slate-950/65 text-slate-400 border border-slate-800/60"
                }`}
              >
                <span>{WEAPON_CONFIG[wid].shortName}</span>
                <span className="font-mono text-[11px] opacity-80">[{sl}]</span>
              </div>
            );
          })}
        </div>

        <div className="flex items-baseline gap-2 rounded-lg border border-slate-700/60 bg-slate-950/85 px-4 py-2 backdrop-blur-md">
          <span className="mr-2 text-xs font-bold uppercase tracking-wider text-slate-400">
            {activeWeapon.shortName}
          </span>
          {activeWeapon.magazineSize > 0 ? (
            <>
              <span className="font-mono text-3xl font-black text-white">{curAmmo.mag}</span>
              <span className="font-mono text-base font-bold text-slate-400">
                / {curAmmo.reserve}
              </span>
            </>
          ) : (
            <span className="font-mono text-xl font-bold text-slate-300">—</span>
          )}
        </div>
      </div>

      {/* Modals & Mobile Controls */}
      <MobileControls />
      <BuyMenu />
      <Scoreboard />

      {/* Pointer Unlock / Pause Overlay (Never kicks player to Main Menu) */}
      {splashDismissed &&
        !touchControlsEnabled &&
        !pointerLocked &&
        !buyMenuOpen &&
        phase !== "match_end" && (
        <div
          onClick={lockPointer}
          className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900/95 p-6 text-center shadow-2xl"
          >
            <h3 className="text-xl font-black uppercase tracking-widest text-amber-400">
              PAUSED — CLICK TO RESUME
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              WASD Move • Right Click ADS • Shift Walk • C / Ctrl Crouch • R Reload • Q Quick-Switch • B Loadout • E Plant/Defuse • 1-4 Slots
            </p>
            <p className="mt-1.5 text-[11px] font-semibold text-emerald-400/90">
              Tip: Press <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-white">C</kbd> to crouch so Ctrl+W never triggers browser tab close.
            </p>

            <div className="my-5 text-left">
              <div className="mb-1 flex justify-between text-xs font-semibold text-slate-300">
                <span>Mouse Sensitivity</span>
                <span className="font-mono text-amber-400">{sensitivity.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0.2"
                max="2.5"
                step="0.05"
                value={sensitivity}
                onChange={(e) => setSensitivity(parseFloat(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                onClick={lockPointer}
                className="w-full rounded-lg bg-amber-500 py-2.5 text-sm font-black uppercase tracking-wider text-slate-950 hover:bg-amber-400 transition"
              >
                CLICK TO RESUME
              </button>
              <button
                onClick={() => setTouchControlsEnabled(true)}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-sky-500/40 bg-sky-950/40 py-2 text-xs font-bold uppercase tracking-wider text-sky-300 hover:bg-sky-900/40 transition"
              >
                <Smartphone className="h-4 w-4" />
                Switch to Touch / Mobile Controls
              </button>
              <button
                onClick={() => {
                  networkManager.disconnect();
                  returnToMenu();
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-800 py-2 text-xs font-bold uppercase tracking-wider text-slate-300 hover:bg-slate-700 transition"
              >
                Leave Match to Main Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
