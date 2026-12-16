// Materials for an antique instrument: aged, unlacquered brass with a soft
// sheen and patina, blackened iron, oiled walnut, hand-painted planet balls,
// and an engraved dial in the manner of an 18th-century maker.
//
// The shared mask stores relief, roughness and metalness in RGB.
import * as THREE from 'three';
import { ATLAS, scaleLayout } from './dial.js';
import { COAST } from './coast.js';

// Local to one painted surface. Match takes across reloads and avoid
// affecting the application's (or Three's) random number generator.
function grain(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function canvas(size, draw, h = size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = h;
  draw?.(c.getContext('2d', { willReadFrequently: true }), size, h);
  return c;
}

/** Straight file/draw marks; roughness multiplier 0.85–1. */
function linearBrush(size = 512) {
  const random = grain(1335);
  return canvas(size, (g, s) => {
    g.fillStyle = 'rgb(240,240,240)';
    g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 0.8) {
      const v = 210 + random() * 45;
      g.fillStyle = `rgba(${v},${v},${v},0.55)`;
      g.fillRect(0, y, s, 0.6 + random());
    }
  });
}

// Deterministic, tileable noise. Build once for the whole instrument, never
// sample screen coordinates or time, so patina travels with each moving part.
function weathering(size = 1024) {
  const random = grain(1863);
  const field = new Float32Array(size * size);
  for (const [cells, weight] of [[5, .31], [13, .24], [31, .20], [73, .16], [147, .12], [361, .10]]) {
    const tile = Float32Array.from({ length: cells * cells }, () => random() - .5);
    for (let y = 0; y < size; y++) {
      const v = y * cells / size, row = Math.floor(v), f = v - row;
      const a = row * cells, b = ((row + 1) % cells) * cells;
      const fy = f * f * (3 - 2 * f);
      for (let x = 0; x < size; x++) {
        const u = x * cells / size, i = Math.floor(u), j = (i + 1) % cells;
        const t = u - i, fx = t * t * (3 - 2 * t);
        const p = tile[a + i] + fx * (tile[a + j] - tile[a + i]);
        const q = tile[b + i] + fx * (tile[b + j] - tile[b + i]);
        field[y * size + x] += weight * (p + fy * (q - p));
      }
    }
  }

  // The painted finish and packed height/roughness/metalness mask use the
  // same oxidation field. Exposed teeth are burnished, recessed hubs tarnish.
  function bake(kind) {
    const c = canvas(size), mask = canvas(size);
    const g = c.getContext('2d'), m = mask.getContext('2d');
    const colour = g.createImageData(size, size), physical = m.createImageData(size, size);
    const rgb = colour.data, mr = physical.data;
    const sat = (f) => Math.max(0, Math.min(1, f));
    for (let i = 0; i < field.length; i++) {
      const x = i % size, y = Math.floor(i / size);
      const v = field[i], grit = random() - .5;
      const r = Math.sqrt((x - size / 2) ** 2 + (y - size / 2) ** 2) * 2.04 / size;
      const edge = kind === 'wheel' ? sat((r - .86) * 7) : 0;
      const joint = kind === 'wheel' ? sat((.29 - r) * 7) + .45 * sat(1 - Math.abs(r - .76) * 45) : 0;
      const stain = sat(.41 + 2.12 * v + .15 * grit + .32 * joint - .43 * edge);
      const bloom = sat((v + joint * .07 + .065 * grit - edge * .3 - .199) * 10);
      const pit = random() < .013 ? random() * .45 : 0;
      const tone = .94 - .49 * stain - pit + .046 * grit;
      let red = 226 * tone, green = (178 - 31 * stain) * tone, blue = (106 - 25 * stain) * tone;
      if (kind === 'glaze') {
        // Thin films of faded varnish, with exposed flecks of ground.
        const pale = sat(4 * (v - .12) + .13 * grit);
        red = 79 + 79 * pale;
        green = 69 + 97 * pale;
        blue = 42 + 82 * pale;
        rgb[4 * i + 3] = 255 * sat(.04 + .5 * Math.abs(v) + .14 * grit + pit);
      } else {
        red += (58 - red) * bloom;
        green += (113 - green) * bloom;
        blue += (95 - blue) * bloom;
        rgb[4 * i + 3] = 255;
      }
      rgb[4 * i] = red;
      rgb[4 * i + 1] = green;
      rgb[4 * i + 2] = blue;
      mr[4 * i] = 129 + 13 * grit + 38 * bloom - 106 * pit;
      mr[4 * i + 1] = 66 + 83 * stain + 54 * bloom + 13 * grit;
      mr[4 * i + 2] = 254 - 29 * stain - 151 * bloom;
      mr[4 * i + 3] = 255;
    }
    g.putImageData(colour, 0, 0);
    m.putImageData(physical, 0, 0);
    if (kind === 'wheel') {
      // The recesses of the two tool cuts retain a thin dark residue.
      const c = size / 2;
      for (const r of [.185, .213, .753, .768]) {
        for (const [offset, ink] of [[2, '#ebc885'], [0, '#473824']]) {
          g.beginPath();
          g.arc(c, c, r * c / 1.02 + offset, 0, 2 * Math.PI);
          g.lineWidth = 2.65;
          g.strokeStyle = ink;
          g.stroke();
        }
      }
    }
    return { colour: c, mask };
  }
  return { stock: bake('stock'), wheel: bake('wheel'), glaze: bake('glaze').colour };
}

