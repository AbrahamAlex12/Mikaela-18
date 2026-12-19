import * as THREE from 'three';

export function resolveCollision(p,s,margin=.004,scratch=new THREE.Vector3()){
  let hit=false;
  if(s.paperInverse){
    scratch.copy(p).applyMatrix4(s.paperInverse);
    if(Math.abs(scratch.x)<1.945&&scratch.y>-1.265&&scratch.y<1.27&&scratch.z>-.2&&scratch.z<.108+margin){scratch.z=.108+margin;p.copy(scratch).applyMatrix4(s.paperMatrix);hit=true;}
  }
  const dx=p.x-s.x,dz=p.z-s.z,onTop=dx*dx+dz*dz<(s.radius+margin)*(s.radius+margin);
  const inHolder=onTop&&Math.abs(p.x-s.holderX)<s.holderHalfWidth&&Math.abs(p.z-s.holderZ)<s.holderHalfDepth;
  const floor=onTop?(inHolder?s.lipY:s.y)+margin:s.floor+margin;
  if(p.y<floor){p.y=floor;hit=true;}return hit;
}

// A released ribbon is a strip carried by a constrained Verlet centreline.
// Its width stays constant; collisions use the actual world-space pedestal top.
export class RibbonCloth {
  constructor(mesh, surface, side=1,layer=0){
    this.mesh=mesh;this.surface=surface;this.side=side;this.layer=layer;this.age=0;this.accumulator=0;
    mesh.updateWorldMatrix(true,false);
    this.inverse=mesh.matrixWorld.clone().invert();
    const a=mesh.geometry.attributes.position;this.rows=a.count/9;const count=29;
    this.points=[];this.previous=[];this.widths=[];this.cross=[];this.rest=[];this.bend=[];
    for(let i=0;i<count;i++){
      const row=Math.round(i/(count-1)*(this.rows-1));
      const p=new THREE.Vector3();for(let j=0;j<9;j++)p.add(new THREE.Vector3().fromBufferAttribute(a,row*9+j));p.multiplyScalar(1/9).applyMatrix4(mesh.matrixWorld);
      this.points.push(p);this.previous.push(p.clone().add(new THREE.Vector3(-side*.0005,.00015,-.0002)));
      const l=new THREE.Vector3().fromBufferAttribute(a,row*9).applyMatrix4(mesh.matrixWorld),r=new THREE.Vector3().fromBufferAttribute(a,row*9+8).applyMatrix4(mesh.matrixWorld);
      this.widths.push(l.distanceTo(r));this.cross.push(r.sub(l).normalize());
      if(i)this.rest.push(p.distanceTo(this.points[i-1]));
      if(i>1)this.bend.push(p.distanceTo(this.points[i-2]));
    }
    this.curve=new THREE.CatmullRomCurve3(this.points,false,'centripetal');
    this.renderCross=Array.from({length:this.rows},(_,i)=>this.cross[Math.round(i/(this.rows-1)*(count-1))].clone());
    this.centre=new THREE.Vector3();
    this.tangent=new THREE.Vector3();this.delta=new THREE.Vector3();this.vertex=new THREE.Vector3();this.flat=new THREE.Vector3();
    this.collisionScratch=new THREE.Vector3();
  }
  collide(p,margin=.004){
    return resolveCollision(p,this.surface,margin+this.layer,this.collisionScratch);
  }
  step(dt){
    const points=this.points;
    for(let i=0;i<points.length;i++){
      const p=points[i],old=this.previous[i],x=p.x,y=p.y,z=p.z;
      p.x+=(p.x-old.x)*.991;p.y+=(p.y-old.y)*.991-3.4*dt*dt;p.z+=(p.z-old.z)*.991;
      old.set(x,y,z);
    }
    for(let pass=0;pass<10;pass++){
      for(let i=0;i<points.length-1;i++){
        const a=points[i],b=points[i+1];this.delta.subVectors(b,a);const d=this.delta.length();
        if(d>.00001){this.delta.multiplyScalar((d-this.rest[i])/d*.5);a.add(this.delta);b.sub(this.delta);}
      }
      // A finite bending radius avoids a ribbon collapsing into tiny zigzags.
      for(let i=0;i<points.length-2;i++){
        const a=points[i],b=points[i+2];this.delta.subVectors(b,a);const d=this.delta.length();
        if(d>.00001){this.delta.multiplyScalar((d-this.bend[i])/d*.16);a.add(this.delta);b.sub(this.delta);}
      }
      for(let i=0;i<points.length;i++)if(this.collide(points[i])){
        const old=this.previous[i];old.x=THREE.MathUtils.lerp(old.x,points[i].x,.2);old.z=THREE.MathUtils.lerp(old.z,points[i].z,.2);
      }
    }
  }
  update(dt){
    this.age+=dt;this.accumulator+=Math.min(dt,.04);
    while(this.accumulator>=1/120){this.step(1/120);this.accumulator-=1/120;}
    const points=this.points,a=this.mesh.geometry.attributes.position;
    for(let i=0;i<this.rows;i++){
      const t=i/(this.rows-1);this.curve.getPoint(t,this.centre);this.curve.getTangent(t,this.tangent).normalize();
      const cross=this.renderCross[i];cross.addScaledVector(this.tangent,-cross.dot(this.tangent));if(cross.lengthSq()<.001)cross.set(1,0,0);cross.normalize();
      const k=t*(points.length-1),lo=Math.floor(k),hi=Math.min(points.length-1,lo+1),width=THREE.MathUtils.lerp(this.widths[lo],this.widths[hi],k-lo);
      const p=this.centre,s=this.surface,onTop=(p.x-s.x)**2+(p.z-s.z)**2<s.radius*s.radius,level=onTop?s.y:s.floor;
      if(p.y-level<width*.55+.02){
        this.flat.set(-this.tangent.z,0,this.tangent.x);if(this.flat.lengthSq()>.001){this.flat.normalize();if(this.flat.dot(cross)<0)this.flat.negate();cross.lerp(this.flat,.65).normalize();}
      }
      for(let j=0;j<9;j++){
        this.vertex.copy(p).addScaledVector(cross,(j/8-.5)*width);this.collide(this.vertex,.005);
        this.vertex.applyMatrix4(this.inverse);a.setXYZ(i*9+j,this.vertex.x,this.vertex.y,this.vertex.z);
      }
    }
    a.needsUpdate=true;this.mesh.geometry.computeVertexNormals();this.mesh.geometry.computeTangents();
  }
}

export function worldVertices(object,visit){
  object.updateWorldMatrix(true,true);const p=new THREE.Vector3();
  object.traverse(child=>{if(!child.isMesh||!child.geometry?.attributes.position||child.material?.visible===false)return;const a=child.geometry.attributes.position;for(let i=0;i<a.count;i++){p.fromBufferAttribute(a,i).applyMatrix4(child.matrixWorld);visit(p,child);}});
}

export function worldBounds(object){const box=new THREE.Box3();worldVertices(object,p=>box.expandByPoint(p));return box;}
