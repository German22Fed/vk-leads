const normalized=text=>String(text||'').normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
// Name alone is not identity: two unrelated salons can have the same name.
export function leadIdentity(g) {
 const name=normalized(g.name),city=normalized(typeof g.city==='object'?g.city?.title:g.city);
 const description=normalized(g.description);
 if(name.length<5||description.length<80)return null;
 // Keep the personal history compact even for very long community profiles.
 let a=2166136261,b=5381;
 for(let i=0;i<description.length;i++){
  const c=description.charCodeAt(i);
  a=Math.imul(a^c,16777619);b=Math.imul(b,33)^c;
 }
 return JSON.stringify([name,city,description.length,a,b]);
}
export function uniqueLeads(rows,{groupNames=false,byIdOnly=false}={}) {
 const ids=new Set(),identities=new Set();
 return rows.filter(g=>{
  if(ids.has(g.id))return false;
  ids.add(g.id);
  if(byIdOnly)return true;
  const name=groupNames&&normalized(g.name);
  const key=name?JSON.stringify([name,normalized(g.city?.title??g.city)]):leadIdentity(g);
  if(key&&identities.has(key))return false;
  if(key)identities.add(key);return true;
 });
}
