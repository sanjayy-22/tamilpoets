import {json,readJsonPost} from './_shared.js';

export async function onRequestPost({request}){
  try{
    await readJsonPost(request);
    return json({ok:true});
  }catch(e){
    return json({error:e.status?e.message:'Unable to process the request.'},e.status||500);
  }
}
