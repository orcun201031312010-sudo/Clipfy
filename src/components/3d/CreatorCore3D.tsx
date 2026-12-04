import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Sparkles } from 'lucide-react';

interface CreatorCore3DProps {
  className?: string;
}

export function CreatorCore3D({ className = '' }: CreatorCore3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [fallbackActive, setFallbackActive] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setFallbackActive(true);
      return;
    }

    const gl = renderer.getContext();
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = debugExt
      ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || '')
      : '';
    const isSoftwareGl = /swiftshader|llvmpipe|software|mesa|microsoft basic/i.test(
      rendererStr
    );

    const width = Math.max(container.clientWidth || 320, 180);
    const height = Math.max(container.clientHeight || 260, 180);

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.className = 'block w-full h-full';
    renderer.domElement.setAttribute('aria-label', 'Interactive 3D Creator Core');

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 0, 6.8);

    let envRenderTarget: THREE.WebGLRenderTarget | null = null;
    let pmremGenerator: THREE.PMREMGenerator | null = null;
    if (!isSoftwareGl) {
      pmremGenerator = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envRenderTarget = pmremGenerator.fromScene(roomEnv, 0.04);
      scene.environment = envRenderTarget.texture;
      roomEnv.dispose();
    }

    // Three-point studio lighting calibrated for obsidian + cyan/emerald
    const hemiLight = new THREE.HemisphereLight(0x67e8f9, 0x09090b, 1.1);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0x06b6d4, 2.2);
    keyLight.position.set(4, 5, 5);
    scene.add(keyLight);

    const emeraldRim = new THREE.DirectionalLight(0x10b981, 1.8);
    emeraldRim.position.set(-5, -2, 3);
    scene.add(emeraldRim);

    const backRim = new THREE.PointLight(0x22d3ee, 2.5, 16);
    backRim.position.set(0, 2.4, -3.5);
    scene.add(backRim);

    // Composite Multi-Part 3D Core Group
    const coreGroup = new THREE.Group();
    coreGroup.scale.setScalar(0.82);
    scene.add(coreGroup);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    // 1. Geodesic obsidian inner crystal
    const icoGeo = new THREE.IcosahedronGeometry(0.86, 1);
    geometries.push(icoGeo);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f172a,
      roughness: 0.18,
      metalness: 0.78,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
      emissive: 0x062936,
      emissiveIntensity: 0.55,
    });
    materials.push(coreMat);
    const coreMesh = new THREE.Mesh(icoGeo, coreMat);
    coreGroup.add(coreMesh);

    // 2. Electric Cyan wireframe geodesic cage
    const edgeGeo = new THREE.EdgesGeometry(icoGeo);
    geometries.push(edgeGeo);
    const edgeMat = new THREE.LineBasicMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0.85,
    });
    materials.push(edgeMat);
    const edgeLines = new THREE.LineSegments(edgeGeo, edgeMat);
    edgeLines.scale.setScalar(1.03);
    coreGroup.add(edgeLines);

    // 3. Outer Cybernetic Torus-Knot Halo
    const knotGeo = new THREE.TorusKnotGeometry(
      1.26,
      0.16,
      isSoftwareGl ? 64 : 112,
      isSoftwareGl ? 12 : 20,
      2,
      3
    );
    geometries.push(knotGeo);
    const knotMat = new THREE.MeshStandardMaterial({
      color: 0x164e63,
      roughness: 0.22,
      metalness: 0.88,
      emissive: 0x0891b2,
      emissiveIntensity: 0.4,
    });
    materials.push(knotMat);
    const knotMesh = new THREE.Mesh(knotGeo, knotMat);
    coreGroup.add(knotMesh);

    const knotEdgesGeo = new THREE.EdgesGeometry(knotGeo, 24);
    geometries.push(knotEdgesGeo);
    const knotEdgeMat = new THREE.LineBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.35,
    });
    materials.push(knotEdgeMat);
    const knotWire = new THREE.LineSegments(knotEdgesGeo, knotEdgeMat);
    coreGroup.add(knotWire);

    // 4. Dual Tilted Telemetry Rings
    const ringGeo = new THREE.TorusGeometry(1.78, 0.018, 8, isSoftwareGl ? 48 : 84);
    geometries.push(ringGeo);
    const cyanRingMat = new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0.65,
    });
    const emeraldRingMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.55,
    });
    materials.push(cyanRingMat, emeraldRingMat);

    const ringA = new THREE.Mesh(ringGeo, cyanRingMat);
    ringA.rotation.set(Math.PI / 3, 0.35, 0);
    coreGroup.add(ringA);

    const ringB = new THREE.Mesh(ringGeo, emeraldRingMat);
    ringB.scale.setScalar(1.1);
    ringB.rotation.set(-Math.PI / 4, -0.45, 0.2);
    coreGroup.add(ringB);

    // 5. Orbiting Campaign Particles (Emerald + Cyan)
    const particleCount = isSoftwareGl ? 60 : 140;
    const positions = new Float32Array(particleCount * 3);
    const colors = new Float32Array(particleCount * 3);
    const cyanColor = new THREE.Color(0x06b6d4);
    const emeraldColor = new THREE.Color(0x10b981);

    for (let i = 0; i < particleCount; i++) {
      const radius = 1.65 + (i % 7) * 0.14;
      const theta = (i / particleCount) * Math.PI * 2;
      const phi = Math.sin(i * 1.7) * 0.9;
      positions[i * 3] = Math.cos(theta) * Math.cos(phi) * radius;
      positions[i * 3 + 1] = Math.sin(phi) * radius * 0.72;
      positions[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * radius;

      const c = i % 3 === 0 ? emeraldColor : cyanColor;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    particleGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometries.push(particleGeo);

    const particleMat = new THREE.PointsMaterial({
      size: isSoftwareGl ? 0.065 : 0.055,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    materials.push(particleMat);

    const particleCloud = new THREE.Points(particleGeo, particleMat);
    coreGroup.add(particleCloud);

    // Pointer interaction state with smooth inertia
    let targetTiltX = 0.12;
    let targetTiltY = 0;
    let spinVelocity = 0.35;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const handlePointerMove = (e: PointerEvent) => {
      const rect = renderer?.domElement.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) return;
      if (dragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        targetTiltY += dx * 0.008;
        targetTiltX = THREE.MathUtils.clamp(targetTiltX + dy * 0.006, -0.8, 0.8);
        spinVelocity = THREE.MathUtils.clamp(dx * 0.04, -2.5, 2.5);
        return;
      }
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      targetTiltX = THREE.MathUtils.clamp(-ny * 0.32, -0.5, 0.5);
      targetTiltY = THREE.MathUtils.clamp(nx * 0.45, -0.7, 0.7);
    };

    const handlePointerDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      spinVelocity = 0.9;
    };

    const handlePointerUp = () => {
      dragging = false;
    };

    const canvasEl = renderer.domElement;
    canvasEl.addEventListener('pointermove', handlePointerMove, { passive: true });
    canvasEl.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setFallbackActive(true);
    };
    const handleContextRestored = () => {
      setFallbackActive(false);
    };
    canvasEl.addEventListener('webglcontextlost', handleContextLost);
    canvasEl.addEventListener('webglcontextrestored', handleContextRestored);

    let prevW = width;
    let prevH = height;
    const resizeObserver = new ResizeObserver((entries) => {
      if (!renderer) return;
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(Math.floor(entry.contentRect.width), 180);
      const h = Math.max(Math.floor(entry.contentRect.height), 180);
      if (Math.abs(w - prevW) > 1 || Math.abs(h - prevH) > 1) {
        prevW = w;
        prevH = h;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    let rafId = 0;
    let disposed = false;
    let currentRotY = 0;
    let currentRotX = 0.12;

    const afterDraw = (fn: () => void) => {
      if (isSoftwareGl && typeof (gl as WebGL2RenderingContext).fenceSync === 'function') {
        const gl2 = gl as WebGL2RenderingContext;
        const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (sync) {
          gl2.flush();
          let settled = false;
          const timer = window.setTimeout(() => {
            if (settled || disposed) return;
            settled = true;
            try {
              gl2.deleteSync(sync);
            } catch {
              // ignore
            }
            rafId = window.requestAnimationFrame(fn);
          }, 80);

          const checkFence = () => {
            if (settled || disposed) return;
            const res = gl2.clientWaitSync(sync, 0, 0);
            if (res === gl2.ALREADY_SIGNALED || res === gl2.CONDITION_SATISFIED) {
              settled = true;
              window.clearTimeout(timer);
              gl2.deleteSync(sync);
              rafId = window.requestAnimationFrame(fn);
            } else {
              rafId = window.requestAnimationFrame(checkFence);
            }
          };
          rafId = window.requestAnimationFrame(checkFence);
          return;
        }
      }
      rafId = window.requestAnimationFrame(fn);
    };

    const tick = () => {
      if (disposed || !renderer) return;
      if (document.visibilityState === 'hidden') {
        return;
      }

      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      if (!prefersReducedMotion) {
        spinVelocity = THREE.MathUtils.lerp(spinVelocity, 0.34, 0.03);
        currentRotY += delta * spinVelocity;
        currentRotX = THREE.MathUtils.lerp(currentRotX, targetTiltX, 0.06);

        coreGroup.rotation.x = currentRotX;
        coreGroup.rotation.y = currentRotY + targetTiltY * 0.45;
        coreGroup.position.y = Math.sin(elapsed * 1.4) * 0.07;

        knotMesh.rotation.z = elapsed * 0.22;
        knotWire.rotation.z = knotMesh.rotation.z;
        ringA.rotation.z = elapsed * 0.3;
        ringB.rotation.z = -elapsed * 0.26;
        particleCloud.rotation.y = -elapsed * 0.18;
      }

      renderer.render(scene, camera);
      if (!prefersReducedMotion) {
        afterDraw(tick);
      }
    };

    const handleVisibilityChange = () => {
      if (disposed) return;
      if (document.visibilityState === 'visible' && !prefersReducedMotion) {
        clock.getDelta();
        window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(tick);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Render initial frame synchronously right after setup before starting animation loop
    renderer.render(scene, camera);
    if (!prefersReducedMotion) {
      afterDraw(tick);
    }

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      canvasEl.removeEventListener('pointermove', handlePointerMove);
      canvasEl.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerup', handlePointerUp);
      canvasEl.removeEventListener('webglcontextlost', handleContextLost);
      canvasEl.removeEventListener('webglcontextrestored', handleContextRestored);
      resizeObserver.disconnect();

      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      envRenderTarget?.dispose();
      pmremGenerator?.dispose();
      renderer.dispose();
      if (canvasEl.parentNode === container) {
        container.removeChild(canvasEl);
      }
    };
  }, []);

  if (fallbackActive) {
    return (
      <div
        className={`relative w-full h-[260px] sm:h-[300px] overflow-hidden flex items-center justify-center rounded-2xl bg-[radial-gradient(circle_at_center,rgba(6,182,212,0.2),rgba(16,185,129,0.06)_55%,transparent_75%)] border border-white/10 ${className}`}
      >
        <div className="w-24 h-24 rounded-full border border-[#06B6D4]/40 flex items-center justify-center bg-[#09090B]/80 shadow-[0_0_40px_rgba(6,182,212,0.25)]">
          <Sparkles className="w-8 h-8 text-[#06B6D4]" />
        </div>
      </div>
    );
  }

  return (
    <div className={`relative w-full h-[260px] sm:h-[300px] overflow-hidden select-none ${className}`}>
      <div
        ref={mountRef}
        className="block w-full h-full cursor-grab active:cursor-grabbing"
      />
      <div className="pointer-events-none absolute bottom-2 right-3 text-[10px] font-mono-num text-[#71717A] tracking-wider uppercase">
        Interactive 3D Core
      </div>
    </div>
  );
}
