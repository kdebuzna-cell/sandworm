// Spice convoys: a carrier airlifts a harvester from the stronghold to a spice
// field, lowers and releases it, stands by while it harvests, then picks it up
// and brings it home. 2–8 ornithopters escort each convoy and shoot at any
// threat (a sandworm) that comes too close to their harvester.
//
// A threat is any object with { pos, vel, radius, alive, damage(n) } in world.threats.
import * as THREE from 'three';
import { surfaceInfo } from './terrain.js';
import { makeHarvester, makeCarrier, makeOrnithopter, HARVESTER_TOP, CARRIER_FRAME, WING_AMPLITUDE } from './models.js';
import { CARRIER_PADS, THOPTER_PADS } from './base.js';
import { glide, heard } from './share.js';
import { rnd } from './util.js';

const CRUISE_Y = 440;         // flight altitude: clears the tallest rock even with a harvester slung below
const CARRY_SPEED = 75;
const THOPTER_SPEED = 100;
const MIN_CABLE = 4;
const HANG = (cable) => CARRIER_FRAME + cable + HARVESTER_TOP;   // frame → harvester bottom
export const ENGAGE_RANGE = 650;   // threat within this of a harvester on the ground → escorts attack
const EVAC_RANGE = 900;            // …and the carrier is sent to lift the harvester out
const HARVEST_TIME = 150;          // seconds a harvester works a field before going home

const dust = new THREE.Color('#c6956a');
const spiceDust = new THREE.Color('#c0602a');
const flash = new THREE.Color('#ffe4a0');
const smoke = new THREE.Color('#3b3430'), fire = new THREE.Color('#ff9a3c'), sparkHot = new THREE.Color('#ffd27a');
const HV_HALF_W = 31, HV_HALF_L = 62;   // the harvester's footprint, half width and half length (m)
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();

const angleLerp = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
const ground = (x, z) => surfaceInfo(x, z).surface;

// Move pos/vel toward target with limited speed and acceleration; returns distance left.
function steer(pos, vel, target, maxSpeed, accel, dt) {
  v1.subVectors(target, pos);
  const dist = v1.length();
  const want = Math.min(maxSpeed, Math.sqrt(2 * accel * 0.7 * dist));
  if (dist > 0.001) v1.multiplyScalar(want / dist); else v1.set(0, 0, 0);
  v2.subVectors(v1, vel);
  const dv = v2.length(), maxDv = accel * dt;
  if (dv > maxDv) v2.multiplyScalar(maxDv / dv);
  vel.add(v2);
  pos.addScaledVector(vel, dt);
  return dist;
}

// Highest ground under the harvester's footprint, so it never sinks into a dune.
function footprintGround(x, z, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  let h = ground(x, z);
  for (const [lx, lz] of [[-25, -45], [25, -45], [-25, 45], [25, 45]]) h = Math.max(h, ground(x + lx * c + lz * s, z - lx * s + lz * c));
  return h;
}

// ---------------------------------------------------------------- ornithopter
class Ornithopter {
  constructor(world, convoy, index, count) {
    this.world = world; this.convoy = convoy;
    this.m = makeOrnithopter();
    this.obj = this.m.group;
    this.obj.rotation.order = 'YXZ';
    this.pad = THOPTER_PADS[(world.thopterPadCursor++) % THOPTER_PADS.length];
    this.pos = new THREE.Vector3(this.pad.x + (Math.random() - 0.5) * 6, this.pad.y + 4.6, this.pad.z);
    this.vel = new THREE.Vector3();
    this.yaw = Math.PI; this.bank = 0; this.pitch = 0;
    this.mode = 'parked';
    this.gear = 1;
    this.takeoffDelay = 1 + index * 0.6;
    const a = (index / count) * Math.PI * 2 + 0.4;
    this.offset = new THREE.Vector3(Math.sin(a) * (120 + (index % 2) * 45), -20 + (index % 3) * 25, Math.cos(a) * (120 + (index % 2) * 45));
    this.orbitPhase = a;
    this.orbitR = 260 + (index % 3) * 70;
    this.flapPhase = Math.random() * 10;
    this.flapRate = 0;            // 0 parked … 1 full beat
    this.burst = 0; this.cool = Math.random(); this.shot = 0;
    world.scene.add(this.obj);
    this.shadow = world.shadows.add(this.obj, 11, 0.3);
  }

  dispose() {
    this.world.scene.remove(this.obj);
    this.world.shadows.remove(this.shadow);
  }

