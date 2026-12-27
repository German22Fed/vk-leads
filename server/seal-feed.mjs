import {createCipheriv,createDecipheriv,hkdfSync,publicEncrypt,randomBytes} from 'node:crypto';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {resolve} from 'node:path';
const publicKey='MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA0DV5CVtK62ei9PHy1hxVaAXkVwq1/IPgWFtexrl9RuTrvItTa/rc8D4XVwH3MzO51XCS89FlH5jYo5onwUflA2d3s3TkXx9X2O+wwRM7cZbGa32CQ9tvWrQavRV/nMIm+AtCMwAUHqyYfrjoFGJL4NKR4ZbSPOXh+s99dlelU6aPhhwIuozhdKWUyun7NtnYceL7ayg7/RMUdBjr+QsPZlw9xdu7r+afR5+mnbVXItLC5p4kzzAnU6aR9aETTx+FykdaLbivSVKbQUCrb5Z+Xptk7FCYWCAL3ZUsndqzHqHMlGQNdKe8uZaez8l4bE//yFt8Huf09LokTUX5vEGQjQIDAQAB';
const feed='dist/community-feed.json',state='collector-data/state.json';
function stateKey(token){
 if(!token?.trim())throw Error('Missing collector key');
 return hkdfSync('sha256',token.trim(),'vk-leads','collector-state-v1',32);
}
function seal(bytes,key){
 const iv=randomBytes(12),a=createCipheriv('aes-256-gcm',key,iv);
 const cipher=Buffer.concat([a.update(bytes),a.final(),a.getAuthTag()]);
 return {protected:1,iv:iv.toString('base64'),cipher:cipher.toString('base64')};
}
function open(box,key){
 const cipher=Buffer.from(box.cipher,'base64');
 const a=createDecipheriv('aes-256-gcm',key,Buffer.from(box.iv,'base64'));
 a.setAuthTag(cipher.subarray(-16));
 return Buffer.concat([a.update(cipher.subarray(0,-16)),a.final()]);
}
async function replace(file,bytes){
 await writeFile(file+'.new',bytes,{mode:0o600});
 await rename(file+'.new',file);
}
export async function restoreState(root=process.cwd(),token=process.env.VK_SERVICE_TOKEN){
 const path=resolve(root,state);
 let value;
 try{value=JSON.parse(await readFile(path,'utf8'));}catch(e){if(e.code==='ENOENT')return;throw e;}
 if(value.protected===1)await replace(path,open(value,stateKey(token)));
 else if(value.protected!==undefined)throw Error('Unknown collector state version');
}
export async function sealCheckpoint(root=process.cwd(),token=process.env.VK_SERVICE_TOKEN,recipient=publicKey){
 const a=resolve(root,feed),b=resolve(root,state);
 const [data,checkpoint]=await Promise.all([readFile(a),readFile(b)]);
 if(!Array.isArray(JSON.parse(data).groups)||JSON.parse(checkpoint).protected!==undefined)throw Error('Incomplete collection');
 const key=randomBytes(32);
 const wrapped=publicEncrypt({key:Buffer.from(recipient,'base64'),type:'spki',format:'der',oaepHash:'sha256'},key);
 const box={...seal(data,key),wrapped:wrapped.toString('base64')};
 const saved=seal(checkpoint,stateKey(token));
 await replace(b,JSON.stringify(saved));
 await replace(a,JSON.stringify(box));
}