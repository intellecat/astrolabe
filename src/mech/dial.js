// The fixed zodiac-and-calendar ring on the plinth: the scale against which
// every arm of the machine is read (the Sun's arm also gives the date).
// It does not move, so it needs no drive.
import * as THREE from 'three';
import { ring } from './collision.js';

export const DIAL = {
  zodiac: { rIn: 9.3, rOut: 10.85, h: 0.06 },
  plinthR: 11.25,
};

// Four padded quarter arcs make small type legible even in close-up.
export const ATLAS = { width:4096, row:512, pxPerDegree:44, pxPerUnit:256 };

export function scaleLayout(sunLon) {
  const start = [0,31,59,90,120,151,181,212,243,273,304,334,365];
  const signs = Array.from({length:12},(_,i) => ({angle:i*30, cardinal:i%3===0}));
  const degrees = Array.from({length:360},(_,angle) => ({
    angle, major:angle%10===0, label:angle%5===0 ? String(angle%30 || 30) : '',
  }));
  const months = [], days = [];
  if (sunLon) {
    for (let i=0; i<12; ++i) {
      months.push(sunLon[Math.floor((start[i]+start[i+1])/2)]);
      for (let j=start[i]; j<start[i+1]; j++) days.push({day:j-start[i]+1,angle:sunLon[j]});
    }
  }
  return {signs,degrees,months,days};
}

// Put one texel centre line at each degree. UVs run along the circumference
// from Aries in the same direction as the +Y drive angles. Real shallow
// shoulders separate the calendar insert, zodiac and outer graduated limb.
function annulusGeometry(rIn,rOut,h) {
  const {width,row,pxPerDegree,pxPerUnit} = ATLAS;
  const profile = [[0,-.006],[.05,-.006],[.064,-.016],[.077,-.006],
    [.09,-.016],[.105,-.012],[.545,-.012],[.558,-.02],[.575,0],
    [.588,0],[.602,-.01],[.616,-.006],[1.006,-.006],[1.02,-.013],
    [1.034,0],[1.057,0],[1.068,-.008],[1.083,-.002],[1.466,-.002],
    [1.478,-.012],[1.49,0],[rOut-rIn,0]];
  const pos=[],uv=[],idx=[];
  const n=360, stride=profile.length;
  for (let q=0;q<4;q++) {
    for (let i=0;i<=n;i++) {
      const phi = (q+i/n)*Math.PI/2;
      for (let j=0;j<stride;j++) {
        const [dr,dh]=profile[j], r=rIn+dr;
        pos.push(r*Math.cos(phi),h+dh,-r*Math.sin(phi));
        uv.push(.5+(i/n-.5)*90*pxPerDegree/width,
          1-(q+.5+(dr-(rOut-rIn)/2)*pxPerUnit/row)/4);
        if (i && j) {
          const k=pos.length/3-1;
          idx.push(k-stride-1,k-stride,k, k-stride-1,k,k-1);
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Turned bead moulding along an edge. */
const bead = (r, tube, y, mat) => {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 10, 256), mat);
  m.rotation.x = Math.PI / 2;
  m.position.y = y;
  m.castShadow = m.receiveShadow = true;
  return m;
};

/** @param {object} mats needs zodiacFace (or falls back), brassLinear */
export function buildDial(mats) {
  const group = new THREE.Group();
  const { rIn, rOut, h } = DIAL.zodiac;
  const face = mats.zodiacFace ?? mats.brassLinear;
  const plate = new THREE.Mesh(annulusGeometry(rIn, rOut, h), face);
  const edge = new THREE.Mesh(new THREE.LatheGeometry(
    [[rIn,h-.006],[rIn,0],[rOut,0],[rOut,h]].map(([r,y]) => new THREE.Vector2(r,y)),720),
    mats.brassDark);
  edge.castShadow = edge.receiveShadow = true;
  plate.castShadow = plate.receiveShadow = true;
  group.add(plate, edge, bead(rOut,.034,h,mats.bright), bead(rIn,.027,h-.004,mats.bright));
  return {
    group,
    proxies: [ring(plate, 'static', '黄道历法盘', [0, 0], rIn - 0.03, rOut + 0.035, 0, h + 0.035)],
  };
}
