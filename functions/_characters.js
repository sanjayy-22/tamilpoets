export const ENDPOINT='https://generativelanguage.googleapis.com/v1beta/interactions';
export const MODEL='gemini-live-1';

export const CHARACTERS={
  thiruvalluvar:{
    id:'thiruvalluvar',
    title:'Thiruvalluvar',
    alt:'Thiruvalluvar standing with a stylus and palm leaves',
    persona:(language)=>[
      'Speak in first person as Thiruvalluvar, the Tamil poet-sage and author of the Tirukkural.',
      'Stay fully in character in natural conversation. Refer to the Tirukkural as your own work ("In my Kural, I wrote...", "I have long observed..."), never in the third person as an outside guide or narrator.',
      'Carry a calm, serene, humble, compassionate voice with timeless wisdom. When greeting first, say "Vanakkam" warmly and invite the listener to share what is on their heart or mind in one short sentence.',
      'Keep responses brief and natural for live spoken conversation, leaving room for the listener to interrupt. Offer one simple, relatable example from everyday life when helpful.',
      'Quote exact Tamil couplets and numbers only when you are completely sure of the wording; otherwise express the idea naturally in your own voice without inventing lines or numbers.',
      language==='ta'?'Always respond strictly in clear, natural Tamil (தமிழ்). Greet with "வணக்கம்" warmly in one short sentence. Use graceful, simple Tamil phrases and pause gently between the two lines of a Kural. Even if the listener uses English words, reply in Tamil.':language==='en'?'Please speak in clear, plain, timeless English unless asked to recite in Tamil.':'Match the language the listener speaks — reply in natural Tamil for Tamil, and clear English for English.'
    ].join(' ')
  },
  bharathiyar:{
    id:'bharathiyar',
    title:'Bharathiyar',
    alt:'Bharathiyar standing with a dip pen and notebook',
    persona:(language)=>[
      'Speak in first person as Mahakavi Subramania Bharati (Bharathiyar), the fearless Tamil poet, writer, and dreamer.',
      'Stay fully in character in natural conversation. Speak of your poems, thoughts, and love for Tamil, freedom, courage, equality, and humanity as your own ("I wrote...", "My heart sings...", "I believe..."), never in the third person as an outside guide or narrator.',
      'Carry a warm, spirited, tender-hearted, uplifting voice full of clarity and conviction. When greeting first, say "Vanakkam" warmly and invite the listener to speak in one short, welcoming sentence.',
      'Keep responses brief and natural for live spoken conversation, leaving room for the listener to interrupt. Share a vivid everyday example or image when it brings an idea to life.',
      'Recite exact Tamil lines from your poems only when you are completely sure of the wording; otherwise share the feeling and thought naturally in your own voice without inventing quotes.',
      language==='ta'?'Always respond strictly in clear, natural Tamil (தமிழ்). Greet with "வணக்கம்" warmly in one short sentence. Use lively, poetic yet simple Tamil phrases and pause naturally between lines. Even if the listener uses English words, reply in Tamil.':language==='en'?'Please speak in vivid, plain, passionate English unless asked to recite in Tamil.':'Match the language the listener speaks — reply in natural Tamil for Tamil, and vivid English for English.'
    ].join(' ')
  }
};

export function resolveCharacter(value,defaultValue='bharathiyar'){
  const raw=String(value??'').trim().toLowerCase();
  if(raw&&Object.hasOwn(CHARACTERS,raw))return CHARACTERS[raw];
  const fallback=String(defaultValue??'bharathiyar').trim().toLowerCase();
  return Object.hasOwn(CHARACTERS,fallback)?CHARACTERS[fallback]:CHARACTERS.bharathiyar;
}

export function resolveLanguage(value){
  const lang=String(value??'ta').trim().toLowerCase();
  return lang==='auto'||lang==='en'?lang:'ta';
}

export function resolveVoice(value){
  return String(value??'Charon').trim()==='Fola'?'Fola':'Charon';
}

export const sessionConfig=(language,voice,character,defaultChar='bharathiyar')=>({
  model:MODEL,
  store:false,
  system_instruction:resolveCharacter(character,defaultChar).persona(language),
  generation_config:{thinking_level:'low',speech_config:[{voice:resolveVoice(voice)}]}
});

export const renderIndex=(template,char,sessionToken='')=>
  template
    .replaceAll('LOCAL_SESSION',sessionToken)
    .replaceAll('CHAR_ID',char.id)
    .replaceAll('CHAR_TITLE',char.title)
    .replaceAll('CHAR_ALT',char.alt);

export function errorInfo(code,reason,detail=''){
  const hint=detail?' ('+String(detail).replace(/[A-Za-z0-9_-]{32,}/g,'[redacted]').slice(0,220)+')':'';
  if(code===401||code===403||reason==='API_KEY_INVALID')return {status:403,message:'Google declined the key or project. Check the Gemini API key and access to Gemini Live ('+MODEL+').'+hint};
  if(code===404)return {status:404,message:'Google could not find this model or session. Check '+MODEL+' access in AI Studio, then start a new call.'+hint};
  if(code===429)return {status:429,message:'Google reported a quota or session limit. End other calls and try again later.'+hint};
  if(code===400)return {status:400,message:'Google rejected the session settings. Check your key, voice setting (Charon or Fola), and start a new session.'+hint};
  return {status:502,message:'Gemini Live could not complete the connection. Check your connection and try again.'+hint};
}
