// A textured 3D jaw and mouth with an open lip seam, rendered on a small CPU canvas.
// Source coordinates are in the native 756 × 1344 standing 9:16 Bharathiyar portrait.
const ART_W=756, ART_H=1344;
const sat=x=>Math.max(0,Math.min(1,x));
const ease=x=>(x=sat(x),x*x*(3-2*x));
const lerp=(a,b,f)=>a+(b-a)*f;
const bell=x=>Math.exp(-x*x);
const rest=()=>({open:0,round:0,wide:0,teeth:0,tongue:0,lag:0});
const keys={
  p:[0,0,0,0,0], m:[0,.22,0,0,0], a:[.94,.04,.14,.71,.4], e:[.51,0,.84,.95,.25],
  i:[.31,0,.96,.82,.1], n:[.26,.04,.21,.57,.94], t:[.21,0,.3,.89,.9],
  o:[.68,.85,0,.24,.17], u:[.36,1,0,.07,.1], v:[.12,0,.18,1,0],
  s:[.20,0,.64,.98,.2], l:[.46,.06,.4,.76,1], h:[.63,.15,.05,.48,.31],
};
// A silent articulation study with closures and short pauses. Times are seconds.
const score=[
  [0,'p'],[.25,'p'],[.32,'v'],[.46,'a'],[.59,'n'],[.70,'a'],[.78,'h'],[.9,'a'],[1.08,'m'],
  [1.42,'p'],[1.53,'i'],[1.69,'n'],[1.8,'u'],[1.91,'m'],[2.02,'o'],[2.16,'l'],[2.31,'i'],
  [2.43,'p'],[2.55,'a'],[2.71,'t'],[2.82,'e'],[2.99,'n'],[3.18,'p'],[3.55,'p'],
  [3.67,'o'],[3.82,'u'],[3.93,'n'],[4.08,'a'],[4.18,'v'],[4.30,'e'],[4.46,'s'],
  [4.55,'h'],[4.73,'u'],[4.85,'m'],[5.12,'p'],[5.23,'n'],[5.37,'a'],[5.50,'l'],
  [5.64,'a'],[5.73,'m'],[5.87,'i'],[6.03,'n'],[6.18,'o'],[6.31,'t'],[6.49,'u'],
  [6.67,'m'],[6.87,'p'],[7.5,'p']
];
function poseAt(t) {
  let n=1; while(n<score.length-1 && score[n][0]<t)n++;
  const [a,s]=score[n-1], [b,k]=score[n], f=ease((t-a)/(b-a));
  const [open,round,wide,teeth,tongue]=keys[s].map((v,i)=>lerp(v,keys[k][i],f));
  return {open,round,wide,teeth,tongue};
}
function previewPose(t){return {...poseAt(t),lag:poseAt(t-.075).open};}
function blinkAt(t){
  for (const tm of [.98,4.83,9.26,12.39,16.92]){
    let dt=t%19.3-tm;
    if(dt>=0&&dt<.208)return dt<.077?ease(dt/.077):1-ease((dt-.092)/.116);
  }
  return 0;
}
class VoiceShape {
  constructor(context,source){
    this.a=context.createAnalyser(); this.a.fftSize=1024; this.a.smoothingTimeConstant=.32;
    source.connect(this.a); this.time=new Float32Array(1024); this.freq=new Float32Array(512);
    this.hz=context.sampleRate/1024; this.pose=rest(); this.level=0;
  }
  update(dt){
    this.a.getFloatTimeDomainData(this.time);this.a.getFloatFrequencyData(this.freq);
    let sq=0;for(let i=0;i<1024;i++)sq+=this.time[i]**2;
    const db=10*Math.log10(sq/1024+1e-10);
    const power=(lo,hi)=>{
      let sum=0; for(let i=Math.ceil(lo/this.hz);i<Math.ceil(hi/this.hz);i++)sum+=Math.pow(10,this.freq[i]*.1);
      return Math.sqrt(sum);
    };
    const low=power(85,430),mid=power(430,1050),upper=power(1050,2900),air=power(2900,7800);
    const v=low+mid+upper+air+1e-6, high=sat((air/v-.18)*2.6);
    const gate=ease((db+56)/14), energy=sat((db+51)/31)*gate;
    const open=energy*(.36+.61*sat(2.45*mid/v)+.12*sat(upper/v*2))*(1-.68*high);
    const round=energy*sat((low/v-.33)*2.15)*(1-high);
    const wide=energy*sat(2.7*upper/v+high-.24)*(1-round);
    const next={open,round,wide,teeth:gate*sat(.53+wide*.63+high*.5-round*.75),tongue:gate*sat(upper/v*1.5),lag:this.pose.open};
    for(const k in next){
      const tau=k==='lag'?.098:k==='open'?(next.open>this.pose.open?.026:.049):.056;
      this.pose[k]=lerp(this.pose[k],next[k],1-Math.exp(-dt/tau));
    }
    this.level=energy;return this.pose;
  }
}

