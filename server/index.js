const express = require("express");
const http = require("http");
const cors = require("cors");
const { Server } = require("socket.io");

const app = express();
app.use(cors());
app.get("/health", (_, res) => res.json({ ok: true, uptime: process.uptime() }));

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

const PORT = process.env.PORT || 3001;
const LOSS_BONUS = [1400, 1900, 2400, 2900, 3400];

const SPAWNS = {
  T: [
    [0, 0, 39],
    [-4, 0, 40],
    [4, 0, 40],
    [-7, 0, 37],
    [7, 0, 37],
  ],
  CT: [
    [0, 0, -39],
    [-4, 0, -40],
    [4, 0, -40],
    [-7, 0, -37],
    [7, 0, -37],
  ],
};

const rooms = new Map();

function makeRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? makeRoomCode() : code;
}

function createRoom(code) {
  const room = {
    code,
    round: 1,
    ctScore: 0,
    tScore: 0,
    phase: "buy",
    roundTimeLeft: 115,
    buyTimeLeft: 20,
    roundWinner: null,
    roundEndReason: null,
    tLossStreak: 0,
    ctLossStreak: 0,
    halftimeSwapped: false,
    c4Planted: false,
    c4Position: null,
    c4Site: null,
    c4Timer: 40,
    c4Exploded: false,
    players: {},
  };
  rooms.set(code, room);
  return room;
}

function assignSpawnsAndC4(room, resetEconomy = false) {
  let tIdx = 0;
  let ctIdx = 0;
  const tPlayers = [];
  for (const p of Object.values(room.players)) {
    const sp =
      p.team === "T"
        ? SPAWNS.T[tIdx++ % SPAWNS.T.length]
        : SPAWNS.CT[ctIdx++ % SPAWNS.CT.length];
    p.position = [...sp];
    p.yaw = p.team === "T" ? 0 : Math.PI;
    p.pitch = 0;
    p.alive = true;
    p.hp = 100;
    p.isCrouching = false;
    p.hasC4 = false;
    if (resetEconomy) {
      p.money = 4500;
      p.armor = 50;
      p.hasHelmet = false;
      p.hasDefuseKit = p.team === "CT";
      p.weaponId = "AssaultRifle_02";
    }
    if (p.team === "T") tPlayers.push(p);
  }
  if (tPlayers.length > 0) {
    tPlayers[0].hasC4 = true;
  }
}

function endRoomRound(room, winner, reason) {
  if (room.phase === "round_end" || room.phase === "match_end") return;
  if (winner === "CT") {
    room.ctScore += 1;
    room.ctLossStreak = 0;
    room.tLossStreak = Math.min(4, room.tLossStreak + 1);
  } else {
    room.tScore += 1;
    room.tLossStreak = 0;
    room.ctLossStreak = Math.min(4, room.ctLossStreak + 1);
  }

  const tReward = winner === "T" ? 3250 : LOSS_BONUS[room.tLossStreak - 1] || 1400;
  const ctReward = winner === "CT" ? 3250 : LOSS_BONUS[room.ctLossStreak - 1] || 1400;
  for (const p of Object.values(room.players)) {
    p.money = Math.min(16000, p.money + (p.team === "T" ? tReward : ctReward));
  }

  const matchOver =
    room.ctScore >= 13 || room.tScore >= 13 || (room.ctScore === 12 && room.tScore === 12);
  room.phase = matchOver ? "match_end" : "round_end";
  room.roundWinner = winner;
  room.roundEndReason = reason;
  room.roundTimeLeft = matchOver ? 0 : 4.5;

  io.to(room.code).emit("roundEnded", {
    winner,
    reason,
    ctScore: room.ctScore,
    tScore: room.tScore,
    matchOver,
  });
}

function startNextRoomRound(room) {
  room.round += 1;
  let swapped = false;
  if (room.round === 13 && !room.halftimeSwapped) {
    room.halftimeSwapped = true;
    swapped = true;
    const tmp = room.ctScore;
    room.ctScore = room.tScore;
    room.tScore = tmp;
    for (const p of Object.values(room.players)) {
      p.team = p.team === "T" ? "CT" : "T";
    }
  }
  room.phase = "buy";
  room.roundTimeLeft = 115;
  room.buyTimeLeft = 20;
  room.roundWinner = null;
  room.roundEndReason = null;
  room.c4Planted = false;
  room.c4Position = null;
  room.c4Site = null;
  room.c4Timer = 40;
  room.c4Exploded = false;

  assignSpawnsAndC4(room, swapped);
  io.to(room.code).emit("roundStarted", room);
}