  update(dt) {
    const c = this.convoy;
    const threat = this.aim && this.aim.alive ? this.aim : c.threat;   // (its own target, or the one they're all on)
    let target = null, speed = THOPTER_SPEED, face = null;

    if (this.net) {
      // Flown by another player's game (share.js): follow what it says.
      glide(this.pos, this.net, dt); this.vel.set(this.net.vx, this.net.vy, this.net.vz);
    } else if (this.mode === 'parked') {
      if (c.carrierState !== 'spawn' && !c.finished && (this.takeoffDelay -= dt) <= 0) this.mode = 'fly';
    } else if (this.mode === 'landing') {
      target = v3.set(this.pad.x, this.pad.y + 4.6, this.pad.z);
      speed = 40;
      if (this.pos.distanceTo(target) < 1.5) { this.mode = 'landed'; this.vel.set(0, 0, 0); }
    } else if (this.mode === 'fly') {
      if (threat) {
        // Hold a standoff ring around the threat, nose on, and shoot.
        v1.subVectors(this.pos, threat.pos).setY(0);
        if (v1.lengthSq() < 1) v1.set(1, 0, 0);
        v1.normalize().applyAxisAngle(THREE.Object3D.DEFAULT_UP, 0.25 * dt);
        target = v3.copy(threat.pos).addScaledVector(v1, 230);
        target.y = ground(target.x, target.z) + 55;
        face = threat.pos;
      } else if (c.harvesterMode === 'harvest' || c.harvesterMode === 'ground') {
        // Patrol circles around the working harvester.
        this.orbitPhase += dt * 0.22;
        const hp = c.hv.group.position;
        target = v3.set(hp.x + Math.sin(this.orbitPhase) * this.orbitR, 0, hp.z + Math.cos(this.orbitPhase) * this.orbitR);
        target.y = Math.max(ground(target.x, target.z) + 70, hp.y + 60);
        speed = 55;
      } else if (c.finished) {
        target = v3.set(this.pad.x, this.pad.y + 40, this.pad.z);
        if (this.pos.distanceTo(target) < 10) this.mode = 'landing';
      } else {
        // Formation around the carrier.
        target = v3.copy(this.offset).applyAxisAngle(THREE.Object3D.DEFAULT_UP, c.carrierYaw).add(c.car.group.position);
        target.y += 10;
        speed = THOPTER_SPEED + 30;
      }
    }

    if (target) {
      steer(this.pos, this.vel, target, speed, 45, dt);
      const floor = ground(this.pos.x, this.pos.z) + (this.mode === 'fly' ? 6 : 3);
      if (this.pos.y < floor) { this.pos.y = floor; if (this.vel.y < 0) this.vel.y = 0; }
    }

    const gy = ground(this.pos.x, this.pos.z);

    // Attitude: face the target or the direction of travel, bank into turns.
    const hs = Math.hypot(this.vel.x, this.vel.z);
    const prevYaw = this.yaw;
    if (this.net) this.yaw = angleLerp(this.yaw, this.net.yaw, Math.min(1, dt * 5));
    else if (face) this.yaw = angleLerp(this.yaw, Math.atan2(face.x - this.pos.x, face.z - this.pos.z), Math.min(1, dt * 3));
    else if (hs > 4) this.yaw = angleLerp(this.yaw, Math.atan2(this.vel.x, this.vel.z), Math.min(1, dt * 2.5));
    const yawRate = Math.atan2(Math.sin(this.yaw - prevYaw), Math.cos(this.yaw - prevYaw)) / Math.max(dt, 1e-3);
    this.bank += (THREE.MathUtils.clamp(-yawRate * 0.5, -0.6, 0.6) - this.bank) * Math.min(1, dt * 4);
    this.pitch += (THREE.MathUtils.clamp(hs / THOPTER_SPEED, 0, 1.2) * 0.18 - this.pitch) * Math.min(1, dt * 3);
    this.obj.position.copy(this.pos);
    this.obj.rotation.set(this.pitch, this.yaw, this.bank);

    // Legs: folded under the belly in flight, let down for landing.
    const h = this.pos.y - gy;
    const gearWant = this.mode === 'parked' || this.mode === 'landed' || (this.mode === 'landing' && h < 40) ? 1 : 0;
    if (gearWant !== this.gear) {
      this.gear += Math.sign(gearWant - this.gear) * Math.min(Math.abs(gearWant - this.gear), dt * 0.9);
      this.m.setGear(this.gear);
    }

    // Wings: fast insect beat in flight, still when parked.
    const airborne = this.mode === 'fly' || this.mode === 'landing';
    this.flapRate += ((airborne || this.takeoffDelay < 0.6 && this.mode === 'parked' && c.carrierState !== 'spawn' ? 1 : 0) - this.flapRate) * Math.min(1, dt * 3);
    this.flapPhase += dt * Math.PI * 2 * 14 * this.flapRate;
    for (const w of this.m.wings) {
      const beat = WING_AMPLITUDE * this.flapRate * Math.sin(this.flapPhase + w.phase);
      w.pivot.rotation.z = w.side * (0.08 + beat - (1 - this.flapRate) * 0.12);
    }
    for (const b of this.m.blurs) { b.visible = this.flapRate > 0.5; b.material.opacity = 0.11; }

    // Rotor wash when low.
    if (airborne) {
      const g = gy;
      if (h < 40 && Math.random() < dt * 25) {
        const a = Math.random() * Math.PI * 2;
        this.world.dust.emit(this.pos.x + Math.cos(a) * 8, g + 2, this.pos.z + Math.sin(a) * 8, Math.cos(a) * 25, 3, Math.sin(a) * 25, 2.5, 6, 22, 0.35, dust, 1.2);
      }
    }

    // Guns: short bursts while a threat is in range and roughly ahead.
    if (threat && this.mode === 'fly') {
      const d = this.pos.distanceTo(threat.pos);
      const off = Math.atan2(threat.pos.x - this.pos.x, threat.pos.z - this.pos.z) - this.yaw, ahead = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
      this.cool -= dt;
      if (this.burst > 0) {
        this.burst -= dt; this.shot -= dt;
        if (this.shot <= 0) { this.shot = 0.075; this.fire(threat, d); }
      } else if (this.cool <= 0 && d < 560 && ahead < 0.45) {
        this.burst = 1.1; this.cool = 1.9 + Math.random();
      }
    }
  }

  // For another player's game: where it is.
  netState() { return [r2(this.pos.x), r2(this.pos.y), r2(this.pos.z), r2(this.yaw), this.mode, this.aim && this.aim.alive ? aimId(this.world, this.aim) : null]; }
  netHear(e) {
    if (!Array.isArray(e) || !e.slice(0, 4).every(Number.isFinite)) return;
    const first = !this.net;
    this.net = heard(this.net, e[0], e[1], e[2]); this.net.yaw = e[3];
    if (['parked', 'fly', 'landing', 'landed'].includes(e[4])) this.mode = e[4];
    this.aim = typeof e[5] === 'string' ? aimOf(this.world, e[5]) : null;
    if (first) { this.pos.set(e[0], e[1], e[2]); this.yaw = e[3]; if (this.mode === 'fly') { this.gear = 0; this.m.setGear(0); this.flapRate = 1; } }
  }

  fire(threat, dist) {
    const muzzle = this.obj.localToWorld(v1.copy(this.m.muzzle));
    const tFlight = dist / 850;
    v2.copy(threat.pos).addScaledVector(threat.vel, tFlight);
    v2.y += 3;
    const dir = v2.sub(muzzle).normalize();
    dir.x += (Math.random() - 0.5) * 0.02; dir.y += (Math.random() - 0.5) * 0.02; dir.z += (Math.random() - 0.5) * 0.02;
    dir.normalize();
    this.world.tracers.fire(muzzle, dir, 850);
    this.world.sparks.emit(muzzle.x, muzzle.y, muzzle.z, this.vel.x, this.vel.y, this.vel.z, 0.06, 5, 3, 1, flash, 0);
  }
}

