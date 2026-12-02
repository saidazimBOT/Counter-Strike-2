"use client";

import React, { useEffect, useRef, useState } from "react";
import { Bomb, Crosshair, RefreshCw, ShoppingBag, ArrowUp, Repeat } from "lucide-react";
import { useThree } from "@react-three/fiber";
import { runtimeState, stopAllFiring } from "@/lib/runtime";
import { useGameStore } from "@/store/gameStore";
import { soundEngine } from "@/lib/sound";

/**
 * Syncs mobile touch look deltas onto the Three.js PerspectiveCamera inside R3F
 * by writing via a shared look delta ref.
 */
export const mobileLookRef = {
  dx: 0,
  dy: 0,
};

export function MobileCameraLookDriver() {
  const { camera } = useThree();
  React.useEffect(() => {
    let raf = 0;
    const step = () => {
      if (mobileLookRef.dx !== 0 || mobileLookRef.dy !== 0) {
        const sens = useGameStore.getState().sensitivity * 0.0045;
        camera.rotation.order = "YXZ";
        camera.rotation.y -= mobileLookRef.dx * sens;
        camera.rotation.x = Math.max(
          -Math.PI / 2 + 0.05,
          Math.min(Math.PI / 2 - 0.05, camera.rotation.x - mobileLookRef.dy * sens)
        );
        mobileLookRef.dx = 0;
        mobileLookRef.dy = 0;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [camera]);
  return null;
}

export function MobileControls() {
  const touchControlsEnabled = useGameStore((s) => s.touchControlsEnabled);
  const alive = useGameStore((s) => s.alive);
  const buyMenuOpen = useGameStore((s) => s.buyMenuOpen);
  const adsActive = useGameStore((s) => s.adsActive);
  const inPlantZone = useGameStore((s) => s.inPlantZone);
  const c4Planted = useGameStore((s) => s.c4Planted);
  const playerTeam = useGameStore((s) => s.playerTeam);
  const slots = useGameStore((s) => s.slots);

  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const joyTouchId = useRef<number | null>(null);
  const joyCenter = useRef({ x: 0, y: 0 });
  const lookTouchId = useRef<number | null>(null);
  const lastLookPos = useRef({ x: 0, y: 0 });
  const shootTouchId = useRef<number | null>(null);

  const visible = touchControlsEnabled && alive && !buyMenuOpen;

  // Ensure mobile shoot/movement never remain stuck when hidden, dead, or unmounted
  useEffect(() => {
    if (!visible) {
      joyTouchId.current = null;
      lookTouchId.current = null;
      shootTouchId.current = null;
      setKnobOffset({ x: 0, y: 0 });
      stopAllFiring(true);
    }
    return () => {
      joyTouchId.current = null;
      lookTouchId.current = null;
      shootTouchId.current = null;
      stopAllFiring(true);
    };
  }, [visible]);

  if (!visible) return null;

  const showPlantOrDefuse =
    (playerTeam === "T" && slots[4] === "C4" && inPlantZone && !c4Planted) ||
    (playerTeam === "CT" && c4Planted);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none touch-none">
      {/* Right Half Touch-to-Look Area */}
      <div
        className="pointer-events-auto fixed right-0 top-0 bottom-0 left-1/2"
        onTouchStart={(e) => {
          soundEngine.unlock();
          const t = e.changedTouches[0];
          if (lookTouchId.current === null && t) {
            lookTouchId.current = t.identifier;
            lastLookPos.current = { x: t.clientX, y: t.clientY };
          }
        }}
        onTouchMove={(e) => {
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (t.identifier === lookTouchId.current) {
              mobileLookRef.dx += t.clientX - lastLookPos.current.x;
              mobileLookRef.dy += t.clientY - lastLookPos.current.y;
              lastLookPos.current = { x: t.clientX, y: t.clientY };
            }
          }
        }}
        onTouchEnd={(e) => {
          for (let i = 0; i < e.changedTouches.length; i++) {
            if (e.changedTouches[i].identifier === lookTouchId.current) {
              lookTouchId.current = null;
            }
          }
        }}
        onTouchCancel={(e) => {
          for (let i = 0; i < e.changedTouches.length; i++) {
            if (e.changedTouches[i].identifier === lookTouchId.current) {
              lookTouchId.current = null;
            }
          }
        }}
      />

      {/* Left Virtual Movement Joystick */}
      <div
        className="pointer-events-auto fixed bottom-24 left-8 h-32 w-32 rounded-full border-2 border-slate-400/40 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center"
        onTouchStart={(e) => {
          soundEngine.unlock();
          const t = e.changedTouches[0];
          if (!t) return;
          const rect = e.currentTarget.getBoundingClientRect();
          joyTouchId.current = t.identifier;
          joyCenter.current = {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
          };
        }}
        onTouchMove={(e) => {
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (t.identifier === joyTouchId.current) {
              const dx = t.clientX - joyCenter.current.x;
              const dy = t.clientY - joyCenter.current.y;
              const maxR = 46;
              const dist = Math.hypot(dx, dy);
              const clampedDist = Math.min(dist, maxR);
              const angle = Math.atan2(dy, dx);
              const kx = Math.cos(angle) * clampedDist;
              const ky = Math.sin(angle) * clampedDist;
              setKnobOffset({ x: kx, y: ky });
              runtimeState.mobileMoveX = kx / maxR;
              runtimeState.mobileMoveY = -ky / maxR;
            }
          }
        }}
        onTouchEnd={(e) => {
          for (let i = 0; i < e.changedTouches.length; i++) {
            if (e.changedTouches[i].identifier === joyTouchId.current) {
              joyTouchId.current = null;
              setKnobOffset({ x: 0, y: 0 });
              runtimeState.mobileMoveX = 0;
              runtimeState.mobileMoveY = 0;
            }
          }
        }}
        onTouchCancel={(e) => {
          for (let i = 0; i < e.changedTouches.length; i++) {
            if (e.changedTouches[i].identifier === joyTouchId.current) {
              joyTouchId.current = null;
              setKnobOffset({ x: 0, y: 0 });
              runtimeState.mobileMoveX = 0;
              runtimeState.mobileMoveY = 0;
            }
          }
        }}
      >
        <div
          className="h-12 w-12 rounded-full bg-amber-400/80 shadow-lg border border-amber-200"
          style={{ transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)` }}
        />
      </div>

      {/* Right Action Buttons */}
      <div className="pointer-events-auto fixed bottom-24 right-6 flex flex-col items-end gap-3">
        <div className="flex items-center gap-2.5">
          {/* Buy Menu */}
          <button
            onTouchStart={(e) => {
              e.stopPropagation();
              useGameStore.getState().setBuyMenuOpen(true);
            }}
            onClick={() => useGameStore.getState().setBuyMenuOpen(true)}
            className="flex h-12 w-12 items-center justify-center rounded-full border border-amber-400/50 bg-slate-900/80 text-amber-300 shadow"
          >
            <ShoppingBag className="h-5 w-5" />
          </button>

          {/* Switch Weapon */}
          <button
            onTouchStart={(e) => {
              e.stopPropagation();
              useGameStore.getState().cycleSlot(1);
            }}
            className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-500/50 bg-slate-900/80 text-slate-200 shadow"
          >
            <Repeat className="h-5 w-5" />
          </button>

          {/* ADS Toggle */}
          <button
            onTouchStart={(e) => {
              e.stopPropagation();
              const next = !runtimeState.aiming;
              runtimeState.aiming = next;
              useGameStore.getState().setAdsActive(next);
            }}
            className={`flex h-12 w-12 items-center justify-center rounded-full border shadow ${
              adsActive
                ? "border-sky-400 bg-sky-500/40 text-white"
                : "border-slate-500/50 bg-slate-900/80 text-slate-200"
            }`}
          >
            <Crosshair className="h-5 w-5" />
          </button>
        </div>

        <div className="flex items-center gap-3">
          {/* Reload */}
          <button
            onTouchStart={(e) => {
              e.stopPropagation();
              useGameStore.getState().startReload();
            }}
            className="flex h-14 w-14 items-center justify-center rounded-full border border-slate-500/50 bg-slate-900/80 text-slate-200 shadow"
          >
            <RefreshCw className="h-5 w-5" />
          </button>

          {/* Jump */}
          <button
            onTouchStart={(e) => {
              e.stopPropagation();
              runtimeState.mobileJump = true;
            }}
            className="flex h-14 w-14 items-center justify-center rounded-full border border-slate-500/50 bg-slate-900/80 text-slate-200 shadow"
          >
            <ArrowUp className="h-6 w-6" />
          </button>

          {/* Shoot */}
          <button
            type="button"
            onTouchStart={(e) => {
              e.stopPropagation();
              soundEngine.unlock();
              const t = e.changedTouches[0];
              if (t) shootTouchId.current = t.identifier;
              runtimeState.mobileShoot = true;
            }}
            onTouchEnd={(e) => {
              e.stopPropagation();
              for (let i = 0; i < e.changedTouches.length; i++) {
                if (
                  shootTouchId.current === null ||
                  e.changedTouches[i].identifier === shootTouchId.current
                ) {
                  shootTouchId.current = null;
                  runtimeState.mobileShoot = false;
                  runtimeState.semiAutoLocked = false;
                }
              }
            }}
            onTouchCancel={(e) => {
              e.stopPropagation();
              shootTouchId.current = null;
              runtimeState.mobileShoot = false;
              runtimeState.semiAutoLocked = false;
            }}
            className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-red-400 bg-red-600/75 text-sm font-black uppercase tracking-wider text-white shadow-xl active:scale-95"
          >
            FIRE
          </button>
        </div>

        {/* Plant / Defuse Hold Button */}
        {showPlantOrDefuse && (
          <button
            type="button"
            onTouchStart={(e) => {
              e.stopPropagation();
              runtimeState.mobilePlantDefuse = true;
            }}
            onTouchEnd={(e) => {
              e.stopPropagation();
              runtimeState.mobilePlantDefuse = false;
            }}
            onTouchCancel={(e) => {
              e.stopPropagation();
              runtimeState.mobilePlantDefuse = false;
            }}
            className="flex items-center gap-2 rounded-full border border-amber-400 bg-amber-600/85 px-5 py-3 text-xs font-black uppercase tracking-widest text-white shadow-xl"
          >
            <Bomb className="h-4 w-4" />
            {c4Planted ? "Hold Defuse" : "Hold Plant"}
          </button>
        )}
      </div>
    </div>
  );
}
