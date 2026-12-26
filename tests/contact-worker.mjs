import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import worker from '../contact-worker/index.mjs';
const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const env={TURNSTILE_SECRET_KEY:'fixture',FIREBASE_SERVICE_ACCOUNT:JSON.stringify({client_email:'test@example.com',private_key:privateKey.export({type:'pkcs8',format:'pem'})}),FORM_LIMIT:{limit:async()=>({success:true})}};
let verification={success:true,hostname:'mesh-2025.web.app',action:'public_form'},writes=0,stored=false;
globalThis.fetch=async url=>{
 if(String(url).includes('siteverify'))return Response.json(verification);
 if(String(url).includes('oauth2'))return Response.json({access_token:'fixture'});
 writes++;if(stored)return Response.json({},{status:409});stored=true;return Response.json({name:'stored'});
};
const body={name:'Website test',email:'visitor@example.com',company:'',type:'general',message:'A legitimate inquiry',token:'fixture'};
const send=(data=body,origin='https://mesh-2025.web.app')=>worker.fetch(new Request('https://worker.example',{method:'POST',headers:{Origin:origin},body:JSON.stringify(data)}),env);
const preflight=origin=>worker.fetch(new Request('https://worker.example',{method:'OPTIONS',headers:{Origin:origin}}),env);
const allowed=await preflight('https://mesh-2025.web.app');
assert.equal(allowed.status,204);
assert.equal(allowed.headers.get('Access-Control-Allow-Origin'),'https://mesh-2025.web.app');
for(const origin of ['https://meshofdata.org','https://www.meshofdata.org','https://mesh-2025.web.app.example','https://other.web.app']){
 assert.equal((await preflight(origin)).status,403);
 assert.equal((await send(body,origin)).status,403);
}
assert.equal((await send({...body,token:''})).status,400);
verification={...verification,hostname:'meshofdata.org'};assert.equal((await send()).status,400);
assert.equal((await send(body,'https://untrusted.example')).status,403);
verification={...verification,hostname:'wrong.example'};assert.equal((await send()).status,400);
verification={...verification,hostname:'mesh-2025.web.app',action:'wrong'};assert.equal((await send()).status,400);
verification={...verification,action:'public_form'};assert.equal((await send()).status,200);assert.equal(writes,1);
assert.equal((await send()).status,200);assert.equal(writes,2);
env.FORM_LIMIT.limit=async()=>({success:false});assert.equal((await send()).status,429);
assert.equal((await send({...body,message:'x'.repeat(20000)})).status,413);
delete env.TURNSTILE_SECRET_KEY;assert.equal((await send()).status,503);
console.log('Passed: challenge validation, origin/host/action checks, valid storage, duplicate handling, limits, bounded body and missing configuration.');
