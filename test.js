const assert=require('node:assert/strict');
const fs=require('node:fs');
const C=require('./engine');
const csv=process.argv[2], wastePath=process.argv[3];
function checkPlan(p){
  for(let i=0;i<p.batches.length;i++){
    const b=p.batches[i];
    assert(b.qty>0&&b.qty<=24);
    assert.equal(b.ready-b.drop,12);
    assert.equal(b.expires-b.ready,90);
    if(i)assert(b.drop>=p.batches[i-1].ready);
  }
  assert.equal(p.batches.reduce((s,b)=>s+b.qty,0),p.hourly.reduce((s,h)=>s+h.planned,0));
}
let manual={sample:1,hours:C.HOURS.map(hour=>({hour,target:hour===12?47:hour===13?121:0,observedMean:0}))};
let p=C.schedule(manual,5,{weekend:0});checkPlan(p);assert.equal(p.limited,1);
let sim=C.simulate([{drop:648,ready:660,expires:750,qty:10}],{11:5,12:0,13:5});
assert.deepEqual(sim,{cooked:10,served:5,missed:5,waste:5});
assert.throws(()=>C.salesData('date,location,hour,fried_chicken_pieces_sold\n2026-10-01,X,11:00,-1'));
if(csv){
 let data=C.salesData(fs.readFileSync(csv,'utf8')),w=wastePath?C.wasteData(fs.readFileSync(wastePath,'utf8')):null;
 for(const loc of new Set(data.groups.map(g=>g.location))){
   for(let day=0;day<7;day++)for(const percentile of [.5,.7,.9]){
     const f=C.forecast(data.groups,loc,day,percentile),p=C.schedule(f,day);checkPlan(p);
   }
   const bt=C.backtest(data.groups,loc,{percentile:.7,weekday:.05,weekend:.1},w);
   for(const m of [bt.planned,bt.old]){assert.equal(m.cooked,m.served+m.waste);assert.equal(bt.actual,m.served+m.missed);}
   console.log(loc,JSON.stringify(bt));
 }
 // Repeat with the final week's export alone; all weekdays still generate valid plans.
 const tail=data.groups.slice(-14);
 for(const loc of new Set(tail.map(g=>g.location)))for(let day=0;day<7;day++)checkPlan(C.schedule(C.forecast(tail,loc,day),day));
}
console.log('All tests passed.');
