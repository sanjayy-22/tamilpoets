import {CHARACTERS,MODEL,resolveCharacter,resolveLanguage,resolveVoice} from './_characters.js';
import {apiKey,json,keySource,readJsonPost} from './_shared.js';

export async function onRequestPost({request,env}){
  try{
    const data=await readJsonPost(request);
    return json({
      ready:Boolean(apiKey(env,request)),
      keySource:keySource(env,request),
      model:MODEL,
      language:resolveLanguage(env?.GEMINI_LANGUAGE),
      voice:resolveVoice(env?.GEMINI_VOICE),
      character:resolveCharacter(data.character,env?.CHARACTER).id,
      characters:Object.keys(CHARACTERS)
    });
  }catch(e){
    return json({error:e.status?e.message:'Unable to process the request.'},e.status||500);
  }
}
