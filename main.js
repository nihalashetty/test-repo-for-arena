import * as THREE from 'three';

// ---------- UTILS ----------
const $ = s => document.querySelector(s);
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
const lerp = (a,b,t)=>a+(b-a)*t;
const smoothstep = (a,b,t)=>{ t=clamp((t-a)/(b-a),0,1); return t*t*(3-2*t); };

// Pseudo noise for terrain
function hash2(x,y){
  let n = Math.sin(x*127.1 + y*311.7)*43758.5453;
  return n - Math.floor(n);
}
function smoothNoise(x,y){
  let ix=Math.floor(x), iy=Math.floor(y);
  let fx=x-ix, fy=y-iy;
  let a=hash2(ix,iy), b=hash2(ix+1,iy), c=hash2(ix,iy+1), d=hash2(ix+1,iy+1);
  let ux=fx*fx*(3-2*fx), uy=fy*fy*(3-2*fy);
  return lerp(lerp(a,b,ux), lerp(c,d,uy), uy);
}
function fbm(x,y){
  let v=0, amp=1, freq=0.008, max=0;
  for(let i=0;i<5;i++){
    v+=smoothNoise(x*freq, y*freq)*amp;
    max+=amp; amp*=0.5; freq*=2.1;
  }
  return v/max;
}
function ridgeNoise(x,y){
  let v=fbm(x*1.3, y*1.3);
  return Math.pow(1 - Math.abs(v*2-1), 2);
}

// Core terrain height
function getTerrainHeight(x,z){
  // large mountains + detailed hills
  const d = Math.sqrt(x*x+z*z);
  const base = fbm(x, z)*180 - 20;
  const ridge = ridgeNoise(x*0.7+100, z*0.7)*90;
  const dunes = Math.sin(x*0.02)*Math.cos(z*0.02)*12 + Math.sin(x*0.01+z*0.008)*18;
  const detail = smoothNoise(x*0.05, z*0.05)*6;
  const central = -smoothstep(0, 900, d)*30; // slight bowl center for play area
  const cliff = Math.sin(x*0.003)*Math.cos(z*0.004)*30;
  return base + ridge + dunes + detail + central + cliff;
}
function getTerrainNormal(x,z){
  const e=2.0;
  const hL=getTerrainHeight(x-e,z);
  const hR=getTerrainHeight(x+e,z);
  const hD=getTerrainHeight(x,z-e);
  const hU=getTerrainHeight(x,z+e);
  const n = new THREE.Vector3(hL-hR, 2*e, hD-hU).normalize();
  return n;
}

// ---------- SETUP ----------
const canvas = $('#game');
const renderer = new THREE.WebGLRenderer({canvas, antialias:true, powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9ec6f0);
scene.fog = new THREE.FogExp2(0xa8c8e8, 0.0012);

const camera = new THREE.PerspectiveCamera(72, window.innerWidth/window.innerHeight, 0.1, 4000);
camera.position.set(0, 30, 80);

const clock = new THREE.Clock();

// Lights
const sunLight = new THREE.DirectionalLight(0xfff5e0, 1.6);
sunLight.position.set(300, 500, 200);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048,2048);
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 1600;
sunLight.shadow.camera.left = -600;
sunLight.shadow.camera.right = 600;
sunLight.shadow.camera.top = 600;
sunLight.shadow.camera.bottom = -600;
sunLight.shadow.bias = -0.0005;
scene.add(sunLight);
const amb = new THREE.HemisphereLight(0x9ec6ff, 0x2a3a2a, 0.8);
scene.add(amb);
const fill = new THREE.DirectionalLight(0x8dc6ff, 0.3);
fill.position.set(-200, 100, -300);
scene.add(fill);

