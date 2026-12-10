/**
 * Canvas renderer. The static playfield (walls, paint, labels, stars) is
 * baked into an offscreen canvas once per resize; every frame then draws that
 * bitmap plus the handful of things that actually move. That is what keeps it
 * at 60fps on a phone.
 */

import { TABLE_W, TABLE_H, BALL_R } from './physics.js';
import { DOME, DRAIN_Y, LANE_X, ORBIT_INNER_R } from './table.js';

const PIXEL = "'Press Start 2P', 'Courier New', monospace";
const MONO = "'Share Tech Mono', 'Courier New', monospace";

const COL = {
  rail: '#7d95c9',
  railDark: '#2b3a63',
  dome: '#5f7cb8',
  floor0: '#0b1030',
  floor1: '#050718',
  cyan: '#2ee6ff',
  pink: '#ff2e88',
  amber: '#ffc23a',
  green: '#8cff4a',
  violet: '#c56bff',
  orange: '#ff6a3d',
  // Chrome rails are drawn as three passes: a dropped shadow, the metal
  // body, then a specular line offset up-left. That reads as a tube rather
  // than a flat stroke, which is most of what makes a real table look real.
  metalDark: '#141c38',
  metalMid: '#64789f',
  metalLit: '#e4edff',
};

/** Deterministic pseudo-random so the starfield never shimmers. */
function rng(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.scale = 1;
    this.ox = 0;
    this.oy = 0;
    this.dpr = 1;
    this.bg = document.createElement('canvas');
    this.quality = 'high';
    this.table = null;
  }

  setTable(table) {
    this.table = table;
    this.bgDirty = true;
  }

  resize(cssW, cssH) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.dpr = dpr;
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    this.canvas.style.width = cssW + 'px';
    this.canvas.style.height = cssH + 'px';

    this.scale = Math.min(cssW / TABLE_W, cssH / TABLE_H);
    this.ox = (cssW - TABLE_W * this.scale) / 2;
    this.oy = (cssH - TABLE_H * this.scale) / 2;
    this.bgDirty = true;
  }

  /** Map table space to device pixels. */
  applyTransform(ctx, shakeX = 0, shakeY = 0) {
    ctx.setTransform(
      this.scale * this.dpr, 0, 0, this.scale * this.dpr,
      (this.ox + shakeX) * this.dpr, (this.oy + shakeY) * this.dpr
    );
  }

  // =====================================================================
  // Static layer
  // =====================================================================
  buildBackground() {
    const bg = this.bg;
    bg.width = this.canvas.width;
    bg.height = this.canvas.height;
    const ctx = bg.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#03040c';
    ctx.fillRect(0, 0, bg.width, bg.height);
    this.applyTransform(ctx);

    this.drawSpace(ctx);
    this.drawFloor(ctx);
    this.drawPaint(ctx);
    this.drawOrnaments(ctx);
    this.drawWalls(ctx);
    this.drawLabels(ctx);
    this.bgDirty = false;
  }

  drawSpace(ctx) {
    const r = rng(20250409);

    // Layered nebula washes. More of them, in more hues, so the backdrop
    // has depth instead of one flat glow.
    for (const [x, y, rad, c] of [
      [DOME.x, DOME.y - 80, 460, 'rgba(84,42,168,0.50)'],
      [DOME.x + 40, 180, 300, 'rgba(40,120,210,0.30)'],
      [80, 600, 340, 'rgba(22,76,150,0.34)'],
      [450, 740, 320, 'rgba(136,28,104,0.30)'],
      [240, 900, 300, 'rgba(60,20,120,0.34)'],
      [500, 380, 240, 'rgba(180,70,40,0.16)'],
    ]) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, c);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, TABLE_W, TABLE_H);
    }

    // A faint galaxy band running across the backdrop.
    ctx.save();
    ctx.translate(TABLE_W / 2, 520);
    ctx.rotate(-0.5);
    const band = ctx.createLinearGradient(0, -120, 0, 120);
    band.addColorStop(0, 'rgba(0,0,0,0)');
    band.addColorStop(0.5, 'rgba(150,180,255,0.07)');
    band.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = band;
    ctx.fillRect(-500, -120, 1000, 240);
    ctx.restore();

    // Starfield, with a handful of bright flared stars.
    for (let i = 0; i < 340; i++) {
      const x = r() * TABLE_W;
      const y = r() * TABLE_H;
      const s = r();
      if (s > 0.975) {
        const rad = 2 + r() * 2;
        const g = ctx.createRadialGradient(x, y, 0, x, y, rad * 4);
        g.addColorStop(0, 'rgba(255,255,255,0.95)');
        g.addColorStop(1, 'rgba(160,200,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - rad * 4, y - rad * 4, rad * 8, rad * 8);
        ctx.strokeStyle = 'rgba(210,230,255,0.5)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(x - rad * 3, y);
        ctx.lineTo(x + rad * 3, y);
        ctx.moveTo(x, y - rad * 3);
        ctx.lineTo(x, y + rad * 3);
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(${200 + s * 55 | 0},${215 + s * 40 | 0},255,${0.14 + s * 0.6})`;
        ctx.fillRect(x, y, s > 0.9 ? 2 : 1, s > 0.9 ? 2 : 1);
      }
    }
  }

  /** Clip to the playfield outline (dome on top, straight sides below). */
  playfieldPath(ctx) {
    ctx.beginPath();
    ctx.moveTo(28, DOME.y);
    ctx.arc(DOME.x, DOME.y, DOME.r, Math.PI, 0);
    ctx.lineTo(532, TABLE_H);
    ctx.lineTo(28, TABLE_H);
    ctx.closePath();
  }

  /** A lamp insert: the little coloured bulbs a real playfield is covered in. */
  lamp(ctx, x, y, rad, rgb, bright = 0.9) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad * 4);
    g.addColorStop(0, `rgba(${rgb},${0.55 * bright})`);
    g.addColorStop(0.45, `rgba(${rgb},${0.22 * bright})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad * 4, 0, Math.PI * 2);
    ctx.fill();

    // Chromed bezel around the bulb.
    ctx.beginPath();
    ctx.arc(x, y, rad + 1.8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(16,22,46,0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(176,198,240,0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    const c = ctx.createRadialGradient(x - rad * 0.35, y - rad * 0.45, 0, x, y, rad);
    c.addColorStop(0, '#ffffff');
    c.addColorStop(0.4, `rgba(${rgb},1)`);
    c.addColorStop(1, `rgba(${rgb},0.55)`);
    ctx.fillStyle = c;
    ctx.fill();
  }

  /** Lamps evenly spaced along a straight run. */
  lampRun(ctx, x1, y1, x2, y2, n, rad, rgb, bright) {
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      this.lamp(ctx, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, rad, rgb, bright);
    }
  }

  drawFloor(ctx) {
    ctx.save();
    this.playfieldPath(ctx);
    const g = ctx.createLinearGradient(0, 90, 0, TABLE_H);
    g.addColorStop(0, '#241d66');
    g.addColorStop(0.32, '#1b1550');
    g.addColorStop(0.68, '#120e34');
    g.addColorStop(1, '#0a0820');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.clip();

    // Radial burst from the dome centre -- painted spokes, very low contrast.
    ctx.save();
    ctx.translate(DOME.x, DOME.y);
    for (let i = 0; i < 36; i++) {
      ctx.rotate((Math.PI * 2) / 36);
      ctx.fillStyle = i % 2 ? 'rgba(150,120,255,0.035)' : 'rgba(80,160,255,0.022)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 760, -0.05, 0.05);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Airbrushed glows under the main features, so the table reads as lit
    // from within rather than evenly flat.
    for (const [x, y, rad, c] of [
      [248, 440, 230, 'rgba(70,200,255,0.11)'],
      [146, 300, 150, 'rgba(255,120,60,0.10)'],
      [386, 600, 150, 'rgba(190,100,255,0.10)'],
      [443, 470, 140, 'rgba(255,200,70,0.08)'],
      [130, 540, 170, 'rgba(255,190,70,0.07)'],
      [248, 880, 260, 'rgba(255,60,140,0.10)'],
    ]) {
      const rg = ctx.createRadialGradient(x, y, 0, x, y, rad);
      rg.addColorStop(0, c);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, TABLE_W, TABLE_H);
    }

    // Painted sweeps: broad ribbons of colour across the playfield.
    ctx.lineCap = 'round';
    for (const [col, w, pts] of [
      ['rgba(120,80,230,0.16)', 74, [[40, 330], [150, 250], [300, 250], [420, 330]]],
      ['rgba(40,150,230,0.13)', 54, [[60, 700], [160, 560], [330, 540], [440, 650]]],
      ['rgba(230,60,150,0.12)', 60, [[80, 940], [200, 800], [300, 800], [430, 940]]],
    ]) {
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) {
        const xc = (pts[i][0] + pts[i + 1][0]) / 2;
        const yc = (pts[i][1] + pts[i + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], xc, yc);
      }
      ctx.stroke();
    }

    // Concentric rings echoing the dome.
    for (let rad = 300; rad < 700; rad += 46) {
      ctx.strokeStyle = 'rgba(160,190,255,0.045)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(DOME.x, DOME.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Vignette, to sink the edges.
    const v = ctx.createRadialGradient(DOME.x, 560, 180, DOME.x, 560, 620);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, TABLE_W, TABLE_H);
    ctx.restore();
  }

  drawPaint(ctx) {
    const t = this.table;

    // Launch lane: chevrons pointing up the chute.
    ctx.save();
    ctx.beginPath();
    ctx.rect(LANE_X + 4, 320, 60, 630);
    ctx.clip();
    ctx.fillStyle = 'rgba(46,230,255,0.07)';
    ctx.fillRect(LANE_X + 4, 320, 60, 630);
    ctx.strokeStyle = 'rgba(46,230,255,0.3)';
    ctx.lineWidth = 3;
    for (let y = 920; y > 340; y -= 46) {
      ctx.beginPath();
      ctx.moveTo(LANE_X + 12, y);
      ctx.lineTo(500, y - 18);
      ctx.lineTo(526, y);
      ctx.stroke();
    }
    ctx.restore();

    // Orbit channel: shade the whole loop so the shot reads at a glance.
    ctx.save();
    ctx.strokeStyle = 'rgba(255,194,58,0.1)';
    ctx.lineWidth = DOME.r - ORBIT_INNER_R - 6;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    // Canvas angles are the negatives of the table's polar angles (y is down).
    ctx.arc(DOME.x, DOME.y, (DOME.r + ORBIT_INNER_R) / 2, (-160 * Math.PI) / 180, (-30 * Math.PI) / 180);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,194,58,0.17)';
    ctx.lineWidth = 36;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(440, 566);
    ctx.lineTo(450, 320);
    ctx.stroke();
    ctx.restore();

    // Outlane / inlane channels on both sides.
    for (const flip of [false, true]) {
      ctx.save();
      if (flip) {
        ctx.translate(496, 0);
        ctx.scale(-1, 1);
      }
      ctx.strokeStyle = 'rgba(255,46,136,0.16)';
      ctx.lineWidth = 26;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(58, 800);
      ctx.lineTo(74, 946);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(140,255,74,0.14)';
      ctx.lineWidth = 24;
      ctx.beginPath();
      ctx.moveTo(94, 806);
      ctx.lineTo(132, 858);
      ctx.lineTo(166, 876);
      ctx.stroke();
      ctx.restore();
    }

    // Hole surrounds.
    for (const h of t.holes) {
      const col = h.id === 'wormhole' ? COL.violet : COL.orange;
      for (let i = 3; i >= 1; i--) {
        ctx.strokeStyle = `rgba(${col === COL.violet ? '197,107,255' : '255,106,61'},${0.1 * i})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.r + i * 7, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#01020a';
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    // Big table logo, printed on the playfield behind everything.
    // Playfield logo, painted on under everything else.
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = `22px ${PIXEL}`;
    for (const [text, y] of [['SPACE', 788], ['CADET', 820]]) {
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(8,10,30,0.55)';
      ctx.lineWidth = 7;
      ctx.strokeText(text, 248, y);
      const lg = ctx.createLinearGradient(0, y - 16, 0, y + 10);
      lg.addColorStop(0, 'rgba(190,215,255,0.34)');
      lg.addColorStop(0.55, 'rgba(120,150,230,0.20)');
      lg.addColorStop(1, 'rgba(70,90,180,0.12)');
      ctx.fillStyle = lg;
      ctx.fillText(text, 248, y);
      ctx.strokeStyle = 'rgba(200,225,255,0.22)';
      ctx.lineWidth = 1;
      ctx.strokeText(text, 248, y);
    }
    ctx.restore();
  }

  drawWalls(ctx) {
    const groups = {
      rail: { w: 9 },
      dome: { w: 9 },
      guide: { w: 8 },
    };

    // Three passes per group: dropped shadow, metal body, specular highlight.
    for (const kind of Object.keys(groups)) {
      const segs = this.table.segments.filter((x) => x.kind === kind);
      if (!segs.length) continue;
      const w = groups[kind].w;
      const trace = (dx, dy) => {
        ctx.beginPath();
        for (const sg of segs) {
          ctx.moveTo(sg.x1 + dx, sg.y1 + dy);
          ctx.lineTo(sg.x2 + dx, sg.y2 + dy);
        }
        ctx.stroke();
      };
      ctx.lineCap = 'round';

      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = w + 7;
      trace(1.5, 2.5);

      ctx.strokeStyle = COL.metalDark;
      ctx.lineWidth = w + 4;
      trace(0, 0);

      ctx.strokeStyle = COL.metalMid;
      ctx.lineWidth = w;
      trace(0, 0);

      ctx.strokeStyle = 'rgba(190,212,255,0.85)';
      ctx.lineWidth = w * 0.42;
      trace(-0.6, -1.4);

      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = w * 0.18;
      trace(-1, -2.2);
    }

    // Posts, as chromed studs.
    for (const c of this.table.circles) {
      if (c.kind !== 'post') continue;
      ctx.beginPath();
      ctx.arc(c.x + 1, c.y + 2, c.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fill();
      const g = ctx.createRadialGradient(c.x - c.r * 0.4, c.y - c.r * 0.5, 0, c.x, c.y, c.r);
      g.addColorStop(0, '#f2f7ff');
      g.addColorStop(0.5, '#8ea4ce');
      g.addColorStop(1, '#232e52');
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = '#0d1430';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  /** Lamp inserts and painted ornament, over the floor and under the rails. */
  drawOrnaments(ctx) {
    const t = this.table;
    ctx.save();
    this.playfieldPath(ctx);
    ctx.clip();

    // Lamp arc riding the inside of the orbit channel.
    for (let i = 0; i < 13; i++) {
      const a = ((194 + (152 * i) / 12) * Math.PI) / 180;
      this.lamp(ctx, DOME.x + Math.cos(a) * 146, DOME.y + Math.sin(a) * 146, 4.2, '160,120,255', 0.85);
    }

    // A fan of lamps spread across the lower playfield.
    for (let i = 0; i < 11; i++) {
      const a = Math.PI * (0.1 + (0.8 * i) / 10);
      this.lamp(ctx, 248 - Math.cos(a) * 150, 700 + Math.sin(a) * 40, 4.4, '255,60,140', 0.8);
    }

    // Lamps lining the inlane and outlane on both sides.
    for (const flip of [false, true]) {
      ctx.save();
      if (flip) {
        ctx.translate(496, 0);
        ctx.scale(-1, 1);
      }
      this.lampRun(ctx, 56, 826, 70, 924, 3, 4, '255,60,140', 0.85);
      this.lampRun(ctx, 104, 820, 138, 862, 3, 4, '140,255,74', 0.85);
      ctx.restore();
    }

    // Lamps up the orbit lane.
    this.lampRun(ctx, 452, 540, 452, 432, 4, 4.2, '255,194,58', 0.85);

    // Three lamps in the pocket between the jet bumpers.
    for (const [x, y] of [[215, 436], [281, 436], [248, 478]]) {
      this.lamp(ctx, x, y, 4.6, '46,230,255', 0.9);
    }

    // Arrow inserts, each sitting below a shot and pointing into it.
    const arrow = (x, y, ang, rgb) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      const g = ctx.createLinearGradient(0, 15, 0, -16);
      g.addColorStop(0, `rgba(${rgb},0.15)`);
      g.addColorStop(1, `rgba(${rgb},0.85)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.lineTo(10, 2);
      ctx.lineTo(4, 2);
      ctx.lineTo(4, 15);
      ctx.lineTo(-4, 15);
      ctx.lineTo(-4, 2);
      ctx.lineTo(-10, 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = `rgba(${rgb},0.9)`;
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.restore();
    };
    arrow(150, 372, 0, '255,106,61');          // up into the black hole
    arrow(386, 668, -0.3, '197,107,255');      // up into hyperspace

    ctx.restore();
  }

  drawLabels(ctx) {
    const t = this.table;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Fuel lane letters, set along the dome.
    for (const l of t.lanes) {
      const a = Math.atan2(DOME.y - l.y, l.x - DOME.x);
      const p = { x: DOME.x + Math.cos(a) * 174, y: DOME.y - Math.sin(a) * 174 };
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-(a - Math.PI / 2));
      ctx.fillStyle = 'rgba(176,255,130,0.78)';
      ctx.font = `13px ${PIXEL}`;
      ctx.fillText(l.letter, 0, 0);
      ctx.restore();
    }

    // Target bank letters sit just behind each target.
    const bank = t.bank;
    const ang = Math.atan2(bank.b.y - bank.a.y, bank.b.x - bank.a.x);
    // Set each letter just behind its target, along the bank's normal.
    const nx = Math.sin(ang);
    const ny = -Math.cos(ang);
    for (const tg of t.targets) {
      const cx = (tg.x1 + tg.x2) / 2 + nx * 19;
      const cy = (tg.y1 + tg.y2) / 2 + ny * 19;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.fillStyle = 'rgba(255,194,58,0.42)';
      ctx.font = `11px ${PIXEL}`;
      ctx.fillText(tg.letter, 0, 0);
      ctx.restore();
    }

    for (const h of t.holes) {
      ctx.fillStyle = h.id === 'wormhole' ? 'rgba(197,107,255,0.65)' : 'rgba(255,106,61,0.65)';
      ctx.font = `8px ${PIXEL}`;
      const words = h.label.split(' ');
      words.forEach((w, i) => ctx.fillText(w, h.x, h.y + h.r + 16 + i * 12));
    }

    ctx.save();
    ctx.translate(446, 392);
    ctx.fillStyle = 'rgba(255,194,58,0.55)';
    ctx.font = `8px ${PIXEL}`;
    ctx.fillText('ORBIT', 0, 0);
    ctx.restore();

    ctx.fillStyle = 'rgba(255,46,136,0.5)';
    ctx.font = `8px ${PIXEL}`;
    ctx.fillText('OUT', 62, 912);
    ctx.fillText('OUT', 434, 912);
  }

  // =====================================================================
  // Dynamic layer
  // =====================================================================
  draw(game) {
    const ctx = this.ctx;
    if (this.bgDirty) this.buildBackground();

    const sh = game.shake;
    const sx = sh ? (Math.random() - 0.5) * sh : 0;
    const sy = sh ? (Math.random() - 0.5) * sh : 0;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#03040c';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(this.bg, sx * this.dpr * this.scale, sy * this.dpr * this.scale);
    this.applyTransform(ctx, sx * this.scale, sy * this.scale);

    const t = game.table;
    this.drawDrain(ctx);
    this.drawTargets(ctx, t);
    this.drawLanes(ctx, t);
    this.drawSpinner(ctx, t.spinner);
    this.drawSlings(ctx, t);
    this.drawBumpers(ctx, t);
    this.drawPlunger(ctx, t.plunger, game);
    this.drawFlippers(ctx, t);
    this.drawFlashes(ctx, game);
    this.drawBalls(ctx, game);
    this.drawPopups(ctx, game);
  }

  drawDrain(ctx) {
    const g = ctx.createLinearGradient(0, DRAIN_Y - 60, 0, TABLE_H);
    g.addColorStop(0, 'rgba(255,46,136,0)');
    g.addColorStop(1, 'rgba(255,46,136,0.3)');
    ctx.fillStyle = g;
    ctx.fillRect(28, DRAIN_Y - 60, 440, TABLE_H - DRAIN_Y + 60);
  }

  drawBumpers(ctx, t) {
    for (const b of t.bumpers) {
      const lit = b.flash;
      ctx.save();
      if (lit > 0.02 && this.quality === 'high') {
        ctx.shadowColor = COL.cyan;
        ctx.shadowBlur = 30 * lit;
      }

      // Skirt, with a segmented chrome ring around it.
      ctx.beginPath();
      ctx.arc(b.x, b.y + 2, b.r + 4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      const g = ctx.createRadialGradient(b.x - 7, b.y - 9, 2, b.x, b.y, b.r);
      g.addColorStop(0, lit > 0.1 ? '#f4feff' : '#4d6fbd');
      g.addColorStop(0.55, lit > 0.1 ? '#2ee6ff' : '#223562');
      g.addColorStop(1, '#070d26');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(b.x, b.y);
      for (let i = 0; i < 12; i++) {
        ctx.rotate((Math.PI * 2) / 12);
        ctx.strokeStyle = i % 2 ? 'rgba(220,235,255,0.5)' : 'rgba(30,44,86,0.8)';
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.arc(0, 0, b.r - 1.6, -0.21, 0.21);
        ctx.stroke();
      }
      ctx.restore();

      ctx.strokeStyle = lit > 0.1 ? '#ffffff' : '#9db7e8';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.stroke();

      // Domed cap.
      const cr = b.r * 0.5;
      const cg = ctx.createRadialGradient(b.x - cr * 0.4, b.y - cr * 0.5, 0, b.x, b.y, cr);
      cg.addColorStop(0, '#ffffff');
      cg.addColorStop(0.6, lit > 0.1 ? '#bdf4ff' : '#b7cbf0');
      cg.addColorStop(1, lit > 0.1 ? '#2ea9c8' : '#5c74a8');
      ctx.beginPath();
      ctx.arc(b.x, b.y, cr, 0, Math.PI * 2);
      ctx.fillStyle = cg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(10,16,40,0.7)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.fillStyle = lit > 0.1 ? '#04283c' : '#101a3c';
      ctx.font = `9px ${PIXEL}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(b.id + 1), b.x, b.y + 1);

      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath();
      ctx.ellipse(b.x - cr * 0.35, b.y - cr * 0.5, cr * 0.3, cr * 0.18, -0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawSlings(ctx, t) {
    for (const s of t.slings) {
      const pts = [s.a, s.b, s.c];
      ctx.save();
      if (s.flash > 0.02 && this.quality === 'high') {
        ctx.shadowColor = COL.pink;
        ctx.shadowBlur = 26 * s.flash;
      }
      const path = () => {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[1].x, pts[1].y);
        ctx.lineTo(pts[2].x, pts[2].y);
        ctx.closePath();
      };

      ctx.save();
      ctx.translate(1.5, 2.5);
      path();
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fill();
      ctx.restore();

      path();
      const g = ctx.createLinearGradient(s.a.x, s.a.y, s.b.x, s.b.y);
      g.addColorStop(0, s.flash > 0.1 ? '#6b2b57' : '#2a2050');
      g.addColorStop(1, '#141033');
      ctx.fillStyle = g;
      ctx.fill();

      // Rubber band over the live face.
      ctx.lineJoin = 'round';
      ctx.strokeStyle = s.flash > 0.1 ? '#ffffff' : '#ff2e88';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeStyle = s.flash > 0.1 ? 'rgba(255,255,255,0.9)' : 'rgba(255,150,200,0.55)';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();

      // Chrome studs at the corners.
      for (const p of pts) {
        const sg = ctx.createRadialGradient(p.x - 1.5, p.y - 2, 0, p.x, p.y, 4.6);
        sg.addColorStop(0, '#ffffff');
        sg.addColorStop(1, '#4a5f93');
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.6, 0, Math.PI * 2);
        ctx.fillStyle = sg;
        ctx.fill();
        ctx.strokeStyle = '#0d1430';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }
  }

  drawTargets(ctx, t) {
    for (const tg of t.targets) {
      const mx = (tg.x1 + tg.x2) / 2;
      const my = (tg.y1 + tg.y2) / 2;
      const ang = Math.atan2(tg.y2 - tg.y1, tg.x2 - tg.x1);
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(ang);
      const len = Math.hypot(tg.x2 - tg.x1, tg.y2 - tg.y1);
      if (tg.down) {
        ctx.fillStyle = 'rgba(255,194,58,0.16)';
        ctx.fillRect(-len / 2, -2, len, 4);
      } else {
        if (tg.flash > 0.02 && this.quality === 'high') {
          ctx.shadowColor = COL.amber;
          ctx.shadowBlur = 18 * tg.flash;
        }
        const g = ctx.createLinearGradient(0, -6, 0, 6);
        g.addColorStop(0, '#fff3cf');
        g.addColorStop(1, '#d98f12');
        ctx.fillStyle = g;
        ctx.fillRect(-len / 2, -6, len, 12);
        ctx.strokeStyle = '#2a1a02';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-len / 2, -6, len, 12);
      }
      ctx.restore();
    }
  }

  drawLanes(ctx, t) {
    for (const l of t.lanes) {
      ctx.save();
      if (l.lit && this.quality === 'high') {
        ctx.shadowColor = COL.green;
        ctx.shadowBlur = 16;
      }
      ctx.beginPath();
      ctx.arc(l.x, l.y, 9, 0, Math.PI * 2);
      ctx.fillStyle = l.lit ? COL.green : 'rgba(140,255,74,0.18)';
      ctx.fill();
      ctx.strokeStyle = l.lit ? '#eaffe0' : 'rgba(140,255,74,0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  }

  drawSpinner(ctx, sp) {
    ctx.save();
    ctx.translate(sp.x, sp.y);
    // Lie the plate across the channel, then foreshorten it as it spins.
    ctx.rotate(-(sp.a ?? 0));
    const squash = Math.abs(Math.cos(sp.angle));
    const w = 46;
    const h = Math.max(1.5, 16 * squash);
    ctx.strokeStyle = 'rgba(180,200,240,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-w / 2 - 4, 0);
    ctx.lineTo(w / 2 + 4, 0);
    ctx.stroke();
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    g.addColorStop(0, '#fff0c4');
    g.addColorStop(1, '#d98f12');
    ctx.fillStyle = g;
    ctx.strokeStyle = '#2a1a02';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.rect(-w / 2, -h / 2, w, h);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawPlunger(ctx, p, game) {
    const inLaunch = game.state === 'launch';
    // The forward snap is cosmetic: physics keeps the head at or below rest.
    const y = p.y - p.anim * (p.throwLen || 0);
    ctx.save();
    // Shaft
    ctx.strokeStyle = '#6b7fae';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(500, y + 10);
    ctx.lineTo(500, 996);
    ctx.stroke();
    // Head
    const g = ctx.createLinearGradient(0, y - 8, 0, y + 8);
    g.addColorStop(0, '#e8f1ff');
    g.addColorStop(1, '#7f93c4');
    ctx.fillStyle = g;
    ctx.fillRect(p.x1, y - 7, p.x2 - p.x1, 14);
    ctx.strokeStyle = '#17203f';
    ctx.lineWidth = 2;
    ctx.strokeRect(p.x1, y - 7, p.x2 - p.x1, 14);

    // Charge meter up the side of the chute while you hold it.
    if (inLaunch && p.pull > 0.01) {
      const h = 300 * p.pull;
      const grad = ctx.createLinearGradient(0, 900, 0, 600);
      grad.addColorStop(0, '#8cff4a');
      grad.addColorStop(1, '#ff2e88');
      ctx.fillStyle = grad;
      ctx.fillRect(522, 900 - h, 6, h);
    }
    ctx.restore();
  }

  drawFlippers(ctx, t) {
    for (const f of t.flippers) {
      const tipX = f.px + Math.cos(f.angle) * f.len;
      const tipY = f.py + Math.sin(f.angle) * f.len;
      const nx = Math.sin(f.angle);
      const ny = -Math.cos(f.angle);
      const run = (w, style, ox = 0, oy = 0) => {
        ctx.strokeStyle = style;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(f.px + ox, f.py + oy);
        ctx.lineTo(tipX + ox, tipY + oy);
        ctx.stroke();
      };
      ctx.save();
      ctx.lineCap = 'round';

      run((f.r + 4) * 2, 'rgba(0,0,0,0.55)', 1.5, 3);
      run((f.r + 2.5) * 2, '#2b0712');

      const g = ctx.createLinearGradient(f.px + nx * f.r, f.py + ny * f.r, f.px - nx * f.r, f.py - ny * f.r);
      g.addColorStop(0, '#ff93a4');
      g.addColorStop(0.35, '#ff2e55');
      g.addColorStop(1, '#8d0a26');
      run(f.r * 2, g);

      // Bevel along the top edge and a painted inlay stripe.
      run(f.r * 0.5, 'rgba(255,255,255,0.72)', nx * f.r * 0.52, ny * f.r * 0.52);
      run(f.r * 0.32, 'rgba(255,220,230,0.5)', -nx * f.r * 0.15, -ny * f.r * 0.15);
      run(f.r * 0.42, 'rgba(70,0,20,0.3)', -nx * f.r * 0.66, -ny * f.r * 0.66);

      // Chromed pivot only -- a cap on the tip as well made the flipper read
      // as a ball stuck on a stick.
      for (const [cx, cy, cr] of [[f.px, f.py, 5.5]]) {
        const pg = ctx.createRadialGradient(cx - cr * 0.4, cy - cr * 0.5, 0, cx, cy, cr);
        pg.addColorStop(0, '#ffffff');
        pg.addColorStop(1, '#5d7099');
        ctx.beginPath();
        ctx.arc(cx, cy, cr, 0, Math.PI * 2);
        ctx.fillStyle = pg;
        ctx.fill();
        ctx.strokeStyle = '#141b38';
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawFlashes(ctx, game) {
    if (this.quality !== 'high') return;
    for (const f of game.flashes) {
      const a = f.life / 0.35;
      ctx.save();
      ctx.globalAlpha = a * 0.6;
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * (2 - a));
      g.addColorStop(0, f.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r * (2 - a), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawBalls(ctx, game) {
    for (const b of game.balls) {
      // Motion trail
      if (this.quality === 'high') {
        for (let i = 0; i < b.trail.length; i++) {
          const p = b.trail[i];
          const f = i / b.trail.length;
          ctx.fillStyle = `rgba(190,225,255,${f * f * 0.22})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, BALL_R * (0.25 + f * 0.55), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (b.captured) {
        ctx.save();
        ctx.globalAlpha = 0.55;
      }
      ctx.save();
      if (this.quality === 'high') {
        ctx.shadowColor = 'rgba(190,220,255,0.9)';
        ctx.shadowBlur = 14;
      }
      const g = ctx.createRadialGradient(b.x - 4, b.y - 5, 1, b.x, b.y, BALL_R);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.35, '#cfdcf2');
      g.addColorStop(0.75, '#7d8ead');
      g.addColorStop(1, '#2a3450');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Specular pin-prick
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      ctx.arc(b.x - 3.5, b.y - 4.5, 2.1, 0, Math.PI * 2);
      ctx.fill();
      if (b.captured) ctx.restore();
    }
  }

  drawPopups(ctx, game) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `15px ${MONO}`;
    for (const q of game.popups) {
      const a = Math.min(1, q.life / 0.4);
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.strokeStyle = `rgba(0,0,0,${a * 0.8})`;
      ctx.lineWidth = 3;
      ctx.strokeText(q.text, q.x, q.y);
      ctx.fillText(q.text, q.x, q.y);
    }
  }
}
