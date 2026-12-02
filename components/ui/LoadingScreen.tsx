"use client";

import React, { useEffect, useRef, useState } from "react";
import { useProgress } from "@react-three/drei";
import { useGameStore } from "@/store/gameStore";
import { triggerWeaponPreload } from "@/components/game/WeaponViewModel";
import { preloadAvailableCharacters } from "@/components/game/CharacterModel";
import { preloadLobbyProps } from "@/components/game/LobbyScene";
import { soundEngine } from "@/lib/sound";
import { stopAllFiring } from "@/lib/runtime";

interface LoadingScreenProps {
  imageSrc: string;
}

export function LoadingScreen({ imageSrc }: LoadingScreenProps) {
  const { active, progress: assetProgress, loaded, total } = useProgress();

  const splashDismissed = useGameStore((s) => s.splashDismissed);
  const preloadProgress = useGameStore((s) => s.preloadProgress);
  const preloadStatus = useGameStore((s) => s.preloadStatus);
  const worldCompiled = useGameStore((s) => s.worldCompiled);
  const viewmodelCompiled = useGameStore((s) => s.viewmodelCompiled);
  const dismissSplash = useGameStore((s) => s.dismissSplash);

  const [displayPercent, setDisplayPercent] = useState(1);
  const [fadingOut, setFadingOut] = useState(false);
  const [readyTimeoutHit, setReadyTimeoutHit] = useState(false);

  const displayRef = useRef(1);
  const targetRef = useRef(1);
  const transitionStartedRef = useRef(false);
  const [statusLabel, setStatusLabel] = useState("Preloading Weapons & Operators...");

  // Start preloading all .glb weapon & character models and Web Audio buffers on mount
  useEffect(() => {
    triggerWeaponPreload();
    preloadLobbyProps();
    void preloadAvailableCharacters();
    soundEngine.preload();

    const safetyTimer = setTimeout(() => {
      setReadyTimeoutHit(true);
    }, 9000);
    return () => clearTimeout(safetyTimer);
  }, []);

  // Compute real milestone target (1% -> 100%)
  useEffect(() => {
    const assetsFinished = (total > 0 && !active && loaded >= total) || assetProgress >= 100;
    const shadersCompiled = (worldCompiled && viewmodelCompiled) || readyTimeoutHit;

    let nextTarget = 1;
    let nextStatus = "Preloading Weapons & Operators...";

    if (shadersCompiled) {
      nextTarget = 100;
      nextStatus = "Entering CS2 Lobby...";
    } else if (assetsFinished) {
      nextTarget = Math.max(72, preloadProgress);
      nextStatus =
        preloadProgress >= 85
          ? "Compiling WebGL Shaders..."
          : preloadStatus || "Building Map & Characters...";
    } else {
      const normalizedAsset = total > 0 ? (loaded / total) * 100 : assetProgress;
      nextTarget = Math.max(1, Math.min(68, Math.round(1 + (normalizedAsset / 100) * 67)));
      nextStatus = "Preloading Weapons & Operators...";
    }

    if (nextTarget > targetRef.current) {
      targetRef.current = nextTarget;
    }
    setStatusLabel(nextStatus);
  }, [
    active,
    assetProgress,
    loaded,
    total,
    preloadProgress,
    preloadStatus,
    worldCompiled,
    viewmodelCompiled,
    readyTimeoutHit,
  ]);

  // Smoothly animate progress bar from 1% to 100%
  useEffect(() => {
    let raf = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const cur = displayRef.current;
      const tgt = targetRef.current;
      if (cur < tgt) {
        const speed = tgt === 100 ? 78 : 48;
        const next = Math.min(tgt, cur + Math.max(14, (tgt - cur) * 5.0) * dt + speed * dt * 0.25);
        displayRef.current = next;
        const rounded = Math.min(100, Math.max(1, Math.round(next)));
        setDisplayPercent(rounded);
      }

      if (displayRef.current < 100 || targetRef.current < 100) {
        raf = requestAnimationFrame(tick);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const isReady =
    displayPercent >= 100 && ((worldCompiled && viewmodelCompiled) || readyTimeoutHit);

  // Automatically transition smoothly into CS2 3D Main Menu Lobby at 100%
  useEffect(() => {
    if (!isReady || transitionStartedRef.current || splashDismissed) return;
    transitionStartedRef.current = true;
    stopAllFiring(true);

    const holdTimer = setTimeout(() => {
      setFadingOut(true);
    }, 240);

    const dismissTimer = setTimeout(() => {
      dismissSplash();
    }, 700);

    return () => {
      clearTimeout(holdTimer);
      clearTimeout(dismissTimer);
    };
  }, [isReady, splashDismissed, dismissSplash]);

  if (splashDismissed) return null;

  return (
    <div
      className={`fixed inset-0 z-50 h-screen w-screen overflow-hidden bg-black select-none transition-opacity duration-500 ${
        fadingOut ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      {/* Full-Screen CS2 Loading Artwork */}
      <img
        src={imageSrc}
        alt="Counter-Strike 2 Loading"
        draggable={false}
        className="fixed inset-0 h-screen w-screen object-cover"
      />

      {/* Subtle Vignette & Bottom CS2 Dark Gradient Overlay */}
      <div className="pointer-events-none fixed inset-0 z-10 bg-gradient-to-t from-black/95 via-black/20 to-black/35" />

      {/* Sleek CS2-Style Bottom Gradient Loading Bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black via-black/90 to-transparent px-6 pb-9 pt-20 sm:px-14">
        <div className="mx-auto max-w-4xl">
          <div className="mb-2.5 flex items-end justify-between">
            <div className="flex items-center gap-2.5">
              <span
                className={`inline-block h-2 w-2 rounded-full ${
                  isReady ? "bg-emerald-400" : "bg-orange-500 animate-pulse"
                }`}
              />
              <span className="text-xs font-bold uppercase tracking-[0.22em] text-slate-200 sm:text-sm">
                {isReady ? "Entering CS2 Lobby..." : statusLabel}
              </span>
            </div>

            <span className="font-mono text-lg font-black tracking-wider text-white sm:text-xl">
              {displayPercent}%
            </span>
          </div>

          {/* Smooth Orange-and-White CS2 Progress Bar */}
          <div className="relative h-2.5 w-full overflow-hidden rounded-sm border border-white/15 bg-slate-900/90 shadow-inner">
            <div
              className="relative h-full rounded-sm bg-gradient-to-r from-[#ea580c] via-[#fb923c] to-white transition-[width] duration-100 ease-out"
              style={{ width: `${displayPercent}%` }}
            >
              <div className="absolute right-0 top-0 bottom-0 w-3 bg-white/90 blur-[2px]" />
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-widest text-slate-400">
            <span>DE_DUST2 • WEBGL SHADER WARMUP</span>
            <span>
              {isReady
                ? "ALL MODELS & SHADERS COMPILED"
                : "PRELOADING WEAPONS, CHARACTERS & AUDIO"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