// Hairlines from handling, interrupted scuffs and uneven oxidised varnish.
function rub(g, size, glaze, seed, strength = 1, height = size) {
  const random = grain(seed);
  g.save();
  g.globalAlpha = Math.min(1, strength);
  g.drawImage(glaze, 0, 0, size, height);
  for (let i = 0; i < 320; i++) {
    const x = random() * size, y = random() * height;
    const a = random() * Math.PI;
    const length = (.002 + .046 * random() ** 3) * size;
    g.lineWidth = size * (.00014 + random() * .00041);
    g.globalAlpha = strength * (.025 + random() * .16);
    g.strokeStyle = i % 3 === 0 ? '#f3dca8' : '#1c130b';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + length * Math.cos(a), y + length * Math.sin(a));
    g.stroke();
  }
  g.restore();
}

// Copperplate print on a matte ground. The inner circumferences correspond
// to actual carrier radii. Angles increase from +X towards -Z as on the dial.
function chart(radius, size = 3072) {
  const rng = grain(1498), D = Math.PI/180;
  return canvas(size, (g,s) => {
    const c = s/2, k = c/radius;
    g.save();
    g.translate(c,c);
    g.scale(k,k);
    const wash = g.createRadialGradient(0,0,0,0,0,radius);
    for (const [pos,ink] of [[0,'#906336'],[.18,'#c29e68'],[.52,'#d7b985'],
      [.77,'#d1ad75'],[.88,'#be965c'],[.95,'#ae8046'],[1,'#835431']]) wash.addColorStop(pos,ink);
    g.fillStyle = wash;
    g.fillRect(-radius,-radius,2*radius,2*radius);
    // Mottled sizing and a few foxed paper fibres, fixed in object space.
    for (let i=0;i<6200;i++) {
      const x=(rng()-.5)*2*radius, y=(rng()-.5)*2*radius;
      const r=.007 + .26*rng()**5;
      const stain = g.createRadialGradient(x,y,0,x,y,r);
      stain.addColorStop(0,i%4 ? 'rgba(93,42,8,.092)' : 'rgba(255,236,178,.14)');
      stain.addColorStop(1,'rgba(130,72,26,0)');
      g.fillStyle = stain;
      g.fillRect(x-r,y-r,2*r,2*r);
    }
    const ink='#513219', red='#863323', fine='rgba(94,54,23,.61)';
    function rule(r,w=.012,color=ink) {
      g.strokeStyle=color; g.lineWidth=w;
      g.beginPath();g.arc(0,0,r,0,2*Math.PI);g.stroke();
    }
    function dash(x,y,w=.011,color=ink) {
      g.strokeStyle=color;g.lineWidth=w;
      g.beginPath();g.moveTo(x,0);g.lineTo(y,0);g.stroke();
    }
    function legend(str,r,a,sz,color=ink) {
      g.save(); g.rotate(-a*D);
      g.translate(r,0);g.rotate(Math.PI/2);
      g.scale(1/k,1/k);
      g.font=(sz*k)+'px '+CAPS;g.textAlign='center';g.textBaseline='middle';
      g.fillStyle=color;g.fillText(str,0,0);g.restore();
    }
    // Graduated in absolute longitude, with a second division every 30°.
    for (const r of [1.6,2.4,4.4,4.8,5.2,6.4,7.2]) {
      rule(r,.016);rule(r-.046,.009,fine);
    }
    for (const r of [2.82,2.86,7.75,7.79,8.10,8.18,8.55,8.62,8.89,8.94,9.06,9.12,9.4,9.43,10.47]) rule(r);
    rule(8.58,.045,red);rule(10.60,.097,red);rule(7.77,.018,red);
    for (let i=0;i<360;i++) {
      g.save();g.rotate(-i*D);
      dash(i%10===0?8.62:i%5===0?8.69:8.78,8.89,i%5?.011:.018);
      if (i%2===0) dash(7.79,i%10?7.92:8.10);
      if (i%10<5) dash(8.94,9.06,.152,ink);
      if (i%5===0) {
        dash(i%30?7.20:1.6,7.75,i%30?.009:.016,i%30?fine:red);
        if (i%30===0) dash(7.75,9.43,.022,red);
        if (i%10===0) dash(2.40,2.82,.01,fine);
        for (const r of [4.4,5.2,6.4]) dash(r,i%30?.054+r:.12+r,.011,fine);
      }
      g.restore();
      if (i%10===0) legend(String(i)+'°',8.36,i+1.8,.205);
      if (i%30===0) legend(SIGNS_LA[i/30],9.26,i+15,.175);
    }
    for (const [i,word] of ['LVNA','MERCVRIVS','VENVS','MARS','SOL','IVPITER','SATVRNVS'].entries()) {
      for (const ang of [15,195]) legend(word,[1.78,2.25,4.23,4.61,5.01,6.23,7.02][i],ang,.145);
    }
    g.restore();
  });
}

