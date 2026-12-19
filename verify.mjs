// Offline integration tests for both local Node server and Cloudflare Pages Functions.
// No microphone, Google traffic or real keys.
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CHARACTERS,createStudio,loadEnv} from './studio.mjs';
import {onRequestGet as cfIndex} from './functions/index.js';
import {onRequestPost as cfStatus} from './functions/status.js';
import {onRequestPost as cfConnect} from './functions/connect.js';
import {onRequestPost as cfRelease} from './functions/release.js';

const calls=[],fakeSecret='local-test-credential-1234',fakeToken='auth_tokens/test';
const offer='v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n';
const mockFetch=async(url,init)=>{
  calls.push({url,headers:init.headers,body:JSON.parse(init.body)});
  if(url.endsWith('/interactions'))return Response.json({id:'abc'});
  if(url.endsWith('/auth_tokens'))return Response.json({auth_token:fakeToken});
  if(url.includes(':webrtc?auth_token='))return Response.json({answer_sdp:offer});
  throw new Error('Unexpected API route.');
};

const server=createStudio({key:'',request:mockFetch});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
  const root='http://127.0.0.1:'+server.address().port;
  const html=await (await fetch(root)).text();
  const uiKey=html.match(/name="studio" content="([a-f0-9]{48})"/)[1];
  const send=(path,data={},origin=root)=>fetch(root+'/'+path,{method:'POST',headers:{'Origin':origin,'x-studio':uiKey,'Content-Type':'application/json'},body:JSON.stringify(data)});

  // Local routes and allowlisted assets for both characters.
  for(const asset of ['app.js','studio.css','face.js','portrait.png'])assert.equal((await fetch(root+'/'+asset)).status,200);
  for(const id of Object.keys(CHARACTERS)){
    assert.equal((await fetch(root+'/characters/'+id+'/face.js')).status,200);
    assert.equal((await fetch(root+'/characters/'+id+'/portrait.png')).status,200);
    const chHtml=await (await fetch(root+'/?c='+id)).text();
    assert.ok(chHtml.includes('content="'+id+'"'),id+' meta tag missing');
    assert.ok(chHtml.includes('/characters/'+id+'/face.js'),id+' face.js missing');
    assert.ok(chHtml.includes('/characters/'+id+'/portrait.png'),id+' portrait.png missing');
    assert.ok(chHtml.includes('<title>'+CHARACTERS[id].title+'</title>'),id+' title missing');
  }
  assert.equal((await fetch(root+'/characters/../../.env')).status,404);
  assert.equal((await fetch(root+'/characters/unknown/face.js')).status,404);
  assert.equal((await fetch(root+'/studio.mjs')).status,404);
  assert.equal((await fetch(root+'/.env')).status,404);
  const badHtml=await (await fetch(root+'/?c=../../.env')).text();
  assert.ok(badHtml.includes('content="bharathiyar"')||badHtml.includes('content="thiruvalluvar"'));

  const envDir=mkdtempSync(join(tmpdir(),'kural-env-'));
  try{
    const envPath=join(envDir,'.env');
    writeFileSync(envPath,'# local test\nKURAL_VERIFY_ENV_KEY="test-key-from-dotenv"\n');
    delete process.env.KURAL_VERIFY_ENV_KEY;
    assert.equal(loadEnv(envPath),true);
    assert.equal(process.env.KURAL_VERIFY_ENV_KEY,'test-key-from-dotenv');
    delete process.env.KURAL_VERIFY_ENV_KEY;
  }finally{rmSync(envDir,{recursive:true,force:true})}

  assert.equal((await send('status',{},'https://example.org')).status,403);
  assert.equal((await send('connect',{offer_sdp:offer})).status,401);
  assert.equal((await send('key',{key:'bad'})).status,400);
  const key=await (await send('key',{key:fakeSecret})).json();
  assert.ok(key.ready);assert.equal(key.model,'gemini-live-1');
  assert.equal((await send('connect',{offer_sdp:offer+'m=video'})).status,400);

  const bhRes=await (await send('connect',{offer_sdp:offer,language:'ta',character:'bharathiyar'})).json();
  assert.equal(bhRes.answer_sdp,offer);
  assert.ok(!JSON.stringify(bhRes).includes(fakeSecret)&&!JSON.stringify(bhRes).includes(fakeToken));
  assert.equal(calls.length,3);assert.equal(calls[0].body.model,'gemini-live-1');
  assert.equal(calls[0].body.store,false);
  assert.match(calls[0].body.system_instruction,/Bharathiyar/);
  assert.match(calls[0].body.system_instruction,/clear, natural Tamil/);
  assert.equal(calls[0].headers['x-goog-api-key'],fakeSecret);
  assert.equal(calls[1].url,'https://generativelanguage.googleapis.com/v1beta/interactions/abc/auth_tokens');
  assert.ok(calls[2].url.endsWith('abc:webrtc?auth_token=auth_tokens%2Ftest'));
  assert.ok(!('x-goog-api-key' in calls[2].headers));assert.equal(calls[2].body.offer_sdp,offer);
  assert.equal((await send('connect',{offer_sdp:offer,resume:bhRes.handle,character:'bharathiyar'})).status,200);
  assert.equal(calls.length,5);
  await send('release',{handle:bhRes.handle});
  assert.equal((await send('connect',{offer_sdp:offer,resume:bhRes.handle})).status,409);

  const tvRes=await (await send('connect',{offer_sdp:offer,language:'ta',character:'thiruvalluvar'})).json();
  assert.equal(tvRes.answer_sdp,offer);
  assert.match(calls[5].body.system_instruction,/Thiruvalluvar/);
  await send('release',{handle:tvRes.handle});
  assert.equal((await (await send('key',{key:''})).json()).ready,false);
  const keySend=(path,data={},key=fakeSecret)=>fetch(root+'/'+path,{method:'POST',headers:{'Origin':root,'x-studio':uiKey,'x-gemini-key':key,'Content-Type':'application/json'},body:JSON.stringify(data)});
  const noEnvStatus=await (await keySend('status',{})).json();
  assert.equal(noEnvStatus.ready,true);assert.equal(noEnvStatus.keySource,'browser');
  const ownKeyCalls=calls.length;
  const ownKeyRes=await (await keySend('connect',{offer_sdp:offer,character:'thiruvalluvar'})).json();
  assert.equal(ownKeyRes.answer_sdp,offer);
  assert.equal(calls.length,ownKeyCalls+3);
  assert.equal(calls[ownKeyCalls].headers['x-goog-api-key'],fakeSecret);
  assert.ok(!JSON.stringify(ownKeyRes).includes(fakeSecret));
  assert.equal((await keySend('connect',{offer_sdp:offer,resume:ownKeyRes.handle})).status,200);
  await send('release',{handle:ownKeyRes.handle});
  assert.equal((await keySend('status',{},'bad key with spaces')).status,400);
  assert.equal((await (await keySend('status',{},'')).json()).ready,false);
  console.log('PASS  Local server: characters, URL switching, personas, path safety, .env, WebRTC, reconnection and browser-supplied keys');

  // Cloudflare Pages Functions verification (stateless HMAC resume + origin guard)
  const cfOrigin='https://tamilpoets.pages.dev';
  const cfTemplate=readFileSync(new URL('public/index.html',import.meta.url),'utf8');
  const cfEnv={
    GEMINI_API_KEY:fakeSecret,
    CHARACTER:'thiruvalluvar',
    GEMINI_VOICE:'Charon',
    GEMINI_LANGUAGE:'auto',
    FETCH:mockFetch,
    ASSETS:{fetch:async()=>new Response(cfTemplate,{headers:{'Content-Type':'text/html'}})}
  };
  const cfHtmlRes=await cfIndex({request:new Request(cfOrigin+'/?c=thiruvalluvar'),env:cfEnv});
  assert.equal(cfHtmlRes.status,200);
  const cfHtml=await cfHtmlRes.text();
  assert.ok(cfHtml.includes('content="thiruvalluvar"')&&cfHtml.includes('content=""'));
  const cfPost=(path,body,origin=cfOrigin)=>new Request(cfOrigin+'/'+path,{
    method:'POST',
    headers:{'Origin':origin,'Content-Type':'application/json'},
    body:JSON.stringify(body)
  });
  assert.equal((await cfStatus({request:cfPost('status',{},'https://evil.example'),env:cfEnv})).status,403);
  const stData=await (await cfStatus({request:cfPost('status',{character:'bharathiyar'}),env:cfEnv})).json();
  assert.equal(stData.ready,true);assert.equal(stData.character,'bharathiyar');assert.equal(stData.model,'gemini-live-1');
  const c1=await (await cfConnect({request:cfPost('connect',{offer_sdp:offer,character:'thiruvalluvar',language:'ta'}),env:cfEnv})).json();
  assert.equal(c1.answer_sdp,offer);
  assert.ok(!JSON.stringify(c1).includes(fakeSecret)&&!JSON.stringify(c1).includes(fakeToken));
  assert.equal((await cfConnect({request:cfPost('connect',{offer_sdp:offer,resume:'abc.forged'}),env:cfEnv})).status,409);
  assert.equal((await cfConnect({request:cfPost('connect',{offer_sdp:offer,resume:c1.handle,character:'thiruvalluvar'}),env:cfEnv})).status,200);
  assert.equal((await cfRelease({request:cfPost('release',{handle:c1.handle}),env:cfEnv})).status,200);
  // Regression guard: Cloudflare Workers compatibility date 2025-12-01 rejects redirect:'error'.
  let seenRedirect=null;
  const redirEnv={...cfEnv,FETCH:async(u,i)=>{seenRedirect=i.redirect;return new Response('',{status:302,headers:{Location:'https://evil.example'}})}};
  const redirRes=await cfConnect({request:cfPost('connect',{offer_sdp:offer,character:'thiruvalluvar'}),env:redirEnv});
  assert.equal(seenRedirect,'manual');
  assert.equal(redirRes.status,502);
  const clientKey='browser-test-credential-9876';
  const cfPostKey=(path,body,key)=>new Request(cfOrigin+'/'+path,{
    method:'POST',
    headers:{'Origin':cfOrigin,'Content-Type':'application/json','x-gemini-key':key},
    body:JSON.stringify(body)
  });
  const browserStatus=await (await cfStatus({request:cfPostKey('status',{},clientKey),env:cfEnv})).json();
  assert.equal(browserStatus.ready,true);assert.equal(browserStatus.keySource,'browser');
  const browserCalls=calls.length;
  const browserConnect=await (await cfConnect({request:cfPostKey('connect',{offer_sdp:offer,character:'thiruvalluvar'},clientKey),env:cfEnv})).json();
  assert.equal(browserConnect.answer_sdp,offer);
  assert.equal(calls[browserCalls].headers['x-goog-api-key'],clientKey);
  assert.ok(!JSON.stringify(browserConnect).includes(clientKey));
  assert.equal((await cfConnect({request:cfPostKey('connect',{offer_sdp:offer,resume:browserConnect.handle},clientKey),env:cfEnv})).status,200);
  assert.equal((await cfConnect({request:cfPostKey('connect',{offer_sdp:offer,resume:browserConnect.handle},'other-browser-credential-0000'),env:cfEnv})).status,409);
  assert.equal((await cfStatus({request:cfPostKey('status',{},'short'),env:cfEnv})).status,400);
  const cfEnvNoKey={ASSETS:cfEnv.ASSETS,FETCH:mockFetch,CHARACTER:'bharathiyar'};
  const noKeyStatus=await (await cfStatus({request:cfPostKey('status',{},''),env:cfEnvNoKey})).json();
  assert.equal(noKeyStatus.ready,false);assert.equal(noKeyStatus.keySource,'none');
  console.log('PASS  Cloudflare Pages Functions: index rewrite, CORS/origin guard, HMAC stateless resume, browser-supplied keys');

  // Test speech animation & full-body loop for BOTH characters
  for(const id of Object.keys(CHARACTERS)){
    const src=readFileSync(new URL('public/characters/'+id+'/face.js',import.meta.url),'utf8');
    const {VoiceShape,previewPose,bodyPose}=new Function(src+'\nreturn {VoiceShape,previewPose,bodyPose}')();
    let level=0,spectrum=10;
    const stub={getFloatTimeDomainData(a){a.fill(level)},getFloatFrequencyData(a){a.fill(-Infinity);a[spectrum]=-22}};
    const shape=new VoiceShape({sampleRate:48000,createAnalyser:()=>stub},{connect(){}});
    const settle=()=>{for(let i=0;i<36;i++)shape.update(1/60);return {...shape.pose}};
    assert.equal(settle().open,0);level=.13;
    const voiced=settle();assert.ok(voiced.open>.72);spectrum=6;const rounded=settle();assert.ok(rounded.round>.7);
    spectrum=36;const spread=settle();assert.ok(spread.wide>.7);level=0;assert.ok(settle().open<.001);
    for(let i=0;i<225;i++){const p=previewPose(i/30);for(const a of Object.values(p))assert.ok(a>=0&&a<=1)}
    assert.equal(previewPose(0).open,0);assert.equal(previewPose(7.5).open,0);
    for(let i=0;i<360;i++)for(const v of Object.values(bodyPose(i/30)))assert.ok(Number.isFinite(v)&&v>=0&&v<=1);
    assert.deepEqual(bodyPose(0),bodyPose(12));
    assert.equal(bodyPose(4).open,0);assert.ok(bodyPose(9.46).open>.1);
    console.log('PASS  ['+id+'] VoiceShape, 225 mouth frames, 360 full-body loop poses');
  }
}finally{server.closeAllConnections();server.close()}
