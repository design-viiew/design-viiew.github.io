import * as T from 'three';

// A circular skylight oculus & sculptural indoor olive/ficus garden over the lounge. All dimensions in metres.
export function buildGarden(room) {
  const { scene, ceilingGroup: roof, mats, ceilH: h } = room;
  const X = -2.16, Z = -0.73, radius = 2.02;
  const vec = (x, y, z) => new T.Vector3(x, y, z);
  const place = (group, geometry, material, x, y, z, shadow = true) => {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // Architectural coffered ceiling slab pierced by a clean circular skylight well
  const outline = new T.Shape();
  outline.moveTo(-6.6, -9.6); outline.lineTo(8.8, -9.6);
  outline.lineTo(8.8, 7.6); outline.lineTo(-6.6, 7.6); outline.closePath();
  const hole = new T.Path();
  hole.absarc(X, -Z, radius, 0, 2 * Math.PI, true);
  outline.holes.push(hole);
  const slab = new T.ExtrudeGeometry(outline, { depth: 0.28, curveSegments: 64, bevelEnabled: false });
  slab.rotateX(-Math.PI / 2);
  const ceiling = place(roof, slab, mats.plasterWall, 0, h, 0, false);

  // Smooth lime-plaster inner oculus drum + warm recessed architectural cove halo
  const drumMat = mats.plasterWall.clone();
  drumMat.side = T.BackSide;
  place(roof, new T.CylinderGeometry(radius - 0.01, radius - 0.01, 0.30, 72, 1, true), drumMat, X, h + 0.14, Z, false);

  const oculusCoveMat = room._makeCoveMat ? room._makeCoveMat(1.25) : new T.MeshBasicMaterial({ color: 0xFFE2B0 });
  const oculusCove = new T.Mesh(new T.TorusGeometry(radius - 0.02, 0.022, 8, 96), oculusCoveMat);
  oculusCove.position.set(X, h + 0.22, Z);
  oculusCove.rotation.x = Math.PI / 2;
  roof.add(oculusCove);

  // Sleek architectural bronze & brass skylight ring trim + frameless glass skylight lantern
  const ring = (r, y, w, mat) => {
    const m = place(roof, new T.TorusGeometry(r, w, 10, 112), mat, X, y, Z, false);
    m.rotation.x = Math.PI / 2;
    return m;
  };
  ring(radius, h + 0.01, 0.028, mats.brushedBrass);
  ring(radius, h + 0.28, 0.036, mats.darkBronze);
  ring(radius, h + 1.08, 0.028, mats.brushedBrass);

  const glass = new T.MeshPhysicalMaterial({
    color: 0xd9ecee,
    metalness: 0.08,
    roughness: 0.06,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.16,
    side: T.DoubleSide,
    depthWrite: false,
    envMapIntensity: 1.4
  });
  place(roof, new T.CylinderGeometry(radius, radius, 0.80, 96, 1, true), glass, X, h + 0.68, Z, false);
  for (let i = 0; i < 12; i++) {
    const a = i * (Math.PI / 6);
    place(roof, new T.BoxGeometry(0.018, 0.82, 0.018), mats.darkBronze, X + radius * Math.cos(a), h + 0.68, Z + radius * Math.sin(a), false);
  }
  // Refined slim warm-oak skylight louvers (castShadow=false so the TREE FOLIAGE casts organic dappled leaf shadows instead of harsh parallel prison bars!)
  for (let i = -5; i <= 5; i++) {
    const x = i * 0.34, span = 2 * Math.sqrt(Math.max(0.05, radius * radius - x * x));
    place(roof, new T.BoxGeometry(0.028, 0.075, span), mats.flutedOak, X + x, h + 1.14, Z, false);
  }

  // Sculptural Travertine Circular Planter with Mossy River Stones & Soil Bed
  const tree = new T.Group();
  tree.position.set(-1.85, 0, -1.92);
  scene.add(tree);

  const stone = mats.planterStone || mats.travertine;
  const profile = [
    [0.01, 0], [0.82, 0], [0.90, 0.06], [0.93, 0.26],
    [0.91, 0.34], [0.85, 0.37], [0.77, 0.37], [0.74, 0.32], [0.73, 0.22], [0.01, 0.22]
  ];
  place(tree, new T.LatheGeometry(profile.map((v) => new T.Vector2(...v)), 84), stone, 0, 0, 0, true);
  // Subtle recessed dark-bronze shadow reveal plinth beneath planter
  place(tree, new T.CylinderGeometry(0.80, 0.80, 0.03, 64), mats.darkBronze, 0, 0.015, 0, false);

  const soilMat = new T.MeshStandardMaterial({ color: 0x261E16, roughness: 0.98 });
  place(tree, new T.CylinderGeometry(0.76, 0.74, 0.08, 64), soilMat, 0, 0.275, 0, false);

  let seed = 883;
  const rand = () => (((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);

  // Sculpted river boulders & mossy garden stones nestled around flared roots
  const rockMat = new T.MeshStandardMaterial({ color: 0x625B52, roughness: 0.90, bumpMap: room.stoneNormal, bumpScale: 0.018 });
  const mossMat = new T.MeshStandardMaterial({ color: 0x45582C, roughness: 0.95 });
  for (let r = 0; r < 14; r++) {
    const a = r * 0.45 + rand() * 0.35;
    const dist = 0.26 + rand() * 0.36;
    const rx = 0.075 + rand() * 0.095;
    const rock = new T.Mesh(new T.DodecahedronGeometry(rx, 1), r % 3 === 0 ? mossMat : rockMat);
    rock.scale.set(1.25, 0.52 + rand() * 0.28, 0.95);
    rock.position.set(Math.cos(a) * dist, 0.31 + rx * 0.14, Math.sin(a) * dist);
    rock.rotation.set(rand() * 0.5, rand() * 6.28, rand() * 0.5);
    rock.castShadow = rock.receiveShadow = true;
    tree.add(rock);
  }

  room._addShadowDecal(-1.85, -1.92, 2.38, 2.38, 0.003);
  room.colliders.push({ minX: -2.74, maxX: -0.96, minZ: -2.80, maxZ: -1.04 });

  // High-detail gnarled Mediterranean olive bark PBR (albedo + true Sobel normalMap + matte roughnessMap, seamless periodic wrap!)
  const barkSize = 256;
  const barkCanvas = document.createElement('canvas');
  barkCanvas.width = barkCanvas.height = barkSize;
  const ctx = barkCanvas.getContext('2d');
  ctx.fillStyle = '#746353';
  ctx.fillRect(0, 0, barkSize, barkSize);
  // Subtle silvery-ash weathered Mediterranean olive bark mottling
  for (let i = 0; i < 240; i++) {
    const x = rand() * barkSize, y = rand() * barkSize, r = 10 + rand() * 24;
    const warm = rand() > 0.45;
    ctx.fillStyle = warm ? 'rgba(176,162,146,0.12)' : 'rgba(54,42,32,0.14)';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  // Deep longitudinal twisted fissures along U (x-axis) with seamless periodic wrapping across borders!
  for (let i = 0; i < 2400; i++) {
    const x = rand() * barkSize, y = rand() * barkSize;
    const dx1 = 9 + rand() * 14, dy1 = (rand() - 0.5) * 6;
    const dx2 = 22 + rand() * 18, dy2 = (rand() - 0.5) * 8;
    const dx3 = 38 + rand() * 28, dy3 = (rand() - 0.5) * 5;
    const roll = rand();
    ctx.strokeStyle = roll < 0.50 ? 'rgba(30,22,15,0.52)' : (roll < 0.86 ? 'rgba(188,176,160,0.34)' : 'rgba(98,106,76,0.22)');
    ctx.lineWidth = 0.5 + rand() * 1.9;
    for (const ox of [0, -barkSize]) {
      if (ox === -barkSize && x + dx3 <= barkSize) continue;
      for (const oy of [0, -barkSize, barkSize]) {
        if (oy === -barkSize && y < barkSize - 14) continue;
        if (oy === barkSize && y > 14) continue;
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.bezierCurveTo(x + ox + dx1, y + oy + dy1, x + ox + dx2, y + oy + dy2, x + ox + dx3, y + oy + dy3);
        ctx.stroke();
      }
    }
  }
  const barkSrc = ctx.getImageData(0, 0, barkSize, barkSize).data;
  const barkNCan = document.createElement('canvas'); barkNCan.width = barkNCan.height = barkSize;
  const barkNCtx = barkNCan.getContext('2d');
  const barkNImg = barkNCtx.createImageData(barkSize, barkSize);
  const barkRCan = document.createElement('canvas'); barkRCan.width = barkRCan.height = barkSize;
  const barkRCtx = barkRCan.getContext('2d');
  const barkRImg = barkRCtx.createImageData(barkSize, barkSize);
  const bMask = barkSize - 1;
  const bLum = (x, y) => {
    const p = (((y & bMask) * barkSize + (x & bMask)) << 2);
    return (barkSrc[p] * 0.299 + barkSrc[p + 1] * 0.587 + barkSrc[p + 2] * 0.114) / 255;
  };
  for (let y = 0; y < barkSize; y++) {
    for (let x = 0; x < barkSize; x++) {
      const gx = (bLum(x + 1, y - 1) + 2 * bLum(x + 1, y) + bLum(x + 1, y + 1)) - (bLum(x - 1, y - 1) + 2 * bLum(x - 1, y) + bLum(x - 1, y + 1));
      const gy = (bLum(x - 1, y + 1) + 2 * bLum(x, y + 1) + bLum(x + 1, y + 1)) - (bLum(x - 1, y - 1) + 2 * bLum(x, y - 1) + bLum(x + 1, y - 1));
      let nx = -gx * 3.4, ny = -gy * 3.4;
      const inv = 1.0 / (Math.sqrt(nx * nx + ny * ny + 1.0) || 1.0);
      nx *= inv; ny *= inv;
      const idx = (y * barkSize + x) << 2;
      barkNImg.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      barkNImg.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      barkNImg.data[idx + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      barkNImg.data[idx + 3] = 255;
      const rv = Math.round((0.98 - bLum(x, y) * 0.16) * 255);
      barkRImg.data[idx] = barkRImg.data[idx + 1] = barkRImg.data[idx + 2] = Math.max(205, Math.min(252, rv));
      barkRImg.data[idx + 3] = 255;
    }
  }
  barkNCtx.putImageData(barkNImg, 0, 0);
  barkRCtx.putImageData(barkRImg, 0, 0);

  const mkBark = (can, srgb) => {
    const t = new T.CanvasTexture(can);
    if (srgb) t.colorSpace = T.SRGBColorSpace;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(2.2, 2.4);
    t.anisotropy = 8;
    return t;
  };
  const bark = new T.MeshStandardMaterial({
    color: 0xD8CBB9,
    roughness: 1.0,
    metalness: 0.0,
    map: mkBark(barkCanvas, true),
    normalMap: mkBark(barkNCan, false),
    normalScale: new T.Vector2(1.25, 1.25),
    roughnessMap: mkBark(barkRCan, false),
    envMapIntensity: 0.42
  });

  function branch(points, r0, r1, segs = 16, radSegs = 10, flare = 0) {
    const path = new T.CatmullRomCurve3(points);
    const g = new T.TubeGeometry(path, segs, 1, radSegs, false);
    const pos = g.attributes.position, normal = g.attributes.normal;
    const p = new T.Vector3(), n = new T.Vector3();
    for (let k = 0; k <= segs; k++) {
      const t = k / segs;
      path.getPointAt(t, p);
      const baseFlare = flare > 0 ? Math.pow(1 - t, 3.0) * flare : 0;
      for (let j = 0; j <= radSegs; j++) {
        const index = k * (radSegs + 1) + j;
        n.fromBufferAttribute(normal, index);
        const angle = (j / radSegs) * Math.PI * 2;
        const gnarl = 1 + 0.11 * Math.sin(angle * 3 + t * 5.2) + 0.07 * Math.cos(angle * 5 - t * 3.8);
        const r = (T.MathUtils.lerp(r0, r1, t) + baseFlare) * gnarl;
        pos.setXYZ(index, p.x + r * n.x, p.y + r * n.y, p.z + r * n.z);
      }
    }
    g.computeVertexNormals();
    place(tree, g, bark, 0, 0, 0, true);
    return path;
  }

  // Sculptural ancient twisting primary trunk with flared buttress base
  const trunk = branch([
    vec(0.00, 0.24, 0.00),
    vec(0.11, 0.72, 0.05),
    vec(-0.09, 1.32, 0.10),
    vec(0.02, 1.88, 0.16),
    vec(0.24, 2.38, 0.24),
    vec(0.08, 3.12, 0.34)
  ], 0.225, 0.052, 22, 12, 0.095);

  // Expressive gnarled surface root buttresses gripping soil & mossy rocks
  for (let k = 0; k < 10; k++) {
    const a = k * 0.628 + (rand() - 0.5) * 0.22;
    const reach = 0.48 + rand() * 0.22;
    branch([
      vec(Math.cos(a) * 0.08, 0.68 + rand() * 0.14, Math.sin(a) * 0.08),
      vec(Math.cos(a + 0.14) * reach * 0.52, 0.39 + rand() * 0.05, Math.sin(a + 0.14) * reach * 0.52),
      vec(Math.cos(a) * reach, 0.28, Math.sin(a) * reach)
    ], 0.076, 0.014, 10, 8);
  }

  // Sculpted curved olive/ficus leaf geometry with midrib fold and sunlit-to-shaded vertex gradient
  const blade = new T.PlaneGeometry(2, 2, 4, 4);
  const vertices = blade.attributes.position, tint = [];
  for (let i = 0; i < vertices.count; i++) {
    const u = vertices.getX(i), v = vertices.getY(i);
    const breadth = 0.016 + Math.pow(Math.max(0, 1 - v * v), 0.76) * (1 - 0.20 * v);
    vertices.setXYZ(i, u * breadth, 0.52 - 0.92 * v * v - 0.72 * Math.abs(u) * breadth, v);
    const light = (1 + 0.34 * v) * (u === 0 ? 1.16 : u < 0 ? 0.76 : 0.94);
    tint.push(light, light * 1.03, 0.80 * light);
  }
  blade.computeVertexNormals();
  blade.setAttribute('color', new T.Float32BufferAttribute(tint, 3));
  // Corona Physical Olive Leaf Material: waxy cuticle clearcoat + silvery-sage underside + backlit skylight translucency!
  const foliage = new T.MeshPhysicalMaterial({
    roughness: 0.38,
    metalness: 0.02,
    clearcoat: 0.26,
    clearcoatRoughness: 0.34,
    vertexColors: true,
    side: T.DoubleSide,
    envMapIntensity: 1.05
  });
  foliage.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLeafWorldPos;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvec4 leafWp = modelMatrix * vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nleafWp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);\n#endif\nvLeafWorldPos = leafWp.xyz;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLeafWorldPos;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Authentic Mediterranean olive silvery-sage underside on backfaces
        if (!gl_FrontFacing) {
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.28, 0.34, 0.24), 0.28);
        }`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // Real-time Corona foliage backlit subsurface translucency under the circular skylight
        vec3 leafSunView = normalize((viewMatrix * vec4(0.08, 0.88, -0.46, 0.0)).xyz);
        vec3 leafViewDir = normalize(vViewPosition);
        float backScatter = pow(clamp(dot(leafViewDir, -leafSunView), 0.0, 1.0), 2.8);
        float crownBias = clamp((vLeafWorldPos.y - 1.85) * 0.62, 0.0, 1.0);
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.50, 1.40, 0.54) * (0.09 + backScatter * 0.42) * (0.36 + 0.64 * crownBias);`
      );
  };

  const maxLeaves = 7400;
  const canopy = new T.InstancedMesh(blade, foliage, maxLeaves);
  const dummy = new T.Object3D();
  let count = 0;

  const addLeaf = (p, s, padTopBias = 0.5) => {
    if (count >= maxLeaves) return;
    dummy.position.copy(p);
    // Natural outward & gently drooping botanical orientation
    dummy.rotation.set(rand() * 1.9 - 0.95, rand() * 6.28, rand() * 1.8 - 0.9);
    dummy.scale.set(0.028 * s, 0.013 * s, 0.082 * s);
    dummy.updateMatrix();
    canopy.setMatrixAt(count, dummy.matrix);
    // Rich Corona sunlit golden-olive tops vs deep shaded botanical underside!
    const heightGlow = Math.max(0, p.y - 1.95) * 0.055 + padTopBias * 0.052;
    const hue = 0.205 + rand() * 0.072;
    const sat = 0.36 + rand() * 0.28;
    const lum = 0.048 + rand() * 0.075 + heightGlow;
    canopy.setColorAt(count++, new T.Color().setHSL(hue, sat, Math.min(0.32, lum)));
  };

  // Sculpt distinct multi-tiered organic canopy pads anchored directly onto branching limbs & twigs
  // (Leaving graceful architectural negative space so twisting limbs & oculus daylight remain clearly readable!)
  const limbSpecs = [
    // [trunkT, angle, reach, endY, zShift, rStart, padSpread]
    [0.40, 0.25, 1.12, 2.28, 0.18, 0.078, 0.44],
    [0.44, 1.55, 1.24, 2.42, 0.38, 0.074, 0.46],
    [0.48, 2.85, 1.16, 2.36, 0.12, 0.072, 0.42],
    [0.54, 4.15, 1.08, 2.52, -0.04, 0.068, 0.42],
    [0.58, 5.35, 1.18, 2.58, 0.10, 0.066, 0.44],
    [0.64, 0.88, 1.26, 2.74, 0.32, 0.064, 0.48],
    [0.70, 2.20, 1.22, 2.84, 0.26, 0.060, 0.46],
    [0.76, 3.65, 1.12, 2.94, 0.04, 0.056, 0.42],
    [0.82, 4.90, 1.18, 3.04, 0.18, 0.052, 0.44],
    [0.88, 0.45, 0.98, 3.22, 0.28, 0.046, 0.42],
    [0.93, 2.55, 0.94, 3.30, 0.24, 0.042, 0.40],
    [0.97, 4.45, 0.86, 3.38, 0.18, 0.036, 0.38]
  ];

  limbSpecs.forEach(([tBase, ang, reach, endY, zShift, rStart, spread]) => {
    const start = trunk.getPointAt(tBase);
    const end = vec(Math.cos(ang) * reach, endY + (rand() - 0.5) * 0.16, zShift + Math.sin(ang) * reach * 0.88);
    const mid = start.clone().lerp(end, 0.44).add(vec((rand() - 0.5) * 0.16, 0.18 + rand() * 0.10, (rand() - 0.5) * 0.14));
    const fork = branch([start, mid, end], rStart, 0.013, 12, 8);

    // 4 sub-twigs per limb, each carrying a dense organic foliage pad tightly attached to the twig!
    for (let j = 0; j < 4; j++) {
      const p = fork.getPointAt(0.46 + j * 0.17);
      const twigAng = ang + (j - 1.5) * 0.55 + (rand() - 0.5) * 0.25;
      const tip = p.clone().add(vec(
        Math.cos(twigAng) * (0.28 + rand() * 0.24),
        0.14 + rand() * 0.22,
        Math.sin(twigAng) * (0.28 + rand() * 0.24)
      ));
      const twigMid = p.clone().lerp(tip, 0.5).add(vec(0, 0.05, 0));
      const twigCurve = branch([p, twigMid, tip], 0.021, 0.005, 7, 6);

      // Distribute leaves snugly along the outer 65% of each twig in flattened organic cloud pads
      const perPad = 142;
      for (let k = 0; k < perPad; k++) {
        const uTwig = 0.35 + rand() * 0.65;
        const anchor = twigCurve.getPointAt(uTwig);
        const rRad = Math.pow(rand(), 0.62) * spread;
        const theta = rand() * Math.PI * 2;
        const dy = (rand() - 0.42) * spread * 0.46;
        const lp = anchor.clone().add(vec(Math.cos(theta) * rRad, dy, Math.sin(theta) * rRad));
        addLeaf(lp, 0.68 + rand() * 0.72, THREE_CLAMP((dy / (spread * 0.25)) * 0.5 + 0.5, 0, 1));
      }
    }
  });

  // Low mossy fern/groundcover sprigs tucked inside planter rim around stones
  for (let k = 0; k < 260; k++) {
    const a = rand() * 6.28, r = 0.24 + 0.42 * rand();
    addLeaf(vec(Math.cos(a) * r, 0.31 + rand() * 0.11, Math.sin(a) * r), 0.72, 0.22);
  }

  canopy.count = count;
  canopy.castShadow = true;
  canopy.receiveShadow = true;
  tree.add(canopy);

  // Subtle architectural planter uplight grazing the gnarled trunk & lower foliage canopy
  const trunkUplight = new T.PointLight(0xFFD59A, 0.72, 4.8);
  trunkUplight.position.set(-1.55, 0.52, -1.62);
  scene.add(trunkUplight);
  if (room.coveLightList) room.coveLightList.push({ light: trunkUplight, base: 0.72 });
}

function THREE_CLAMP(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}
