import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { VRButton } from 'three/addons/webxr/VRButton.js';

export function buildDefaultLogoSvg(isDark = false) {
  const primary = isDark ? '#f8fafc' : '#0f172a';
  const secondary = isDark ? '#93c5fd' : '#1d4ed8';
  const innerDot = isDark ? '#0f172a' : '#f8fafc';
  const subText = isDark ? '#e2e8f0' : '#475569';

  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${primary}"/>
          <stop offset="100%" stop-color="${secondary}"/>
        </linearGradient>
      </defs>
      <circle cx="256" cy="220" r="145" fill="none" stroke="url(#g)" stroke-width="20"/>
      <polygon points="256,105 335,285 177,285" fill="url(#g)" opacity="0.96"/>
      <circle cx="256" cy="230" r="32" fill="${innerDot}"/>
      <text x="256" y="425" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-weight="800" font-size="60" letter-spacing="8" fill="${primary}">FARO 3D</text>
      <text x="256" y="468" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-weight="600" font-size="22" letter-spacing="5" fill="${subText}">STUDIO EDITION</text>
    </svg>
  `.trim();
}

export function getDefaultLogoUrl(isDark = false) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(buildDefaultLogoSvg(isDark));
}

const TEX_SIZE = 1024;

// Zonas UV conhecidas do camiseta.glb (ver poc-faro-3d/ASSETS.md)
const UV_ZONES = {
  frente: { uMin: 0.13, uMax: 0.39, vMin: 0.15, vMax: 0.62, scaleMul: 1.0 },
  costas: { uMin: 0.69, uMax: 0.80, vMin: 0.15, vMax: 0.62, scaleMul: 0.40 }
};

// Câmera inicial +15% de distância (1.85 * 1.15 ≈ 2.13)
const CAM_PRESETS = {
  front: { pos: [0, 0.06, 2.13], target: [0, 0.02, 0] },
  zoom:  { pos: [0, 0.08, 0.94], target: [0, 0.08, 0] },
  back:  { pos: [0, 0.06, -2.13], target: [0, 0.02, 0] }
};

export function createViewer3D({ container, vrSlot, debug = false, onTelemetry, onLoading, onError, onDebugUv }) {
  let initialized = false;
  let running = false;
  let renderer, scene, camera, controls, resizeObserver;
  let canvas, ctx, canvasTexture, weavePattern;
  let baseMapImage = null;
  let currentModelUrl = null;
  let currentHdrUrl = null;
  let currentModel = null;

  const logoImageCache = new Map();
  const hdrCache = new Map();
  const glbCache = new Map();

  let hdrBytes = 0;
  let glbBytes = 0;
  let lastGlbMs = null;
  let lastHdrMs = null;
  let frames = 0;
  let lastFpsTime = performance.now();
  let redrawTimer = null;

  const camAnim = {
    active: false,
    startTime: 0,
    duration: 420,
    startPos: new THREE.Vector3(),
    endPos: new THREE.Vector3(),
    startTarget: new THREE.Vector3(),
    endTarget: new THREE.Vector3()
  };

  const state = {
    corHex: '#3d7be0',
    escura: false,
    layers: [
      { zona: 'frente', arteImg: null, arteUrl: getDefaultLogoUrl(false), isCustom: false, nomeEstampa: 'Arte Padrão', x: 0.5, y: 0.34, escala: 0.22 },
      { zona: 'costas', arteImg: null, arteUrl: null, isCustom: false, nomeEstampa: 'Sem estampa', x: 0.5, y: 0.38, escala: 0.28 }
    ]
  };

  function emitTelemetry(fps) {
    const canvasMB = (TEX_SIZE * TEX_SIZE * 4) / (1024 * 1024);
    const assetsMB = (hdrBytes + glbBytes) / (1024 * 1024);
    const memMB = assetsMB + canvasMB;
    onTelemetry?.({
      fps,
      glbMs: lastGlbMs,
      hdrMs: lastHdrMs,
      memMB
    });
  }

  function loadLogoImage(url) {
    if (!url) return Promise.resolve(null);
    if (logoImageCache.has(url)) {
      return Promise.resolve(logoImageCache.get(url));
    }
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        logoImageCache.set(url, img);
        resolve(img);
      };
      img.onerror = reject;
      img.src = url;
    });
  }

  async function redrawTexture() {
    if (!ctx || !canvasTexture) return;

    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = state.corHex;
    ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    ctx.globalCompositeOperation = 'multiply';
    if (baseMapImage) {
      ctx.drawImage(baseMapImage, 0, 0, TEX_SIZE, TEX_SIZE);
    }
    if (weavePattern) {
      ctx.fillStyle = weavePattern;
      ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
    }

    for (const layer of state.layers) {
      const zone = UV_ZONES[layer.zona];
      if (!zone) continue;

      let img = layer.arteImg;
      if (!img && layer.arteUrl) {
        try {
          img = await loadLogoImage(layer.arteUrl);
          layer.arteImg = img;
        } catch (err) {
          console.warn(`Falha ao carregar estampa (${layer.zona}):`, err);
          continue;
        }
      }
      if (!img) continue;

      ctx.save();
      const clipX = zone.uMin * TEX_SIZE;
      const clipY = zone.vMin * TEX_SIZE;
      const clipW = (zone.uMax - zone.uMin) * TEX_SIZE;
      const clipH = (zone.vMax - zone.vMin) * TEX_SIZE;
      ctx.beginPath();
      ctx.rect(clipX, clipY, clipW, clipH);
      ctx.clip();

      // Alto contraste em cores escuras com source-over; em tecidos claros, multiply ou source-over
      if (!layer.isCustom && state.escura) {
        ctx.globalCompositeOperation = 'source-over';
      } else {
        const rgb = new THREE.Color(state.corHex);
        const luma = 0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b;
        ctx.globalCompositeOperation = luma > 0.45 && !layer.isCustom ? 'multiply' : 'source-over';
      }

      const aspect = img.naturalHeight && img.naturalWidth ? img.naturalHeight / img.naturalWidth : 1;
      const drawH = layer.escala * TEX_SIZE * zone.scaleMul;
      const drawW = drawH / aspect;

      const centerX = (zone.uMin + layer.x * (zone.uMax - zone.uMin)) * TEX_SIZE;
      const centerY = (zone.vMin + layer.y * (zone.vMax - zone.vMin)) * TEX_SIZE;

      ctx.drawImage(img, centerX - drawW / 2, centerY - drawH / 2, drawW, drawH);
      ctx.restore();
    }

    ctx.globalCompositeOperation = 'source-over';
    canvasTexture.needsUpdate = true;
  }

  function scheduleRedraw(immediate = false) {
    if (redrawTimer) {
      clearTimeout(redrawTimer);
      redrawTimer = null;
    }
    if (immediate) {
      return redrawTexture();
    }
    return new Promise((resolve) => {
      redrawTimer = setTimeout(async () => {
        redrawTimer = null;
        await redrawTexture();
        resolve();
      }, 100);
    });
  }

  function updateColor(corHex, escura = false, immediate = true) {
    state.corHex = corHex;
    state.escura = Boolean(escura);

    // Atualiza arte padrão para alto contraste se usuário não subiu arte própria
    for (const layer of state.layers) {
      if (!layer.isCustom && layer.arteUrl) {
        layer.arteUrl = getDefaultLogoUrl(state.escura);
        layer.arteImg = null;
      }
    }
    return scheduleRedraw(immediate);
  }

  function updateLayer(zona, patch, immediate = false) {
    const layer = state.layers.find((l) => l.zona === zona);
    if (!layer) return Promise.resolve();
    Object.assign(layer, patch);
    if ('arteUrl' in patch && !('arteImg' in patch)) {
      layer.arteImg = null;
    }
    return scheduleRedraw(immediate);
  }

  function initOnce() {
    if (initialized) return;
    initialized = true;

    const w = container.clientWidth || 600;
    const h = container.clientHeight || 500;

    renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.xr.enabled = true;
    container.appendChild(renderer.domElement);

    if (vrSlot) {
      const vrBtn = VRButton.createButton(renderer);
      vrSlot.appendChild(vrBtn);
    }

    scene = new THREE.Scene();
    scene.background = new THREE.Color('#f3f4f6');

    camera = new THREE.PerspectiveCamera(38, w / h, 0.05, 50);
    camera.position.set(...CAM_PRESETS.front.pos);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 0.45;
    controls.maxDistance = 4.5;
    controls.target.set(...CAM_PRESETS.front.target);
    controls.update();

    controls.addEventListener('start', () => {
      camAnim.active = false;
    });

    if (debug) {
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      renderer.domElement.addEventListener('pointerdown', (ev) => {
        if (!currentModel) return;
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObject(currentModel, true);
        if (hits.length > 0 && hits[0].uv) {
          const uv = hits[0].uv;
          console.log('[debug raycaster] event.uv:', { u: Number(uv.x.toFixed(4)), v: Number(uv.y.toFixed(4)) });
          onDebugUv?.(uv);
        }
      });
    }

    const keyLight = new THREE.DirectionalLight('#ffffff', 0.45);
    keyLight.position.set(1.5, 2.2, 2.0);
    scene.add(keyLight);

    const backLight = new THREE.DirectionalLight('#ffffff', 0.42);
    backLight.position.set(-1.2, 1.8, -2.0);
    scene.add(backLight);

    canvas = document.createElement('canvas');
    canvas.width = TEX_SIZE;
    canvas.height = TEX_SIZE;
    ctx = canvas.getContext('2d');

    canvasTexture = new THREE.CanvasTexture(canvas);
    canvasTexture.flipY = false;
    canvasTexture.colorSpace = THREE.SRGBColorSpace;
    canvasTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    const weaveCanvas = document.createElement('canvas');
    weaveCanvas.width = 64;
    weaveCanvas.height = 64;
    const wCtx = weaveCanvas.getContext('2d');
    wCtx.fillStyle = '#ffffff';
    wCtx.fillRect(0, 0, 64, 64);
    wCtx.fillStyle = 'rgba(0, 0, 0, 0.035)';
    for (let y = 0; y < 64; y += 2) {
      for (let x = (y % 4 === 0 ? 0 : 1); x < 64; x += 2) {
        wCtx.fillRect(x, y, 1, 1);
      }
    }
    weavePattern = ctx.createPattern(weaveCanvas, 'repeat');

    resizeObserver = new ResizeObserver(() => {
      if (!renderer || !camera) return;
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      if (cw > 0 && ch > 0) {
        camera.aspect = cw / ch;
        camera.updateProjectionMatrix();
        renderer.setSize(cw, ch);
      }
    });
    resizeObserver.observe(container);
  }

  function startLoop() {
    if (running || !renderer) return;
    running = true;
    frames = 0;
    lastFpsTime = performance.now();

    renderer.setAnimationLoop(() => {
      if (camAnim.active) {
        const elapsed = performance.now() - camAnim.startTime;
        const rawT = Math.min(1, elapsed / camAnim.duration);
        const ease = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
        camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, ease);
        controls.target.lerpVectors(camAnim.startTarget, camAnim.endTarget, ease);
        if (rawT >= 1) {
          camAnim.active = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      frames++;
      const now = performance.now();
      if (now - lastFpsTime >= 500) {
        const fps = Math.round((frames * 1000) / (now - lastFpsTime));
        emitTelemetry(fps);
        frames = 0;
        lastFpsTime = now;
      }
    });
  }

  function pause() {
    if (!running || !renderer) return;
    running = false;
    renderer.setAnimationLoop(null);
  }

  function loadHDRI(hdrUrl) {
    if (!hdrUrl) return Promise.resolve();
    if (hdrCache.has(hdrUrl)) {
      scene.environment = hdrCache.get(hdrUrl);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      pmremGenerator.compileEquirectangularShader();
      const t0 = performance.now();
      new RGBELoader().load(
        hdrUrl,
        (hdrTexture) => {
          const envRT = pmremGenerator.fromEquirectangular(hdrTexture);
          scene.environment = envRT.texture;
          hdrCache.set(hdrUrl, envRT.texture);
          hdrTexture.dispose();
          pmremGenerator.dispose();
          lastHdrMs = Math.round(performance.now() - t0);
          hdrBytes = 1615248;
          emitTelemetry(null);
          resolve();
        },
        undefined,
        () => {
          pmremGenerator.dispose();
          resolve();
        }
      );
    });
  }

  function loadGLB(modelUrl) {
    if (glbCache.has(modelUrl)) {
      return Promise.resolve(glbCache.get(modelUrl));
    }
    return new Promise((resolve, reject) => {
      const dracoLoader = new DRACOLoader();
      dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
      const gltfLoader = new GLTFLoader();
      gltfLoader.setDRACOLoader(dracoLoader);

      const t0 = performance.now();
      gltfLoader.load(
        modelUrl,
        (gltf) => {
          lastGlbMs = Math.round(performance.now() - t0);
          glbBytes = 1048108;

          const model = gltf.scene;
          const box = new THREE.Box3().setFromObject(model);
          const size = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());
          const targetHeight = 1.05;
          const scale = targetHeight / Math.max(size.y, 0.001);
          model.scale.setScalar(scale);
          model.position.set(-center.x * scale, -center.y * scale, -center.z * scale);

          model.traverse((child) => {
            if (child.isMesh && child.material) {
              const mat = child.material;
              if (mat.map && mat.map.image) {
                baseMapImage = mat.map.image;
              }
              mat.color.set('#ffffff');
              mat.map = canvasTexture;
              // Fase 1A: acabamento algodão fosco
              mat.roughness = 0.88;
              mat.metalness = 0.0;
              mat.envMapIntensity = 0.55;
              if (mat.aoMap) {
                mat.aoMapIntensity = 1.0;
              }
              mat.needsUpdate = true;
            }
          });

          glbCache.set(modelUrl, model);
          resolve(model);
        },
        undefined,
        reject
      );
    });
  }

  async function open({ modelUrl, hdrUrl, corHex, escura = false, layers }) {
    initOnce();
    onLoading?.(true);

    try {
      if (hdrUrl && currentHdrUrl !== hdrUrl) {
        currentHdrUrl = hdrUrl;
        await loadHDRI(hdrUrl);
      }

      if (modelUrl && currentModelUrl !== modelUrl) {
        if (currentModel) {
          scene.remove(currentModel);
        }
        currentModelUrl = modelUrl;
        currentModel = await loadGLB(modelUrl);
        scene.add(currentModel);
      }

      state.corHex = corHex || '#3d7be0';
      state.escura = Boolean(escura);
      if (Array.isArray(layers)) {
        state.layers = layers.map((l) => ({ ...l, arteImg: null }));
      }

      setCameraPreset('front', false);
      await redrawTexture();
      emitTelemetry(null);
      startLoop();
      onLoading?.(false);
    } catch (err) {
      console.error('Erro ao abrir visualizador 3D:', err);
      onLoading?.(false);
      onError?.('Não foi possível carregar o modelo 3D.');
    }
  }

  function setCameraPreset(view, smooth = true) {
    const p = CAM_PRESETS[view];
    if (!p || !camera || !controls) return;

    if (!smooth) {
      camAnim.active = false;
      camera.position.set(...p.pos);
      controls.target.set(...p.target);
      controls.update();
      return;
    }

    camAnim.startPos.copy(camera.position);
    camAnim.endPos.set(...p.pos);
    camAnim.startTarget.copy(controls.target);
    camAnim.endTarget.set(...p.target);
    camAnim.startTime = performance.now();
    camAnim.active = true;
  }

  function captureMockup() {
    if (!renderer || !scene || !camera) return null;
    camAnim.active = false;
    controls.update();
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/png');
  }

  return {
    open,
    pause,
    updateColor,
    updateLayer,
    setCameraPreset,
    captureMockup,
    getState: () => ({
      corHex: state.corHex,
      escura: state.escura,
      layers: state.layers.map(({ arteImg, ...rest }) => rest)
    })
  };
}