io.on("connection", (socket) => {
  let currentRoomCode = null;

  socket.on("createRoom", ({ playerName, team }, cb) => {
    const code = makeRoomCode();
    const room = createRoom(code);
    currentRoomCode = code;
    socket.join(code);

    const chosenTeam = team === "T" || team === "CT" ? team : "CT";
    const sp = SPAWNS[chosenTeam][0];
    room.players[socket.id] = {
      id: socket.id,
      name: (playerName || "Player").slice(0, 18),
      team: chosenTeam,
      isBot: false,
      alive: true,
      hp: 100,
      armor: 50,
      hasHelmet: false,
      hasDefuseKit: chosenTeam === "CT",
      kills: 0,
      deaths: 0,
      assists: 0,
      money: 4500,
      position: [...sp],
      yaw: chosenTeam === "T" ? 0 : Math.PI,
      pitch: 0,
      weaponId: "AssaultRifle_02",
      isCrouching: false,
      hasC4: chosenTeam === "T",
      lastShotAt: 0,
      spottedUntil: 0,
    };

    cb?.({ ok: true, roomCode: code, playerId: socket.id, room });
  });

  socket.on("joinRoom", ({ roomCode, playerName, team }, cb) => {
    const code = String(roomCode || "").toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) {
      cb?.({ ok: false, error: "Room not found" });
      return;
    }
    if (Object.keys(room.players).length >= 10) {
      cb?.({ ok: false, error: "Room is full (10/10)" });
      return;
    }

    currentRoomCode = code;
    socket.join(code);

    const chosenTeam = team === "T" || team === "CT" ? team : "T";
    const teamCount = Object.values(room.players).filter((p) => p.team === chosenTeam).length;
    const sp = SPAWNS[chosenTeam][teamCount % SPAWNS[chosenTeam].length];

    const hasTCarrier = Object.values(room.players).some((p) => p.team === "T" && p.hasC4);

    room.players[socket.id] = {
      id: socket.id,
      name: (playerName || "Player").slice(0, 18),
      team: chosenTeam,
      isBot: false,
      alive: room.phase === "buy",
      hp: 100,
      armor: 50,
      hasHelmet: false,
      hasDefuseKit: chosenTeam === "CT",
      kills: 0,
      deaths: 0,
      assists: 0,
      money: 4500,
      position: [...sp],
      yaw: chosenTeam === "T" ? 0 : Math.PI,
      pitch: 0,
      weaponId: "AssaultRifle_02",
      isCrouching: false,
      hasC4: chosenTeam === "T" && !hasTCarrier && !room.c4Planted,
      lastShotAt: 0,
      spottedUntil: 0,
    };

    cb?.({ ok: true, roomCode: code, playerId: socket.id, room });
    io.to(code).emit("roomState", room);
  });

  socket.on("playerState", (payload) => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    const player = room?.players[socket.id];
    if (!player) return;

    player.position = payload.position;
    player.yaw = payload.yaw;
    player.pitch = payload.pitch;
    player.weaponId = payload.weaponId;
    player.isCrouching = !!payload.isCrouching;
    if (typeof payload.money === "number") player.money = payload.money;
    if (typeof payload.armor === "number") player.armor = payload.armor;
    if (typeof payload.hasHelmet === "boolean") player.hasHelmet = payload.hasHelmet;
    if (typeof payload.hasDefuseKit === "boolean") player.hasDefuseKit = payload.hasDefuseKit;
  });

  socket.on("playerShot", (payload) => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    const player = room?.players[socket.id];
    if (!player) return;
    player.lastShotAt = Date.now();
    socket.to(currentRoomCode).emit("remoteShot", {
      shooterId: socket.id,
      weaponId: payload.weaponId,
      start: payload.start,
      end: payload.end,
      wallNormal: payload.wallNormal || null,
    });
  });

  socket.on("playerHit", ({ targetId, hpDamage, armorDamage, weapon, headshot }) => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    const target = room.players[targetId];
    const attacker = room.players[socket.id];
    if (!target || !target.alive) return;

    target.hp = Math.max(0, target.hp - hpDamage);
    target.armor = Math.max(0, target.armor - armorDamage);
    const died = target.hp === 0;
    if (died) {
      target.alive = false;
      target.deaths += 1;
      target.hasC4 = false;
      if (attacker && attacker.id !== target.id && attacker.team !== target.team) {
        attacker.kills += 1;
        const reward = weapon === "Shotgun_3" ? 900 : 300;
        attacker.money = Math.min(16000, attacker.money + reward);
      }
    }

    io.to(currentRoomCode).emit("damageApplied", {
      targetId,
      attackerId: socket.id,
      hpDamage,
      armorDamage,
      weapon,
      headshot,
      died,
      attackerName: attacker?.name || "Unknown",
      attackerTeam: attacker?.team || "CT",
      victimName: target.name,
      victimTeam: target.team,
      targetHp: target.hp,
      targetArmor: target.armor,
      attackerMoney: attacker?.money,
    });

    if (died && room.phase === "live") {
      const all = Object.values(room.players);
      const tAlive = all.filter((p) => p.team === "T" && p.alive).length;
      const ctAlive = all.filter((p) => p.team === "CT" && p.alive).length;
      const hasAnyT = all.some((p) => p.team === "T");
      const hasAnyCT = all.some((p) => p.team === "CT");
      if (hasAnyT && hasAnyCT) {
        if (tAlive === 0 && !room.c4Planted) {
          endRoomRound(room, "CT", "All Terrorists eliminated");
        } else if (ctAlive === 0) {
          endRoomRound(room, "T", "All Counter-Terrorists eliminated");
        }
      }
    }
  });

  socket.on("throwGrenade", (payload) => {
    if (!currentRoomCode) return;
    socket.to(currentRoomCode).emit("remoteThrowable", payload);
  });

  socket.on("c4Plant", ({ position, site }) => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room || room.c4Planted || room.phase !== "live") return;
    const planter = room.players[socket.id];
    room.c4Planted = true;
    room.c4Position = position;
    room.c4Site = site;
    room.c4Timer = 40;
    if (planter) {
      planter.hasC4 = false;
      planter.money = Math.min(16000, planter.money + 300);
    }
    io.to(currentRoomCode).emit("c4Planted", {
      planterId: socket.id,
      position,
      site,
      planterMoney: planter?.money,
    });
  });

  socket.on("c4Defuse", () => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room || !room.c4Planted || room.phase !== "live") return;
    const defuser = room.players[socket.id];
    if (defuser) {
      defuser.money = Math.min(16000, defuser.money + 300);
    }
    room.c4Planted = false;
    io.to(currentRoomCode).emit("c4Defused", { defuserId: socket.id });
    endRoomRound(room, "CT", "Bomb has been defused");
  });

  socket.on("disconnect", () => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    delete room.players[socket.id];
    if (Object.keys(room.players).length === 0) {
      rooms.delete(currentRoomCode);
    } else {
      io.to(currentRoomCode).emit("playerLeft", { id: socket.id });
    }
  });
});

