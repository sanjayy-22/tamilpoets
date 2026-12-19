import {errorInfo} from './_characters.js';

export const SECURITY_HEADERS={
  'Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'Permissions-Policy':'camera=(), geolocation=(), microphone=(self)',
  'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
};

export function json(data,status=200){
  return new Response(JSON.stringify(data),{
    status,
    headers:{...SECURITY_HEADERS,'Content-Type':'application/json'}
  });
}

const KEY_FORMAT=/^[!-~]{16,512}$/;

// Key supplied by the browser through the in-app Settings panel.
// Returns '' when absent, and rejects values that cannot be an API key.
export function clientKey(request){
  const raw=request?.headers?.get?.('x-gemini-key');
  if(raw===null||raw===undefined)return '';
  const key=String(raw).trim();
  if(!key)return '';
  if(!KEY_FORMAT.test(key))throw Object.assign(new Error('Enter a valid Gemini API key without spaces.'),{status:400});
  return key;
}

// Browser key wins; otherwise fall back to the server-side Pages secret.
export function apiKey(env,request){
  return clientKey(request)||String(env?.GEMINI_API_KEY||env?.GOOGLE_API_KEY||'').trim();
}

export function keySource(env,request){
  if(clientKey(request))return 'browser';
  return String(env?.GEMINI_API_KEY||env?.GOOGLE_API_KEY||'').trim()?'server':'none';
}

export async function readJsonPost(request){
  const url=new URL(request.url);
  const origin=request.headers.get('Origin');
  const fetchSite=request.headers.get('Sec-Fetch-Site');
  const ctype=request.headers.get('Content-Type')||'';
  if(origin!==url.origin||fetchSite==='cross-site'||!ctype.toLowerCase().includes('application/json')){
    throw Object.assign(new Error('Same-origin JSON request required.'),{status:403});
  }
  const text=await request.text();
  if(text.length>64000)throw Object.assign(new Error('Request too large.'),{status:413});
  try{return text?JSON.parse(text):{}}
  catch{throw Object.assign(new Error('Invalid request.'),{status:400})}
}

const enc=new TextEncoder();
const toB64Url=bytes=>{
  let bin='';for(const b of new Uint8Array(bytes))bin+=String.fromCharCode(b);
  return btoa(bin).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
};
const fromB64Url=str=>{
  const norm=str.replace(/-/g,'+').replace(/_/g,'/');
  const bin=atob(norm+'==='.slice((norm.length+3)%4));
  const out=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i);
  return out;
};

async function hmacKey(secret){
  return crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}

export async function signHandle(encodedId,secret){
  const key=await hmacKey(secret);
  const sig=await crypto.subtle.sign('HMAC',key,enc.encode(encodedId));
  return encodedId+'.'+toB64Url(sig);
}

export async function verifyHandle(handle,secret){
  if(typeof handle!=='string')return null;
  const dot=handle.lastIndexOf('.');
  if(dot<=0)return null;
  const encodedId=handle.slice(0,dot);
  const sigPart=handle.slice(dot+1);
  if(!encodedId||!sigPart)return null;
  try{
    const key=await hmacKey(secret);
    const ok=await crypto.subtle.verify('HMAC',key,fromB64Url(sigPart),enc.encode(encodedId));
    return ok?encodedId:null;
  }catch{return null}
}

export async function callGoogle(fetcher,step,url,body,secretKey,signal){
  const headers={'Content-Type':'application/json'};
  if(secretKey)headers['x-goog-api-key']=secretKey;
  let res;
  try{
    // Cloudflare Workers requires compatibility flag fetch_redirect_error for redirect:'error'.
    // Use redirect:'manual' and reject 3xx responses explicitly so API keys are never forwarded.
    res=await fetcher(url,{method:'POST',headers,body:JSON.stringify(body),redirect:'manual',signal});
  }catch(e){
    const rawDetail=[e?.name,e?.message].filter(Boolean).join(': ');
    const safeDetail=rawDetail.replace(/[A-Za-z0-9_-]{32,}/g,'[redacted]').slice(0,180);
    console.error('[live] '+step+' network error:',safeDetail);
    throw Object.assign(new Error('Could not reach Google during '+step+'.'+(safeDetail?' ('+safeDetail+')':' Check your network and try again.')),{status:502});
  }
  if(res.status>=300&&res.status<400){
    console.error('[live] '+step+' unexpected redirect: HTTP '+res.status);
    throw Object.assign(new Error('Google returned an unexpected redirect during '+step+'.'),{status:502});
  }
  const data=await res.json().catch(()=>({}));
  if(!res.ok){
    const reason=data?.error?.details?.find(d=>d.reason)?.reason;
    const msg=data?.error?.message||'';
    console.error('[live] '+step+' failed: HTTP '+res.status,reason||'',msg);
    const info=errorInfo(res.status,reason,msg);
    throw Object.assign(new Error(info.message),{status:info.status});
  }
  return data;
}