// Sky shader cheap
{
  const skyGeo = new THREE.SphereGeometry(2200, 32, 32);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms:{
      top:{value:new THREE.Color(0x89b9e8)},
      bottom:{value:new THREE.Color(0xeef5ff)},
      offset:{value:0},
      exponent:{value:0.9}
    },
    vertexShader:`varying vec3 vWorldPosition; void main(){ vec4 wp=modelMatrix*vec4(position,1.0); vWorldPosition=wp.xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader:`uniform vec3 top; uniform vec3 bottom; uniform float offset; uniform float exponent; varying vec3 vWorldPosition;
    void main(){ float h=normalize(vWorldPosition+offset).y; float f=max(pow(max(h,0.0), exponent),0.0); gl_FragColor=vec4(mix(bottom, top, f),1.0); }`
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  scene.add(sky);
}

// Ground geometry
let terrainMesh;
let terrainSize = 2400;
let segments = 140; // 140x140 => ~19k verts
{
  $('#loading-text').textContent = 'Sculpting mountains...';
  const geo = new THREE.PlaneGeometry(terrainSize, terrainSize, segments, segments);
  geo.rotateX(-Math.PI/2);
  const pos = geo.attributes.position;
  const colors = [];
  const color = new THREE.Color();
  for(let i=0;i<pos.count;i++){
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);
    // color based on height/slope
    const n = getTerrainNormal(x,z);
    const slope = 1 - n.y;
    const h = y;
    if (h > 65) { color.setHSL(0.08, 0.2, 0.55 + slope*0.2); } // rock top
    else if (slope > 0.35) { color.setHSL(0.08, 0.35, 0.35); }
    else if (h < 2) { color.setHSL(0.25, 0.18, 0.42); } // wet low
    else { // grass variation with noise
      const rn = smoothNoise(x*0.1, z*0.1);
      color.setHSL( lerp(0.24,0.32, rn), 0.38, lerp(0.30,0.45, rn) );
    }
    colors.push(color.r, color.g, color.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors:true, roughness:0.9, metalness:0.02 });
  terrainMesh = new THREE.Mesh(geo, mat);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  scene.add(terrainMesh);
}

// Trees & rocks - instanced
let treeMesh, rockMesh;
const treeCount = 850;
const rockCount = 600;
{
  $('#loading-text').textContent = 'Growing forests...';
  const treeGeo = new THREE.ConeGeometry(2.2, 9, 6);
  treeGeo.translate(0, 4.5, 0);
  const trunkGeo = new THREE.CylinderGeometry(0.35,0.5,4,6);
  trunkGeo.translate(0,2,0);
  // Merge? Use group instanced: we will do two instanced meshes for leaves and trunk, same matrices.

  // Actually single instanced mesh for whole tree using merged geometry
  const mergedTreeGeo = new THREE.BufferGeometry();
  // We'll create simple low poly tree with two materials? Let's use instancedMesh with cone only plus trunk as separate instanced, but same positions.
  // For performance we do instanced leaves + trunks with same transforms.

  const leafMat = new THREE.MeshStandardMaterial({color:0x5a8a3a, roughness:0.9});
  const trunkMat = new THREE.MeshStandardMaterial({color:0x4a3726, roughness:0.9});

  const leaves = new THREE.InstancedMesh(treeGeo, leafMat, treeCount);
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  leaves.castShadow = true; leaves.receiveShadow = true;
  trunks.castShadow = true; trunks.receiveShadow = true;

  const dummy = new THREE.Object3D();
  let idx=0;
  let attempts=0;
  while(idx < treeCount && attempts < treeCount*25){
    attempts++;
    const x = (Math.random()-0.5)*terrainSize*0.92;
    const z = (Math.random()-0.5)*terrainSize*0.92;
    const y = getTerrainHeight(x,z);
    if (y < 2 || y > 80) continue; // skip low and peak
    const n = getTerrainNormal(x,z);
    if (n.y < 0.85) continue; // too steep
    // Avoid center spawn zone
    if (Math.sqrt(x*x+z*z) < 50) continue;

    const scale = lerp(0.7, 1.6, Math.random());
    dummy.position.set(x,y,z);
    dummy.scale.set(scale,scale,scale);
    dummy.rotation.set(0, Math.random()*Math.PI*2, 0);
    // align to normal slightly
    dummy.updateMatrix();
    leaves.setMatrixAt(idx, dummy.matrix);
    trunks.setMatrixAt(idx, dummy.matrix);
    idx++;
  }
  leaves.instanceMatrix.needsUpdate = true;
  trunks.instanceMatrix.needsUpdate = true;
  scene.add(leaves); scene.add(trunks);
  treeMesh = leaves;
  $('#stat-trees').textContent = idx;

  // Rocks
  const rockGeo = new THREE.DodecahedronGeometry(1.6, 0);
  // deform
  const rPos = rockGeo.attributes.position;
  for(let i=0;i<rPos.count;i++){
    rPos.setX(i, rPos.getX(i) + (Math.random()-0.5)*0.5);
    rPos.setY(i, rPos.getY(i)*0.7 + (Math.random()-0.5)*0.4);
    rPos.setZ(i, rPos.getZ(i) + (Math.random()-0.5)*0.5);
  }
  rockGeo.computeVertexNormals();
  const rockMat = new THREE.MeshStandardMaterial({color:0x7a746e, roughness:0.95});
  rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rockMesh.castShadow = true; rockMesh.receiveShadow = true;
  idx=0; attempts=0;
  while(idx<rockCount && attempts<rockCount*30){
    attempts++;
    const x = (Math.random()-0.5)*terrainSize*0.95;
    const z = (Math.random()-0.5)*terrainSize*0.95;
    const y = getTerrainHeight(x,z);
    if (y < -5) continue;
    if (Math.sqrt(x*x+z*z) < 20) continue;
    dummy.position.set(x,y-0.1,z);
    const s = lerp(0.6, 2.2, Math.random());
    dummy.scale.set(s,s,s);
    dummy.rotation.set(Math.random()*0.6, Math.random()*Math.PI*2, Math.random()*0.6);
    dummy.updateMatrix();
    rockMesh.setMatrixAt(idx, dummy.matrix);
    idx++;
  }
  rockMesh.instanceMatrix.needsUpdate = true;
  scene.add(rockMesh);
}

// Drift gates
const gates = [];
{
  const gateGeo = new THREE.TorusGeometry(6, 0.35, 8, 40);
  const gateMat = new THREE.MeshStandardMaterial({color:0x8aff64, emissive:0x2aff64, emissiveIntensity:0.6, transparent:true, opacity:0.9});
  const checkMat = new THREE.MeshBasicMaterial({color:0x8aff64, transparent:true, opacity:0.12, side:THREE.DoubleSide});
  for(let i=0;i<12;i++){
    const angle = (i/12)*Math.PI*2 + Math.random()*0.5;
    const rad = lerp(140, 820, Math.random());
    const x = Math.cos(angle)*rad + (Math.random()-0.5)*120;
    const z = Math.sin(angle)*rad + (Math.random()-0.5)*120;
    const y = getTerrainHeight(x,z) + lerp(2, 9, Math.random());
    // create gate group
    const group = new THREE.Group();
    group.position.set(x,y,z);
    group.rotation.y = Math.atan2(x, z) + Math.PI/2 + (Math.random()-0.5);
    const torus = new THREE.Mesh(gateGeo, gateMat.clone());
    group.add(torus);
    // inner quad for detection
    const plane = new THREE.CircleGeometry(5.2, 16);
    const inner = new THREE.Mesh(plane, checkMat.clone());
    group.add(inner);
    // stand
    const standGeo = new THREE.BoxGeometry(0.4, y - getTerrainHeight(x,z) + 1, 0.4);
    const standMat = new THREE.MeshStandardMaterial({color:0x223322});
    const stand = new THREE.Mesh(standGeo, standMat);
    stand.position.y = -(y - getTerrainHeight(x,z))/2 - 0.5;
    //group.add(stand);
    scene.add(group);
    gates.push({group, torus, x,y,z, collected:false, angle: group.rotation.y});
  }
}

// Clouds shadows - simple puff spheres
{
  const cloudGeo = new THREE.SphereGeometry(40, 8, 6);
  const cloudMat = new THREE.MeshStandardMaterial({color:0xffffff, transparent:true, opacity:0.18, roughness:1});
  for(let i=0;i<14;i++){
    const m = new THREE.Mesh(cloudGeo, cloudMat);
    m.position.set((Math.random()-0.5)*1800, 280+Math.random()*120, (Math.random()-0.5)*1800);
    const s = lerp(0.8, 2.2, Math.random());
    m.scale.set(s,s*0.6,s);
    scene.add(m);
  }
}

// ---------- BIKE ----------
class Bike {
  constructor(){
    this.group = new THREE.Group();
    this.pivot = new THREE.Group(); // for tilting
    this.group.add(this.pivot);

    // Materials
    const frameMat = new THREE.MeshStandardMaterial({color:0x1a1a1a, roughness:0.4, metalness:0.6});
    const accentMat = new THREE.MeshStandardMaterial({color:0x8aff64, roughness:0.4, metalness:0.2, emissive:0x1a3a1a, emissiveIntensity:0.2});
    const rubber = new THREE.MeshStandardMaterial({color:0x111111, roughness:0.95});

    // Frame
    const frameGeo1 = new THREE.CylinderGeometry(0.22,0.22,2.2,8);
    frameGeo1.rotateZ(Math.PI/2.4);
    const frame1 = new THREE.Mesh(frameGeo1, frameMat);
    frame1.position.set(0, 0.6, 0);
    this.pivot.add(frame1);

    const seatTube = new THREE.Mesh(new THREE.CylinderGeometry(0.18,0.18,1.2,8), frameMat);
    seatTube.position.set(-0.6, 0.9, 0);
    seatTube.rotation.z = -0.25;
    this.pivot.add(seatTube);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.4,0.12,0.22), rubber);
    seat.position.set(-0.7, 1.5, 0);
    this.pivot.add(seat);

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.12,0.12,0.95,8), frameMat);
    handle.rotation.x = Math.PI/2;
    handle.position.set(0.75, 1.1, 0);
    this.pivot.add(handle);

    const handleGripL = new THREE.Mesh(new THREE.CylinderGeometry(0.14,0.14,0.22,8), accentMat);
    handleGripL.rotation.x = Math.PI/2;
    handleGripL.position.set(0.75,1.1,0.4);
    this.pivot.add(handleGripL);
    const handleGripR = handleGripL.clone();
    handleGripR.position.z = -0.4;
    this.pivot.add(handleGripR);

    // Wheels
    const wheelGeo = new THREE.TorusGeometry(0.65, 0.12, 12, 32);
    const tireMat = new THREE.MeshStandardMaterial({color:0x0e0e0e, roughness:0.85});
    const rimMat = new THREE.MeshStandardMaterial({color:0x8aff64, roughness:0.3, metalness:0.6});

    this.frontWheel = new THREE.Group();
    this.rearWheel = new THREE.Group();

    const frontTire = new THREE.Mesh(wheelGeo, tireMat);
    frontTire.rotation.y = Math.PI/2;
    const frontRim = new THREE.Mesh(new THREE.TorusGeometry(0.45,0.04,6,24), rimMat);
    frontRim.rotation.y = Math.PI/2;
    // spokes
    for(let i=0;i<3;i++){
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.02,0.9,0.02), frameMat);
      sp.rotation.x = (i/3)*Math.PI;
      this.frontWheel.add(sp.clone());
    }
    this.frontWheel.add(frontTire, frontRim);
    this.frontWheel.position.set(1.05, 0.0, 0);
    this.pivot.add(this.frontWheel);

    const rearTire = frontTire.clone();
    const rearRim = frontRim.clone();
    this.rearWheel.add(rearTire, rearRim);
    for(let i=0;i<3;i++){
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.02,0.9,0.02), frameMat);
      sp.rotation.x = (i/3)*Math.PI;
      this.rearWheel.add(sp.clone());
    }
    this.rearWheel.position.set(-0.95, 0.0, 0);
    this.pivot.add(this.rearWheel);

    // Rider placeholder - very stylized low poly
    const riderGroup = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({color:0xeae5dc});
    const pantsMat = new THREE.MeshStandardMaterial({color:0x2d2f34});
    const helmMat = new THREE.MeshStandardMaterial({color:0x111111, roughness:0.2, metalness:0.5});

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.25,0.6,4,8), bodyMat);
    torso.position.set(-0.25, 1.35, 0);
    torso.rotation.z = 0.25;
    torso.rotation.x = 0.1;
    riderGroup.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.28,16,12), helmMat);
    head.position.set(0.15, 1.85, 0);
    // visor
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2,0.08,0.32), accentMat);
    visor.position.set(0.3,1.83,0);
    riderGroup.add(head, visor);

    const legGeo = new THREE.CapsuleGeometry(0.11,0.5,4,6);
    const legL = new THREE.Mesh(legGeo, pantsMat);
    legL.position.set(-0.4,0.8,0.18);
    legL.rotation.z = -0.8;
    const legR = legL.clone(); legR.position.z = -0.18;
    riderGroup.add(legL, legR);

    const armGeo = new THREE.CapsuleGeometry(0.09,0.45,4,6);
    const armL = new THREE.Mesh(armGeo, bodyMat);
    armL.position.set(0.35,1.25,0.28);
    armL.rotation.set(0.2,-0.4,-0.9);
    const armR = armL.clone(); armR.position.z = -0.28; armR.rotation.y = 0.4;
    riderGroup.add(armL, armR);

    this.pivot.add(riderGroup);
    this.rider = riderGroup;

    // Shadow catcher helper (disc)
    const shadowDisc = new THREE.Mesh(new THREE.CircleGeometry(0.9,16), new THREE.MeshBasicMaterial({color:0x000000, transparent:true, opacity:0.22}));
    shadowDisc.rotation.x = -Math.PI/2;
    shadowDisc.position.y = -0.6;
    this.group.add(shadowDisc);
    this.shadowDisc = shadowDisc;

    // Physics state
    this.pos = new THREE.Vector3(0, getTerrainHeight(0,0)+1.2, 0);
    this.vel = new THREE.Vector3(0,0,0);
    this.velY = 0;
    this.angle = 0; // yaw
    this.angularVel = 0;
    this.speed = 0; // m/s approx
    this.wheelSpin = 0;
    this.lean = 0;
    this.airTime = 0;
    this.grounded = true;
    this.boost = 100;
    this.distance = 0;

    this.group.position.copy(this.pos);
    scene.add(this.group);
  }

  respawn(){
    this.pos.set(0, getTerrainHeight(0,0)+1.2, 0);
    this.vel.set(0,0,0);
    this.velY = 0;
    this.angle = 0;
    this.speed = 0;
    this.angularVel = 0;
  }

  update(dt, input, terrainHeightFn, terrainNormalFn){
    const maxSpeed = 38; // ~ 136 km/h
    const accel = input.boost && this.boost>0 ? 24 : 12.5;
    const brake = 18;
    const drag = 0.35;
    const gravity = 28;

    // Input
    let throttle = 0;
    if (input.forward) throttle += 1;
    if (input.backward) throttle -= 0.6;
    let steer = 0;
    if (input.left) steer -=1;
    if (input.right) steer +=1;
    // joystick overrides
    if (Math.abs(input.jLeftX)>0.15){ steer += input.jLeftX; throttle = Math.max(throttle, input.jLeftY < -0.2 ? 1 : 0); if (input.jLeftY>0.3) throttle = -0.6; }
    const steerRightCam = input.jRightX; // for camera look

    // Boost drain/recharge
    if (input.boost && throttle>0 && this.grounded){
      this.boost = Math.max(0, this.boost - dt*35);
    } else {
      this.boost = Math.min(100, this.boost + dt*16);
    }

    // Steering physics
    const speedFactor = clamp(Math.abs(this.speed)/maxSpeed, 0.12, 1);
    const steerPower = 2.2 * (1.0 - speedFactor*0.45); // less sensitive at high speed
    this.angularVel += steer * steerPower * dt * (this.grounded?1:0.35);
    this.angularVel *= Math.pow(0.15, dt); // damping
    this.angularVel = clamp(this.angularVel, -3.2, 3.2);
    this.angle += this.angularVel * dt * (0.6 + speedFactor*0.9);

    // Acceleration
    if (this.grounded){
      if (throttle>0){
        this.speed += throttle * accel * dt;
      } else if (throttle<0){
        if (this.speed>0.5) this.speed += throttle * brake * dt;
        else this.speed += throttle * (brake*0.5) * dt;
      }
      // natural drag
      this.speed -= Math.sign(this.speed) * drag * dt * (1 + speedFactor*0.6);
      if (Math.abs(this.speed)<0.1 && Math.abs(throttle)<0.1) this.speed=0;
    } else {
      // in air slight drag
      this.speed *= 1 - 0.08*dt;
    }

    // clamp
    this.speed = clamp(this.speed, -8, maxSpeed + (input.boost?10:0));

    // Move
    const forward = new THREE.Vector3(Math.sin(this.angle), 0, Math.cos(this.angle));
    this.vel.copy(forward).multiplyScalar(this.speed);

    // Vertical
    if (this.grounded && input.jump){
      this.velY = 9.5;
      this.grounded = false;
      this.airTime = 0;
      input.jump = false;
    }
    if (!this.grounded){
      this.velY -= gravity * dt;
      this.pos.y += this.velY * dt;
      this.airTime += dt;
    }

    // Horizontal move
    const nextPos = this.pos.clone().addScaledVector(this.vel, dt);

    // Terrain collision
    const groundH = terrainHeightFn(nextPos.x, nextPos.z);
    const groundN = terrainNormalFn(nextPos.x, nextPos.z);

    // Slope limit - slide if too steep
    if (groundN.y < 0.6 && this.grounded){
      const slide = new THREE.Vector3(groundN.x, 0, groundN.z).multiplyScalar(12*dt*(0.7-groundN.y));
      nextPos.add(slide);
    }

    // check landing
    const minHeight = groundH + 0.95; // wheel radius + frame
    if (this.pos.y <= minHeight){
      if (!this.grounded && this.airTime>0.25){
        // landing impact
        const impact = Math.abs(this.velY);
        if (impact>6){
          // slight bounce, camera shake handled outside
          this.velY = -impact*0.15;
          if (impact>12) this.speed *= 0.78;
        } else {
          this.pos.y = minHeight;
          this.velY = 0;
          this.grounded = true;
        }
        // trick detection
        if (this.airTime>0.8){
          const hint = $('#trick-popup');
          const dist = this.airTime;
          hint.textContent = dist>1.8 ? `BIG AIR ${dist.toFixed(1)}s +${Math.floor(dist*120)}` : `AIR ${dist.toFixed(1)}s`;
          hint.style.opacity = '1';
          setTimeout(()=>hint.style.opacity='0', 1200);
        }
      } else {
        this.pos.y = minHeight;
        if (this.velY < 0) this.velY = 0;
        this.grounded = true;
      }
    } else {
      // above ground
      if (this.pos.y > minHeight + 0.15) {
        // leave ground if we are going over bump quickly
        if (this.grounded && this.velY===0){
          // if slope downward, keep grounded unless large drop
          if (this.pos.y - minHeight > 1.2) {
            this.grounded = false;
          } else {
            this.pos.y = minHeight;
          }
        }
      }
    }

    this.pos.x = nextPos.x;
    this.pos.z = nextPos.z;
    if (this.grounded) this.pos.y = minHeight;
    this.pos.y = Math.max(this.pos.y, minHeight - 0.12);

    this.distance += Math.abs(this.speed)*dt;

    // Boundaries - soft limit: if outside 1100, push back and fog denser
    const distFromCenter = Math.sqrt(this.pos.x*this.pos.x + this.pos.z*this.pos.z);
    if (distFromCenter > terrainSize*0.48){
      const dir = new THREE.Vector3(this.pos.x,0,this.pos.z).normalize();
      this.pos.addScaledVector(dir, -18*dt);
      this.speed *= 0.98;
    }

    // Wheel spin
    this.wheelSpin += this.speed * dt * 2.1;

    // Visual update
    this.group.position.lerp(this.pos, 0.55);
    this.group.rotation.y = lerp(this.group.rotation.y, this.angle, 0.28);

    // Lean and pitch
    const targetLean = -this.angularVel * 0.35 * speedFactor - steer*0.15*speedFactor;
    this.lean = lerp(this.lean, targetLean, dt*5);
    this.pivot.rotation.z = this.lean;

    const slopePitch = -groundN.z * Math.cos(this.angle) + groundN.x * Math.sin(this.angle);
    const targetPitch = slopePitch * 0.9 + (this.grounded?0: this.velY*0.04) + this.speed*0.008;
    this.pivot.rotation.x = lerp(this.pivot.rotation.x, targetPitch, dt*4);

    // wheelie when boosting / accelerating
    this.pivot.rotation.x += clamp(this.speed*0.0015*throttle, -0.35, 0.45) * (this.grounded?1:0);

    // wheels rotation
    this.frontWheel.rotation.x = this.wheelSpin;
    this.rearWheel.rotation.x = this.wheelSpin;
    // steering of front wheel visual
    this.frontWheel.rotation.y = steer * 0.55 * speedFactor;
    this.frontWheel.rotation.z = this.lean*0.25;

    // rider lean
    this.rider.rotation.z = this.lean*0.3;
    this.rider.position.x = this.lean*0.15;

    // shadow scale based on height over ground
    const heightOver = this.pos.y - groundH;
    this.shadowDisc.position.y = -heightOver + 0.05;
    this.shadowDisc.scale.setScalar(clamp(1.5 - heightOver*0.25, 0.2, 1.5));
    this.shadowDisc.material.opacity = clamp(0.28 - heightOver*0.05, 0, 0.28);
  }
}

const bike = new Bike();

// ---------- INPUT ----------
const input = { forward:false, backward:false, left:false, right:false, jump:false, boost:false, jLeftX:0, jLeftY:0, jRightX:0, jRightY:0 };
const keys = {};
window.addEventListener('keydown', e=>{
  keys[e.code]=true;
  if (e.code==='KeyW' || e.code==='ArrowUp') input.forward=true;
  if (e.code==='KeyS' || e.code==='ArrowDown') input.backward=true;
  if (e.code==='KeyA' || e.code==='ArrowLeft') input.left=true;
  if (e.code==='KeyD' || e.code==='ArrowRight') input.right=true;
  if (e.code==='Space') { input.jump=true; e.preventDefault(); }
  if (e.code==='ShiftLeft' || e.code==='ShiftRight') input.boost=true;
  if (e.code==='KeyR') bike.respawn();
});
window.addEventListener('keyup', e=>{
  keys[e.code]=false;
  if (e.code==='KeyW' || e.code==='ArrowUp') input.forward=false;
  if (e.code==='KeyS' || e.code==='ArrowDown') input.backward=false;
  if (e.code==='KeyA' || e.code==='ArrowLeft') input.left=false;
  if (e.code==='KeyD' || e.code==='ArrowRight') input.right=false;
  if (e.code==='Space') input.jump=false;
  if (e.code==='ShiftLeft' || e.code==='ShiftRight') input.boost=false;
});

// Mobile joysticks
function setupJoystick(el, onMove){
  const stick = el.querySelector('.stick');
  let active=false, startX=0, startY=0, currX=0, currY=0;
  const maxDist=48;
  const handleMove = (x,y)=>{
    const rect = el.getBoundingClientRect();
    const cx = rect.left+rect.width/2, cy=rect.top+rect.height/2;
    let dx=x-cx, dy=y-cy;
    const d=Math.sqrt(dx*dx+dy*dy);
    if (d>maxDist){ dx=dx/d*maxDist; dy=dy/d*maxDist; }
    currX=dx/maxDist; currY=dy/maxDist;
    stick.style.transform = `translate(${dx}px, ${dy}px)`;
    onMove(currX,currY);
  };
  const end = ()=>{
    active=false; stick.style.transform=`translate(0px,0px)`; currX=0; currY=0; onMove(0,0);
  };
  el.addEventListener('pointerdown', e=>{ active=true; el.setPointerCapture(e.pointerId); startX=e.clientX; startY=e.clientY; handleMove(e.clientX,e.clientY); });
  el.addEventListener('pointermove', e=>{ if(!active) return; handleMove(e.clientX,e.clientY); });
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
setupJoystick($('#joystick-left'), (x,y)=>{ input.jLeftX=x; input.jLeftY=y; });
setupJoystick($('#joystick-right'), (x,y)=>{ input.jRightX=x; input.jRightY=y; cameraOrbit.yOffset = -y*0.8; cameraOrbit.xOffset = x*0.8; });
$('#btn-jump').addEventListener('touchstart', e=>{ e.preventDefault(); input.jump=true; });
$('#btn-jump').addEventListener('touchend', ()=>{ input.jump=false; });
$('#btn-boost').addEventListener('touchstart', e=>{ e.preventDefault(); input.boost=true; });
$('#btn-boost').addEventListener('touchend', ()=>{ input.boost=false; });

// Camera controls
const cameraOrbit = { dist:10, height:4.2, yOffset:0, xOffset:0, lookA:0, angle:0, mouseDown:false, lastX:0, lastY:0, yaw:0, pitch:-0.14 };
window.addEventListener('mousedown', e=>{ if($('#title-screen').style.display!=='none') return; cameraOrbit.mouseDown=true; cameraOrbit.lastX=e.clientX; cameraOrbit.lastY=e.clientY; });
window.addEventListener('mouseup', ()=>cameraOrbit.mouseDown=false);
window.addEventListener('mousemove', e=>{
  if(!cameraOrbit.mouseDown) return;
  const dx=e.clientX-cameraOrbit.lastX, dy=e.clientY-cameraOrbit.lastY;
  cameraOrbit.yaw += dx*0.004;
  cameraOrbit.pitch = clamp(cameraOrbit.pitch + dy*0.004, -0.65, 0.7);
  cameraOrbit.lastX=e.clientX; cameraOrbit.lastY=e.clientY;
});
window.addEventListener('wheel', e=>{
  cameraOrbit.dist = clamp(cameraOrbit.dist + e.deltaY*0.01, 4, 22);
});
canvas.addEventListener('touchstart', e=>{
  if(e.touches.length===1){ cameraOrbit.mouseDown=true; cameraOrbit.lastX=e.touches[0].clientX; cameraOrbit.lastY=e.touches[0].clientY; }
});
canvas.addEventListener('touchmove', e=>{
  if(!cameraOrbit.mouseDown) return;
  const dx=e.touches[0].clientX-cameraOrbit.lastX, dy=e.touches[0].clientY-cameraOrbit.lastY;
  cameraOrbit.yaw += dx*0.006; cameraOrbit.pitch = clamp(cameraOrbit.pitch + dy*0.006, -0.65, 0.7);
  cameraOrbit.lastX=e.touches[0].clientX; cameraOrbit.lastY=e.touches[0].clientY;
});
canvas.addEventListener('touchend', ()=>cameraOrbit.mouseDown=false);

// ---------- MINIMAP ----------
const minimap = $('#minimap');
const mctx = minimap.getContext('2d');
function drawMinimap(){
  const size=160; // canvas pixels
  const worldView=800; // world size shown
  mctx.clearRect(0,0,size,size);
  // terrain background gradient-ish
  mctx.fillStyle='#0f1c13'; mctx.fillRect(0,0,size,size);
  // draw contour lines based on height sampled
  const cx=bike.pos.x, cz=bike.pos.z;
  const step=20;
  for(let gz=-worldView/2; gz<worldView/2; gz+=step){
    for(let gx=-worldView/2; gx<worldView/2; gx+=step){
      const wx=cx+gx, wz=cz+gz;
      const h=getTerrainHeight(wx,wz);
      const shade = clamp((h+20)/120, 0,1);
      const g = 20+shade*45; // green shade
      mctx.fillStyle=`rgb(${g*0.6},${g},${g*0.8})`;
      if (h>65) mctx.fillStyle='#8a8a8a';
      if (h<0) mctx.fillStyle='#1e3a2e';
      const sx = ((gx/worldView)+0.5)*size, sy = ((gz/worldView)+0.5)*size;
      mctx.fillRect(sx,sy,2,2);
    }
  }
  // gates
  gates.forEach(g=>{
    if(g.collected) return;
    const dx=g.x - cx, dz=g.z - cz;
    if(Math.abs(dx)>worldView/2 || Math.abs(dz)>worldView/2) return;
    const sx=((dx/worldView)+0.5)*size, sy=((dz/worldView)+0.5)*size;
    mctx.fillStyle='#8aff64';
    mctx.beginPath(); mctx.arc(sx,sy,3,0,Math.PI*2); mctx.fill();
  });
  // player
  mctx.fillStyle='white';
  mctx.save();
  mctx.translate(size/2,size/2);
  mctx.rotate(bike.angle);
  mctx.beginPath(); mctx.moveTo(0,-5); mctx.lineTo(-3,3); mctx.lineTo(3,3); mctx.closePath(); mctx.fill();
  mctx.restore();
}

// ---------- GAME LOOP ----------
let collectedGates=0;
let startTime=0, time=0;
let gatePopupTimer=0;

function checkGates(){
  gates.forEach(g=>{
    if(g.collected) return;
    const dx=bike.pos.x - g.x, dz=bike.pos.z - g.z, dy=bike.pos.y - g.y;
    const d2 = dx*dx+dz*dz+dy*dy;
    if(d2 < 42){
      g.collected=true;
      collectedGates++;
      // animate
      g.torus.material.color.set(0x333333);
      g.torus.material.emissive.set(0x000000);
      // popup
      const pp=$('#gate-popup');
      pp.textContent=`GATE ${collectedGates}/12`;
      pp.classList.remove('show'); void pp.offsetWidth; pp.classList.add('show');
      $('#hud-gates').textContent=`${collectedGates}/12`;
      // add boost reward
      bike.boost=100;
      if(collectedGates===12){
        pp.textContent='ALL GATES! FREEROAM';
      }
    }
  });
}

function updateCamera(dt){
  // target camera behind bike
  const bikeAngle = bike.angle;
  const camYaw = bikeAngle + cameraOrbit.yaw + cameraOrbit.xOffset*0.7;
  const camPitch = cameraOrbit.pitch + cameraOrbit.yOffset*0.35;

  const dist = cameraOrbit.dist + clamp(bike.speed*0.06,0,6);
  const height = cameraOrbit.height + clamp(bike.speed*0.03,0,2.4) + Math.abs(bike.lean)*1.2;

  const idealX = bike.pos.x - Math.sin(camYaw)*dist;
  const idealZ = bike.pos.z - Math.cos(camYaw)*dist;
  const idealY = bike.pos.y + height + Math.sin(camPitch)*6;

  // smooth
  camera.position.x = lerp(camera.position.x, idealX, dt*3.2);
  camera.position.y = lerp(camera.position.y, idealY, dt*3.0);
  camera.position.z = lerp(camera.position.z, idealZ, dt*3.2);

  // look ahead
  const lookDist = 8 + bike.speed*0.15;
  const lookX = bike.pos.x + Math.sin(bikeAngle)*lookDist + Math.sin(camYaw)*cameraOrbit.xOffset*2;
  const lookZ = bike.pos.z + Math.cos(bikeAngle)*lookDist + Math.cos(camYaw)*cameraOrbit.xOffset*2;
  const lookY = bike.pos.y + 1.0 + bike.pivot.rotation.x*1.5;

  camera.lookAt(lerp(camera.position.x, lookX, 0), lerp(camera.position.y, lookY, 0), lerp(camera.position.z, lookZ, 0));
  // actually override with direct lookAt interpolation
  const curLook = new THREE.Vector3(lookX, lookY, lookZ);
  // using manual vector lerp for target
  if(!camera.userData.target) camera.userData.target = curLook.clone();
  camera.userData.target.lerp(curLook, dt*4.5);
  camera.lookAt(camera.userData.target);

  // FOV based on speed
  camera.fov = lerp(camera.fov, 72 + clamp(bike.speed,0,40)*0.55 + (input.boost?6:0), dt*2);
  camera.updateProjectionMatrix();
}

function updateHUD(dt){
  time += dt;
  const mph = Math.abs(bike.speed)*3.6; // km/h if speed m/s *3.6
  $('#hud-speed').textContent = Math.round(mph).toString().padStart(2,'0');
  const speedCirc = 326.7;
  const pct = clamp(mph/110,0,1);
  $('#speed-progress').style.strokeDashoffset = (speedCirc*(1-pct)).toString();

  $('#hud-dist').textContent = `${(bike.distance/1000).toFixed(1)} KM RIDDEN`;
  $('#boost-fill').style.transform = `scaleX(${bike.boost/100})`;
  $('#hud-time').textContent = `${String(Math.floor(time/60)).padStart(2,'0')}:${String(Math.floor(time%60)).padStart(2,'0')}`;
  $('#altitude').textContent = `ALT ${Math.round(bike.pos.y)}m`;
  const heading = ((bike.angle*180/Math.PI)%360+360)%360;
  let dir='N';
  if(heading>22&&heading<68) dir='NE'; else if(heading>=68&&heading<112) dir='E'; else if(heading>=112&&heading<157) dir='SE'; else if(heading>=157&&heading<202) dir='S'; else if(heading>=202&&heading<247) dir='SW'; else if(heading>=247&&heading<292) dir='W'; else if(heading>=292&&heading<337) dir='NW';
  $('#compass').textContent = `${dir} ${Math.round(heading).toString().padStart(3,'0')}°`;

  const gear = bike.grounded ? (Math.abs(bike.speed)<1?'IDLE': bike.speed>28?'BOOST': bike.speed>16?'TRACK':'CRUISE') : (bike.velY>2?'AIR ↑': bike.velY<-2?'AIR ↓':'AIR');
  $('#hud-gear').textContent = gear;

  if(!bike.grounded && bike.airTime>0.5){
    $('#air-hint').textContent = `${bike.airTime.toFixed(1)}s AIR`;
  } else { $('#air-hint').textContent = ''; }
}

function animate(){
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.033); // cap

  if($('#title-screen').classList.contains('hidden') || $('#title-screen').style.display==='none'){
    bike.update(dt, input, getTerrainHeight, getTerrainNormal);
    updateCamera(dt);
    updateHUD(dt);
    checkGates();
    drawMinimap();

    // gates rotate
    gates.forEach(g=>{
      if(!g.collected){ g.group.rotation.y += dt*0.6; g.torus.rotation.x += dt*0.3; }
    });
  } else {
    // title idle camera orbit
    const t = clock.elapsedTime*0.12;
    camera.position.set(Math.sin(t)*120, 55+Math.sin(t*0.7)*10, Math.cos(t)*120);
    camera.lookAt(0, getTerrainHeight(0,0), 0);
  }

  renderer.render(scene, camera);
}

// ---------- INIT & START ----------
window.addEventListener('resize', ()=>{
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect=window.innerWidth/window.innerHeight;
  camera.updateProjectionMatrix();
});

// Fake loading then show title
setTimeout(()=>{
  $('#loading').style.opacity='0';
  setTimeout(()=>{ $('#loading').style.display='none'; }, 800);
}, 1200);

$('#play-btn').addEventListener('click', ()=>{
  $('#title-screen').style.opacity='0';
  $('#title-screen').style.transform='scale(1.05)';
  setTimeout(()=>{ $('#title-screen').style.display='none'; $('#title-screen').classList.add('hidden'); $('#hud').classList.add('visible'); }, 600);
  // reset clock
  clock.getDelta();
  time=0;
  startTime=performance.now();
});

// Start loop
animate();

// expose for debug
window.getTerrainHeight = getTerrainHeight;
