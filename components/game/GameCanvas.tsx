"use client";

import React, { useEffect, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { useGameStore } from "@/store/gameStore";
import { stopAllFiring } from "@/lib/runtime";
import { TacticalMap } from "./TacticalMap";
import { WeaponViewModel } from "./WeaponViewModel";
import { PlayerCharacter } from "./PlayerCharacter";
import { BallisticsAndEffects } from "./BallisticsAndEffects";
import { GameController } from "./GameController";
import { SceneWarmup } from "./SceneWarmup";
import { LobbyScene } from "./LobbyScene";
import { MobileCameraLookDriver } from "@/components/ui/MobileControls";

export function GameCanvas() {
  const actors = useGameStore((s) => s.actors);
  const localId = useGameStore((s) => s.localId);
  const screen = useGameStore((s) => s.screen);
  const splashDismissed = useGameStore((s) => s.splashDismissed);

  const [contextLost, setContextLost] = useState(false);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  const remoteActors = Object.values(actors).filter((a) => a.id !== localId);
  const inLobby = screen === "menu" && splashDismissed;

  return (
    <div id="game-canvas-container" className="fixed inset-0 h-full w-full cursor-crosshair">
      <Canvas
        dpr={[1, 1.25]}
        shadows={false}
        camera={{ fov: 74, near: 0.05, far: 250, position: [0, 1.7, 39] }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          const dom = gl.domElement;
          if (canvasElRef.current === dom) return;
          cleanupRef.current?.();
          canvasElRef.current = dom;

          const onLost = (e: Event) => {
            e.preventDefault();
            stopAllFiring(true);
            setContextLost(true);
          };
          const onRestored = () => {
            setContextLost(false);
          };

          dom.addEventListener("webglcontextlost", onLost, false);
          dom.addEventListener("webglcontextrestored", onRestored, false);
          cleanupRef.current = () => {
            dom.removeEventListener("webglcontextlost", onLost, false);
            dom.removeEventListener("webglcontextrestored", onRestored, false);
          };
        }}
      >
        {inLobby ? (
          <>
            <color attach="background" args={["#1b2536"]} />
            <fog attach="fog" args={["#1e293b", 26, 86]} />
          </>
        ) : (
          <>
            <color attach="background" args={["#9cc7e8"]} />
            <fog attach="fog" args={["#dcc8a4", 48, 135]} />
          </>
        )}

        <group visible={!inLobby}>
          <TacticalMap />
          <BallisticsAndEffects />
        </group>

        <LobbyScene />
        <SceneWarmup />
        <GameController />
        <MobileCameraLookDriver />
        <WeaponViewModel />
        {screen === "playing" &&
          remoteActors.map((actor) => <PlayerCharacter key={actor.id} actor={actor} />)}
      </Canvas>

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-6 text-center backdrop-blur-md">
          <div className="max-w-md rounded-xl border border-amber-500/40 bg-slate-900 p-6 shadow-2xl">
            <h3 className="text-lg font-black uppercase tracking-widest text-amber-400">
              WebGL Context Interrupted
            </h3>
            <p className="mt-2 text-xs text-slate-300">
              GPU context was temporarily paused by the browser. Restoring 3D graphics automatically...
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-lg bg-amber-500 px-5 py-2 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-amber-400"
            >
              Reload Scene
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
