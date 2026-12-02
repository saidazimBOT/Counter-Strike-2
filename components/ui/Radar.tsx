"use client";

import React, { useEffect, useRef } from "react";
import { MAP_BOXES, MAP_HALF_SIZE, PLANT_ZONES } from "@/lib/mapData";
import { useGameStore } from "@/store/gameStore";
import { runtimeState } from "@/lib/runtime";

export function Radar() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fpsSpanRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    runtimeState.hudCallbacks.setFps = (fps: number) => {
      const el = fpsSpanRef.current;
      if (!el) return;
      el.textContent = `${fps} FPS`;
      el.style.color = fps >= 55 ? "#4ade80" : fps >= 35 ? "#facc15" : "#f87171";
    };
    return () => {
      runtimeState.hudCallbacks.setFps = null;
    };
  }, []);

  useEffect(() => {
    let rafId = 0;

    const draw = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const state = useGameStore.getState();
          const size = canvas.width;
          const scale = size / (MAP_HALF_SIZE * 2);
          const toCanvasX = (wx: number) => (wx + MAP_HALF_SIZE) * scale;
          const toCanvasY = (wz: number) => (wz + MAP_HALF_SIZE) * scale;

          ctx.clearRect(0, 0, size, size);

          ctx.fillStyle = "rgba(10, 15, 24, 0.85)";
          ctx.fillRect(0, 0, size, size);

          // Bombsites
          for (const zone of PLANT_ZONES) {
            const zx = toCanvasX(zone.minX);
            const zy = toCanvasY(zone.minZ);
            const zw = (zone.maxX - zone.minX) * scale;
            const zh = (zone.maxZ - zone.minZ) * scale;
            ctx.fillStyle = "rgba(239, 68, 68, 0.18)";
            ctx.fillRect(zx, zy, zw, zh);
            ctx.strokeStyle = "rgba(239, 68, 68, 0.6)";
            ctx.lineWidth = 1;
            ctx.strokeRect(zx, zy, zw, zh);

            ctx.fillStyle = "rgba(248, 113, 113, 0.9)";
            ctx.font = "bold 11px sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(zone.id, zx + zw / 2, zy + zh / 2);
          }

          // Walls & crates
          for (const b of MAP_BOXES) {
            if (b.id === "b_tun_roof") continue;
            const bx = toCanvasX(b.minX);
            const by = toCanvasY(b.minZ);
            const bw = (b.maxX - b.minX) * scale;
            const bh = (b.maxZ - b.minZ) * scale;
            ctx.fillStyle =
              b.material === "crate"
                ? "rgba(161, 120, 72, 0.72)"
                : b.material === "wood_door"
                  ? "rgba(120, 72, 34, 0.9)"
                  : "rgba(100, 116, 139, 0.75)";
            ctx.fillRect(bx, by, bw, bh);
          }

          const now = performance.now();

          if (state.c4Planted && state.c4Position) {
            const cx = toCanvasX(state.c4Position[0]);
            const cy = toCanvasY(state.c4Position[2]);
            const pulse = 4 + Math.sin(now * 0.014) * 2;
            ctx.beginPath();
            ctx.arc(cx, cy, pulse, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(239, 68, 68, 0.9)";
            ctx.fill();
          } else if (state.c4DroppedPos && state.playerTeam === "T") {
            const cx = toCanvasX(state.c4DroppedPos[0]);
            const cy = toCanvasY(state.c4DroppedPos[2]);
            ctx.fillStyle = "#f59e0b";
            ctx.fillRect(cx - 3, cy - 3, 6, 6);
          }

          // Live actors from zero-lag runtimeState.actors
          runtimeState.actors.forEach((actor) => {
            if (!actor.alive) return;
            const isLocal = actor.id === state.localId;
            const isTeammate = actor.team === state.playerTeam;
            const spotted = actor.spottedUntil > now || now - actor.lastShotAt < 1800;

            if (!isLocal && !isTeammate && !spotted) return;

            const ax = isLocal
              ? toCanvasX(runtimeState.playerPos.x)
              : toCanvasX(actor.position.x);
            const ay = isLocal
              ? toCanvasY(runtimeState.playerPos.z)
              : toCanvasY(actor.position.z);
            const yaw = isLocal ? runtimeState.yaw : actor.yaw;

            if (isLocal) {
              ctx.save();
              ctx.translate(ax, ay);
              ctx.rotate(-yaw);
              ctx.beginPath();
              ctx.moveTo(0, 0);
              ctx.lineTo(-10, -22);
              ctx.lineTo(10, -22);
              ctx.closePath();
              ctx.fillStyle = "rgba(56, 189, 248, 0.22)";
              ctx.fill();
              ctx.restore();
            }

            ctx.beginPath();
            ctx.arc(ax, ay, isLocal ? 4.2 : 3.4, 0, Math.PI * 2);
            ctx.fillStyle = isLocal
              ? "#ffffff"
              : isTeammate
                ? actor.team === "CT"
                  ? "#38bdf8"
                  : "#fbbf24"
                : "#ef4444";
            ctx.fill();
            ctx.lineWidth = 1;
            ctx.strokeStyle = "#090d16";
            ctx.stroke();
          });
        }
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className="pointer-events-none fixed left-4 top-4 z-20 overflow-hidden rounded-lg border border-slate-600/50 bg-slate-950/75 p-1 shadow-xl backdrop-blur-md">
      <canvas ref={canvasRef} width={176} height={176} className="block rounded" />
      <div className="mt-0.5 flex items-center justify-between px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
        <span>De_Dust2</span>
        <span ref={fpsSpanRef} className="font-mono text-emerald-400">
          60 FPS
        </span>
      </div>
    </div>
  );
}
