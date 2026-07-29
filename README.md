# DRIFT RIDGE — Open World 3D Bike Game

A browser-native, open-world freeride mountain bike game. No build step. No bundler. Just open it and ride.

Built with Three.js 0.160, procedural terrain, physics-based bike controls, and a stylized open world.

![Three.js](https://img.shields.io/badge/Three.js-0.160-black)
![No Build](https://img.shields.io/badge/No_Build-Vanilla_JS-8aff64)
![Open World](https://img.shields.io/badge/World-4km²-blue)
![License](https://img.shields.io/badge/License-MIT-lightgray)

### Live Gameplay
- ~4km² rideable terrain with mountains, valleys, cliffs
- 850 instanced trees + 600 rocks + clouds
- 12 collectible drift gates
- Physics: acceleration, braking, drifting, wheelies, bunny hops, air tricks
- Minimap, speedometer, boost, altitude, compass, distance tracking

---

## ▶️ Quick Start

### Option 1: Just Open It (Easiest)
Since the game uses ES modules via importmap from a CDN, most modern browsers **do not** allow `file://` module imports. You need a local server.

### Option 2: Python (recommended if you have Python)
```bash
# in the repo root
python3 -m http.server 8000
# then open http://localhost:8000
```

### Option 3: Node (npx serve)
```bash
npx serve .
# open the URL it prints, usually http://localhost:3000
```

### Option 4: VS Code Live Server
1. Install the "Live Server" extension
2. Right-click `index.html` -> "Open with Live Server"

### Option 5: Bun / Deno / PHP
```bash
bun --hot ./index.html    # or
php -S localhost:8000
```

That's it. No `npm install`.

---

## 🎮 Controls

| Input | Action |
|-------|--------|
| **W / ↑** | Accelerate |
| **S / ↓** | Brake / Reverse |
| **A / D / ← / →** | Steer |
| **Space** | Bunny hop / Jump |
| **Shift** | Boost (consumes boost bar) |
| **R** | Respawn at center |
| **Mouse Drag** | Orbit camera |
| **Mouse Wheel** | Zoom in/out |

**Mobile:**
- Left joystick: steer + throttle/brake
- Right joystick: camera look
- BOOST button + JUMP button

Tip: Hold W + Shift on flat, then launch off ridges. Hold Space before landing to preload? No, just time your hops.

---

## 🗺️ Project Structure

```
/
├── index.html     # Main HTML, UI overlay, importmap, HUD, title screen
├── style.css      # Glassmorphism UI, HUD, mobile joysticks, loading/title
├── main.js        # Everything else:
│                  # - terrain height/noise functions
│                  # - Three.js scene, lights, sky shader, fog
│                  # - procedural ground mesh (140x140 segments)
│                  # - instanced trees/rocks/gates
│                  # - Bike class (visual + physics)
│                  # - input, camera follow, minimap, HUD, game loop
└── README.md
```

No assets folder — all geometry is procedural primitives, all textures are vertex colors / shader math.

---

## 🧠 How It Works

### Terrain
`getTerrainHeight(x,z)` = FBM + ridge noise + sine dunes + central bowl.

```js
base = fbm(x,z)*180
ridge = ridgeNoise()*90
dunes = sin(x*0.02)*cos(z*0.02)*12 ...
height = base+ridge+dunes+detail+bowl
```

The PlaneGeometry vertices are displaced on CPU at startup, then `computeVertexNormals()`. Normal is sampled via finite differences for bike tilt.

### Bike Physics
Kinematic but plausible, tuned for fun:

- `speed` scalar + `angle` yaw + `velY` vertical
- Steering adds `angularVel`, damped exponentially
- `turnPower = 2.2 * (1 - speedFactor*0.45)` — less twitchy at high speed
- Gravity 28 m/s², manual grounded check vs terrain height
- Wheelies, lean, pitch based on terrain normal and throttle

Why no Cannon/Ammo.js? To keep it zero-dependency and 60fps on mobile.

### Camera
Custom third-person chase: lerp behind bike `dist = 10 + speed*0.06`, height `4.2 + speed*0.03`, look-ahead `8 + speed*0.15`. Adds mouse yaw/pitch offsets and FOV boost at speed.

### Performance
- InstancedMesh for 1450 props (1 draw call per type)
- 140 segments terrain = ~19k verts
- Minimap draws downsampled heightfield (20px step) every frame on 2D canvas
- Shadows: 2048 map, PCFSoft

---

## 🔧 Customization

Want to tweak?

**Bigger world:** in `main.js` change `terrainSize = 2400` and `segments = 140`. Higher segments = more detail but heavier.

**More trees/rocks:** `treeCount = 850`, `rockCount = 600`.

**Faster bike:** `maxSpeed = 38` inside `Bike.update()`, `accel = 12.5`, boost `24`.

**Terrain shape:** edit `getTerrainHeight()` amplitudes. Lower `*180` for flatter.

**Fog:** `scene.fog = new THREE.FogExp2(0xa8c8e8, 0.0012)` — increase 0.0012 to 0.002 for denser.

**Add second bike / multiplayer:** The Bike class is self-contained. Clone it, give it different materials.

**Add trails:** Draw in vertex colors or add spline meshes following valleys (use `getTerrainHeight` to snap).

---

## 🌐 Deployment

### GitHub Pages
1. Go to repo Settings -> Pages
2. Source: Deploy from branch `arena/019faed0-test-repo-for-arena` / `/ (root)`
3. Save. Game will be live at `https://<you>.github.io/test-repo-for-arena/`

### Netlify / Vercel
Just drag the folder or connect repo. No build command needed. Output dir = `.`

### Itch.io
Upload as HTML5 game: zip `index.html`, `style.css`, `main.js`. Set viewport 1280x720, enable fullscreen.

---

## 📦 Tech Stack

- **Three.js 0.160.0** (module via unpkg importmap)
- Vanilla JS classes, no framework
- ShaderMaterial for sky gradient
- `requestAnimationFrame` loop with capped dt
- 2D Canvas for minimap

No external physics, no textures, no GLB models — all procedural to stay <200KB total.

---

## 🐛 Troubleshooting

**Black screen / console error `Failed to resolve module specifier "three"`?**
Your browser blocks importmaps from `file://`. Serve it via `python -m http.server` or Live Server.

**Poor performance on mobile?**
Lower `segments` to 90, `treeCount` to 400, set `renderer.setPixelRatio(1)`.

**Bike falls through terrain?**
Make sure `getTerrainHeight` is deterministic. Check console for errors.

**Want gamepad?**
Add `navigator.getGamepads()` polling and map axes to `input.jLeftX/Y`.

---

## 🚀 Ideas to Extend

- [ ] Checkpoint racing mode with timer + ghosts
- [ ] Trick system: backflip/frontflip when holding A/D in air
- [ ] Snow/sand biomes via height-based material lerp
- [ ] Post-processing: bloom on gates + motion blur
- [ ] Save best lines to localStorage
- [ ] Multiplayer with WebRTC

Pull requests welcome.

---

## 📝 License

MIT — do whatever you want. Attribution appreciated but not required.

Made for fun on Arena — drop in and find your line.
