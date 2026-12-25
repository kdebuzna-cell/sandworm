// Multiplayer: play in the same desert as your friends.
//
// One player hosts a room and gets a short code; friends join with it. The
// browsers talk to each other directly (WebRTC, through the free PeerJS
// matchmaking service, which only introduces them). The host relays: each
// player sends the host where their worm is ten times a second, and the host
// sends everyone the whole list. Everyone draws the others' worms, with a
// name tag, and shows them on the map.
//
// The wild worms (giants too) live in the host's game: the host keeps them
// living round every player and sends each guest the ones near them five
// times a second; the guest draws those instead of making its own. (Each
// player's own mate and young stay in their own game. For now guests can't
// fight, eat or court the host's worms, and harvesters aren't shared yet.)
// Two players of opposite sexes can court each other: both dance (K) close
// together and they mate, as with a wild worm (see Mating.playerPair).
// Everyone gets what one player gets alone: the same number of wild worms
// round them, and their own set of giants out in the desert.
import * as THREE from 'three';
import { SmallWorm, bodyLength, paintScars } from './player.js';
import { groundAt } from './ecology.js';
import { geneTint } from './genes.js';

const PEER_LIB = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
const PREFIX = 'sndwrm-v1-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SEND_EVERY = 0.1;     // seconds between updates
const MAX_PLAYERS = 8;
const STALE = 12;           // seconds without news before a player is dropped
const WILD_EVERY = 0.2;     // host: seconds between wild-worm updates to each guest
const WILD_RANGE = 3200;    // host: how far round a guest it sends wild worms

const r2 = (v) => Math.round(v * 100) / 100;
export const cleanName = (s) => String(s || '').replace(/[^\p{L}\p{N} _\-]/gu, '').trim().slice(0, 14) || 'Worm';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

let libPromise = null;
function loadPeer() {
  if (!libPromise) libPromise = new Promise((resolve, reject) => {
    const have = () => window.Peer || (window.peerjs && window.peerjs.Peer);
    if (have()) return resolve(have());
    const s = document.createElement('script');
    s.src = PEER_LIB; s.async = true;
    s.onload = () => (have() ? resolve(have()) : reject(new Error('no Peer')));
    s.onerror = () => { libPromise = null; reject(new Error('Could not load the multiplayer library (are you online?)')); };
    document.head.appendChild(s);
  });
  return libPromise;
}