// A target by name, the same in every player's game: a player, or a wild worm.
const aimId = (W, t) => t.netId || (t === W.player ? 'host' : t.uid ? 'w:' + t.uid : null);
const aimOf = (W, id) => (id.startsWith('w:') ? W.rivals && W.rivals.list.find((r) => r.uid === id.slice(2) && !r.removed) : W.share && W.share.target(id)) || null;

const r2 = (v) => Math.round(v * 100) / 100, within = (v, a, b) => Math.min(b, Math.max(a, v));
// ---------------------------------------------------------------- convoy
class Convoy {
  constructor(world, pad, field, thopters) {
    this.world = world; this.pad = pad; this.field = field;
    pad.busy = this; field.claimed = this;
    this.id = world.convoyCounter++;

    this.car = makeCarrier();
    this.hv = makeHarvester();
    this.car.group.rotation.order = this.hv.group.rotation.order = 'YXZ';
    world.scene.add(this.car.group, this.hv.group);
    this.carShadow = world.shadows.add(this.car.group, 60, 0.45);
    this.hvShadow = world.shadows.add(this.hv.group, 48, 0.4);

    this.carPos = new THREE.Vector3(pad.x, pad.y + HANG(MIN_CABLE), pad.z);
    this.carVel = new THREE.Vector3();
    this.carrierYaw = Math.atan2(field.x - pad.x, field.z - pad.z);
    this.carrierState = 'spawn';
    this.stateTime = 0;
    this.cable = MIN_CABLE;
    this.armsOpen = 0;
    this.attached = true;
    this.dest = 'field';
    this.urgent = false;

    this.hvPos = new THREE.Vector3(pad.x, pad.y, pad.z);
    this.hvYaw = this.carrierYaw;
    this.harvesterMode = 'carried';
    this.harvestTime = 0;
    this.shake = 0;
    this.standbyAngle = Math.random() * Math.PI * 2;
    this.threat = null;
    this.finished = false;
    this.doneTimer = 0;
    this.hvHp = 100;       // you can wreck it: see playerHits()
    this.jolt = 0;

    this.thopters = Array.from({ length: thopters }, (_, i) => new Ornithopter(world, this, i, thopters));
  }

  setState(s) { this.carrierState = s; this.stateTime = 0; }

  focus() { return this.attached || this.lost ? this.carPos : this.hvPos; }

  // A worm has swallowed the harvester: the carrier gives up and flies home empty.
  // (Also used when you wreck it yourself; opts then make it blow apart.)
  lose(worm, opts) {
    this.lost = true;
    this.harvesterMode = 'lost'; this.attached = false; this.urgent = false;
    this.field.harvesting = false; this.field.claimed = null;
    this.world.debris.breakHarvester(this.hv, worm, opts);
    this.hv.group.visible = false;
    this.dest = 'home';
    if (this.carrierState !== 'ascend' && this.carrierState !== 'transit') this.setState('ascend');
    if (this.world.share) this.world.share.convoyLost(this, worm, opts);   // (multiplayer: the others see it go too)
  }

  // ---- multiplayer (share.js): what the host sends, and following it
  netState() {
    const t = this.threat;
    return {
      i: this.id, p: CARRIER_PADS.indexOf(this.pad), f: this.field.id, am: r2(this.field.amount), s: this.carrierState, d: this.dest,
      c: [r2(this.carPos.x), r2(this.carPos.y), r2(this.carPos.z), r2(this.carrierYaw), r2(this.cable), r2(this.armsOpen)],
      h: [r2(this.hvPos.x), r2(this.hvPos.y), r2(this.hvPos.z), r2(this.hvYaw)], m: this.harvesterMode, at: this.attached ? 1 : 0, lo: this.lost ? 1 : 0,
      hp: Math.round(this.hvHp), sk: r2(this.sink || 0), o: this.thopters.map((o) => o.netState()),
      // Who the guns are on: a player, or a place (a wild giant).
      t: !t || !t.alive ? null : t.netId || (t === this.world.player ? 'host' : [r2(t.pos.x), r2(t.pos.y), r2(t.pos.z), r2(t.radius)]),
    };
  }
  netHear(e) {
    const first = !this.net, C = e.c;
    this.net = heard(this.net, C[0], C[1], C[2]); this.net.yaw = C[3]; this.net.cable = within(C[4], 0, 2000); this.net.arms = within(C[5], 0, 1);
    this.hvNet = heard(this.hvNet, e.h[0], e.h[1], e.h[2]); this.hvNet.yaw = e.h[3];
    this.carrierState = String(e.s); this.dest = e.d === 'home' ? 'home' : 'field';
    if (Number.isFinite(e.am)) this.field.amount = within(e.am, 0, 1);
    this.field.harvesting = e.m === 'harvest' && !this.lost;
    if (!this.lost) {
      this.attached = !!e.at; this.harvesterMode = String(e.m); this.sink = within(+e.sk || 0, 0, 1);
      if (Number.isFinite(e.hp)) this.hvHp = e.hp;
      if (e.lo && first) { this.lost = true; this.attached = false; this.harvesterMode = 'lost'; this.hv.group.visible = false; this.field.claimed = null; }   // it was gone before you came
    }
    if (first) {
      this.carPos.set(C[0], C[1], C[2]); this.carrierYaw = C[3]; this.cable = this.net.cable; this.armsOpen = this.net.arms;
      this.hvPos.set(e.h[0], e.h[1], e.h[2]); this.hvYaw = e.h[3];
    }
    if (Array.isArray(e.o)) this.thopters.forEach((o, i) => o.netHear(e.o[i]));
    const T = e.t, S = this.world.share;
    this.threat = typeof T === 'string' ? S && S.target(T) : null;
    if (this.threat && !this.threat.alive) this.threat = null;
    if (Array.isArray(T) && T.length === 4 && T.every(Number.isFinite)) this.threat = { pos: new THREE.Vector3(T[0], T[1], T[2]), vel: new THREE.Vector3(), radius: T[3], alive: true, damage() {} };
  }
  netFollow(dt) {
    const k = Math.min(1, dt * 5), n = this.net;
    glide(this.carPos, n, dt); this.carVel.set(n.vx, n.vy, n.vz);
    this.carrierYaw = angleLerp(this.carrierYaw, n.yaw, k);
    this.cable += (n.cable - this.cable) * k; this.armsOpen += (n.arms - this.armsOpen) * k;
    if (!this.attached && !this.lost) {
      const e = Math.min(1, dt * 2);
      this.hvPos.x += (this.hvNet.x - this.hvPos.x) * e; this.hvPos.z += (this.hvNet.z - this.hvPos.z) * e;
      this.hvYaw = angleLerp(this.hvYaw, this.hvNet.yaw, e);
    }
    if (this.threat && !this.threat.alive) this.threat = null;
  }

