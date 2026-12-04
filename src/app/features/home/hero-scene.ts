import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  Group,
  IcosahedronGeometry,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  Points,
  PointsMaterial,
  Scene,
  WebGLRenderer,
} from 'three';
import { isLeanDevice } from '../../core/update/heavy-assets';

/**
 * Lazily-imported Three.js hero: a holographic Poke Ball energy core made of an
 * inner icosahedron, a glowing wireframe shell and an orbiting particle field.
 * Reacts subtly to pointer movement. Returns a disposer that fully tears down
 * the renderer, geometries and listeners.
 */
export function createHeroScene(canvas: HTMLCanvasElement): () => void {
  // Same thresholds as every other heavy asset (core/update/heavy-assets.ts).
  const lean = isLeanDevice();
  const renderer = new WebGLRenderer({
    canvas,
    alpha: true,
    antialias: !lean,
    powerPreference: 'low-power',
  });
  let pixelRatio = Math.min(window.devicePixelRatio, lean ? 1.5 : 2);
  renderer.setPixelRatio(pixelRatio);

  const scene = new Scene();
  const camera = new PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.z = 4.2;

  const group = new Group();
  scene.add(group);

  // Inner solid core
  const core = new Mesh(
    new IcosahedronGeometry(1, 1),
    new MeshStandardMaterial({
      color: 0x6ce0ff,
      emissive: 0x1b2a6b,
      metalness: 0.7,
      roughness: 0.2,
      flatShading: true,
    }),
  );
  group.add(core);

  // Glowing wireframe shell
  const shell = new Mesh(
    new IcosahedronGeometry(1.55, 1),
    new MeshBasicMaterial({ color: 0xc46bff, wireframe: true, transparent: true, opacity: 0.4 }),
  );
  group.add(shell);

  // Orbiting particle field
  const count = lean ? 320 : 700;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = 2 + Math.random() * 2.5;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = r * Math.cos(phi);
  }
  const particleGeo = new BufferGeometry();
  particleGeo.setAttribute('position', new BufferAttribute(positions, 3));
  const particles = new Points(
    particleGeo,
    new PointsMaterial({ color: 0xffd166, size: 0.03, transparent: true, opacity: 0.8 }),
  );
  scene.add(particles);

  const keyLight = new PointLight(0x6ce0ff, 60, 50);
  keyLight.position.set(4, 3, 5);
  scene.add(keyLight);
  const rimLight = new PointLight(0xc46bff, 40, 50);
  rimLight.position.set(-4, -2, 2);
  scene.add(rimLight);
  scene.add(new AmbientLight(0x404060, 1.2));

  const pointer = { x: 0, y: 0 };
  const onPointer = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = ((e.clientY - rect.top) / rect.height) * 2 - 1;
  };
  window.addEventListener('pointermove', onPointer);

  const resize = () => {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  // The loop only runs while the hero is on screen, the tab is visible and the GL context is alive.
  let raf = 0;
  let t = 0;
  let last = 0;
  let onScreen = true;
  let ctxLost = false;
  let slow = 0;
  const animate = (now: number) => {
    const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
    last = now;
    t += dt;
    // sustained slow frames: drop the pixel ratio once instead of stuttering forever
    slow = dt > 0.028 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 90 && pixelRatio > 1) {
      pixelRatio = 1;
      renderer.setPixelRatio(1);
      resize();
      slow = 0;
    }
    group.rotation.y = t * 0.4 + pointer.x * 0.6;
    group.rotation.x = Math.sin(t * 0.3) * 0.2 + pointer.y * 0.4;
    shell.rotation.z = t * 0.1;
    particles.rotation.y = -t * 0.05;
    const pulse = 1 + Math.sin(t * 2) * 0.03;
    core.scale.setScalar(pulse);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(animate);
  };
  const sync = () => {
    const run = onScreen && !document.hidden && !ctxLost;
    if (run && !raf) {
      last = 0;
      raf = requestAnimationFrame(animate);
    } else if (!run && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };
  const io = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1]?.isIntersecting ?? true;
    sync();
  });
  io.observe(canvas);
  const onLost = (e: Event) => {
    e.preventDefault();
    ctxLost = true;
    sync();
  };
  const onRestored = () => {
    ctxLost = false;
    sync();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  document.addEventListener('visibilitychange', sync);
  sync();

  return () => {
    cancelAnimationFrame(raf);
    raf = 0;
    io.disconnect();
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
    document.removeEventListener('visibilitychange', sync);
    ro.disconnect();
    window.removeEventListener('pointermove', onPointer);
    core.geometry.dispose();
    (core.material as Material).dispose();
    shell.geometry.dispose();
    (shell.material as Material).dispose();
    particleGeo.dispose();
    (particles.material as Material).dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };
}
