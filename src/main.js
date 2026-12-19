import * as THREE from 'three';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';
import { FontLoader } from '../vendor/FontLoader.js';
import { TextGeometry } from '../vendor/TextGeometry.js';
import { paperTexture, paperRelief, waxRelief, satinTexture, stoneTexture, letterTexture, glowTexture } from './textures.js';
import { Music, RecordedTrack } from './audio.js';
import { loadLetter } from './content.js?v=adams1';
import { RibbonCloth,worldVertices,worldBounds,resolveCollision } from './physics.js';

const $ = id => document.getElementById(id);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const music = new Music();
const couple=new RecordedTrack(()=>decryptMedia('./assets/couple.bin','mikaela-couple/v1'));
let FAMILY_MESSAGE='',FAMILY_SIGNATURE='',secondLetter=null,thirdLetter=null,readingSize=20,readingBase=20;
const state = { phase: 'loading', step: 1, drag: false, angleX: 0, angleY: 0, moved: false, progress: 0, frames: 0 };
let renderer, scene, camera, envelope, flap, seal, ribbons, letter, letterHinge, pedestal, petals, particles, timeline, arrival, raf, numbers,holder;
let mobile = innerWidth <= 760;
const look = new THREE.Vector3(0, .15, 0);
const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
const startPointer = { x: 0, y: 0, ax: 0, ay: 0 };
const materialCache = [];
const view = { x: 0, y: 1.25, z: 11.2, lookX: 0, lookY: .15, lookZ: 0 };
const motion = { turn: 0, opening: 0, ribbonRelease: 0, letterBend: .025 };
const letterPanels = [];
const setupPositions = {};

function fillMessage(container,message){
  container.replaceChildren();
  for(const paragraph of message.split(/\n\s*\n/)){if(!paragraph.trim())continue;const p=document.createElement('p');p.textContent=paragraph.trim();container.appendChild(p);}
}
function setReadingSize(size){
  readingSize=THREE.MathUtils.clamp(size,16,28);$('letter-ui').style.setProperty('--reading-font-size',readingSize+'px');
  $('text-size').textContent=Math.round(readingSize/readingBase*100)+' %';$('text-smaller').disabled=readingSize<=16;$('text-larger').disabled=readingSize>=28;
}
function selectLetter(tab){
  for(const option of $('reading-tabs').querySelectorAll('[role="tab"]')){
    const selected=option===tab;
    option.setAttribute('aria-selected',String(selected));
    option.tabIndex=selected?0:-1;
    $(option.getAttribute('aria-controls')).hidden=!selected;
  }
  const showsMemories=tab.id==='memories-tab';
  if(!showsMemories)$('memories-video').pause();
  $('font-options').classList.toggle('font-options-muted',showsMemories);
  $('reading-scroll').scrollTop=0;
}
function showReading(){
  const hasMessage=!!FAMILY_MESSAGE.trim();$('letter-ui').classList.toggle('has-message',hasMessage);
  $('reading-scroll').hidden=!hasMessage;$('reading-toolbar').hidden=!hasMessage;
  if(hasMessage){
    fillMessage($('reading-body'),FAMILY_MESSAGE);$('reading-signature').textContent=FAMILY_SIGNATURE;
    $('reading-tabs').hidden=false;
    $('second-letter-jump').hidden=!secondLetter;
    if(secondLetter){
      const title=`La lettre de ${secondLetter.author}`;
      $('second-letter-title').textContent=title;
      $('second-letter-jump').textContent=secondLetter.author;
      fillMessage($('second-letter-body'),secondLetter.message);
      $('second-letter-signature').textContent=secondLetter.author;
    }
    $('third-letter-tab').hidden=!thirdLetter;
    if(thirdLetter){
      $('third-letter-title').textContent=`La lettre de ${thirdLetter.author}`;
      $('third-letter-tab').textContent=thirdLetter.author;
      fillMessage($('third-letter-body'),thirdLetter.message);
      $('third-letter-signature').textContent=thirdLetter.author;
    }
    readingBase=innerWidth<=760?18:20;setReadingSize(readingBase);selectLetter($('first-letter-tab'));
    letter.visible=false;$('reader-title').focus({preventScroll:true});
  }else $('replay').focus({preventScroll:true});
}
const orbit={x:0,y:0};
const support={x:0,z:0,y:0,radius:2.08,floor:-2.62,holderY:0,holderX:0,holderZ:0,holderHalfWidth:1.98,holderHalfDepth:.16,lipY:0};
const bodyBox=new THREE.Box3(new THREE.Vector3(-1.93,-1.26,-.096),new THREE.Vector3(1.93,1.26,.078));
const orbitFocus=new THREE.Vector3(),orbitLook=new THREE.Vector3(),orbitQ=new THREE.Quaternion(),orbitEuler=new THREE.Euler();
let previousFrame=0,openingStage='sealed';
const collisionPoint=new THREE.Vector3(),collisionScratch=new THREE.Vector3(),collisionInverse=new THREE.Matrix4();

function supportEnvelope(){
  envelope.updateMatrix();const matrix=new THREE.Matrix4().compose(new THREE.Vector3(),envelope.quaternion,envelope.scale);let bottom=Infinity;
  for(const x of[bodyBox.min.x,bodyBox.max.x])for(const z of[bodyBox.min.z,bodyBox.max.z])bottom=Math.min(bottom,new THREE.Vector3(x,bodyBox.min.y,z).applyMatrix4(matrix).y);
  envelope.position.y=support.holderY-bottom+.003;
  envelope.updateWorldMatrix(true,true);
}
function collideRibbon(r){
  r.updateWorldMatrix(true,false);collisionInverse.copy(r.matrixWorld).invert();const a=r.geometry.attributes.position;
  for(let i=0;i<a.count;i++){
    collisionPoint.fromBufferAttribute(a,i).applyMatrix4(r.matrixWorld);
    if(resolveCollision(collisionPoint,support,.004,collisionScratch)){collisionPoint.applyMatrix4(collisionInverse);a.setXYZ(i,collisionPoint.x,collisionPoint.y,collisionPoint.z);}
  }
  a.needsUpdate=true;r.geometry.computeVertexNormals();r.geometry.computeTangents();
}
function initializeRibbonContact(){
  for(const r of ribbons.children){
    r.geometry.attributes.position.array.set(r.userData.authored);collideRibbon(r);
    r.userData.original=Float32Array.from(r.geometry.attributes.position.array);
  }
}
function readingX(){
  const depth=(mobile?9.2:8.4)+support.radius+1;
  const halfWidth=Math.tan(THREE.MathUtils.degToRad(camera.fov*.5))*depth*camera.aspect;
  return Math.min(support.x-support.radius,envelope.position.x-1.95*envelope.scale.x)-halfWidth-.6;
}