  dispose() {
    this.removed = true;
    this.world.scene.remove(this.car.group, this.hv.group);
    this.hv.treadTex.dispose();
    this.world.shadows.remove(this.carShadow); this.world.shadows.remove(this.hvShadow);
    for (const t of this.thopters) t.dispose();
    this.pad.busy = null;
    if (this.field.claimed === this) this.field.claimed = null;
    this.field.harvesting = false;
  }

  // Sparks, a fireball and black smoke as it blows apart.
  explode() {
    const W = this.world;
    const cx = this.hvPos.x, cy = this.hvPos.y + 20, cz = this.hvPos.z;
    for (let i = 0; i < 160; i++) W.sparks.emit(cx + rnd(-25, 25), cy + rnd(-5, 20), cz + rnd(-45, 45), rnd(-60, 60), rnd(15, 70), rnd(-60, 60), rnd(0.5, 1.4), 4, 1.5, 1, Math.random() < 0.5 ? fire : sparkHot, 0.8, -9.8);
    // A fireball, then a column of black smoke.
    for (let i = 0; i < 30; i++) W.dust.emit(cx + rnd(-25, 25), cy + rnd(-5, 15), cz + rnd(-45, 45), rnd(-15, 15), rnd(8, 25), rnd(-15, 15), rnd(1.2, 2.2), 30, 70, 0.85, fire, 1.2, 4);
    for (let i = 0; i < 60; i++) W.dust.emit(cx + rnd(-30, 30), cy + rnd(0, 30), cz + rnd(-50, 50), rnd(-6, 6), rnd(6, 22), rnd(-6, 6), rnd(10, 20), 25, 110, 0.7, smoke, 0.5, 3);
  }

  // You, as a worm, can wreck a harvester sitting on the sand: ram it while
  // swimming fast, or launch (Space) up out of the sand right beneath it. A
  // launch hits three times as hard as a ram, and bigger worms hit harder:
  // a young worm needs several hits, a huge one breaks it in one or two.
  playerHits(P, dt) {
    this.hitCD = (this.hitCD || 0) - dt;
    if (this.lost || this.attached || this.removed || P.stage !== 'worm' || !P.worm || P.deep || this.hitCD > 0) return;
    if (P.dead || (P.paused && this.world.net && this.world.net.online)) return;   // (a shared game goes on while you're dead or paused)
    const w = P.worm, R = w.R, h = w.head;
    const dx = h.x - this.hvPos.x, dz = h.z - this.hvPos.z, s = Math.sin(this.hvYaw), c = Math.cos(this.hvYaw);
    const lx = dx * c - dz * s, lz = dx * s + dz * c;   // where your head is, in the harvester's own frame
    if (Math.abs(lx) > HV_HALF_W + R + 1 || Math.abs(lz) > HV_HALF_L + R + 1) return;
    const base = 2.2 + 0.35 * w.L, hit = 4 + w.L * 0.6;
    let dmg, launch = false;
    if (P.air) {
      // Bursting up from below: counts once per launch, as your head comes up through it.
      if (this.lastBreach === P.breachId) return;
      const g = ground(h.x, h.z);
      if (h.y < g - R * 1.2 || h.y > this.hvPos.y + HARVESTER_TOP + R) return;
      this.lastBreach = P.breachId; dmg = hit * 3; launch = true;
    } else {
      if (P.speed < base * 0.5) return;   // just nudging it
      dmg = hit * THREE.MathUtils.clamp(P.speed / base, 0.6, 1.8);
    }
    this.hitCD = 0.8;
    this.hvHp -= dmg;
    if (this.net && this.world.share) this.world.share.toHost({ a: 'hvHit', id: this.id, d: dmg, l: launch ? 1 : 0 });   // the host's harvester: it's wrecked once the host says so
    this.jolt = Math.min(3, this.jolt + 1 + dmg / 25);
    P.shake = Math.max(P.shake || 0, launch ? 1 : 0.7);
    // Sparks, torn sand and a puff of smoke where you struck it.
    const W = this.world, y0 = Math.max(this.hvPos.y + 8, h.y);
    for (let i = 0; i < 30 + dmg; i++) W.sparks.emit(h.x + rnd(-6, 6), y0 + rnd(0, 20), h.z + rnd(-6, 6), rnd(-30, 30), rnd(8, 40), rnd(-30, 30), rnd(0.3, 0.8), 2.5, 1, 1, sparkHot, 1, -9.8);
    for (let i = 0; i < 25; i++) { const a = Math.random() * 6.28, sp = rnd(4, 18); W.sand.emit(h.x + Math.cos(a) * R, ground(h.x, h.z) + 0.5, h.z + Math.sin(a) * R, Math.cos(a) * sp, rnd(4, 16), Math.sin(a) * sp, rnd(1.5, 3), Math.max(2, R), Math.max(8, R * 4), 0.5, dust, 0.8, -6); }
    for (let i = 0; i < 6; i++) W.dust.emit(h.x + rnd(-8, 8), y0 + rnd(5, 20), h.z + rnd(-8, 8), rnd(-2, 2), rnd(4, 9), rnd(-2, 2), rnd(4, 7), 8, 30, 0.5, smoke, 0.6, 2);
    if (this.hvHp <= 0 && !this.net) {
      // Wrecked: it blows apart. A launch from below takes a bite out of it.
      const who = { head: w.head, R, get vel() { return P.vel; } };
      this.lose(who, { blast: launch ? 1.6 : 1.1, reach: launch ? R * 1.6 + 3 : 0 });
      this.explode();
      P.shake = Math.max(P.shake || 0, 1.3);
      if (P.wreckedHarvester) P.wreckedHarvester();
    } else {
      if (!launch) {
        // It's heavy: you bounce off it.
        const a = Math.atan2(dx, dz);
        P.kickX = (P.kickX || 0) + Math.sin(a) * (3 + 0.4 * w.L); P.kickZ = (P.kickZ || 0) + Math.cos(a) * (3 + 0.4 * w.L);
        P.speed *= 0.3;
      }
      P.say(`${launch ? 'You burst up under the harvester!' : 'You ram the harvester!'} It's ${Math.max(1, Math.round(this.hvHp))}% intact.${launch ? '' : ' Surge (Shift) to hit harder, or dive and launch up beneath it (Space).'}`, 3);
    }
  }

