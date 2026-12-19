'use strict';
const el=id=>document.getElementById(id);
const localToken=document.querySelector('meta[name=studio]').content;
const activeCharacter=document.querySelector('meta[name=character]')?.content||'bharathiyar';
for(const link of document.querySelectorAll('#switcher .avatar')){
  if(link.dataset.char===activeCharacter)link.setAttribute('aria-current','page');
  else link.removeAttribute('aria-current');
}
async function post(path,data={},signal){
  const headers={'Content-Type':'application/json'};
  if(localToken)headers['x-studio']=localToken;
  const r=await fetch('/'+path,{method:'POST',headers,body:JSON.stringify(data),signal});
  const d=await r.json();if(!r.ok)throw Error(d.error||'Could not open the voice studio.');return d;
}

const stage=el('stage'), pic=el('picture'), paint=pic.getContext('2d',{alpha:false}), art=el('art'), mic=el('mic'), errBox=el('err');
let studio, scene, rig, bodyTime=0, mode='idle', ready=false, current=null, epoch=0, prev=0, drawOnce=true, errTimer=0;
let userLang='auto', userVoice='Charon';

function setMicState(state,label){
  clearTimeout(errTimer);
  mic.dataset.state=state;
  const active=state==='connecting'||state==='reconnecting'||state==='live';
  mic.setAttribute('aria-pressed',String(active));
  mic.setAttribute('aria-label',label||({
    idle:'Start live listening',
    preview:'Start live listening',
    connecting:'Cancel connection',
    reconnecting:'Cancel connection',
    live:'Stop live listening',
    error:'Connection failed — click to retry'
  })[state]||'Start live listening');
  if(state!=='live')mic.classList.remove('speaking');
  if(state==='error'){
    errBox.textContent=label||'Connection failed.';
    errBox.hidden=false;
    errTimer=setTimeout(()=>{errBox.hidden=true;errBox.textContent='';setMicState(mode)},8000);
  }else{
    errBox.hidden=true;
    errBox.textContent='';
  }
}
mic.disabled=true;
setMicState('idle');

const statusReady=post('status',{character:activeCharacter}).then(d=>{
  ready=Boolean(d.ready);
  if(d.language)userLang=d.language;
  if(d.voice)userVoice=d.voice;
  console.info('[live] studio ready:',{ready,model:d.model,character:d.character,language:userLang,voice:userVoice});
}).catch(e=>{console.error('[live] status check failed:',e?.message||e)});

function activity(now){
  requestAnimationFrame(activity);
  if(!rig||(!drawOnce&&now-prev<1000/30-1))return;
  const dt=Math.min(.1,Math.max(0,(now-prev)/1000));prev=now;
  let p=rest(), s=current;
  const elapsed=(now-epoch)/1000;

  if(mode==='preview'){
    if(elapsed>=12)stop();
    else p=bodyPose(elapsed);
  }else if(s?.shape){
    p=s.shape.update(dt);
    mic.classList.toggle('speaking',s.shape.level>.17);
  }

  // Keep the standing 12-second loop alive continuously with zero UI chrome.
  bodyTime=(now-epoch)/1000;
  studio.frame(bodyTime,rig,p);
  paint.imageSmoothingQuality='high';
  paint.drawImage(scene,0,0,pic.width,pic.height);
  drawOnce=false;
}

art.decode().then(()=>{
  if(art.naturalWidth!==ART_W||art.naturalHeight!==ART_H)throw Error('Unexpected portrait dimensions');
  const make=(width,height)=>{const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;return canvas};
  rig=new Portrait(art);
  scene=make(ART_W,ART_H);
  try{studio=new BodyStudio(art,scene,make)}catch{scene=make(ART_W/2,ART_H/2);studio=new BodyStudio(art,scene,make,new CPU(scene))}
  epoch=performance.now();
  studio.frame(0,rig,rest());
  paint.drawImage(scene,0,0,pic.width,pic.height);
  art.hidden=true;
  mic.disabled=false;
  requestAnimationFrame(activity);
}).catch(err=>console.error(err));

function detach(peer,kind){
  if(!peer)return;clearTimeout(peer.deadline);clearTimeout(peer.dropTimer);
  peer.pc.ontrack=null;peer.pc.onconnectionstatechange=null;
  peer.channel.onclose=null;peer.channel.onmessage=null;peer.channel.onopen=null;
  if(peer.channel.readyState==='open'){try{peer.channel.send(JSON.stringify({event_type:kind}))}catch{}}
  if(peer.audio){peer.audio.pause();peer.audio.srcObject=null}
  for(const r of peer.pc.getReceivers())r.track?.stop();
  setTimeout(()=>{try{peer.channel.close();peer.pc.close()}catch{}},140);
}

function stop(){
  const s=current;current=null;
  if(s){
    s.cancel?.abort();s.input?.getTracks().forEach(t=>t.stop());
    if(s.file){s.file.onended=null;try{s.file.stop()}catch{}}
    detach(s.peer,'interaction.complete');s.context?.close().catch(()=>{});
    if(s.handle)post('release',{handle:s.handle}).catch(()=>{});
  }
  mode='idle';drawOnce=true;setMicState('idle');
}