function photographicShadows(){
  const chunk=THREE.ShaderChunk.shadowmap_pars_fragment;
  const start=chunk.indexOf('#if defined( SHADOWMAP_TYPE_PCF )');
  const end=chunk.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )',start);
  const count=mobile?12:24,search=mobile?6:8;
  const filter=`#if defined( SHADOWMAP_TYPE_PCF )
    vec2 texel = 1.0 / shadowMapSize;
    float blockerSum = 0.0; float blockers = 0.0;
    float compareDepth = shadowCoord.z - 0.00012;
    for(int i=0;i<${search};i++){
      float fi=float(i)+0.5;float a=fi*2.39996323;
      vec2 o=vec2(cos(a),sin(a))*sqrt(fi/${search}.0)*0.012;
      float d=unpackRGBAToDepth(texture2D(shadowMap,shadowCoord.xy+o));
      if(d<compareDepth){blockerSum+=d;blockers+=1.0;}
    }
    float radius=1.25;
    if(blockers>0.0){float meanDepth=blockerSum/blockers;radius=clamp((compareDepth-meanDepth)/max(meanDepth,0.01)*0.075*shadowMapSize.x,1.25,30.0);}
    shadow=0.0;
    for(int i=0;i<${count};i++){
      float fi=float(i)+0.5;float a=fi*2.39996323;
      vec2 o=vec2(cos(a),sin(a))*sqrt(fi/${count}.0)*radius*texel;
      shadow+=texture2DCompare(shadowMap,shadowCoord.xy+o,compareDepth);
    }
    shadow/=${count}.0;
  `;
  THREE.ShaderChunk.shadowmap_pars_fragment=chunk.slice(0,start)+filter+chunk.slice(end);
}

