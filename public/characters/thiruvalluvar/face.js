// A textured 3D jaw and beard with an open lip seam, rendered on a small CPU canvas.
// Source coordinates are in the native 756 × 1344 standing 9:16 portrait.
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

// Each row terminates at the lip line. The jaw rotates about the hinge, and
// the beard is attached with softer weights and a short inertial delay.
// Scaled cleanly to the standing 756 × 1344 portrait (lip center at 396.5, 271.2).
const W=164, H=200, X=314, Y=236;
const MX=396.5, MY=271.2;
const seam=x=>MY-.012*(x-MX)+.20*bell((x-MX)/2.8)-.24*bell((x-391)/3.5)+.32*bell((x-402)/3.5);
function vertex(x,y,lower){
  const q=x-MX, h=y-seam(x), u=q/13.2;
  const rim=Math.pow(Math.max(0,1-u*u),.78);
  const jaw=ease((h-.7)/18.5), hair=ease((h-22)/70);
  const weight=(1-ease((Math.abs(q+.04*h)-25)/42))*(1-ease((y-330)/96));
  const lip=bell(h/12)*bell(q/20);
  const z=43+13*bell(q/46)-15*hair; // forward distance from the hinge
  return {x,y,q,h,u,rim,jaw,hair,weight,lip,z,lower,px:x,py:y};
}
function articulate(v,p) {
  const {q,h,rim,jaw,lip,z,lower,hair,weight}=v;
  const protrude=(2.7*p.round-.7*p.wide)*lip;
  const pull=(p.wide*.12-p.round*.32)*q*lip;
  let down=-1.05*rim*p.open*bell(h/6.5), back=0;
  if(lower){
    const theta=.154*lerp(p.open,p.lag,hair*.86);
    const st=Math.sin(theta),ct=Math.cos(theta),dy=v.y-235;
    const w=lerp(rim,.70-.22*hair,jaw)*weight;
    down=(z*st+dy*(ct-1))*w;
    back=(dy*st+z*(1-ct))*w;
  }
  v.px=v.x+pull+.30*protrude-.16*back+down*.03;
  v.py=v.y+down-.012*pull+.06*protrude;
}
class MouthMesh{
  constructor(ctx){
    this.base=ctx.getImageData(X,Y,W,H);
    this.dest=ctx.createImageData(W,H); this.source=this.base.data; this.out=this.dest.data;
    this.parts=[];
    for(const lower of [false,true]){
      const rows=[];
      for(let j=0;j<=(lower?36:10);j++){
        const row=[];
        for(let x=X;x<=X+W;x+=2){
          const seamY=seam(x);
          const u=lower?Math.pow(j/36,1.45):j/10;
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
    const top=this.parts[0][0].filter(v=>Math.abs(v.q)<=12.8);
    const bottom=this.parts[1][0].filter(v=>Math.abs(v.q)<=12.8).reverse();
    ctx.save();
    const aperture=new Path2D();
    top.forEach((v,i)=>i?aperture.lineTo(v.px,v.py-.25):aperture.moveTo(v.px,v.py));
    for(const v of bottom)aperture.lineTo(v.px,v.py+.5);
    aperture.closePath();
    ctx.fillStyle='#210e0a';ctx.strokeStyle='rgba(45,13,5,.75)';ctx.lineWidth=.65;
    ctx.stroke(aperture);ctx.fill(aperture);ctx.clip(aperture);
    ctx.translate(MX+p.round*1.05,MY+.15);ctx.rotate(-.012);
    ctx.scale(1+.07*p.wide-.24*p.round,1);
    const drop=p.open*8.6;
    const grad=ctx.createLinearGradient(0,-.6,0,drop+.6);
    grad.addColorStop(0,'#170b08');grad.addColorStop(.7,'#391310');grad.addColorStop(1,'#260e0a');
    ctx.fillStyle=grad;ctx.fillRect(-24,-6,48,24);
    const tongueY=drop+2.0-p.tongue*2.2;
    ctx.fillStyle='#762f22';ctx.beginPath();ctx.ellipse(-.6,tongueY,7.0,2.8,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#a04a32';ctx.beginPath();ctx.ellipse(-2.2,tongueY-1.6,3.2,.55,-.08,0,Math.PI*2);ctx.fill();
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
    this.c.drawImage(this.image,346,214,88,24,346,214,88,24);
    if(blink>.02){eyelid(this.c,367.5,227.5,-.04,13.6,6.1,blink);eyelid(this.c,413.5,226.4,-.03,11.6,5.8,blink)}
    return this.surface;
  }
}

// KURAL | Standing 9:16 articulated portrait. Units are native art pixels (756 × 1344).
// Joint transforms are projected into screen space after depth and skinning.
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

    // Pixel-verified SVG contours extracted from the 756 × 1344 standing portrait.
    const hair='M350 85 L356 87 L375 86 L379 88 L392 100 L394 105 L402 113 L404 128 L410 132 L417 141 L417 157 L426 166 L429 172 L429 179 L437 197 L435 207 L441 214 L434 240 L434 251 L438 258 L437 273 L441 278 L442 283 L445 285 L447 296 L454 299 L451 301 L452 307 L450 309 L449 317 L449 324 L452 327 L453 326 L449 331 L455 345 L453 350 L448 350 L446 352 L446 369 L441 373 L444 375 L441 374 L439 376 L441 378 L439 380 L441 389 L438 390 L438 393 L434 397 L429 408 L428 407 L425 410 L421 421 L427 405 L425 402 L414 412 L414 418 L410 416 L406 420 L405 428 L402 425 L395 426 L393 424 L395 421 L393 419 L389 425 L387 422 L389 417 L387 415 L378 424 L384 415 L380 411 L371 410 L370 406 L365 401 L362 401 L360 396 L355 392 L355 386 L357 384 L355 380 L353 381 L350 376 L347 381 L348 383 L346 383 L343 379 L342 370 L344 364 L338 355 L339 350 L337 347 L337 336 L339 334 L330 330 L332 326 L330 315 L313 314 L308 317 L304 317 L313 313 L320 304 L319 288 L310 283 L309 272 L311 268 L305 264 L302 259 L302 253 L306 247 L294 236 L295 203 L299 197 L297 190 L298 181 L306 172 L311 160 L318 155 L318 153 L307 143 L307 131 L309 125 L316 117 L319 110 L329 104 L340 89 Z';
    const torso='M350 85 L375 86 L382 90 L402 113 L404 128 L417 141 L417 157 L429 172 L429 178 L437 198 L435 207 L441 214 L435 234 L434 250 L438 259 L437 273 L443 284 L443 299 L447 305 L447 323 L454 327 L462 327 L472 336 L502 347 L506 356 L550 398 L549 410 L535 455 L545 490 L551 525 L563 554 L568 555 L588 547 L600 549 L613 557 L617 576 L617 586 L612 591 L567 609 L563 627 L556 629 L551 634 L548 643 L538 645 L530 654 L539 740 L557 848 L560 881 L554 882 L542 891 L543 923 L522 941 L508 945 L501 950 L503 969 L497 998 L497 1011 L502 1044 L500 1064 L500 1122 L235 1122 L235 1064 L226 1039 L235 999 L233 976 L241 950 L242 926 L232 914 L232 889 L229 878 L232 852 L225 830 L232 788 L226 759 L226 746 L236 717 L231 677 L243 655 L241 634 L251 612 L247 606 L215 608 L184 599 L170 599 L161 592 L155 570 L157 539 L165 514 L172 477 L188 437 L194 398 L205 373 L217 358 L228 349 L303 318 L314 312 L320 304 L319 288 L310 283 L311 268 L302 259 L302 253 L306 247 L294 236 L295 203 L299 197 L297 186 L311 160 L318 155 L307 143 L309 125 L319 110 L331 102 L340 89 Z';
    const scribePath='M333 493 L339 494 L341 496 L341 499 L345 501 L346 504 L377 533 L383 534 L387 536 L388 538 L396 543 L401 542 L406 547 L407 554 L410 558 L410 562 L407 566 L416 574 L439 602 L424 592 L410 580 L407 580 L400 571 L399 572 L400 580 L398 582 L392 583 L386 579 L384 585 L380 588 L375 589 L370 596 L362 598 L352 597 L351 596 L342 596 L335 600 L324 601 L323 602 L314 600 L306 596 L302 597 L301 596 L298 597 L294 596 L290 598 L284 598 L279 600 L274 600 L266 602 L263 604 L241 604 L240 605 L239 604 L197 604 L184 599 L180 599 L179 598 L177 599 L165 595 L159 586 L155 570 L157 540 L165 515 L178 510 L183 512 L187 512 L205 517 L222 520 L230 529 L230 532 L228 536 L229 538 L248 547 L253 546 L255 549 L260 548 L276 554 L281 554 L302 548 L306 549 L307 546 L309 547 L311 544 L314 546 L319 539 L321 541 L322 539 L324 539 L326 537 L325 535 L322 535 L323 534 L325 534 L327 532 L328 533 L330 532 L334 528 L341 525 L342 524 L341 523 L343 524 L347 523 L348 525 L351 525 L354 527 L356 526 L335 505 L330 503 L330 497 Z';
    const readerPath='M534 455 L536 457 L537 464 L539 468 L539 472 L545 491 L545 495 L547 500 L547 507 L548 508 L549 518 L551 522 L551 525 L553 531 L561 546 L563 554 L565 556 L584 548 L596 548 L611 555 L614 559 L615 570 L617 577 L617 586 L615 589 L605 594 L567 609 L565 611 L565 624 L563 627 L560 629 L554 630 L551 634 L550 640 L547 643 L538 645 L531 653 L530 652 L523 652 L520 654 L521 655 L519 657 L508 652 L492 647 L490 645 L487 645 L475 651 L473 650 L469 651 L465 653 L461 657 L458 656 L457 657 L458 658 L456 659 L453 660 L450 659 L447 661 L448 662 L447 661 L443 662 L438 665 L429 668 L423 672 L420 672 L412 676 L406 677 L404 681 L404 687 L405 688 L405 696 L407 700 L405 704 L406 705 L405 706 L407 711 L407 715 L402 719 L399 718 L396 714 L396 710 L398 707 L397 700 L400 694 L399 693 L399 686 L398 685 L399 683 L398 680 L395 677 L392 677 L387 674 L382 667 L379 665 L380 658 L377 654 L377 650 L376 649 L376 640 L383 633 L398 626 L403 625 L408 622 L418 619 L430 613 L435 612 L467 598 L474 596 L479 593 L486 591 L491 588 L493 588 L495 586 L495 573 L496 572 L498 554 L506 528 L506 525 L508 521 L508 518 L513 504 L513 501 Z';
    const palm='M375 650 L376 637 L389 629 L446 607 L520 576 L584 548 L598 546 L612 553 L620 567 L620 584 L615 591 L552 618 L470 653 L406 680 L389 680 L377 670 L375 657 Z';
    const stylusTip='M433 595 L441.5 603.5 L438.5 605.5 L431 598 Z';
    this.hair=hair;

    const finishSurface=(name,c,w,h,x0,y0)=>{
      if(!['core','head','scribe','reader'].includes(name))return;
      const raw=c.getImageData(0,0,w,h),d=raw.data;
      // Soft teal despilling strictly on dark teal silhouette pixels (never cool-white veshti folds).
      for(let j=0;j<h;j++)for(let k=0;k<w;k++){
        const i=4*(j*w+k),y=y0+j,x=x0+k;
        if(!d[i+3])continue;
        if(d[i]<115&&d[i+1]>d[i]+5&&d[i+2]>d[i]+5&&y<1072){
          d[i+3]*=sat((14+d[i]-d[i+1])/9);
        }
        if(name==='core'){
          const detail=(Math.sin(x*.25+y*.17)+Math.sin(y*.65-x*.22)+Math.sin(y*.037+x*.121)+Math.sin(x*y*11))*.65;
          for(let a=0;a<3;a++)d[i+a]+=detail;
        }
      }
      // Trim tiny 1–2px white-cloth edge anti-aliasing fringes on hand/stylus/leaf layers.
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
            const x=x0+k,y=y0+j;
            const whiteRim=lm>132&&(r-b)<62&&(r-g)<32;
            const skip=name==='scribe'&&x<248;
            if(whiteRim&&!skip)clear.push(n);
          }
          for(const n of clear){alpha[n]=0;d[n*4+3]=0}
        }
      }
      // Soft vertical feather along the top bicep cut of scribe so it merges seamlessly into core's upper arm.
      if(name==='scribe'){
        for(let k=0;k<w;k++){
          const x=x0+k;
          if(x>=238)continue;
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

    // Inpaint the shaded teal plaster wall behind the moving standing figure.
    // The sunlit sandstone floor and bare feet (y >= 1072) stay completely planted.
    layer('back',0,0,ART_W,ART_H,900,c=>{
      c.drawImage(art,0,0);
      const plate=make(ART_W,ART_H),m=plate.getContext('2d');
      fill(m,torso,'white');draw(m,torso,'white',24);
      fill(m,hair,'white');draw(m,hair,'white',24);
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
            const sx=628+((k*13+y*5)%24);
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

    // Top-left sunlit green foliage softly swaying in the breeze.
    layer('canopy',0,0,225,225,12,c=>{c.drawImage(this.back.surface,0,0)});

    // Standing torso, bare shoulders, draped white angavastram/veshti down to ankles.
    // Behind the beard, right hand/stylus, and palm leaf/cord, occluded fabric is reconstructed.
    layer('core',140,80,490,1044,14,c=>{
      c.clip(new Path2D(torso));
      c.drawImage(art,0,0);

      // Reconstruct diagonal white drape pleats behind the right hand, stylus, cord & left palm leaf.
      const om=make(ART_W,ART_H),oc=om.getContext('2d');
      fill(oc,scribePath,'white');draw(oc,scribePath,'white',4);
      fill(oc,stylusTip,'white');draw(oc,stylusTip,'white',3);
      fill(oc,readerPath,'white');draw(oc,readerPath,'white',4);
      fill(oc,palm,'white');draw(oc,palm,'white',4);
      const oMask=oc.getImageData(0,0,ART_W,ART_H).data;
      const artPlate=make(ART_W,ART_H),ag=artPlate.getContext('2d');
      ag.drawImage(art,0,0);
      const src=ag.getImageData(0,0,ART_W,ART_H).data;
      const raw=c.getImageData(0,0,490,1044),dst=raw.data;
      const isCloth=(x,y)=>{
        const i=(y*ART_W+x)*4,r=src[i],g=src[i+1],b=src[i+2];
        return (r-b)<45&&((r+g+b)/3)>110;
      };
      const slope=-0.22;
      for(let y=476;y<=730;y++){
        const leftEdge=y<554?255:248;
        const rightEdge=Math.min(y>645?530:500,Math.floor(474+(y-476)*0.22));
        for(let x=leftEdge;x<=rightEdge;x++){
          if(!oMask[(y*ART_W+x)*4+3])continue;
          let uy=y,ux=x;
          while(uy>385&&(oMask[(uy*ART_W+Math.round(ux))*4+3]||!isCloth(Math.max(248,Math.min(550,Math.round(ux))),uy))){
            uy--;ux-=slope;if(ux<248||ux>545)break;
          }
          const uxi=Math.max(0,Math.min(ART_W-1,Math.round(ux))),uyi=Math.max(0,Math.min(ART_H-1,uy));
          let dy=y,dx=x;
          while(dy<800&&(oMask[(dy*ART_W+Math.round(dx))*4+3]||!isCloth(Math.max(248,Math.min(550,Math.round(dx))),dy))){
            dy++;dx+=slope;if(dx<248||dx>545)break;
          }
          const dxi=Math.max(0,Math.min(ART_W-1,Math.round(dx))),dyi=Math.max(0,Math.min(ART_H-1,dy));
          const uOk=isCloth(uxi,uyi),dOk=isCloth(dxi,dyi);
          if(!uOk&&!dOk)continue;
          const t=(y-uyi)/Math.max(1,dyi-uyi);
          const di=((y-80)*490+(x-140))*4;
          const ui=(uyi*ART_W+uxi)*4,bi=(dyi*ART_W+dxi)*4;
          for(let q=0;q<3;q++){
            dst[di+q]=uOk&&dOk?lerp(src[ui+q],src[bi+q],t):dOk?src[bi+q]:src[ui+q];
          }
          dst[di+3]=255;
        }
      }
      c.putImageData(raw,0,0);

      // Clear the protruding right side of the palm leaf & left hand from core so no ghost sits behind reader.
      c.save();
      c.globalCompositeOperation='destination-out';
      c.beginPath();c.rect(534,445,110,206);c.clip();
      fill(c,readerPath,'white');draw(c,readerPath,'white',2);
      fill(c,palm,'white');draw(c,palm,'white',2);
      c.restore();

      // Also clean the tiny shadowed skin crescent under the left palm cuff (x=502..534, y=632..662) using cloth directly below.
      const fix=c.getImageData(362,552,32,30),fd=fix.data;
      for(let dy=0;dy<30;dy++)for(let dx=0;dx<32;dx++){
        const wx=502+dx,wy=632+dy,si=(wy*ART_W+wx)*4;
        if(!oMask[si+3]||src[si]-src[si+2]<48)continue;
        const bi=((Math.min(698,wy+34))*ART_W+wx)*4,di=(dy*32+dx)*4;
        if(src[bi]-src[bi+2]<42){
          fd[di]=src[bi];fd[di+1]=src[bi+1];fd[di+2]=src[bi+2];fd[di+3]=255;
        }
      }
      c.putImageData(fix,362,552);

      // Clear the lower right elbow overhang on core so zero ghost elbow or outline sliver peeks out below scribe.
      c.save();
      c.globalCompositeOperation='destination-out';
      c.beginPath();c.rect(148,554,102,62);c.clip();
      fill(c,scribePath,'white');draw(c,scribePath,'white',10);
      c.restore();

      // Clear head/beard area above shoulders and fill occluded neck skin & shaded drape strictly inside beard ∩ torso.
      // Colors match the actual shadowed shoulder drape (#aa9c99 / #918380 / #9a8982) so nothing bright pops out when nodding.
      c.save();
      c.clip(new Path2D(hair));
      c.save();c.globalCompositeOperation='destination-out';c.fillRect(280,75,190,255);c.restore();
      c.clip(new Path2D(torso));
      fill(c,'M318 320 L432 320 L382 432 L318 432 Z',colors(c,326,324,388,412,'#b86a34','#994c22','#7d3a17'));
      fill(c,'M432 328 L468 334 L468 432 L382 432 Z',colors(c,430,332,462,408,'#aa9c99','#918380','#a19089'));
      c.restore();
    });

    // Head, hair bun, ears, face and long beard. Receives live eye/mouth pixels each frame.
    layer('head',286,78,176,356,5,c=>{c.clip(new Path2D(hair));c.drawImage(art,0,0)});

    // Left arm, wrist, hand, thumb, tied palm-leaf manuscript and hanging tassel cord.
    layer('reader',370,450,256,276,6,c=>{
      c.clip(new Path2D(readerPath));
      c.drawImage(art,0,0);
    });
    // Snapshot clean palm-leaf writing surface (in reader-local coordinates) for live ink strokes.
    this.folio=make(246,136);
    this.folio.getContext('2d').drawImage(this.reader.surface,4,94,246,136,0,0,246,136);

    // Right forearm, hand and brass stylus (extended 2px at sharp stylus tip).
    layer('scribe',150,488,296,122,5,c=>{
      const m=new Path2D(scribePath);
      c.save();c.clip(m);c.drawImage(art,0,0);c.restore();
      c.save();c.clip(new Path2D(stylusTip));c.drawImage(art,0,0);c.restore();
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
        for(let i=0;i<n;i++){px[i*4]=44;px[i*4+1]=24;px[i*4+2]=19;px[i*4+3]=opacity*map[i]}
        c.resetTransform();c.putImageData(dat,0,0);
      });
    };
    shadow('reader','bookShade',.28,4);
    shadow('scribe','quillShade',.26,4);
    layer('beardShade',312,294,152,148,10,c=>{
      c.filter='blur(5px)';
      fill(c,'M326 306 Q320 368 344 398 Q376 428 408 426 Q436 408 448 368 L442 308 Z','rgba(50,20,10,.30)');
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
    if(gaze>.01){eye(367.5,227.5,-.04,13.6,6.1);eye(413.5,226.4,-.03,11.6,5.8)}
    const l=gaze*.52+(1-gaze*.52)*blink;
    if(l>.02){eyelid(c,367.5,227.5,-.04,13.6,6.1,l);eyelid(c,413.5,226.4,-.03,11.6,5.8,l)}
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

    // Subtle dignified standing breathing and weight shift; feet stay firmly planted.
    const lift=-2.8*breath+4.2*bend+1.6*roll;
    const sway=-4.0*bend-2.2*s(cycle)+1.1*s(3*cycle);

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

    // Palm-leaf manuscript gently rises and tilts toward the poet's gaze while writing.
    // Pivot sits at his left hand grip (524, 608).
    const bx=524-3*gather+1.2*breath+.6*roll+sway*.55;
    const by=608-14*gather+lift*.65-1.1*s(cycle*2)*gather;
    const bookAngle=.045*gather+.005*s(3*cycle)-.018*pulse(7.65,.41);
    const book=(x,y)=>turn(x,y,524,608,bookAngle,bx,by);

    // Keep top of left arm smoothly anchored to the draped left shoulder edge.
    const leftTop=[534+sway*.72+.8*breath,462+lift*.88];
    const leftGrip=book(528,556);
    const read=(x,y)=>{
      const h=book(x,y);
      // Slight gentle pendulum sway on the hanging tassel cord.
      if(x<415&&y>655){
        const d=ease((y-655)/55);
        h[0]+=d*(4.5*gather+4.2*pulse(2.5,.25)-3.2*pulse(2.93,.25)-3.6*pulse(8.76,.31)+2.2*pulse(9.22,.25)+1.3*s(3*cycle));
      }
      // Smoothly blend the upper arm (y < 548) into the torso shoulder anchor.
      const w=ease((552-y)/85)*ease((x-492)/42);
      const j=bone(x,y,534,462,528,556,leftTop,leftGrip);
      const pt=mix(h,j,w);
      pt.push(1+gather*.026*(1-w));
      return pt;
    };

    // Writing motion defined directly in palm-leaf coordinates (slope ≈ -0.408).
    const pos=sat((t-3.04)/3.84);
    const progress=.48*sat((t-3.04)/1.60)+.52*sat((t-5.05)/1.81);
    const tap=pos*8.9*2*Math.PI+.72*s(pos*8*Math.PI);
    const travel=54*progress+hold*(2.5*s(tap)+.9*s(tap*2+.7)+.4*s(tap*3));
    const hover=band(4.64,4.83,4.89,5.08)*10+pulse(3.85,.072)*5+pulse(6.08,.09)*5.5;
    const mark=book(
      428+travel,
      633-.408*(travel+4)+hold*(2.1*co(tap)+1.2*co(2*tap+.9)+.55*s(3.37*tap))-hover
    );

    const penA=.05*ready+.028*hold*s(tap+.4)+.020*hold*s(5*cycle)-.045*pulse(1.75,.48)-.042*pulse(7.64,.51)+.012*breath;
    const tipX=lerp(440.5+sway*.65+.9*breath,mark[0],ready)+10*ready*(1-ready);
    const tipY=lerp(603.5+lift*.72-1.8*breath,mark[1],ready)-24*ready*(1-ready)-4*pulse(1.42,.34);
    const hand=(x,y)=>turn(x,y,440.5,603.5,penA,tipX,tipY);
    const wri=hand(296,574);
    const rightE=[174+sway*.5+ready*(6+progress*12),562+lift*.45-5*ready-5*ready*(1-ready)+.5*breath];

    // Shared upper-arm/torso transform so scribe's bicep seam stays locked identically to core().
    const corePos=(x,y)=>{
      const uw=1-ease((y-680)/410);
      const r=[x+sway*uw+breath*(x-376)*.010*uw,y+lift*uw+.005*(x-376)*bend*uw];
      const sh=[228+sway-1.1*breath,382+lift];
      const a=bone(x,y,228,382,174,562,sh,rightE);
      const g=ease((250-x)/36)*(1-ease((y-608)/48));
      const h=mix(r,a,g);
      h.push(1-.015*bend*uw);
      return h;
    };
    const write=(x,y)=>{
      const j=bone(x,y,174,562,296,574,rightE,wri),h=hand(x,y);
      const f=ease((x+.10*(y-560)-258)/54);
      const arm=mix(j,h,f);
      // Lock upper arm (y < 556, x < 246) cleanly onto core's exact transform so the bicep never splits or steps.
      const upW=ease((556-y)/36)*ease((246-x)/34);
      const cPos=corePos(x,y);
      const p=mix(arm,cPos,upW);
      p.push(lerp(1+.018*ready,cPos[2],upW));
      return p;
    };

    // Standing body: upper chest/shoulders breathe and bend gently; legs taper to exact 0 motion above ankles.
    const core=corePos;

    // Skull pitch, yaw, tilt with perspective depth separating nose, cheeks, hair bun and lagging beard.
    const emph=.8*pulse(9.85,.22)+.54*pulse(10.89,.29);
    const nod=.215*focus+.032*emph+.009*s(3*cycle)+.022*hold*s(5*cycle);
    const yaw=-.105*focus-.024*s(cycle)+.042*progress*focus;
    const tilt=.068*focus+.010*roll+.015*emph;
    const beardFollow=lagging-focus;
    const head=(x,y)=>{
      const h=y-238,dx=x-378;
      const b=ease((y-275)/130),bun=1-ease((y-135)/55);
      const cheek=bell((x-388)/75)*bell((y-230)/110);
      const z=20+cheek*56+12*bell((x-396)/16)*bell((y-246)/20)-22*bun+35*b;
      const xp=dx*co(yaw)+z*s(yaw);
      const zp=z*co(yaw)-dx*s(yaw);
      const yp=h*co(nod)+zp*s(nod);
      const persp=1+.00038*(zp*co(nod)-h*s(nod)-z);
      const xx=(xp*co(tilt)-yp*s(tilt))*persp,yy=(yp*co(tilt)+xp*s(tilt))*persp;
      const weight=1-b*.65;
      return [378+xx+sway+4*focus+b*(11*focus-8*beardFollow+s(3*cycle)*1.3),
        238+yy+lift+focus*4-b*focus*3.5+2*emph+3*b*beardFollow,
        1-focus*(.020+.024*weight*cheek)];
    };

    let blink=0;
    for(const at of [.89,3.71,7.79,10.39]){
      const dt=t-at;if(dt>=0&&dt<.213)blink=dt<.078?ease(dt/.078):1-ease((dt-.09)/.123);
    }
    face.pose(speech||rest(),0);this.eyes(face,gaze,blink,progress);
    const hc=this.head.surface.getContext('2d');
    hc.save();hc.setTransform(1,0,0,1,-286,-78);hc.globalCompositeOperation='source-atop';
    hc.drawImage(face.surface,346,214,88,24,346,214,88,24);
    hc.save();hc.clip(new Path2D(this.hair));
    hc.drawImage(face.surface,X,Y,W,H,X,Y,W,H);
    hc.restore();hc.restore();
    this.engine.update(this.head);

    // Draw calligraphic ink inscription onto the palm leaf in lockstep with the stylus tip.
    const rc=this.reader.surface.getContext('2d');
    rc.save();rc.resetTransform();rc.clearRect(4,94,246,136);rc.drawImage(this.folio,4,94);rc.restore();
    if(progress>0&&t<8.8){
      rc.save();rc.globalCompositeOperation='source-atop';rc.translate(-370,-450);rc.strokeStyle='#563015';
      rc.globalAlpha=.72*band(3.04,3.12,7.77,8.75);rc.lineWidth=.88;rc.lineCap='round';
      rc.beginPath();
      let penDown=false;
      for(let time=3.04;time<=Math.min(t,6.88);time+=.01){
        const v=(time-3.04)/3.84,step=.48*sat((time-3.04)/1.6)+.52*sat((time-5.05)/1.81);
        const q=v*8.9*2*Math.PI+.72*s(v*8*Math.PI);
        const dx=54*step+2.5*s(q)+.9*s(2*q+.7)+.4*s(3*q);
        const px=428+dx,py=633-.408*(dx+4)+2.1*co(q)+1.2*co(2*q+.9)+.55*s(3.37*q);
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
    this.map(this.beardShade,(x,y)=>{const a=head(x,y);return [a[0]+3,a[1]+4]});
    this.map(this.head,head);
    this.map(this.bookShade,(x,y)=>{const a=read(x,y);return [a[0]+3+4*gather,a[1]+4+6*gather]});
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