// Each row terminates at the lip line. The jaw rotates about the hinge with soft falloff
// across the clean-shaven chin so lip sync stays natural without pulling the collar.
// Bharathiyar native coordinates: lip center at (394.5, 280.0).
const W=144, H=82, X=322, Y=240;
const MX=394.5, MY=280.0;
const seam=x=>MY+.01*(x-MX)+.22*bell((x-MX)/3.0)-.22*bell((x-388)/3.6)+.22*bell((x-401)/3.6);
function vertex(x,y,lower){
  const q=x-MX, h=y-seam(x), u=q/13.5;
  const rim=Math.pow(Math.max(0,1-u*u),.78);
  const jaw=ease((h-.7)/15), chin=ease((h-14)/22);
  const weight=(1-ease((Math.abs(q+.04*h)-20)/30))*(1-ease((y-295)/16));
  const lip=bell(h/10)*bell(q/20);
  const z=42+12*bell(q/42)-12*chin;
  return {x,y,q,h,u,rim,jaw,chin,weight,lip,z,lower,px:x,py:y};
}
function articulate(v,p) {
  const {q,h,rim,jaw,lip,z,lower,chin,weight}=v;
  const protrude=(2.5*p.round-.65*p.wide)*lip;
  const pull=(p.wide*.12-p.round*.30)*q*lip;
  let down=-.95*rim*p.open*bell(h/5.5), back=0;
  if(lower){
    const theta=.145*lerp(p.open,p.lag,chin*.65);
    const st=Math.sin(theta),ct=Math.cos(theta),dy=v.y-238;
    const w=lerp(rim,.66-.28*chin,jaw)*weight;
    down=(z*st+dy*(ct-1))*w;
    back=(dy*st+z*(1-ct))*w;
  }
  v.px=v.x+pull+.28*protrude-.15*back+down*.02;
  v.py=v.y+down+.01*pull+.05*protrude;
}
class MouthMesh{
  constructor(ctx){
    this.base=ctx.getImageData(X,Y,W,H);
    this.dest=ctx.createImageData(W,H); this.source=this.base.data; this.out=this.dest.data;
    this.parts=[];
    for(const lower of [false,true]){
      const rows=[];
      for(let j=0;j<=(lower?28:10);j++){
        const row=[];
        for(let x=X;x<=X+W;x+=2){
          const seamY=seam(x);
          const u=lower?Math.pow(j/28,1.35):j/10;
          const y=lerp(seamY,lower?Y+H:Y,u);row.push(vertex(x,y,lower));
        }
        rows.push(row);
      }
      this.parts.push(rows);
    }
  }
  triangle(a,b,c) {
    const x0=a.px,y0=a.py,ux=b.px-x0,uy=b.py-y0,vx=c.px-x0,vy=c.py-y0;
    const det=ux*vy-uy*vx;if(Math.abs(det)<1e-6)return;
    const x1=Math.max(X,Math.ceil(Math.min(x0,b.px,c.px)-.5));
    const x2=Math.min(X+W-1,Math.floor(Math.max(x0,b.px,c.px)-.5));
    const y1=Math.max(Y,Math.ceil(Math.min(y0,b.py,c.py)-.5));
    const y2=Math.min(Y+H-1,Math.floor(Math.max(y0,b.py,c.py)-.5));
    const src=this.source,dst=this.out,stride=4*W;
    for(let y=y1;y<=y2;y++)for(let x=x1;x<=x2;x++){
      const dx=x+.5-x0,dy=y+.5-y0;
      const f=(dx*vy-dy*vx)/det,g=(dy*ux-dx*uy)/det;
      if(f<-.00001||g<-.00001||f+g>1.00001)continue;
      const u=Math.min(W-1.001,Math.max(0,a.x-X-.5+f*(b.x-a.x)+g*(c.x-a.x)));
      const v=Math.min(H-1.001,Math.max(0,a.y-Y-.5+f*(b.y-a.y)+g*(c.y-a.y)));
      const i=u|0,j=v|0,k=4*(i+W*j),t=4*(x-X+W*(y-Y)),rx=u-i,ry=v-j;
      for(let m=0;m<3;m++){
        const s=k+m;
        dst[t+m]=(src[s]*(1-rx)+src[s+4]*rx)*(1-ry)+(src[s+stride]*(1-rx)+src[s+stride+4]*rx)*ry;
      }
    }
  }
  draw(ctx,p){
    if(p.open<.006&&p.round<.025&&p.lag<.03){ctx.putImageData(this.base,X,Y);return}
    this.out.set(this.source);
    for(const rows of this.parts){
      for(const row of rows)for(const v of row)articulate(v,p);
      for(let j=1;j<rows.length;j++)for(let i=1;i<rows[j].length;i++){
        const a=rows[j-1][i-1],b=rows[j-1][i],c=rows[j][i-1],d=rows[j][i];
        this.triangle(a,b,c);this.triangle(b,d,c);
      }
    }
    ctx.putImageData(this.dest,X,Y);
    if(p.open<.012)return;
    const top=this.parts[0][0].filter(v=>Math.abs(v.q)<=13.0);
    const bottom=this.parts[1][0].filter(v=>Math.abs(v.q)<=13.0).reverse();
    ctx.save();
    const aperture=new Path2D();
    top.forEach((v,i)=>i?aperture.lineTo(v.px,v.py-.25):aperture.moveTo(v.px,v.py));
    for(const v of bottom)aperture.lineTo(v.px,v.py+.5);
    aperture.closePath();
    ctx.fillStyle='#210e0a';ctx.strokeStyle='rgba(45,13,5,.75)';ctx.lineWidth=.65;
    ctx.stroke(aperture);ctx.fill(aperture);ctx.clip(aperture);
    ctx.translate(MX+p.round*.95,MY+.12);ctx.rotate(.01);
    ctx.scale(1+.07*p.wide-.24*p.round,1);
    const drop=p.open*8.4;
    const grad=ctx.createLinearGradient(0,-.6,0,drop+.6);
    grad.addColorStop(0,'#170b08');grad.addColorStop(.7,'#391310');grad.addColorStop(1,'#260e0a');
    ctx.fillStyle=grad;ctx.fillRect(-24,-6,48,24);
    const tongueY=drop+1.9-p.tongue*2.1;
    ctx.fillStyle='#762f22';ctx.beginPath();ctx.ellipse(-.5,tongueY,7.0,2.7,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#a04a32';ctx.beginPath();ctx.ellipse(-2.0,tongueY-1.5,3.2,.55,-.06,0,Math.PI*2);ctx.fill();
    const teeth=ctx.createLinearGradient(-10,0,10,0);
    teeth.addColorStop(0,'#512e21');teeth.addColorStop(.2,'#ac8161');teeth.addColorStop(.49,'#e4bf94');
    teeth.addColorStop(.77,'#c89a71');teeth.addColorStop(1,'#532b1b');
    const y=Math.min(drop*.68,3.0*p.teeth)-.35-p.round*.5;
    ctx.fillStyle=teeth;ctx.beginPath();ctx.moveTo(-10.5,-3);ctx.lineTo(-9.8,y-1.6);
    ctx.bezierCurveTo(-8.2,y-1.0,-4.4,y+.1,.2,y);ctx.quadraticCurveTo(1.0,y-.4,1.4,y-.08);
    ctx.quadraticCurveTo(6.4,y-.2,9.1,y-1.3);ctx.lineTo(9.8,-3.2);ctx.closePath();ctx.fill();
    const shade=ctx.createLinearGradient(0,-.6,0,1.7);shade.addColorStop(0,'rgba(29,8,3,.76)');shade.addColorStop(1,'rgba(29,8,3,0)');
    ctx.fillStyle=shade;ctx.fillRect(-18,-4,36,10);ctx.restore();
  }
}
function eyelid(c,x,y,angle,w,h,b) {
  c.save();c.translate(x,y);c.rotate(angle);c.scale(w,h);
  const edge=1-.94*b;
  c.beginPath();c.moveTo(-1.04,0);c.bezierCurveTo(-.39,-1.15,.37,-1.54,1.025,.02);
  c.bezierCurveTo(.57,.78,-.36,.77,-1.04,0);c.closePath();c.clip();
  const skin=c.createLinearGradient(-1,0,1,0);
  ['#50210d','#b16434','#cc8044','#90421f','#471e10'].forEach((color,i)=>skin.addColorStop(i*.25,color));
  c.fillStyle=skin;c.beginPath();c.moveTo(-1.12,-1.85);c.lineTo(1.12,-1.85);c.lineTo(1.08,.04);
  c.bezierCurveTo(.44,.84-2.4*edge,-.4,.76-1.75*edge,-1.12,.03);c.closePath();c.fill();
  c.beginPath();c.moveTo(-1.09,0);c.bezierCurveTo(-.4,.76-1.75*edge,.44,.84-2.4*edge,1.06,.04);
  c.strokeStyle='#34150b';c.lineWidth=.16;c.stroke();
  c.restore();
}
class Portrait {
  constructor(image) {
    this.surface=document.createElement('canvas');this.surface.width=ART_W;this.surface.height=ART_H;
    this.c=this.surface.getContext('2d',{alpha:false,willReadFrequently:true});
    this.c.drawImage(image,0,0);this.image=image;this.mesh=new MouthMesh(this.c);
  }
  pose(p,blink=0){
    this.mesh.draw(this.c,p);
    this.c.drawImage(this.image,346,216,86,26,346,216,86,26);
    if(blink>.02){eyelid(this.c,367.5,228.5,-.02,13.8,6.2,blink);eyelid(this.c,414.5,230.0,.02,11.6,5.8,blink)}
    return this.surface;
  }
}

// BHARATHIYAR | Standing 9:16 articulated portrait (756 × 1344).
// White mundasu turban, curled handlebar mustache, dark buttoned coat, open cream notebook & brass dip pen.
class BodyStudio {
  constructor(art,canvas,maker,renderer){
    this.canvas=canvas;this.make=maker;this.art=art;
    this.engine=renderer||new BodyGPU(canvas);
    this.build();
  }
  build(){
    const make=this.make, art=this.art, engine=this.engine;
    const colors=(c,x1,y1,x2,y2,...stops)=>{
      const g=c.createLinearGradient(x1,y1,x2,y2);
      stops.forEach((k,i)=>g.addColorStop(i/(stops.length-1),k));return g;
    };
    const fill=(c,path,color)=>{c.fillStyle=color;c.fill(new Path2D(path))};
    const draw=(c,path,color,size)=>{c.strokeStyle=color;c.lineWidth=size;c.stroke(new Path2D(path))};

    const headPath='M376 107 L384 107 L396 112 L405 111 L413 116 L428 134 L437 142 L449 166 L453 191 L447 211 L447 217 L445 224 L434 243 L433 259 L429 275 L422 291 L416 300 L410 306 L392 314 L370 314 L350 305 L324 270 L322 268 L317 268 L302 249 L299 236 L292 222 L293 214 L289 199 L289 186 L302 157 L310 144 L338 120 L367 109 Z';
    const torso='M376 107 L384 107 L396 112 L405 111 L413 116 L437 142 L448 162 L453 191 L445 224 L434 243 L429 275 L416 299 L420 310 L420 319 L436 327 L436 329 L447 332 L449 335 L475 345 L502 359 L511 377 L512 389 L520 410 L523 436 L530 450 L536 480 L551 519 L556 522 L620 492 L624 496 L638 495 L640 497 L637 506 L599 570 L595 583 L570 603 L567 610 L567 621 L561 630 L558 644 L556 647 L554 646 L554 652 L542 666 L534 672 L528 673 L515 666 L500 650 L493 652 L492 659 L502 717 L520 884 L501 899 L500 959 L502 975 L497 998 L497 1010 L502 1043 L493 1064 L493 1118 L238 1118 L238 1064 L227 1038 L236 1003 L233 976 L242 951 L240 901 L230 896 L227 883 L223 883 L217 888 L210 880 L233 710 L248 628 L241 624 L207 618 L167 601 L157 583 L154 570 L152 544 L160 522 L166 488 L175 466 L178 444 L204 366 L209 358 L219 351 L306 312 L316 290 L324 282 L324 278 L318 272 L315 264 L302 249 L299 236 L292 222 L293 214 L289 199 L289 186 L302 157 L310 144 L335 122 L361 111 Z';
    const scribePath='M326 488 L329 488 L333 490 L375 531 L378 531 L384 534 L388 534 L399 543 L406 547 L408 549 L408 555 L410 558 L410 564 L409 565 L410 568 L415 571 L417 573 L418 577 L427 584 L432 593 L435 594 L435 597 L433 598 L417 589 L412 582 L408 583 L402 577 L401 579 L397 578 L390 583 L387 581 L383 587 L375 590 L374 593 L368 598 L358 599 L351 597 L342 597 L331 602 L326 602 L325 603 L313 602 L305 612 L290 613 L289 614 L289 619 L250 619 L229 615 L195 611 L183 608 L181 606 L172 604 L167 601 L155 578 L154 559 L152 552 L152 544 L158 529 L158 525 L160 522 L160 517 L163 505 L195 505 L256 521 L285 521 L289 522 L289 560 L290 561 L294 557 L293 555 L292 556 L291 555 L296 551 L293 554 L294 556 L300 551 L312 549 L320 543 L323 539 L331 534 L339 526 L347 524 L326 503 L322 494 L323 490 Z';
    const readerPath='M619 493 L622 493 L621 494 L623 496 L632 497 L639 500 L639 501 L596 574 L595 582 L590 588 L573 599 L569 603 L568 608 L566 611 L566 622 L564 626 L555 634 L552 641 L537 655 L533 655 L528 659 L524 659 L515 654 L499 639 L495 636 L493 636 L449 654 L416 662 L372 663 L371 658 L374 655 L372 644 L394 631 L401 625 L408 622 L428 607 L430 607 L433 604 L436 603 L437 601 L442 599 L471 578 L490 568 L511 540 L547 525 L551 522 L552 523 L553 522 L554 523 L558 522 L586 508 L588 508 L590 506 Z';
    const pagePath='M502 568 L528 520 L620 498 L594 562 L506 574 Z';
    const penTip='M428 588 L437 596.5 L433.5 599 L426 591 Z';
    this.headPath=headPath;

    const finishSurface=(name,c,w,h,x0,y0)=>{
      if(!['core','head','scribe','reader'].includes(name))return;
      const raw=c.getImageData(0,0,w,h),d=raw.data;
      // Soft teal despilling strictly on dark teal wall halo pixels (never white turban/veshti).
      for(let j=0;j<h;j++)for(let k=0;k<w;k++){
        const i=4*(j*w+k),y=y0+j,x=x0+k;
        if(!d[i+3])continue;
        if(d[i]<115&&d[i+1]>d[i]+5&&d[i+2]>d[i]+5&&y<1072){
          d[i+3]*=sat((14+d[i]-d[i+1])/9);
        }
        if(name==='core'){
          const detail=(Math.sin(x*.25+y*.17)+Math.sin(y*.65-x*.22)+Math.sin(y*.037+x*.121)+Math.sin(x*y*11))*.55;
          for(let a=0;a<3;a++)d[i+a]+=detail;
        }
      }
      // Trim tiny 1–2px dark coat edge pixels from hand/pen/notebook borders.
      if(name==='scribe'||name==='reader'){
        const alpha=new Uint8Array(w*h);
        for(let n=0;n<w*h;n++)alpha[n]=d[n*4+3];
        for(let pass=0;pass<2;pass++){
          const clear=[];
          for(let j=1;j<h-1;j++)for(let k=1;k<w-1;k++){
            const n=j*w+k;
            if(alpha[n]<10)continue;
            const onEdge=alpha[n-1]<120||alpha[n+1]<120||alpha[n-w]<120||alpha[n+w]<120;
            if(!onEdge)continue;
            const i=n*4,r=d[i],g=d[i+1],b=d[i+2],lm=(r+g+b)/3;
            const x=x0+k;
            if(name==='scribe'&&x<290)continue;
            const darkCoatRim=lm<84&&(b>=r-5)&&(r<88);
            if(darkCoatRim)clear.push(n);
          }
          for(const n of clear){alpha[n]=0;d[n*4+3]=0}
        }
      }
      // Soft vertical feather along the top sleeve cut of scribe so it merges seamlessly into core's upper sleeve.
      if(name==='scribe'){
        for(let k=0;k<w;k++){
          const x=x0+k;
          if(x>=286)continue;
          let top=-1;
          for(let j=0;j<48&&j<h;j++){
            if(d[4*(j*w+k)+3]>120){top=j;break}
          }
          if(top<0)continue;
          for(let j=top;j<Math.min(h,top+16);j++){
            const f=ease((j-top)/16);
            d[4*(j*w+k)+3]=Math.round(d[4*(j*w+k)+3]*f);
          }
        }
      }
      c.putImageData(raw,0,0);
    };

    const layer=(name,x,y,w,h,d,paint)=>{
      const surface=make(w,h),c=surface.getContext('2d',{willReadFrequently:true});c.translate(-x,-y);
      c.save();paint(c);c.restore();c.resetTransform();finishSurface(name,c,w,h,x,y);
      const nx=Math.ceil(w/d),ny=Math.ceil(h/d),verts=new Float32Array((nx+1)*(ny+1)*5);
      const index=new Uint16Array(nx*ny*6);
      for(let i=0,b=0,j=0;j<=ny;j++)for(let k=0;k<=nx;k++,i++){
        verts[i*5+2]=k/nx;verts[i*5+3]=j/ny;verts[i*5+4]=1;
        if(k<nx&&j<ny){index.set([i,i+1,i+nx+1,i+1,i+nx+2,i+nx+1],b);b+=6}
      }
      this[name]={x,y,w,h,surface,verts,index,nx,ny,name};
      engine.add(this[name]);
    };

    // Cleanly inpaint the muted teal-sage wall behind the moving standing figure.
    // Clean wall strip sampled strictly from x=645..664 (zero pillar or notebook overlap).
    layer('back',0,0,ART_W,ART_H,900,c=>{
      c.drawImage(art,0,0);
      const plate=make(ART_W,ART_H),m=plate.getContext('2d');
      fill(m,torso,'white');draw(m,torso,'white',24);
      fill(m,headPath,'white');draw(m,headPath,'white',24);
      const mask=m.getImageData(0,0,ART_W,ART_H).data;
      const artPlate=make(ART_W,ART_H),ag=artPlate.getContext('2d');
      ag.drawImage(art,0,0);
      const bank=ag.getImageData(0,0,ART_W,ART_H).data;
      const raw=c.getImageData(0,0,ART_W,ART_H),buf=raw.data;
      for(let y=0;y<1072;y++){
        let x=0;
        while(x<ART_W){
          if(!mask[(y*ART_W+x)*4+3]){x++;continue}
          const a=x;while(x<ART_W&&mask[(y*ART_W+x)*4+3])x++;
          const b=x-1;
          const lx=Math.max(0,a-6),rx=Math.min(ART_W-1,b+6);
          for(let k=a;k<=b;k++){
            const u=ease((k-a)/Math.max(1,b-a)),i=(y*ART_W+k)*4;
            const v=sat(Math.min(k-a,b-k)/24);
            const sx=645+((k*13+y*5)%19);
            const sy=Math.max(24,Math.min(1045,Math.floor(y*.96+12)));
            const sp=(sy*ART_W+sx)*4;
            const lp=(y*ART_W+lx)*4,rp=(y*ART_W+rx)*4;
            for(let q=0;q<3;q++){
              const edge=lerp(bank[lp+q],bank[rp+q],u);
              buf[i+q]=lerp(edge,bank[sp+q],v*.92);
            }
          }
        }
      }
      c.putImageData(raw,0,0);
    });

    // Top-left sunlit green foliage swaying gently in the breeze.
    layer('canopy',0,0,225,225,12,c=>{c.drawImage(this.back.surface,0,0)});

    // Standing body: dark charcoal buttoned coat, crisp white shirt collar, white gold-bordered veshti down to ankles.
    layer('core',140,100,510,1026,14,c=>{
      c.clip(new Path2D(torso));
      c.drawImage(art,0,0);

      // Reconstruct dark charcoal coat vertically behind the right hand, dip pen, and notebook.
      const om=make(ART_W,ART_H),oc=om.getContext('2d');
      fill(oc,scribePath,'white');draw(oc,scribePath,'white',4);
      fill(oc,penTip,'white');draw(oc,penTip,'white',3);
      fill(oc,readerPath,'white');draw(oc,readerPath,'white',4);
      const oMask=oc.getImageData(0,0,ART_W,ART_H).data;
      const artPlate=make(ART_W,ART_H),ag=artPlate.getContext('2d');
      ag.drawImage(art,0,0);
      const src=ag.getImageData(0,0,ART_W,ART_H).data;
      const raw=c.getImageData(0,0,510,1026),dst=raw.data;
      const isCoat=(x,y)=>{
        const i=(y*ART_W+x)*4,r=src[i],g=src[i+1],b=src[i+2];
        const lm=(r+g+b)/3;
        return lm<88&&(b>=r-8)&&(r<92);
      };
      for(let y=486;y<=666;y++){
        for(let x=286;x<=566;x++){
          if(!oMask[(y*ART_W+x)*4+3])continue;
          let uy=y;
          while(uy>410&&(oMask[(uy*ART_W+x)*4+3]||!isCoat(x,uy)))uy--;
          let dy=y;
          while(dy<740&&(oMask[(dy*ART_W+x)*4+3]||!isCoat(x,dy)))dy++;
          const uOk=isCoat(x,uy),dOk=isCoat(x,dy);
          if(!uOk&&!dOk)continue;
          const t=(y-uy)/Math.max(1,dy-uy);
          const di=((y-100)*510+(x-140))*4;
          const ui=(uy*ART_W+x)*4,bi=(dy*ART_W+x)*4;
          for(let q=0;q<3;q++){
            dst[di+q]=uOk&&dOk?lerp(src[ui+q],src[bi+q],t):dOk?src[bi+q]:src[ui+q];
          }
          dst[di+3]=255;
        }
      }
      c.putImageData(raw,0,0);

      // Clear protruding right side of the open notebook & ONLY the outer right elbow overhang over the teal wall
      // (stop at x=238 so the dark charcoal coat waist behind the cuff stays 100% intact).
      c.save();
      c.globalCompositeOperation='destination-out';
      c.beginPath();c.rect(552,485,100,120);c.clip();
      fill(c,readerPath,'white');draw(c,readerPath,'white',4);
      c.restore();

      c.save();
      c.globalCompositeOperation='destination-out';
      c.fillRect(146,552,102,76);
      c.restore();
      // Paint clean dark charcoal coat over the occluded cuff-button zone (x=248..292, y=552..626) matching y=635 below.
      fill(c,'M248 552 L292 552 L292 626 L248 626 Z',colors(c,248,590,292,590,'#1e2024','#1d1e22','#1b1b1c'));

      // Clear turban/head above shoulders and paint shaded neck/shadow strictly inside head ∩ torso
      // so jaw/head movement never exposes a bright white stripe behind the jawline.
      c.save();
      c.clip(new Path2D(headPath));
      c.save();c.globalCompositeOperation='destination-out';c.fillRect(280,100,190,184);c.restore();
      c.clip(new Path2D(torso));
      fill(c,'M326 284 L432 284 L420 322 L336 322 Z',colors(c,332,290,424,316,'#6e3a1c','#8f4b23','#5d3017'));
      c.restore();
    });

    // Head, white mundasu turban, forehead pottu, ears, handlebar mustache, mouth & chin.
    layer('head',284,102,176,220,5,c=>{c.clip(new Path2D(headPath));c.drawImage(art,0,0)});

    // Open cream paper notebook and left hand gripping its spine/underside.
    layer('reader',366,488,280,182,6,c=>{
      c.clip(new Path2D(readerPath));
      c.drawImage(art,0,0);
    });
    // Snapshot clean open cream right page (reader-local coordinates) for live ink strokes.
    this.folio=make(134,90);
    this.folio.getContext('2d').drawImage(this.reader.surface,128,4,134,90,0,0,134,90);
    this.pageClip=new Path2D(pagePath);

    // Right dark coat sleeve, white cuff, hand and vintage brass dip pen.
    layer('scribe',148,484,296,142,5,c=>{
      c.save();c.clip(new Path2D(scribePath));c.drawImage(art,0,0);c.restore();
      c.save();c.clip(new Path2D(penTip));c.drawImage(art,0,0);c.restore();
    });

    // Soft cast shadows attached to their own animated meshes.
    const shadow=(target,name,opacity,blur)=>{
      const part=this[target];
      layer(name,part.x,part.y,part.w,part.h,14,c=>{
        const {w,h}=part,dat=part.surface.getContext('2d').getImageData(0,0,w,h);
        const n=w*h,tmp=new Float32Array(n),map=new Float32Array(n),px=dat.data;
        for(let i=0;i<n;i++)map[i]=px[i*4+3];
        for(let j=0;j<3;j++){
          const d=2*blur+1;
          for(let y=0;y<h;y++){
            let sum=0;for(let x=-blur;x<w;x++){if(x+blur<w)sum+=map[y*w+x+blur];if(x>blur)sum-=map[y*w+x-blur-1];if(x>=0)tmp[y*w+x]=sum/d}
          }
          for(let x=0;x<w;x++){let sum=0;for(let y=-blur;y<h;y++){if(y+blur<h)sum+=tmp[(y+blur)*w+x];if(y>blur)sum-=tmp[(y-blur-1)*w+x];if(y>=0)map[y*w+x]=sum/d}}
        }
        for(let i=0;i<n;i++){px[i*4]=18;px[i*4+1]=18;px[i*4+2]=22;px[i*4+3]=opacity*map[i]}
        c.resetTransform();c.putImageData(dat,0,0);
      });
    };
    shadow('reader','bookShade',.30,4);
    shadow('scribe','quillShade',.28,4);
    layer('beardShade',320,278,128,60,10,c=>{
      c.filter='blur(5px)';
      fill(c,'M336 284 Q354 316 388 320 Q416 318 430 284 Z','rgba(28,16,12,.30)');
    });
  }