function chapter(step) {
  state.step = step;
  $('chapter-number').textContent = String(step).padStart(2, '0');
  $('chapter-name').textContent = ['L’arrivée', 'La découverte', 'L’ouverture', 'La lettre'][step - 1];
  document.querySelectorAll('[data-step]').forEach((e, i) => e.classList.toggle('active', i < step));
}
function mesh(geometry, material, parent, position) {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = true; m.receiveShadow = true;
  if (position) m.position.set(...position);
  parent.add(m); return m;
}
function shape(points, depth, material, parent, z = 0,hingeFold=false) {
  // Subdivided cotton sheet: slight tension/bulge between its fold lines.
  const positions=[],uvs=[],indices=[],n=hingeFold?(mobile?24:40):(mobile?14:22);
  const fold=y=>hingeFold?.12*(1-Math.exp(-Math.max(0,-y)*32)):0;
  const [a,b,c]=points,positive=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])>0;
  for(let side=0;side<2;side++){
    const rows=[];
    for(let i=0;i<=n;i++){rows[i]=[];for(let j=0;j<=n-i;j++){
      const u=i/n,v=j/n,w=1-u-v,x=a[0]*w+b[0]*u+c[0]*v,y=a[1]*w+b[1]*u+c[1]*v;
      const tension=27*u*v*w,curve=tension*(.021+.006*Math.sin(x*3+y*2));
      rows[i][j]=positions.length/3;positions.push(x,y,fold(y)+curve+(side?depth:0));uvs.push((x+2)/4,(y+1.3)/2.6);
    }}
    const tri=(i,j,k)=>(side===1)===positive?indices.push(i,j,k):indices.push(k,j,i);
    for(let i=0;i<n;i++)for(let j=0;j<n-i;j++){tri(rows[i][j],rows[i+1][j],rows[i][j+1]);if(j<n-i-1)tri(rows[i+1][j],rows[i+1][j+1],rows[i][j+1]);}
  }
  // The paper's cut edge is an actual narrow side wall.
  for(let e=0;e<3;e++)for(let step=0;step<n;step++){
    const p=points[e],q=points[(e+1)%3],u=step/n,v=(step+1)/n,x=p[0]+(q[0]-p[0])*u,y=p[1]+(q[1]-p[1])*u,xx=p[0]+(q[0]-p[0])*v,yy=p[1]+(q[1]-p[1])*v,i=positions.length/3;
    positions.push(x,y,fold(y),xx,yy,fold(yy),x,y,fold(y)+depth,xx,yy,fold(yy)+depth);uvs.push(u,0,v,0,u,1,v,1);indices.push(i,i+1,i+2,i+1,i+3,i+2);
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geo.setIndex(indices);geo.computeVertexNormals();
  return mesh(geo, material, parent, [0,0,z]);
}
function goldLine(points,parent,radius=.006,material,smooth=false){
  const vectors=points.map(p=>new THREE.Vector3(...p));
  const curve=smooth?new THREE.CatmullRomCurve3(vectors):new THREE.CurvePath();
  if(!smooth)for(let i=1;i<vectors.length;i++)curve.add(new THREE.LineCurve3(vectors[i-1],vectors[i]));
  return mesh(new THREE.TubeGeometry(curve,points.length>20?points.length*2:Math.max(20,points.length*8),radius,5,false),material,parent);
}
function createRibbon(points,width,material,parent,tail=false,loop=false){
  const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
  const segments=112, positions=[],uvs=[],indices=[];
  for(let i=0;i<=segments;i++){
    const t=i/segments,p=curve.getPoint(t),tangent=curve.getTangent(t);
    const cross=loop?new THREE.Vector3(0,1,0).addScaledVector(tangent,-tangent.y).normalize():new THREE.Vector3(-tangent.y,tangent.x,0).normalize();
    if(cross.length()<.1)cross.set(1,0,0);
    cross.applyAxisAngle(tangent,loop?Math.sin(t*Math.PI*2)*.55:Math.sin(t*5)*.15);
    const taper=tail&&t>.92?1-(t-.92)*2:1;
    for(let j=0;j<=8;j++){
      const u=j/8-.5,point=p.clone().addScaledVector(cross,u*width*taper*(loop?.72+.5*Math.sin(t*Math.PI):1));
      point.z+=Math.cos(u*Math.PI)*.002+Math.sin(u*19)*.012*Math.exp(-t*9)+Math.sin(t*18)*.002;
      positions.push(point.x,point.y,point.z);uvs.push(j/8,t*3);
      if(i<segments&&j<8){const a=i*9+j,b=a+9;indices.push(a,b,a+1,b,b+1,a+1);}
    }
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeTangents();
  const m=mesh(geometry,material,parent);m.userData.original=Float32Array.from(positions);return m;
}
function buildEnvelope(paper,gold,satin,font){
  envelope=new THREE.Group();scene.add(envelope);
  // A hollow paper pocket: separate back, side folds, bottom fold, and hinged lid.
  mesh(new THREE.BoxGeometry(3.86,2.52,.022,24,16,1),paper,envelope,[0,0,-.085]);
  const lining=new THREE.MeshStandardMaterial({color:'#d5b5a6',roughness:.95,side:THREE.DoubleSide,map:paper.map});
  mesh(new THREE.PlaneGeometry(3.79,2.46),lining,envelope,[0,0,-.076]);
  shape([[-1.93,-1.26],[-1.93,1.26],[.05,-.12]],.012,paper,envelope,.006);
  shape([[1.93,1.26],[1.93,-1.26],[-.05,-.12]],.012,paper,envelope,.009);
  shape([[-1.93,-1.26],[1.93,-1.26],[0,.18]],.012,paper,envelope,.035);
  goldLine([[-1.91,-1.24,.069],[0,.185,.069],[1.91,-1.24,.069]],envelope,.0055,gold);
  goldLine([[-1.93,1.25,-.04],[-1.93,-1.25,-.04],[1.93,-1.25,-.04],[1.93,1.25,-.04]],envelope,.008,gold);
  // The hinge is on the back sheet. A rounded crease wraps the lid over the pocket.
  flap=new THREE.Group();flap.position.set(0,1.26,-.075);envelope.add(flap);
  shape([[-1.93,0],[0,-1.57],[1.93,0]],.012,paper,flap,0,true);
  const foil=[];for(const [a,b]of[[[-1.91,-.015],[0,-1.55]],[[0,-1.55],[1.91,-.015]]])for(let i=0;i<=40;i++){const t=i/40,y=a[1]+(b[1]-a[1])*t;foil.push([a[0]+(b[0]-a[0])*t,y,.12*(1-Math.exp(-Math.max(0,-y)*32))+.015]);}goldLine(foil,flap,.0035,gold);
  // Fine engraved rule on the visible lid, offset from its foil edge.
  ribbons=new THREE.Group();envelope.add(ribbons);
  const ribbonParts=[
    [[[-.15,1.31,-.12],[-.15,1.31,.04],[-.15,1.22,.13],[-.12,.6,.13],[-.1,-.2,.14],[-.1,-1.18,.14],[-.1,-1.245,.42],[-.1,-1.25,.72]],.24,false],
    [[[-.04,-.16,.24],[-.47,.13,.46],[-.97,.05,.39],[-1.01,-.09,.22],[-.56,-.19,.15],[-.03,-.18,.22]],.29,false],
    [[[.04,-.17,.24],[.46,.21,.43],[.94,.15,.36],[1.01,-.01,.22],[.57,-.16,.16],[.03,-.19,.21]],.28,false],
    [[[-.09,-.19,.19],[-.28,-.59,.22],[-.5,-1.1,.18],[-.59,-1.245,.43],[-.68,-1.25,.73]],.26,true],
    [[[.08,-.19,.19],[.3,-.5,.23],[.48,-1.12,.16],[.65,-1.245,.4],[.77,-1.25,.78]],.25,true]
  ];
  ribbonParts.forEach(([points,width,tail],i)=>{
    const r=createRibbon(points,width,satin,ribbons,tail,i===1||i===2),side=i===1||i===3?-1:1;r.userData.side=side;r.userData.index=i;r.userData.release=0;
    r.userData.authored=Float32Array.from(r.userData.original);
    // Traction opens the loop into a free satin strip; its width is preserved.
    const path=i===0?[[-.18,1.29,.15],[-.4,.55,.3],[-.7,-.4,.42],[-1,-1.25,.3]]:i<3?[[side*.04,-.18,.25],[side*.7,.16,.47],[side*1.4,-.25,.43],[side*1.8,-.64,.3]]:[[side*.08,-.18,.25],[side*.6,-.6,.4],[side*1,-1.22,.43],[side*1.25,-1.56,.5]];
    const temporary=new THREE.Group(),unfolded=createRibbon(path,width,satin,temporary,tail);
    r.userData.unfolded=Float32Array.from(unfolded.geometry.attributes.position.array);unfolded.geometry.dispose();
  });
  seal=new THREE.Group();seal.position.set(0,-.18,.29);envelope.add(seal);
  const wax=new THREE.MeshPhysicalMaterial({color:'#682632',roughness:.3,metalness:0,clearcoat:.18,clearcoatRoughness:.38,bumpMap:waxRelief(),bumpScale:.0025});
  const stamp=document.createElement('canvas');stamp.width=stamp.height=512;const stampCtx=stamp.getContext('2d');stampCtx.scale(2,2);stampCtx.fillStyle='#000';stampCtx.fillRect(0,0,256,256);stampCtx.filter='blur(.7px)';stampCtx.fillStyle='#fff';stampCtx.font='italic 500 161px Cormorant';stampCtx.textAlign='center';stampCtx.fillText('M',123,177);stampCtx.strokeStyle='#fff';stampCtx.lineWidth=1.4;stampCtx.beginPath();stampCtx.arc(128,128,99,0,Math.PI*2);stampCtx.stroke();const stampPixels=stampCtx.getImageData(0,0,512,512).data;
  const polar=[],uv=[],ix=[],rings=mobile?48:72,sectors=mobile?128:176;
  const sampleStamp=(x,y)=>{const u=Math.max(0,Math.min(510,x/.68*512+256)),v=Math.max(0,Math.min(510,256-y/.68*512)),a=Math.floor(u),b=Math.floor(v),tx=u-a,ty=v-b;return((stampPixels[(b*512+a)*4]*(1-tx)+stampPixels[(b*512+a+1)*4]*tx)*(1-ty)+(stampPixels[((b+1)*512+a)*4]*(1-tx)+stampPixels[((b+1)*512+a+1)*4]*tx)*ty)/255;};
  for(let r=0;r<=rings;r++)for(let j=0;j<=sectors;j++){
    const t=r/rings,a=j/sectors*Math.PI*2,edge=1+.035*Math.sin(a*3+.4)+.028*Math.sin(a*7)+.012*Math.sin(a*13);
    const x=Math.cos(a)*t*.337*edge,y=Math.sin(a)*t*.32*edge;
    const imprint=sampleStamp(x,y);
    const lip=.026*Math.exp(-Math.pow((t-.84)/.095,2));const z=.036+lip-.027*Math.pow(t,8)+.0015*Math.sin(a*5+t*14)*t-.006*imprint;
    polar.push(x,y,z);uv.push(x/.68+.5,y/.68+.5);
    if(r<rings&&j<sectors){const k=r*(sectors+1)+j,b=k+sectors+1;ix.push(k,b,k+1,b,b+1,k+1);}
  }
  const waxGeometry=new THREE.BufferGeometry();waxGeometry.setAttribute('position',new THREE.Float32BufferAttribute(polar,3));waxGeometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));waxGeometry.setIndex(ix);waxGeometry.computeVertexNormals();const waxDisc=mesh(waxGeometry,wax,seal);waxDisc.userData.isSeal=true;
  const backWax=mesh(new THREE.CylinderGeometry(.3,.3,.025,80),wax,seal,[0,0,.002]);backWax.rotation.x=Math.PI/2;backWax.userData.isSeal=true;
  const hit=mesh(new THREE.SphereGeometry(.39,16,12),new THREE.MeshBasicMaterial({visible:false}),seal,[0,0,0]);hit.userData.isSeal=true;
}
function buildLetter(paper){
  letter=new THREE.Group();scene.add(letter);letter.visible=false;
  const back=paper.clone();back.color.set('#f5e9d6');
  for(const panel of ['upper','lower']){
    const ink=[FAMILY_MESSAGE,FAMILY_SIGNATURE].filter(Boolean).join('\n\n');
    const material=new THREE.MeshStandardMaterial({color:'#fffaf0',map:letterTexture(panel,ink,paper.map.image),normalMap:paper.normalMap,normalScale:new THREE.Vector2(.38,.38),roughnessMap:paper.roughnessMap,roughness:.83});
    const g=new THREE.PlaneGeometry(2.72,1.88,32,22);
    const pos=g.attributes.position;for(let i=0;i<pos.count;i++){const x=pos.getX(i),y=pos.getY(i);pos.setZ(i,.014*x*x+.007*Math.sin(x*2)*Math.sin(y));}g.computeVertexNormals();
    // A small thickness is a second back surface and real side walls.
    const group=new THREE.Group();letter.add(group);
    const surface=mesh(g,material,group,[0,panel==='upper'?.94:-.94,.01]);
    const backing=mesh(new THREE.BoxGeometry(2.72,1.88,.016),back,group,[0,panel==='upper'?.94:-.94,-.006]);
    surface.userData.base=Float32Array.from(g.attributes.position.array);letterPanels.push(surface);
    if(panel==='upper')letterHinge=group;
    backing.castShadow=true;
  }
  letterHinge.rotation.x=Math.PI;letterHinge.position.z=.032;
}
function buildStage(stone,gold){
  pedestal=new THREE.Group();scene.add(pedestal);
  const mat=new THREE.MeshStandardMaterial({color:'#eee7dc',map:stone,bumpMap:stone,bumpScale:.026,roughness:.8});
  mesh(new THREE.CylinderGeometry(2.03,2.03,1.45,128,1),mat,pedestal,[0,0,0]);
  // Lathed fine stone flutes catch the grazing light without heavy subdivision.
  const flutes=new THREE.InstancedMesh(new THREE.CylinderGeometry(.022,.022,1.35,5),mat,140);const dummy=new THREE.Object3D();
  for(let i=0;i<140;i++){const a=i/140*Math.PI*2;dummy.position.set(Math.cos(a)*2.018,0,Math.sin(a)*2.018);dummy.updateMatrix();flutes.setMatrixAt(i,dummy.matrix);}flutes.castShadow=true;flutes.receiveShadow=true;pedestal.add(flutes);
  mesh(new THREE.CylinderGeometry(2.08,2.08,.085,128),mat,pedestal,[0,.76,0]);
  mesh(new THREE.CylinderGeometry(2.065,2.065,.017,128),gold,pedestal,[0,.713,0]);
  holder=new THREE.Group();pedestal.add(holder);
  const brass=gold.clone();brass.roughness=.46;
  mesh(new THREE.BoxGeometry(3.94,.035,.28),brass,holder,[0,.82,0]);
  mesh(new THREE.BoxGeometry(3.94,.04,.018),brass,holder,[0,.85,-.145]);
  mesh(new THREE.BoxGeometry(3.94,.04,.018),brass,holder,[0,.85,.145]);
  // A restrained still life, with a few individual silk rose petals on the stone.
  petals=new THREE.Group();pedestal.add(petals);
  const petalMaterial=new THREE.MeshPhysicalMaterial({color:'#b98186',roughness:.64,side:THREE.DoubleSide,sheen:.65,sheenColor:new THREE.Color('#ecc2be')});
  [[1.2,.82,.62,.2],[1.52,.83,.25,1.5],[-1.35,.82,.73,-.7],[-1.5,.81,1.04,.8],[1.21,.82,1.15,2.4]].forEach(([x,y,z,r],i)=>{
    const g=new THREE.SphereGeometry(.18,20,12,0,Math.PI*1.6,0,Math.PI*.48);g.scale(1,.19,1.4);
    const p=mesh(g,petalMaterial,petals,[x,y,z]);p.rotation.set(.1,r,-.15+i*.08);
  });
  // Continuous studio cyclorama: floor, quarter-circle sweep, then vertical wall.
  const cross=[[20,-2.62],[-3,-2.62]];
  for(let i=1;i<=40;i++){const a=i/40*Math.PI/2;cross.push([-3-5*Math.sin(a),-2.62+5*(1-Math.cos(a))]);}
  cross.push([-8,35]);const vertices=[],indices=[];
  cross.forEach(([z,y],i)=>{vertices.push(-60,y,z,60,y,z);if(i<cross.length-1){const a=i*2,b=a+2;indices.push(a,a+1,b,b,a+1,b+1);}});
  const sweep=new THREE.BufferGeometry();sweep.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));sweep.setIndex(indices);sweep.computeVertexNormals();
  mesh(sweep,new THREE.MeshStandardMaterial({color:'#e9ddd0',roughness:.94}),scene);
}
function buildParticles(){
  const count=mobile?38:80,positions=new Float32Array(count*3),sizes=[];
  for(let i=0;i<count;i++){positions[i*3]=(Math.random()-.3)*11;positions[i*3+1]=Math.random()*7-2;positions[i*3+2]=Math.random()*6-2;sizes.push(Math.random());}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
  particles=new THREE.Points(geometry,new THREE.PointsMaterial({color:'#fff0cb',size:mobile?.035:.044,map:glowTexture(),transparent:true,opacity:.65,depthWrite:false,blending:THREE.AdditiveBlending,sizeAttenuation:true}));scene.add(particles);particles.userData.original=Float32Array.from(positions);
}
function lights(){
  scene.add(new THREE.HemisphereLight('#fff7ed','#9d8071',.38));
  const key=new THREE.DirectionalLight('#fff4e5',3.1);key.position.set(-4.5,5.5,4);key.castShadow=true;key.shadow.mapSize.set(mobile?1024:2048,mobile?1024:2048);key.shadow.camera.left=-5;key.shadow.camera.right=6;key.shadow.camera.top=5;key.shadow.camera.bottom=-4;key.shadow.camera.near=.5;key.shadow.camera.far=20;key.shadow.normalBias=.004;key.shadow.bias=-.00008;scene.add(key);
  const fill=new THREE.DirectionalLight('#e6e9ff',.32);fill.position.set(6,1,5);scene.add(fill);
  const rim=new THREE.DirectionalLight('#ffe2ba',1.15);rim.position.set(4,5,-3);scene.add(rim);
  // Photographic IBL: dark studio with large rectangular softboxes.
  const studio=new THREE.Scene();studio.background=new THREE.Color('#161311');
  const box=new THREE.Mesh(new THREE.BoxGeometry(30,24,30),new THREE.MeshBasicMaterial({color:'#26201b',side:THREE.BackSide}));studio.add(box);
  const card=(w,h,p,target,intensity,color)=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:new THREE.Color(color).multiplyScalar(intensity),side:THREE.DoubleSide}));m.position.set(...p);m.lookAt(...target);studio.add(m);};
  card(5,8,[-5,5,5],[0,0,0],5,'#fff1df');card(2,7,[6,3,2],[0,0,0],2.5,'#fff8ee');card(7,3,[0,8,-2],[0,0,0],3,'#ffe1bc');
  const pmrem=new THREE.PMREMGenerator(renderer),target=pmrem.fromScene(studio,.04);scene.environment=target.texture;scene.environmentIntensity=.75;studio.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});pmrem.dispose();materialCache.push(target);
}
function layout(reset=false){
  mobile=innerWidth<=760;renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,mobile?1.5:1.8));camera.aspect=innerWidth/innerHeight;camera.fov=mobile?36:34;camera.updateProjectionMatrix();
  if(state.phase==='opening')return;
  if(state.phase==='letter'){
    const x=readingX();view.x=x;view.y=.8;view.z=mobile?9.2:8.4;view.lookX=x;view.lookY=.25;view.lookZ=1;
    letter.position.set(x,.25,1.5);letter.scale.setScalar(.66);letter.rotation.set(-.05,0,0);
    return;
  }
  setupPositions.x=mobile?.06:2.05;setupPositions.scale=mobile?Math.min(.58,Math.max(.35,(innerWidth/innerHeight)*1.18)):1;
  envelope.position.set(setupPositions.x,0,.25);envelope.scale.setScalar(setupPositions.scale);envelope.rotation.set(-.06,0,0);
  const stageScale=mobile?setupPositions.scale*1.035:1;
  pedestal.scale.setScalar(stageScale);pedestal.position.set(mobile?.12:2.12,support.floor+.725*stageScale,0);
  support.x=pedestal.position.x;support.z=pedestal.position.z;support.radius=2.08*stageScale;support.y=pedestal.position.y+.8025*stageScale;
  support.holderY=pedestal.position.y+.8375*stageScale;support.lipY=pedestal.position.y+.87*stageScale;support.holderX=envelope.position.x;
  support.holderZ=envelope.position.z+(-1.26*Math.sin(-.06)-.009*Math.cos(-.06))*setupPositions.scale;
  support.holderHalfWidth=1.98*stageScale;support.holderHalfDepth=.16*stageScale;
  holder.position.set((support.holderX-support.x)/stageScale,0,(support.holderZ-support.z)/stageScale);
  supportEnvelope();support.paperMatrix=envelope.matrixWorld.clone();support.paperInverse=support.paperMatrix.clone().invert();setupPositions.y=envelope.position.y;initializeRibbonContact();
  if(numbers){numbers.visible=!mobile;}
  view.x=0;view.y=mobile?1.0:1.25;view.z=mobile?10.8:11.2;view.lookX=0;view.lookY=.15;view.lookZ=0;
  if(reset){state.angleX=0;state.angleY=.12;orbit.x=0;orbit.y=.12;}
}
function setCamera(){
  camera.position.set(view.x,view.y,view.z);look.set(view.lookX,view.lookY,view.lookZ);
  if(orbit.x||orbit.y){envelope.getWorldPosition(orbitFocus);orbitQ.setFromEuler(orbitEuler.set(orbit.x,orbit.y,0));camera.position.sub(orbitFocus).applyQuaternion(orbitQ).add(orbitFocus);orbitLook.copy(look).sub(orbitFocus).applyQuaternion(orbitQ).add(orbitFocus);camera.lookAt(orbitLook);}else camera.lookAt(look);
}
function animate(time){
  raf=requestAnimationFrame(animate);
  if(document.hidden)return;
  state.frames++;
  const t=time*.001,dt=previousFrame?Math.min((time-previousFrame)/1000,.04):1/60;previousFrame=time;
  if(state.phase==='ready'||state.phase==='arrival'){
    orbit.y=THREE.MathUtils.damp(orbit.y,state.angleY,5,dt);orbit.x=THREE.MathUtils.damp(orbit.x,state.angleX,5,dt);
  }
  if(!reducedMotion){
    const a=particles.geometry.attributes.position,base=particles.userData.original;
    for(let i=0;i<a.count;i++){a.setX(i,base[i*3]+Math.sin(t*.13+i)*.13);a.setY(i,base[i*3+1]+Math.sin(t*.21+i)*.2);}a.needsUpdate=true;
  }
  if(letter.visible&&state.phase==='opening'){
    for(const panel of letterPanels){const p=panel.geometry.attributes.position,b=panel.userData.base;for(let i=0;i<p.count;i++)p.setZ(i,b[i*3+2]+Math.sin(b[i*3]*2.1+t*1.4)*Math.sin(b[i*3+1]*1.5)*motion.letterBend);p.needsUpdate=true;panel.geometry.computeVertexNormals();}
  }
  if(state.phase==='opening')for(const r of ribbons.children){if(r.userData.cloth)r.userData.cloth.update(dt);else if(r.userData.release>0){const a=r.geometry.attributes.position,o=r.userData.original,u=r.userData.unfolded,blend=r.userData.release;for(let i=0;i<a.array.length;i++)a.array[i]=o[i]+(u[i]-o[i])*blend;collideRibbon(r);}}
  setCamera();renderer.render(scene,camera);
}
function openLetter(){
  if(state.phase!=='ready'&&state.phase!=='arrival')return;
  arrival?.kill();state.phase='opening';openingStage='untying';state.drag=false;chapter(3);$('open').disabled=true;$('intro').inert=true;if(numbers)numbers.visible=false;
  $('announcer').textContent='Le sceau se détache, le ruban se dénoue et la lettre s’ouvre.';
  envelope.add(letter);letter.position.set(0,1.08,-.047);letter.rotation.set(0,0,0);letter.scale.setScalar(.88);letterHinge.rotation.x=Math.PI;letterHinge.position.z=.032;letter.visible=true;motion.letterBend=0;
  envelope.updateWorldMatrix(true,true);
  const landing=envelope.worldToLocal(new THREE.Vector3(support.x+1.15*pedestal.scale.x,support.y+.017,support.z+.72*pedestal.scale.z));
  const extractionY=1.26+1.88*.88+.12;
  const readX=readingX();
  const speed=reducedMotion?.16:1;
  timeline=gsap.timeline({defaults:{ease:'power2.inOut'},onComplete:()=>{state.phase='letter';openingStage='reading';layout();chapter(4);document.body.classList.add('is-letter');$('letter-ui').hidden=false;showReading();gsap.fromTo($('letter-ui'),{opacity:0},{opacity:1,duration:.8});$('announcer').textContent='Mikaela. 18 ans. La lettre est ouverte. Vous pouvez lire le message et ajuster la taille du texte.';}});
  timeline.timeScale(1/speed);
  timeline.to(['#intro','#explore-hint','#object-label','.edition'],{opacity:0,duration:.7,pointerEvents:'none'},0)
    .to(orbit,{x:0,y:0,duration:1.1},0)
    .to(view,{x:.35,y:mobile?1.3:2,z:mobile?11.5:11.8,lookX:mobile?0:1.15,lookY:mobile?-.25:.75,lookZ:0,duration:1.6},0)
    .to(seal.position,{z:.63,y:-.06,duration:.6,ease:'sine.out'},.3)
    .to(seal.rotation,{x:-.3,y:.2,z:-.12,duration:.6},.3)
    .to(seal.position,{x:landing.x,y:landing.y,z:landing.z,duration:1.15,ease:'power2.in'},.9)
    .to(seal.rotation,{x:-Math.PI/2-envelope.rotation.x,y:0,z:-.3,duration:1.0,ease:'sine.inOut'},.95);
  ribbons.children.forEach((r,i)=>{
    timeline.to(r.userData,{release:1,duration:1.5,ease:'sine.inOut'},.45+i*.04);
    timeline.call(()=>{collideRibbon(r);r.userData.cloth=new RibbonCloth(r,support,r.userData.side,i*.0025);},[],2.02+i*.04);
  });
  timeline.call(()=>{openingStage='flap';},[],2.25)
    .to(flap.rotation,{x:-3.35,duration:1.65,ease:'sine.inOut'},2.3)
    .call(()=>{openingStage='extracting';},[],4.02)
    .to(letter.position,{y:extractionY,duration:2.05,ease:'sine.inOut'},4.05)
    .to(view,{y:mobile?1.45:2.4,z:mobile?11.7:12.4,lookY:mobile?.05:1.1,duration:2.0},4.0)
    .call(()=>{scene.attach(letter);openingStage='cleared';},[],6.15)
    // Clear the raised lid in depth before translating down or unfolding.
    .to(letter.position,{z:1.72,duration:.85,ease:'sine.inOut'},6.18)
    .to(letter.position,{y:1.0,z:1.72,duration:1.5,ease:'sine.inOut'},7.05)
    .to(letter.position,{x:readX,duration:3.45,ease:'sine.inOut'},7.05)
    .to(letter.scale,{x:.66,y:.66,z:.66,duration:1.4},7.05)
    .to(letter.rotation,{x:-.05,y:0,z:0,duration:1.4},7.05)
    .call(()=>{openingStage='unfolding';},[],8.55)
    .to(letterHinge.rotation,{x:0,duration:1.9,ease:'sine.inOut'},8.6)
    .to(letterHinge.position,{z:0,duration:1.9},8.6)
    .to(letter.position,{y:.25,z:1.5,duration:1.9,ease:'sine.inOut'},8.6)
    // A real camera pan follows the card. The fixed still life leaves the frame.
    .to(view,{x:readX,y:.8,z:mobile?9.2:8.4,lookX:readX,lookY:.25,lookZ:1,duration:3.45,ease:'sine.inOut'},7.05);
}
function replay(){
  $('memories-video').pause();
  timeline?.kill();arrival?.kill();state.phase='ready';openingStage='sealed';document.body.classList.remove('is-letter');$('letter-ui').hidden=true;$('letter-ui').classList.remove('has-message');
  if(letter.parent!==scene)scene.attach(letter);envelope.visible=true;pedestal.visible=true;letter.visible=false;letterHinge.rotation.x=Math.PI;letterHinge.position.z=.032;flap.rotation.x=0;seal.position.set(0,-.18,.29);seal.rotation.set(0,0,0);seal.scale.setScalar(1);
  ribbons.children.forEach(r=>{r.position.set(0,0,0);r.rotation.set(0,0,0);r.scale.setScalar(1);r.userData.release=0;r.userData.cloth=null;});motion.letterBend=0;
  layout(true);chapter(2);$('intro').inert=false;$('open').disabled=false;gsap.to(['#intro','#explore-hint','#object-label','.edition'],{opacity:1,duration:1,pointerEvents:''});$('open').focus({preventScroll:true});
}
function initInteraction(){
  const canvas=renderer.domElement;
  canvas.addEventListener('pointerdown',e=>{
    if(state.phase!=='ready'&&state.phase!=='arrival')return;
    arrival?.kill();state.phase='ready';chapter(2);state.drag=true;state.moved=false;startPointer.x=e.clientX;startPointer.y=e.clientY;startPointer.ax=state.angleX;startPointer.ay=state.angleY;canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';
  });
  canvas.addEventListener('pointermove',e=>{
    if(state.drag){const dx=e.clientX-startPointer.x,dy=e.clientY-startPointer.y;state.moved=state.moved||Math.abs(dx)+Math.abs(dy)>7;state.angleY=THREE.MathUtils.clamp(startPointer.ay+dx*.006,-.7,.7);state.angleX=THREE.MathUtils.clamp(startPointer.ax+dy*.004,-.28,.28);}
    else if(state.phase==='ready'||state.phase==='arrival'){pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);raycaster.setFromCamera(pointer,camera);canvas.style.cursor=raycaster.intersectObject(seal,true).length?'pointer':'grab';}
  });
  canvas.addEventListener('pointerup',e=>{
    if(!state.drag)return;state.drag=false;canvas.style.cursor='grab';
    if(!state.moved){pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);raycaster.setFromCamera(pointer,camera);if(raycaster.intersectObject(seal,true).length)openLetter();}
    if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointercancel',()=>{state.drag=false;canvas.style.cursor='grab';});
  $('open').addEventListener('click',openLetter);$('replay').addEventListener('click',replay);
  window.addEventListener('resize',()=>layout());
  document.addEventListener('visibilitychange',()=>document.hidden?music.suspend():music.resume());
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();cancelAnimationFrame(raf);fallback('Le contexte 3D a été interrompu.');});
}
function fallback(reason){
  state.phase='fallback';$('loading').hidden=true;$('fallback').hidden=false;document.body.classList.add('fallback-mode');$('experience').style.display='none';$('letter-ui').hidden=true;
  const body=document.querySelector('.fallback-body');
  fillMessage(body,[FAMILY_MESSAGE,FAMILY_SIGNATURE].filter(Boolean).join('\n\n'));
  if(secondLetter){
    const title=document.createElement('h3'),message=document.createElement('div');
    title.textContent=`La lettre de ${secondLetter.author}`;
    fillMessage(message,[secondLetter.message,secondLetter.author].join('\n\n'));
    body.append(title,message);
  }
  if(thirdLetter){const title=document.createElement('h3'),message=document.createElement('div');title.textContent=`La lettre de ${thirdLetter.author}`;fillMessage(message,[thirdLetter.message,thirdLetter.author].join('\n\n'));body.append(title,message);}
  chapter(4);$('announcer').textContent='Version de lecture affichée. '+reason;console.warn(reason);
}
function spatialDiagnostics(){
  envelope.updateWorldMatrix(true,true);const inverse=envelope.matrixWorld.clone().invert(),point=new THREE.Vector3();let bodyBottom=Infinity;
  for(const x of[bodyBox.min.x,bodyBox.max.x])for(const z of[bodyBox.min.z,bodyBox.max.z])bodyBottom=Math.min(bodyBottom,point.set(x,bodyBox.min.y,z).applyMatrix4(envelope.matrixWorld).y);
  const surfaceClearance=p=>{const inside=(p.x-support.x)**2+(p.z-support.z)**2<=support.radius**2;return p.y-(inside?support.y:support.floor);};
  let ribbonClearance=Infinity;for(const r of ribbons.children)worldVertices(r,p=>{ribbonClearance=Math.min(ribbonClearance,surfaceClearance(p));});
  let letterClearance=Infinity,pocketFront=Infinity,pocketBack=Infinity;const localBox=new THREE.Box3();
  if(letter.visible)worldVertices(letter,p=>{
    letterClearance=Math.min(letterClearance,surfaceClearance(p));point.copy(p).applyMatrix4(inverse);localBox.expandByPoint(point);
    if(letter.parent===envelope&&point.y<1.235&&point.y>-1.25){pocketFront=Math.min(pocketFront,.006-point.z);pocketBack=Math.min(pocketBack,point.z+.074);}
  });
  let sealClearance=Infinity;worldVertices(seal,p=>{sealClearance=Math.min(sealClearance,surfaceClearance(p));});
  const finite=n=>Number.isFinite(n)?n:null;
  return {stage:openingStage,time:timeline?.time()||0,bodyClearance:bodyBottom-support.holderY,pedestalFloorClearance:pedestal.position.y-.725*pedestal.scale.y-support.floor,ribbonClearance:finite(ribbonClearance),sealClearance:finite(sealClearance),letterClearance:finite(letterClearance),pocketFrontClearance:finite(pocketFront),pocketBackClearance:finite(pocketBack),letterLocalBottom:localBox.isEmpty()?null:localBox.min.y,letterParent:letter.parent===envelope?'pocket':'world',hinge:letterHinge.rotation.x,flap:flap.rotation.x,pedestalY:pedestal.position.y,envelopeY:envelope.position.y};
}
async function init(){
  try{
    const content=await loadLetter();FAMILY_MESSAGE=String(content.message||'');FAMILY_SIGNATURE='Abraham';
    secondLetter=content.secondLetter?{...content.secondLetter,author:"Raphaël"}:null;thirdLetter=content.thirdLetter??null;
    songButton.hidden=!new URLSearchParams(location.hash.slice(1)).has('lettre');
    if(!songButton.hidden)enableArrivalMusic();
    const home=new URL(location.href);home.search='';document.querySelector('.brand').href=home.href;
    await document.fonts.ready;
    await Promise.all([document.fonts.load('400 100px Cormorant'),document.fonts.load('italic 400 100px Cormorant')]);
    renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
    photographicShadows();renderer.setClearColor('#f1e8de',0);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.93;renderer.outputColorSpace=THREE.SRGBColorSpace;
    $('experience').appendChild(renderer.domElement);
    scene=new THREE.Scene();scene.fog=new THREE.Fog('#eddfd2',14,32);camera=new THREE.PerspectiveCamera(34,innerWidth/innerHeight,.1,100);
    const textureLoader=new THREE.TextureLoader();
    const [paperMap,paperNormal,paperRoughness]=await Promise.all([textureLoader.loadAsync('./assets/paper-color.webp'),textureLoader.loadAsync('./assets/paper-normal.webp'),textureLoader.loadAsync('./assets/paper-roughness.webp')]);
    paperMap.colorSpace=THREE.SRGBColorSpace;
    for(const map of[paperMap,paperNormal,paperRoughness]){map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());if(mobile){const c=document.createElement('canvas');c.width=1024;c.height=Math.round(map.image.height/map.image.width*1024);c.getContext('2d').drawImage(map.image,0,0,c.width,c.height);map.image=c;map.needsUpdate=true;}}
    const stone=stoneTexture(),satinMap=satinTexture();
    const paper=new THREE.MeshStandardMaterial({color:'#f2e5d2',map:paperMap,normalMap:paperNormal,normalScale:new THREE.Vector2(.46,.46),roughnessMap:paperRoughness,roughness:.91,side:THREE.DoubleSide});
    const gold=new THREE.MeshStandardMaterial({color:'#c9aa73',metalness:1,roughness:.31});
    const satin=new THREE.MeshPhysicalMaterial({color:'#481b28',metalness:0,roughness:.34,side:THREE.DoubleSide,sheen:.72,sheenColor:new THREE.Color('#a55d70'),sheenRoughness:.38,bumpMap:satinMap,bumpScale:.0012,anisotropy:.85,anisotropyRotation:Math.PI/2,clearcoat:0});
    const font=await new FontLoader().loadAsync('./assets/optimer_regular.typeface.json');
    buildStage(stone,gold);buildEnvelope(paper,gold,satin,font);buildLetter(paper);buildParticles();lights();layout(true);initInteraction();
    state.phase='arrival';$('loading').hidden=true;$('open').disabled=false;
    gsap.fromTo('#intro',{opacity:0},{opacity:1,duration:reducedMotion?.1:1.5,delay:.2});
    gsap.fromTo(['.edition','#object-label','#explore-hint'],{opacity:0},{opacity:1,duration:1.6,delay:1.0});
    const endZ=view.z;view.z+=reducedMotion?0:1.4;
    arrival=gsap.to(view,{z:endZ,duration:reducedMotion?.1:4,ease:'power2.out',onComplete:()=>{if(state.phase==='arrival'){state.phase='ready';chapter(2);}}});
    raf=requestAnimationFrame(animate);
    // Small read-only diagnostics for reproducible local QA.
    window.__mikaela={get phase(){return state.phase},get step(){return state.step},get drawCalls(){return renderer.info.render.calls},get triangles(){return renderer.info.render.triangles},get frames(){return state.frames},get letterBlank(){return FAMILY_MESSAGE===''},get context(){return renderer.getContext().getParameter(renderer.getContext().VERSION)},get spatial(){return spatialDiagnostics()},get sealScreen(){const p=seal.getWorldPosition(new THREE.Vector3()).project(camera);return{x:(p.x+1)*innerWidth/2,y:(1-p.y)*innerHeight/2}},get rotation(){return{x:camera.rotation.x,y:camera.rotation.y}},get letterBounds(){const b=worldBounds(letter),points=[];for(const x of[b.min.x,b.max.x])for(const y of[b.min.y,b.max.y])for(const z of[b.min.z,b.max.z]){const p=new THREE.Vector3(x,y,z).project(camera);points.push({x:(p.x+1)*innerWidth/2,y:(1-p.y)*innerHeight/2});}return{left:Math.min(...points.map(p=>p.x)),right:Math.max(...points.map(p=>p.x)),top:Math.min(...points.map(p=>p.y)),bottom:Math.max(...points.map(p=>p.y))}}};
    Object.defineProperty(window.__mikaela,'song',{get:()=>({playing:couple.playing,time:couple.time,duration:couple.duration})});
  }catch(error){
    if(error.code==='LETTER_LOCKED'){
      state.phase='locked';$('loading').hidden=true;$('fallback').hidden=false;document.body.classList.add('fallback-mode');$('experience').style.display='none';document.querySelector('#fallback h2').textContent='Mikaela';document.querySelector('#fallback>p').textContent='Une lettre rien que pour toi';document.querySelector('.fallback-body').textContent='Cette lettre s’ouvre avec son lien personnel. Demande à la personne qui te l’a envoyée de te retransmettre le lien en entier.';$('fallback-retry').textContent='Réessayer';$('announcer').textContent='Le lien personnel complet est nécessaire pour ouvrir cette lettre.';
    }else{console.error(error);fallback('Votre navigateur ne peut pas afficher la scène 3D.');}
  }
}
$('text-smaller').addEventListener('click',()=>setReadingSize(readingSize-2));$('text-larger').addEventListener('click',()=>setReadingSize(readingSize+2));
$('reading-tabs').addEventListener('click',event=>{
  const tab=event.target.closest('[role="tab"]');
  if(tab)selectLetter(tab);
});
$('reading-tabs').addEventListener('keydown',event=>{
  const tabs=Array.from(event.currentTarget.querySelectorAll('[role="tab"]:not([hidden])'));
  const current=tabs.indexOf(event.target);
  if(current<0)return;
  const direction={ArrowLeft:-1,ArrowRight:1,ArrowUp:-1,ArrowDown:1}[event.key];
  let next;
  if(direction)next=(current+direction+tabs.length)%tabs.length;
  else if(event.key==='Home')next=0;
  else if(event.key==='End')next=tabs.length-1;
  else return;
  event.preventDefault();
  selectLetter(tabs[next]);
  tabs[next].focus();
});

