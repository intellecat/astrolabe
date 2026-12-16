import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createEphemeraSync } from '@astrologer/ephemera';
import { skyAt } from '../src/astro/sky.js';
import { ATLAS, DIAL, buildDial, scaleLayout } from '../src/mech/dial.js';

test('limb divisions, signs, equinoxes and solstices coincide with their longitudes', () => {
  const {signs,degrees}=scaleLayout();
  assert.equal(signs.length,12);
  assert.deepEqual(signs.filter(s=>s.cardinal).map(s=>s.angle),[0,90,180,270]);
  assert.equal(degrees.length,360);
  const material = new THREE.MeshBasicMaterial();
  const geom = buildDial({bright:material,brassDark:material,brassLinear:material}).group.children[0].geometry;
  const {position,uv,normal}=geom.attributes;
  assert.ok(normal.getY(6)>.95);
  for (const {angle} of degrees) {
    const q=Math.floor(angle/90);
    const i=(q*361+4*(angle%90))*position.count/(4*361);
    assert.ok(Math.abs(position.getX(i)-DIAL.zodiac.rIn*Math.cos(angle*Math.PI/180))<1e-5);
    assert.ok(Math.abs(position.getZ(i)+DIAL.zodiac.rIn*Math.sin(angle*Math.PI/180))<1e-5);
    assert.ok(Math.abs((uv.getX(i)-.5)*ATLAS.width-(angle%90-45)*ATLAS.pxPerDegree)<.001);
    assert.equal(Math.floor(4*(1-uv.getY(i))),q);
  }
});

test('the calendar uses all 365 solar longitudes, including the 360° wrap', () => {
  const eph=createEphemeraSync();
  const jan1=eph.utcToJd(2025,1,1,12,0,0).jdUt;
  const sun=Array.from({length:365},(_,i)=>skyAt(eph,jan1+i,['sun']).sun.lon);
  const {months,days}=scaleLayout(sun);
  assert.equal(months.length,12);
  assert.deepEqual(days.map(d=>d.angle),sun);
  days.forEach(({day},i)=>assert.equal(day,new Date(Date.UTC(2025,0,i+1)).getUTCDate()));
  for (let i=1;i<365;i++) {
    const step=(days[i].angle-days[i-1].angle+360)%360;
    assert.ok(step>.93 && step<1.05);
  }
});