// Another player's worm as you see it.
class Avatar {
  constructor(net, id) {
    this.net = net; this.id = id; this.name = 'Worm'; this.s = null;
    this.worm = null; this.marker = null; this.label = null; this.labelName = '';
    this.vel = new THREE.Vector3(); this.target = new THREE.Vector3(); this.recvT = 0; this.yaw = 0;
    this.scarKey = '';
  }
  get scene() { return this.net.world.scene; }
  // A fresh state from the network.
  receive(s, name, now) {
    this.name = name;
    if (this.s && s.h && this.s.h) {
      const dt = Math.max(0.05, now - this.recvT);
      this.vel.set((s.h[0] - this.s.h[0]) / dt, (s.h[1] - this.s.h[1]) / dt, (s.h[2] - this.s.h[2]) / dt);
      if (this.vel.length() > 400) this.vel.set(0, 0, 0);   // a jump (respawn): don't fly
    }
    this.s = s; this.recvT = now;
    if (s.h) this.target.set(s.h[0], s.h[1], s.h[2]); else this.target.set(s.x, s.y, s.z);
  }
  update(dt, now) {
    const s = this.s; if (!s) return;
    const isWorm = s.st === 'worm' && s.L > 0;
    // Dead (on their death screen): nothing to draw until they carry on as one of their young.
    if (s.st === 'dead') { if (this.worm) { this.worm.dispose(); this.worm = null; } if (this.marker) this.marker.visible = false; if (this.label) this.label.visible = false; return; }
    if (this.label) this.label.visible = true;
    // Where it should be now: the last position, carried on a little at its speed.
    const ahead = Math.min(0.3, now - this.recvT);
    const want = this.target.clone().addScaledVector(this.vel, ahead);
    if (isWorm) {
      // A jump (respawn, teleport): a fresh body there, not one stretched across the gap.
      if (this.worm && this.worm.head.distanceTo(want) > Math.max(60, this.worm.len)) { this.worm.dispose(); this.worm = null; }
      const gk = s.gn ? JSON.stringify(s.gn) : '';
      if (!this.worm || Math.abs(this.worm.L - s.L) > 1e-3 || gk !== this.geneKey) this.build(s, want);
      const w = this.worm;
      w.head.lerp(want, 1 - Math.exp(-12 * dt));
      this.yaw += angDiff(s.yaw, this.yaw) * Math.min(1, dt * 10);
      w.advance();
      w.pose = s.ps || null; w.pose2 = s.ps2 || null;
      w.updateMesh(this.yaw, !!s.dp, s.o || 0, dt, s.rr || 0);
      if (w.berm) { if (w.pose) w.berm.mesh.visible = false; else w.berm.update(w, !s.dp, dt); }
      const key = JSON.stringify(s.sc || []);
      if (key !== this.scarKey) { this.scarKey = key; this.scars = (s.sc || []).map((a) => ({ u: a[0], ang: a[1], size: a[2], type: a[3], age: a[4], seed: a[5] })); paintScars(this); }
      if (this.marker) this.marker.visible = false;
    } else {
      if (this.worm) { this.worm.dispose(); this.worm = null; }
      if (!this.marker) {
        this.marker = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff0a0, transparent: true, opacity: 0.85, depthWrite: false }));
        this.scene.add(this.marker);
      }
      this.marker.visible = true;
      this.marker.position.lerp(want, 1 - Math.exp(-12 * dt));
      this.marker.scale.setScalar(s.st === 'plankton' || s.st === 'morph' ? 0.15 : 0.6);
    }
    this.updateLabel(isWorm);
  }
  build(s, at) {
    const old = this.worm;
    const L = s.L, g = groundAt(at.x, at.z);
    this.yaw = s.yaw;
    this.worm = new SmallWorm(this.scene, L, at.x, old ? old.head.y : Math.min(at.y, g - L / 18 * 0.3), at.z, s.yaw,
      old ? (d) => old.samplePath(d, new THREE.Vector3()) : null, this.tintOf(s));
    if (old) old.dispose();
    this.scarKey = '';   // paint the scars onto the new body
  }
  // Their own shade and mutation (sent as s.gn), checked: it's from another browser.
  tintOf(s) {
    const g = s.gn;
    this.geneKey = g ? JSON.stringify(g) : '';
    if (!g || !Array.isArray(g.t) || g.t.length !== 3 || !g.t.every((v) => Number.isFinite(v) && v > 0.5 && v < 1.6)) return null;
    return geneTint({ tone: g.t, mut: ['black', 'rust', 'albino', 'camo'].includes(g.m) ? g.m : null, traits: [] });
  }
  updateLabel(isWorm) {
    const text = this.name + (this.s && this.s.st === 'worm' ? `  ${bodyLength(this.s.L)} m` : '') + (this.s && this.s.pz ? '  (paused)' : '');
    if (!this.label || this.labelName !== text) {
      if (this.label) { this.scene.remove(this.label); this.label.material.map.dispose(); this.label.material.dispose(); }
      const c = document.createElement('canvas'), g = c.getContext('2d');
      g.font = 'bold 30px system-ui, sans-serif';
      const w = Math.ceil(g.measureText(text).width) + 28; c.width = w; c.height = 46;
      g.font = 'bold 30px system-ui, sans-serif';
      g.fillStyle = 'rgba(30, 16, 8, 0.72)'; g.beginPath(); g.roundRect(0, 0, w, 46, 12); g.fill();
      g.fillStyle = this.s && this.s.sex === 'F' ? '#ffb3d9' : '#b3d1ff'; g.textBaseline = 'middle'; g.fillText(text, 14, 24);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      this.label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, sizeAttenuation: false, transparent: true }));
      this.label.renderOrder = 999;
      const h = 0.045; this.label.scale.set(h * w / 46, h, 1);
      this.label.center.set(0.5, 0);
      this.labelName = text; this.scene.add(this.label);
    }
    const p = isWorm ? this.worm.head : this.marker.position;
    this.label.position.set(p.x, Math.max(p.y, groundAt(p.x, p.z)) + (isWorm ? this.worm.R * 2.5 + 1 : 0.5), p.z);
  }
  get pos() { return this.worm ? this.worm.head : this.marker ? this.marker.position : this.target; }
  dispose() {
    if (this.worm) this.worm.dispose();
    if (this.marker) { this.scene.remove(this.marker); this.marker.geometry.dispose(); this.marker.material.dispose(); }
    if (this.label) { this.scene.remove(this.label); this.label.material.map.dispose(); this.label.material.dispose(); }
    this.worm = this.marker = this.label = null;
  }
}

