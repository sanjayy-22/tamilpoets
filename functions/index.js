import {renderIndex,resolveCharacter} from './_characters.js';
import {SECURITY_HEADERS} from './_shared.js';

export async function onRequestGet({request,env}){
  const url=new URL(request.url);
  const char=resolveCharacter(url.searchParams.get('c'),env?.CHARACTER);
  const assetRes=await env.ASSETS.fetch(new Request(new URL('/index.html',url)));
  if(!assetRes.ok)return assetRes;
  const template=await assetRes.text();
  const html=renderIndex(template,char,'');
  return new Response(html,{
    status:200,
    headers:{...SECURITY_HEADERS,'Content-Type':'text/html; charset=utf-8'}
  });
}