  map(part,fn){
    const m=part.verts;
    for(let k=0;k<m.length;k+=5){
      const x=part.x+m[k+2]*part.w,y=part.y+m[k+3]*part.h;
      const state=fn(x,y);
      m[k]=state[0];m[k+1]=state[1];m[k+4]=state[2]??1;
    }
    this.engine.draw(part);
  }
  eyes(face,gaze,blink,travel){
    const c=face.c;
    function eye(x,y,a,rx,ry){
      c.save();c.translate(x,y);c.rotate(a);c.scale(rx,ry);
      c.beginPath();c.moveTo(-.95,0);c.bezierCurveTo(-.42,-.81,.4,-1.38,.92,-.03);
      c.bezierCurveTo(.41,.59,-.31,.69,-.95,0);c.closePath();c.clip();
      c.globalAlpha=Math.min(1,gaze*3);
      const lit=c.createLinearGradient(-.94,.02,.98,0);
      ['#6c361c','#ddad84','#ffe2bd','#b78054','#632e16'].forEach((k,i)=>lit.addColorStop(.25*i,k));
      c.fillStyle=lit;c.fillRect(-2,-2,4,4);
      c.save();c.translate(.14+gaze*(-.16+travel*.14),-.12+.55*gaze);c.scale(1,rx/ry);
      const disc=(u,v,r,col)=>{c.fillStyle=col;c.beginPath();c.arc(u,v,r,0,Math.PI*2);c.fill()};
      disc(0,0,.373,'#32180d');disc(0,0,.305,'#673018');disc(.015,-.03,.242,'#180c06');disc(-.13,-.14,.072,'#ffeecc');
      c.restore();
      const lid=c.createLinearGradient(0,-.54,0,.39);
      lid.addColorStop(0,'#270f09');lid.addColorStop(.87,'rgba(54,19,10,0)');
      c.fillStyle=lid;c.fillRect(-2,-2,4,4);c.restore();
    }
    if(gaze>.01){eye(367.5,228.5,-.02,13.8,6.2);eye(414.5,230.0,.02,11.6,5.8)}
    const l=gaze*.52+(1-gaze*.52)*blink;
    if(l>.02){eyelid(c,367.5,228.5,-.02,13.8,6.2,l);eyelid(c,414.5,230.0,.02,11.6,5.8,l)}
  }
  frame(time,face,speech){
    const t=((time%12)+12)%12,cycle=t*Math.PI/6,s=Math.sin,co=Math.cos;
    const band=(a,b,c,d)=>ease((t-a)/(b-a))*(1-ease((t-c)/(d-c)));
    const wave=(a,b,c,d,dt)=>ease((t-a-dt)/(b-a))*(1-ease((t-c-dt)/(d-c)));
    const pulse=(a,w)=>bell((t-a)/w);

    const breath=.76*s(3*cycle)+.24*s(2*cycle);
    const focus=band(1.05,2.48,7.80,9.05);
    const gaze=band(.84,1.19,7.77,8.09);
    const bend=band(1.07,2.69,7.45,9.17);
    const gather=band(1.19,2.58,7.02,8.80);
    const ready=band(1.17,2.85,6.9,8.48);
    const hold=band(2.95,3.10,6.91,7.01);
    const roll=s(cycle*2)*.65+s(cycle)*.35;
    const lagging=wave(1.05,2.48,7.8,9.05,.20);

    // Subtle dignified standing breathing and weight shift; bare feet remain firmly planted.
    const lift=-2.8*breath+4.2*bend+1.6*roll;
    const sway=-3.6*bend-2.0*s(cycle)+1.0*s(3*cycle);

    const turn=(x,y,cx,cy,a,u,v)=>{
      const dx=x-cx,dy=y-cy;return [u+co(a)*dx-s(a)*dy,v+s(a)*dx+co(a)*dy];
    };
    function bone(x,y,ox,oy,ex,ey,p,q){
      const dx=ex-ox,dy=ey-oy,l=Math.hypot(dx,dy);
      const f=((x-ox)*dx+(y-oy)*dy)/(l*l),d=((y-oy)*dx-(x-ox)*dy)/l;
      const tx=q[0]-p[0],ty=q[1]-p[1],L=Math.hypot(tx,ty);
      const a=f<0?f*l/L:f>1?1+(f-1)*l/L:f;
      return [p[0]+tx*a-ty*d/L,p[1]+ty*a+tx*d/L];
    }
    const mix=(a,b,f)=>[lerp(a[0],b[0],f),lerp(a[1],b[1],f)];

    // Open cream notebook tilts slightly inward toward the dip pen nib while writing.
    const bx=536-22*gather+1.2*breath+.6*roll+sway*.55;
    const by=620+8*gather+lift*.65-1.1*s(cycle*2)*gather;
    const bookAngle=.032*gather+.005*s(3*cycle)-.016*pulse(7.65,.41);
    const book=(x,y)=>turn(x,y,536,620,bookAngle,bx,by);
    const read=(x,y)=>{
      const pt=book(x,y);
      pt.push(1+gather*.022);
      return pt;
    };

    // Writing motion locked directly to open cream page coordinates (slope ≈ -0.49).
    const pos=sat((t-3.04)/3.84);
    const progress=.48*sat((t-3.04)/1.60)+.52*sat((t-5.05)/1.81);
    const tap=pos*8.9*2*Math.PI+.72*s(pos*8*Math.PI);
    const travel=46*progress+hold*(2.2*s(tap)+.8*s(tap*2+.7)+.38*s(tap*3));
    const hover=band(4.64,4.83,4.89,5.08)*9+pulse(3.85,.072)*5+pulse(6.08,.09)*5;
    const mark=book(
      516+travel,
      564-.49*(travel+3)+hold*(2.0*co(tap)+1.1*co(2*tap+.9)+.5*s(3.37*tap))-hover
    );

    const penA=.05*ready+.026*hold*s(tap+.4)+.018*hold*s(5*cycle)-.04*pulse(1.75,.48)-.038*pulse(7.64,.51)+.012*breath;
    const tipX=lerp(436+sway*.65+.9*breath,mark[0],ready)+10*ready*(1-ready);
    const tipY=lerp(596+lift*.72-1.8*breath,mark[1],ready)-22*ready*(1-ready)-4*pulse(1.42,.34);
    const hand=(x,y)=>turn(x,y,436,596,penA,tipX,tipY);
    const wri=hand(296,574);
    const rightE=[174+sway*.5+ready*(8+progress*14),562+lift*.45-6*ready-5*ready*(1-ready)+.5*breath];

    // Shared upper-arm/torso transform: sleeve weight stops cleanly at x=240 so the coat waist never pinches.
    const corePos=(x,y)=>{
      const uw=1-ease((y-680)/410);
      const r=[x+sway*uw+breath*(x-376)*.010*uw,y+lift*uw+.005*(x-376)*bend*uw];
      const sh=[228+sway-1.1*breath,382+lift];
      const a=bone(x,y,228,382,174,562,sh,rightE);
      const g=ease((238-x)/28)*(1-ease((y-608)/28));
      const h=mix(r,a,g);
      h.push(1-.015*bend*uw);
      return h;
    };
    const write=(x,y)=>{
      const j=bone(x,y,174,562,296,574,rightE,wri),h=hand(x,y);
      const f=ease((x+.10*(y-560)-278)/48);
      const arm=mix(j,h,f);
      // Lock upper sleeve (y < 548, x < 238) cleanly onto core's exact transform so the elbow never splits.
      const upW=ease((548-y)/34)*ease((238-x)/28);
      const cPos=corePos(x,y);
      const p=mix(arm,cPos,upW);
      p.push(lerp(1+.018*ready,cPos[2],upW));
      return p;
    };

    const core=corePos;

    // Head pitch, yaw and tilt about the neck pivot with perspective depth on nose, cheeks and turban.
    const emph=.8*pulse(9.85,.22)+.54*pulse(10.89,.29);
    const nod=.21*focus+.032*emph+.009*s(3*cycle)+.022*hold*s(5*cycle);
    const yaw=-.095*focus-.022*s(cycle)+.05*progress*focus;
    const tilt=.062*focus+.010*roll+.014*emph;
    const headFollow=lagging-focus;
    const head=(x,y)=>{
      const h=y-238,dx=x-374;
      const turban=1-ease((y-175)/55);
      const cheek=bell((x-386)/75)*bell((y-232)/105);
      const z=20+cheek*54+12*bell((x-394)/16)*bell((y-252)/20)+8*turban;
      const xp=dx*co(yaw)+z*s(yaw);
      const zp=z*co(yaw)-dx*s(yaw);
      const yp=h*co(nod)+zp*s(nod);
      const persp=1+.00038*(zp*co(nod)-h*s(nod)-z);
      const xx=(xp*co(tilt)-yp*s(tilt))*persp,yy=(yp*co(tilt)+xp*s(tilt))*persp;
      const weight=1-turban*.25;
      return [374+xx+sway+4*focus-headFollow*1.5,
        238+yy+lift+focus*3.5+2*emph+headFollow*1.0,
        1-focus*(.018+.022*weight*cheek)];
    };

    let blink=0;
    for(const at of [.89,3.71,7.79,10.39]){
      const dt=t-at;if(dt>=0&&dt<.213)blink=dt<.078?ease(dt/.078):1-ease((dt-.09)/.123);
    }
    face.pose(speech||rest(),0);this.eyes(face,gaze,blink,progress);
    const hc=this.head.surface.getContext('2d');
    hc.save();hc.setTransform(1,0,0,1,-284,-102);hc.globalCompositeOperation='source-atop';
    hc.drawImage(face.surface,346,216,86,26,346,216,86,26);
    hc.save();hc.clip(new Path2D(this.headPath));
    hc.drawImage(face.surface,X,Y,W,H,X,Y,W,H);
    hc.restore();hc.restore();
    this.engine.update(this.head);

    // Draw dark fountain-pen ink strokes directly onto the open cream notebook page in lockstep with the nib.
    const rc=this.reader.surface.getContext('2d');
    rc.save();rc.resetTransform();rc.clearRect(128,4,134,90);rc.drawImage(this.folio,128,4);rc.restore();
    if(progress>0&&t<8.8){
      rc.save();rc.globalCompositeOperation='source-atop';rc.translate(-366,-488);
      rc.clip(this.pageClip);
      rc.strokeStyle='#2a201b';
      rc.globalAlpha=.78*band(3.04,3.12,7.77,8.75);rc.lineWidth=.95;rc.lineCap='round';
      rc.beginPath();
      let penDown=false;
      for(let time=3.04;time<=Math.min(t,6.88);time+=.01){
        const v=(time-3.04)/3.84,step=.48*sat((time-3.04)/1.6)+.52*sat((time-5.05)/1.81);
        const q=v*8.9*2*Math.PI+.72*s(v*8*Math.PI);
        const dx=46*step+2.2*s(q)+.8*s(2*q+.7)+.38*s(3*q);
        const px=516+dx,py=564-.49*(dx+3)+2.0*co(q)+1.1*co(2*q+.9)+.5*s(3.37*q);
        if(time>4.64&&time<5.08||Math.abs(time-3.85)<.09||Math.abs(time-6.08)<.095){penDown=false;continue}
        if(!penDown)rc.moveTo(px,py);else rc.lineTo(px,py);
        penDown=true;
      }
      rc.stroke();rc.restore();
    }
    this.engine.update(this.reader);

    this.engine.begin();
    this.map(this.back,(x,y)=>[x,y]);
    this.map(this.canopy,(x,y)=>{
      const a=bell(x/140)*bell(y/140)*ease(x/18)*ease(y/24)*(1-ease((x-165)/58))*(1-ease((y-165)/58));
      return [x+a*(2.6*s(3*cycle)+4.1*s(2*cycle)),y+a*2.9*s(3*cycle),1+a*.035*s(2*cycle)];
    });
    this.map(this.core,core);
    this.map(this.beardShade,(x,y)=>{const a=head(x,y);return [a[0]+2,a[1]+4]});
    this.map(this.head,head);
    this.map(this.bookShade,(x,y)=>{const a=read(x,y);return [a[0]+3+4*gather,a[1]+4+4*gather]});
    this.map(this.reader,read);
    this.map(this.quillShade,(x,y)=>{const a=write(x,y);return [a[0]+3,a[1]+4+3*ready]});
    this.map(this.scribe,write);
    this.engine.end();
  }
}
function bodyPose(t) {
  const u=t%12;
  if(u>9.03 && u<11.95)return previewPose((u-9.03)*1.16);
  return rest();
}

// WebGL renderer mapping native 756 × 1344 coordinates cleanly into clip space.
class BodyGPU {
  constructor(canvas){
    const gl=this.gl=canvas.getContext('webgl',{alpha:false,preserveDrawingBuffer:true,antialias:false});
    if(!gl)throw new Error('No WebGL context available');
    const program=this.program=gl.createProgram();
    const shader=(type,source)=>{
      const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(program,s);gl.deleteShader(s);
    };
    shader(gl.VERTEX_SHADER,'attribute vec2 a_pos;attribute vec2 a_uv;attribute float a_tone;varying vec2 uv;varying float tone;void main(){uv=a_uv;tone=a_tone;gl_Position=vec4(a_pos.x/378.-1.,1.-a_pos.y/672.,0.,1.);}');
    shader(gl.FRAGMENT_SHADER,'precision highp float;varying vec2 uv;varying float tone;uniform sampler2D image;void main(){vec4 tex=texture2D(image,uv);gl_FragColor=vec4(tex.rgb*tone,tex.a);}');
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    this.attrs=['a_pos','a_uv','a_tone'].map(k=>gl.getAttribLocation(program,k));
    this.attrs.forEach(k=>gl.enableVertexAttribArray(k));
    gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.disable(gl.DEPTH_TEST);
  }
  add(p){
    const gl=this.gl;
    p.tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,p.tex);
    for(const name of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,name,gl.CLAMP_TO_EDGE);
    for(const name of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,name,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,p.surface);
    p.vbo=gl.createBuffer();p.ibo=gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,p.ibo);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,p.index,gl.STATIC_DRAW);
  }
  update(p){const gl=this.gl;gl.bindTexture(gl.TEXTURE_2D,p.tex);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,p.surface)}
  begin(){this.gl.clear(this.gl.COLOR_BUFFER_BIT)}
  draw(p){
    const gl=this.gl;
    gl.bindTexture(gl.TEXTURE_2D,p.tex);gl.bindBuffer(gl.ARRAY_BUFFER,p.vbo);
    gl.bufferData(gl.ARRAY_BUFFER,p.verts,gl.DYNAMIC_DRAW);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,p.ibo);
    this.attrs.forEach((a,i)=>gl.vertexAttribPointer(a,i===2?1:2,gl.FLOAT,false,20,8*i));
    gl.drawElements(gl.TRIANGLES,p.index.length,gl.UNSIGNED_SHORT,0);
  }
  end(){}
}