// 25Hz (40ms) Authoritative Broadcast & Round Timer Tick
const TICK_MS = 40;
setInterval(() => {
  const dt = TICK_MS / 1000;
  for (const room of rooms.values()) {
    if (Object.keys(room.players).length === 0) continue;

    if (room.phase === "buy") {
      room.buyTimeLeft = Math.max(0, room.buyTimeLeft - dt);
      room.roundTimeLeft = Math.max(0, room.roundTimeLeft - dt);
      if (room.buyTimeLeft <= 0) {
        room.phase = "live";
      }
    } else if (room.phase === "live") {
      if (room.c4Planted) {
        room.c4Timer = Math.max(0, room.c4Timer - dt);
        if (room.c4Timer <= 0 && !room.c4Exploded) {
          room.c4Exploded = true;
          room.c4Planted = false;
          io.to(room.code).emit("c4Exploded", { position: room.c4Position });
          endRoomRound(room, "T", "Target successfully bombed");
        }
      } else {
        room.roundTimeLeft = Math.max(0, room.roundTimeLeft - dt);
        if (room.roundTimeLeft <= 0) {
          endRoomRound(room, "CT", "Round time expired");
        }
      }
    } else if (room.phase === "round_end") {
      room.roundTimeLeft = Math.max(0, room.roundTimeLeft - dt);
      if (room.roundTimeLeft <= 0) {
        startNextRoomRound(room);
      }
    }

    io.to(room.code).emit("roomState", room);
  }
}, TICK_MS);

server.listen(PORT, () => {
  console.log(`[CS2 Multiplayer Server] Socket.io running on http://localhost:${PORT}`);
});
