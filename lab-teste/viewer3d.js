import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { VRButton } from 'three/addons/webxr/VRButton.js';

export const DEFAULT_LOGO_SVG = `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#0f172a"/>
        <stop offset="100%" stop-color="#1d4ed8"/>
      </linearGradient>
    </defs>
    <circle cx="256" cy="220" r="145" fill="none" stroke="url(#g)" stroke-width="18"/>
    <polygon points="256,105 335,285 177,285" fill="url(#g)" opacity="0.92"/>
    <circle cx="256" cy="230" r="32" fill="#f8fafc"/>
    <text x="256" y="425" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-weight="800" font-size="60" letter-spacing="8" fill="#0f172a">FARO 3D</text>
    <text x="256" y="468" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-weight="600" font-size="22" letter-spacing="5" fill="#475569">STUDIO EDITION</text>
  </svg>
`.trim();

export const DEFAULT_LOGO_URL = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(DEFAULT_LOGO_SVG);

const TEX_SIZE = 1024;

const CAM_PRESETS = {
  front: { pos: [0, 0.06, 1.85], target: [0, 0.02, 0] },
  zoom:  { pos: [0, 0.08, 0.82], target: [0, 0.08, 0] },
  back:  { pos: [0, 0.06, -1.85], target: [0, 0.02, 0] }
};

export function createViewer3D({ container, vrSlot, onTelemetry, onLoading, onError }) {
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

  const state = {
    corHex: '#3d7be0',
    urlLogo: DEFAULT_LOGO_URL,
    escalaLogo: 1.0,
    posX: 0.0,
    posY: 0.0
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

  /**
   * Atualiza CanvasTexture 1024x1024 preservando trama base, normalMap, roughnessMap e aoMap.
   * Ilha UV frontal (camiseta.glb): centro do peito U=0.257, V=0.295; limites U∈[0.13,0.38], V∈[0.15,0.60].
   */
  async function atualizarCamiseta(corHex, urlLogo, escalaLogo = 1.0, posX = 0.0, posY = 0.0) {
    state.corHex = corHex;
    state.urlLogo = urlLogo;
    state.escalaLogo = escalaLogo;
    state.posX = posX;
    state.posY = posY;

    if (!ctx || !canvasTexture) return;

    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = corHex;
    ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    ctx.globalCompositeOperation = 'multiply';
    if (baseMapImage) {
      ctx.drawImage(baseMapImage, 0, 0, TEX_SIZE, TEX_SIZE);
    }
    if (weavePattern) {
      ctx.fillStyle = weavePattern;
      ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
    }

    if (urlLogo) {
      try {
        const img = await loadLogoImage(urlLogo);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0.13 * TEX_SIZE, 0.15 * TEX_SIZE, 0.25 * TEX_SIZE, 0.45 * TEX_SIZE);
        ctx.clip();

        const rgb = new THREE.Color(corHex);
        const luma = 0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b;
        ctx.globalCompositeOperation = luma > 0.35 ? 'multiply' : 'source-over';

        const baseW = 0.16 * TEX_SIZE * escalaLogo;
        const aspect = img.naturalHeight && img.naturalWidth ? img.naturalHeight / img.naturalWidth : 1;
        const drawW = baseW;
        const drawH = baseW * aspect;

        const centerX = (0.257 + posX * 0.08) * TEX_SIZE;
        const centerY = (0.315 - posY * 0.12) * TEX_SIZE;

        ctx.drawImage(img, centerX - drawW / 2, centerY - drawH / 2, drawW, drawH);
        ctx.restore();
      } catch (err) {
        console.warn('Falha ao carregar estampa:', err);
      }
    }

    ctx.globalCompositeOperation = 'source-over';
    canvasTexture.needsUpdate = true;
  }

  function initOnce() {
    if (initialized) return;
    initialized = true;

    const w = container.clientWidth || 600;
    const h = container.clientHeight || 500;

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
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
    scene.background = new THREE.Color('#e5e7eb');

    camera = new THREE.PerspectiveCamera(38, w / h, 0.05, 50);
    camera.position.set(...CAM_PRESETS.front.pos);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 0.45;
    controls.maxDistance = 4.0;
    controls.target.set(...CAM_PRESETS.front.target);
    controls.update();

    const keyLight = new THREE.DirectionalLight('#ffffff', 0.45);
    keyLight.position.set(1.5, 2.2, 2.0);
    scene.add(keyLight);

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

  async function open({ modelUrl, hdrUrl, corHex, urlLogo, escalaLogo = 1.0, posX = 0.0, posY = 0.0 }) {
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

      await atualizarCamiseta(corHex, urlLogo, escalaLogo, posX, posY);
      emitTelemetry(null);
      startLoop();
      onLoading?.(false);
    } catch (err) {
      console.error('Erro ao abrir visualizador 3D:', err);
      onLoading?.(false);
      onError?.('Não foi possível carregar o modelo 3D.');
    }
  }

  function setCameraPreset(view) {
    const p = CAM_PRESETS[view];
    if (!p || !camera || !controls) return;
    camera.position.set(...p.pos);
    controls.target.set(...p.target);
    controls.update();
  }

  return {
    open,
    pause,
    atualizarCamiseta,
    setCameraPreset,
    getState: () => ({ ...state })
  };
}
