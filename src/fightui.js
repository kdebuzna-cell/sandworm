// Where the attack comes from (user, 2026-12-25): an arrow on a ring round your
// worm. Faint orange points at the rival you're fighting, bright and pulsing
// when a lunge is coming; red flashes toward whatever has just hit you.
const el = (color) => {
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;left:50%;top:50%;width:0;height:0;pointer-events:none;z-index:4;opacity:0';
  d.innerHTML = `<svg width="64" height="40" viewBox="0 0 64 40" style="position:absolute;left:-32px;top:calc(-1 * min(26vh, 230px));filter:drop-shadow(0 1px 3px rgba(0,0,0,.6))"><path d="M32 3 L60 35 L32 25 L4 35 Z" fill="${color}" stroke="#2a0d00" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
  document.body.appendChild(d);
  return d;
};
export class FightUI {
  constructor(world, player) { this.world = world; this.player = player; this.rival = el('#ff9a2f'); this.hit = el('#ff3524'); }
  point(d, x, z, rig, op, size = 1) {
    // The camera looks along rig.yaw + π; headings grow to the left on screen.
    const rel = Math.atan2(x - this.player.x, z - this.player.z) - (rig.yaw + Math.PI);
    d.style.opacity = op.toFixed(2);
    d.style.transform = `rotate(${(-rel * 180 / Math.PI).toFixed(1)}deg) scale(${size.toFixed(2)})`;
  }
  update(dt, rig, playing) {
    const P = this.player, on = playing && P.stage === 'worm' && P.worm && !P.dead && !P.gulped;
    const r = on && this.world.rivals.engaged;
    const hitNow = P.hitFrom && P.hitFrom.t > 0;   // (one arrow at a time)
    if (r && !hitNow && !r.removed && ['challenge', 'fight', 'chase'].includes(r.state)) {
      const danger = r.phase === 'windup' || r.phase === 'lunge';
      this.point(this.rival, r.head.x, r.head.z, rig, danger ? 0.8 + 0.2 * Math.sin(performance.now() / 60) : 0.35, danger ? 1.15 : 0.85);
    } else this.rival.style.opacity = '0';
    const h = P.hitFrom;
    if (h) h.t -= dt;
    if (on && h && h.t > 0) this.point(this.hit, h.x, h.z, rig, Math.min(1, h.t / 0.5), 1 + 0.25 * Math.max(0, h.t - 0.8));
    else this.hit.style.opacity = '0';
  }
}
