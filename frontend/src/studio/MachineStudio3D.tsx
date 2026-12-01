import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Eye, EyeOff, Pause, Play, RotateCcw, Sparkles } from 'lucide-react';
import type { Schematic3D } from '../types/saathi';
import {
  buildProceduralScene,
  detectPresetKey,
  type BuiltProceduralScene,
} from './proceduralScenes3D';

export interface DynamicPart3D {
  id: string;
  label: string;
  shape: 'box' | 'cylinder' | 'capsule' | 'cone' | 'torus';
  pos: [number, number, number];
  rot?: [number, number, number];
  size: [number, number, number];
  color: string;
  metalness?: number;
  roughness?: number;
  is_highlight?: boolean;
  instruction?: string;
}

export interface DynamicScene3D {
  title: string;
  subtitle?: string;
  sop_reference?: string;
  camera_pos?: [number, number, number];
  generated_by?: string;
  parts: DynamicPart3D[];
}

interface Props {
  schematic?: Schematic3D | null;
  dynamicScene?: DynamicScene3D | null;
  reusedFromCache?: boolean;
  highlightPartId?: string;
  compact?: boolean;
  onSelectPart?: (part: any) => void;
}

interface ProjectedTag {
  id: string;
  label: string;
  description: string;
  color: string;
  ax: number;
  ay: number;
  lx: number;
  ly: number;
  side: 'left' | 'right';
  visible: boolean;
}

const BUILD_STAGES = [
  'Parsing CAD blueprint geometry & dimensions...',
  'Synthesizing PBR industrial textures & soft shadows...',
  'Rigging articulated 3D safety-gloved worker hands...',
  'Calibrating real-time 3D leader-line callout tags...',
];

/**
 * High-Detail Engineering PBR 3D Machine & Procedure Studio:
 * - Articulated 3D safety-gloved hands demonstrating real procedures (e.g., picking up yellow oil boom,
 *   laying ring, tying rope knot tight, sealing sump drain; pulling fire extinguisher pin P.A.S.S.; LOTO; PPE)
 * - Dynamic 3D-to-2D projected engineering leader-line callout tags tracking live as you orbit/zoom
 * - Progressive 2-second CAD build animation before reveal
 * - Full fallback to generic dynamic parts for custom Gemini-synthesized assemblies
 */