const songButton=$('song-toggle');
let songPlayRequest=0;

function updateSongButton(){
  const playing=couple.playing;
  songButton.setAttribute('aria-pressed',String(playing));
  songButton.setAttribute('aria-label',playing?'Mettre « Couple » en pause':'Écouter « Couple » de Rhove');
  $('song-icon').dataset.state=playing?'pause':'play';
}

function pauseSong(){
  document.removeEventListener('click',onArrivalGesture,true);
  songPlayRequest++;
  couple.pause();
  updateSongButton();
}

function onArrivalGesture(event){
  if(!event.isTrusted||event.target.closest('a,#song-toggle,#sound,#memories-open,#memories-video'))return;
  document.removeEventListener('click',onArrivalGesture,true);
  if(!couple.playing)void startSong();
}

function enableArrivalMusic(){
  document.addEventListener('click',onArrivalGesture,true);
  void couple.preload().catch(()=>{});
}

async function toggleAmbience(){
  const sound=$('sound');
  sound.disabled=true;
  try{
    const enabled=await music.toggle();
    sound.setAttribute('aria-pressed',String(enabled));
    sound.setAttribute('aria-label',enabled?'Désactiver la musique instrumentale':'Activer la musique instrumentale');
    $('sound-state').textContent=enabled?'SON ON':'SON OFF';
  }catch{
    $('sound-state').textContent='INDISPONIBLE';
    $('announcer').textContent='La musique instrumentale est indisponible dans ce navigateur.';
  }finally{sound.disabled=false;}
}

