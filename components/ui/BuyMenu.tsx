"use client";

import React from "react";
import { Shield, ShoppingBag, X } from "lucide-react";
import {
  BUY_MENU_COLUMNS,
  GEAR_ITEMS,
  WEAPON_CONFIG,
  type GearId,
  type WeaponId,
} from "@/lib/weapons";
import { useGameStore } from "@/store/gameStore";
import { stopAllFiring } from "@/lib/runtime";

export function BuyMenu() {
  const buyMenuOpen = useGameStore((s) => s.buyMenuOpen);
  const setBuyMenuOpen = useGameStore((s) => s.setBuyMenuOpen);
  const money = useGameStore((s) => s.money);
  const playerTeam = useGameStore((s) => s.playerTeam);
  const slots = useGameStore((s) => s.slots);
  const armor = useGameStore((s) => s.armor);
  const hasHelmet = useGameStore((s) => s.hasHelmet);
  const hasDefuseKit = useGameStore((s) => s.hasDefuseKit);
  const buyWeapon = useGameStore((s) => s.buyWeapon);
  const buyGear = useGameStore((s) => s.buyGear);

  if (!buyMenuOpen) return null;

  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-md">
      <div className="w-full max-w-5xl rounded-xl border border-slate-700/70 bg-slate-900/95 p-5 shadow-2xl">
        {/* Header */}
        <div className="mb-4 flex items-center justify-between border-b border-slate-700/70 pb-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-500/20 text-amber-400">
              <ShoppingBag className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold tracking-wider text-slate-100 uppercase">
                Loadout & Buy Menu —{" "}
                <span className={playerTeam === "CT" ? "text-sky-400" : "text-amber-400"}>
                  {playerTeam === "CT" ? "Counter-Terrorists" : "Terrorists"}
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Select any Primary, Pistol, Throwable, or Tactical Gear • Press{" "}
                <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200">B</kbd> to close
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Funds</div>
              <div className="font-mono text-xl sm:text-2xl font-extrabold text-emerald-400">
                ${money.toLocaleString()}
              </div>
            </div>
            <button
              onClick={() => {
                stopAllFiring(true);
                setBuyMenuOpen(false);
              }}
              className="rounded-lg border border-slate-700 bg-slate-800/80 p-2 text-slate-300 hover:bg-slate-700 hover:text-white transition"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* 4-Column Loadout & Buy Grid */}
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-4">
          {BUY_MENU_COLUMNS.map((col) => (
            <div
              key={col.title}
              className="flex flex-col gap-2 rounded-lg border border-slate-800 bg-slate-950/65 p-3"
            >
              <div className="border-b border-slate-800 pb-1.5 text-[11px] font-bold tracking-widest text-amber-400">
                {col.title}
              </div>

              {col.items.map((item) => {
                if (item.type === "weapon") {
                  const w = WEAPON_CONFIG[item.id as WeaponId];
                  if (w.team !== "BOTH" && w.team !== playerTeam) return null;
                  const owned = slots[w.slot] === w.id;
                  const affordable = money >= w.price;
                  const disabled = !affordable || owned;

                  return (
                    <button
                      key={w.id}
                      disabled={disabled}
                      onClick={() => buyWeapon(w.id)}
                      className={`group flex flex-col justify-between rounded-md border p-2.5 text-left transition ${
                        owned
                          ? "border-emerald-500/60 bg-emerald-950/30"
                          : !affordable
                            ? "border-red-900/50 bg-red-950/25 opacity-55 cursor-not-allowed"
                            : "border-slate-700/70 bg-slate-800/60 hover:border-amber-400/70 hover:bg-slate-800"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-xs sm:text-sm text-slate-100">
                          {w.name}
                        </span>
                        <span
                          className={`font-mono text-xs font-bold shrink-0 ${
                            owned
                              ? "text-emerald-400"
                              : affordable
                                ? "text-emerald-400"
                                : "text-red-400"
                          }`}
                        >
                          {owned ? "EQUIPPED" : w.price === 0 ? "FREE" : `$${w.price}`}
                        </span>
                      </div>
                      <div className="mt-1 text-[10px] text-slate-400 leading-snug">
                        {w.description}
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                        <span>
                          DMG {w.damage}
                          {w.pellets > 1 ? `×${w.pellets}` : ""} • {w.magazineSize}/{w.reserveAmmo}
                        </span>
                        <span>Slot {w.slot}</span>
                      </div>
                    </button>
                  );
                }

                const g = GEAR_ITEMS[item.id as GearId];
                if (g.team !== "BOTH" && g.team !== playerTeam) return null;

                let effectivePrice = g.price;
                let owned = false;
                if (g.id === "kevlar") owned = armor >= 100;
                if (g.id === "kevlar_helmet") {
                  owned = armor >= 100 && hasHelmet;
                  if (armor >= 100 && !hasHelmet) effectivePrice = 350;
                }
                if (g.id === "defuse_kit") owned = hasDefuseKit;

                const affordable = money >= effectivePrice;
                const disabled = !affordable || owned;

                return (
                  <button
                    key={g.id}
                    disabled={disabled}
                    onClick={() => buyGear(g.id)}
                    className={`flex flex-col justify-between rounded-md border p-2.5 text-left transition ${
                      owned
                        ? "border-emerald-500/60 bg-emerald-950/30"
                        : !affordable
                          ? "border-red-900/50 bg-red-950/25 opacity-55 cursor-not-allowed"
                          : "border-slate-700/70 bg-slate-800/60 hover:border-sky-400/70 hover:bg-slate-800"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-semibold text-xs sm:text-sm text-slate-100">
                        <Shield className="h-3.5 w-3.5 text-sky-400" />
                        {g.name}
                      </span>
                      <span
                        className={`font-mono text-xs font-bold ${
                          owned
                            ? "text-emerald-400"
                            : affordable
                              ? "text-emerald-400"
                              : "text-red-400"
                        }`}
                      >
                        {owned ? "OWNED" : `$${effectivePrice}`}
                      </span>
                    </div>
                    <div className="mt-1 text-[10px] text-slate-400">{g.description}</div>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
