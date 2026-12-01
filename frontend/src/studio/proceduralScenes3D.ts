import * as THREE from 'three';

export type ScenePresetKey = 'oil_spill' | 'fire_extinguisher' | 'miner_cap_lamp' | 'loto_panel' | 'jackhammer';

export interface CalloutAnchor {
  id: string;
  label: string;
  description: string;
  anchorObject: THREE.Object3D;
  localOffset?: THREE.Vector3;
  side: 'left' | 'right';
  slotIndex: number;
  color: string;
}

export interface ProcedureStepInfo {
  title: string;
  instruction: string;
}

export interface BuiltProceduralScene {
  presetKey: ScenePresetKey;
  root: THREE.Group;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  callouts: CalloutAnchor[];
  steps: ProcedureStepInfo[];
  update: (stepIndex: number, stepProgress: number, elapsedSec: number) => void;
  dispose: () => void;
}

export function detectPresetKey(title: string, sopRef?: string): ScenePresetKey | null {
  const s = `${title || ''} ${sopRef || ''}`.toLowerCase();
  if (s.includes('oil') || s.includes('boom') || s.includes('spill') || s.includes('hse-014')) return 'oil_spill';
  if (s.includes('fire') || s.includes('extinguisher') || s.includes('pass') || s.includes('fire-01')) return 'fire_extinguisher';
  if (s.includes('lamp') || s.includes('helmet') || s.includes('4-gas') || s.includes('ppe') || s.includes('ug-08')) return 'miner_cap_lamp';
  if (s.includes('loto') || s.includes('crusher') || s.includes('interlock') || s.includes('padlock') || s.includes('loto-01')) return 'loto_panel';
  if (s.includes('jackhammer') || s.includes('tex 280') || s.includes('brk-280')) return 'jackhammer';
  return null;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeInOut(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// ===== PROCEDURAL CANVAS PBR TEXTURES (ZERO EXTERNAL NETWORK ASSETS NEEDED!) =====

function createConcreteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, 512, 512);
  // Subtle industrial concrete grain & expansion joints
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const g = 60 + Math.floor(Math.random() * 36);
    ctx.fillStyle = `rgba(${g},${g + 5},${g + 12},0.32)`;
    ctx.fillRect(x, y, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }
  ctx.strokeStyle = 'rgba(15,23,42,0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 508, 508);
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.moveTo(0, 256);
  ctx.lineTo(512, 256);
  ctx.stroke();
  // Safety yellow hazard stripe edge
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 0, 512, 16);
  ctx.fillStyle = '#0f172a';
  for (let x = -20; x < 540; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 18, 0);
    ctx.lineTo(x + 6, 16);
    ctx.lineTo(x - 12, 16);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBraidedBoomTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 256, 256);
  // Diagonal woven polypropylene mesh sleeve pattern
  ctx.strokeStyle = 'rgba(161, 98, 7, 0.45)';
  ctx.lineWidth = 4;
  for (let i = -256; i < 512; i += 18) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + 256, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
  }
  // Subtle highlight ribs
  ctx.strokeStyle = 'rgba(254, 249, 195, 0.42)';
  ctx.lineWidth = 2;
  for (let y = 8; y < 256; y += 24) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSpillBinLabelTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(16, 42, 224, 150);
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('OIL SPILL', 128, 96);
  ctx.fillText('KIT 240L', 128, 138);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('VEDANTA HSE-014', 128, 174);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPressureGaugeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(128, 128, 120, 0, Math.PI * 2);
  ctx.fill();
  // Red undercharge arc
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.arc(128, 128, 86, Math.PI * 0.85, Math.PI * 1.32);
  ctx.stroke();
  // Green safe operating arc
  ctx.strokeStyle = '#16a34a';
  ctx.beginPath();
  ctx.arc(128, 128, 86, Math.PI * 1.32, Math.PI * 1.68);
  ctx.stroke();
  // Red overcharge arc
  ctx.strokeStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(128, 128, 86, Math.PI * 1.68, Math.PI * 2.15);
  ctx.stroke();
  // Needle pointing cleanly into green zone
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(128, 42);
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(128, 128, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('OK • 15 BAR', 128, 198);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGasDetectorScreenTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#064e3b';
  ctx.fillRect(0, 0, 256, 192);
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 244, 180);
  ctx.fillStyle = '#a7f3d0';
  ctx.font = 'bold 26px monospace';
  ctx.fillText('O2  20.9%', 22, 54);
  ctx.fillText('CO   0ppm', 22, 92);
  ctx.fillText('H2S  0ppm', 22, 130);
  ctx.fillStyle = '#4ade80';
  ctx.font = 'bold 22px monospace';
  ctx.fillText('LEL  0% OK', 22, 166);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHmiScreenTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0c192c';
  ctx.fillRect(0, 0, 320, 192);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(0, 0, 320, 36);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('CRUSHER-PANEL-04 SCADA', 16, 24);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 26px monospace';
  ctx.fillText('MOTOR: 0.0 kW', 18, 84);
  ctx.fillText('HYD:   0.0 BAR', 18, 120);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(16, 140, 288, 36);
  ctx.fillStyle = '#052e16';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('LOTO ZERO-ENERGY READY', 36, 164);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ===== ARTICULATED 3D SAFETY-GLOVED WORKER HAND RIG =====
interface GlovedHandRig {
  group: THREE.Group;
  fingers: THREE.Group[];
  thumb: THREE.Group;
  setGrip: (amount: number) => void; // 0 = open hand, 1 = gripping/pinching
}

function createGlovedHand(side: 'left' | 'right'): GlovedHandRig {
  const s = side === 'left' ? -1 : 1;
  const group = new THREE.Group();

  // Industrial blue/slate Kevlar-nitrile safety glove materials + hi-vis cuff
  const gloveBackMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, metalness: 0.08, roughness: 0.58 });
  const glovePalmMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.12, roughness: 0.72 });
  const cuffMat = new THREE.MeshStandardMaterial({ color: 0xf97316, metalness: 0.05, roughness: 0.65 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xca8a04, emissiveIntensity: 0.25, roughness: 0.35 });

  // Forearm sleeve / safety cuff
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.12, 0.28, 16), cuffMat);
  cuff.rotation.x = Math.PI / 2;
  cuff.position.set(0, 0.01, -0.24);
  cuff.castShadow = true;
  group.add(cuff);

  const reflector = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.114, 0.045, 16), stripeMat);
  reflector.rotation.x = Math.PI / 2;
  reflector.position.set(0, 0.01, -0.15);
  group.add(reflector);

  // Sculpted palm (two-tone: royal blue knuckle guard + dark nitrile grip palm)
  const palmBack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 0.24), gloveBackMat);
  palmBack.position.set(0, 0.025, 0);
  palmBack.castShadow = true;
  group.add(palmBack);

  const palmGrip = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.045, 0.23), glovePalmMat);
  palmGrip.position.set(0, -0.02, 0.005);
  palmGrip.castShadow = true;
  group.add(palmGrip);

  // 4 Articulated jointed fingers
  const fingers: THREE.Group[] = [];
  const fingerSpecs = [
    { x: -0.082 * s, len: 0.155, r: 0.024 },
    { x: -0.028 * s, len: 0.175, r: 0.025 },
    { x: 0.028 * s, len: 0.165, r: 0.024 },
    { x: 0.082 * s, len: 0.135, r: 0.021 },
  ];
  fingerSpecs.forEach((f) => {
    const fg = new THREE.Group();
    fg.position.set(f.x, 0.0, 0.115);

    const prox = new THREE.Mesh(new THREE.CapsuleGeometry(f.r, f.len * 0.45, 6, 10), gloveBackMat);
    prox.rotation.x = Math.PI / 2;
    prox.position.set(0, 0, f.len * 0.28);
    prox.castShadow = true;
    fg.add(prox);

    const dist = new THREE.Mesh(new THREE.CapsuleGeometry(f.r * 0.9, f.len * 0.42, 6, 10), glovePalmMat);
    dist.rotation.x = Math.PI / 2 + 0.35;
    dist.position.set(0, -0.024, f.len * 0.72);
    dist.castShadow = true;
    fg.add(dist);

    group.add(fg);
    fingers.push(fg);
  });

  // Opposable articulated thumb
  const thumb = new THREE.Group();
  thumb.position.set(-0.125 * s, -0.01, 0.02);
  thumb.rotation.y = -0.55 * s;
  const thumbMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.027, 0.11, 6, 10), glovePalmMat);
  thumbMesh.rotation.x = Math.PI / 2;
  thumbMesh.position.set(0, -0.015, 0.075);
  thumbMesh.castShadow = true;
  thumb.add(thumbMesh);
  group.add(thumb);

  const setGrip = (amount: number) => {
    const g = clamp01(amount);
    fingers.forEach((fg, idx) => {
      fg.rotation.x = lerp(0.15, 1.15 + idx * 0.04, g);
    });
    thumb.rotation.x = lerp(0.1, 0.75, g);
    thumb.rotation.z = lerp(0.0, 0.38 * s, g);
  };
  setGrip(0.3);

  return { group, fingers, thumb, setGrip };
}

