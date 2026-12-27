import * as T from 'three';

// A circular light well over the lounge. All dimensions are in metres.
export function buildGarden(room) {
  const { scene, ceilingGroup: roof, mats, ceilH: h } = room;
  const X = -2.16, Z = -0.73, radius = 1.96;
  const vec = (x,y,z) => new T.Vector3(x,y,z);
  const place = (group, geometry, material, x,y,z) => {
    const mesh = new T.Mesh(geometry,material);
    mesh.position.set(x,y,z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const outline = new T.Shape();
  outline.moveTo(-6.6,-9.6); outline.lineTo(8.8,-9.6);
  outline.lineTo(8.8,7.6); outline.lineTo(-6.6,7.6); outline.closePath();
  const hole = new T.Path();
  hole.absarc(X,-Z,radius,0,2*Math.PI,true);
  outline.holes.push(hole);
  const slab = new T.ExtrudeGeometry(outline,{depth:.26,curveSegments:56,bevelEnabled:false});
  slab.rotateX(-Math.PI/2);
  const ceiling = place(roof,slab,mats.plasterWall,0,h,0);
  // Keep the panoramic windows lit from the side.
  ceiling.castShadow = false;
  const ring = (r,y,w,mat) => place(roof,new T.TorusGeometry(r,w,8,112),mat,X,y,Z).rotation.x=Math.PI/2;
  ring(radius,h,.035,mats.brushedBrass);
  ring(radius,h+.25,.042,mats.darkBronze);
  ring(radius,h+1.1,.032,mats.brushedBrass);
  const glass = new T.MeshPhysicalMaterial({color:0xc9e3e4,metalness:.14,roughness:.12,transparent:true,opacity:.19,side:T.DoubleSide,depthWrite:false});
  place(roof,new T.CylinderGeometry(radius,radius,.85,96,1,true),glass,X,h+.67,Z).castShadow=false;
  for(let i=0;i<18;i++){
    const a=i*Math.PI/9;
    place(roof,new T.BoxGeometry(.021,.88,.021),mats.darkBronze,X+radius*Math.cos(a),h+.68,Z+radius*Math.sin(a));
  }
  for(let i=-6;i<=6;i++){
    const x=i*.285, span=2*Math.sqrt(radius*radius-x*x);
    place(roof,new T.BoxGeometry(.052,.12,span),mats.flutedOak,X+x,h+1.25,Z);
  }
  const tree = new T.Group();
  tree.position.set(-1.85,0,-1.92);
  scene.add(tree);
  const stone = mats.travertine;
  const profile=[[.01,0],[.71,0],[.79,.08],[.82,.28],[.80,.34],[.75,.36],[.68,.36],[.66,.31],[.65,.23],[.01,.23]];
  place(tree,new T.LatheGeometry(profile.map(v=>new T.Vector2(...v)),80),stone,0,0,0);
  const soil = new T.MeshStandardMaterial({color:0x30251a,roughness:1});
  place(tree,new T.CylinderGeometry(.68,.66,.06,64),soil,0,.275,0);
  room._addShadowDecal(-1.85,-1.92,2.14,2.14);
  room.colliders.push({minX:-2.56,maxX:-1.14,minZ:-2.61,maxZ:-1.22});
  let seed=883;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const barkCanvas=document.createElement('canvas');
  barkCanvas.width=512; barkCanvas.height=512;
  const ctx=barkCanvas.getContext('2d');
  ctx.fillStyle='#725240';ctx.fillRect(0,0,512,512);
  for(let i=0;i<3500;i++){
    const x=rand()*512,y=rand()*512;
    ctx.strokeStyle=rand()<.48?'rgba(38,22,12,.43)':'rgba(199,167,129,.34)';
    ctx.lineWidth=.45+rand()*3;
    ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+12,y+rand()*7,x+rand()*68,y+rand()*4);ctx.stroke();
  }
  const barkMap=new T.CanvasTexture(barkCanvas);
  barkMap.colorSpace=T.SRGBColorSpace;
  barkMap.wrapS=barkMap.wrapT=T.RepeatWrapping;
  barkMap.repeat.set(3,1);barkMap.anisotropy=4;
  const bark=new T.MeshStandardMaterial({color:0xe3d8cc,roughness:.97,map:barkMap,bumpMap:barkMap,bumpScale:.035});
  function branch(points,r0,r1){
    const path=new T.CatmullRomCurve3(points);
    const g=new T.TubeGeometry(path,14,1,10,false);
    const pos=g.attributes.position,normal=g.attributes.normal;
    const p=new T.Vector3(),n=new T.Vector3();
    for(let k=0;k<=14;k++){
      const t=k/14; path.getPointAt(t,p);
      for(let j=0;j<=10;j++){
        const index=k*11+j;
        n.fromBufferAttribute(normal,index);
        const r=T.MathUtils.lerp(r0,r1,t)*(1+.09*Math.sin(j*3.14159+k*.3)+.06*Math.cos(j*2.513));
        pos.setXYZ(index,p.x+r*n.x,p.y+r*n.y,p.z+r*n.z);
      }
    }
    g.computeVertexNormals();place(tree,g,bark,0,0,0);
    return path;
  }
  const trunk=branch([vec(0,.27,0),vec(.12,.68,.04),vec(-.1,1.37,.07),vec(-.03,1.86,.09),vec(.32,2.32,.13),vec(.1,3.21,.25)],.228,.056);
  for(let k=0;k<9;k++){
    const a=k*2.4;
    branch([vec(0,.74,0),vec(.24*Math.cos(a),.38,.24*Math.sin(a)),vec(.58*Math.cos(a),.29,.58*Math.sin(a))],.079,.012);
  }
  const dummy=new T.Object3D();
  // A curved midrib and folded edges catch the roof light from either side.
  const blade=new T.PlaneGeometry(2,2,4,4);
  const vertices=blade.attributes.position, tint=[];
  for(let i=0;i<vertices.count;i++){
    const u=vertices.getX(i), v=vertices.getY(i);
    const breadth=.015+Math.pow(1-v*v,.78)*(1-.19*v);
    vertices.setXYZ(i,u*breadth,.55-.96*v*v-.76*Math.abs(u)*breadth,v);
    const light=(1+.33*v)*(u===0?1.18:u<0?.74:.91);
    tint.push(light,light,.84*light);
  }
  blade.computeVertexNormals();
  blade.setAttribute('color',new T.Float32BufferAttribute(tint,3));
  const foliage=new T.MeshStandardMaterial({roughness:.66,vertexColors:true,side:T.DoubleSide});
  const canopy=new T.InstancedMesh(blade,foliage,6900);
  let count=0;
  const leaf=(p,s)=>{
    dummy.position.copy(p);dummy.rotation.set(rand()*2.8-1.4,rand()*6.28,rand()*2.8-1.4);
    dummy.scale.set(.026*s,.012*s,.078*s);dummy.updateMatrix();
    canopy.setMatrixAt(count,dummy.matrix);
    canopy.setColorAt(count++,new T.Color().setHSL(.207+rand()*.085,.37+rand()*.34,.037+rand()*.095+Math.max(0,p.y-2)*.061));
  };
  for(let i=0;i<13;i++){
    const a=i*2.4, b=trunk.getPointAt(.36+.046*i);
    const length=1.12+rand()*.45;
    const end=vec(length*Math.cos(a),2.38+.069*i+rand()*.22,.33+.87*Math.sin(a));
    const fork=branch([b,b.clone().lerp(end,.35).add(vec(.13,.21,0)),end],.078-.002*i,.014);
    for(let j=0;j<4;j++){
      const p=fork.getPointAt(.52+j*.13);
      const tip=p.clone().add(vec(rand()*.66-.33,.23+rand()*.29,rand()*.55-.21));
      branch([p,p.clone().lerp(tip,.53).add(vec(.08,0,0)),tip],.024,.006);
      for(let k=0;k<126;k++)leaf(tip.clone().add(vec((rand()-.5)*.89,(rand()-.5)*.48,(rand()-.5)*.84)),.68+rand()*.72);
    }
  }
  for(let k=0;k<300;k++){
    const a=rand()*6.28,r=.26+.34*rand();
    leaf(vec(Math.cos(a)*r,.32+rand()*.13,Math.sin(a)*r),.75);
  }
  canopy.count=count; canopy.castShadow=canopy.receiveShadow=true;tree.add(canopy);
}
