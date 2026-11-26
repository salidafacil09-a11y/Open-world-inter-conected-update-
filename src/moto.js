// La moto del mundo grande (2026-11): una de cross (como la Sanchez de los GTA), verde militar desaturado.
//   Se sube con el botón de recoger (T, como los objetos del refugio) y se baja con ese o con Usar (E).
//   Se lleva como a la protagonista: el joystick (o WASD) marca hacia dónde ir según la cámara (que es libre, como a
//   pie): la moto gira hacia ahí con su radio de giro y acelera según cuánto lo empujes; hacia atrás frena (y, contra
//   una pared, marcha atrás). Correr: el motor a tope. Saltar: un salto.
//   Suspensión de verdad: cada rueda con su muelle y su amortiguador (la horquilla se hunde, el basculante sube y el
//   amortiguador se comprime), el chasis cabecea y rebota, despega en los cambios de rasante y hace tope al caer.
//   El suelo se nota: asfalto liso, vereda con bordillos, tierra, pasto, arena (frena y se va de lado), roca, ceniza
//   y agua; cada uno con sus baches, su ruido, su polvo, su temblor de cámara y (en el teléfono) su vibración.
//   Parada, apoya el pie izquierdo en el suelo (pose 'moto' con storyU = el pie); andando, los dos en las estriberas.
//   main.js: grab (la entrada, antes que el combate), update (en vez de player.update) y pose (tras player.apply).
(function () {
  'use strict';
  const G = window.Game = window.Game || {};
  const U = () => G.Util;
  const WB = 1.46, L2 = WB / 2, RF = 0.37, RR = 0.355, HEAD = { y: 1.03, z: 0.5 };
  const FL = Math.hypot(HEAD.y - RF, L2 - HEAD.z), RAKE = Math.atan2(L2 - HEAD.z, HEAD.y - RF);
  const PIV = { y: 0.42, z: -0.14 }, LS = Math.hypot(L2 + PIV.z, PIV.y - RR);
  const VMAX = 24, VMAX_RUN = 33, ACC = 7.2, BRAKE = 13, VREV = 2.6;
  // la suspensión (por unidad de masa): hundimiento en parado, recorridos, muelle y amortiguador
  const GRAV = 9.8 * 1.5, SAG = 0.09, TRAV_F = 0.27, TRAV_R = 0.29, K = GRAV / (2 * SAG), CD = 5.6, RG2 = 0.34;
  // verde bosque desaturado, de ejército
  const GREEN = 0x4d5842, GREEN2 = 0x5c6650, GREEN_D = 0x363e30, BLACK = 0x1b1b1b, DARK = 0x2f3130, METAL = 0x7b7e80, STEN = 0xb9b6a0;
  // (dónde va sentada: el origen de la protagonista, en la moto; medido con los huesos)
  const RIDER = { x: 0, y: 0.18, z: -0.125 };
  // los puños del manillar (en el marco de la dirección) y las estriberas (en el de la moto)
  const GRIP = { x: 0.36, y: 0.17, z: -0.1 }, PEG = { x: 0.2, y: 0.36, z: -0.08 };
  // los suelos: baches (alto y frecuencia), rozamiento, tope de velocidad, polvo y cuánto se nota (ruido y temblor)
  const SURF = {
    asfalto: { amp: 0.006, f: 1.1, drag: 0, vk: 1, dust: null, rough: 0.15 },
    ruta: { amp: 0.014, f: 0.9, drag: 0.1, vk: 1, dust: null, rough: 0.3 },
    vereda: { amp: 0.01, f: 1.6, drag: 0.1, vk: 1, dust: null, rough: 0.3 },
    tierra: { amp: 0.035, f: 1.4, drag: 0.35, vk: 0.95, dust: 0x9a8a6c, rough: 0.7 },
    pasto: { amp: 0.03, f: 1.1, drag: 0.55, vk: 0.9, dust: 0x7f8160, rough: 0.6 },
    arena: { amp: 0.028, f: 0.8, drag: 2.0, vk: 0.68, dust: 0xc9b98f, rough: 0.55, wob: 0.18 },
    roca: { amp: 0.06, f: 1.9, drag: 0.6, vk: 0.8, dust: 0x8d8a82, rough: 1.0 },
    ceniza: { amp: 0.03, f: 1.2, drag: 0.45, vk: 0.92, dust: 0x5d5955, rough: 0.6 },
    agua: { amp: 0.025, f: 0.7, drag: 3.2, vk: 0.32, dust: 0xd8e2e2, rough: 0.5, wob: 0.1 }
  };

  let scene = null, model = null, prop = null, riding = false, rider = null, prevCur = -1, dust = null;
  const st = {
    x: 0, z: 0, h: 0, v: 0, steer: 0, lean: 0, y: 0, vy: 0, pitch: 0, pv: 0, sF: SAG, sR: SAG, sFv: 0, sRv: 0, cF: 0, cR: 0,
    air: false, airT: 0, spinF: 0, spinR: 0, thr: 0, brk: 0, rpm: 1200, fallen: 0, foot: 1, park: 1, stuckT: 9, surf: 'pasto', vibT: 0, dustAcc: 0
  };
  const inp = { gas: 0, brk: 0, steer: 0, run: false, jump: false, use: false, rev: false };
  const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), XA = new THREE.Vector3(1, 0, 0);

  // ---------------- el modelo ----------------
  const BOXG = () => new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  function beam(M, a, b, w, c, d) {
    const v = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = v.length(), q = new THREE.Quaternion().setFromUnitVectors(UP, v.normalize());
    const B = BOXG(), m4 = new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, new THREE.Vector3(w, L, d || w));
    M.add(B, m4, c); B.dispose();
  }
  // una rueda de cross: la cubierta (un aro) con tacos, la llanta, el disco de freno, el buje y los radios
  function wheel(M, r, disc) {
    const TO = new THREE.TorusGeometry(r - 0.06, 0.062, 6, 20).toNonIndexed(), CY = new THREE.CylinderGeometry(1, 1, 1, 14).toNonIndexed(), B = BOXG();
    const m4 = new THREE.Matrix4(), qy = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2), qz = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
    m4.compose(new THREE.Vector3(), qy, new THREE.Vector3(1, 1, 2.0)); M.add(TO, m4, BLACK);
    // los tacos (se ven girar y le dan la silueta de cross)
    for (let k = 0; k < 16; k++) {
      const a = k / 16 * Math.PI * 2;
      m4.compose(new THREE.Vector3(0, Math.cos(a) * (r - 0.005), Math.sin(a) * (r - 0.005)), new THREE.Quaternion().setFromAxisAngle(XA, -a), new THREE.Vector3(0.15, 0.035, 0.06));
      M.add(B, m4, 0x161616);
    }
    const discAt = (rad, w, c, x) => { m4.compose(new THREE.Vector3(x || 0, 0, 0), qz, new THREE.Vector3(rad, w, rad)); M.add(CY, m4, c); };
    discAt(r - 0.105, 0.04, 0x4a4c4e);         // la llanta
    discAt(r - 0.13, 0.014, 0x232425);         // (el hueco entre los radios)
    discAt(0.075, 0.2, METAL);                 // el buje
    if (disc) discAt(disc, 0.012, 0x9a9c9e, 0.075);   // el disco de freno (a la izquierda)
    for (let k = 0; k < 12; k++) M.box(0, 0, 0, 0.025, (r - 0.11) * 2, 0.01, 0x8a8c8e, 0, null, k * Math.PI / 12, 0);
    TO.dispose(); CY.dispose(); B.dispose();
  }
  function build() {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const mesh = (fn) => { const M = new G.Mesher(); fn(M); const m = new THREE.Mesh(M.build(), mat); m.castShadow = true; m.receiveShadow = true; return m; };
    const root = new THREE.Group(), body = new THREE.Group();
    root.name = 'moto';
    root.add(body);
    // el cuadro, el motor (con aletas), el radiador, el depósito, el asiento, los plásticos, el escape y el portaequipaje
    body.add(mesh((M) => {
      M.box(0, 0.42, -0.02, 0.25, 0.3, 0.4, DARK);                                   // el cárter
      for (let k = 0; k < 5; k++) M.box(0, 0.6 + k * 0.035, 0.07, 0.24 - k * 0.01, 0.018, 0.22, 0x545658);   // las aletas del cilindro
      M.box(0, 0.79, 0.08, 0.17, 0.06, 0.18, 0x3c3e40);
      M.cyl(0.135, 0.4, 0.0, 0.1, 0.1, 0.05, 0x3a3c3e, 10, null, 0, 0, Math.PI / 2);   // la tapa del embrague
      M.cyl(-0.135, 0.4, -0.06, 0.08, 0.08, 0.05, 0x3a3c3e, 10, null, 0, 0, Math.PI / 2);
      beam(M, [0, HEAD.y, HEAD.z], [0, 0.38, 0.2], 0.055, 0x3b3d3a);                 // el cuadro
      beam(M, [0.05, HEAD.y - 0.02, HEAD.z - 0.02], [0.08, 0.92, -0.2], 0.045, 0x3b3d3a);
      beam(M, [-0.05, HEAD.y - 0.02, HEAD.z - 0.02], [-0.08, 0.92, -0.2], 0.045, 0x3b3d3a);
      beam(M, [0.08, 0.92, -0.2], [0.08, 0.44, -0.15], 0.045, 0x3b3d3a);
      beam(M, [-0.08, 0.92, -0.2], [-0.08, 0.44, -0.15], 0.045, 0x3b3d3a);
      beam(M, [0, 0.38, 0.2], [0, 0.3, -0.05], 0.05, 0x3b3d3a);                       // la cuna bajo el motor
      for (const s of [-1, 1]) beam(M, [s * 0.08, 0.92, -0.2], [s * 0.07, 1.0, -0.85], 0.035, 0x3b3d3a);   // el subchasis
      M.box(0, 0.76, 0.42, 0.24, 0.26, 0.05, 0x2a2c2a, 0, null, -0.3, 0);             // el radiador
      M.box(0, 0.99, 0.22, 0.29, 0.2, 0.44, GREEN, 0, null, -0.12, 0);              // el depósito
      M.cyl(0, 1.1, 0.3, 0.04, 0.04, 0.03, 0x262626, 8);                            // (el tapón)
      for (const s of [-1, 1]) M.box(s * 0.165, 0.9, 0.34, 0.05, 0.28, 0.42, GREEN2, s * 0.18, null, -0.15, 0);   // los alerones
      for (const s of [-1, 1]) M.box(s * 0.19, 0.92, 0.36, 0.01, 0.07, 0.16, STEN, s * 0.18, null, -0.15, 0);     // (la plantilla pintada)
      M.box(0, 1.05, -0.3, 0.27, 0.1, 0.82, BLACK, 0, null, -0.05, 0);              // el asiento
      for (const s of [-1, 1]) M.box(s * 0.14, 0.86, -0.4, 0.05, 0.24, 0.42, GREEN, 0, null, -0.1, 0);  // los laterales
      for (const s of [-1, 1]) M.box(s * 0.166, 0.87, -0.4, 0.008, 0.12, 0.16, STEN);                     // (el número, en blanco sucio)
      M.box(0, 1.04, -0.94, 0.22, 0.06, 0.64, GREEN, 0, null, 0.26, 0);             // el guardabarros de atrás
      M.box(0, 0.98, -0.64, 0.26, 0.16, 0.18, GREEN_D, 0, null, 0.2, 0);
      M.box(0, 1.13, -1.2, 0.08, 0.05, 0.03, 0x7a1510);                              // el piloto (tapado de barro)
      // el portaequipaje con un bidón
      for (const s of [-1, 1]) beam(M, [s * 0.12, 1.08, -0.62], [s * 0.12, 1.16, -1.05], 0.025, 0x2b2d2b);
      M.box(0, 1.15, -0.85, 0.27, 0.02, 0.42, 0x2b2d2b);
      M.box(0, 1.3, -0.88, 0.17, 0.28, 0.32, GREEN_D); M.box(0, 1.46, -0.8, 0.04, 0.04, 0.06, 0x2a2a2a);
      // el escape: sube por la derecha (con su protector)
      beam(M, [-0.09, 0.62, 0.15], [-0.15, 0.48, 0.05], 0.05, 0x5a5650);
      beam(M, [-0.15, 0.48, 0.05], [-0.17, 0.72, -0.25], 0.05, 0x5a5650);
      M.cyl(-0.18, 0.86, -0.58, 0.07, 0.065, 0.5, 0x2f302e, 10, null, Math.PI / 2 - 0.3, 0, 0);
      M.box(-0.24, 0.8, -0.38, 0.02, 0.13, 0.3, 0x3d3f3c, 0, null, -0.3, 0);
      for (const s of [-1, 1]) M.box(s * 0.2, 0.36, -0.08, 0.13, 0.03, 0.05, METAL); // las estriberas
      M.box(0.06, 0.44, -0.08, 0.02, 0.02, 0.25, 0x454545);                          // la palanca de cambios
    }));
    // la dirección: inclinada (lanzamiento); dentro, el giro del manillar; y la botella de la horquilla, que se hunde
    const head = new THREE.Group();
    head.position.set(0, HEAD.y, HEAD.z); head.rotation.x = -RAKE;
    const steer = new THREE.Group();
    head.add(steer); body.add(head);
    steer.add(mesh((M) => {
      for (const s of [-1, 1]) M.cyl(s * 0.1, -0.2, 0, 0.033, 0.033, 0.46, 0xb4b6b8, 8);           // las barras (cromadas)
      M.box(0, 0.05, 0, 0.3, 0.05, 0.09, DARK); M.box(0, -0.13, 0, 0.3, 0.05, 0.09, DARK);        // las tijas
      M.box(0, 0.1, -0.05, 0.12, 0.12, 0.08, DARK);                                                    // las torretas
      M.cyl(0, 0.17, GRIP.z, 0.014, 0.014, 0.82, BLACK, 6, null, 0, 0, Math.PI / 2);                 // el manillar
      M.box(0, 0.2, GRIP.z, 0.24, 0.022, 0.022, BLACK);                                               // (la barra de refuerzo)
      for (const s of [-1, 1]) {
        M.cyl(s * GRIP.x, GRIP.y, GRIP.z, 0.023, 0.023, 0.13, 0x2b2b2b, 6, null, 0, 0, Math.PI / 2);      // los puños
        M.box(s * 0.3, 0.16, GRIP.z - 0.08, 0.16, 0.015, 0.025, 0x777777, s * 0.25, null, 0, 0);            // las manetas
      }
      M.box(0, -0.15, 0.17, 0.18, 0.06, 0.6, GREEN, 0, null, 0.3, 0);                // el guardabarros alto
      M.box(0, 0.02, 0.13, 0.27, 0.25, 0.03, GREEN2, 0, null, -0.25, 0);              // el portanúmero
      // el faro redondo con su rejilla (de ejército)
      M.cyl(0, 0.0, 0.17, 0.085, 0.085, 0.08, DARK, 10, null, Math.PI / 2 - 0.25, 0, 0);
      M.cyl(0, 0.0, 0.215, 0.07, 0.07, 0.01, 0xe8e3c8, 10, null, Math.PI / 2 - 0.25, 0, 0);
      for (const s of [-1, 0, 1]) M.box(s * 0.035, 0.0, 0.225, 0.012, 0.16, 0.012, 0x1e1e1e, 0, null, -0.25, 0);
    }));
    const forkL = new THREE.Group(); forkL.position.set(0, -FL, 0); steer.add(forkL);
    forkL.add(mesh((M) => {
      for (const s of [-1, 1]) M.cyl(s * 0.1, 0.22, 0, 0.044, 0.04, 0.44, DARK, 8);              // las botellas
      M.box(0.1, 0.02, -0.06, 0.03, 0.1, 0.08, 0x3a3a3a);                                            // la pinza del freno
    }));
    const wf = mesh((M) => wheel(M, RF, 0.12)); forkL.add(wf);
    // el basculante (pivota en el motor) con la rueda y la cadena
    const swing = new THREE.Group(); swing.position.set(0, PIV.y, PIV.z); body.add(swing);
    swing.add(mesh((M) => {
      for (const s of [-1, 1]) beam(M, [s * 0.09, 0, 0.03], [s * 0.09, 0, -LS], 0.05, 0x262826, 0.07);
      M.box(0, 0, -0.12, 0.2, 0.04, 0.05, 0x262826);
      beam(M, [0.12, 0.06, 0.1], [0.12, 0.08, -LS], 0.012, 0x3a3a38, 0.03);                         // la cadena
      beam(M, [0.12, -0.06, 0.1], [0.12, -0.07, -LS], 0.012, 0x3a3a38, 0.03);
      M.cyl(0.12, 0, -LS, 0.09, 0.09, 0.012, 0x6a6c6e, 12, null, 0, 0, Math.PI / 2);                // la corona
    }));
    const wr = mesh((M) => wheel(M, RR, 0.1)); wr.position.set(0, 0, -LS); swing.add(wr);
    // el amortiguador (se estira y se encoge entre el cuadro y el basculante)
    const shock = mesh((M) => {
      M.cyl(0, 0.5, 0, 0.045, 0.045, 0.9, 0xc9a23a, 8);                               // el muelle
      M.cyl(0, 0.5, 0, 0.024, 0.024, 1.0, 0xb8b8b8, 6);
      M.cyl(0, 0.82, 0, 0.055, 0.055, 0.22, DARK, 8);                                 // el depósito
    });
    body.add(shock);
    // la pata de cabra (a la izquierda): fuera aparcada, recogida andando
    const kick = mesh((M) => { beam(M, [0, 0, 0], [0, -0.42, 0], 0.03, 0x2a2a2a); M.box(0, -0.43, 0, 0.06, 0.015, 0.05, 0x2a2a2a); });
    kick.position.set(0.13, 0.36, -0.06); body.add(kick);
    const seat = new THREE.Object3D(); seat.position.set(RIDER.x, RIDER.y, RIDER.z); body.add(seat);
    root.traverse((o) => { if (o.isMesh) o.name = 'moto_parte'; });
    return { root, body, steer, forkL, wf, swing, wr, shock, kick, seat, mat };
  }

  // ---------------- el polvo (una malla instanciada de cuadrados que miran a la cámara) ----------------
  function makeDust() {
    const N = 40, cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const g = cv.getContext && cv.getContext('2d');
    if (g) { const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }
    const tex = new THREE.CanvasTexture(cv);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, N);
    m.count = 0; m.frustumCulled = false; m.name = 'moto_polvo';
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3).fill(1), 3);
    return { m, tex, N, list: [] };
  }
  function puff(x, y, z, hex, s, vx, vy, vz) {
    if (!dust || dust.list.length >= dust.N) return;
    dust.list.push({ x, y, z, vx, vy, vz, t: 0, life: 0.7 + Math.random() * 0.6, s0: s, c: new THREE.Color(hex) });
  }
  const _m4 = new THREE.Matrix4(), _s = new THREE.Vector3();
  function updateDust(dt) {
    if (!dust) return;
    const L = dust.list, cam = G.Camera && G.Camera.camera;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      p.t += dt;
      if (p.t > p.life) { L.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vx *= 0.96; p.vz *= 0.96; p.vy *= 0.97;
    }
    const m = dust.m;
    for (let i = 0; i < L.length; i++) {
      const p = L[i], u = p.t / p.life, s = p.s0 * (0.6 + u * 2.2) * (u > 0.7 ? (1 - u) / 0.3 : 1);
      _m4.compose(tmpV.set(p.x, p.y, p.z), cam ? cam.quaternion : tmpQ.identity(), _s.set(s, s, s));
      m.setMatrixAt(i, _m4);
      m.instanceColor.setXYZ(i, p.c.r, p.c.g, p.c.b);
    }
    m.count = L.length; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
  }

  // ---------------- el suelo ----------------
  const groundY = (x, z) => (G.World && G.World.groundY ? G.World.groundY(x, z, 0) : G.Terra.ground(x, z));
  const blocked = (x, z, r) => !!(G.World && G.World.circleBlocked(x, z, r, 0));
  function free(x, z, h) { const fx = Math.sin(h), fz = Math.cos(h); return !blocked(x, z, 0.4) && !blocked(x + fx * 0.6, z + fz * 0.6, 0.35) && !blocked(x - fx * 0.6, z - fz * 0.6, 0.35); }
  // qué suelo hay en (x, z)
  function surfAt(x, z) {
    const T = G.Terra;
    if (!T || !T.hm) return 'pasto';
    if (T.cityDist(x, z) <= 0) {
      const g = G.World.ground(x, z, 0);
      return g === 1 ? 'asfalto' : g === 2 ? 'vereda' : g === 3 ? 'tierra' : 'pasto';
    }
    const gy = T.ground(x, z), w = T.water(x, z);
    if (gy < w - 0.1) return 'agua';
    if (G.Ciudad && G.Ciudad.roadDist(x, z) < 3.4) return T.cityDist(x, z) < 260 ? 'asfalto' : 'ruta';
    const i = Math.round((x - T.X0) / T.STEP), j = Math.round((z - T.Z0) / T.STEP), k = j * T.NX + i;
    if (T.sand && T.sand[k] > 70) return 'arena';
    if (T.slope(x, z) > 0.55) return 'roca';
    if (T.burn && T.burn[k] > 110) return 'ceniza';
    if (T.cityDist(x, z) < 110) return 'tierra';
    return 'pasto';
  }
  // los baches del suelo (pequeños: lo grande ya es el relieve; los bordillos ya los trae groundY)
  function bump(x, z, s) {
    const S = SURF[s] || SURF.pasto, f = S.f;
    return S.amp * (Math.sin(x * f * 2.3 + 1.3) * Math.cos(z * f * 1.9 - 0.7) * 0.6 + Math.sin((x + z) * f * 4.1) * 0.25 + Math.sin(x * f * 7.3 - z * f * 6.1) * 0.15);
  }
  // dónde tocan las ruedas: [delante, detrás, el suelo de detrás]
  function contacts(x, z, h) {
    const fx = Math.sin(h), fz = Math.cos(h);
    const xf = x + fx * L2, zf = z + fz * L2, xr = x - fx * L2, zr = z - fz * L2;
    const sf = surfAt(xf, zf), sr = surfAt(xr, zr);
    return [groundY(xf, zf) + bump(xf, zf, sf), groundY(xr, zr) + bump(xr, zr, sr), sr];
  }

  function place() {
    const m = model;
    if (!m) return;
    m.root.position.set(st.x, st.y, st.z);
    m.root.rotation.set(0, st.h, 0);
    m.body.rotation.set(st.pitch, 0, -st.lean - st.fallen * 1.42);
    m.body.position.y = st.fallen * 0.2;
    m.steer.rotation.y = st.steer;
    // la horquilla: la botella sube por la barra (lo que se hunde, a lo largo del eje inclinado)
    const sF = Math.max(0, Math.min(TRAV_F, st.sF)), sR = Math.max(0, Math.min(TRAV_R, st.sR));
    m.forkL.position.y = -FL + (sF - SAG) / Math.cos(RAKE);
    m.wf.rotation.x = st.spinF;
    // el basculante: sube con lo que se hunde detrás; y el amortiguador, entre el cuadro y el basculante
    const a = Math.asin(Math.max(-0.95, Math.min(0.95, (RR - PIV.y + (sR - SAG)) / LS)));
    m.swing.rotation.x = a;
    m.wr.rotation.x = st.spinR;
    tmpV.set(0, 0.06, -0.22).applyAxisAngle(XA, a).add(tmpV2.set(0, PIV.y, PIV.z));     // abajo (en el basculante)
    const d = tmpV2.set(0, 0.88, -0.2).sub(tmpV), L = d.length();
    m.shock.position.copy(tmpV);
    m.shock.quaternion.setFromUnitVectors(UP, d.normalize());
    m.shock.scale.set(1, L, 1);
    // la pata: fuera aparcada (apoyada en el suelo), recogida andando
    m.kick.rotation.set(-0.35 - (1 - st.park) * 1.1, 0, 0.55 * st.park + (1 - st.park) * 0.1);
    if (prop) { prop.x = st.x; prop.z = st.z; }
  }

  // ---------------- brazos y piernas: cinemática inversa de dos huesos ----------------
  // (girar cada hueso en el mundo para que su hijo quede donde toca: no depende de cómo están orientados los ejes)
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();
  const _q = new THREE.Quaternion(), _wq = new THREE.Quaternion(), _pq = new THREE.Quaternion();
  function aim(bone, child, target) {
    bone.getWorldPosition(_a); child.getWorldPosition(_b);
    const cur = _b.sub(_a).normalize(), want = _c.copy(target).sub(_a).normalize();
    if (cur.dot(want) > 0.99999) return;
    _q.setFromUnitVectors(cur, want);
    bone.getWorldQuaternion(_wq); _wq.premultiply(_q);
    bone.parent.getWorldQuaternion(_pq); _pq.invert();
    bone.quaternion.copy(_pq.multiply(_wq));
    bone.updateMatrixWorld(true);
  }
  // b1 (hombro o cadera) → b2 (codo o rodilla) → b3 (muñeca o tobillo) hasta target; el codo o la rodilla, hacia pole
  function ik2(b1, b2, b3, target, pole) {
    const A = b1.getWorldPosition(new THREE.Vector3()), B = b2.getWorldPosition(new THREE.Vector3()), Cc = b3.getWorldPosition(new THREE.Vector3());
    const l1 = A.distanceTo(B), l2 = B.distanceTo(Cc), d = _d.copy(target).sub(A);
    const dist = Math.max(0.05, Math.min(d.length(), (l1 + l2) * 0.998));
    const dir = d.normalize();
    const x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const up = _e.copy(pole).sub(A); up.addScaledVector(dir, -up.dot(dir));
    if (up.lengthSq() < 1e-6) up.set(0, 1, 0); up.normalize();
    const elbow = A.clone().addScaledVector(dir, x).addScaledVector(up, h);
    aim(b1, b2, elbow);
    aim(b2, b3, A.clone().addScaledVector(dir, dist));
  }
  // las manos en los puños, los pies en las estriberas (parada, el izquierdo en el suelo)
  function limbs(p) {
    const m = p.model, B = model.body, S = model.steer;
    if (!m || !m.armL || !m.fingL) return;
    m.root.updateMatrixWorld(true);
    for (const s of [1, -1]) {
      const L = s > 0 ? 'L' : 'R';
      const grip = S.localToWorld(new THREE.Vector3(s * GRIP.x, GRIP.y, GRIP.z));
      const sh = m['arm' + L].getWorldPosition(new THREE.Vector3());
      // (la muñeca un poco antes del puño: la palma lo rodea)
      const wrist = grip.clone().addScaledVector(grip.clone().sub(sh).normalize(), -0.055);
      const pole = B.localToWorld(new THREE.Vector3(s * 0.75, 0.75, -0.35));                  // codos hacia fuera, abajo y atrás
      ik2(m['arm' + L], m['fore' + L], m['hand' + L], wrist, pole);
      aim(m['hand' + L], m['fing' + L], S.localToWorld(new THREE.Vector3(s * GRIP.x, GRIP.y - 0.04, GRIP.z + 0.07)));   // (los dedos, por encima y delante del puño)
      // los pies: a la estribera; parado, el izquierdo al suelo, a un lado
      let ank = B.localToWorld(new THREE.Vector3(s * PEG.x, PEG.y + 0.07, PEG.z));
      if (s > 0 && st.foot > 0.01) {
        const gp = B.localToWorld(new THREE.Vector3(0.44, 0, -0.02));
        gp.y = groundY(gp.x, gp.z) + 0.085;
        ank.lerp(gp, st.foot);
      }
      const kp = B.localToWorld(new THREE.Vector3(s * 0.45, 0.9, 0.9));                       // rodillas hacia delante y algo fuera
      ik2(m['leg' + L], m['shin' + L], m['foot' + L], ank, kp);
    }
  }

  const Moto = {
    get riding() { return riding; },
    get active() { return !!model; },
    get state() { return st; },
    // poner la moto (aparcada) en (x, z) mirando a h
    init(sc, x, z, h) {
      Moto.dispose();
      scene = sc; model = build(); scene.add(model.root);
      dust = makeDust(); scene.add(dust.m);
      Object.assign(st, { x, z, h, v: 0, steer: 0, lean: 0, vy: 0, pv: 0, air: false, fallen: 0, spinF: 0, spinR: 0, park: 1, foot: 1 });
      Moto.settle();
      if (G.Props) prop = G.Props.add({ x, z, reach: 1.9, lv: 0, get label() { return st.fallen > 0.5 ? 'Levantar la moto' : 'Subir a la moto'; }, use: (p) => Moto.mount(p), off: () => riding });
      place();
    },
    // aparcada: sobre la pata (inclinada a la izquierda) con la suspensión en su sitio
    settle() {
      const [cF, cR] = contacts(st.x, st.z, st.h);
      st.cF = cF; st.cR = cR; st.sF = SAG; st.sR = SAG; st.sFv = st.sRv = 0;
      st.pitch = -Math.asin(Math.max(-0.8, Math.min(0.8, (cF - cR) / WB))); st.y = (cF + cR) / 2; st.vy = 0; st.pv = 0;
      if (!riding && st.fallen < 0.5) st.lean = 0.14;
    },
    hit(x, z, r) {
      if (!model || riding) return false;
      const fx = Math.sin(st.h), fz = Math.cos(st.h), e = (r || 0.3) + 0.32;
      for (const o of [-0.55, 0, 0.55]) { const dx = x - (st.x + fx * o), dz = z - (st.z + fz * o); if (dx * dx + dz * dz < e * e) return true; }
      return false;
    },
    mount(p) {
      if (riding || !model || p.dead || (p.busy && p.busy())) return null;
      if (st.fallen > 0.5) { st.fallen = 0; Moto.settle(); }
      riding = true; rider = p;
      prevCur = p.cur;
      if (p.cur !== -1 && p.equip) p.equip(-1);
      p.running = false; p.stance = 'stand'; p.speedNow = 0;
      p.storyPose = 'moto'; p.poseK = 1; p.storyU = 1;
      Object.assign(st, { v: 0, steer: 0, vy: 0, pv: 0, air: false, foot: 1, stuckT: 9 });
      if (G.Drive && G.Drive.Snd) G.Drive.Snd.start();
      return 'El mismo botón para bajar · el joystick: hacia dónde ir · Correr: a tope · Saltar: saltar';
    },
    dismount(p, thrown) {
      if (!riding) return;
      p = p || rider;
      riding = false; rider = null;
      if (G.Drive && G.Drive.Snd) G.Drive.Snd.stop(!!thrown);
      if (G.Camera) { G.Camera.extraD = 0; G.Camera.extraFov = 0; }
      p.storyPose = null; p.poseK = 0; p.storyU = 0;
      // a un lado (el izquierdo, el del pie; si no, el que esté libre), de pie
      const lx = Math.cos(st.h), lz = -Math.sin(st.h);
      let at = null;
      for (const d of [0.95, -0.95, 1.4, -1.4, 2]) { const x = st.x + lx * d, z = st.z + lz * d; if (!blocked(x, z, 0.3)) { at = [x, z]; break; } }
      if (!at) at = [st.x - Math.sin(st.h) * 1.4, st.z - Math.cos(st.h) * 1.4];
      p.pos.x = at[0]; p.pos.z = at[1]; p.y = groundY(at[0], at[1]);
      if (p.model) p.model.root.rotation.set(0, p.facing, 0);
      if (thrown) { st.fallen = 1; st.lean = 0; if (G.Daze && G.Daze.start) G.Daze.start(0.8); vibrate(120); }
      st.v = 0; st.vy = 0; st.air = false; st.park = 1;
      if (prevCur !== -1 && p.equip && p.hands && p.hands[prevCur]) p.equip(prevCur);
      Moto.settle(); place();
    },
    // la entrada (antes que el combate: lo demás no la ve). Hacia dónde ir: el joystick, según la cámara
    grab(I) {
      if (!riding) return;
      const my = I.move ? -I.move.y : 0, mx = I.move ? I.move.x : 0, mag = Math.min(1, Math.hypot(mx, my));
      const f = G.Camera && G.Camera.forward ? G.Camera.forward() : { x: Math.sin(st.h), z: Math.cos(st.h) };
      const fl = Math.hypot(f.x, f.z) || 1, fx = f.x / fl, fz = f.z / fl, rx = -fz, rz = fx;
      inp.gas = 0; inp.brk = 0; inp.steer = 0; inp.rev = false;
      if (mag > 0.12) {
        const dx = fx * my + rx * mx, dz = fz * my + rz * mx, err = U().angleDiff(Math.atan2(dx, dz), st.h), ae = Math.abs(err);
        if (ae < 2.1) {
          // hacia delante o de lado: gira hacia ahí (cuanto más cerrado, menos gas)
          inp.steer = Math.max(-1, Math.min(1, err * 2.2));
          inp.gas = mag * (1 - 0.55 * Math.max(0, Math.min(1, (ae - 0.7) / 1.4)));
        } else if (st.v > 1) inp.brk = mag;                                   // hacia atrás andando: frena
        else if (st.stuckT < 1.5) { inp.rev = true; inp.gas = mag * 0.7; inp.steer = -Math.sign(err) * 0.8; }   // (contra algo: marcha atrás)
        else { inp.steer = Math.sign(err); inp.gas = mag * 0.45; }           // parada y hacia atrás: media vuelta cerrada
      }
      inp.run = !!I.run; inp.jump = inp.jump || !!I.jump; inp.use = !!(I.use || I.loot);
      const lx = I.look ? I.look.x : 0, ly = I.look ? I.look.y : 0;
      I.zero();
      if (I.look) { I.look.x = lx; I.look.y = ly; }
    },
    update(dt, p, cam) {
      if (!riding) return;
      const u = U();
      if (inp.use) { inp.use = false; Moto.dismount(p); return; }
      dt = Math.min(dt, 0.05);
      st.thr += (inp.gas - st.thr) * Math.min(1, dt * 5);
      st.brk += (inp.brk - st.brk) * Math.min(1, dt * 8);
      const S = SURF[st.surf] || SURF.pasto;
      const gF = st.sF > 0, gR = st.sR > 0;
      // el motor y los frenos (empuja la rueda de atrás: en el aire, nada)
      const vmax = (inp.run ? VMAX_RUN : VMAX) * S.vk;
      let a = 0;
      if (inp.rev) a -= st.thr * 2.4 * (st.v > -VREV ? 1 : 0);
      else if (gR && st.v >= -0.05) a += st.thr * ACC * (inp.run ? 1.25 : 1) * Math.pow(Math.max(0, 1 - st.v / vmax), 0.7);
      if (st.v > 0.3) a -= st.brk * BRAKE * (gF || gR ? 1 : 0.1);
      if (!inp.rev && st.v < -0.05) a += 4;
      a -= Math.sign(st.v) * (0.4 + 0.0017 * st.v * st.v + (gF || gR ? S.drag : 0) + (st.thr < 0.05 ? 0.8 : 0));   // (soltar el gas: el motor retiene)
      if (gF || gR) a -= 9.8 * u.clamp((st.cF - st.cR) / WB, -0.9, 0.9) * 0.7;                                   // (la cuesta)
      const v0 = st.v;
      st.v += a * dt;
      if (v0 > 0 && st.v < 0 && !inp.rev) st.v = 0;
      if (v0 < 0 && st.v > 0) st.v = 0;
      if (Math.abs(st.v) < 0.05 && st.thr < 0.05) st.v = 0;
      // dirección: gira menos cuanto más rápido; sin la rueda de delante en el suelo, no gira (en la arena, baila)
      const maxSt = 0.62 / (1 + Math.abs(st.v) / 8);
      const wob = S.wob && Math.abs(st.v) > 2 ? Math.sin(performance.now() * 0.0071) * S.wob * 0.4 : 0;
      st.steer += u.clamp(inp.steer * maxSt + wob * maxSt - st.steer, -dt * 3, dt * 3);
      const yawRate = gF ? st.v * Math.tan(st.steer) / WB : 0;
      st.h += yawRate * dt;
      // parada: el pie en el suelo (y la moto algo caída hacia él)
      const stopped = Math.abs(st.v) < 0.9 && st.thr < 0.12 && !st.air;
      st.foot += ((stopped ? 1 : 0) - st.foot) * Math.min(1, dt * (stopped ? 5 : 8));
      st.park += (0 - st.park) * Math.min(1, dt * 6);
      const leanT = u.clamp(Math.atan(st.v * yawRate / 9.8), -0.75, 0.75) * (1 - st.foot) + 0.2 * st.foot;
      st.lean += (leanT - st.lean) * Math.min(1, dt * 6);
      // mover y chocar (de frente se frena en seco; de lado, se desliza)
      const fx = Math.sin(st.h), fz = Math.cos(st.h);
      let nx = st.x + fx * st.v * dt, nz = st.z + fz * st.v * dt;
      st.stuckT += dt;
      if (!free(nx, nz, st.h)) {
        const k = Math.abs(st.v);
        if (free(nx, st.z, st.h)) nz = st.z;
        else if (free(st.x, nz, st.h)) nx = st.x;
        else { nx = st.x; nz = st.z; }
        const lost = Math.hypot(nx - st.x, nz - st.z) / Math.max(1e-4, k * dt);
        if (lost < 0.45) {
          st.stuckT = 0;
          if (k > 13) { st.v = 0; if (G.Drive && G.Drive.Snd) G.Drive.Snd.hit(1); if (G.Camera) G.Camera.shake(0.8); Moto.dismount(p, true); return; }
          if (k > 3) { if (G.Drive && G.Drive.Snd) G.Drive.Snd.hit(u.clamp(k / 14, 0.15, 0.8)); if (G.Camera) G.Camera.shake(k / 20); vibrate(k * 4); st.pv -= k * 0.15; }
          st.v = -st.v * 0.15;
        } else st.v *= 0.985;
      }
      st.x = nx; st.z = nz;
      // ---- la suspensión: cada rueda con su muelle y su amortiguador (en pasos cortos) ----
      const cF0 = st.cF, cR0 = st.cR;
      const c = contacts(st.x, st.z, st.h);
      st.surf = c[2];
      if (inp.jump && gF && gR && !st.air) { st.vy += 5.0; st.pv -= 0.6; }               // Saltar: un tirón hacia arriba (y el morro sube)
      inp.jump = false;
      const wasAir = st.air, accLong = (st.v - v0) / Math.max(1e-4, dt);
      const n = Math.max(1, Math.ceil(dt / 0.006)), hh = dt / n;
      let maxImp = 0, topOut = 0;
      const force = (s, ds, trav) => {
        if (s <= 0) return 0;
        let F = K * s + (ds > 0 ? CD * 0.75 : CD * 1.45) * ds;                        // (comprime blando, vuelve frenado)
        if (s > trav) { F += K * 14 * (s - trav) + Math.max(0, ds) * 40; if (ds > topOut) topOut = ds; }   // (el tope)
        return Math.max(0, F);
      };
      for (let i = 1; i <= n; i++) {
        const k = i / n, cF = cF0 + (c[0] - cF0) * k, cR = cR0 + (c[1] - cR0) * k;
        const sn = Math.sin(st.pitch), yF = st.y - sn * L2, yR = st.y + sn * L2;
        const sF = SAG + cF - yF, sR = SAG + cR - yR;
        const dF = (sF - st.sF) / hh, dR = (sR - st.sR) / hh;
        st.sF = sF; st.sR = sR; st.sFv = dF; st.sRv = dR;
        const Ff = force(sF, dF, TRAV_F), Fr = force(sR, dR, TRAV_R);
        st.vy += (Ff + Fr - GRAV) * hh;
        st.y += st.vy * hh;
        // acelerando, el morro sube (y la cola se hunde); frenando, se hunde el morro
        st.pv += ((Fr - Ff) * L2 / RG2 - st.pv * 1.2 - accLong * 0.32) * hh;
        st.pitch += st.pv * hh;
        // (por si un escalón muy alto lo deja por debajo: fuera, de golpe)
        const over = Math.max(sF - TRAV_F - 0.12, sR - TRAV_R - 0.12);
        if (over > 0) { st.y += over; if (st.vy < 0) { maxImp = Math.max(maxImp, -st.vy); st.vy = 0; } }
      }
      st.pitch = u.clamp(st.pitch, -0.9, 0.9);
      st.cF = c[0]; st.cR = c[1];
      st.air = st.sF <= 0 && st.sR <= 0;
      if (st.air) st.airT += dt;
      else { if (wasAir && st.airT > 0.12) maxImp = Math.max(maxImp, Math.max(st.sFv, st.sRv) * 0.6); st.airT = 0; }
      // al caer o al hacer tope: golpe (sonido, cámara, vibración y polvo); de muy alto, al suelo
      const hard = Math.max(maxImp, topOut * 0.5);
      if (hard > 2.5) {
        if (G.Drive && G.Drive.Snd) G.Drive.Snd.hit(u.clamp(hard / 14, 0.1, 0.7));
        if (G.Camera) G.Camera.shake(Math.min(0.9, hard / 10));
        vibrate(hard * 6);
        const sd = SURF[st.surf].dust;
        if (sd) for (let q = 0; q < 6; q++) puff(st.x + (Math.random() - 0.5) * 1.2, st.y + 0.2, st.z + (Math.random() - 0.5) * 1.2, sd, 0.9, (Math.random() - 0.5) * 2, 0.6, (Math.random() - 0.5) * 2);
        if (hard > 9) { Moto.dismount(p, true); return; }
      }
      // el suelo se nota: temblor (según lo que trabaja la suspensión), vibración en lo áspero y polvo detrás
      const sp = Math.abs(st.v), work = Math.min(1, (Math.abs(st.sFv) + Math.abs(st.sRv)) * 0.12);
      if (G.Camera && !st.air && sp > 2) G.Camera.shake(Math.min(0.22, work * 0.25 + S.rough * sp * 0.0035));
      if (!st.air && S.rough > 0.55 && sp > 9 && (st.vibT -= dt) <= 0) { st.vibT = 0.35 + Math.random() * 0.4; vibrate(8 + S.rough * 10); }
      if (S.dust && gR && (sp > 3 || (st.thr > 0.6 && sp < 4))) {
        st.dustAcc += dt * Math.min(28, sp * 1.4 + st.thr * 6);
        while (st.dustAcc > 1) {
          st.dustAcc -= 1;
          const bx = st.x - fx * (L2 + 0.1), bz = st.z - fz * (L2 + 0.1);
          puff(bx + (Math.random() - 0.5) * 0.4, st.cR + 0.15, bz + (Math.random() - 0.5) * 0.4, S.dust, 0.45 + sp * 0.02, -fx * sp * 0.25 + (Math.random() - 0.5), 0.5 + Math.random() * 0.5, -fz * sp * 0.25 + (Math.random() - 0.5));
        }
      }
      st.spinF += st.v * dt / RF; st.spinR += (st.v + (gR ? 0 : st.thr * 6)) * dt / RR;
      // el motor: marchas cortas, mucho régimen (y el suelo, en la rodadura)
      const gear = Math.min(5, Math.floor(sp / 6.5)), fr = (sp - gear * 6.5) / 6.5;
      const rpmT = sp < 0.3 || st.air ? 1300 + st.thr * 6200 : 2600 + fr * 6200 + st.thr * 700;
      st.rpm += (rpmT - st.rpm) * Math.min(1, dt * 6);
      if (G.Drive && G.Drive.Snd) G.Drive.Snd.update(st.rpm * 0.62, st.thr, sp * (0.7 + S.rough * 0.9), (st.brk > 0.6 && sp > 8 ? 0.4 : 0) + (st.surf === 'arena' && sp > 5 ? 0.15 : 0));
      // la protagonista va con ella; la pose: el pie (storyU)
      p.pos.x = st.x; p.pos.z = st.z; p.y = st.y; p.facing = st.h; p.speedNow = 0; p.storyU = st.foot;
      if (p.vel) { p.vel.x = 0; p.vel.z = 0; }
      // la cámara: libre (como a pie); un poco más lejos y más campo de visión con la velocidad
      if (cam) {
        cam.extraD = (cam.extraD || 0) + ((0.55 + Math.min(1.1, sp * 0.03)) - (cam.extraD || 0)) * Math.min(1, dt * 3);
        cam.extraFov = Math.min(11, sp * 0.33);
      }
      updateDust(dt);
      place();
    },
    // cada fotograma (G.Mundo): que su «Subir» siga en la lista (la limpian al cambiar de mapa o al salir del
    // refugio), y el polvo que queda en el aire
    tick(dt) {
      if (prop && G.Props && G.Props.list.indexOf(prop) < 0) G.Props.list.push(prop);
      if (!riding && dust && dust.list.length) updateDust(dt || 0.016);
    },
    // tras player.apply: el personaje, en el asiento (con la inclinación y el cabeceo de la moto)
    pose(p) {
      if (!riding || !model || !p.model) return;
      model.root.updateMatrixWorld(true);
      model.seat.getWorldPosition(tmpV); model.seat.getWorldQuaternion(tmpQ);
      const r = p.model.root;
      r.position.copy(tmpV); r.quaternion.copy(tmpQ);
      limbs(p);
    },
    save() { return model ? { x: +st.x.toFixed(1), z: +st.z.toFixed(1), h: +st.h.toFixed(2) } : null; },
    dispose() {
      if (riding && rider) Moto.dismount(rider);
      riding = false;
      if (prop && G.Props) G.Props.remove(prop);
      prop = null;
      if (model) { scene.remove(model.root); model.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); model.mat.dispose(); }
      if (dust) { scene.remove(dust.m); dust.m.geometry.dispose(); dust.m.material.dispose(); dust.tex.dispose(); }
      model = null; dust = null;
    }
  };
  // (la vibración del teléfono: corta, y no más de una cada cuarto de segundo)
  let vibLast = 0;
  function vibrate(ms) {
    const now = performance.now();
    if (now - vibLast < 250 || !navigator.vibrate) return;
    vibLast = now;
    try { navigator.vibrate(Math.round(Math.max(8, Math.min(70, ms)))); } catch (e) { /* nada */ }
  }
  G.Moto = Moto;
})();
