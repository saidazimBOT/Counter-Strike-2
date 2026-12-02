"use client";

import React, { Component, useEffect } from "react";
import { useGameStore } from "@/store/gameStore";
import { MainMenu } from "@/components/ui/MainMenu";
import { GameCanvas } from "@/components/game/GameCanvas";
import { Hud } from "@/components/ui/Hud";
import { LoadingScreen } from "@/components/ui/LoadingScreen";

interface ErrorBoundaryState {
  error: Error | null;
}

class GameErrorBoundary extends Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("[CS2 GameErrorBoundary]", error);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-slate-950 p-6 text-center text-slate-100">
          <div className="w-full max-w-lg rounded-xl border border-red-500/40 bg-slate-900/95 p-6 shadow-2xl">
            <h2 className="text-lg font-black uppercase tracking-widest text-red-400">
              Runtime Error Caught
            </h2>
            <p className="mt-2 text-xs text-slate-300">
              The game caught an unexpected error instead of crashing silently:
            </p>
            <pre className="mt-3 max-h-40 overflow-auto rounded-lg border border-slate-800 bg-black/70 p-3 text-left font-mono text-[11px] text-amber-300">
              {this.state.error.message || String(this.state.error)}
            </pre>
            <div className="mt-5 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  useGameStore.getState().returnToMenu();
                  this.setState({ error: null });
                }}
                className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-amber-400"
              >
                Recover to Lobby
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-200 hover:bg-slate-700"
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function GameClient({ loadingImageSrc }: { loadingImageSrc: string }) {
  const screen = useGameStore((s) => s.screen);

  // Detect default device input mode once on initial mount (user can override in Lobby)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const hasTouch = "ontouchstart" in window || navigator.maxTouchPoints > 0;
      if (hasTouch && window.innerWidth <= 1024) {
        useGameStore.getState().setTouchControlsEnabled(true);
      }
    }
  }, []);

  return (
    <GameErrorBoundary>
      <main className="relative h-screen w-screen overflow-hidden bg-[#090d14]">
        {/* Always mount the 3D Canvas immediately behind the loading screen & lobby so shaders stay warm */}
        <GameCanvas />

        {screen === "menu" ? (
          <div className="pointer-events-none fixed inset-0 z-20 h-screen w-screen overflow-hidden">
            <MainMenu />
          </div>
        ) : (
          <Hud />
        )}

        {/* Full-Screen CS2 Splash / Loading Screen (1% -> 100% -> auto-transition to Lobby) */}
        <LoadingScreen imageSrc={loadingImageSrc} />
      </main>
    </GameErrorBoundary>
  );
}
