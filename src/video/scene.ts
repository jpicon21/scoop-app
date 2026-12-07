// The share video's scene: a cartoon reporter hops in with the day's paper, opens it, reads, does a double take,
// turns it round to show the camera, and the camera pushes in on the page with the player's score, where a FILED
// stamp lands. Three.js, toon-shaded with ink outlines. `frame(t)` draws the moment `t` seconds in, so the same
// scene plays live, records, or renders any still.
import * as THREE from 'three';
import { BG, INK, PRESS, backdrop, coverPage, fillerPage, filedStamp, frameOverlay, pressCard, scorePage, type VideoData } from './pages';

/** The video's length, in seconds. */
export const DURATION = 7.5;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** 0 → 1 as t goes a → b. */
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const ease = (x: number) => x * x * (3 - 2 * x);
const easeOut = (x: number) => 1 - (1 - x) ** 3;
/** Past the mark and back: for things that land. */
const overshoot = (x: number) => { const c = 1.9; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export function createScene(canvas: HTMLCanvasElement, data: VideoData) {
  const W = canvas.width, H = canvas.height;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.autoClear = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 60);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xb8ad98, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 2.1);
  sun.position.set(2.5, 5, 6);
  scene.add(sun);

  const disposables: { dispose(): void }[] = [renderer];
  const tex = (c: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    disposables.push(t);
    return t;
  };

  // Three flat tones, for the cartoon shading.
  const ramp = new THREE.DataTexture(new Uint8Array([120, 120, 120, 255, 205, 205, 205, 255, 255, 255, 255, 255]), 3, 1);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.needsUpdate = true;
  disposables.push(ramp);
  const toon = (color: string) => { const m = new THREE.MeshToonMaterial({ color, gradientMap: ramp }); disposables.push(m); return m; };
  const ink = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
  const flat = (color: string) => { const m = new THREE.MeshBasicMaterial({ color }); disposables.push(m); return m; };
  disposables.push(ink);

  /** A mesh with its ink outline: the same shape, a little bigger, drawn inside out behind it. */
  const part = (geo: THREE.BufferGeometry, mat: THREE.Material, outline = 0.035) => {
    disposables.push(geo);
    const g = new THREE.Group(), m = new THREE.Mesh(geo, mat);
    g.add(m);
    if (outline) {
      geo.computeBoundingSphere();
      const o = new THREE.Mesh(geo, ink);
      o.scale.setScalar(1 + outline / Math.max(0.05, geo.boundingSphere!.radius));
      g.add(o);
    }
    return g;
  };

  // ---------------------------------------------------------------- backdrop and floor
  const back = new THREE.Mesh(new THREE.PlaneGeometry(9, 16), new THREE.MeshBasicMaterial({ map: tex(backdrop()) }));
  back.position.set(0, 1.6, -3.2);
  scene.add(back);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.85, 40), new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.16 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.002;
  scene.add(shadow);

  // ---------------------------------------------------------------- the reporter
  const SKIN = '#f3c9a2', COAT = '#c9a36a', HAT = '#4a4640', TROUSER = '#3b3a44';
  const guy = new THREE.Group();
  scene.add(guy);

  for (const sx of [-1, 1]) {
    const leg = part(new THREE.CylinderGeometry(0.11, 0.1, 0.5, 16), toon(TROUSER));
    leg.position.set(0.17 * sx, 0.27, 0);
    const shoe = part(new THREE.SphereGeometry(0.15, 20, 14), toon('#2a2622'));
    shoe.scale.set(1, 0.55, 1.5);
    shoe.position.set(0.17 * sx, 0.07, 0.07);
    guy.add(leg, shoe);
  }
  const body = new THREE.Group();
  guy.add(body);
  const coat = part(new THREE.CylinderGeometry(0.36, 0.5, 0.95, 28), toon(COAT), 0.04);
  coat.position.y = 0.93;
  const shoulders = part(new THREE.SphereGeometry(0.4, 28, 18), toon(COAT), 0.04);
  shoulders.scale.set(1.08, 0.55, 0.9); // low enough that the mouth clears them when he looks down
  shoulders.position.y = 1.3;
  const belt = part(new THREE.CylinderGeometry(0.435, 0.45, 0.08, 28), toon('#8a6a3a'), 0);
  belt.position.y = 0.86;
  const shirt = part(new THREE.SphereGeometry(0.16, 16, 12), toon('#fbf8f0'), 0);
  shirt.scale.set(1, 1.1, 0.5);
  shirt.position.set(0, 1.24, 0.3); // its top below the chin: any higher and it reads as a white moustache
  const tie = part(new THREE.ConeGeometry(0.07, 0.3, 4), toon(PRESS), 0);
  tie.rotation.x = Math.PI;
  tie.position.set(0, 1.24, 0.385);
  body.add(coat, shoulders, belt, shirt, tie);

  const head = new THREE.Group();
  head.position.y = 1.78;
  body.add(head);
  const skull = part(new THREE.SphereGeometry(0.36, 32, 24), toon(SKIN), 0.035);
  skull.scale.set(1, 0.95, 0.95);
  head.add(skull);
  for (const sx of [-1, 1]) {
    const ear = part(new THREE.SphereGeometry(0.08, 14, 10), toon(SKIN), 0.02);
    ear.position.set(0.36 * sx, -0.02, 0);
    head.add(ear);
  }
  const nose = part(new THREE.SphereGeometry(0.075, 16, 12), toon('#eab08a'), 0.018);
  nose.position.set(0, -0.06, 0.36);
  head.add(nose);
  const eyes: THREE.Group[] = [], pupils: THREE.Mesh[] = [], brows: THREE.Mesh[] = [];
  for (const sx of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(0.135 * sx, 0.06, 0.3);
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 14), flat('#ffffff'));
    white.scale.set(1, 1.15, 0.5);
    const rim = new THREE.Mesh(white.geometry, ink);
    rim.scale.set(1.14, 1.3, 0.5);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 10), flat(INK));
    pupil.position.z = 0.04;
    eye.add(rim, white, pupil);
    disposables.push(white.geometry, pupil.geometry);
    head.add(eye);
    eyes.push(eye); pupils.push(pupil);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.035, 0.03), flat(INK));
    disposables.push(brow.geometry);
    brow.position.set(0.135 * sx, 0.2, 0.31);
    head.add(brow);
    brows.push(brow);
  }
  // Two mouths, swapped by mood: a grin and a round "oh".
  const grin = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.02, 8, 20, Math.PI), flat(INK));
  grin.rotation.z = Math.PI; // the half ring's open side up: a smile
  grin.position.set(0, -0.18, 0.3);
  const oh = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), flat('#5a1a14'));
  oh.scale.set(1, 1.2, 0.4);
  oh.position.set(0, -0.2, 0.31);
  disposables.push(grin.geometry, oh.geometry);
  head.add(grin, oh);

  const hat = new THREE.Group();
  hat.position.y = 0.24;
  hat.rotation.z = -0.08;
  const brim = part(new THREE.CylinderGeometry(0.56, 0.56, 0.04, 32), toon(HAT), 0.03);
  const crown = part(new THREE.CylinderGeometry(0.3, 0.36, 0.3, 28), toon(HAT), 0.03);
  crown.position.y = 0.16;
  const band = part(new THREE.CylinderGeometry(0.368, 0.372, 0.09, 28), toon(PRESS), 0);
  band.position.y = 0.065;
  const card = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.13), new THREE.MeshBasicMaterial({ map: tex(pressCard()) }));
  card.position.set(0.2, 0.13, 0.33);
  card.rotation.set(-0.1, 0.5, -0.15);
  disposables.push(card.geometry, card.material as THREE.Material);
  hat.add(brim, crown, band, card);
  head.add(hat);

  // Arms: a sleeve stretched from each shoulder to its hand, and a mitten hand.
  const sleeveGeo = new THREE.CylinderGeometry(0.095, 0.085, 1, 14);
  const arms = [-1, 1].map((sx) => {
    const sleeve = part(sleeveGeo, toon(COAT), 0.03);
    const hand = part(new THREE.SphereGeometry(0.105, 18, 14), toon(SKIN), 0.025);
    guy.add(sleeve, hand);
    return { sx, sleeve, hand };
  });
  const UP = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3();
  const reach = (limb: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) => {
    v.subVectors(b, a);
    const len = v.length();
    limb.position.copy(a).addScaledVector(v, 0.5);
    limb.quaternion.setFromUnitVectors(UP, v.normalize());
    limb.scale.set(1, len, 1);
  };

  // ---------------------------------------------------------------- the newspaper
  // Two pages hinged at the spine (x = 0). Its outside faces the camera, its inside the reader, until he turns it.
  const PW = 0.62, PH = PW * (1200 / 848);
  const paper = new THREE.Group();
  guy.add(paper);
  // A page lying toward +x from the spine, and one lying toward −x.
  const geoPos = new THREE.PlaneGeometry(PW, PH), geoNeg = new THREE.PlaneGeometry(PW, PH);
  geoPos.translate(PW / 2, 0, 0);
  geoNeg.translate(-PW / 2, 0, 0);
  disposables.push(geoPos, geoNeg);
  const face = (c: HTMLCanvasElement) => { const m = new THREE.MeshBasicMaterial({ map: tex(c) }); disposables.push(m); return m; };
  const rimMat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.DoubleSide });
  disposables.push(rimMat);
  /** A page hinged at the spine: `out` is printed on the side toward the camera (+z), `inn` on the reader's side. */
  const page = (out: HTMLCanvasElement, inn: HTMLCanvasElement, isLeft: boolean) => {
    const hinge = new THREE.Group();
    const front = new THREE.Mesh(isLeft ? geoNeg : geoPos, face(out));
    front.position.z = 0.002;
    // The other side: the opposite-lying page turned half round lands on this one, facing away.
    const backSide = new THREE.Mesh(isLeft ? geoPos : geoNeg, face(inn));
    backSide.rotation.y = Math.PI;
    backSide.position.z = -0.002;
    const rim = new THREE.Mesh(isLeft ? geoNeg : geoPos, rimMat);
    rim.scale.set(1.012, 1.01, 1);
    hinge.add(rim, front, backSide);
    return hinge;
  };
  // Left page: the cover outside (what the camera sees while it's folded), filler inside.
  // Right page: filler outside, the score inside (toward the reader, then toward the camera once he turns it).
  const left = page(coverPage(data), fillerPage(21, 'Inside today'), true);
  const right = page(fillerPage(7, 'Sports'), scorePage(data), false);
  paper.add(left, right);

  // The FILED stamp, on the score page.
  const stamp = new THREE.Mesh(new THREE.PlaneGeometry(0.23, 0.115), new THREE.MeshBasicMaterial({ map: tex(filedStamp()), transparent: true, side: THREE.DoubleSide }));
  disposables.push(stamp.geometry, stamp.material as THREE.Material);
  stamp.position.set(PW * 0.76, PH * 0.06, -0.006); // on the lines under the byline box, at the top-left of the first section
  stamp.rotation.set(0, Math.PI, -0.16);
  right.add(stamp);

  // ---------------------------------------------------------------- the frame over it all
  const hud = new THREE.Scene(), hudCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const frameMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: tex(frameOverlay(W, H)), transparent: true }));
  disposables.push(frameMesh.geometry, frameMesh.material as THREE.Material);
  hud.add(frameMesh);

  const hands = [new THREE.Vector3(), new THREE.Vector3()], shoulder = new THREE.Vector3(), look = new THREE.Vector3();

  function frame(t: number) {
    // The beats.
    const hop = span(t, 0, 0.75), open = ease(span(t, 1.5, 2.4)), gasp = span(t, 2.75, 3.05), turn = ease(span(t, 3.3, 4.15));
    const push = ease(span(t, 4.2, 5.3)), stampIn = span(t, 5.55, 5.8);
    const settled = t > 0.75 ? 1 : 0;

    // He hops in from below, then bobs as he breathes; a little jump at the double take.
    const jump = Math.sin(clamp01(span(t, 2.78, 3.2)) * Math.PI) * 0.16;
    guy.position.y = mix(-3.2, 0, overshoot(hop)) + jump;
    const squash = 1 + Math.sin(clamp01(span(t, 0.62, 1.05)) * Math.PI) * -0.07;
    guy.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
    body.position.y = Math.sin(t * 2.6) * 0.012 * settled;
    shadow.scale.setScalar(clamp01(1 - Math.abs(guy.position.y) * 0.5));

    // The paper: folded (the right page tucked behind the left), then open, then turned to face the camera.
    const fold = (1 - open) * (Math.PI - 0.04);
    right.rotation.y = fold;
    left.rotation.y = 0;
    paper.rotation.set(mix(-0.12, 0.06, turn), turn * Math.PI, 0);
    const lift = turn * 0.12 + Math.sin(turn * Math.PI) * 0.32;
    paper.position.set(mix(PW / 2, 0, open), 0.98 + lift + body.position.y, mix(0.62, 0.74, open) + Math.sin(turn * Math.PI) * 0.12);

    // Hands on the paper's outer edges, wherever they are; sleeves from the shoulders to them.
    paper.updateMatrixWorld(true);
    guy.updateMatrixWorld(true);
    const edge = (hinge: THREE.Group, sx: number, i: number) => {
      hands[i].set(sx * PW * 1.08, -PH * 0.5, 0);
      hinge.localToWorld(hands[i]);
      guy.worldToLocal(hands[i]);
    };
    // Folded, both hands hold the one visible page's two edges.
    if (open < 0.5) { hands[0].set(-PW * 1.08, -PH * 0.5, 0); hands[1].set(PW * 0.08, -PH * 0.5, 0); for (const h of hands) { paper.localToWorld(h); guy.worldToLocal(h); } }
    else { edge(left, -1, 0); edge(right, 1, 1); }
    if (open >= 0.5 && open < 1) { // ease the right hand across as it opens
      const k = (open - 0.5) * 2;
      v.set(PW * 0.08, -PH * 0.5, 0); paper.localToWorld(v); guy.worldToLocal(v);
      hands[1].lerpVectors(v, hands[1], ease(k));
    }
    // To turn the paper he tosses it: the hands let go (up and out, ta-da), it spins, and they catch it again.
    // Once it's turned, its left page is on his right, so each hand catches the edge now on its own side.
    const order = turn > 0.5 ? [1, 0] : [0, 1], free = Math.sin(turn * Math.PI);
    arms.forEach((a, i) => {
      const h = a.hand.position.copy(hands[order[i]]);
      if (free > 0) h.lerp(v.set(0.78 * a.sx, 1.2 + body.position.y, 0.5), free);
      shoulder.set(0.37 * a.sx, 1.36 + body.position.y, 0.05);
      reach(a.sleeve, shoulder, h);
    });

    // The face: reading eyes down at the page, a blink, then wide eyes and an "oh", then a grin at the camera.
    const reading = ease(span(t, 1.0, 1.4)) * (1 - ease(span(t, 3.4, 3.9)));
    const wow = ease(gasp) * (1 - ease(span(t, 3.5, 3.9)));
    const blink = Math.max(Math.sin(clamp01(span(t, 2.05, 2.25)) * Math.PI), Math.sin(clamp01(span(t, 6.3, 6.5)) * Math.PI));
    head.rotation.x = reading * 0.22 - wow * 0.12 + Math.sin(t * 1.7) * 0.015;
    head.rotation.z = Math.sin(t * 1.3) * 0.03 + turn * 0.1 * (1 - push);
    head.position.y = 1.78 + wow * 0.05;
    hat.position.y = 0.24 + Math.sin(clamp01(span(t, 2.8, 3.35)) * Math.PI) * 0.16; // the hat jumps too
    eyes.forEach((e) => e.scale.set(1 + wow * 0.3, (1 + wow * 0.35) * (1 - blink * 0.9), 1));
    pupils.forEach((p) => { p.position.y = -0.045 * reading; p.scale.setScalar(1 - wow * 0.3); });
    brows.forEach((b, i) => { b.position.y = 0.2 + wow * 0.09; b.rotation.z = (i ? -1 : 1) * (0.12 - wow * 0.3); });
    oh.visible = wow > 0.4;
    grin.visible = !oh.visible;

    // The stamp drops onto the page.
    stamp.visible = stampIn > 0;
    stamp.scale.setScalar(mix(2.6, 1, easeOut(stampIn)));
    (stamp.material as THREE.MeshBasicMaterial).opacity = clamp01(stampIn * 2) * 0.92;

    // The camera: the whole reporter, then in on the score page (the right page, now on the camera's left).
    right.updateMatrixWorld(true);
    look.set(PW / 2, 0, 0);
    right.localToWorld(look);
    const shake = stampIn > 0 ? Math.sin(t * 90) * 0.012 * (1 - clamp01(span(t, 5.78, 6.05))) : 0;
    // Framed for the space above the band at the foot: the reporter fills most of it, then the page nearly all of it
    // (it's read on a phone).
    camera.position.set(mix(0, look.x, push) + shake, mix(1.3, look.y - 0.047, push), mix(6.9, look.z + 2.19, push));
    camera.lookAt(mix(0, look.x, push) + shake, mix(1.05, look.y - 0.047, push), mix(0, look.z, push));

    renderer.clear();
    renderer.render(scene, camera);
    renderer.clearDepth();
    renderer.render(hud, hudCam);
  }

  return {
    frame,
    dispose() { for (const d of disposables) d.dispose(); renderer.forceContextLoss(); },
  };
}
