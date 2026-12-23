// EUFORIA bracelet: a small 3D viewer for the hero (script.js: initHeroBracelet).
// The model (bracelet.glb) is exported from bracelet.blend with Draco compression.
//
// This file is the source. The site loads the bundled, minified viewer.js, which
// includes the parts of three.js it uses. To rebuild after editing:
//   npm pack three@0.188.0, extract it, then with esbuild:
//   esbuild viewer.src.js --bundle --format=esm --minify --outfile=viewer.js
//   (resolve 'three' and 'three/addons/' to the extracted package)
import {
  WebGLRenderer, Scene, PerspectiveCamera, PMREMGenerator, Group, Box3, Vector3, Color,
  ACESFilmicToneMapping, SRGBColorSpace
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const TURN_SECONDS = 14;   // one full turn
const TILT = 0.32;         // radians: lean the bracelet towards the viewer

export async function createBraceletViewer(canvas, { modelUrl, dracoPath }) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const camera = new PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0, 10);

  const draco = new DRACOLoader().setDecoderPath(dracoPath).setDecoderConfig({ type: 'wasm' });
  const gltf = await new GLTFLoader().setDRACOLoader(draco).loadAsync(modelUrl);
  draco.dispose();
  const model = gltf.scene;

  model.traverse(node => {
    if (!node.isMesh) return;
    const material = node.material;
    // The glass symbol refracts in Blender; real-time refraction is costly, so tinted see-through glass
    if (material.transmission > 0) {
      material.transmission = 0;
      material.transparent = true;
      material.opacity = 0.55;
      material.roughness = 0.1;
    }
    // The logo light is a custom emission setup in Blender that does not export: a soft green glow
    if (node.name.startsWith('Logo_LED') || material.name === 'Logo_LED') {
      material.color = new Color(0x2f8f5b);
      material.emissive = new Color(0x3cff8a);
      material.emissiveIntensity = 1.4;
    }
  });

  // Centre the bracelet on its own middle, then size it to fill the view
  const box = new Box3().setFromObject(model);
  const centre = box.getCenter(new Vector3());
  const size = box.getSize(new Vector3());
  model.position.sub(centre);
  const spin = new Group();
  spin.add(model);
  const tilt = new Group();
  tilt.rotation.x = TILT;
  tilt.add(spin);
  scene.add(tilt);

  const radius = size.length() / 2;
  const fit = radius / Math.sin((camera.fov * Math.PI) / 360);
  // The bounding sphere is cautious (it holds every turn); the bracelet itself
  // is thinner than it, so come in closer to let it fill the frame
  camera.position.z = fit * 0.8;
  camera.near = fit / 20;
  camera.far = fit * 4;
  camera.updateProjectionMatrix();

  let running = false;
  let frameId = 0;
  let last = 0;
  let angle = -0.6;   // start on a three-quarter view of the sensor side
  let turning = true;

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function frame(now) {
    frameId = running ? requestAnimationFrame(frame) : 0;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    if (turning) angle += (dt * Math.PI * 2) / TURN_SECONDS;
    spin.rotation.y = angle;
    renderer.render(scene, camera);
  }

  resize();
  spin.rotation.y = angle;
  renderer.render(scene, camera);

  return {
    start() {
      if (running) return;
      running = true;
      last = 0;
      resize();
      frameId = requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      if (frameId) cancelAnimationFrame(frameId);
      frameId = 0;
    },
    setTurning(on) { turning = on; },
    resize
  };
}