  // The escorts share out every worm close by, wild ones as well as players
  // (user, 2026-12-27), nearest first. (Only a player, or a giant going for the
  // harvester, has it lifted out: findThreat.)
  pickTargets() {
    if (this.lost || (this.attached && this.hvPos.y - ground(this.hvPos.x, this.hvPos.z) >= 40)) { for (const o of this.thopters) o.aim = null; return; }
    const now = this.stateTime;
    if (this.aimT !== undefined && now >= this.aimT && now - this.aimT < 1.5) return;
    this.aimT = now;
    const W = this.world, reach = ENGAGE_RANGE * (W.weather ? W.weather.vis(this.hvPos.x, this.hvPos.z) : 1), L = [];
    for (const t of [...W.threats, ...(W.rivals ? W.rivals.list : [])]) {
      if (!t.alive) continue;
      const d = Math.hypot(t.pos.x - this.hvPos.x, t.pos.z - this.hvPos.z);
      if (d < reach) L.push({ t, d });
    }
    L.sort((a, b) => a.d - b.d);
    this.thopters.forEach((o, i) => { o.aim = L.length ? L[i % L.length].t : null; });
  }

  findThreat() {
    this.threat = null;
    this.pickTargets();
    if (this.lost) return false;
    const onGround = !this.attached || (this.hvPos.y - ground(this.hvPos.x, this.hvPos.z) < 40);
    if (!onGround) return null;
    let best = Infinity;
    for (const t of this.world.threats) {
      if (!t.alive) continue;
      // In a sandstorm the crew and escorts spot a worm only when it's close.
      const d = Math.hypot(t.pos.x - this.hvPos.x, t.pos.z - this.hvPos.z) / (this.world.weather ? this.world.weather.vis(this.hvPos.x, this.hvPos.z) : 1);
      if (d < EVAC_RANGE && d < best) { best = d; this.threatDist = d; if (d < ENGAGE_RANGE) this.threat = t; this.nearThreat = t; }
    }
    return best < EVAC_RANGE;
  }

