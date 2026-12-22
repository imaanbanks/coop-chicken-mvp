'use strict';
const $=id=>document.getElementById(id), C=Coop, num=new Intl.NumberFormat('en-US'), money=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}), pct=x=>(100*x).toFixed(1)+'%';
let sales=null,waste=null;
const show=(id,on=true)=>$(id).classList.toggle('hidden',!on);
function nextDate(d){let x=new Date(d+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+1);return x.toISOString().slice(0,10);}
function fmt(t){let h=Math.floor(t/60);return (h%12||12)+':'+String(t%60).padStart(2,'0')+' '+(h>=12?'PM':'AM');}
function prettyDate(d){return new Date(d+'T00:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'});}
function clearPlan(){for(const id of ['hero','sheet','analysis','recorded'])show(id,false);$('print').disabled=true;}
$('sales').addEventListener('change',async e=>{
 try{if(!e.target.files.length)return;sales=C.salesData(await e.target.files[0].text());const locs=[...new Set(sales.groups.map(g=>g.location))].sort();$('location').replaceChildren(...locs.map(l=>new Option(l,l)));$('date').value=nextDate(sales.groups.at(-1).date);$('status').textContent=sales.groups.length+' location-days loaded, '+prettyDate(sales.groups[0].date)+'–'+prettyDate(sales.groups.at(-1).date)+'. '+(sales.excluded?sales.excluded+' incomplete days excluded.':'');show('controls');render();}
 catch(err){$('status').textContent='Error: '+err.message;sales=null;show('controls',false);clearPlan();}
});
$('waste').addEventListener('change',async e=>{try{waste=e.target.files.length?C.wasteData(await e.target.files[0].text()):null;$('wasteStatus').textContent=waste?'Waste log loaded.':'';if(sales)render();}catch(err){waste=null;$('wasteStatus').textContent='Waste log error: '+err.message;if(sales)render();}});
$('generate').onclick=render;$('print').onclick=()=>window.print();
for(const id of ['location','date','confidence','weekday','weekend'])$(id).addEventListener('change',render);
function render(){
 if(!sales)return;
 try{
  const loc=$('location').value,date=$('date').value,day=C.weekday(date);if(!date||!Number.isFinite(day))throw Error('Choose a service date.');
  const weekday=Number($('weekday').value),weekend=Number($('weekend').value);
  if(!$('weekday').value||!$('weekend').value||[weekday,weekend].some(n=>!Number.isFinite(n)||n<0||n>100))throw Error('Extra chicken must be between 0% and 100%.');
  const opts={percentile:Number($('confidence').value),weekday:weekday/100,weekend:weekend/100};
  const eligible=sales.groups.filter(g=>g.date<date),f=C.forecast(eligible,loc,day,opts.percentile),plan=C.schedule(f,day,opts);
  $('samples').textContent='Based on '+f.sample+' previous '+C.days[day]+(f.sample===1?'':'s')+' at '+loc+'.';
  $('heading').textContent=loc;$('daylabel').textContent=C.days[day]+' · '+prettyDate(date);
  $('batchRows').innerHTML=plan.batches.map(b=>'<tr><td>'+fmt(b.drop)+'</td><td>'+b.qty+'</td><td>'+fmt(b.ready)+'</td><td>'+fmt(Math.min(b.expires,1320))+'</td><td><span class="check" aria-label="Done"></span></td></tr>').join('');
  $('hourly').innerHTML='<table><thead><tr><th>Hour</th><th class="num">Average sales</th><th class="num">Plan to cook</th></tr></thead><tbody>'+plan.hourly.map(h=>'<tr><td>'+fmt(h.hour*60)+'</td><td class="num">'+h.observedMean.toFixed(1)+'</td><td class="num">'+h.planned+'</td></tr>').join('')+'</tbody></table>';
  show('sheet');show('analysis');$('print').disabled=false;$('planError').textContent='';
  const locs=[...new Set(eligible.map(g=>g.location))],tests=locs.map(l=>({loc:l,bt:C.backtest(eligible,l,opts,waste)})).filter(x=>x.bt);
  const bt=tests.find(x=>x.loc===loc)?.bt;
  if(tests.length){const sum=tests.reduce((a,{bt:b})=>({savings:a.savings+b.weeklySavings,oldWaste:a.oldWaste+b.old.waste*7/b.days,newWaste:a.newWaste+b.planned.waste*7/b.days,actual:a.actual+b.actual*7/b.days,oldServed:a.oldServed+b.old.served*7/b.days,newServed:a.newServed+b.planned.served*7/b.days}),{savings:0,oldWaste:0,newWaste:0,actual:0,oldServed:0,newServed:0});
    $('scope').textContent=tests.length===locs.length?'All loaded locations · '+tests.length+' locations':tests.length+' of '+locs.length+' locations with enough history';$('savings').textContent=money.format(sum.savings);$('reduction').textContent=sum.oldWaste?pct((sum.oldWaste-sum.newWaste)/sum.oldWaste):'—';$('coverage').textContent=sum.actual?pct(sum.newServed/sum.actual):'—';$('oldCoverage').textContent=sum.actual?'Previously '+pct(sum.oldServed/sum.actual)+' in the model':'No observed units';$('heroPeriod').textContent='Based on each location’s last 14 complete historical service days.';show('hero');
  }else show('hero',false);
  if(waste){const matched=eligible.filter(g=>waste.has(JSON.stringify([g.location,g.date]))),pieces=matched.reduce((s,g)=>s+waste.get(JSON.stringify([g.location,g.date])),0);if(matched.length){$('recordedCost').textContent=money.format(pieces*C.COST)+' discarded food cost';$('recordedAmount').textContent=num.format(pieces)+' pieces · '+matched.length+' location-days · '+prettyDate(matched[0].date)+' to '+prettyDate(matched.at(-1).date);show('recorded');}else show('recorded',false);}else show('recorded',false);
  let warn=(plan.limited?'<div class="alert">Some expected demand exceeds single-fryer capacity. Review '+plan.limited+' pieces of unmet planned target before printing.</div>':'')+(f.sample<3?'<div class="alert">Limited sales history. Review the schedule with the kitchen lead before use.</div>':'');
  if(!bt){$('period').textContent='Historical comparison unavailable for this store: at least 21 complete location-days needed.';$('comparison').innerHTML='';$('modelNote').textContent='The kitchen schedule can still be generated. Review it before service.';}
  else{
    $('period').textContent=loc+' · '+bt.days+' test days from '+prettyDate(bt.cut)+'; forecast trained on '+bt.trainDays+' earlier days.';
    const row=(a,b,c)=>'<tr><td>'+a+'</td><td class="num">'+num.format(b)+'</td><td class="num">'+num.format(c)+'</td></tr>';
    $('comparison').innerHTML='<div class="metrics"><div class="metric"><small>Estimated weekly waste savings</small><b>'+money.format(bt.weeklySavings)+'</b></div><div class="metric"><small>New schedule: sales served without waiting</small><b>'+pct(bt.coverage)+'</b><small>Old schedule: '+pct(bt.oldCoverage)+'</small></div></div><table><thead><tr><th>Modeled pieces</th><th class="num">Old</th><th class="num">New</th></tr></thead><tbody>'+row('Cooked',bt.old.cooked,bt.planned.cooked)+row('Discarded',bt.old.waste,bt.planned.waste)+row('Served without waiting',bt.old.served,bt.planned.served)+row('Not served immediately',bt.old.missed,bt.planned.missed)+'</tbody></table>';
    $('modelNote').textContent='Both schedules were tested against '+num.format(bt.actual)+' recorded sold pieces. '+(bt.actualWaste!==null?'The waste log records '+num.format(bt.actualWaste)+' discarded pieces in this period; that is distinct from either simulation. ':'')+'The difference is a pilot estimate, not a promise of recovered revenue or realized savings.';
    if(bt.coverage<bt.oldCoverage)warn+='<div class="alert">Modeled availability is lower than the old schedule. Increase the production approach or review with the kitchen lead before use.</div>';
  }
  $('warning').innerHTML=warn;
 }catch(e){$('planError').textContent=e.message;clearPlan();}
}
