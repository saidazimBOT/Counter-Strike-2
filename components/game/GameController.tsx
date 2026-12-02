"use client";

import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { PointerLockControls } from "@react-three/drei";
import { useGameStore } from "@/store/gameStore";
import {
  runtimeState,
  safeExitPointerLock,
  spawnBurst,
  spawnDecal,
  spawnThrowable,
  spawnTracer,
  stopAllFiring,
} from "@/lib/runtime";
import {
  isPointInBuyZone,
  isPointInPlantZone,
  MAP_HALF_SIZE,
  resolvePlayerCollision,
} from "@/lib/mapData";
import { calculateDamage, WEAPON_CONFIG, type WeaponId } from "@/lib/weapons";
import { fireWeaponRaycast, raycastHoveredEnemy } from "@/lib/hitscan";
import { soundEngine } from "@/lib/sound";
import { stepBotsAI } from "@/lib/botAI";
import { networkManager } from "@/lib/network";

// Pre-allocated math objects (zero GC in game loop)
const _centerNDC = new THREE.Vector2(0, 0);
const _raycaster = new THREE.Raycaster();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _shotOrigin = new THREE.Vector3();
const _shotDir = new THREE.Vector3();
const _muzzleWorld = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _moveFwd = new THREE.Vector3();
const _moveRight = new THREE.Vector3();
const _throwVel = new THREE.Vector3();
const _specOffset = new THREE.Vector3();
const _specTarget = new THREE.Vector3();

const PREVENT_DEFAULT_CODES = new Set([
  "ControlLeft",
  "ControlRight",
  "KeyC",
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyR",
  "KeyQ",
  "KeyB",
  "KeyE",
  "KeyG",
  "Space",
  "Tab",
  "Digit1",
  "Digit2",
  "Digit3",
  "Digit4",
]);