// ===== SCENE 1: OIL SPILL CONTAINMENT — YELLOW ABSORBENT BOOM & ROPE TIE-UP =====
function buildOilSpillScene(): BuiltProceduralScene {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const concreteTex = createConcreteTexture();
  const boomTex = createBraidedBoomTexture();
  const binTex = createSpillBinLabelTexture();
  disposables.push(concreteTex, boomTex, binTex);

  // Industrial Concrete Plant Floor
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 0.16, 4.4),
    new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.85, metalness: 0.08 }),
  );
  floor.position.set(0, -0.58, 0);
  floor.receiveShadow = true;
  root.add(floor);

  // Realistic Glossy Dark Hydraulic Oil Slick (Iridescent Organic Pool)
  const slickGroup = new THREE.Group();
  slickGroup.position.set(-0.22, -0.492, 0.15);
  const oilMat = new THREE.MeshPhysicalMaterial({
    color: 0x090d16,
    roughness: 0.06,
    metalness: 0.35,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    reflectivity: 1.0,
  });
  const mainPool = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.96, 0.014, 48), oilMat);
  mainPool.scale.set(1.12, 1, 0.86);
  slickGroup.add(mainPool);
  const lobe1 = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.48, 0.013, 32), oilMat);
  lobe1.position.set(0.55, 0, 0.25);
  slickGroup.add(lobe1);
  const lobe2 = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.013, 32), oilMat);
  lobe2.position.set(-0.52, 0, -0.35);
  slickGroup.add(lobe2);
  root.add(slickGroup);

  // Grated Cast-Iron Dewatering Sump Drain + Protective Red Neoprene Drain Seal Mat
  const sumpGroup = new THREE.Group();
  sumpGroup.position.set(1.25, -0.495, 0.85);
  const sumpFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.76, 0.03, 0.76),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.78, roughness: 0.38 }),
  );
  sumpGroup.add(sumpFrame);
  for (let i = -3; i <= 3; i++) {
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.66, 0.036, 0.035),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.3 }),
    );
    bar.position.set(0, 0.005, i * 0.095);
    sumpGroup.add(bar);
  }
  root.add(sumpGroup);

  const drainMat = new THREE.Mesh(
    new THREE.BoxGeometry(0.84, 0.025, 0.84),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.65, metalness: 0.05 }),
  );
  drainMat.position.set(1.65, -0.44, -0.55); // Starts near kit, animates onto sump in Step 4!
  drainMat.castShadow = true;
  root.add(drainMat);

  // Wheeled 240L Yellow Spill Kit Bin (with hinged lid, wheels & stenciled label)
  const kitGroup = new THREE.Group();
  kitGroup.position.set(1.85, -0.02, -0.95);
  const binBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.78, 0.96, 0.72),
    new THREE.MeshStandardMaterial({ map: binTex, roughness: 0.42, metalness: 0.1 }),
  );
  binBody.castShadow = true;
  kitGroup.add(binBody);
  const binLid = new THREE.Mesh(
    new THREE.BoxGeometry(0.84, 0.09, 0.78),
    new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.45, metalness: 0.1 }),
  );
  binLid.position.set(0, 0.52, -0.02);
  binLid.rotation.x = -0.35; // Lid propped open during emergency!
  kitGroup.add(binLid);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 });
  [-0.32, 0.32].forEach((wx) => {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 18), wheelMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(wx, -0.42, -0.34);
    kitGroup.add(wheel);
  });
  root.add(kitGroup);

  // Upstream Industrial Hydraulic Pipe + Flanges + Red Wheel Shutoff Valve
  const pipeGroup = new THREE.Group();
  pipeGroup.position.set(-0.35, -0.18, -1.45);
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.85, roughness: 0.25 });
  const mainPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 2.8, 24), pipeMat);
  mainPipe.rotation.z = Math.PI / 2;
  mainPipe.castShadow = true;
  pipeGroup.add(mainPipe);
  [-0.85, 0.85].forEach((fx) => {
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.06, 20), pipeMat);
    flange.rotation.z = Math.PI / 2;
    flange.position.set(fx, 0, 0);
    pipeGroup.add(flange);
  });
  const valveStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.032, 0.28, 14),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.9, roughness: 0.2 }),
  );
  valveStem.position.set(0, 0.17, 0);
  pipeGroup.add(valveStem);

  const valveWheel = new THREE.Group();
  valveWheel.position.set(0, 0.31, 0);
  const wheelMatRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.45, roughness: 0.32 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.026, 12, 28), wheelMatRed);
  rim.rotation.x = Math.PI / 2;
  rim.castShadow = true;
  valveWheel.add(rim);
  [0, Math.PI / 3, (2 * Math.PI) / 3].forEach((ang) => {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.34, 8), wheelMatRed);
    spoke.rotation.z = Math.PI / 2;
    spoke.rotation.y = ang;
    valveWheel.add(spoke);
  });
  pipeGroup.add(valveWheel);
  root.add(pipeGroup);

  // ===== ARTICULATED MULTI-SEGMENT YELLOW BRAIDED ABSORBENT BOOM + ROPE TIE KNOT =====
  const SEG_COUNT = 20;
  const boomSegments: THREE.Mesh[] = [];
  const boomMat = new THREE.MeshStandardMaterial({
    map: boomTex,
    color: 0xfde047,
    roughness: 0.72,
    metalness: 0.04,
  });
  const clampMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.35 });

  const boomGroup = new THREE.Group();
  for (let i = 0; i < SEG_COUNT; i++) {
    const seg = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.18, 8, 16), boomMat);
    seg.castShadow = true;
    seg.receiveShadow = true;
    // Black nylon compression strap every 4th segment for ultra-authentic look
    if (i % 4 === 0) {
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.108, 0.013, 8, 18), clampMat);
      strap.rotation.x = Math.PI / 2;
      seg.add(strap);
    }
    boomGroup.add(seg);
    boomSegments.push(seg);
  }
  root.add(boomGroup);

  // Rope Tie-Up Knot & End Cords (at front of the boom ring — animates cinching tight in Step 3!)
  const knotGroup = new THREE.Group();
  knotGroup.position.set(-0.22, -0.41, 1.15);
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.85, metalness: 0.05 });
  const clipMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.75, roughness: 0.25 });

  const knotCore = new THREE.Mesh(new THREE.TorusKnotGeometry(0.068, 0.022, 48, 8, 2, 3), ropeMat);
  knotCore.castShadow = true;
  knotGroup.add(knotCore);

  const ropeTailL = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.013, 0.32, 10), ropeMat);
  ropeTailL.position.set(-0.14, 0.04, 0.04);
  ropeTailL.rotation.z = 1.15;
  knotGroup.add(ropeTailL);

  const ropeTailR = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.013, 0.32, 10), ropeMat);
  ropeTailR.position.set(0.14, 0.04, 0.04);
  ropeTailR.rotation.z = -1.15;
  knotGroup.add(ropeTailR);

  const carabinerClip = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.011, 8, 18), clipMat);
  carabinerClip.position.set(0, 0.06, 0.05);
  knotGroup.add(carabinerClip);
  root.add(knotGroup);

  // Quilted White Oil-Only Absorbent Pads (drop onto slick in Step 4)
  const padMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9, metalness: 0.0 });
  const pads: THREE.Mesh[] = [];
  const padTargets: Array<[number, number, number, number]> = [
    [-0.55, -0.472, 0.02, 0.2],
    [-0.12, -0.472, 0.28, -0.35],
    [0.24, -0.472, -0.08, 0.5],
  ];
  padTargets.forEach((_, idx) => {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.02, 0.32), padMat);
    pad.position.set(1.65, -0.25 + idx * 0.03, -0.92);
    pad.castShadow = true;
    root.add(pad);
    pads.push(pad);
  });

  // Left & Right Articulated Safety-Gloved Hands
  const leftHand = createGlovedHand('left');
  const rightHand = createGlovedHand('right');
  root.add(leftHand.group);
  root.add(rightHand.group);

  // Anchor dummy objects for clean leader-line callouts
  const boomLabelAnchor = new THREE.Object3D();
  boomLabelAnchor.position.set(-1.32, -0.38, 0.25);
  root.add(boomLabelAnchor);

  const padsLabelAnchor = new THREE.Object3D();
  padsLabelAnchor.position.set(-0.18, -0.44, 0.22);
  root.add(padsLabelAnchor);

  const steps: ProcedureStepInfo[] = [
    {
      title: '1. Lift Yellow Boom',
      instruction: 'Both gloved hands pick up the braided yellow oleophilic absorbent boom sock from the 240L Spill Kit.',
    },
    {
      title: '2. Lay Closed Ring',
      instruction: 'Hands lower and curve the yellow boom tightly around the hydraulic oil slick — NEVER wash with water.',
    },
    {
      title: '3. Tie Rope Knot Tight',
      instruction: 'Overlap boom ends by 30cm, lock the red clip, and cinch the yellow braided tie-rope knot tight so zero oil escapes.',
    },
    {
      title: '4. Seal Sump & Valve',
      instruction: 'Place the red neoprene seal mat over the dewatering sump grate, drop white oil pads, and close the hydraulic shutoff valve.',
    },
  ];

  // Helper to compute exact ring position for boom segment i
  const cx = -0.22;
  const cz = 0.15;
  const rx = 1.24;
  const rz = 1.02;

  const update = (stepIndex: number, stepProgress: number, elapsedSec: number) => {
    const p = easeInOut(stepProgress);

    // Subtle specular oil shimmer
    oilMat.roughness = 0.05 + Math.sin(elapsedSec * 2.2) * 0.02;

    if (stepIndex === 0) {
      // STEP 1: Hands pick up folded yellow boom from the 240L Spill Kit and lift it over the spill
      const liftY = lerp(-0.18, 0.58, p);
      const liftX = lerp(1.62, -0.15, p);
      const liftZ = lerp(-0.85, 0.22, p);

      for (let i = 0; i < SEG_COUNT; i++) {
        const u = i / (SEG_COUNT - 1) - 0.5; // -0.5..0.5
        const sag = -Math.cos(u * Math.PI) * 0.28 * p;
        const spread = lerp(0.55, 1.45, p);
        boomSegments[i].position.set(liftX + u * spread, liftY + sag, liftZ + Math.sin(u * Math.PI) * 0.22);
        boomSegments[i].rotation.set(0, 0, Math.PI / 2 + u * 0.5 * p);
      }
      knotGroup.visible = false;

      // Hands grip both ends of the lifted yellow boom!
      leftHand.group.position.set(liftX - lerp(0.28, 0.72, p), liftY + 0.12, liftZ + 0.08);
      leftHand.group.rotation.set(0.55, 0.35, -0.15);
      leftHand.setGrip(0.92);

      rightHand.group.position.set(liftX + lerp(0.28, 0.72, p), liftY + 0.12, liftZ + 0.08);
      rightHand.group.rotation.set(0.55, -0.35, 0.15);
      rightHand.setGrip(0.92);

      // Reset mat, pads, valve
      drainMat.position.set(1.65, -0.44, -0.42);
      pads.forEach((pad, idx) => pad.position.set(1.65, -0.22 + idx * 0.03, -0.92));
      valveWheel.rotation.y = 0;
    } else if (stepIndex === 1) {
      // STEP 2: Hands lower & unfurl the yellow boom into a full 360° perimeter ring around the oil spill
      for (let i = 0; i < SEG_COUNT; i++) {
        const frac = i / (SEG_COUNT - 1);
        const angle = Math.PI * 0.5 + frac * Math.PI * 2; // starts & closes at front (z = +rz)
        const ringX = cx + Math.cos(angle) * rx;
        const ringZ = cz + Math.sin(angle) * rz;
        // Start lifted in an arc -> smoothly settle onto concrete floor segment by segment
        const localP = easeInOut(clamp01((p * 1.35) - frac * 0.35));
        const startX = cx + (frac - 0.5) * 1.45;
        const startZ = cz + 0.15;
        const x = lerp(startX, ringX, localP);
        const z = lerp(startZ, ringZ, localP);
        const y = lerp(0.42, -0.41, localP);
        boomSegments[i].position.set(x, y, z);
        // Tangent alignment around ellipse
        const tx = -Math.sin(angle) * rx;
        const tz = Math.cos(angle) * rz;
        const yaw = Math.atan2(tx, tz);
        boomSegments[i].rotation.set(Math.PI / 2, 0, -yaw);
      }
      knotGroup.visible = p > 0.78;
      knotGroup.scale.setScalar(p > 0.78 ? clamp01((p - 0.78) / 0.22) : 0.01);

      // Hands glide around the left & right flanks guiding the yellow boom down onto the concrete!
      const sweepAng = lerp(Math.PI * 1.15, Math.PI * 0.55, p);
      leftHand.group.position.set(cx - Math.cos(sweepAng - Math.PI * 0.5) * rx, lerp(0.32, -0.22, p), cz + Math.sin(sweepAng) * rz);
      leftHand.group.rotation.set(0.85, 0.25, 0);
      leftHand.setGrip(0.85);

      rightHand.group.position.set(cx + Math.cos(sweepAng - Math.PI * 0.5) * rx, lerp(0.32, -0.22, p), cz + Math.sin(sweepAng) * rz);
      rightHand.group.rotation.set(0.85, -0.25, 0);
      rightHand.setGrip(0.85);

      drainMat.position.set(1.65, -0.44, -0.42);
      pads.forEach((pad, idx) => pad.position.set(1.65, -0.22 + idx * 0.03, -0.92));
      valveWheel.rotation.y = 0;
    } else if (stepIndex === 2) {
      // STEP 3: Both hands overlap the boom ends & tie/cinch the braided yellow rope knot tight!
      for (let i = 0; i < SEG_COUNT; i++) {
        const frac = i / (SEG_COUNT - 1);
        const angle = Math.PI * 0.5 + frac * Math.PI * 2;
        const ringX = cx + Math.cos(angle) * rx;
        const ringZ = cz + Math.sin(angle) * rz;
        boomSegments[i].position.set(ringX, -0.41, ringZ);
        const tx = -Math.sin(angle) * rx;
        const tz = Math.cos(angle) * rz;
        boomSegments[i].rotation.set(Math.PI / 2, 0, -Math.atan2(tx, tz));
      }

      knotGroup.visible = true;
      knotGroup.position.set(cx, -0.36, cz + rz + 0.02);
      // Cinch animation: knot tightens & rope tails pull smoothly outward twice!
      const pullCycle = Math.sin(p * Math.PI * 2);
      const cinch = 0.78 + 0.35 * p;
      knotCore.scale.set(cinch, cinch, cinch);
      knotCore.rotation.y = p * Math.PI * 2;
      const pullOut = 0.16 + Math.abs(pullCycle) * 0.18 + p * 0.12;
      ropeTailL.position.set(-pullOut, 0.04 + Math.abs(pullCycle) * 0.05, 0.05);
      ropeTailR.position.set(pullOut, 0.04 + Math.abs(pullCycle) * 0.05, 0.05);

      // Hands physically hold the left & right rope ends, cross/tie, and pull tight!
      leftHand.group.position.set(cx - pullOut - 0.12, -0.18 + Math.abs(pullCycle) * 0.08, cz + rz + 0.12);
      leftHand.group.rotation.set(0.75, 0.55, -0.2 * pullCycle);
      leftHand.setGrip(1.0);

      rightHand.group.position.set(cx + pullOut + 0.12, -0.18 + Math.abs(pullCycle) * 0.08, cz + rz + 0.12);
      rightHand.group.rotation.set(0.75, -0.55, 0.2 * pullCycle);
      rightHand.setGrip(1.0);

      drainMat.position.set(1.65, -0.44, -0.42);
      pads.forEach((pad, idx) => pad.position.set(1.65, -0.22 + idx * 0.03, -0.92));
      valveWheel.rotation.y = 0;
    } else {
      // STEP 4: Seal Sump Drain with red neoprene mat + Drop White Oil Pads + Twist Shutoff Valve Closed!
      for (let i = 0; i < SEG_COUNT; i++) {
        const frac = i / (SEG_COUNT - 1);
        const angle = Math.PI * 0.5 + frac * Math.PI * 2;
        boomSegments[i].position.set(cx + Math.cos(angle) * rx, -0.41, cz + Math.sin(angle) * rz);
        const tx = -Math.sin(angle) * rx;
        const tz = Math.cos(angle) * rz;
        boomSegments[i].rotation.set(Math.PI / 2, 0, -Math.atan2(tx, tz));
      }
      knotGroup.visible = true;
      knotGroup.position.set(cx, -0.36, cz + rz + 0.02);

      // Red sump drain cover slides cleanly onto the dewatering sump grate
      const matP = easeInOut(clamp01(p * 1.6));
      drainMat.position.set(lerp(1.65, 1.25, matP), lerp(-0.22, -0.468, matP), lerp(-0.42, 0.85, matP));

      // White absorbent pads drop sequentially onto the contained oil pool
      pads.forEach((pad, idx) => {
        const padP = easeInOut(clamp01((p - idx * 0.15) * 2.0));
        const [tx, ty, tz, rotY] = padTargets[idx];
        pad.position.set(lerp(1.25, tx, padP), lerp(0.18, ty, padP), lerp(-0.55, tz, padP));
        pad.rotation.y = rotY * padP;
      });

      // Left hand places red sump drain mat
      leftHand.group.position.set(drainMat.position.x - 0.15, drainMat.position.y + 0.22, drainMat.position.z + 0.15);
      leftHand.group.rotation.set(0.95, 0.15, 0);
      leftHand.setGrip(matP < 0.85 ? 0.9 : 0.2);

      // Right hand moves to upstream red valve wheel and twists it clockwise CLOSED!
      const valveP = easeInOut(clamp01((p - 0.35) / 0.65));
      valveWheel.rotation.y = -valveP * Math.PI * 2.5;
      rightHand.group.position.set(
        lerp(0.15, -0.35 + Math.cos(valveP * 4) * 0.08, clamp01(p * 2)),
        lerp(0.1, 0.24, clamp01(p * 2)),
        lerp(0.1, -1.32, clamp01(p * 2)),
      );
      rightHand.group.rotation.set(1.05, -valveP * 0.8, 0);
      rightHand.setGrip(0.95);
    }
  };

  const callouts: CalloutAnchor[] = [
    {
      id: 'yellow_boom',
      label: 'Yellow Oleophilic Boom',
      description: 'Braided oil-only absorbent sock placed in a closed 360° perimeter ring to block oil spread without absorbing water.',
      anchorObject: boomLabelAnchor,
      side: 'left',
      slotIndex: 0,
      color: '#facc15',
    },
    {
      id: 'rope_knot',
      label: 'Overlap & Rope Tie Knot',
      description: 'Overlap boom ends by 30cm, latch the red steel clip, and cinch the yellow tie-rope knot tightly to eliminate seepage gaps.',
      anchorObject: knotGroup,
      side: 'left',
      slotIndex: 1,
      color: '#f59e0b',
    },
    {
      id: 'oil_slick',
      label: 'Hydraulic Oil Slick',
      description: 'Dark Class-B hydrocarbon pool — NEVER wash down with water; contain first and absorb using white oleophilic pads.',
      anchorObject: padsLabelAnchor,
      side: 'left',
      slotIndex: 2,
      color: '#38bdf8',
    },
    {
      id: 'shutoff_valve',
      label: 'Hydraulic Shutoff Valve',
      description: 'Close the upstream red handwheel isolation valve immediately to stop active hydraulic pressure feed.',
      anchorObject: valveWheel,
      side: 'right',
      slotIndex: 0,
      color: '#ef4444',
    },
    {
      id: 'spill_kit',
      label: '240L Oil Spill Kit Bin',
      description: 'Mobile yellow HazMat wheelie bin stocked with yellow booms, white oil-only pads, neoprene drain mat & disposal bags.',
      anchorObject: kitGroup,
      localOffset: new THREE.Vector3(0, 0.35, 0),
      side: 'right',
      slotIndex: 1,
      color: '#eab308',
    },
    {
      id: 'sump_drain',
      label: 'Sump Drain & Seal Mat',
      description: 'Seal the dewatering sump grate with the red neoprene drain cover mat so hydrocarbons never enter mine water drainage.',
      anchorObject: sumpGroup,
      side: 'right',
      slotIndex: 2,
      color: '#fb7185',
    },
  ];

  update(0, 0.5, 0);

  return {
    presetKey: 'oil_spill',
    root,
    cameraPos: [0.35, 2.35, 3.65],
    cameraTarget: [0.05, -0.35, 0.05],
    callouts,
    steps,
    update,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

// ===== SCENE 2: FIRE EXTINGUISHER (P.A.S.S. METHOD + PULL PIN + SPRAY CONE) =====
function buildFireExtinguisherScene(): BuiltProceduralScene {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const gaugeTex = createPressureGaugeTexture();
  disposables.push(gaugeTex);

  // Subtle floor pad
  const floor = new THREE.Mesh(
    new THREE.CylinderGeometry(2.2, 2.2, 0.08, 48),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.15 }),
  );
  floor.position.set(0.3, -1.04, 0);
  floor.receiveShadow = true;
  root.add(floor);

  // Pressurized Red Steel Extinguisher Assembly
  const extGroup = new THREE.Group();
  extGroup.position.set(-0.65, -0.15, 0);

  const redPaint = new THREE.MeshPhysicalMaterial({
    color: 0xdc2626,
    metalness: 0.38,
    roughness: 0.24,
    clearcoat: 0.8,
    clearcoatRoughness: 0.15,
  });
  const blackBandMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.25 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.88, roughness: 0.22 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.82, roughness: 0.3 });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.32, 36), redPaint);
  body.castShadow = true;
  extGroup.add(body);

  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.36, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), redPaint);
  shoulder.position.set(0, 0.66, 0);
  shoulder.castShadow = true;
  extGroup.add(shoulder);

  const baseSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.375, 0.385, 0.14, 32), blackBandMat);
  baseSkirt.position.set(0, -0.72, 0);
  extGroup.add(baseSkirt);

  const classBand = new THREE.Mesh(new THREE.CylinderGeometry(0.366, 0.366, 0.22, 36), blackBandMat);
  classBand.position.set(0, 0.25, 0);
  extGroup.add(classBand);

  const brassCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.24, 24), brassMat);
  brassCollar.position.set(0, 1.06, 0);
  extGroup.add(brassCollar);

  // Dial Pressure Gauge
  const gaugeHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.04, 24), brassMat);
  gaugeHousing.rotation.x = Math.PI / 2;
  gaugeHousing.position.set(0, 1.04, 0.12);
  extGroup.add(gaugeHousing);
  const gaugeFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.072, 24),
    new THREE.MeshBasicMaterial({ map: gaugeTex }),
  );
  gaugeFace.position.set(0, 1.04, 0.142);
  extGroup.add(gaugeFace);

  // Lower Carry Handle & Pivoting Upper Squeeze Lever
  const lowerHandle = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.045, 0.06), steelMat);
  lowerHandle.position.set(-0.26, 1.08, 0);
  lowerHandle.rotation.z = 0.08;
  extGroup.add(lowerHandle);

  const leverPivot = new THREE.Group();
  leverPivot.position.set(-0.04, 1.16, 0);
  const upperLever = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.048, 0.065), new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.45, roughness: 0.3 }));
  upperLever.position.set(-0.22, 0.08, 0);
  upperLever.rotation.z = -0.32;
  leverPivot.add(upperLever);
  extGroup.add(leverPivot);

  // Yellow Metal Ring Safety Pull-Pin (animates pulling out in Step 1!)
  const pinGroup = new THREE.Group();
  pinGroup.position.set(0.04, 1.14, 0.09);
  const pinShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.22, 12), new THREE.MeshStandardMaterial({ color: 0xfde047, metalness: 0.8, roughness: 0.2 }));
  pinShaft.rotation.x = Math.PI / 2;
  pinGroup.add(pinShaft);
  const pinRing = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.015, 10, 24), new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.75, roughness: 0.22 }));
  pinRing.position.set(0, 0, 0.14);
  pinGroup.add(pinRing);
  extGroup.add(pinGroup);

  // Flexible Discharge Hose + Aimable CO2 Horn Nozzle
  const nozzlePivot = new THREE.Group();
  nozzlePivot.position.set(0.12, 1.04, 0);
  const hoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.32, -0.22, 0.08),
    new THREE.Vector3(0.58, -0.58, 0.12),
    new THREE.Vector3(0.85, -0.68, 0.05),
  ]);
  const hose = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 24, 0.036, 12, false), blackBandMat);
  hose.castShadow = true;
  nozzlePivot.add(hose);

  const horn = new THREE.Mesh(new THREE.ConeGeometry(0.145, 0.38, 24, 1, true), blackBandMat);
  horn.rotation.z = Math.PI / 2;
  horn.position.set(1.06, -0.68, 0.05);
  nozzlePivot.add(horn);

  // Animated CO2 / Dry Powder Extinguishing Spray Cone
  const sprayCone = new THREE.Mesh(
    new THREE.ConeGeometry(0.42, 1.25, 24, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.48, side: THREE.DoubleSide }),
  );
  sprayCone.rotation.z = Math.PI / 2;
  sprayCone.position.set(1.78, -0.68, 0.05);
  sprayCone.visible = false;
  nozzlePivot.add(sprayCone);
  extGroup.add(nozzlePivot);
  root.add(extGroup);

  // Animated 3D Incipient Fire Target (right side of scene)
  const fireGroup = new THREE.Group();
  fireGroup.position.set(1.38, -0.82, 0.05);
  const flameOuter = new THREE.Mesh(
    new THREE.ConeGeometry(0.34, 0.78, 18),
    new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.82 }),
  );
  flameOuter.position.y = 0.36;
  fireGroup.add(flameOuter);
  const flameInner = new THREE.Mesh(
    new THREE.ConeGeometry(0.2, 0.52, 16),
    new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.92 }),
  );
  flameInner.position.y = 0.25;
  fireGroup.add(flameInner);
  root.add(fireGroup);

  // Gloved Hands
  const leftHand = createGlovedHand('left');
  const rightHand = createGlovedHand('right');
  root.add(leftHand.group);
  root.add(rightHand.group);

  const steps: ProcedureStepInfo[] = [
    {
      title: '1. P — Pull Safety Pin',
      instruction: 'Hold the extinguisher neck steady with left hand; right gloved hand twists & pulls the yellow ring pin out, breaking the tamper seal.',
    },
    {
      title: '2. A — Aim Low at Base',
      instruction: 'Stand 2–3m upwind and grip the CO2 horn/hose firmly, aiming directly at the BASE of the flames (not the smoke top).',
    },
    {
      title: '3. S — Squeeze Lever',
      instruction: 'Left gloved hand squeezes the yellow operating lever down smoothly against the carry handle to release the extinguishing jet.',
    },
    {
      title: '4. S — Sweep Side-to-Side',
      instruction: 'Right hand sweeps the nozzle evenly side-to-side across the base of the fire until completely extinguished.',
    },
  ];

  const update = (stepIndex: number, stepProgress: number, elapsedSec: number) => {
    const p = easeInOut(stepProgress);
    const flicker = 0.92 + Math.sin(elapsedSec * 14) * 0.12;

    if (stepIndex === 0) {
      // P: Pull Pin!
      pinGroup.position.set(0.04, 1.14, lerp(0.09, 0.56, p));
      pinGroup.rotation.z = p * 1.4;
      leverPivot.rotation.z = 0;
      nozzlePivot.rotation.set(0, 0, 0);
      sprayCone.visible = false;
      fireGroup.scale.set(1, flicker, 1);

      leftHand.group.position.set(-0.98, 0.94, 0.02);
      leftHand.group.rotation.set(0.2, 1.25, 0);
      leftHand.setGrip(0.85);

      rightHand.group.position.set(-0.56, 0.98, lerp(0.28, 0.72, p));
      rightHand.group.rotation.set(0.15, -0.25, 0);
      rightHand.setGrip(0.95);
    } else if (stepIndex === 1) {
      // A: Aim Low at Base
      pinGroup.position.set(0.04, 1.14, 0.56);
      leverPivot.rotation.z = 0;
      nozzlePivot.rotation.set(0, 0, lerp(0.0, -0.14, p));
      sprayCone.visible = false;
      fireGroup.scale.set(1, flicker, 1);

      leftHand.group.position.set(-0.95, 1.0, 0.02);
      leftHand.group.rotation.set(0.25, 1.35, 0);
      leftHand.setGrip(0.75);

      rightHand.group.position.set(lerp(0.0, 0.16, p), lerp(0.32, 0.18, p), 0.18);
      rightHand.group.rotation.set(0.4, -0.35, 0);
      rightHand.setGrip(0.92);
    } else if (stepIndex === 2) {
      // S: Squeeze Lever -> Blast Spray Cone!
      pinGroup.position.set(0.04, 1.14, 0.56);
      leverPivot.rotation.z = lerp(0, 0.28, p);
      nozzlePivot.rotation.set(0, 0, -0.14);
      sprayCone.visible = p > 0.25;
      sprayCone.scale.set(1, 0.8 + Math.sin(elapsedSec * 24) * 0.15, 1);
      fireGroup.scale.set(lerp(1, 0.72, p), lerp(1, 0.7, p) * flicker, lerp(1, 0.72, p));

      leftHand.group.position.set(-0.94, lerp(1.06, 0.98, p), 0.02);
      leftHand.group.rotation.set(0.3, 1.4, 0);
      leftHand.setGrip(lerp(0.6, 1.0, p));

      rightHand.group.position.set(0.16, 0.18, 0.18);
      rightHand.group.rotation.set(0.4, -0.35, 0);
      rightHand.setGrip(0.95);
    } else {
      // S: Sweep Side-to-Side -> Extinguish Flames!
      pinGroup.position.set(0.04, 1.14, 0.56);
      leverPivot.rotation.z = 0.28;
      const sweep = Math.sin(p * Math.PI * 4) * 0.26;
      nozzlePivot.rotation.set(0, sweep, -0.14);
      sprayCone.visible = true;
      sprayCone.scale.set(1, 0.88 + Math.sin(elapsedSec * 26) * 0.14, 1);
      const shrink = Math.max(0.06, 0.72 * (1 - p * 0.92));
      fireGroup.scale.set(shrink, shrink * flicker, shrink);

      leftHand.group.position.set(-0.94, 0.98, 0.02);
      leftHand.group.rotation.set(0.3, 1.4, 0);
      leftHand.setGrip(1.0);

      rightHand.group.position.set(0.16, 0.18, 0.18 - sweep * 0.55);
      rightHand.group.rotation.set(0.4, -0.35 + sweep, 0);
      rightHand.setGrip(0.95);
    }
  };

  const callouts: CalloutAnchor[] = [
    {
      id: 'pull_pin',
      label: 'Safety Pull-Pin (STEP 1)',
      description: 'Twist & pull this yellow metal ring pin cleanly out to snap the red tamper seal before squeezing.',
      anchorObject: pinGroup,
      side: 'left',
      slotIndex: 0,
      color: '#facc15',
    },
    {
      id: 'squeeze_lever',
      label: 'Operating Squeeze Lever',
      description: 'Squeeze smoothly downward against the carry handle to discharge extinguishing agent.',
      anchorObject: leverPivot,
      localOffset: new THREE.Vector3(-0.22, 0.06, 0),
      side: 'left',
      slotIndex: 1,
      color: '#fbbf24',
    },
    {
      id: 'class_band',
      label: 'CO2 Black Class Band',
      description: 'CO2 (Black Band) for live electrical fires; Class D ONLY for Aluminium/Zinc metal fires — strictly ZERO water.',
      anchorObject: classBand,
      side: 'left',
      slotIndex: 2,
      color: '#94a3b8',
    },
    {
      id: 'pressure_gauge',
      label: 'Green Pressure Gauge',
      description: 'Confirm needle sits inside the GREEN operating arc before approaching an incipient fire.',
      anchorObject: gaugeHousing,
      side: 'right',
      slotIndex: 0,
      color: '#22c55e',
    },
    {
      id: 'discharge_horn',
      label: 'CO2 Discharge Horn',
      description: 'Hold insulated grip behind the horn (never bare barrel — freeze burn risk) and aim low.',
      anchorObject: horn,
      side: 'right',
      slotIndex: 1,
      color: '#38bdf8',
    },
    {
      id: 'fire_base',
      label: 'Aim Low at Fire Base',
      description: 'Sweep side-to-side across the burning fuel base from 2–3m upwind; evacuate immediately if uncontrolled.',
      anchorObject: fireGroup,
      side: 'right',
      slotIndex: 2,
      color: '#f97316',
    },
  ];

  update(0, 0.5, 0);

  return {
    presetKey: 'fire_extinguisher',
    root,
    cameraPos: [0.45, 0.95, 3.65],
    cameraTarget: [0.1, -0.05, 0.05],
    callouts,
    steps,
    update,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

// ===== SCENE 3: MINER HELMET, LED CAP LAMP, RESERVE TORCH & 4-GAS DETECTOR =====
function buildMinerPpeScene(): BuiltProceduralScene {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const gasTex = createGasDetectorScreenTexture();
  disposables.push(gasTex);

  const stand = new THREE.Mesh(
    new THREE.CylinderGeometry(2.1, 2.2, 0.08, 48),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.15 }),
  );
  stand.position.set(0.1, -0.78, 0);
  stand.receiveShadow = true;
  root.add(stand);

  // Sculpted Yellow IS-2925 Mining Hard Hat
  const helmetGroup = new THREE.Group();
  helmetGroup.position.set(-0.52, -0.35, 0);
  const helmetMat = new THREE.MeshPhysicalMaterial({ color: 0xfacc15, roughness: 0.25, metalness: 0.08, clearcoat: 0.7 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.56, 36, 20, 0, Math.PI * 2, 0, Math.PI * 0.54), helmetMat);
  dome.castShadow = true;
  helmetGroup.add(dome);
  const crownRib = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.82), helmetMat);
  crownRib.position.set(0, 0.51, 0);
  helmetGroup.add(crownRib);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.65, 0.045, 36), helmetMat);
  brim.scale.set(1.0, 1, 1.16);
  brim.position.set(0, -0.04, 0.08);
  helmetGroup.add(brim);

  const lampBracket = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.2, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.65, roughness: 0.35 }),
  );
  lampBracket.position.set(0, 0.24, 0.56);
  helmetGroup.add(lampBracket);
  root.add(helmetGroup);

  // Cordless LED Miner Cap Lamp + Volumetric Beam Cone
  const lampGroup = new THREE.Group();
  const lampBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.125, 0.115, 0.22, 24),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.55, roughness: 0.3 }),
  );
  lampBody.rotation.x = Math.PI / 2;
  lampBody.castShadow = true;
  lampGroup.add(lampBody);
  const lampLens = new THREE.Mesh(
    new THREE.CircleGeometry(0.105, 24),
    new THREE.MeshBasicMaterial({ color: 0xbae6fd }),
  );
  lampLens.position.set(0, 0, 0.112);
  lampGroup.add(lampLens);
  const beamCone = new THREE.Mesh(
    new THREE.ConeGeometry(0.45, 1.5, 24, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.22, side: THREE.DoubleSide }),
  );
  beamCone.rotation.x = -Math.PI / 2;
  beamCone.position.set(0, 0, 0.86);
  lampGroup.add(beamCone);
  root.add(lampGroup);

  // Ruggedized Orange 4-Gas Detector (O2 / CO / H2S / LEL)
  const gasGroup = new THREE.Group();
  gasGroup.position.set(0.85, 0.02, 0.15);
  gasGroup.rotation.y = -0.35;
  const gasBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.68, 0.18),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45, metalness: 0.12 }),
  );
  gasBody.castShadow = true;
  gasGroup.add(gasBody);
  const gasScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.26), new THREE.MeshBasicMaterial({ map: gasTex }));
  gasScreen.position.set(0, 0.12, 0.095);
  gasGroup.add(gasScreen);
  const gasLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.036, 16, 16),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.8 }),
  );
  gasLed.position.set(0.13, -0.15, 0.095);
  gasGroup.add(gasLed);
  root.add(gasGroup);

  // ATEX Reserve Emergency Torch
  const torchGroup = new THREE.Group();
  torchGroup.position.set(0.75, -0.62, 0.65);
  torchGroup.rotation.y = 0.25;
  const torchTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.068, 0.72, 24),
    new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.35, roughness: 0.38 }),
  );
  torchTube.rotation.z = Math.PI / 2;
  torchTube.castShadow = true;
  torchGroup.add(torchTube);
  const torchBeam = new THREE.Mesh(
    new THREE.ConeGeometry(0.24, 0.75, 20, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.22, side: THREE.DoubleSide }),
  );
  torchBeam.rotation.z = -Math.PI / 2;
  torchBeam.position.set(0.72, 0, 0);
  torchGroup.add(torchBeam);
  root.add(torchGroup);

  const leftHand = createGlovedHand('left');
  const rightHand = createGlovedHand('right');
  root.add(leftHand.group);
  root.add(rightHand.group);

  const steps: ProcedureStepInfo[] = [
    {
      title: '1. Clip Cordless Cap Lamp',
      instruction: 'Slide the IP68 cordless LED cap lamp firmly onto the helmet front bracket until the latch clicks locked.',
    },
    {
      title: '2. Test Beam & Reserve Torch',
      instruction: 'Verify >90% green charge, cycle High → Low → SOS Strobe beam, and test your ATEX reserve emergency torch.',
    },
    {
      title: '3. Bump-Test 4-Gas Detector',
      instruction: 'Zero the 4-gas detector in fresh air (O2 20.9%, CO 0ppm, H2S 0ppm, LEL 0%) and clip inside the collar breathing zone.',
    },
  ];

  const update = (stepIndex: number, stepProgress: number, elapsedSec: number) => {
    const p = easeInOut(stepProgress);
    if (stepIndex === 0) {
      lampGroup.position.set(-0.52, lerp(0.32, -0.11, p), lerp(0.78, 0.66, p));
      beamCone.visible = false;
      torchBeam.visible = false;
      leftHand.group.position.set(-0.52, lampGroup.position.y + 0.14, lampGroup.position.z + 0.18);
      leftHand.group.rotation.set(0.5, 0.1, 0);
      leftHand.setGrip(0.9);
      rightHand.group.position.set(1.25, -0.2, 0.72);
      rightHand.group.rotation.set(0.2, -0.4, 0);
      rightHand.setGrip(0.25);
    } else if (stepIndex === 1) {
      lampGroup.position.set(-0.52, -0.11, 0.66);
      beamCone.visible = true;
      (beamCone.material as THREE.MeshBasicMaterial).opacity = 0.16 + Math.abs(Math.sin(elapsedSec * 7)) * 0.22;
      torchBeam.visible = p > 0.3;
      leftHand.group.position.set(-0.32, -0.08, 0.78);
      leftHand.group.rotation.set(0.3, -0.6, 0);
      leftHand.setGrip(0.75);
      rightHand.group.position.set(0.68, -0.42, 0.76);
      rightHand.group.rotation.set(0.85, -0.25, 0);
      rightHand.setGrip(0.88);
    } else {
      lampGroup.position.set(-0.52, -0.11, 0.66);
      beamCone.visible = true;
      torchBeam.visible = false;
      gasGroup.position.set(0.85, lerp(0.02, 0.22, p), 0.15);
      (gasLed.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.6 + Math.sin(elapsedSec * 10) * 0.5;
      leftHand.group.position.set(-1.18, -0.18, 0.4);
      leftHand.setGrip(0.3);
      rightHand.group.position.set(0.95, gasGroup.position.y - 0.12, 0.42);
      rightHand.group.rotation.set(0.25, -0.45, 0);
      rightHand.setGrip(0.9);
    }
  };

  const callouts: CalloutAnchor[] = [
    {
      id: 'hard_hat',
      label: 'IS-2925 Mining Hard Hat',
      description: 'Inspect shell for cracks and fasten chin strap snugly before entering underground headings.',
      anchorObject: dome,
      localOffset: new THREE.Vector3(0, 0.35, 0),
      side: 'left',
      slotIndex: 0,
      color: '#facc15',
    },
    {
      id: 'cap_lamp',
      label: 'Cordless LED Cap Lamp',
      description: 'IP68 intrinsically safe LED beam with 14+ hr runtime; cycle High → Low → SOS Strobe.',
      anchorObject: lampGroup,
      side: 'left',
      slotIndex: 1,
      color: '#38bdf8',
    },
    {
      id: 'gas_detector',
      label: '4-Gas Detector (O2/CO/H2S)',
      description: 'Fresh-air zero check must confirm O2 20.9%, CO 0ppm, H2S 0ppm, LEL 0% before shift entry.',
      anchorObject: gasGroup,
      localOffset: new THREE.Vector3(0, 0.25, 0),
      side: 'right',
      slotIndex: 0,
      color: '#f97316',
    },
    {
      id: 'reserve_torch',
      label: 'ATEX Reserve Torch',
      description: 'Mandatory backup intrinsically safe emergency torch kept in vest pocket for power-outage egress.',
      anchorObject: torchGroup,
      side: 'right',
      slotIndex: 1,
      color: '#eab308',
    },
  ];

  update(0, 0.5, 0);

  return {
    presetKey: 'miner_cap_lamp',
    root,
    cameraPos: [0.35, 1.05, 3.25],
    cameraTarget: [0.1, -0.15, 0.1],
    callouts,
    steps,
    update,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

// ===== SCENE 4: CRUSHER CONTROL PANEL & ONE-MAN-ONE-LOCK LOTO =====
function buildLotoPanelScene(): BuiltProceduralScene {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const hmiTex = createHmiScreenTexture();
  disposables.push(hmiTex);

  const cabinetMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.32 });
  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.65, 0.56), cabinetMat);
  cabinet.castShadow = true;
  cabinet.receiveShadow = true;
  root.add(cabinet);

  // SCADA HMI Screen
  const hmi = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.52), new THREE.MeshBasicMaterial({ map: hmiTex }));
  hmi.position.set(-0.48, 0.38, 0.285);
  root.add(hmi);

  // Red Mushroom E-STOP
  const estopGroup = new THREE.Group();
  estopGroup.position.set(-0.62, -0.26, 0.31);
  const estopCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 24), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 }));
  estopCollar.rotation.x = Math.PI / 2;
  estopGroup.add(estopCollar);
  const estopCap = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.11, 0.12, 24), new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.25, roughness: 0.3 }));
  estopCap.rotation.x = Math.PI / 2;
  estopCap.position.z = 0.06;
  estopGroup.add(estopCap);
  root.add(estopGroup);

  // Green START Button (Try-Start)
  const startBtn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.1, 0.08, 24),
    new THREE.MeshStandardMaterial({ color: 0x16a34a, metalness: 0.25, roughness: 0.3 }),
  );
  startBtn.rotation.x = Math.PI / 2;
  startBtn.position.set(-0.14, -0.26, 0.3);
  root.add(startBtn);

  // Yellow Rotary Interlock Switch
  const interlockBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.42, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.4 }),
  );
  interlockBase.position.set(0.55, 0.18, 0.3);
  root.add(interlockBase);

  const interlockLever = new THREE.Group();
  interlockLever.position.set(0.55, 0.18, 0.36);
  const leverBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.42, 0.09),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.35, roughness: 0.3 }),
  );
  interlockLever.add(leverBar);
  root.add(interlockLever);

  // Steel Scissor Hasp + Personal Red Padlock
  const hasp = new THREE.Mesh(
    new THREE.TorusGeometry(0.12, 0.025, 10, 24),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.88, roughness: 0.2 }),
  );
  hasp.position.set(0.55, -0.14, 0.38);
  root.add(hasp);

  const padlockGroup = new THREE.Group();
  padlockGroup.position.set(0.55, -0.4, 0.39);
  const lockBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.26, 0.1),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.45, roughness: 0.3 }),
  );
  padlockGroup.add(lockBody);
  const lockShackle = new THREE.Mesh(
    new THREE.TorusGeometry(0.075, 0.018, 8, 18, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.18 }),
  );
  lockShackle.position.set(0, 0.13, 0);
  padlockGroup.add(lockShackle);
  root.add(padlockGroup);

  const leftHand = createGlovedHand('left');
  const rightHand = createGlovedHand('right');
  root.add(leftHand.group);
  root.add(rightHand.group);

  const steps: ProcedureStepInfo[] = [
    { title: '1. Press Red E-STOP', instruction: 'Press the red mushroom E-STOP cleanly inward to halt crusher drive.' },
    { title: '2. Twist Interlock 90° OFF', instruction: 'Grip the red/yellow rotary disconnect lever and twist 90° clockwise to OFF/ISOLATED.' },
    { title: '3. Lock Hasp & Red Padlock', instruction: 'Insert the steel scissor hasp and snap your personal red One-Man-One-Lock padlock shut.' },
    { title: '4. Try-Start Zero Energy', instruction: 'Press green START to verify 0.0 kW / 0.0 bar zero stored energy on SCADA HMI.' },
  ];

  const update = (stepIndex: number, stepProgress: number) => {
    const p = easeInOut(stepProgress);
    if (stepIndex === 0) {
      estopCap.position.z = lerp(0.06, 0.025, p);
      interlockLever.rotation.z = 0;
      hasp.visible = false;
      padlockGroup.visible = false;
      leftHand.group.position.set(-0.62, -0.26, lerp(0.75, 0.52, p));
      leftHand.group.rotation.set(0, Math.PI, 0);
      leftHand.setGrip(0.4);
      rightHand.group.position.set(1.3, -0.5, 0.7);
      rightHand.setGrip(0.2);
    } else if (stepIndex === 1) {
      estopCap.position.z = 0.025;
      interlockLever.rotation.z = lerp(0, -Math.PI / 2, p);
      hasp.visible = false;
      padlockGroup.visible = false;
      leftHand.group.position.set(-1.3, -0.5, 0.7);
      rightHand.group.position.set(0.55, 0.18, 0.56);
      rightHand.group.rotation.set(0, Math.PI, -p * Math.PI * 0.45);
      rightHand.setGrip(0.95);
    } else if (stepIndex === 2) {
      estopCap.position.z = 0.025;
      interlockLever.rotation.z = -Math.PI / 2;
      hasp.visible = true;
      padlockGroup.visible = true;
      padlockGroup.position.set(0.55, lerp(-0.72, -0.4, p), lerp(0.65, 0.39, p));
      leftHand.group.position.set(0.32, -0.14, 0.58);
      leftHand.group.rotation.set(0, Math.PI + 0.3, 0);
      leftHand.setGrip(0.85);
      rightHand.group.position.set(0.62, padlockGroup.position.y - 0.05, padlockGroup.position.z + 0.22);
      rightHand.group.rotation.set(0, Math.PI - 0.2, 0);
      rightHand.setGrip(0.95);
    } else {
      estopCap.position.z = 0.025;
      interlockLever.rotation.z = -Math.PI / 2;
      hasp.visible = true;
      padlockGroup.visible = true;
      padlockGroup.position.set(0.55, -0.4, 0.39);
      startBtn.position.z = lerp(0.3, 0.275, Math.sin(p * Math.PI));
      leftHand.group.position.set(-0.14, -0.26, lerp(0.68, 0.5, Math.sin(p * Math.PI)));
      leftHand.group.rotation.set(0, Math.PI, 0);
      leftHand.setGrip(0.5);
      rightHand.group.position.set(1.25, -0.45, 0.7);
      rightHand.setGrip(0.2);
    }
  };

  const callouts: CalloutAnchor[] = [
    { id: 'hmi', label: 'SCADA Zero-Energy HMI', description: 'Verify 0.0 kW and 0.0 bar on the live HMI before opening guard doors.', anchorObject: hmi, side: 'left', slotIndex: 0, color: '#38bdf8' },
    { id: 'estop', label: 'Red Mushroom E-STOP', description: 'Press first to cut power before mechanical isolation.', anchorObject: estopGroup, side: 'left', slotIndex: 1, color: '#ef4444' },
    { id: 'interlock', label: 'Yellow Rotary Interlock', description: 'Twist 90° clockwise to OFF/ISOLATED to expose the lockout hasp slot.', anchorObject: interlockLever, side: 'right', slotIndex: 0, color: '#facc15' },
    { id: 'padlock', label: 'Personal Red LOTO Padlock', description: 'One Man, One Lock — keep your personal key in your pocket until clear.', anchorObject: padlockGroup, side: 'right', slotIndex: 1, color: '#fb7185' },
  ];

  update(0, 0.5);

  return {
    presetKey: 'loto_panel',
    root,
    cameraPos: [0.2, 0.45, 3.6],
    cameraTarget: [0, 0, 0.1],
    callouts,
    steps,
    update,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

// ===== SCENE 5: ATLAS COPCO TEX 280PE PNEUMATIC JACKHAMMER =====
function buildJackhammerScene(): BuiltProceduralScene {
  const root = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.85, roughness: 0.26 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.75, roughness: 0.35 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.25, roughness: 0.38 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.88, roughness: 0.22 });

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.08, 20), yellowMat);
  handle.rotation.z = Math.PI / 2;
  handle.position.set(0, 1.05, 0);
  root.add(handle);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 1.05, 28), steelMat);
  body.position.set(0, 0.32, 0);
  body.castShadow = true;
  root.add(body);

  for (let i = 0; i < 5; i++) {
    const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.035, 24), darkMetal);
    fin.position.set(0, 0.65 - i * 0.14, 0);
    root.add(fin);
  }

  const swivel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.32, 16), brassMat);
  swivel.rotation.z = Math.PI / 2;
  swivel.position.set(0.32, 0.62, 0);
  root.add(swivel);

  const latch = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.14), yellowMat);
  latch.position.set(0.16, -0.32, 0.06);
  root.add(latch);

  const chisel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.015, 0.95, 12), steelMat);
  chisel.position.set(0, -0.82, 0);
  root.add(chisel);

  const leftHand = createGlovedHand('left');
  const rightHand = createGlovedHand('right');
  root.add(leftHand.group);
  root.add(rightHand.group);

  const steps: ProcedureStepInfo[] = [
    { title: '1. Check Air Swivel & Hose', instruction: 'Confirm 6.0 bar line pressure, bleed water trap & check safety whip-check cable.' },
    { title: '2. Verify Retainer Latch', instruction: 'Flip the front steel retainer latch cleanly to ensure hex chisel collar is locked.' },
    { title: '3. HAPS Two-Hand Grip', instruction: 'Grip the vibration-damped yellow HAPS T-handle firmly with both gloved hands.' },
  ];

  const update = (stepIndex: number, stepProgress: number) => {
    const p = easeInOut(stepProgress);
    if (stepIndex === 0) {
      latch.rotation.z = 0;
      leftHand.group.position.set(-0.42, 1.08, 0.08);
      leftHand.group.rotation.set(0.6, 0.2, 0);
      leftHand.setGrip(0.9);
      rightHand.group.position.set(0.45, 0.62, lerp(0.26, 0.12, Math.sin(p * Math.PI)));
      rightHand.group.rotation.set(0.2, -0.6, 0);
      rightHand.setGrip(0.92);
    } else if (stepIndex === 1) {
      latch.rotation.z = Math.sin(p * Math.PI) * 0.65;
      leftHand.group.position.set(-0.42, 1.08, 0.08);
      rightHand.group.position.set(0.32, -0.3, 0.24);
      rightHand.group.rotation.set(0.3, -0.5, latch.rotation.z);
      rightHand.setGrip(0.95);
    } else {
      latch.rotation.z = 0;
      leftHand.group.position.set(-0.42, 1.08, 0.08);
      leftHand.group.rotation.set(0.65, 0.15, 0);
      leftHand.setGrip(1.0);
      rightHand.group.position.set(0.42, 1.08, 0.08);
      rightHand.group.rotation.set(0.65, -0.15, 0);
      rightHand.setGrip(1.0);
    }
  };

  const callouts: CalloutAnchor[] = [
    { id: 'haps', label: 'Yellow HAPS T-Handle', description: 'Vibration-damped ergonomic handle — always keep both gloved hands on grip.', anchorObject: handle, side: 'left', slotIndex: 0, color: '#facc15' },
    { id: 'swivel', label: 'Brass Air Inlet Swivel', description: 'Check whip-check cable & bleed upstream water trap to prevent exhaust icing.', anchorObject: swivel, side: 'right', slotIndex: 0, color: '#f59e0b' },
    { id: 'latch', label: 'Front Retainer Latch', description: 'Secures the hex moil-point chisel collar inside the front head.', anchorObject: latch, side: 'right', slotIndex: 1, color: '#38bdf8' },
  ];

  update(0, 0.5);

  return {
    presetKey: 'jackhammer',
    root,
    cameraPos: [0.4, 0.6, 3.6],
    cameraTarget: [0, 0.1, 0],
    callouts,
    steps,
    update,
    dispose: () => {},
  };
}

export function buildProceduralScene(preset: ScenePresetKey): BuiltProceduralScene {
  switch (preset) {
    case 'oil_spill':
      return buildOilSpillScene();
    case 'fire_extinguisher':
      return buildFireExtinguisherScene();
    case 'miner_cap_lamp':
      return buildMinerPpeScene();
    case 'loto_panel':
      return buildLotoPanelScene();
    case 'jackhammer':
      return buildJackhammerScene();
  }
}
