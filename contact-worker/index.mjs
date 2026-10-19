const hosts=new Set(['https://meshofdata.org','https://www.meshofdata.org']);
let cachedAccessToken;
const encode=value=>btoa(typeof value==='string'?value:String.fromCharCode(...new Uint8Array(value))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
async function accessToken(raw){
 if(cachedAccessToken?.until>Date.now())return cachedAccessToken.token;
 const service=JSON.parse(raw),now=Math.floor(Date.now()/1000);
 const unsigned=encode(JSON.stringify({alg:'RS256',typ:'JWT'}))+'.'+encode(JSON.stringify({iss:service.client_email,scope:'https://www.googleapis.com/auth/datastore',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600}));
 const keyBytes=Uint8Array.from(atob(service.private_key.replace(/-----[^-]+-----/g,'').replace(/\s/g,'')),c=>c.charCodeAt(0));
 const key=await crypto.subtle.importKey('pkcs8',keyBytes,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
 const assertion=unsigned+'.'+encode(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,new TextEncoder().encode(unsigned)));
 const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}),signal:AbortSignal.timeout(8000)});
 if(!response.ok)throw Error('storage authentication unavailable');
 const data=await response.json();cachedAccessToken={token:data.access_token,until:Date.now()+3000000};return data.access_token;
}
export default {async fetch(request,env){
 const origin=request.headers.get('Origin');
 const cors={'Access-Control-Allow-Origin':hosts.has(origin)?origin:'https://meshofdata.org','Vary':'Origin','Cache-Control':'no-store'};
 const json=(data,status=200)=>Response.json(data,{status,headers:cors});
 if(!hosts.has(origin))return json({error:'Please use the Mesh website.'},403);
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...cors,'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type'}});
 if(request.method!=='POST')return json({error:'Use the contact form.'},405);
 if(!env.TURNSTILE_SECRET_KEY||!env.FIREBASE_SERVICE_ACCOUNT)return json({error:'The form is temporarily unavailable. Please retry shortly.'},503);
 try{
  const reader=request.body?.getReader();let size=0;const chunks=[];
  if(!reader)return json({error:'Please complete the form.'},400);
  while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>16000){await reader.cancel();return json({error:'Please shorten your message.'},413)}chunks.push(value)}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
  const body=JSON.parse(new TextDecoder().decode(bytes));
  if(!body||typeof body!=='object'||Array.isArray(body))return json({error:'Please check the form.'},400);
  const limits={name:120,email:254,company:200,type:30,message:4000};const data={};
  for(const [field,max] of Object.entries(limits)){const value=body[field];if(typeof value!=='string'||value.length>max||(field!=='company'&&!value.trim()))return json({error:'Please check the '+field+' field.'},400);data[field]=value.trim()}
  if(!/^\S+@\S+\.\S+$/.test(data.email)||!['demo','partnership','general'].includes(data.type))return json({error:'Please check your email and inquiry type.'},400);
  if(typeof body.token!=='string'||!body.token||body.token.length>2048)return json({error:'Please complete the security check.'},400);
  const ip=request.headers.get('CF-Connecting-IP')||'unknown';
  if(!(await env.FORM_LIMIT.limit({key:ip})).success)return json({error:'Please wait a minute before trying again.'},429);
  const checked=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret:env.TURNSTILE_SECRET_KEY,response:body.token,remoteip:ip}),signal:AbortSignal.timeout(8000)});
  if(!checked.ok)return json({error:'The security check is temporarily unavailable.'},503);
  const result=await checked.json();
  if(result.success!==true||result.action!=='public_form'||!['meshofdata.org','www.meshofdata.org'].includes(result.hostname))return json({error:'The security check expired or failed. Please retry.'},400);
  const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({...data,email:data.email.toLowerCase(),day:Math.floor(Date.now()/86400000)}))))).map(x=>x.toString(16).padStart(2,'0')).join('');
  const token=await accessToken(env.FIREBASE_SERVICE_ACCOUNT);
  const fields=Object.fromEntries(Object.entries(data).map(([key,value])=>[key,{stringValue:value}]));fields.timestamp={timestampValue:new Date().toISOString()};
  const saved=await fetch('https://firestore.googleapis.com/v1/projects/mesh-2025/databases/(default)/documents/contact_requests?documentId='+id,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({fields}),signal:AbortSignal.timeout(8000)});
  if(!saved.ok&&saved.status!==409)throw Error('storage unavailable');
  return json({success:true});
 }catch{return json({error:'Could not confirm your message. Please retry.'},503)}
}};
