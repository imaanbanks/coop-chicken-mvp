/* Coop Chicken — deterministic forecasting & FIFO batch simulation. No network. */
(function(root){
'use strict';
const COST=1.10,CAP=24,COOK=12,HOLD=90,OPEN=660,CLOSE=1320;
const HOURS=Array.from({length:11},(_,i)=>11+i);
const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const dateObj=d=>new Date(d+'T00:00:00Z');
const weekday=d=>dateObj(d).getUTCDay();
const validDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(dateObj(d))&&dateObj(d).toISOString().slice(0,10)===d;
const time=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
function parseCSV(text){
  const out=[];let row=[],v='',q=false;
  text=text.replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++){
    let c=text[i];
    if(q){if(c==='"'&&text[i+1]==='"'){v+='"';i++;}else if(c==='"')q=false;else v+=c;}
    else if(c==='"')q=true;
    else if(c===','){row.push(v);v='';}
    else if(c==='\n'){row.push(v.replace(/\r$/,''));if(row.some(x=>x.trim()))out.push(row);row=[];v='';}
    else v+=c;
  }
  if(q)throw Error('Unclosed CSV quote');
  row.push(v.replace(/\r$/,''));if(row.some(x=>x.trim()))out.push(row);
  if(out.length<2)throw Error('No data rows in CSV');
  const head=out.shift().map(x=>x.trim());
  if(new Set(head).size!==head.length)throw Error('Duplicate CSV headers');
  return out.map((r,i)=>{if(r.length!==head.length)throw Error('Malformed row '+(i+2));return Object.fromEntries(head.map((h,j)=>[h,r[j].trim()]));});
}
function salesData(text){
  const rows=parseCSV(text), groups=new Map();
  const required=['date','location','hour','fried_chicken_pieces_sold'];
  if(required.some(k=>!(k in rows[0])))throw Error('Sales CSV needs: '+required.join(', '));
  for(const r of rows){
    let h=Number(r.hour.split(':')[0]),n=Number(r.fried_chicken_pieces_sold),key=JSON.stringify([r.location,r.date]);
    if(!validDate(r.date)||!r.location||!/^\d{1,2}:00$/.test(r.hour)||!HOURS.includes(h)||r.fried_chicken_pieces_sold===''||!Number.isInteger(n)||n<0)throw Error('Invalid sales row: '+r.date+' '+r.location+' '+r.hour);
    if(!groups.has(key))groups.set(key,{date:r.date,location:r.location,hours:{}});
    const g=groups.get(key);
    if(h in g.hours)throw Error('Duplicate location/date/hour: '+key+' '+h);
    g.hours[h]=n;
  }
  const all=[...groups.values()],complete=all.filter(g=>HOURS.every(h=>h in g.hours));
  if(!complete.length)throw Error('No complete location-days (11:00–21:00).');
  return {groups:complete.sort((a,b)=>a.date.localeCompare(b.date)),excluded:all.length-complete.length};
}
function wasteData(text){
  const rows=parseCSV(text),m=new Map();
  for(const r of rows){const n=Number(r.pieces_discarded),key=JSON.stringify([r.location,r.date]);if(!validDate(r.date||'')||!r.location||r.pieces_discarded===''||!Number.isInteger(n)||n<0||m.has(key))throw Error('Invalid or duplicate waste row');m.set(key,n);}
  return m;
}
function quantile(a,p){const s=a.slice().sort((x,y)=>x-y),i=(s.length-1)*p,j=Math.floor(i);return s[j]+(s[Math.min(j+1,s.length-1)]-s[j])*(i-j);}
function forecast(groups,loc,day,p=.70){
  const candidates=groups.filter(g=>g.location===loc&&weekday(g.date)===day);
  if(!candidates.length)throw Error('No history for '+loc+' / '+days[day]+'. Select another weekday or upload additional history.');
  return {sample:candidates.length, hours:HOURS.map(h=>({hour:h,observedMean:candidates.reduce((s,g)=>s+g.hours[h],0)/candidates.length,target:quantile(candidates.map(g=>g.hours[h]),p)}))};
}
function schedule(f,day,opts={}){
  const batches=[],hourly=[];let limited=0;
  for(const r of f.hours){
    const peak=(r.hour===12||r.hour===13);
    const uplift=peak?([5,6].includes(day)?(opts.weekend??.10):(opts.weekday??.05)):0;
    const unconstrained=Math.ceil(r.target*(1+uplift));
    const target=Math.min(120,unconstrained); limited+=unconstrained-target;
    hourly.push({...r,planned:target,uplift});
    if(!target)continue;
    const count=Math.ceil(target/CAP),base=Math.floor(target/count),extra=target%count;
    for(let j=0;j<count;j++){
      const ready=r.hour*60+Math.floor(j*60/count);
      batches.push({drop:ready-COOK,ready,qty:base+(j<extra?1:0),expires:ready+HOLD,hour:r.hour});
    }
  }
  return {batches,hourly,limited,sample:f.sample};
}
function baseline(){return Array.from({length:10},(_,i)=>({drop:(11+i)*60,ready:(11+i)*60+COOK,qty:CAP,expires:(11+i)*60+COOK+HOLD}));}
function simulate(batches,hours){
  // The timestamp of individual purchases is absent. Place observed units evenly inside each hour.
  const events=new Map(), arrivals=new Map();
  for(const h of HOURS){const n=hours[h]||0;for(let i=0;i<n;i++){const t=h*60+Math.floor((i+.5)*60/n);events.set(t,(events.get(t)||0)+1);}}
  for(const b of batches){if(!arrivals.has(b.ready))arrivals.set(b.ready,[]);arrivals.get(b.ready).push({...b,left:b.qty});}
  let stock=[],served=0,missed=0,waste=0;
  for(let t=OPEN;t<CLOSE;t++){
    stock=stock.filter(b=>{if(b.expires<=t){waste+=b.left;return false;}return b.left>0;});
    stock.push(...(arrivals.get(t)||[]));
    let demand=events.get(t)||0;
    for(const b of stock){const take=Math.min(b.left,demand);b.left-=take;demand-=take;served+=take;if(!demand)break;}
    missed+=demand;
  }
  waste+=stock.reduce((s,b)=>s+b.left,0);
  return {cooked:batches.reduce((s,b)=>s+b.qty,0),served,missed,waste};
}
function backtest(groups,loc,opts={},waste=null){
  const selected=groups.filter(g=>g.location===loc),dates=[...new Set(selected.map(g=>g.date))].sort();
  if(dates.length<21)return null;
  const cut=dates.at(-14),train=selected.filter(g=>g.date<cut),test=selected.filter(g=>g.date>=cut);
  let actual=0,actualWaste=0,matched=0,planned={cooked:0,served:0,missed:0,waste:0},old={cooked:0,served:0,missed:0,waste:0},used=0;
  for(const g of test){
    let f;try{f=forecast(train,loc,weekday(g.date),opts.percentile??.7);}catch(e){continue;}
    used++;actual+=Object.values(g.hours).reduce((a,b)=>a+b,0);
    const key=JSON.stringify([g.location,g.date]);if(waste&&waste.has(key)){actualWaste+=waste.get(key);matched++;}
    const a=simulate(schedule(f,weekday(g.date),opts).batches,g.hours),b=simulate(baseline(),g.hours);
    for(const k of Object.keys(planned)){planned[k]+=a[k];old[k]+=b[k];}
  }
  if(!used)return null;
  return {cut,days:used,trainDays:train.length,actual,actualWaste:matched===used?actualWaste:null,planned,old,weeklySavings:(old.waste-planned.waste)*COST*7/used,coverage:actual?planned.served/actual:1,oldCoverage:actual?old.served/actual:1};
}
const api={COST,CAP,COOK,HOLD,HOURS,days,time,weekday,salesData,wasteData,forecast,schedule,baseline,simulate,backtest};
if(typeof module!=='undefined')module.exports=api;else root.Coop=api;
})(typeof window!=='undefined'?window:globalThis);
