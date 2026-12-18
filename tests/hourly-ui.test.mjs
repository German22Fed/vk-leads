import test from 'node:test';
import assert from 'node:assert/strict';
import {hourlyOptions,filterGroups} from '../dist/core.js';
import {coverageText} from '../dist/hosted-feed.js';

const now=Date.UTC(2026,11,19,1,10),min=60000;
const f={dateBasis:'appeared',view:'discover',period:'1h',startingOnly:true,needsDesign:true,onlyNew:true,groupNames:true};
const make=(id,lo,hi,extra={})=>({id,name:'Ремонт мебели '+id,available:true,avatar:true,cover:false,posts:1,members:20,
 observation:{appearance:{kind:'candidate',from:now-hi*min,to:now-lo*min},verdict:'candidate_other_day'},...extra});
const rows=[make(1,1,10),make(2,34,40,{cover:true}),make(3,60,74),make(4,48,66),make(5,79,120,{posts:14}),
 make(6,12,24,{cover:true,status:'sent'}),make(7,15,20,{cover:true,seen:true}),make(8,15,20,{cover:true,name:'Ремонт мебели 2'}),
 make(9,43,59,{cover:true,oldestOwnedPhotoAt:now-86400000}),make(10,45,190),make(11,14,100,{handledDuplicate:true}),
 make(12,56,110,{status:'hidden'}),make(13,85,130,{posts:9,cover:true,available:false}),make(14,32,55,{cover:true,name:'Порно 18+'})];
test('One-hour suggestions only expose the exact net gain for each elective filter',()=>{
 const first=hourlyOptions(rows,f,now),second=hourlyOptions(rows,{...f,period:'1-3h'},now);
 assert.deepEqual(first.choices.map(x=>[x.key,x.extra]),[['needsDesign',1]]);
 assert.deepEqual(second.choices.map(x=>[x.key,x.extra]),[['startingOnly',1]]);
 assert.deepEqual(filterGroups(rows,{...f,needsDesign:false},now).map(g=>g.id),[1,2]);
 assert.deepEqual(filterGroups(rows,{...f,period:'1-3h',startingOnly:false},now).map(g=>g.id),[3,5]);
 assert.equal(hourlyOptions(rows,{...f,view:'pipeline'},now),null);
 assert.equal(hourlyOptions(rows,{...f,period:'today'},now),null);
});
test('A group crossing one hour is strictly in 3h only, even across Moscow midnight',()=>{
 assert.equal(hourlyOptions(rows,f,now).across,1);
 for(const [period,ids] of [['1h',[1]],['1-3h',[3]],['3h',[1,3,4]]]){
  assert.deepEqual(filterGroups(rows,{...f,period},now).map(g=>g.id),ids);
 }
});
test('Optional second look appears in diagnostics without breaking old snapshots',()=>{
 const c={counts:{},periods:{'1h':{},'1-3h':{}},gapSeconds:null};
 assert.doesNotMatch(coverageText({coverage:c}),/Повторная проверка/);
 assert.match(coverageText({coverage:{...c,secondLook:{checked:1980,transitions:16},requalified:200}}),/1980.+16.+200/);
});
