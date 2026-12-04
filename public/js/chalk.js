/**
 * Chalk dust drifting through the spotlight, plus bursts during the transition.
 * Canvas 2D, capped device pixel ratio, paused when off-screen or the tab is hidden.
 * Does nothing at all when reduced motion is requested.
 */
export class Chalk {
  constructor(canvas, { reduced = false } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.reduced = reduced;
    this.particles = [];
    this.running = false;
    this.visible = true;
    this.last = 0;
    this.w = 0;
    this.h = 0;
    this.frame = this.frame.bind(this);

    if (!this.ctx || reduced) return;

    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.io = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      this.toggle();
    });
    this.io.observe(canvas);
    document.addEventListener('visibilitychange', () => this.toggle());

    for (let i = 0; i < 46; i++) this.particles.push(this.mote(true));
    this.toggle();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    this.w = rect.width;
    this.h = rect.height;
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** A slow mote inside the spotlight cone (right-of-centre, where the subject is). */
  mote(scatter = false) {
    const cx = this.w * 0.66;
    return {
      kind: 'mote',
      x: cx + (Math.random() - 0.5) * this.w * 0.5,
      y: scatter ? Math.random() * this.h : this.h * (0.75 + Math.random() * 0.3),
      vx: (Math.random() - 0.5) * 6,
      vy: -(4 + Math.random() * 12),
      r: 0.5 + Math.random() * 1.6,
      a: 0.08 + Math.random() * 0.3,
      z: 0,
      vz: 0,
      life: Infinity,
    };
  }

  /**
   * 'floor'  : a low puff as the bar leaves the ground
   * 'camera' : chalk flying past the lens as the subject drives forward
   */
  burst(type = 'camera') {
    if (this.reduced || !this.ctx) return;
    const count = type === 'camera' ? 200 : 70;
    const ox = this.w * 0.68;
    const oy = type === 'camera' ? this.h * 0.52 : this.h * 0.92;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const camera = type === 'camera';
      const speed = camera ? 220 + Math.random() * 620 : 60 + Math.random() * 220;
      const spread = camera ? Math.random() * Math.min(this.w, this.h) * 0.35 : Math.random() * this.w * 0.18;
      this.particles.push({
        kind: 'burst',
        x: ox + Math.cos(angle) * spread,
        y: oy + Math.sin(angle) * spread * (camera ? 0.7 : 0.15),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed * (camera ? 0.75 : 0.25) - (camera ? 0 : 50),
        r: camera ? 0.8 + Math.random() * 2.8 : 0.5 + Math.random() * 1.6,
        a: 0.2 + Math.random() * 0.5,
        z: 0,
        vz: camera ? 1 + Math.random() * 3 : 0.1,
        life: camera ? 0.7 + Math.random() * 0.7 : 0.8 + Math.random() * 0.8,
      });
    }
    this.toggle();
  }

  toggle() {
    const shouldRun = this.visible && !document.hidden && !this.reduced;
    if (shouldRun && !this.running) {
      this.running = true;
      this.last = performance.now();
      requestAnimationFrame(this.frame);
    } else if (!shouldRun) {
      this.running = false;
    }
  }

  frame(now) {
    if (!this.running) return;
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    const { ctx } = this;
    ctx.clearRect(0, 0, this.w, this.h);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.z += p.vz * dt;
      const depth = 1 + p.z;
      p.x += p.vx * dt * depth;
      p.y += p.vy * dt * depth;

      if (p.kind === 'mote') {
        p.vx += (Math.random() - 0.5) * 4 * dt;
        if (p.y < -10 || p.x < -10 || p.x > this.w + 10) this.particles[i] = this.mote();
      } else {
        p.life -= dt;
        p.vy += 30 * dt; // a little gravity
        if (p.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
      }

      const alpha = p.kind === 'mote' ? p.a : p.a * Math.min(1, p.life / 0.5);
      ctx.beginPath();
      ctx.fillStyle = `rgba(245, 245, 240, ${alpha.toFixed(3)})`;
      ctx.arc(p.x, p.y, p.r * depth, 0, Math.PI * 2);
      ctx.fill();
    }
    requestAnimationFrame(this.frame);
  }
}