class CPU{
  constructor(canvas){
    this.c=canvas.getContext('2d');this.buf=this.c.createImageData(378,672);
    this.out=this.buf.data;this.ink=new Uint8Array(378*672);this.pass=0;
  }
  add(p){this.update(p)}
  update(p){p.data=p.surface.getContext('2d').getImageData(0,0,p.w,p.h).data}
  begin(){this.ink.fill(0);this.pass=0}
  end(){this.c.putImageData(this.buf,0,0)}
  draw(p){
    if(p.name==='back'){if(!this.base){const c=this.c;c.drawImage(p.surface,0,0,378,672);this.base=c.getImageData(0,0,378,672).data}this.out.set(this.base);return}
    const half=p.verts.slice();for(let i=0;i<half.length;i+=5){half[i]*=.5;half[i+1]*=.5}const a=half,t=p.index,s=p.data,w=p.w,h=p.h,native=this.out,mask=this.ink,pass=++this.pass;
    for(let k=0;k<t.length;k+=3){
      const v=t[k]*5,b=t[k+1]*5,c=t[k+2]*5,ox=a[v],oy=a[v+1];
      const dx=a[b]-ox,dy=a[b+1]-oy,ex=a[c]-ox,ey=a[c+1]-oy,det=dx*ey-ex*dy;
      if(Math.abs(det)<.00001)continue;
      const x0=Math.max(0,Math.ceil(Math.min(ox,a[b],a[c])-.50001)),x1=Math.min(377,Math.floor(Math.max(ox,a[b],a[c])-.49999));
      const y0=Math.max(0,Math.ceil(Math.min(oy,a[b+1],a[c+1])-.50001)),y1=Math.min(671,Math.floor(Math.max(oy,a[b+1],a[c+1])-.49999));
      const fx=ey/det,fy=-ex/det,gx=-dy/det,gy=dx/det;
      const u=a[v+2]*w-.5,v0=a[v+3]*h-.5,u1=(a[b+2]-a[v+2])*w,u2=(a[c+2]-a[v+2])*w,v1=(a[b+3]-a[v+3])*h,v2=(a[c+3]-a[v+3])*h;
      for(let y=y0;y<=y1;y++){
        const q=(y+.5-oy);
        let f=(x0+.5-ox)*fx+q*fy,g=(x0+.5-ox)*gx+q*gy;
        for(let x=x0;x<=x1;x++,f+=fx,g+=gx){
          if(f<-.00002||g<-.00002||f+g>1.00002)continue;
          const z=y*378+x;if(mask[z]===pass)continue;mask[z]=pass;
          const U=Math.max(0,Math.min(w-1.001,u+f*u1+g*u2)),V=Math.max(0,Math.min(h-1.001,v0+f*v1+g*v2));
          const i=U|0,j=V|0,m=4*(j*w+i),n=m+4*w,dist=z*4;
          const aa=s[m+3],ba=s[m+7],ca=s[n+3],da=s[n+7];
          if(!(aa|ba|ca|da))continue;
          const ku=U-i,kv=V-j;
          const tl=(1-ku)*(1-kv)*aa/255,tr=ku*(1-kv)*ba/255,bl=(1-ku)*kv*ca/255,br=ku*kv*da/255;
          const backdrop=1-tl-tr-bl-br, light=a[v+4]+f*(a[b+4]-a[v+4])+g*(a[c+4]-a[v+4]);
          for(let q=0;q<3;q++){
            native[dist+q]=native[dist+q]*backdrop+light*(tl*s[m+q]+tr*s[m+4+q]+bl*s[n+q]+br*s[n+4+q]);
          }
        }
      }
    }
  }
}
