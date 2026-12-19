import {createServer} from 'node:http';
import {existsSync,readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {
  CHARACTERS,
  ENDPOINT,
  MODEL,
  errorInfo,
  renderIndex,
  resolveCharacter as resolveChar,
  resolveLanguage,
  resolveVoice,
  sessionConfig as buildSessionConfig
} from './functions/_characters.js';

export {CHARACTERS,MODEL};
export const resolveCharacter=value=>resolveChar(value,process.env.CHARACTER);
export const sessionConfig=(language,voice,character)=>buildSessionConfig(language,voice,character,process.env.CHARACTER);

const staticFiles=new Map([['/studio.css','public/studio.css'],['/app.js','public/app.js']]);
const types={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript; charset=utf-8',png:'image/png'};
const nonce=()=>randomBytes(24).toString('hex');
const fail=(status,msg)=>Object.assign(new Error(msg),{status});

export function loadEnv(file=new URL('.env',import.meta.url)){
  if(!existsSync(file))return false;
  const text=readFileSync(file,'utf8').replace(/^\uFEFF/,'');
  for(const line of text.split(/\r?\n/)){
    const trimmed=line.trim();
    if(!trimmed||trimmed.startsWith('#'))continue;
    const match=trimmed.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if(!match)continue;
    const name=match[1];
    let val=match[2].trim();
    if((val.startsWith('"')&&val.endsWith('"'))||(val.startsWith("'")&&val.endsWith("'"))){
      val=val.slice(1,-1);
    }else{
      val=val.replace(/\s+#.*$/,'').trim();
    }
    if(process.env[name]===undefined||process.env[name]==='')process.env[name]=val;
  }
  return true;
}

function safeError(code,reason,detail=''){
  const info=errorInfo(code,reason,detail);
  return fail(info.status,info.message);
}

export function createStudio({request=globalThis.fetch,key=(process.env.GEMINI_API_KEY||process.env.GOOGLE_API_KEY||'').trim()}={}){
  let secret=key, active=null, busy=false;
  const uiKey=nonce();
  async function google(step,url,body,apiKey,signal){
    const headers={'Content-Type':'application/json'};
    if(apiKey)headers['x-goog-api-key']=apiKey;
    let res;
    try{res=await request(url,{method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal})}
    catch(e){
      console.error('[live] '+step+' network error:',e?.name||'',e?.message||'',e?.cause?.code||'');
      throw fail(502,'Could not reach Google during '+step+'. Check your network and try again.');
    }
    const data=await res.json().catch(()=>({}));
    if(!res.ok){
      const reason=data?.error?.details?.find(d=>d.reason)?.reason;
      const msg=data?.error?.message||'';
      console.error('[live] '+step+' failed: HTTP '+res.status,reason||'',msg);
      throw safeError(res.status,reason,msg);
    }
    return data;
  }
  async function connect(data,signal,key){
    if(!key)throw fail(401,'Add your Gemini API key first.');
    if(busy)throw fail(409,'Please wait for the current connection attempt to finish.');
    const offer=data.offer_sdp;
    if(typeof offer!=='string'||!offer.startsWith('v=0')||!offer.includes('m=audio')||offer.includes('m=video'))throw fail(400,'This studio requires an audio-only WebRTC offer.');
    const char=resolveCharacter(data.character);
    busy=true;
    try{
      const k=key;
      let current=active;
      if(data.resume){
        if(!current||data.resume!==current.handle)throw fail(409,'The session expired. Start a new conversation.');
        console.log('[live] resuming '+char.id+' session (voice='+(data.voice||'Charon')+', lang='+(data.language||'auto')+')');
      }else{
        console.log('[live] creating '+MODEL+' session ('+char.id+', voice='+(data.voice||'Charon')+', lang='+(data.language||'auto')+')');
        const init=await google('create session',ENDPOINT,sessionConfig(data.language,data.voice,char.id),k,signal);
        if(!init.id||typeof init.id!=='string')throw fail(502,'Google returned no live session ID.');
        current={id:encodeURIComponent(init.id),handle:nonce()};
      }
      const path=ENDPOINT+'/'+current.id;
      const token=await google('auth_tokens',path+'/auth_tokens',{},k,signal);
      if(!token.auth_token)throw fail(502,'Google did not return a session token.');
      const response=await google('webrtc',path+':webrtc?auth_token='+encodeURIComponent(token.auth_token),{offer_sdp:offer},null,signal);
      if(typeof response.answer_sdp!=='string'||!response.answer_sdp.startsWith('v=0'))throw fail(502,'Google returned no WebRTC audio answer.');
      active=current;
      console.log('[live] WebRTC answer received from '+MODEL);
      return {answer_sdp:response.answer_sdp,handle:current.handle};
    }finally{busy=false}
  }
  const server=createServer(async(req,res)=>{
    const base='127.0.0.1:'+server.address().port;
    const send=(code,body,mime='application/json')=>{
      if(res.destroyed)return;
      res.writeHead(code,{'Content-Type':mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
        'Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), geolocation=(), microphone=(self)',
        'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"});
      res.end(mime==='application/json'?JSON.stringify(body):body);
    };
    try{
      if(req.headers.host!==base)throw fail(403,'Local access only.');
      const parsed=new URL(req.url,'http://'+base);
      const pathname=parsed.pathname;
      if(req.method==='GET'){
        if(pathname==='/'){
          const char=resolveCharacter(parsed.searchParams.get('c'));
          const template=readFileSync(new URL('public/index.html',import.meta.url),'utf8');
          return send(200,renderIndex(template,char,uiKey),types.html);
        }
        if(staticFiles.has(pathname)){
          const file=staticFiles.get(pathname);
          return send(200,readFileSync(new URL(file,import.meta.url)),types[file.split('.').pop()]);
        }
        if(pathname==='/face.js'||pathname==='/portrait.png'){
          const char=resolveCharacter('');
          const file=pathname.slice(1);
          return send(200,readFileSync(new URL('public/characters/'+char.id+'/'+file,import.meta.url)),types[file.split('.').pop()]);
        }
        const charMatch=pathname.match(/^\/characters\/([a-z0-9_-]+)\/(face\.js|portrait\.png)$/);
        if(charMatch&&Object.hasOwn(CHARACTERS,charMatch[1])){
          const [,charId,file]=charMatch;
          return send(200,readFileSync(new URL('public/characters/'+charId+'/'+file,import.meta.url)),types[file.split('.').pop()]);
        }
        throw fail(404,'Not found.');
      }
      if(req.method!=='POST')throw fail(404,'Not found.');
      if(req.headers.origin!=='http://'+base||req.headers['x-studio']!==uiKey||req.headers['content-type']!=='application/json')throw fail(403,'Reopen the local studio to continue.');
      let raw='';req.setEncoding('utf8');for await(const chunk of req){raw+=chunk;if(raw.length>64000)throw fail(413,'Request too large.')}
      let data;try{data=JSON.parse(raw)}catch{throw fail(400,'Invalid request.')}
      const headerKey=(()=>{
        const value=req.headers['x-gemini-key'];
        if(value===undefined)return '';
        const key=String(value).trim();
        if(!key)return '';
        if(!/^[!-~]{16,512}$/.test(key))throw fail(400,'Enter a valid Gemini API key without spaces.');
        return key;
      })();
      if(pathname==='/key'){
        if(busy)throw fail(409,'End the current connection attempt first.');
        if(typeof data.key!=='string'||(data.key!==''&&!/^[!-~]{16,512}$/.test(data.key)))throw fail(400,'Enter a valid Gemini API key without spaces.');
        secret=data.key;active=null;
      }
      const requestKey=headerKey||secret;
      if(pathname==='/status'||pathname==='/key'){
        return send(200,{
          ready:Boolean(requestKey),
          keySource:headerKey?'browser':secret?'server':'none',
          model:MODEL,
          language:resolveLanguage(process.env.GEMINI_LANGUAGE),
          voice:resolveVoice(process.env.GEMINI_VOICE),
          character:resolveCharacter(data.character).id,
          characters:Object.keys(CHARACTERS)
        });
      }
      if(pathname==='/connect'){
        const cancel=new AbortController();res.once('close',()=>{if(!res.writableEnded)cancel.abort()});
        return send(200,await connect(data,AbortSignal.any([cancel.signal,AbortSignal.timeout(26000)]),requestKey));
      }
      if(pathname==='/release'){if(active&&data.handle===active.handle)active=null;console.log('[live] session released');return send(200,{ok:true})}
      throw fail(404,'Not found.');
    }catch(e){send(e.status||500,{error:e.status?e.message:'Unable to process the request.'})}
  });
  return server;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  loadEnv();
  const hasKey=Boolean((process.env.GEMINI_API_KEY||process.env.GOOGLE_API_KEY||'').trim());
  const defaultChar=resolveCharacter('');
  const server=createStudio();
  server.listen(0,'127.0.0.1',()=>{
    const url='http://127.0.0.1:'+server.address().port+'/';
    console.log(
      '\nVoice Studio   |   '+MODEL+'   |   Default: '+defaultChar.title+
      '\nAPI key: '+(hasKey?'loaded from environment / .env':'not set (add GEMINI_API_KEY to .env)')+
      '\nOpen '+url+
      '\n  Thiruvalluvar: '+url+'?c=thiruvalluvar'+
      '\n  Bharathiyar:   '+url+'?c=bharathiyar'+
      '\nKeep this window open. Press Ctrl+C to close the studio.\n'
    );
    if(process.platform==='win32'&&!process.argv.includes('--no-open')){
      execFile('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true},()=>{});
    }
  });
}
