import {ENDPOINT,MODEL,resolveCharacter,sessionConfig} from './_characters.js';
import {apiKey,callGoogle,json,readJsonPost,signHandle,verifyHandle} from './_shared.js';

export async function onRequestPost({request,env}){
  try{
    const secret=apiKey(env,request);
    if(!secret)return json({error:'Add your Gemini API key in Settings (gear icon), or set GEMINI_API_KEY on the server.'},401);
    const data=await readJsonPost(request);
    const offer=data.offer_sdp;
    if(typeof offer!=='string'||!offer.startsWith('v=0')||!offer.includes('m=audio')||offer.includes('m=video')){
      return json({error:'This studio requires an audio-only WebRTC offer.'},400);
    }
    const char=resolveCharacter(data.character,env?.CHARACTER);
    const signal=AbortSignal.timeout(26000);
    const fetcher=env?.FETCH||((u,i)=>globalThis.fetch(u,i));

    let encodedId;
    if(data.resume){
      encodedId=await verifyHandle(data.resume,secret);
      if(!encodedId)return json({error:'The session expired. Start a new conversation.'},409);
      console.log('[live] resuming '+char.id+' session');
    }else{
      console.log('[live] creating '+MODEL+' session ('+char.id+', voice='+(data.voice||'Charon')+', lang='+(data.language||'auto')+')');
      const init=await callGoogle(fetcher,'create session',ENDPOINT,sessionConfig(data.language,data.voice,char.id,env?.CHARACTER),secret,signal);
      if(!init.id||typeof init.id!=='string')return json({error:'Google returned no live session ID.'},502);
      encodedId=encodeURIComponent(init.id);
    }

    const path=ENDPOINT+'/'+encodedId;
    const token=await callGoogle(fetcher,'auth_tokens',path+'/auth_tokens',{},secret,signal);
    if(!token.auth_token)return json({error:'Google did not return a session token.'},502);
    const response=await callGoogle(fetcher,'webrtc',path+':webrtc?auth_token='+encodeURIComponent(token.auth_token),{offer_sdp:offer},null,signal);
    if(typeof response.answer_sdp!=='string'||!response.answer_sdp.startsWith('v=0')){
      return json({error:'Google returned no WebRTC audio answer.'},502);
    }
    const handle=await signHandle(encodedId,secret);
    return json({answer_sdp:response.answer_sdp,handle});
  }catch(e){
    return json({error:e.status?e.message:'Unable to process the request.'},e.status||500);
  }
}
