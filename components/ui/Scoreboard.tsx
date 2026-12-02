"use client";

import React from "react";
import { useGameStore } from "@/store/gameStore";

export function Scoreboard() {
  const scoreboardOpen = useGameStore((s) => s.scoreboardOpen);
  const actors = useGameStore((s) => s.actors);
  const ctScore = useGameStore((s) => s.ctScore);
  const tScore = useGameStore((s) => s.tScore);
  const round = useGameStore((s) => s.round);
  const mode = useGameStore((s) => s.mode);
  const botFormat = useGameStore((s) => s.botFormat);
  const roomCode = useGameStore((s) => s.roomCode);
  const localId = useGameStore((s) => s.localId);

  if (!scoreboardOpen) return null;

  const list = Object.values(actors);
  const ctPlayers = list.filter((a) => a.team === "CT").sort((a, b) => b.kills - a.kills);
  const tPlayers = list.filter((a) => a.team === "T").sort((a, b) => b.kills - a.kills);

  const renderTable = (title: string, colorClass: string, players: typeof list) => (
    <div className="rounded-lg border border-slate-700/60 bg-slate-900/85 overflow-hidden">
      <div className={`flex items-center justify-between px-4 py-2 text-xs font-bold uppercase tracking-widest ${colorClass}`}>
        <span>{title}</span>
        <span>{players.length} Players</span>
      </div>
      <table className="w-full text-left text-xs">
        <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
          <tr>
            <th className="px-4 py-2">Player</th>
            <th className="px-2 py-2 text-center">Status</th>
            <th className="px-2 py-2 text-right">Money</th>
            <th className="px-2 py-2 text-right">K</th>
            <th className="px-2 py-2 text-right">D</th>
            <th className="px-4 py-2 text-right">A</th>
          </tr>
        </thead>
        <tbody>
          {players.map((p) => (
            <tr
              key={p.id}
              className={`border-b border-slate-800/50 ${
                p.id === localId ? "bg-white/10 font-semibold" : ""
              } ${!p.alive ? "opacity-50" : ""}`}
            >
              <td className="px-4 py-2 text-slate-100">
                {p.name} {p.id === localId && <span className="text-amber-400">(YOU)</span>}
              </td>
              <td className="px-2 py-2 text-center">
                <span
                  className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    p.alive ? "bg-emerald-500/20 text-emerald-400" : "bg-rose-500/20 text-rose-400"
                  }`}
                >
                  {p.alive ? `${p.hp} HP` : "DEAD"}
                </span>
              </td>
              <td className="px-2 py-2 text-right font-mono text-emerald-400">${p.money}</td>
              <td className="px-2 py-2 text-right font-mono text-slate-100">{p.kills}</td>
              <td className="px-2 py-2 text-right font-mono text-slate-300">{p.deaths}</td>
              <td className="px-4 py-2 text-right font-mono text-slate-400">{p.assists}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-slate-950/45 backdrop-blur-xs">
      <div className="w-full max-w-3xl rounded-xl border border-slate-700/80 bg-slate-950/90 p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <div className="text-sm font-bold uppercase tracking-widest text-slate-200">
              DE_DUST2 • MR12 COMPETITIVE • ROUND {round}/24
            </div>
            <div className="text-xs text-slate-400">
              {mode === "multiplayer" ? `Online Room: ${roomCode}` : `Offline ${botFormat} Bots`}
            </div>
          </div>
          <div className="flex items-center gap-4 font-mono text-2xl font-black">
            <span className="text-sky-400">{ctScore}</span>
            <span className="text-slate-600">:</span>
            <span className="text-amber-400">{tScore}</span>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          {renderTable("Counter-Terrorists", "bg-sky-950/60 text-sky-300", ctPlayers)}
          {renderTable("Terrorists", "bg-amber-950/60 text-amber-300", tPlayers)}
        </div>
      </div>
    </div>
  );
}