  update(dt, t) {
    this.stateTime += dt;
    if (this.net) this.netFollow(dt);
    const threatNear = !this.net && this.findThreat();
    const k = this.urgent ? 1.8 : 1;
    const nearPad = Math.hypot(this.hvPos.x - this.pad.x, this.hvPos.z - this.pad.z) < 120;
    const g = nearPad ? this.pad.y : footprintGround(this.hvPos.x, this.hvPos.z, this.hvYaw);

    if (!this.net) switch (this.carrierState) {
      case 'spawn':
        if (this.stateTime > 3) this.setState('ascend');
        break;

      case 'ascend': {
        if (this.lost) { this.cable = Math.max(MIN_CABLE, this.cable - dt * 9); this.armsOpen = Math.max(0, this.armsOpen - dt / 2); }
        const d = steer(this.carPos, this.carVel, v3.set(this.carPos.x, CRUISE_Y, this.carPos.z), 28 * k, 5 * k, dt);
        if (d < 6) this.setState('transit');
        break;
      }

      case 'transit': {
        const to = this.dest === 'field' ? this.field : this.pad;
        const d = steer(this.carPos, this.carVel, v3.set(to.x, CRUISE_Y, to.z), CARRY_SPEED * k, 7 * k, dt);
        if (Math.hypot(this.carVel.x, this.carVel.z) > 5) this.carrierYaw = angleLerp(this.carrierYaw, Math.atan2(this.carVel.x, this.carVel.z), Math.min(1, dt * 0.6));
        if (d < 12) this.setState(this.lost ? 'home' : 'descend');
        break;
      }

      case 'descend': {
        // Bring the harvester down to hang just above the ground.
        const to = this.dest === 'field' ? this.field : this.pad;
        const y = g + 22 + HANG(this.cable);
        const d = steer(this.carPos, this.carVel, v3.set(to.x, y, to.z), 30 * k, 5 * k, dt);
        if (d < 3) this.setState('lower');
        break;
      }

      case 'lower':
        // Pay out the cables until the harvester's tracks touch down.
        this.carVel.multiplyScalar(Math.exp(-dt * 3));
        this.cable += dt * 7 * k;
        if (this.carPos.y - HANG(this.cable) <= g) {
          this.cable = this.carPos.y - CARRIER_FRAME - HARVESTER_TOP - g;
          this.setState('release');
        }
        break;

      case 'release':
        this.armsOpen = Math.min(1, this.armsOpen + dt / 1.6);
        if (this.armsOpen >= 1) {
          this.attached = false;
          this.harvesterMode = this.dest === 'field' ? 'harvest' : 'parked';
          this.field.harvesting = this.dest === 'field';
          this.dust(40);
          this.setState(this.dest === 'field' ? 'climbAway' : 'home');
        }
        break;

      case 'climbAway':
      case 'standby': {
        // Reel in, then hold station on a slow circle near the harvester.
        this.cable = Math.max(MIN_CABLE, this.cable - dt * 9);
        if (this.carrierState === 'standby') this.standbyAngle += dt * 0.04;
        const sp = v3.set(this.hvPos.x + Math.sin(this.standbyAngle) * 420, 0, this.hvPos.z + Math.cos(this.standbyAngle) * 420);
        sp.y = Math.max(ground(sp.x, sp.z), g) + 260;
        steer(this.carPos, this.carVel, sp, this.carrierState === 'standby' ? 12 : 30, 4, dt);
        if (Math.hypot(this.carVel.x, this.carVel.z) > 2) this.carrierYaw = angleLerp(this.carrierYaw, Math.atan2(this.carVel.x, this.carVel.z), Math.min(1, dt * 0.4));
        if (this.carrierState === 'climbAway' && this.stateTime > 12) this.setState('standby');
        const done = this.harvestTime > HARVEST_TIME || this.field.amount < 0.04;
        if (done || threatNear) {
          this.urgent = !!threatNear;
          this.field.harvesting = false;
          this.harvesterMode = 'ground';
          this.setState('fetch');
        }
        break;
      }

      case 'fetch': {
        // Hover over the harvester, lined up with it, cables slack.
        const y = this.hvPos.y + HARVESTER_TOP + CARRIER_FRAME + 45;
        const d = steer(this.carPos, this.carVel, v3.set(this.hvPos.x, y, this.hvPos.z), 60 * k, 8 * k, dt);
        this.carrierYaw = angleLerp(this.carrierYaw, this.hvYaw, Math.min(1, dt * (d < 120 ? 1.5 : 0.5)));
        if (d < 3 && Math.abs(Math.sin(this.carrierYaw - this.hvYaw)) < 0.02) { this.carrierYaw = this.hvYaw; this.setState('cablesDown'); }
        break;
      }

      case 'cablesDown': {
        this.carVel.multiplyScalar(Math.exp(-dt * 4));
        const need = this.carPos.y - CARRIER_FRAME - (this.hvPos.y + HARVESTER_TOP);
        this.cable = Math.min(need, this.cable + dt * 14 * k);
        if (this.cable >= need - 0.05) this.setState('grab');
        break;
      }

      case 'grab':
        this.armsOpen = Math.max(0, this.armsOpen - dt / (1.2 / k));
        if (this.armsOpen <= 0) {
          if ((this.sink || 0) > 0.6) {
            // Sunk past its tracks in a pit: the sand won't let go. The carrier gives up.
            this.armsOpen = 1; this.dest = 'home'; this.field.claimed = null; this.setState('ascend');
            const P = this.world.player;
            if (P && P.worm && Math.hypot(P.worm.head.x - this.hvPos.x, P.worm.head.z - this.hvPos.z) < 1500) P.say('The carrier can\'t pull the harvester free of the sand! It flies off without it.', 4);
            break;
          }
          this.attached = true; this.harvesterMode = 'carried'; this.setState('hoist'); this.dust(30);
        }
        break;

      case 'hoist':
        // Winch the harvester up tight while climbing.
        this.cable = Math.max(MIN_CABLE, this.cable - dt * 9 * k);
        steer(this.carPos, this.carVel, v3.set(this.carPos.x, CRUISE_Y, this.carPos.z), 12 * k, 3 * k, dt);
        if (this.cable <= MIN_CABLE) { this.dest = 'home'; this.field.claimed = null; this.setState('ascend'); }
        break;

      case 'home':
        // Harvester delivered: carrier settles low over its pad, convoy winds down.
        this.cable = Math.max(MIN_CABLE, this.cable - dt * 9);
        steer(this.carPos, this.carVel, v3.set(this.pad.x, this.pad.y + HARVESTER_TOP + 60, this.pad.z), 15, 3, dt);
        this.finished = true;
        this.doneTimer += dt;
        break;
    }

    // ---- carrier pose
    const car = this.car;
    car.group.position.copy(this.carPos);
    const tilt = THREE.MathUtils.clamp(this.carVel.length() / 300, 0, 0.12);
    car.group.rotation.set(tilt * 0.6, this.carrierYaw, 0);
    for (const a of car.arms) a.pivot.rotation.z = a.side * this.armsOpen * 0.85;
    for (const c of car.cables) { c.scale.y = this.cable; c.visible = this.cable > 0.5; }

    // ---- harvester pose
    const hv = this.hv;
    if (this.lost) {
      // Broken up and swallowed: the wreckage is handled by world.debris.
    } else if (this.attached) {
      // Hanging under the carrier, swinging a little.
      this.hvYaw = this.carrierYaw;
      this.hvPos.copy(this.carPos);
      this.hvPos.y -= HANG(this.cable);
      hv.group.position.copy(this.hvPos);
      hv.group.rotation.set(Math.sin(t * 0.7 + this.id) * 0.015, this.hvYaw, Math.sin(t * 0.9) * 0.012);
      hv.group.rotation.x += car.group.rotation.x;
    } else {
      if (this.harvesterMode === 'harvest') this.harvest(dt, t);
      const c = Math.cos(this.hvYaw), s = Math.sin(this.hvYaw);
      const front = ground(this.hvPos.x + s * 45, this.hvPos.z + c * 45), back = ground(this.hvPos.x - s * 45, this.hvPos.z - c * 45);
      const right = ground(this.hvPos.x + c * 25, this.hvPos.z - s * 25), left = ground(this.hvPos.x - c * 25, this.hvPos.z + s * 25);
      this.hvPos.y = nearPad ? this.pad.y : footprintGround(this.hvPos.x, this.hvPos.z, this.hvYaw) - 2;
      // Sinking into a pit (pits.js): down into the sand, tipping toward the middle.
      const sink = this.sink || 0;
      if (sink > 0) {
        this.hvPos.y -= sink * (HARVESTER_TOP + 10);
        if (Math.random() < dt * 20 * sink) this.dust(1);
      }
      hv.group.position.copy(this.hvPos);
      // Vibration while working, a hard shudder when something is attacking it.
      const buzz = (this.harvesterMode === 'harvest' ? 0.12 : 0) + this.shake + this.jolt;
      hv.group.position.x += (Math.random() - 0.5) * buzz;
      hv.group.position.y += (Math.random() - 0.5) * buzz;
      hv.group.rotation.set(Math.atan2(back - front, 90), this.hvYaw, Math.atan2(right - left, 50));
      if (sink > 0 && this.sinkPit) {
        // Lean toward the middle of the pit as it goes down.
        const p = this.sinkPit, a = Math.atan2(p.x - this.hvPos.x, p.z - this.hvPos.z) - this.hvYaw, lean = sink * 0.35;
        hv.group.rotation.x += Math.cos(a) * lean; hv.group.rotation.z -= Math.sin(a) * lean;
      }
    }
    hv.radar.rotation.y += dt * 1.6;
    this.jolt = Math.max(0, this.jolt - dt * 3);
    // Damaged: it smokes, more the worse it is.
    if (!this.lost && this.hvHp < 70 && Math.random() < dt * (1 + (70 - this.hvHp) / 10)) {
      const s = Math.sin(this.hvYaw), c = Math.cos(this.hvYaw), along = rnd(-40, 40), across = rnd(-20, 20);
      this.world.dust.emit(this.hvPos.x + s * along + c * across, this.hvPos.y + 40, this.hvPos.z + c * along - s * across, rnd(-1, 1), rnd(4, 8), rnd(-1, 1), rnd(6, 10), 6, 35, 0.5, smoke, 0.5, 2);
    }
    this.shake = Math.max(0, this.shake - dt * 2);
    if (this.nearThreat && this.nearThreat.alive && this.threatDist < 90 && !this.attached) this.shake = 1.2;
    this.nearThreat = null;

    for (const th of this.thopters) th.update(dt, t);
  }