function listen(s,track,peer){
  const stream=new MediaStream([track]);
  const audio=peer.audio=new Audio();audio.srcObject=stream;audio.muted=true;audio.autoplay=true;audio.play().catch(()=>{});
  const source=s.context.createMediaStreamSource(stream);source.connect(s.context.destination);
  s.shape=new VoiceShape(s.context,source);
}

async function negotiate(s,resume=false){
  if(s!==current)return;
  if(resume){
    if(mode==='reconnecting')return;
    mode='reconnecting';setMicState('reconnecting');s.shape=null;detach(s.peer,'interaction.disconnect');
  }
  const pc=new RTCPeerConnection();
  const channel=pc.createDataChannel('events',{ordered:true});
  const peer=s.peer={pc,channel};
  const valid=()=>s===current&&s.peer===peer;
  const end=msg=>{if(valid()){if(msg){console.error(msg);stop();setMicState('error',msg)}else stop()}};
  s.input.getAudioTracks().forEach(t=>pc.addTrack(t,s.input));
  pc.ontrack=e=>{if(valid()&&e.track.kind==='audio')listen(s,e.track,peer)};
  peer.deadline=setTimeout(()=>end('Connection timed out.'),36000);
  pc.onconnectionstatechange=()=>{
    if(!valid())return;
    console.info('[live] WebRTC state:',pc.connectionState);
    clearTimeout(peer.dropTimer);
    if(pc.connectionState==='failed')end('WebRTC could not connect.');
    if(pc.connectionState==='disconnected')peer.dropTimer=setTimeout(()=>end('The audio connection dropped.'),7000);
  };
  channel.onopen=()=>{
    if(!valid())return;
    console.info('[live] data channel open — listening');
    clearTimeout(peer.deadline);mode='live';setMicState('live');
    if(!resume)epoch=performance.now();
  };
  channel.onclose=()=>{console.warn('[live] data channel closed');end('The live session closed.')};
  channel.onmessage=async event=>{
    try{
      const raw=typeof event.data==='string'?event.data:event.data instanceof Blob?await event.data.text():new TextDecoder().decode(event.data);
      const ev=JSON.parse(raw);if(!valid())return;
      if(ev.event_type==='interaction.requires_reconnection'){console.info('[live] reconnecting...');negotiate(s,true).catch(e=>{if(s===current){console.error('[live] reconnect failed:',e.message);stop();setMicState('error',e.message)}});return}
      if(ev.event_type==='interaction.completed'||ev.event_type==='interaction.cancelled'){console.info('[live] session ended by server:',ev.event_type,ev);end();return}
      if(ev.event_type==='error'){console.error('[live] Gemini event error:',ev);end('Gemini reported a live session error.');return}
    }catch{}
  };
  await pc.setLocalDescription(await pc.createOffer());
  if(pc.iceGatheringState!=='complete')await new Promise(done=>{
    const timer=setTimeout(done,1800);
    pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete'){clearTimeout(timer);done()}};
  });
  if(!valid())return;
  const answer=await post('connect',{offer_sdp:pc.localDescription.sdp,language:userLang,voice:userVoice,character:activeCharacter,resume:resume?s.handle:undefined},s.cancel.signal);
  if(!valid())return;
  s.handle=answer.handle;
  await pc.setRemoteDescription({type:'answer',sdp:answer.answer_sdp});
}

async function startLive(){
  if(mode==='connecting'||mode==='live'||mode==='reconnecting'){stop();return}
  await statusReady;
  if(!ready){
    const msg='Add GEMINI_API_KEY to .env and restart Start.cmd.';
    console.error('[live]',msg);setMicState('error',msg);return;
  }
  if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection){
    const msg='WebRTC microphone access requires Edge or Chrome.';
    console.error('[live]',msg);setMicState('error',msg);return;
  }
  if(mode==='preview')stop();
  const s=current={cancel:new AbortController(),muted:false};mode='connecting';setMicState('connecting');
  try{
    s.context=new AudioContext({latencyHint:'interactive'});await s.context.resume();
    if(s!==current)return;
    const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
    if(s!==current){stream.getTracks().forEach(t=>t.stop());return}
    s.input=stream;
    stream.getAudioTracks()[0].onended=()=>{console.warn('[live] microphone track ended');if(current===s)stop()};
    await negotiate(s);
  }catch(e){
    if(current!==s)return;
    const msg=e?.message||String(e);
    console.error('[live] start/connect failed:',msg);stop();setMicState('error',msg);
  }
}

// Single visible control: mic button toggles live listening with Gemini Voice.
mic.addEventListener('click',()=>{if(rig)startLive()});
window.addEventListener('keydown',e=>{
  if(!rig)return;
  if(e.key==='Escape'&&mode!=='idle')stop();
  if((e.key==='p'||e.key==='P')&&mode!=='connecting'&&mode!=='live'&&mode!=='reconnecting'){
    if(mode==='preview')stop();else{mode='preview';epoch=performance.now();drawOnce=true}
  }
  if((e.key==='m'||e.key==='M')&&current?.input){
    current.muted=!current.muted;
    current.input.getAudioTracks().forEach(t=>t.enabled=!current.muted);
  }
  if(e.key===' '){e.preventDefault();startLive()}
});
window.addEventListener('pagehide',()=>stop());