export const MachineStudio3D: React.FC<Props> = ({
  schematic,
  dynamicScene,
  reusedFromCache,
  highlightPartId,
  compact = false,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const sceneTitle = dynamicScene?.title || schematic?.name || 'Crusher Control Panel & LOTO — 3D Studio';
  const sceneSop = dynamicScene?.sop_reference || schematic?.sop_reference || 'VED-SOP-LOTO-01';
  const presetKey = useMemo(() => detectPresetKey(sceneTitle, sceneSop), [sceneTitle, sceneSop]);

  const [buildProgress, setBuildProgress] = useState(0);
  const [building, setBuilding] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [activeStep, setActiveStep] = useState(0);
  const [selectedTagId, setSelectedTagId] = useState<string>('');
  const [projectedTags, setProjectedTags] = useState<ProjectedTag[]>([]);
  const [stepsList, setStepsList] = useState<Array<{ title: string; instruction: string }>>([]);

  // Refs shared with rAF loop without re-creating WebGL context
  const playingRef = useRef(playing);
  const activeStepRef = useRef(activeStep);
  const stepElapsedRef = useRef(0);
  const showLabelsRef = useRef(showLabels);
  const resetCamRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  useEffect(() => {
    activeStepRef.current = activeStep;
    stepElapsedRef.current = 0;
  }, [activeStep]);

  useEffect(() => {
    showLabelsRef.current = showLabels;
  }, [showLabels]);

  // 2.0-second progressive "Building Engineering 3D Model..." animation whenever scene changes
  useEffect(() => {
    setBuilding(true);
    setBuildProgress(6);
    setActiveStep(0);
    setSelectedTagId('');
    const start = performance.now();
    const duration = 1850;
    let raf = 0;
    const tick = (now: number) => {
      const pct = Math.min(100, Math.round(((now - start) / duration) * 100));
      setBuildProgress(pct);
      if (pct < 100) {
        raf = requestAnimationFrame(tick);
      } else {
        setTimeout(() => setBuilding(false), 180);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [sceneTitle, presetKey]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || (compact ? 336 : 640);
    const height = compact ? 305 : 420;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0c1426');
    scene.fog = new THREE.FogExp2('#0c1426', 0.055);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.42;
    controls.maxPolarAngle = Math.PI * 0.49;

    // Pause gentle orbit while user drags
    const onControlStart = () => {
      controls.autoRotate = false;
    };
    controls.addEventListener('start', onControlStart);

    // Rich Studio 3-Point + Hemisphere Lighting with Soft Shadows
    const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.85);
    keyLight.position.set(4.5, 7.2, 5.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.05);
    rimLight.position.set(-5.5, 4.0, -4.5);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight(0xfde68a, 0.75, 16);
    fillLight.position.set(2.5, 1.6, 3.8);
    scene.add(fillLight);

    // Subtle CAD floor reference grid
    const grid = new THREE.GridHelper(10, 20, 0x334155, 0x1e293b);
    grid.position.y = -1.12;
    scene.add(grid);

    let procedural: BuiltProceduralScene | null = null;
    const fallbackCallouts: Array<{ id: string; label: string; description: string; obj: THREE.Object3D; color: string; side: 'left' | 'right'; slot: number }> = [];

    if (presetKey) {
      procedural = buildProceduralScene(presetKey);
      scene.add(procedural.root);
      camera.position.set(...procedural.cameraPos);
      controls.target.set(...procedural.cameraTarget);
      controls.update();
      setStepsList(procedural.steps);

      resetCamRef.current = () => {
        if (!procedural) return;
        camera.position.set(...procedural.cameraPos);
        controls.target.set(...procedural.cameraTarget);
        controls.autoRotate = true;
        controls.update();
      };
    } else if (dynamicScene && dynamicScene.parts?.length > 0) {
      // Fallback for arbitrary Gemini-synthesized assemblies
      const root = new THREE.Group();
      const camPos = dynamicScene.camera_pos || [2.8, 1.8, 3.2];
      camera.position.set(camPos[0], camPos[1], camPos[2]);
      controls.target.set(0, 0, 0);
      controls.update();
      setStepsList([]);

      dynamicScene.parts.forEach((p, idx) => {
        const [a, b, c] = p.size || [0.3, 0.3, 0.3];
        let geom: THREE.BufferGeometry;
        if (p.shape === 'cylinder') geom = new THREE.CylinderGeometry(Math.max(0.02, a), Math.max(0.02, b), Math.max(0.04, c), 28);
        else if (p.shape === 'capsule') geom = new THREE.CapsuleGeometry(Math.max(0.02, a), Math.max(0.04, b), 8, 18);
        else if (p.shape === 'cone') geom = new THREE.ConeGeometry(Math.max(0.02, a), Math.max(0.04, b), 24);
        else if (p.shape === 'torus') geom = new THREE.TorusGeometry(Math.max(0.05, a), Math.max(0.015, b || 0.03), 14, 32);
        else geom = new THREE.BoxGeometry(Math.max(0.02, a), Math.max(0.02, b), Math.max(0.02, c));

        const mat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(p.color || '#64748b'),
          metalness: p.metalness ?? 0.55,
          roughness: p.roughness ?? 0.32,
        });
        const mesh = new THREE.Mesh(geom, mat);
        mesh.position.set(p.pos[0], p.pos[1], p.pos[2]);
        if (p.rot) mesh.rotation.set(p.rot[0], p.rot[1], p.rot[2]);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        root.add(mesh);

        if (idx < 6) {
          fallbackCallouts.push({
            id: p.id,
            label: p.label,
            description: p.instruction || p.label,
            obj: mesh,
            color: p.color || '#38bdf8',
            side: idx % 2 === 0 ? 'left' : 'right',
            slot: Math.floor(idx / 2),
          });
        }
      });
      scene.add(root);

      resetCamRef.current = () => {
        camera.position.set(camPos[0], camPos[1], camPos[2]);
        controls.target.set(0, 0, 0);
        controls.autoRotate = true;
        controls.update();
      };
    }

    const STEP_DURATION_SEC = 3.4;
    let lastTime = performance.now();
    let elapsedSec = 0;
    let frameCount = 0;
    let rafId = 0;
    const tmpVec = new THREE.Vector3();

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsedSec += dt;
      frameCount++;

      if (procedural) {
        if (playingRef.current) {
          stepElapsedRef.current += dt;
          if (stepElapsedRef.current >= STEP_DURATION_SEC) {
            stepElapsedRef.current = 0;
            const nextIdx = (activeStepRef.current + 1) % procedural.steps.length;
            activeStepRef.current = nextIdx;
            setActiveStep(nextIdx);
          }
        }
        const progress = playingRef.current
          ? Math.min(1, stepElapsedRef.current / STEP_DURATION_SEC)
          : 0.72;
        procedural.update(activeStepRef.current, progress, elapsedSec);
      }

      controls.update();
      renderer.render(scene, camera);

      // Update projected 3D -> 2D callout leader lines at ~30fps to stay butter-smooth
      if (showLabelsRef.current && frameCount % 2 === 0) {
        const w = renderer.domElement.clientWidth || width;
        const h = renderer.domElement.clientHeight || height;
        const marginX = compact ? 8 : 14;
        const topStart = compact ? 38 : 48;
        const slotGap = compact ? 42 : 52;

        const nextTags: ProjectedTag[] = [];
        if (procedural) {
          procedural.callouts.forEach((c) => {
            c.anchorObject.getWorldPosition(tmpVec);
            if (c.localOffset) tmpVec.add(c.localOffset);
            tmpVec.project(camera);
            const visible = tmpVec.z < 1.0 && tmpVec.z > -1.0;
            const ax = (tmpVec.x * 0.5 + 0.5) * w;
            const ay = (-tmpVec.y * 0.5 + 0.5) * h;
            const lx = c.side === 'left' ? marginX : w - marginX;
            const ly = Math.min(h - 24, topStart + c.slotIndex * slotGap);
            nextTags.push({
              id: c.id,
              label: c.label,
              description: c.description,
              color: c.color,
              ax,
              ay,
              lx,
              ly,
              side: c.side,
              visible,
            });
          });
        } else {
          fallbackCallouts.forEach((c) => {
            c.obj.getWorldPosition(tmpVec);
            tmpVec.project(camera);
            const visible = tmpVec.z < 1.0 && tmpVec.z > -1.0;
            const ax = (tmpVec.x * 0.5 + 0.5) * w;
            const ay = (-tmpVec.y * 0.5 + 0.5) * h;
            const lx = c.side === 'left' ? marginX : w - marginX;
            const ly = Math.min(h - 24, topStart + c.slot * slotGap);
            nextTags.push({
              id: c.id,
              label: c.label,
              description: c.description,
              color: c.color,
              ax,
              ay,
              lx,
              ly,
              side: c.side,
              visible,
            });
          });
        }
        setProjectedTags(nextTags);
      }
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      procedural?.dispose();
      renderer.dispose();
    };
  }, [presetKey, dynamicScene, schematic, highlightPartId, compact]);

  const activeStepObj = stepsList[activeStep];
  const selectedTag = projectedTags.find((t) => t.id === selectedTagId) || projectedTags[0];
  const stageIdx = Math.min(BUILD_STAGES.length - 1, Math.floor((buildProgress / 100) * BUILD_STAGES.length));

  return (
    <div className="bg-[#0b1220] rounded-2xl overflow-hidden border border-[#1e293b] shadow-xl text-white">
      {/* Top Studio Header */}
      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-white/10 bg-[#0f172a]">
        <div className="min-w-0">
          <div className="text-xs font-extrabold truncate text-white">{sceneTitle}</div>
          <div className="text-[10px] text-[#94a3b8] truncate">
            {sceneSop} • PBR 3D • Articulated Hands &amp; Leader-Line Tags
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {stepsList.length > 0 && (
            <button
              onClick={() => setPlaying((p) => !p)}
              className={`px-2 py-1 rounded-full text-[10px] font-bold flex items-center gap-1 cursor-pointer transition ${
                playing ? 'bg-[#00A651] text-white' : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
              title={playing ? 'Pause 3D Hands Animation' : 'Play 3D Hands Animation'}
            >
              {playing ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
              {playing ? 'Live' : 'Play'}
            </button>
          )}
          <button
            onClick={() => setShowLabels((v) => !v)}
            className={`px-2 py-1 rounded-full text-[10px] font-bold flex items-center gap-1 cursor-pointer transition ${
              showLabels ? 'bg-[#00529B] text-white' : 'bg-white/10 text-slate-300'
            }`}
            title="Toggle 3D Engineering Callout Tags"
          >
            {showLabels ? <Eye className="w-2.5 h-2.5" /> : <EyeOff className="w-2.5 h-2.5" />}
            Tags
          </button>
          <button
            onClick={() => resetCamRef.current?.()}
            className="p-1 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 cursor-pointer"
            title="Reset 3D Camera View"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* 3D WebGL Canvas + Dynamic Projected SVG Leader-Line Callout Overlay + Progressive Build Overlay */}
      <div className={`relative w-full overflow-hidden ${compact ? 'h-[305px]' : 'h-[420px]'}`}>
        <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

        {/* Dynamic Engineering Callout Leader Lines & Clickable Object Tags */}
        {!building && showLabels && projectedTags.length > 0 && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <svg ref={svgRef} className="w-full h-full absolute inset-0">
              {projectedTags.map((t) => {
                if (!t.visible) return null;
                const isSel = selectedTagId === t.id;
                const elbowX = t.side === 'left' ? t.lx + (compact ? 98 : 138) : t.lx - (compact ? 98 : 138);
                return (
                  <g key={t.id}>
                    {/* Leader line: 3D Object Pin -> Elbow -> Tag Edge */}
                    <polyline
                      points={`${t.ax},${t.ay} ${elbowX},${t.ly} ${t.lx},${t.ly}`}
                      fill="none"
                      stroke={isSel ? '#ffffff' : t.color}
                      strokeWidth={isSel ? 2.2 : 1.4}
                      strokeOpacity={isSel ? 0.95 : 0.78}
                      strokeDasharray={isSel ? undefined : '3 2'}
                    />
                    {/* Glowing 3D Surface Anchor Ring */}
                    <circle cx={t.ax} cy={t.ay} r={isSel ? 5.5 : 4} fill={t.color} stroke="#0f172a" strokeWidth="1.5" />
                    <circle cx={t.ax} cy={t.ay} r={isSel ? 9 : 6.5} fill="none" stroke={t.color} strokeWidth="1" strokeOpacity="0.55" />
                  </g>
                );
              })}
            </svg>

            {/* Clickable Floating Object Name Pills */}
            {projectedTags.map((t) => {
              if (!t.visible) return null;
              const isSel = selectedTagId === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setSelectedTagId(t.id)}
                  style={{
                    top: `${t.ly}px`,
                    left: t.side === 'left' ? `${t.lx}px` : undefined,
                    right: t.side === 'right' ? `${compact ? 8 : 14}px` : undefined,
                    transform: 'translateY(-50%)',
                    borderColor: isSel ? '#ffffff' : `${t.color}99`,
                  }}
                  className={`pointer-events-auto absolute px-2 py-0.5 rounded-md border backdrop-blur-md text-left transition cursor-pointer shadow-lg ${
                    compact ? 'max-w-[116px] text-[9px]' : 'max-w-[162px] text-[10.5px]'
                  } font-extrabold leading-tight truncate ${
                    isSel ? 'bg-[#00529B] text-white scale-105' : 'bg-[#0f172a]/90 text-slate-100 hover:bg-[#1e293b]'
                  }`}
                  title={`${t.label}: ${t.description}`}
                >
                  <span
                    className="inline-block w-1.5 h-1.5 rounded-full mr-1 align-middle"
                    style={{ backgroundColor: t.color }}
                  />
                  {t.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Top-Center Live Step Badge over Canvas */}
        {!building && activeStepObj && (
          <div className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#0f172a]/85 backdrop-blur-md border border-white/15 text-[10px] font-extrabold text-[#5eead4] shadow-md whitespace-nowrap">
            🖐️ {activeStepObj.title}
          </div>
        )}

        {/* Progressive "Building High-Detail 3D Model..." Animation */}
        {building && (
          <div className="absolute inset-0 z-30 bg-[#0b1220]/95 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center space-y-3.5">
            <div className="relative w-14 h-14 flex items-center justify-center">
              <div className="absolute inset-0 rounded-2xl border-2 border-[#38bdf8]/40 animate-spin" />
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#00529B] to-[#00A651] flex items-center justify-center shadow-lg">
                <Sparkles className="w-5 h-5 text-white animate-pulse" />
              </div>
            </div>
            <div>
              <div className="text-xs font-extrabold tracking-wide text-white">
                Building Engineering 3D Model &amp; Hand Animation ({buildProgress}%)
              </div>
              <div className="text-[11px] text-[#7dd3fc] mt-1 font-medium">{BUILD_STAGES[stageIdx]}</div>
            </div>
            <div className="w-64 max-w-full h-2 bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#38bdf8] via-[#00A651] to-[#facc15] transition-all duration-150"
                style={{ width: `${buildProgress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Interactive Step-by-Step 3D Hands Procedure Scrubber */}
      {stepsList.length > 0 && (
        <div className="px-3.5 py-2.5 bg-[#0f172a] border-t border-white/10 space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {stepsList.map((st, idx) => (
              <button
                key={st.title}
                onClick={() => {
                  setActiveStep(idx);
                  stepElapsedRef.current = 0;
                }}
                className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold transition cursor-pointer ${
                  activeStep === idx
                    ? 'bg-[#00A651] text-white shadow-sm'
                    : 'bg-white/10 text-[#cbd5e1] hover:bg-white/20'
                }`}
              >
                {st.title}
              </button>
            ))}
          </div>
          {activeStepObj && (
            <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-[11px] text-[#e2e8f0] leading-snug">
              <span className="font-extrabold text-[#5eead4]">{activeStepObj.title}:</span> {activeStepObj.instruction}
            </div>
          )}
        </div>
      )}

      {/* Selected Object Tag Explanation Bar */}
      {selectedTag && (
        <div className="px-3.5 py-2 bg-[#090f1d] border-t border-white/10 flex items-start justify-between gap-2 text-[11px]">
          <div className="text-[#cbd5e1] leading-snug">
            <span className="font-extrabold" style={{ color: selectedTag.color }}>
              ● {selectedTag.label}:
            </span>{' '}
            {selectedTag.description}
          </div>
          {reusedFromCache && (
            <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-[#1e3a8a] text-[#93c5fd] shrink-0">
              PBR 3D
            </span>
          )}
        </div>
      )}
    </div>
  );
};