export class Net {
  constructor(world, player) {
    this.world = world; this.player = player;
    this.mode = null;          // null, 'host' or 'guest'
    this.code = ''; this.name = cleanName(localStorage.getItem('sandworm-name') || '');
    this.peer = null; this.conns = new Map();   // host: guest id -> connection
    this.hostConn = null;                        // guest: the connection to the host
    this.players = new Map();                    // host: id -> { name, s, t }
    this.avatars = new Map();                    // id -> Avatar (everyone but you)
    this.sendT = 0; this.wildT = 0; this.status = ''; this.onChange = null;
    // If this tab stops drawing frames (it's in the background), keep the
    // messages flowing anyway, so a host in another tab doesn't freeze everyone.
    this.lastFrame = 0;
    setInterval(() => { if (this.mode && performance.now() - this.lastFrame > 400) this.update(0.25, true); }, 250);
  }
  get online() { return !!this.mode; }
  get count() { return this.avatars.size + 1; }
  setName(n) { this.name = cleanName(n); try { localStorage.setItem('sandworm-name', this.name); } catch (e) { /* private mode */ } }
  changed(status) { if (status !== undefined) this.status = status; if (this.onChange) this.onChange(); }

  async host(name) {
    this.leave(); this.setName(name);
    this.changed('Opening a room…');
    const Peer = await loadPeer();
    for (let attempt = 0; attempt < 4; attempt++) {
      const code = Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
      const ok = await new Promise((resolve) => {
        const peer = new Peer(PREFIX + code.toLowerCase());
        peer.on('open', () => { this.peer = peer; resolve(true); });
        peer.on('error', (e) => { if (!this.peer) { peer.destroy(); resolve(e.type === 'unavailable-id' ? false : e); } else this.peerError(e); });
      });
      if (ok === true) {
        this.mode = 'host'; this.code = code;
        this.peer.on('connection', (c) => this.acceptGuest(c));
        this.peer.on('disconnected', () => { if (this.peer && !this.peer.destroyed) this.peer.reconnect(); });
        this.changed(`Hosting room ${code}. Friends join with this code.`);
        return code;
      }
      if (ok !== false) { this.changed(`Couldn't open a room: ${ok.type || ok.message || ok}`); return null; }
    }
    this.changed('Couldn\'t open a room. Try again.'); return null;
  }

