import * as THREE from 'three';

// Indexed, tapered leaves. Each frond has its own upward tangent, bend and twist.
// The central rib and the leaflets share the same curve and wind field.
export function datePalm(random) {
  const pos=[], rgb=[], faces=[];
  // Same frond centerlines at a distance. Individual leaflets are resolved
  // in a coverage map when a leaflet is smaller than a screen pixel.
  const strips=[], indices=[], uv=[];

  const tone=new THREE.Color();
  function vertex(x,y,z,k) {
    pos.push(x,y,z);
    rgb.push(tone.r*k,tone.g*k,tone.b*k);
  }
  function link() {
    const a=pos.length/3-4;
    faces.push(a,a+1,a+2,a+2,a+1,a+3);
  }
  for(let n=0;n<32;n++) {
    const age=(n+.5)/32;
    const angle=n*2.399963+.23*random();
    const c=Math.cos(angle),s=Math.sin(angle);
    const length=(1.86+2.06*Math.sin(age*2.2))*(.9+.19*random());
    const pitch=1.43-age*1.26+.19*(random()-.5);
    const bend=.58+age*1.29+.16*random();
    const twist=(random()-.5)*.52;
    const R=length/bend;
    const base=6.84-.46*age;
    const point=(t,across,drop,k)=>{
      const radius=R*(Math.sin(pitch)-Math.sin(pitch-bend*t));
      const y=base+R*(Math.cos(pitch-bend*t)-Math.cos(pitch))+across*t*twist;
      vertex(.42+radius*c-across*s,y-drop,radius*s+across*c,k);
    };
    for(let j=0;j<=8;j++){
      const t=j/8, a=pitch-bend*t;
      const radius=R*(Math.sin(pitch)-Math.sin(a));
      const elevation=base+R*(Math.cos(a)-Math.cos(pitch));
      const first=strips.length/3;
      for(const side of [-1,0,1]){
        const u=side*.65;
        strips.push(.42+radius*c-u*s,elevation+u*t*twist-Math.abs(u)*(.3+.45*age),radius*s+u*c);
        uv.push(side*.5+.5,t);
      }
      if(j)for(const k of [first,first+1])indices.push(k-3,k-2,k,k,k-2,k+1);
    }
    tone.setHex(0x928357);
    for(let j=0;j<=13;j++){
      const t=j/13,w=.046*(1-t)+.006;
      point(t,-w,0,.72);point(t,w,0,.94);
      if(j) link();
    }
    const count=32+Math.floor(length*4);
    for (let j=0;j<count;j++) for(const side of [-1,1]){
      const t=.09+.89*(j+random()*.6)/count;
      const spread=(.1+.48*Math.pow(Math.sin(Math.PI*Math.pow(t,.76)),.67))*(.84+random()*.27);
      const forward=(.045+.09*t)*(.75+random()*.46);
      const sag=spread*(.31+.46*age+.24*random());
      const w=(.0065+.003*random())*(.72+.36*spread);
      tone.setHSL(.183+.064*random()-.036*age,.28+.22*random(),.24+.12*random()+.045*(1-age));
      point(t-w,0,0,.45);point(t+w,0,0,.57);
      point(t+forward*.33-w*.86,side*spread*.56,sag*.09,.88);
      point(t+forward*.33+w*.86,side*spread*.56,sag*.09,1.15);
      link();
      point(t+forward,side*spread,sag,1.32);
      const v=pos.length/3-1;
      faces.push(v-2,v-1,v);
    }
  }
  const crown=new THREE.BufferGeometry();
  crown.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  crown.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  crown.setIndex(faces);
  crown.computeVertexNormals();

  // Diamond-shaped scars left where old leaf bases have detached.
  const bark=new THREE.CylinderGeometry(.18,.265,6.82,16,92,true).translate(0,3.41,0);
  const p=bark.attributes.position, colors=[];
  for(let i=0;i<p.count;i++) {
    const y=p.getY(i),t=y/6.82, row=Math.floor(i/17), col=i%17;
    const tooth=(col+Math.floor(row/2))%2;
    const raised=(row%2)*(.015+tooth*.023);
    const r=Math.hypot(p.getX(i),p.getZ(i))+raised+.085*Math.pow(t,11);
    const a=col*Math.PI/8+.115*row;
    p.setXYZ(i, r*Math.sin(a)+.42*t*t,y+.045*tooth,r*Math.cos(a));
    const k=.53+raised*12+.17*random();
    colors.push(.275*k,.186*k,.104*k);
  }
  bark.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  bark.computeVertexNormals();
  const arch=new THREE.BufferGeometry();
  arch.setAttribute('position',new THREE.Float32BufferAttribute(strips,3));
  arch.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  arch.setIndex(indices);
  arch.computeVertexNormals();
  const stem=new THREE.CylinderGeometry(.215,.275,6.82,10,7,true).translate(0,3.41,0);
  const vert=stem.attributes.position;
  for(let i=0;i<vert.count;i++)vert.setX(i,vert.getX(i)+.42*(vert.getY(i)/6.82)**2);
  stem.computeVertexNormals();
  return {crown,bark,arch,stem};
}

// A low continuous planting bed with a stone edging and irregular tufts of liriope.
export function crescentGarden(group, stone, random) {
  const edge=new THREE.Shape();
  edge.moveTo(13.94,.08);
  edge.lineTo(13.94,.2);edge.lineTo(15.62,.2);
  edge.lineTo(15.62,.08);
  // Leave the southern driveway and both side roads open.
  const start=.41, span=.78;
  for (const from of [start,-start-span]) {
    const kerb=new THREE.Mesh(new THREE.LatheGeometry(edge.getPoints(),48,from,span),stone);
    kerb.position.z=23;
    kerb.receiveShadow=true;
    group.add(kerb);
  }
  const positions=[],colors=[];
  for(let n=0;n<78;n++){
    const a=random()*Math.PI*2;
    const c=Math.cos(a), s=Math.sin(a);
    const h=.26+random()*.46, r=.14+random()*.41;
    const w=.013+random()*.021, x=random()*.22-.11,z=random()*.22-.11;
    const leaf=new THREE.Color().setHSL(.18+random()*.07,.29+random()*.19,.22+random()*.2);
    for(const [t,side] of [[0,-1],[0,1],[.49,1],[0,-1],[.49,1],[.49,-1],[.49,-1],[.49,1],[1,0]]){
      const d=t*t*r;
      positions.push(x+c*d+s*w*side,h*(1.54*t-.72*t*t),z+s*d-c*w*side);
      const k=.07+.6*t;
      colors.push(leaf.r*k,leaf.g*k,leaf.b*k);
    }
  }
  const tuft=new THREE.BufferGeometry();
  tuft.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  tuft.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  tuft.computeVertexNormals();
  const grass=new THREE.InstancedMesh(tuft,new THREE.MeshStandardMaterial({
    side:THREE.DoubleSide,vertexColors:true,roughness:.81
  }),168);
  const obj=new THREE.Object3D();
  for(let i=0;i<grass.count;i++){
    const a=Math.PI/2 + (i%2?1:-1)*(start+span*(i+random())/grass.count);
    const r=14.2+(i%3)*.53+.16*random();
    obj.position.set(r*Math.cos(a),.185,23+r*Math.sin(a));
    obj.rotation.y=random()*6.28;
    obj.scale.setScalar(.7+.43*random()+.18*Math.sin(a*16));
    obj.updateMatrix();
    grass.setMatrixAt(i,obj.matrix);
  }
  grass.castShadow=grass.receiveShadow=true;
  group.add(grass);
}