$('sound').addEventListener('click',()=>{pauseSong();void toggleAmbience();});
async function startSong({automatic=false}={}){
  if(couple.playing)return;
  if($('sound').disabled)return;
  const request=++songPlayRequest;
  $('song-label').textContent='Couple';
  try{
    if(!automatic){
      songButton.disabled=true;
      songButton.setAttribute('aria-busy','true');
      $('song-icon').dataset.state='loading';
      if(!couple.duration)$('announcer').textContent='Chargement de « Couple ».';
    }
    if(!couple.audio.src && !await couple.prepare())return;
    if(request!==songPlayRequest)return;
    $('memories-video').pause();
    if(music.enabled)await toggleAmbience();
    if(request===songPlayRequest){
      await couple.play();
      if(request!==songPlayRequest){couple.pause();return;}
      document.removeEventListener('click',onArrivalGesture,true);
    }
  }catch(error){
    if(request!==songPlayRequest)return;
    const needsGesture=error.name==='NotAllowedError';
    $('song-label').textContent=needsGesture?'Lire Couple':'Réessayer';
    $('announcer').textContent=needsGesture?'Le morceau est prêt. Appuie de nouveau sur « Couple » pour l’écouter.':'Le morceau n’a pas pu se charger. Tu peux réessayer.';
  }finally{
    if(!automatic||request===songPlayRequest){
      songButton.disabled=false;
      songButton.removeAttribute('aria-busy');
      updateSongButton();
    }
  }
}
couple.audio.addEventListener('playing',updateSongButton);
couple.audio.addEventListener('pause',updateSongButton);
songButton.addEventListener('click',()=>{
  document.removeEventListener('click',onArrivalGesture,true);
  if(couple.playing)pauseSong();else void startSong();
});

