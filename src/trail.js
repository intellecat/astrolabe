// Analytic trail: positions are sampled on a fixed time grid and cached, so the
// trail is a pure function of time — correct when scrubbing or running backward.
import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

export class Trail {
  /**
   * @param {object} o
   * @param {(jd:number)=>{x:number,z:number,retro:boolean}} o.sample
   * @param {number} o.windowDays trail length
   * @param {number} o.step grid step (days)
   * @param {number} o.y height of the trail plane
   */
  constructor({ sample, windowDays, step, y, pro = '#f0c66a', retro = '#ff5a3c', fade = '#1a120a', width = 2.2 }) {
    Object.assign(this, { sample, windowDays, step, y });
    this.cache = new Map();
    this.cPro = new THREE.Color(pro);
    this.cRetro = new THREE.Color(retro);
    this.cFade = new THREE.Color(fade);
    this.material = new LineMaterial({ vertexColors: true, linewidth: width, transparent: true, opacity: 0.95, depthWrite: false });
    this.line = new Line2(new LineGeometry(), this.material);
    this.line.frustumCulled = false;
    this.line.renderOrder = 2;
    this.lastKey = '';
  }

  setResolution(w, h) { this.material.resolution.set(w, h); }

  get(i) {
    let p = this.cache.get(i);
    if (!p) { p = this.sample(i * this.step); this.cache.set(i, p); }
    return p;
  }

  update(jd, head) {
    const i0 = Math.ceil((jd - this.windowDays) / this.step);
    const i1 = Math.floor(jd / this.step);
    const n = i1 - i0 + 1;
    const pos = new Float32Array((n + 1) * 3);
    const col = new Float32Array((n + 1) * 3);
    const c = new THREE.Color();
    for (let j = 0; j <= n; j++) {
      const p = j < n ? this.get(i0 + j) : head; // last vertex = the ball, exactly now
      const age = 1 - j / n;
      c.copy(p.retro ? this.cRetro : this.cPro).lerp(this.cFade, Math.pow(age, 1.6) * 0.92);
      pos.set([p.x, this.y, p.z], j * 3);
      col.set([c.r, c.g, c.b], j * 3);
    }
    const g = new LineGeometry();
    g.setPositions(pos);
    g.setColors(col);
    this.line.geometry.dispose();
    this.line.geometry = g;
    if (this.cache.size > 4 * n + 64) {
      for (const k of this.cache.keys()) if (k < i0 - 8 || k > i1 + 8) this.cache.delete(k);
    }
  }
}