export function GameController() {
  const { camera } = useThree();
  const controlsRef = useRef<React.ComponentRef<typeof PointerLockControls>>(null);
  const lastRoundRef = useRef(0);
  const lastPlantBeepRef = useRef(0);
  const defuseStartedRef = useRef(false);
  const lastHoverScanRef = useRef(0);
  const fpsFramesRef = useRef(0);
  const fpsLastSampleRef = useRef(0);

  const sensitivity = useGameStore((s) => s.sensitivity);
  const screen = useGameStore((s) => s.screen);
  const round = useGameStore((s) => s.round);
  const buyMenuOpen = useGameStore((s) => s.buyMenuOpen);
  const touchControlsEnabled = useGameStore((s) => s.touchControlsEnabled);

  useEffect(() => {
    if (screen !== "playing") {
      lastRoundRef.current = 0;
      return;
    }
    if (lastRoundRef.current !== round) {
      lastRoundRef.current = round;
      const store = useGameStore.getState();
      const me = store.actors[store.localId];
      if (me) {
        runtimeState.playerPos.set(me.position[0], me.position[1], me.position[2]);
        runtimeState.playerVel.set(0, 0, 0);
        runtimeState.eyeHeight = 1.7;
        runtimeState.crouching = false;
        runtimeState.recoilPitch = 0;
        runtimeState.recoilYaw = 0;
        runtimeState.shotIndex = 0;
        runtimeState.aiming = false;
        runtimeState.reloadElapsed = 0;
        runtimeState.reloadProgress = 0;
        stopAllFiring(true);
        camera.rotation.order = "YXZ";
        camera.rotation.set(0, me.yaw, 0);
      }
    }
  }, [round, screen, camera]);

  // Keyboard & mouse listeners (Ctrl/C crouch + hardened Left Click shooting)
  useEffect(() => {
    if (screen !== "playing") return;

    const onKeyDown = (e: KeyboardEvent) => {
      const store = useGameStore.getState();
      if (!store.splashDismissed) return;

      const code = e.code;
      if (PREVENT_DEFAULT_CODES.has(code) || ((e.ctrlKey || e.metaKey) && (code === "KeyW" || code === "KeyR" || code === "KeyD" || code === "KeyS" || code === "KeyA"))) {
        e.preventDefault();
      }

      if (code === "Tab") {
        store.setScoreboardOpen(true);
        return;
      }

      if (code === "KeyB") {
        const nextOpen = !store.buyMenuOpen;
        stopAllFiring(true);
        store.setAdsActive(false);
        if (nextOpen && store.alive) {
          store.setBuyMenuOpen(true);
          safeExitPointerLock();
        } else {
          store.setBuyMenuOpen(false);
        }
        return;
      }

      if (store.buyMenuOpen) return;

      runtimeState.keys.add(code);

      if (code === "Digit1") store.selectSlot(1);
      else if (code === "Digit2") store.selectSlot(2);
      else if (code === "Digit3") store.selectSlot(3);
      else if (code === "Digit4") store.selectSlot(4);
      else if (code === "KeyQ") store.quickSwitchWeapon();
      else if (code === "KeyR") store.startReload();
      else if (code === "KeyG") store.dropActiveWeapon();
      else if (code === "Space") {
        if (runtimeState.grounded && store.alive && store.phase !== "buy") {
          runtimeState.playerVel.y = 6.3;
          runtimeState.grounded = false;
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (PREVENT_DEFAULT_CODES.has(e.code)) {
        e.preventDefault();
      }
      if (e.code === "Tab") {
        useGameStore.getState().setScoreboardOpen(false);
        return;
      }
      runtimeState.keys.delete(e.code);
    };

    const syncHardwareMouseButtons = (buttons: number) => {
      if ((buttons & 1) === 0 && (runtimeState.mouseDownLeft || runtimeState.semiAutoLocked)) {
        runtimeState.mouseDownLeft = false;
        runtimeState.semiAutoLocked = false;
      }
      if ((buttons & 2) === 0 && (runtimeState.mouseDownRight || runtimeState.aiming)) {
        runtimeState.mouseDownRight = false;
        runtimeState.aiming = false;
        const st = useGameStore.getState();
        if (st.adsActive) st.setAdsActive(false);
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      soundEngine.unlock();
      const store = useGameStore.getState();
      const now = performance.now();
      const isPointerLocked = document.pointerLockElement !== null;
      const lockWarmupPassed = now - runtimeState.pointerLockActivatedAt >= 150;

      // Never shoot or ADS when menu/splash is open, touch controls are active,
      // pointer is unlocked, or inside the 150ms pointer-lock activation lockout.
      if (
        !store.splashDismissed ||
        store.screen !== "playing" ||
        !store.alive ||
        store.buyMenuOpen ||
        store.touchControlsEnabled ||
        !isPointerLocked ||
        !lockWarmupPassed
      ) {
        if (e.button === 0 || (e.buttons & 1) === 0) {
          runtimeState.mouseDownLeft = false;
          runtimeState.semiAutoLocked = false;
        }
        return;
      }

      // Strict Left-Click check with hardware button bitmask verification
      if (e.button === 0 && (e.buttons & 1) !== 0) {
        runtimeState.mouseDownLeft = true;
      } else if (e.button === 2 && (e.buttons & 2) !== 0) {
        runtimeState.mouseDownRight = true;
        runtimeState.aiming = true;
        store.setAdsActive(true);
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0 || (e.buttons & 1) === 0) {
        runtimeState.mouseDownLeft = false;
        runtimeState.semiAutoLocked = false;
      }
      if (e.button === 2 || (e.buttons & 2) === 0) {
        runtimeState.mouseDownRight = false;
        runtimeState.aiming = false;
        const st = useGameStore.getState();
        if (st.adsActive) st.setAdsActive(false);
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      syncHardwareMouseButtons(e.buttons);
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      stopAllFiring(false);
      useGameStore.getState().setAdsActive(false);
    };

    const onWheel = (e: WheelEvent) => {
      const store = useGameStore.getState();
      if (store.buyMenuOpen || !store.splashDismissed) return;
      stopAllFiring(false);
      store.cycleSlot(e.deltaY);
    };

    const onBlur = () => {
      stopAllFiring(true);
      useGameStore.getState().setAdsActive(false);
    };

    const onVisibilityChange = () => {
      if (document.hidden || document.visibilityState !== "visible") {
        stopAllFiring(true);
        useGameStore.getState().setAdsActive(false);
      }
    };

    const onPointerLockChange = () => {
      const locked = document.pointerLockElement !== null;
      // Always clear firing on pointer lock transitions so the locking click or an unlock never sticks
      stopAllFiring(!locked);
      if (locked) {
        runtimeState.pointerLockActivatedAt = performance.now();
      }
      const store = useGameStore.getState();
      store.setAdsActive(false);
      store.setPointerLocked(locked);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("contextmenu", onContextMenu);
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibilityChange);
    document.addEventListener("pointerlockchange", onPointerLockChange);

    // Sync initial pointer lock state if lock was requested synchronously on PLAY click
    if (document.pointerLockElement !== null) {
      runtimeState.pointerLockActivatedAt = performance.now();
      useGameStore.getState().setPointerLocked(true);
    }

    return () => {
      stopAllFiring(true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      document.removeEventListener("pointerlockchange", onPointerLockChange);
    };
  }, [screen]);

  const executeSingleBulletShot = (wid: WeaponId) => {
    const store = useGameStore.getState();
    const def = WEAPON_CONFIG[wid];

    if (!store.consumeLocalAmmo()) {
      store.startReload();
      runtimeState.burstRemaining = 0;
      return;
    }

    const nowMs = performance.now();
    runtimeState.muzzleFlashUntil = nowMs + 55;
    runtimeState.shotKick = 1.0;
    if (wid === "ModularPistol" || wid === "Pistol_1") {
      runtimeState.pistolAnimProgress = 1;
    }
    soundEngine.playGunshot(wid, 1);

    const localRt = runtimeState.actors.get(store.localId);
    if (localRt) localRt.lastShotAt = nowMs;

    // Exact center-screen ray from camera NDC (0, 0) BEFORE applying kick for first shot accuracy
    _raycaster.setFromCamera(_centerNDC, camera);
    _shotOrigin.copy(_raycaster.ray.origin);
    _forward.copy(_raycaster.ray.direction).normalize();
    _right.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
    _up.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();

    const isFirstShotStill =
      runtimeState.shotIndex === 0 && runtimeState.moveSpeed < 0.45 && runtimeState.grounded;
    const speedRatio = THREE.MathUtils.clamp(runtimeState.moveSpeed / 5.8, 0, 1);
    const airbornePenalty = runtimeState.grounded ? 0 : 0.085;
    const totalSpread =
      isFirstShotStill && def.pellets === 1
        ? 0
        : (def.baseSpread + speedRatio * def.moveSpread + airbornePenalty) *
          (runtimeState.crouching ? def.crouchSpreadMult : 1) *
          (runtimeState.aiming ? def.adsSpreadMult : 1);

    _muzzleWorld
      .copy(_shotOrigin)
      .addScaledVector(_forward, 0.55)
      .addScaledVector(_right, runtimeState.aiming ? 0.02 : 0.16)
      .addScaledVector(_up, -0.11);

    // Apply recoil kick to camera after sampling aim ray
    const pattern = def.recoilPattern;
    const step = pattern[runtimeState.shotIndex % pattern.length];
    runtimeState.shotIndex += 1;

    const crouchFactor = runtimeState.crouching ? 0.62 : 1.0;
    const adsRecoilFactor = runtimeState.aiming ? 0.72 : 1.0;
    const kickPitch = (step[0] + def.recoilKickPitch * 0.32) * crouchFactor * adsRecoilFactor;
    const kickYaw =
      (step[1] + (Math.random() - 0.5) * def.recoilKickYaw * 0.35) *
      crouchFactor *
      adsRecoilFactor;

    runtimeState.recoilPitch += kickPitch;
    runtimeState.recoilYaw += kickYaw;
    camera.rotation.x = THREE.MathUtils.clamp(
      camera.rotation.x + kickPitch,
      -Math.PI / 2 + 0.05,
      Math.PI / 2 - 0.05
    );
    camera.rotation.y += kickYaw;

    for (let p = 0; p < def.pellets; p++) {
      const rx = (Math.random() - 0.5) * 2 * totalSpread;
      const ry = (Math.random() - 0.5) * 2 * totalSpread;
      _shotDir
        .copy(_forward)
        .addScaledVector(_right, rx)
        .addScaledVector(_up, ry)
        .normalize();

      const res = fireWeaponRaycast(
        _shotOrigin,
        _shotDir,
        def.range,
        store.localId,
        store.playerTeam,
        runtimeState.actors
      );

      spawnTracer(
        _muzzleWorld.x,
        _muzzleWorld.y,
        _muzzleWorld.z,
        res.endPoint.x,
        res.endPoint.y,
        res.endPoint.z
      );

      if (res.wallHit) {
        spawnDecal(
          res.wallHit.point.x,
          res.wallHit.point.y,
          res.wallHit.point.z,
          res.wallHit.normal.x,
          res.wallHit.normal.y,
          res.wallHit.normal.z
        );
        spawnBurst(
          res.wallHit.point.x,
          res.wallHit.point.y,
          res.wallHit.point.z,
          res.wallHit.normal.x,
          res.wallHit.normal.y,
          res.wallHit.normal.z,
          false
        );
      }

      if (store.mode === "multiplayer") {
        networkManager.sendShot({
          weaponId: wid,
          start: [_muzzleWorld.x, _muzzleWorld.y, _muzzleWorld.z],
          end: [res.endPoint.x, res.endPoint.y, res.endPoint.z],
          wallNormal: res.wallHit
            ? [res.wallHit.normal.x, res.wallHit.normal.y, res.wallHit.normal.z]
            : null,
        });
      }

      if (res.actorHit) {
        const target = runtimeState.actors.get(res.actorHit.actorId);
        if (target && target.alive) {
          const isHead = res.actorHit.hitbox === "head";
          spawnBurst(
            res.actorHit.point.x,
            res.actorHit.point.y,
            res.actorHit.point.z,
            -_shotDir.x,
            0.2,
            -_shotDir.z,
            true
          );

          const { hpDamage, armorDamage } = calculateDamage(
            def,
            res.actorHit.hitbox,
            target.armor,
            target.hasHelmet,
            res.actorHit.distance
          );

          runtimeState.hitmarkerUntil = nowMs + 170;
          runtimeState.hitmarkerHeadshot = isHead;
          runtimeState.hudCallbacks.setHitmarker?.(true, isHead);
          soundEngine.playHitmarker(isHead);

          if (store.mode === "multiplayer") {
            networkManager.sendHit({
              targetId: target.id,
              hpDamage,
              armorDamage,
              weapon: wid,
              headshot: isHead,
            });
          } else {
            store.applyDamage(target.id, store.localId, hpDamage, armorDamage, wid, isHead);
          }
        }
      }
    }
  };

  const fireActiveWeapon = (nowSec: number) => {
    const store = useGameStore.getState();
    const wid: WeaponId = store.slots[store.activeSlot] ?? store.slots[2] ?? "ModularPistol";
    const def = WEAPON_CONFIG[wid];

    if (def.category === "c4") return;

    if (def.category === "grenade") {
      if (runtimeState.semiAutoLocked) return;
      runtimeState.semiAutoLocked = true;
      if (!store.consumeLocalAmmo()) return;

      _raycaster.setFromCamera(_centerNDC, camera);
      _forward.copy(_raycaster.ray.direction).normalize();
      _shotOrigin.copy(_raycaster.ray.origin).addScaledVector(_forward, 0.55);
      _throwVel.copy(_forward).multiplyScalar(17.5);
      _throwVel.y += 4.2;

      const throwableId = `th_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      spawnThrowable(
        throwableId,
        wid as "Hand_grenade" | "Molotov",
        store.localId,
        store.playerTeam,
        _shotOrigin.x,
        _shotOrigin.y,
        _shotOrigin.z,
        _throwVel.x,
        _throwVel.y,
        _throwVel.z,
        wid === "Hand_grenade" ? 3.0 : 5.0
      );

      if (store.mode === "multiplayer") {
        networkManager.sendThrowable({
          id: throwableId,
          type: wid,
          ownerId: store.localId,
          ownerTeam: store.playerTeam,
          position: [_shotOrigin.x, _shotOrigin.y, _shotOrigin.z],
          velocity: [_throwVel.x, _throwVel.y, _throwVel.z],
          fuseLeft: wid === "Hand_grenade" ? 3.0 : 5.0,
        });
      }
      soundEngine.playGrenadePin();
      return;
    }

    const minInterval = 1 / def.fireRate;
    if (nowSec - runtimeState.lastShotTime < minInterval) return;
    if (!def.automatic && runtimeState.semiAutoLocked) return;
    if (!def.automatic) runtimeState.semiAutoLocked = true;

    runtimeState.lastShotTime = nowSec;
    executeSingleBulletShot(wid);

    if (def.burstCount && def.burstCount > 1) {
      runtimeState.burstRemaining = def.burstCount - 1;
      runtimeState.nextBurstShotAt = nowSec + 0.075;
    }
  };

  useFrame((state, delta) => {
    const store = useGameStore.getState();
    if (store.screen !== "playing" || !store.splashDismissed) return;

    // Force-stop desktop firing if pointer lock is lost or buy menu is open
    if (
      store.buyMenuOpen ||
      !store.alive ||
      (!store.touchControlsEnabled && document.pointerLockElement === null)
    ) {
      if (
        runtimeState.mouseDownLeft ||
        runtimeState.mouseDownRight ||
        runtimeState.aiming ||
        runtimeState.burstRemaining > 0 ||
        (store.buyMenuOpen && runtimeState.mobileShoot) ||
        (!store.alive && runtimeState.mobileShoot)
      ) {
        stopAllFiring(false);
      }
    }

    const dt = Number.isFinite(delta) ? Math.min(Math.max(delta, 0), 0.05) : 0.016;
    const nowSec = state.clock.elapsedTime;
    const nowMs = performance.now();

    // Live FPS Counter (updates DOM callback every 500ms)
    fpsFramesRef.current += 1;
    if (fpsLastSampleRef.current === 0) {
      fpsLastSampleRef.current = nowMs;
    } else if (nowMs - fpsLastSampleRef.current >= 500) {
      const fps = Math.round((fpsFramesRef.current * 1000) / (nowMs - fpsLastSampleRef.current));
      runtimeState.hudCallbacks.setFps?.(fps);
      fpsFramesRef.current = 0;
      fpsLastSampleRef.current = nowMs;
    }

    // Decay damage flash & hitmarker via DOM callbacks (zero React state)
    if (runtimeState.damageFlash > 0) {
      runtimeState.damageFlash = Math.max(0, runtimeState.damageFlash - dt * 2.5);
      runtimeState.hudCallbacks.setDamageFlash?.(runtimeState.damageFlash);
    }
    if (runtimeState.hitmarkerUntil > 0 && nowMs >= runtimeState.hitmarkerUntil) {
      runtimeState.hitmarkerUntil = 0;
      runtimeState.hudCallbacks.setHitmarker?.(false, false);
    }

    store.tickRoundTimers(dt);
    stepBotsAI(dt, nowSec);

    if (!store.alive) {
      let spectateTarget: ReturnType<typeof runtimeState.actors.get> | undefined;
      runtimeState.actors.forEach((a) => {
        if (!spectateTarget && a.alive && a.team === store.playerTeam && a.id !== store.localId) {
          spectateTarget = a;
        }
      });
      if (spectateTarget) {
        _specOffset.set(
          Math.sin(spectateTarget.yaw) * 2.8,
          2.1,
          Math.cos(spectateTarget.yaw) * 2.8
        );
        _specTarget.copy(spectateTarget.position).add(_specOffset);
        camera.position.lerp(_specTarget, dt * 6);
        camera.lookAt(
          spectateTarget.position.x,
          spectateTarget.position.y + 1.4,
          spectateTarget.position.z
        );
      }
      return;
    }

    if (runtimeState.mobileJump) {
      runtimeState.mobileJump = false;
      if (runtimeState.grounded && store.phase !== "buy") {
        runtimeState.playerVel.y = 6.3;
        runtimeState.grounded = false;
      }
    }

    const canMove = store.phase !== "buy" && !store.buyMenuOpen;
    const crouching =
      canMove &&
      (runtimeState.keys.has("ControlLeft") ||
        runtimeState.keys.has("ControlRight") ||
        runtimeState.keys.has("KeyC"));
    const walking =
      canMove && (runtimeState.keys.has("ShiftLeft") || runtimeState.keys.has("ShiftRight"));
    runtimeState.crouching = crouching;
    runtimeState.walking = walking;

    // Smooth camera eye height: 1.7 (standing) -> 1.15 (crouching)
    const targetEye = crouching ? 1.15 : 1.7;
    runtimeState.eyeHeight = THREE.MathUtils.lerp(
      runtimeState.eyeHeight,
      targetEye,
      Math.min(1, dt * 14)
    );

    const activeWeaponId: WeaponId =
      store.slots[store.activeSlot] ?? store.slots[2] ?? "ModularPistol";
    const weaponDef = WEAPON_CONFIG[activeWeaponId];

    let maxSpeed = 6.3 * weaponDef.moveSpeedMult;
    if (crouching) maxSpeed *= 0.45;
    else if (walking || runtimeState.aiming) maxSpeed *= 0.55;

    _moveDir.set(0, 0, 0);
    if (canMove) {
      const forwardInput =
        (runtimeState.keys.has("KeyW") ? 1 : 0) -
        (runtimeState.keys.has("KeyS") ? 1 : 0) +
        runtimeState.mobileMoveY;
      const strafeInput =
        (runtimeState.keys.has("KeyD") ? 1 : 0) -
        (runtimeState.keys.has("KeyA") ? 1 : 0) +
        runtimeState.mobileMoveX;

      const yaw = camera.rotation.y;
      _moveFwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      _moveRight.set(Math.cos(yaw), 0, -Math.sin(yaw));

      _moveDir.addScaledVector(_moveFwd, forwardInput);
      _moveDir.addScaledVector(_moveRight, strafeInput);
      if (_moveDir.lengthSq() > 1) _moveDir.normalize();
    }

    // Crisp CS2 counter-strafing acceleration/braking
    const hasMoveInput = _moveDir.lengthSq() > 0.001;
    const horizAccel = runtimeState.grounded ? (hasMoveInput ? 18 : 24) : 5.5;
    runtimeState.playerVel.x = THREE.MathUtils.lerp(
      runtimeState.playerVel.x,
      _moveDir.x * maxSpeed,
      Math.min(1, dt * horizAccel)
    );
    runtimeState.playerVel.z = THREE.MathUtils.lerp(
      runtimeState.playerVel.z,
      _moveDir.z * maxSpeed,
      Math.min(1, dt * horizAccel)
    );
    if (!hasMoveInput && runtimeState.grounded && Math.hypot(runtimeState.playerVel.x, runtimeState.playerVel.z) < 0.08) {
      runtimeState.playerVel.x = 0;
      runtimeState.playerVel.z = 0;
    }

    runtimeState.playerVel.y -= 18.5 * dt;
    runtimeState.playerPos.addScaledVector(runtimeState.playerVel, dt);

    const { grounded } = resolvePlayerCollision(
      runtimeState.playerPos,
      runtimeState.playerVel,
      0.42,
      crouching ? 1.25 : 1.78
    );
    // Strict finite/bounds guard so tab switches or lag spikes can never teleport out of bounds
    if (
      !Number.isFinite(runtimeState.playerPos.x) ||
      !Number.isFinite(runtimeState.playerPos.y) ||
      !Number.isFinite(runtimeState.playerPos.z)
    ) {
      runtimeState.playerPos.set(0, 0, store.playerTeam === "T" ? 39 : -39);
      runtimeState.playerVel.set(0, 0, 0);
    } else {
      const bound = MAP_HALF_SIZE - 1.2;
      runtimeState.playerPos.x = THREE.MathUtils.clamp(runtimeState.playerPos.x, -bound, bound);
      runtimeState.playerPos.z = THREE.MathUtils.clamp(runtimeState.playerPos.z, -bound, bound);
      if (runtimeState.playerPos.y < -1 || runtimeState.playerPos.y > 12) {
        runtimeState.playerPos.y = 0;
        runtimeState.playerVel.y = 0;
      }
    }
    runtimeState.grounded = grounded;
    runtimeState.moveSpeed = Math.hypot(runtimeState.playerVel.x, runtimeState.playerVel.z);

    if (
      grounded &&
      !walking &&
      !crouching &&
      runtimeState.moveSpeed > 3.2 &&
      nowSec - runtimeState.lastFootstepTime > 0.36
    ) {
      runtimeState.lastFootstepTime = nowSec;
      soundEngine.playFootstep();
    }

    const lockWarmupPassed = nowMs - runtimeState.pointerLockActivatedAt >= 150;
    const shootingNow = store.touchControlsEnabled
      ? runtimeState.mobileShoot
      : runtimeState.mouseDownLeft &&
        document.pointerLockElement !== null &&
        lockWarmupPassed;
    if (!shootingNow || nowSec - runtimeState.lastShotTime > 0.14) {
      runtimeState.recoilPitch = THREE.MathUtils.lerp(runtimeState.recoilPitch, 0, Math.min(1, dt * 8));
      runtimeState.recoilYaw = THREE.MathUtils.lerp(runtimeState.recoilYaw, 0, Math.min(1, dt * 8));
      if (nowSec - runtimeState.lastShotTime > 0.28) {
        runtimeState.shotIndex = 0;
      }
    }

    runtimeState.cameraShakeIntensity = Math.max(0, runtimeState.cameraShakeIntensity - dt * 1.8);
    const shakeX = (Math.random() - 0.5) * runtimeState.cameraShakeIntensity * 0.16;
    const shakeY = (Math.random() - 0.5) * runtimeState.cameraShakeIntensity * 0.16;

    camera.position.set(
      runtimeState.playerPos.x + shakeX,
      runtimeState.playerPos.y + runtimeState.eyeHeight + shakeY,
      runtimeState.playerPos.z
    );
    runtimeState.yaw = camera.rotation.y;
    runtimeState.pitch = camera.rotation.x;

    // Reload progress (updated via DOM ref callback, zero React re-renders)
    if (store.reloading) {
      runtimeState.reloadElapsed += dt;
      const p = Math.min(
        1,
        runtimeState.reloadElapsed / Math.max(0.2, weaponDef.reloadTime)
      );
      runtimeState.reloadProgress = p;
      runtimeState.hudCallbacks.setActionProgress?.("reload", p);
      if (p >= 1) {
        store.completeReload();
      }
    }

    // Dynamic CS2 crosshair gap via DOM ref (zero React re-renders!)
    const speedRatio = THREE.MathUtils.clamp(runtimeState.moveSpeed / 6.0, 0, 1);
    const gapPx =
      (3 +
        speedRatio * 14 +
        runtimeState.recoilPitch * 115 +
        (runtimeState.grounded ? 0 : 14)) *
      (crouching ? 0.58 : 1) *
      (runtimeState.aiming ? 0.55 : 1);
    runtimeState.hudCallbacks.setCrosshairGap?.(Math.min(36, Math.max(2, gapPx)));

    // Throttled 100ms enemy hover HP raycast
    if (nowMs - lastHoverScanRef.current > 100) {
      lastHoverScanRef.current = nowMs;
      _raycaster.setFromCamera(_centerNDC, camera);
      const hovered = raycastHoveredEnemy(
        _raycaster.ray.origin,
        _raycaster.ray.direction,
        store.localId,
        store.playerTeam,
        runtimeState.actors
      );
      store.setHoveredTarget(
        hovered
          ? { id: hovered.id, name: hovered.name, hp: hovered.hp, team: hovered.team }
          : null
      );
    }

    // Zone checks (only updates Zustand on boundary cross)
    const inBuy = isPointInBuyZone(
      runtimeState.playerPos.x,
      runtimeState.playerPos.z,
      store.playerTeam
    );
    const inPlant = isPointInPlantZone(runtimeState.playerPos.x, runtimeState.playerPos.z);
    if (inBuy !== store.inBuyZone || inPlant !== store.inPlantZone) {
      store.setZones(inBuy, inPlant);
    }

    // Auto-pickup dropped weapons or dropped C4
    for (let i = 0; i < store.droppedWeapons.length; i++) {
      const dw = store.droppedWeapons[i];
      const dist = Math.hypot(
        dw.position[0] - runtimeState.playerPos.x,
        dw.position[2] - runtimeState.playerPos.z
      );
      if (dist < 1.35) {
        store.pickupWeapon(dw.id);
        break;
      }
    }
    if (
      store.playerTeam === "T" &&
      store.c4DroppedPos &&
      !store.c4Planted &&
      !store.slots[4]
    ) {
      const d = Math.hypot(
        store.c4DroppedPos[0] - runtimeState.playerPos.x,
        store.c4DroppedPos[2] - runtimeState.playerPos.z
      );
      if (d < 1.45) {
        const localRt = runtimeState.actors.get(store.localId);
        if (localRt) localRt.hasC4 = true;
        useGameStore.setState({
          slots: { ...store.slots, 4: "C4" },
          c4DroppedPos: null,
        });
        soundEngine.playBuyClick(true);
      }
    }

    const holdingInteract = runtimeState.keys.has("KeyE") || runtimeState.mobilePlantDefuse;

    // C4 Planting: Hold E for 3s on Site A or B
    const plantHeld =
      holdingInteract ||
      (store.activeSlot === 4 && store.slots[4] === "C4" && shootingNow);

    if (
      store.phase === "live" &&
      store.playerTeam === "T" &&
      store.slots[4] === "C4" &&
      inPlant &&
      !store.c4Planted &&
      plantHeld &&
      !store.buyMenuOpen
    ) {
      runtimeState.plantingHoldTime += dt;
      runtimeState.hudCallbacks.setActionProgress?.(
        "plant",
        Math.min(1, runtimeState.plantingHoldTime / 3.0)
      );
      if (nowSec - lastPlantBeepRef.current > 0.65) {
        lastPlantBeepRef.current = nowSec;
        soundEngine.playC4PlantBeep();
      }
      if (runtimeState.plantingHoldTime >= 3.0) {
        runtimeState.plantingHoldTime = 0;
        const plantPos: [number, number, number] = [
          runtimeState.playerPos.x,
          runtimeState.playerPos.y,
          runtimeState.playerPos.z,
        ];
        if (store.mode === "multiplayer") {
          networkManager.sendC4Plant(plantPos, inPlant);
        } else {
          store.plantC4(store.localId, plantPos, inPlant);
        }
      }
    } else if (runtimeState.plantingHoldTime > 0) {
      runtimeState.plantingHoldTime = 0;
      runtimeState.hudCallbacks.setActionProgress?.(null, 0);
    }

    // C4 Defusing: Hold E near planted C4 as CT
    const c4Pos = store.c4Position;
    const nearC4 =
      store.c4Planted &&
      c4Pos &&
      Math.hypot(c4Pos[0] - runtimeState.playerPos.x, c4Pos[2] - runtimeState.playerPos.z) < 2.6;

    if (
      store.phase === "live" &&
      store.playerTeam === "CT" &&
      nearC4 &&
      holdingInteract &&
      !store.buyMenuOpen
    ) {
      if (!defuseStartedRef.current) {
        defuseStartedRef.current = true;
        soundEngine.playDefuseStart();
      }
      const requiredTime = store.hasDefuseKit ? 5.0 : 10.0;
      runtimeState.defusingHoldTime += dt;
      runtimeState.hudCallbacks.setActionProgress?.(
        "defuse",
        Math.min(1, runtimeState.defusingHoldTime / requiredTime)
      );
      if (runtimeState.defusingHoldTime >= requiredTime) {
        runtimeState.defusingHoldTime = 0;
        defuseStartedRef.current = false;
        if (store.mode === "multiplayer") {
          networkManager.sendC4Defuse();
        } else {
          store.defuseC4(store.localId);
        }
      }
    } else if (runtimeState.defusingHoldTime > 0) {
      runtimeState.defusingHoldTime = 0;
      defuseStartedRef.current = false;
      runtimeState.hudCallbacks.setActionProgress?.(null, 0);
    }

    // Continue 3-round burst queue (FAMAS)
    if (
      runtimeState.burstRemaining > 0 &&
      nowSec >= runtimeState.nextBurstShotAt &&
      !store.reloading &&
      !store.buyMenuOpen &&
      store.alive
    ) {
      runtimeState.burstRemaining -= 1;
      runtimeState.nextBurstShotAt = nowSec + 0.075;
      executeSingleBulletShot(activeWeaponId);
    }

    // Weapon firing (works while Ctrl/C crouch is held!)
    const canShootInput =
      store.alive &&
      store.phase !== "buy" &&
      !store.reloading &&
      !store.buyMenuOpen &&
      shootingNow &&
      (store.touchControlsEnabled ||
        (store.pointerLocked && document.pointerLockElement !== null && lockWarmupPassed));

    if (canShootInput) {
      fireActiveWeapon(nowSec);
    }

    // Mutate local RuntimeActor in place (ZERO Zustand setState!)
    const localRt = runtimeState.actors.get(store.localId);
    if (localRt) {
      localRt.position.copy(runtimeState.playerPos);
      localRt.yaw = runtimeState.yaw;
      localRt.pitch = runtimeState.pitch;
      localRt.weaponId = activeWeaponId;
      localRt.isCrouching = crouching;
      localRt.hasC4 = store.slots[4] === "C4";
    }

    // Send multiplayer network update at 25Hz
    if (store.mode === "multiplayer" && nowMs - runtimeState.lastNetSend > 40) {
      runtimeState.lastNetSend = nowMs;
      networkManager.sendPlayerState({
        position: [runtimeState.playerPos.x, runtimeState.playerPos.y, runtimeState.playerPos.z],
        yaw: runtimeState.yaw,
        pitch: runtimeState.pitch,
        weaponId: activeWeaponId,
        isCrouching: crouching,
        money: store.money,
        armor: store.armor,
        hasHelmet: store.hasHelmet,
        hasDefuseKit: store.hasDefuseKit,
      });
    }
  });

  if (screen !== "playing" || touchControlsEnabled) return null;

  return (
    <PointerLockControls
      ref={controlsRef}
      selector="#game-canvas-container"
      pointerSpeed={sensitivity}
      onLock={() => {
        if (!buyMenuOpen) {
          stopAllFiring(false);
          runtimeState.pointerLockActivatedAt = performance.now();
          useGameStore.getState().setPointerLocked(true);
        }
      }}
      onUnlock={() => {
        stopAllFiring(true);
        useGameStore.getState().setPointerLocked(false);
      }}
    />
  );
}