  async join(code, name) {
    this.leave(); this.setName(name);
    code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 5) { this.changed('Room codes have 5 letters and numbers.'); return false; }
    this.changed(`Joining room ${code}…`);
    const Peer = await loadPeer();
    return new Promise((resolve) => {
      const peer = new Peer(); this.peer = peer;
      let done = false;
      const fail = (why) => { if (done) return; done = true; this.leave(); this.changed(why); resolve(false); };
      const timer = setTimeout(() => fail(`No answer from room ${code}. Check the code, and that the host is still in the game.`), 15000);
      peer.on('error', (e) => {
        if (e.type === 'peer-unavailable') { clearTimeout(timer); fail(`There's no room ${code} right now. Check the code with the host.`); }
        else if (!done) { clearTimeout(timer); fail(`Couldn't connect: ${e.type || e.message}`); }
        else this.peerError(e);
      });
      peer.on('open', () => {
        const c = peer.connect(PREFIX + code.toLowerCase(), { serialization: 'json', reliable: true });
        c.on('open', () => {
          clearTimeout(timer); done = true;
          this.mode = 'guest'; this.code = code; this.hostConn = c;
          c.send({ t: 'hi', name: this.name });
          this.changed(`In room ${code}.`);
          resolve(true);
        });
        c.on('data', (m) => this.fromHost(m));
        c.on('close', () => { if (this.mode === 'guest') { this.leave(); this.changed('The host left: the shared desert has closed.'); this.player.say('The host left the game: you\'re on your own again.', 6); } });
      });
    });
  }

  leave() {
    for (const c of this.conns.values()) try { c.close(); } catch (e) { /* gone */ }
    this.conns.clear();
    if (this.hostConn) try { this.hostConn.close(); } catch (e) { /* gone */ }
    this.hostConn = null;
    if (this.peer) try { this.peer.destroy(); } catch (e) { /* gone */ }
    this.peer = null; this.mode = null; this.code = '';
    for (const a of this.avatars.values()) a.dispose();
    this.avatars.clear(); this.players.clear();
    const R = this.world.rivals;
    if (R) { R.exitRemote(); for (const id of R.seededFor) R.dropGiantsOf(id); R.others = null; R.seededFor.clear(); }
    this.changed('');
  }

  peerError(e) { console.warn('multiplayer:', e && e.type, e); }

  // ---- host side ----
  acceptGuest(c) {
    let opened = false;
    const onOpen = () => {
      if (opened) return; opened = true;
      if (this.conns.size + 1 >= MAX_PLAYERS) { c.send({ t: 'full' }); setTimeout(() => c.close(), 500); return; }
      this.conns.set(c.peer, c);
      c.send({ t: 'welcome', id: c.peer });
    };
    if (c.open) onOpen(); else c.on('open', onOpen);   // (it can be open already)
    c.on('data', (m) => {
      if (!m || typeof m !== 'object') return;
      if (!opened) onOpen();
      const known = this.players.get(c.peer), p = known || { name: 'Worm', s: null, t: performance.now() / 1000 };
      if (m.name) p.name = cleanName(m.name);
      if (m.t === 'st' && m.s && typeof m.s === 'object') { p.s = m.s; p.t = performance.now() / 1000; }
      if (m.t === 'to' && m.m && typeof m.m === 'object') {
        // A message from this guest for one player: for you, or passed on.
        if (m.to === 'host') this.fromPlayer(c.peer, m.m);
        else { const o = this.conns.get(m.to); if (o && o.open) o.send({ t: 'msg', from: c.peer, m: m.m }); }
      }
      this.players.set(c.peer, p);
      if (!known) { this.player.say(`${p.name} joined your desert.`, 4); this.changed(); }
    });
    c.on('close', () => this.dropGuest(c.peer));
    c.on('error', () => this.dropGuest(c.peer));
  }
  dropGuest(id) {
    if (!this.conns.has(id) && !this.players.has(id)) return;
    const p = this.players.get(id), c = this.conns.get(id);
    if (c) try { c.close(); } catch (e) { /* gone */ }
    this.conns.delete(id); this.players.delete(id);
    if (this.world.rivals) { this.world.rivals.seededFor.delete(id); this.world.rivals.dropGiantsOf(id); }
    const a = this.avatars.get(id); if (a) { a.dispose(); this.avatars.delete(id); }
    if (p) this.player.say(`${p.name} left your desert.`, 4);
    this.changed();
  }

  // ---- guest side ----
  fromHost(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'welcome') this.myId = m.id;
    else if (m.t === 'full') { this.leave(); this.changed(`That room is full (${MAX_PLAYERS} players).`); }
    else if (m.t === 'msg' && m.m && typeof m.m === 'object') this.fromPlayer(String(m.from), m.m);
    else if (m.t === 'wild' && Array.isArray(m.list) && this.world.rivals) { this.world.rivals.enterRemote(); this.world.rivals.remoteSee(m.list); }
    else if (m.t === 'all' && Array.isArray(m.list)) {
      const now = performance.now() / 1000, seen = new Set();
      for (const e of m.list) {
        if (!e || e.id === this.myId || e.id === (this.peer && this.peer.id) || !e.s) continue;
        seen.add(e.id); this.see(e.id, cleanName(e.name), e.s, now);
      }
      for (const [id, a] of this.avatars) if (!seen.has(id)) { a.dispose(); this.avatars.delete(id); }
    }
  }

  // A message for one other player (by id, as in avatars); the host passes guests' on.
  sendTo(id, m) {
    if (this.mode === 'host') { const c = this.conns.get(id); if (c && c.open) c.send({ t: 'msg', from: 'host', m }); }
    else if (this.mode === 'guest' && this.hostConn && this.hostConn.open) this.hostConn.send({ t: 'to', to: id, m });
  }
  fromPlayer(from, m) {
    if (!this.avatars.has(from)) return;   // only players you can see
    if (m.k === 'mate') { if (this.world.mating) this.world.mating.fromPlayer(from, m); }
    else if (['kids', 'claim', 'kidOK', 'kidNo'].includes(m.k)) { if (this.world.brood && this.world.brood.fromPlayer) this.world.brood.fromPlayer(from, m, this.avatars.get(from).name); }   // young shared by two player parents
    else if (['lands', 'siege', 'siegeEnd', 'siegeDone', 'landYours'].includes(m.k)) { if (this.world.lands && this.world.lands.fromPlayer) this.world.lands.fromPlayer(from, m); }   // the lands they hold (lands.js)
    else if (this.world.pvp) this.world.pvp.fromPlayer(from, m);
  }
  // Another player's worm, if they're a worm: { id, name, a, s, head, R, L, sex }.
  wormPlayers() {
    const out = [];
    for (const [id, a] of this.avatars) if (a.s && a.s.st === 'worm' && a.worm) out.push({ id, a, name: a.name, s: a.s, head: a.worm.head, R: a.worm.R, L: a.s.L, sex: a.s.sex });
    return out;
  }

  see(id, name, s, now) {
    if (!s || typeof s !== 'object' || !Number.isFinite(s.x) || !Number.isFinite(s.z)) return;
    let a = this.avatars.get(id);
    if (!a) { a = new Avatar(this, id); this.avatars.set(id, a); this.changed(); }
    a.receive(s, name, now);
  }

  // Your worm, as the others see it.
  myState() {
    const P = this.player, w = P.worm, isWorm = P.stage === 'worm' && w && !P.gulped && !P.dead;
    const s = { st: P.dead ? 'dead' : isWorm ? 'worm' : P.stage, sex: P.sex, lv: P.level || 0, x: r2(P.x), y: r2(P.y || 0), z: r2(P.z), yaw: r2(P.yaw || 0) };
    if (isWorm) {
      s.L = w.L; s.h = [r2(w.head.x), r2(w.head.y), r2(w.head.z)]; s.dp = P.deep ? 1 : 0;
      s.o = r2(P.netOpen || 0); s.rr = r2(P.netRear || 0);
      const flat = (o) => { const r = {}; for (const k in o) if (typeof o[k] === 'number' || typeof o[k] === 'string') r[k] = o[k]; return r; };
      if (w.pose && w.pose.amt > 0.001) s.ps = flat(w.pose);
      if (s.ps && w.pose2) s.ps2 = flat(w.pose2);
      s.hp = Math.max(0, Math.round(P.hp / P.maxHp * 100));
      if (P.paused) s.pz = 1;
      s.dn = P.dancing ? 1 : 0; s.mt = P.mating ? 1 : 0; s.gv = P.gravid ? 1 : 0;
      if (P.genes) s.gn = { t: (P.genes.tone || [1, 1, 1]).map(r2), m: P.genes.mut || null };   // your shade and mutation (genes.js)
      s.sc = (P.scars || []).map((c) => [r2(c.u), r2(c.ang), r2(c.size), c.type, r2(Math.min(600, c.age || 0)), r2(c.seed)]);
    }
    return s;
  }

  update(dt, fromTimer = false) {
    if (!fromTimer) this.lastFrame = performance.now();
    if (!this.mode) return;
    const now = performance.now() / 1000;
    this.sendT -= dt;
    if (this.sendT <= 0) {
      this.sendT = SEND_EVERY;
      const mine = this.myState();
      if (this.mode === 'guest' && this.hostConn && this.hostConn.open) this.hostConn.send({ t: 'st', name: this.name, s: mine });
      if (this.mode === 'host') {
        const list = [{ id: 'host', name: this.name, s: mine }];
        for (const [id, p] of this.players) {
          if (now - p.t > STALE) { this.dropGuest(id); continue; }
          if (p.s) { list.push({ id, name: p.name, s: p.s }); this.see(id, p.name, p.s, p.t); }
        }
        for (const c of this.conns.values()) if (c.open) c.send({ t: 'all', list });
      }
    }
    // Hosting: the wild worms live round your guests too, and each guest gets the ones near them.
    const R = this.world.rivals;
    if (this.mode === 'host' && R) {
      if (!R.others) R.others = () => this.guestWorms();
      this.wildT -= dt;
      if (this.wildT <= 0) {
        this.wildT = WILD_EVERY;
        for (const [id, c] of this.conns) {
          const p = this.players.get(id);
          if (!c.open || !p) continue;
          const s = p.s, sent = p.sent || (p.sent = new Map());
          const list = s && s.st === 'worm' && s.h ? R.wildNear(s.h[0], s.h[2], WILD_RANGE, sent) : [];
          // (Forget what they no longer see, so its colour and scars go again when it's back.)
          const ids = new Set(list.map((e) => e.i));
          for (const k of sent.keys()) if (!ids.has(k)) sent.delete(k);
          c.send({ t: 'wild', list });
        }
      }
    }
    for (const a of this.avatars.values()) a.update(dt, now);
  }

  // Hosting: your guests' worms (wild worms live round them too).
  guestWorms() {
    const out = [];
    for (const [id, p] of this.players) {
      const s = p.s;
      if (s && s.st === 'worm' && s.h && s.L > 0 && Number.isFinite(s.h[0]) && Number.isFinite(s.h[2])) out.push({ id, x: s.h[0], z: s.h[2], L: s.L });
    }
    return out;
  }

  // A line for the HUD: who's here, and where.
  hudLine(compass) {
    if (!this.mode) return '';
    const P = this.player, me = P.worm && P.stage === 'worm' ? P.worm.head : P;
    let s = `<b style="color:#ffe9a8">${this.mode === 'host' ? 'Hosting' : 'In'} room ${esc(this.code)}</b> · ${this.count} player${this.count > 1 ? 's' : ''}`;
    const list = [...this.avatars.values()].filter((a) => a.s).map((a) => {
      const p = a.pos, d = Math.hypot(p.x - me.x, p.z - me.z);
      return { a, d, text: `${esc(a.name)} ${a.s.sex === 'F' ? '<b style="color:#ff7fbf">F</b>' : '<b style="color:#6fa8ff">M</b>'} ${a.s.st === 'worm' ? bodyLength(a.s.L) + ' m' : a.s.st}${a.s.pz ? ' <span class="dim">(paused)</span>' : ''}, ${d >= 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m'} ${compass(p.x - me.x, p.z - me.z)}` };
    }).sort((x, y) => x.d - y.d).slice(0, 4);
    if (list.length) s += ': ' + list.map((e) => e.text).join(' · ');
    else s += ' <span class="dim">(waiting for friends: share the code)</span>';
    return s + '<br>';
  }

  // For the minimap.
  mapDots() { return [...this.avatars.values()].filter((a) => a.s).map((a) => ({ x: a.pos.x, z: a.pos.z, sex: a.s.sex, name: a.name })); }
}
