import * as THREE from 'three';

let seed = 180218;
function random() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
export function canvasTexture(size, draw, color = true) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const texture = new THREE.CanvasTexture(canvas);
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
export function paperTexture(size = 2048) {
  return canvasTexture(size, (ctx, s) => {
    ctx.fillStyle = '#f5ecdc'; ctx.fillRect(0, 0, s, s);
    const image = ctx.getImageData(0, 0, s, s);
    for (let i = 0; i < image.data.length; i += 4) {
      const noise = (random() - .5) * 15;
      image.data[i] += noise; image.data[i + 1] += noise; image.data[i + 2] += noise;
    }
    ctx.putImageData(image, 0, 0);
    for (let i = 0; i < 22000; i++) {
      const x = random() * s, y = random() * s;
      ctx.strokeStyle = `rgba(130,107,79,${random() * .055})`;
      ctx.lineWidth = .4 + random() * .8; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + random() * 8, y + random() * 2); ctx.stroke();
    }
  });
}
export function satinTexture() {
  return canvasTexture(1024, (ctx, s) => {
    const pixels=ctx.createImageData(s,s);
    for(let y=0;y<s;y++)for(let x=0;x<s;x++){const p=(y*s+x)*4;const weave=Math.sin(x*Math.PI)*12+Math.sin(x*1.57+y*.18)*7+(random()-.5)*12;const v=145+weave;pixels.data[p]=pixels.data[p+1]=pixels.data[p+2]=v;pixels.data[p+3]=255;}ctx.putImageData(pixels,0,0);
  }, false);
}
export function paperRelief(){
  const texture=canvasTexture(1024,(ctx,s)=>{
    ctx.fillStyle='#888';ctx.fillRect(0,0,s,s);
    for(let i=0;i<43000;i++){
      const x=random()*s,y=random()*s,a=random()*Math.PI,l=1+random()*6;
      ctx.strokeStyle=random()>.5?'rgba(245,245,245,.22)':'rgba(35,35,35,.18)';ctx.lineWidth=.35+random()*.55;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+Math.cos(a)*l,y+Math.sin(a)*l);ctx.stroke();
    }
  },false);texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(3,2);return texture;
}
export function waxRelief(){return canvasTexture(512,(ctx,s)=>{const image=ctx.createImageData(s,s);for(let y=0;y<s;y++)for(let x=0;x<s;x++){const p=(y*s+x)*4,v=128+Math.sin(x*.04+Math.sin(y*.03))*9+(random()-.5)*12;image.data[p]=image.data[p+1]=image.data[p+2]=v;image.data[p+3]=255;}ctx.putImageData(image,0,0);},false);}
export function stoneTexture() {
  return canvasTexture(2048, (ctx, s) => {
    ctx.fillStyle = '#d7c5b0'; ctx.fillRect(0, 0, s, s);
    const image = ctx.getImageData(0, 0, s, s);
    for (let i = 0; i < image.data.length; i += 4) { const n = (random() - .5) * 11; image.data[i] += n; image.data[i+1] += n; image.data[i+2] += n; }
    ctx.putImageData(image, 0, 0);
    for (let j = 0; j < 90; j++) {
      const y = random() * s;
      ctx.beginPath(); ctx.moveTo(0, y);
      for (let x = 0; x <= s; x += 24) ctx.lineTo(x, y + Math.sin(x * .004 + j) * 15 + Math.sin(x * .027 + j) * 4);
      ctx.strokeStyle = `rgba(105,79,52,${.025 + random() * .035})`; ctx.lineWidth = .5 + random() * 3; ctx.stroke();
    }
    for (let i = 0; i < 2600; i++) { ctx.fillStyle = `rgba(116,88,62,${random() * .13})`; ctx.beginPath(); ctx.ellipse(random()*s,random()*s,random()*3+.3,random()+.3,0,0,Math.PI*2);ctx.fill(); }
  });
}
function ornament(ctx, x, y, flip = 1) {
  ctx.save(); ctx.translate(x,y); ctx.scale(flip,1); ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.moveTo(0,0);ctx.bezierCurveTo(12,-36,49,-30,39,-8);ctx.bezierCurveTo(30,7,13,-9,29,-14);ctx.stroke();
  ctx.beginPath();ctx.moveTo(0,0);ctx.bezierCurveTo(15,-14,60,0,69,-24);ctx.stroke();
  for(let i=0;i<3;i++){ctx.beginPath();ctx.ellipse(22+i*14,-7-i*3,8,2.7,-.35,0,Math.PI*2);ctx.stroke();}ctx.restore();
}
export function letterTexture(panel, message = '',paperImage=null) {
  return canvasTexture(2048, (ctx,s) => {
    ctx.fillStyle = '#f7f0e1';ctx.fillRect(0,0,s,s);
    if(paperImage){ctx.globalCompositeOperation='multiply';ctx.drawImage(paperImage,0,0,s,s);ctx.globalCompositeOperation='source-over';}
    const image=ctx.getImageData(0,0,s,s);
    for(let i=0;i<image.data.length;i+=4){const n=(random()-.5)*9;image.data[i]+=n;image.data[i+1]+=n;image.data[i+2]+=n;}ctx.putImageData(image,0,0);
    ctx.strokeStyle = '#b59b69';ctx.lineWidth = 2.5;
    const m=95; ctx.beginPath();ctx.moveTo(m,panel==='upper'?s:0);ctx.lineTo(m,panel==='upper'?95:s-95);ctx.lineTo(s-m,panel==='upper'?95:s-95);ctx.lineTo(s-m,panel==='upper'?s:0);ctx.stroke();
    ctx.strokeStyle = '#bda97e70';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(m+15,panel==='upper'?s:0);ctx.lineTo(m+15,panel==='upper'?110:s-110);ctx.lineTo(s-m-15,panel==='upper'?110:s-110);ctx.lineTo(s-m-15,panel==='upper'?s:0);ctx.stroke();
    if(panel==='upper'){
      ctx.save();ctx.translate(s/2,275);ctx.scale(2,2);ctx.strokeStyle='#b49a69';ornament(ctx, -8,0,-1);ornament(ctx,8,0,1);ctx.beginPath();ctx.moveTo(0,-16);ctx.lineTo(6,0);ctx.lineTo(0,16);ctx.lineTo(-6,0);ctx.closePath();ctx.stroke();ctx.restore();
      ctx.fillStyle='#48202d';ctx.textAlign='center';ctx.font='italic 500 295px Cormorant';ctx.fillText('Mikaela',s/2,690);
      ctx.fillStyle='#79603c';ctx.font='500 120px Cormorant';ctx.fillText('18 ans',s/2,870);
      ctx.strokeStyle='#b49a6960';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(s*.39,990);ctx.lineTo(s*.61,990);ctx.stroke();
    }else{
      ctx.strokeStyle='#b49a69';ctx.save();ctx.translate(s/2,s-170);ctx.scale(1.2,1.2);ornament(ctx,-8,0,-1);ornament(ctx,8,0,1);ctx.restore();
    }
    if(message){
      const wrap=size=>{
        ctx.font=`400 ${size}px Georgia`;const lines=[];
        for(const paragraph of message.split('\n')){
          if(!paragraph.trim()){lines.push('');continue;}
          let line='';for(const word of paragraph.trim().split(/\s+/)){
            const candidate=line?line+' '+word:word;
            if(line&&ctx.measureText(candidate).width>s-340){lines.push(line);line=word;}else line=candidate;
          }if(line)lines.push(line);
        }return lines;
      };
      let size=105,lines=wrap(size),upper=0,lower=0;
      for(let i=0;i<80;i++){
        const leading=size*1.48;upper=Math.floor((s-1120)/leading);lower=Math.floor((s-280)/leading);
        if(lines.length<=upper+lower)break;size*=.94;lines=wrap(size);
      }
      ctx.font=`400 ${size}px Georgia`;ctx.fillStyle='#4e3039';ctx.textAlign='left';
      const selected=panel==='upper'?lines.slice(0,upper):lines.slice(upper),baseline=panel==='upper'?1120:70+size;
      selected.forEach((line,i)=>ctx.fillText(line,170,baseline+i*size*1.48));
    }
  });
}
export function glowTexture() {return canvasTexture(64,(ctx,s)=>{const g=ctx.createRadialGradient(s/2,s/2,0,s/2,s/2,s/2);g.addColorStop(0,'rgba(255,245,218,1)');g.addColorStop(.13,'rgba(255,232,175,.8)');g.addColorStop(.4,'rgba(255,220,167,.18)');g.addColorStop(1,'rgba(255,218,165,0)');ctx.fillStyle=g;ctx.fillRect(0,0,s,s);});}