/** Oiled walnut: long, gently wavy grain bands with fine pores. */
function woodTexture(size = 1024) {
  const random = grain(1729);
  return canvas(size, (g, s) => {
    const base = g.createLinearGradient(0, 0, 0, s);
    base.addColorStop(0, '#33200f'); base.addColorStop(0.5, '#26170b'); base.addColorStop(1, '#311d0d');
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    let y = 0;
    while (y < s) {
      const w = 3 + random() * 15;
      g.fillStyle = `hsla(${11 + random() * 15}, 45%, ${10 + random() * 9}%, ${0.25 + random() * 0.3})`;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= s; x += 16) g.lineTo(x, y + Math.sin(x * 0.006 + y) * 5);
      for (let x = s; x >= 0; x -= 16) g.lineTo(x, y + w + Math.sin(x * 0.006 + y) * 5);
      g.fill();
      y += w;
    }
    for (let i = 0; i < 2100; i++) {
      const x = random() * s, y = random() * s;
      g.fillStyle = i % 5 ? 'rgba(15,7,3,.18)' : 'rgba(175,96,43,.25)';
      g.fillRect(x, y, 2 + 66 * random() ** 3, random() * 2.2);
    }
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(10,5,2,${0.15 + random() * 0.25})`;
      g.fillRect(random() * s, random() * s, 3 + random() * 9, 0.8);
    }
  });
}

/** Painted ball with soft brush strokes and an aged varnish tone. */
function paintedTexture(colors, { bands = false } = {}, size = 512) {
  const random = grain(1926);
  return canvas(size, (g, s, h) => {
    g.fillStyle = colors[0];
    g.fillRect(0, 0, s, h);
    if (bands) {
      let y = 0;
      while (y < h) {
        const bh = 6 + random() * 22;
        g.fillStyle = colors[Math.floor(random() * colors.length)];
        g.globalAlpha = 0.7;
        g.fillRect(0, y, s, bh + 1);
        y += bh;
      }
    }
    for (let i = 0; i < 500; i++) { // brush strokes
      g.globalAlpha = 0.08 + random() * 0.1;
      g.fillStyle = colors[Math.floor(random() * colors.length)];
      g.fillRect(random() * s, random() * h, 10 + random() * 40, 2 + random() * 4);
    }
    g.globalAlpha = 1;
  }, size / 2);
}

// The globe is a single piece of worked silver. Relief, tarnish and polish
// share one set of UVs. The patina travels with the surface at all zoom levels.
function silverGlobe(tex) {
  const w = 2160, h = 1080, random = grain(1674);
  const clamp = x => Math.max(0,Math.min(1,x));
  const pixels = c => c.getContext('2d').getImageData(0,0,w,h);
  const blank = () => canvas(w,null,h);
  const plate = canvas(w,g => {
    g.fillStyle = 'black';
    g.fillRect(0,0,w,h);
    g.fillStyle = 'white';
    g.fill(new Path2D(COAST),'evenodd');
  },h);
  // Round off small peninsulas and islands as if worn by polishing.
  function soften(size) {
    return canvas(w,g => {
      g.filter = 'blur('+size+'px)';
      for (const x of [-w,0,w]) g.drawImage(plate,x,0);
    },h);
  }
  const shoulder = soften(2.5);
  const form = pixels(shoulder).data;
  const halo = pixels(soften(10)).data;
  // Periodic fields at scales from the width of a polishing rag to pitting.
  function noise(nx) {
    const ny = nx/2, field = Float32Array.from({length:nx*(ny+1)}, () => random()-.5);
    const smooth = t => t*t*(3-2*t);
    return (x,y) => {
      const u=x*nx/w, v=y*ny/h, i=Math.floor(u), j=Math.floor(v);
      const t=smooth(u-i), s=smooth(v-j), a=nx*j+i, b=nx*j+(i+1)%nx;
      return (1-s)*((1-t)*field[a]+t*field[b])+s*((1-t)*field[a+nx]+t*field[b+nx]);
    };
  }
  const broad=noise(14), patch=noise(42), dent=noise(106), grainy=noise(284), pits=noise(774);
  const colour=blank(), finish=blank(), albedo=pixels(colour), mr=pixels(finish);
  const a=albedo.data, b=mr.data;
  // A sparse, lightly chased graticule. Even the equator is polished away in places.
  const line = (p,period) => Math.abs(p-period*Math.round(p/period));
  for (let y=0;y<h;y++) {
    const taper=clamp(Math.min(y,h-1-y)/86);
    for (let x=0;x<w;x++) {
      const p=4*(w*y+x);
      const low=broad(x,y), mid=patch(x,y), hammer=dent(x,y);
      const fleck=grainy(x,y), fine=pits(x,y), grit=random()-.5;
      const rub=.42*low+.28*mid+.2*hammer+.14*fleck+.14*fine+.06*grit;
      const land=clamp(form[p]/255+(fine+fleck)*.17);
      const shore=4*land*(1-land), fringe=halo[p]/255-land;
      const lx=line(x+mid*2+hammer*.9,180);
      const ly=line(y+low*1.3+hammer*.7,180);
      const width=(Math.abs(y-h/2)<5? 2.2 : 1.3);
      const grid=taper*clamp(width-Math.min(lx,ly))*clamp(.32-rub*1.4);
      const tarnish=clamp(.45-.3*land-1.5*rub+.51*shore+.65*fringe+.22*(1-taper));
      const oxide=clamp((tarnish-.55)*2.2+fine*.31);
      // Sulphide deepens in chased recesses. Worn high spots catch the light.
      const scratch=random()<.008 ? .24*random() : 0;
      const dark=clamp(.62*tarnish+.32*oxide+.24*grid+scratch);
      const silver=(204+42*land+grit*12+16*fleck)*(1-dark);
      a[p]=silver+11*tarnish;
      a[p+1]=silver*.985;
      a[p+2]=silver*.946-9*tarnish+oxide*14;
      a[p+3]=255;
      b[p]=85+83*land+42*mid+27*hammer+8*fleck+3*fine+grit*2-20*grid-27*shore-34*scratch;
      b[p+1]=49+84*tarnish+18*oxide+12*grid+17*fleck+14*fine+grit*11;
      b[p+2]=251-31*tarnish-70*oxide;
      b[p+3]=255;
    }
  }
  colour.getContext('2d').putImageData(albedo,0,0);
  finish.getContext('2d').putImageData(mr,0,0);
  // Short, overlapping scuffs from wiping the silver. Vary their direction
  // and leave the unhandled recesses largely untouched.
  const g=finish.getContext('2d');
  for (let i=0;i<500;i++) {
    const x=random()*w,y=random()*h, angle=random()*Math.PI;
    g.save();g.translate(x,y);g.rotate(angle);
    for (let j=0;j<8;j++) {
      const start=random()*26, z=random()*12;
      g.strokeStyle=random()>.45?'rgba(225,42,250,.08)':'rgba(39,100,234,.10)';
      g.lineWidth=.5+random();
      g.beginPath();g.moveTo(start,z);
      g.quadraticCurveTo(start+15,z+2,start+23+random()*30,z-3);
      g.stroke();
    }
    g.restore();
  }
  const relief=canvas(512,(ctx,W,H) => {
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(shoulder,0,0,W,H);
  },256);
  const map=tex(colour,{srgb:true}), surface=tex(finish), rise=tex(relief);
  for (const t of [map,surface,rise]) t.wrapT=THREE.ClampToEdgeWrapping;
  return new THREE.MeshStandardMaterial({
    name:'旧银地球', map, metalness:1, roughness:1,
    displacementMap:rise, displacementScale:.0038, displacementBias:-.0013,
    bumpMap:surface, bumpScale:.006, roughnessMap:surface, metalnessMap:surface,
  });
}

// Engraved dial: zodiac and calendar, in Latin, as on 18th-century orreries.

const GLYPHS = ['♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓'];
const SIGNS_LA = ['ARIES', 'TAVRVS', 'GEMINI', 'CANCER', 'LEO', 'VIRGO', 'LIBRA', 'SCORPIO', 'SAGITTARIVS', 'CAPRICORNVS', 'AQVARIVS', 'PISCES'];
const MONTHS_LA = ['IANVARIVS', 'FEBRVARIVS', 'MARTIVS', 'APRILIS', 'MAIVS', 'IVNIVS', 'IVLIVS', 'AVGVSTVS', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
export const ENGRAVE_FONTS = ['"IM Fell English SC"', '"IM Fell English"', '"Noto Sans Symbols"'];
const CAPS = '"IM Fell English SC","IM Fell English",Georgia,"Times New Roman",serif';
const FELL = '"IM Fell English",Georgia,"Times New Roman",serif';
const SYMB = '"Noto Sans Symbols","Segoe UI Symbol","Apple Symbols","DejaVu Sans",serif';

// Padded strips allow the calendar to cross 0°, 90°, 180° and 270°
// without losing a letter or day. R is relief, G roughness, B metalness.
function zodiacCalendarFace({rIn,rOut},sunLon,aged) {
  const {width,row,pxPerDegree:x,pxPerUnit:y}=ATLAS;
  const {signs,degrees,months,days}=scaleLayout(sunLon);
  const palette = {
    rim:['#d6a461','#b857eb'], limb:['#d2af74','#9690d3'],
    insert:['#e0c89f','#75df0b'], join:['#50331e','#356795'],
    ink:['#24190f','#19ef0d'], red:['#832a17','#27cf13'],
    bright:['#e9c887','#b562db'], fine:['#48321c','#54b83e'],
  };
  // Individual cast segments have slightly different copper tones.
  const patina=['#ad8048','#b68d56','#ad8555','#b38952','#aa7d4b','#ac8455',
    '#b88d55','#a6804e','#b38a58','#b38950','#a88046','#b38756'];
  function draw(channel) {
    return canvas(width,(g,W,H)=>{
      const random=grain(1728);
      const paint = name => palette[name]?.[channel] ?? (channel ? '#7b93c4' : name);
      const span = (x0,y0,w,h,name) => {
        g.fillStyle=paint(name);
        g.fillRect(x0,y0,w,h);
      };
      for (let q=0;q<4;q++) {
        g.save();
        g.beginPath(); g.rect(0,row*q,W,row); g.clip();
        g.translate(0,(q+.5)*row-(rOut-rIn)*y/2);
        const band=(a,b,finish)=>span(0,a*y,W,(b-a)*y,finish);
        band(-.3,1.8,'rim');
        band(.06,.559,'insert');
        band(1.028,1.48,'limb');
        for(let s=-1;s<4;s++) {
          span(W/2+(s*30-45)*x,.573*y,30*x,.46*y,patina[(q*3+s+12)%12]);
        }
        // Draw the metal beneath the cuts, so wear never changes a reading.
        const surface=channel ? aged.stock.mask : aged.stock.colour;
        g.globalAlpha=channel ? .26 : .37;
        g.save();
        g.beginPath(); g.rect(0,.56*y,W,1.1*y); g.clip();
        for(let i=0;i<4;i++) g.drawImage(surface,i*1024,-q*105,1024,1024);
        g.restore();
        g.globalAlpha=channel ? .08 : .20;
        for(let i=0;i<540;i++) {
          const a=random()*W, b=(.046+random()*1.47)*y;
          span(a,b,4+random()*323,.4+random()*1.1,random()<.5?'bright':'fine');
        }
        g.globalAlpha=1;
        for(const r of [.058,.09,.552,.599,1.021,1.066,1.475]) {
          band(r-.006,r+.006,'join'); band(r+.006,r+.011,'bright');
        }
        // Longitude increases to the right when facing the centre from the rim.
        function at(angle,fn) {
          const delta=((angle-q*90-45+540)%360)-180;
          const u=W/2+delta*x;
          if(u > -460 && u < W+460) fn(u);
        }
        function line(u,start,end,thickness,ink='ink') {
          span(u-thickness*y/2,start*y,thickness*y,(end-start)*y,ink);
        }
        function label(text,u,r,size,font,spacing=0,ink='ink') {
          g.font=(y*size)+'px '+font;
          g.textAlign='center'; g.textBaseline='middle';
          g.fillStyle=paint(ink);
          const metrics=g.measureText(text);
          const baseline=r*y+(metrics.actualBoundingBoxAscent-metrics.actualBoundingBoxDescent)/2;
          if (!spacing) {g.fillText(text,u,baseline);return;}
          // Each letter is struck separately. Small baseline variations are
          // deterministic and shared by the colour and height textures.
          const advance=size*y*spacing;
          let pos=u-(metrics.width+(text.length-1)*advance)/2;
          for(const c of text) {
            const w=g.measureText(c).width;
            g.fillText(c,pos+w/2,baseline+.68*Math.sin(pos*1.4));
            pos+=w+advance;
          }
        }
        // Major cuts every ten degrees, intermediate cuts every five and
        // fine half-degree hairlines outside the one-degree graduation.
        for(const {angle,major,label:value} of degrees) at(angle,u=>{
          const depth=major ? .218 : value ? .18 : .117;
          line(u,1.456-depth,1.456, major ? .023 : value ? .017 : .011);
          line(u+x/2,1.40,1.456,.006,'fine');
          if(value) label(value,u-(angle%30===0 ? 1.05*x : 0),1.151,.146,FELL);
        });
        band(1.451,1.462,'ink');
        band(1.222,1.231,'fine');
        for(const {angle,cardinal} of signs) {
          at(angle,u=>{
            line(u,.574,1.463,cardinal ? .035:.018,cardinal?'red':'ink');
            for(const side of [-1,1]) line(u+side*8,.616,1.009,.006,'fine');
            if(cardinal) {
              g.fillStyle=paint('red');
              g.beginPath(); g.moveTo(u,.668*y);
              g.lineTo(u-12,.812*y); g.lineTo(u,.956*y);
              g.lineTo(u+12,.812*y); g.closePath(); g.fill();
            }
          });
          const index=angle/30;
          at(angle+5.2,u=>label(GLYPHS[index]+'\ufe0e',u,.81,.326,SYMB));
          at(angle+17.15,u=>label(SIGNS_LA[index],u,.807,.194,CAPS,.29));
        }
        for(const {day,angle} of days) at(angle,u=>{
          const first=day===1, tenth=day%10===0;
          line(u,first ? .095:tenth ? .395:day%5===0 ? .427 : .459,.54,
            first ? .019:tenth ? .014:.008);
          if(tenth) label(String(day),u,.346,.085,FELL);
        });
        months.forEach((angle,i)=>at(angle,u=>label(MONTHS_LA[i],u,.202,.153,CAPS,.16)));
        g.restore();
      }
      if (!channel) rub(g,W,aged.glaze,429,.98,H);
    },4*row);
  }
  return {color:draw(0),mr:draw(1)};
}

// Only the non-casting paper needs a broad penumbra. Probe the shadow
// comparison texture at several depths along the light ray and filter
// wider as the blocker rises. Use a stable kernel in light space for video.
function paperShadows(shader) {
  const original = THREE.ShaderChunk.shadowmap_pars_fragment;
  const signature = 'float getShadow( sampler2DShadow';
  const start = original.indexOf('vec2 radius = shadowRadius', original.indexOf(signature));
  const end = original.indexOf(') * 0.2;',start);
  if (start < 0 || end < 0) return; // future Three versions keep their standard PCF
  const filter = `
    vec3 p = shadowCoord.xyz;
    float distant = 0.;
    for (int i=1; i<=4; i++) {
      distant += 1. - texture(shadowMap, p - vec3(0.,0.,.038*float(i)));
    }
    vec2 radius = texelSize * (1.15 + 1.25*distant);
    shadow = 0.;
    for (int i=0; i<16; i++) {
      vec2 offset = vogelDiskSample(i,16,0.) * radius;
      shadow += texture(shadowMap, vec3(p.xy + offset, p.z));
    }
    shadow *= .0625;
  `;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <shadowmap_pars_fragment>', original.slice(0,start)+filter+original.slice(end+8))
    .replace(' + reflectedLight.indirectDiffuse;', ' + 0.39 * reflectedLight.indirectDiffuse;');
}

export function createMaterials(renderer) {
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const sources = new WeakMap();
  const tex = (c, { repeat = 1, srgb = false } = {}) => {
    // Clones preserve the source GPU allocation while allowing independent UVs.
    if (!sources.has(c)) sources.set(c, new THREE.CanvasTexture(c));
    const t = sources.get(c).clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.anisotropy = aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const lin = linearBrush();
  const { stock, wheel, glaze } = weathering();

  function alloy(surface, repeat, offset, options = {}, rotation = 0) {
    const fit = (src, srgb) => {
      const t = tex(src, { srgb });
      t.repeat.set(repeat, repeat);
      t.offset.set(offset, offset);
      t.rotation = rotation;
      return t;
    };
    const mask = fit(surface.mask, false);
    return new THREE.MeshStandardMaterial({
      map: fit(surface.colour, true), metalness: 1, roughness: 1,
      bumpMap: mask, bumpScale: .012, roughnessMap: mask, metalnessMap: mask,
      ...options,
    });
  }
  // The cap UVs are the shape coordinates. Rotate the baked surface per wheel
  // so two equal brass blanks show different patches at their contact point.
  let wheelIndex = 0;
  const brassDisc = (r, cut = false) => alloy(cut ? wheel : stock,
    1 / (2 * r * 1.02), .5, {}, cut ? ++wheelIndex * 2.39996 : 0);
  const brassLinear = alloy(stock, .54, 0);
  const brassDark = alloy(stock, .73, .33, { color: '#967e68', roughness: 1.18 });
  const iron = new THREE.MeshStandardMaterial({ color: '#252925', metalness: 0.8, roughness: 0.49, roughnessMap: tex(lin, { repeat: 3 }) });
  const timber = tex(woodTexture(), { srgb: true });
  timber.repeat.set(9, 1);
  const wood = new THREE.MeshStandardMaterial({ map: timber, roughness: .59, metalness: 0 });
  const bead = alloy(stock, 1, 0, { color: '#b5ac92', roughness: 1.25 });
  for (const map of [bead.map, bead.roughnessMap]) map.repeat.set(19, .19);

  const paint = (colors, o = {}) => {
    const ball = paintedTexture(colors, o);
    rub(ball.getContext('2d'), ball.width, glaze, 557, .95, ball.height);
    const t = tex(ball, { srgb: true });
    t.wrapT = THREE.ClampToEdgeWrapping;
    return new THREE.MeshStandardMaterial({ color: '#f1e2c9', map: t, roughness: 0.49, metalness: 0 });
  };
  // SphereGeometry +X corresponds to the middle of the UV sheet. The
  // opposite half wraps continuously through the seam at u = 0 and 1.
  const lunarPaint = canvas(1024, (g, w, h) => {
    g.fillStyle = '#211f22'; // blue-black lacquer
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#e6cc9a'; // ivory enamel
    g.fillRect(w / 4, 0, w / 2, h);
    rub(g, w, glaze, 1719, .78, h);
  }, 512);
  const lunarMap = tex(lunarPaint, { srgb: true });
  lunarMap.wrapT = THREE.ClampToEdgeWrapping;
  const lunarBall = new THREE.MeshStandardMaterial({
    map: lunarMap, metalness: .08, roughness: .51,
    // A small fill on the ivory prevents the display lights from obscuring it.
    emissive: 0xffffff, emissiveMap: lunarMap, emissiveIntensity: .18,
  });
  const silver = paint(['#8b8780','#756f69','#9a978e']);
  silver.metalness=.77; silver.roughness=.36;
  const ivory = paint(['#dfc799','#d3b689','#f0d8af']);
  ivory.roughness=.28;
  const lacquer = paint(['#922f1b','#6f2115','#b44323']);
  lacquer.roughness=.31;
  const looks = {
    moon: { ball: lunarBall },
    mercury: { ball: silver },
    venus: { ball: ivory },
    // A gilt ball for the Sun, as on period orreries: brighter gold, a touch smoother.
    sun: { ball: new THREE.MeshStandardMaterial({ color: '#ffca59', metalness: .98, roughness: .185, envMapIntensity: 1.62, roughnessMap: tex(lin) }) },
    mars: { ball: lacquer },
    jupiter: { ball: paint(['#be844a', '#b38f66', '#e0cba6', '#894f28'], { bands: true }) },
    saturn: {
      ball: paint(['#d2a65e', '#c8a164', '#e7c586']),
      ring: new THREE.MeshStandardMaterial({ color:'#ba8548', metalness:.86, roughness:.41, roughnessMap:tex(lin) }),
    },
  };
  const globe = silverGlobe(tex);

  // Match the ink, cut depth and metal response on the turned surface.
  const faceMaterial = (face) => {
    const fit = (c, srgb) => {
      const t = tex(c, { srgb });
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      return t;
    };
    const mr = fit(face.mr, false);
    return new THREE.MeshStandardMaterial({ map: fit(face.color, true), metalnessMap: mr, roughnessMap: mr, metalness: .91, roughness: .87, bumpMap: mr, bumpScale: .005 });
  };

  return {
    bright: bead,
    inlay(r) {
      const enamel = chart(r);
      const g = enamel.getContext('2d');
      g.resetTransform();
      rub(g, enamel.width, glaze, 791, 1.42);
      const relief = tex(stock.mask, { repeat: 3 });
      const paper = new THREE.MeshStandardMaterial({
        map: tex(enamel, { srgb: true }), color: 0xe3d8c9, metalness: .012, roughness: .93,
        bumpMap: relief, bumpScale: .009,
      });
      paper.onBeforeCompile = paperShadows;
      return paper;
    },
    wheelFinish: (r) => [brassDisc(r, true), brassLinear],
    brassDisc, brassLinear, brassDark, iron, steel: iron, blued: iron, wood, globe, looks,
    /** Engraved faces need radii (and, for the calendar, the Sun's longitude per day). */
    faces({ zodiac }, sunLon) {
      return { zodiacFace: faceMaterial(zodiacCalendarFace(zodiac, sunLon, { stock, glaze })) };
    },
  };
}