  harvest(dt, t) {
    const f = this.field, hv = this.hv;
    this.harvestTime += dt;
    f.amount = Math.max(0, f.amount - dt / 170);

    // Crawl forward through the field, turning to stay inside it.
    const toC = Math.atan2(f.x - this.hvPos.x, f.z - this.hvPos.z);
    const dc = Math.hypot(f.x - this.hvPos.x, f.z - this.hvPos.z);
    const want = dc > f.r * 0.5 ? toC : this.hvYaw + Math.sin(t * 0.05 + this.id) * 0.5;
    this.hvYaw = angleLerp(this.hvYaw, want, Math.min(1, dt * 0.06));
    const speed = 3.2;
    this.hvPos.x += Math.sin(this.hvYaw) * speed * dt;
    this.hvPos.z += Math.cos(this.hvYaw) * speed * dt;
    hv.treadTex.offset.x -= speed * dt / 6;
    hv.drum.rotation.x += dt * 4;

    // Exhaust plumes from the stacks, spice spray at the intake, track dust.
    const P = this.world.dust;
    if (Math.random() < dt * 22) for (const st of hv.stacks) {
      const p = hv.group.localToWorld(v1.copy(st));
      P.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 4 + 6, 16 + Math.random() * 8, (Math.random() - 0.5) * 4 + 3, 7, 14, 70, 0.32, dust, 0.35, 1.5);
    }
    if (Math.random() < dt * 14) {
      const p = hv.group.localToWorld(v1.copy(hv.intake));
      p.x += (Math.random() - 0.5) * 50;
      P.emit(p.x, p.y + 2, p.z, (Math.random() - 0.5) * 10, 6 + Math.random() * 6, (Math.random() - 0.5) * 10, 4, 10, 40, 0.4, spiceDust, 0.6);
    }
    if (Math.random() < dt * 8) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const p = hv.group.localToWorld(v1.set(side * 30, 2, -50));
      P.emit(p.x, p.y, p.z, 0, 4, 0, 4, 8, 30, 0.3, dust, 0.8);
    }
  }

  dust(n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      this.world.dust.emit(this.hvPos.x + Math.cos(a) * 40, this.hvPos.y + 3, this.hvPos.z + Math.sin(a) * 50,
        Math.cos(a) * 30, 5 + Math.random() * 5, Math.sin(a) * 30, 4, 15, 50, 0.35, dust, 1);
    }
  }

  get done() {
    return this.finished && this.doneTimer > 20 && this.thopters.every((t) => t.mode === 'landed');
  }
}

// ---------------------------------------------------------------- backup
// Ornithopters a patrol radioed for (patrols.js): they come in from the
// stronghold's side about 30 s after the call, hold a ring round you and
// shoot while you're at the surface, and go home once they've lost you for
// a while (or after a minute and a half on station).
// Ornithopter reads its convoy's threat, harvesterMode, finished and
// car.group.position (the formation centre): a Flight provides them.
const BACKUP_DELAY = 17, BACKUP_FROM = 1500, BACKUP_HERE = 350;   // spawned 17 s after the call, 1.5 km out: within 350 m ~30 s after it
class Flight {
  constructor(world, n) {
    this.world = world; this.n = n; this.delay = BACKUP_DELAY; this.t = 0;
    this.thopters = []; this.threat = null; this.harvesterMode = 'none'; this.finished = false; this.carrierState = 'backup';
    this.car = { group: { position: new THREE.Vector3() } };
    this.lostT = 0; this.arrived = false; this.done = false;
  }
  get eta() {
    // No countdown once they've arrived, or turned for home without reaching you.
    if (this.arrived || this.finished) return null;
    if (this.delay > 0) return this.delay + (BACKUP_FROM - BACKUP_HERE) / THOPTER_SPEED;
    const P = this.world.player, h = P.worm ? P.worm.head : P;
    return Math.max(0, Math.min(...this.thopters.map((o) => Math.hypot(o.pos.x - h.x, o.pos.z - h.z))) - BACKUP_HERE) / THOPTER_SPEED;
  }
  spawn() {
    const P = this.world.player, h = P.worm ? P.worm.head : P;
    const pad = THOPTER_PADS[0], a = Math.atan2(pad.x - h.x, pad.z - h.z);   // from the stronghold's side
    for (let i = 0; i < this.n; i++) {
      const o = new Ornithopter(this.world, this, i, this.n);
      const b = a + (i - (this.n - 1) / 2) * 0.12;
      o.pos.set(h.x + Math.sin(b) * BACKUP_FROM, 0, h.z + Math.cos(b) * BACKUP_FROM);
      o.pos.y = ground(o.pos.x, o.pos.z) + 140;
      o.vel.set(-Math.sin(b), 0, -Math.cos(b)).multiplyScalar(THOPTER_SPEED * 0.8);
      o.yaw = Math.atan2(o.vel.x, o.vel.z);
      o.mode = 'fly'; o.gear = 0; o.m.setGear(0); o.flapRate = 1;
      this.thopters.push(o);
    }
    this.car.group.position.set(h.x, ground(h.x, h.z), h.z);
  }
  update(dt, t) {
    const P = this.world.player;
    if (this.delay > 0) { if ((this.delay -= dt) <= 0) this.spawn(); return; }
    this.t += dt;
    const h = P.worm ? P.worm.head : null;
    const seen = !!(h && P.alive && !this.finished);
    this.threat = seen ? P : null;
    if (seen) { this.lostT = 0; this.car.group.position.set(h.x, ground(h.x, h.z), h.z); } else this.lostT += dt;
    if (!this.arrived && h && this.thopters.some((o) => Math.hypot(o.pos.x - h.x, o.pos.z - h.z) < BACKUP_HERE)) {
      this.arrived = true;
      P.say(`${this.n} ornithopters have arrived! Their guns hurt even a big worm. Dive (Z) to hide.`, 4);
    }
    if (!this.finished && (this.lostT > 12 || this.t > 105 || P.stage !== 'worm')) { this.finished = true; this.threat = null; }
    for (const o of this.thopters) o.update(dt, t);
    if (this.finished) {
      // Gone home: taken away once well out of sight, or landed.
      const far = (o) => !h || o.mode === 'landed' || Math.hypot(o.pos.x - h.x, o.pos.z - h.z) > 3500;
      if (this.thopters.every(far)) this.done = true;
    }
  }
  dispose() { for (const o of this.thopters) o.dispose(); }
}