async function decryptMedia(url,context){
  const token=new URLSearchParams(location.hash.slice(1)).get('lettre');
  if(!token||!/^[A-Za-z0-9_-]{43}$/.test(token))throw new Error('Missing share key');
  const rawKey=Uint8Array.from(atob(token.replace(/-/g,'+').replace(/_/g,'/')+'='),char=>char.charCodeAt(0));
  const key=await crypto.subtle.importKey('raw',rawKey,'AES-GCM',false,['decrypt']);
  const response=await fetch(url);
  if(!response.ok)throw new Error('Media unavailable');
  const bytes=await response.arrayBuffer();
  return crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:new TextEncoder().encode(context)},key,bytes.slice(12));
}

$('memories-open').addEventListener('click',async()=>{
  const button=$('memories-open'),status=$('memories-status'),video=$('memories-video');
  button.disabled=true;
  status.textContent='Le film se prépare…';
  try{
    if(location.protocol==='file:')video.src='../Mikaela-18-ans-Souvenirs.mp4';
    else{
      const bytes=await decryptMedia('./assets/souvenirs.bin?v=2','mikaela-souvenirs/v1');
      video.src=URL.createObjectURL(new Blob([bytes],{type:'video/mp4'}));
    }
    video.hidden=false;
    button.hidden=true;
    status.textContent='';
    if(!$('memories').hidden){
      video.scrollIntoView({block:'nearest'});
      video.focus({preventScroll:true});
    }
  }catch{
    status.textContent='Le film n’a pas pu se charger. Tu peux réessayer.';
  }finally{button.disabled=false;}
});
$('memories-video').addEventListener('play',()=>{
  pauseSong();
  if(music.enabled)void toggleAmbience();
});
$('help').addEventListener('click',()=>$('about').showModal());$('close-about').addEventListener('click',()=>$('about').close());$('about').addEventListener('click',e=>{if(e.target===$('about')){const r=$('about').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('about').close();}});
$('fallback-retry').addEventListener('click',()=>location.reload());
init();