// ---------------------------------------------------------------- manager
export class ConvoyManager {
  constructor(world, maxConvoys = 12) {   // was 3: the bigger base has 17 carrier pads
    this.world = world;
    this.max = maxConvoys;
    this.list = [];
    this.flights = [];
    this.netAir = new Map(); this.flightN = 0;   // other players' backup flights (share.js)
    this.timer = 1;
    world.convoyCounter = 0;
    world.thopterPadCursor = 0;
  }

  spawn(to = null) {   // (to: a field to go for, such as a spice bloom)
    const pad = CARRIER_PADS.find((p) => !p.busy);
    if (!pad) return null;
    const field = to || this.world.fields.nearestFree(pad.x, pad.z);
    if (!field) return null;
    const n = 2 + Math.floor(Math.random() * 7);   // 2–8 escorts
    const c = new Convoy(this.world, pad, field, n);
    this.list.push(c);
    return c;
  }

  // ---- multiplayer (share.js)
  // The convoys within range of (x, z), for a friend's game.
  netList(x, z, range) {
    const near = (p) => Math.hypot(p.x - x, p.z - z) < range;
    return this.list.filter((c) => !c.net && (range === Infinity || near(c.carPos) || near(c.hvPos))).map((c) => c.netState());
  }
  // The host's convoys: drawn here. ids: all it has.
  netSee(list, ids) {
    for (const e of list.slice(0, 40)) {
      if (!e || !Array.isArray(e.c) || !Array.isArray(e.h) || e.c.length < 6 || e.h.length < 4 || ![...e.c, ...e.h].every(Number.isFinite)) continue;
      let c = this.list.find((q) => q.net && q.id === e.i);
      if (!c) {
        const pad = CARRIER_PADS[e.p], field = this.world.fields.list.find((f) => f.id === e.f);
        if (!pad || !field || !ids.includes(e.i)) continue;
        c = new Convoy(this.world, pad, field, Array.isArray(e.o) ? Math.min(8, e.o.length) : 0);
        c.id = e.i; this.list.push(c);
      }
      c.netHear(e);
    }
    for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].net && !ids.includes(this.list[i].id)) { this.list[i].dispose(); this.list.splice(i, 1); }
  }
  // Backup flights: each is flown by the game of the player they came for.
  netFlightList(x, z, range) {
    const out = [];
    for (const f of this.flights) f.thopters.forEach((o, i) => { if (Math.hypot(o.pos.x - x, o.pos.z - z) < range) out.push([(f.uid || (f.uid = ++this.flightN)) * 10 + i, f.threat ? 1 : 0, o.netState()]); });
    return out;
  }
  netFlights(id, list) {
    let F = this.netAir.get(id);
    if (!F) { if (!list.length) return; F = new Map(); this.netAir.set(id, F); }
    const seen = new Set();
    for (const e of list.slice(0, 24)) {
      if (!Array.isArray(e) || !Array.isArray(e[2]) || !e[2].slice(0, 4).every(Number.isFinite)) continue;
      seen.add(e[0]);
      let o = F.get(e[0]);
      if (!o) {
        o = new Ornithopter(this.world, { threat: null, harvesterMode: 'none', finished: false, carrierState: 'backup', car: { group: { position: new THREE.Vector3() } } }, 0, 1);
        F.set(e[0], o);
      }
      o.netHear(e[2]);
      const T = e[1] && this.world.share ? this.world.share.target(id) : null;
      o.convoy.threat = T && T.alive ? T : null;
    }
    for (const [k, o] of F) if (!seen.has(k)) { o.dispose(); F.delete(k); }
    if (!F.size) this.netAir.delete(id);
  }
  // Start afresh: the host's desert takes over from yours, or yours comes back.
  netReset() { for (const c of this.list) c.dispose(); this.list = []; this.timer = 1; }

  // A patrol radioed for help: n ornithopters, about 30 s away.
  callBackup(n) { this.flights.push(new Flight(this.world, n)); }
  // Seconds until the next called-in flight arrives (null if none is coming).
  backupETA() { let e = null; for (const f of this.flights) { const v = f.eta; if (v !== null && (e === null || v < e)) e = v; } return e; }

  update(dt, t) {
    for (const f of this.flights) f.update(dt, t);
    for (let i = this.flights.length - 1; i >= 0; i--) if (this.flights[i].done) { this.flights[i].dispose(); this.flights.splice(i, 1); }
    for (const F of this.netAir.values()) for (const o of F.values()) o.update(dt, t);
    const guest = !!(this.world.share && this.world.share.guest);   // (the host sends the convoys out)
    if (!guest) this.timer -= dt;
    if (!guest && this.timer <= 0) {
      this.timer = this.list.length < 3 ? 25 : 40;
      if (this.list.length < this.max) this.spawn();
    }
    const P = this.world.player;
    for (const c of this.list) { c.update(dt, t); if (P) c.playerHits(P, dt); }
    for (let i = this.list.length - 1; i >= 0; i--) {
      if (this.list[i].done) { this.list[i].dispose(); this.list.splice(i, 1); }
    }
  }
}
