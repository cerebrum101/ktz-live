const FEED_URL='https://ktz-live-feed.ataykimwork.workers.dev/timetable.json';
const map=L.map('map',{zoomControl:false,minZoom:5,maxBounds:[[39,45],[56.5,89]],maxBoundsViscosity:1}).fitBounds([[40.5,46],[56,88]],{paddingTopLeft:[12,12],paddingBottomRight:[12,170]}),markers=L.layerGroup().addTo(map),stationsLayer=L.layerGroup().addTo(map),allStationsLayer=L.layerGroup().addTo(map);
const selectedRoute=L.layerGroup().addTo(map);
L.control.zoom({position:'topright'}).addTo(map);
L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',{attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · Esri, HERE, Garmin · <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>',maxZoom:18}).addTo(map);
const railwayToggle=document.querySelector('#railways-toggle');let railwayLayer=null,railwayLoading=false;
railwayToggle.addEventListener('change',async()=>{if(!railwayToggle.checked){if(railwayLayer)map.removeLayer(railwayLayer);return}if(railwayLayer){railwayLayer.addTo(map);return}if(railwayLoading)return;railwayLoading=true;try{const response=await fetch('railways.json');if(!response.ok)throw Error('railway layer');const data=await response.json();railwayLayer=L.polyline(data.lines,{renderer:L.canvas({padding:.5}),color:'#3f5a52',weight:1,opacity:.7,interactive:false});if(railwayToggle.checked)railwayLayer.addTo(map)}catch(e){railwayToggle.checked=false;railwayToggle.parentElement.title='Railway layer unavailable'}finally{railwayLoading=false}});
const $=selector=>document.querySelector(selector),slider=$('#timeline'),play=$('#play'),speed=$('#speed'),live=$('#live'),search=$('#search'),daySelect=$('#day-select');
const dateAt=time=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Almaty',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(time)).replaceAll('/','-');
const stamp=time=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Almaty',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(time));
let mappedStations=[],data=null,legs=[],unlocated=[],paths={},query='',day='',time=0,playing=false,followNow=true,lastFrame=0,lastDraw=0,shown='',refreshFailed=false,feedFailed=false,fallbackDay='',selected=null;
const drawn=new Map();
const trainIcon=selected=>L.divIcon({className:'train-icon'+(selected?' selected':''),html:'',iconSize:[14,14],iconAnchor:[7,7]});
// Collapsible panels (desktop + mobile); choice persists per browser.
function wireCollapse(hideBtn,showBtn,collapseClass,persistKey,onChange){
 const apply=collapsed=>{document.body.classList.toggle(collapseClass,collapsed);hideBtn.closest('.timeline,aside')?.classList.toggle('collapsed',collapsed);showBtn.hidden=!collapsed;try{localStorage.setItem(persistKey,collapsed?'1':'')}catch(e){}if(onChange)onChange(collapsed)};
 hideBtn.addEventListener('click',()=>apply(true));showBtn.addEventListener('click',()=>apply(false));
 let initial=false;try{initial=localStorage.getItem(persistKey)==='1'}catch(e){}
 if(initial)apply(true);
}
wireCollapse($('#timeline-hide'),$('#timeline-show'),'timeline-collapsed','ktz-timeline-collapsed');
wireCollapse($('#panel-hide'),$('#panel-show'),'panel-collapsed','ktz-panel-collapsed',()=>setTimeout(()=>map.invalidateSize(),60));
function availableDays(){return (data?.days||[]).filter(d=>Array.isArray(d.trains)).map(d=>d.date).filter(d=>trajectory.dayStart(d)<=Date.now()).sort((a,b)=>trajectory.dayStart(a)-trajectory.dayStart(b))}
function latestAvailableDay(){if(!data)return'';const dates=availableDays();return dates.length?dates[dates.length-1]:(data.date||'')}
function liveStatus(){const now=Date.now(),today=dateAt(now),hasToday=(data?.days||[]).some(d=>Array.isArray(d.trains)&&d.date===today)||data?.date===today,age=now-Date.parse(data?.updated||0);return{now,today,age,live:hasToday&&age<86400000&&age>=-60000}}
function mappedNow(targetDay){const s=liveStatus(),minutes=Math.max(0,Math.min(1439,Math.floor((s.now-trajectory.dayStart(s.today))/60000)));return trajectory.dayStart(targetDay)+minutes*60000}
function restoreCache(){try{const raw=localStorage.getItem('ktz-timetable-cache');if(!raw)return null;const cached=JSON.parse(raw);return Array.isArray(cached?.stations)&&cached.stations.length&&typeof cached.stations[0]==='object'?cached:null}catch(e){return null}}
function updateDays(){const dates=availableDays();if(!dates.length&&data?.date)dates.push(data.date);const selected=dates.includes(day);daySelect.replaceChildren(...dates.map(d=>{const o=document.createElement('option');o.value=d;o.textContent=d;return o}));if(!selected&&dates.length){day=dates[dates.length-1];time=trajectory.dayStart(day)+12*3600000;followNow=false;stop()}daySelect.disabled=!dates.length;daySelect.value=day}
fetch('services-catalog.json?v=1').then(r=>r.ok?r.json():Promise.reject()).then(d=>{const list=$('#services');for(const item of d.services){const row=document.createElement('div');row.className='service-row';row.textContent='№ '+item.numbers+'  '+item.route;list.append(row)}$('#services-note').textContent=d.services.length+' route descriptions · '+d.period+'. This list does not confirm today’s departures.'}).catch(()=>{$('#services-note').textContent='Service list unavailable.'});
fetch('stations-osm.json?v=1').then(r=>r.ok?r.json():Promise.reject()).then(d=>{mappedStations=d.stations||[];$('#station-coverage').textContent=mappedStations.length+' OSM station and halt features · zoom in to see';drawStations();draw(true)}).catch(()=>{$('#station-coverage').textContent='Station layer unavailable'});
map.on('zoomend',drawStations);
function drawStations(){allStationsLayer.clearLayers();if(map.getZoom()<7)return;for(const s of mappedStations){const label=document.createElement('span');label.textContent=s.name;L.circleMarker([s.lat,s.lon],{radius:2.5,color:'#3d4a52',weight:1,fillColor:'#7c8a93',fillOpacity:.7}).bindTooltip(label).addTo(allStationsLayer)}}
fetch('rail-routes.json?v=101').then(r=>r.ok?r.json():null).then(d=>{if(d?.paths){paths=d.paths;draw(true)}}).catch(()=>{});
function stop(){playing=false;lastFrame=0;play.innerHTML='▶ <span>Play</span>';play.setAttribute('aria-label','Play timetable')}
function setNow(){stop();$('#timeline-note').textContent='Playback stops at the present. Positions are estimates.';const s=liveStatus();if(s.live){fallbackDay='';day=s.today;time=s.now;followNow=true;draw(true);return}const fb=latestAvailableDay();if(!fb){followNow=false;draw(true);return}fallbackDay=fb;day=fb;time=mappedNow(fb);followNow=true;draw(true)}
live.addEventListener('click',setNow);
play.addEventListener('click',()=>{if(playing){stop()}else{followNow=false;playing=true;lastFrame=0;play.innerHTML='Ⅱ <span>Pause</span>';play.setAttribute('aria-label','Pause timetable')}draw(true)});
slider.addEventListener('input',()=>{stop();$('#timeline-note').textContent='Playback stops at the present. Positions are estimates.';followNow=false;time=trajectory.capPresent(trajectory.dayStart(day)+Number(slider.value)*60000,Date.now());draw(true)});
daySelect.addEventListener('change',()=>{stop();$('#timeline-note').textContent='Playback stops at the present. Positions are estimates.';followNow=false;const minutes=Number(slider.value);day=daySelect.value;time=trajectory.capPresent(trajectory.dayStart(day)+minutes*60000,Date.now());draw(true)});
search.addEventListener('input',()=>{query=trajectory.name(search.value);draw(true)});
function updateStations(failed){stationsLayer.clearLayers();for(const s of data.stations)L.circleMarker([s.lat,s.lon],{radius:3,color:'#3d4a52',weight:1,fillColor:failed.has(s.name)?'#d19c49':'#7c8a93',fillOpacity:.75}).addTo(stationsLayer).bindTooltip(s.name+(failed.has(s.name)?' · unavailable':''))}
function clearSelection(){selectedRoute.clearLayers();if(selected?.marker)selected.marker.setIcon(trainIcon(false));document.querySelectorAll('.train.selected').forEach(b=>b.classList.remove('selected'));selected=null}
function showTrainRoute(trip,marker,button){
 if(selected?.key===trip.key){clearSelection();return}
 clearSelection();
 selected={key:trip.key,marker};
 marker.setIcon(trainIcon(true));
 if(button)button.classList.add('selected');
 let count=0;const bounds=[];
 for(const leg of legs){if(leg.key!==trip.key||!trajectory.pathAvailable(leg.a,leg.b,paths))continue;const forward=paths[leg.a.name+'|'+leg.b.name],points=forward||[...paths[leg.b.name+'|'+leg.a.name]].reverse();L.polyline(points,{color:'#4dffa6',weight:4,opacity:.9,interactive:false}).addTo(selectedRoute);bounds.push(...points);count++}
 const content=document.createElement('span');content.textContent='Train '+trip.number+' · '+count+' matched railway sections; route may be incomplete';marker.bindPopup(content);
 if(bounds.length>1)map.fitBounds(bounds,{padding:[40,40]});else map.setView(marker.getLatLng(),7);
 marker.openPopup();
}
function draw(force=false){
 if(!data||!day)return;
 const s=liveStatus(),now=s.now,today=s.today,age=s.age,fresh=age<86400000&&age>=-60000;
 if(followNow){if(s.live){fallbackDay='';day=today;time=now}else{fallbackDay=latestAvailableDay();if(fallbackDay){day=fallbackDay;time=mappedNow(fallbackDay)}else{followNow=false;stop();time=Math.min(time,trajectory.dayStart(day)+86400000-1)}}}
 const usingFallback=followNow&&day!==today;const snapshot=(data.days||[]).find(x=>x.date===day),failed=new Set(snapshot?.failed||[]),start=trajectory.dayStart(day),minutes=Math.max(0,Math.min(1439,Math.floor((time-start)/60000)));
 slider.max=(day===today||usingFallback)?Math.floor((now-start)/60000):1439;slider.value=minutes;slider.disabled=false;play.disabled=followNow||time>=now;live.disabled=!s.live&&!latestAvailableDay();
 $('#end-label').textContent=(day===today||usingFallback)?'Present':'23:59';$('#clock').textContent=String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');daySelect.value=day;$('#mode').textContent=followNow?(usingFallback?'SCHEDULE / NOW · '+day+' TIMETABLE':'SCHEDULE / NOW'):playing?'SCHEDULE / PLAYING':'SCHEDULE / PAUSED';
 $('#feed').textContent=(refreshFailed?'Refresh failed · showing saved timetable · ':feedFailed?'Live feed unreachable · saved timetable · ':usingFallback?'Live fetch unavailable · showing '+day+' timetable · ':!fresh?'Older timetable · ':failed.size?'Partial update · ':age>43200000?'Schedule may be outdated · ':'Timetable updated ')+new Date(data.updated).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
 $('.pulse').style.background=(refreshFailed||feedFailed||usingFallback||!fresh||failed.size||age>7200000)?'#d19c49':'#4dffa6';
 const note=$('#timeline-note');if(usingFallback)note.textContent='Live timetable fetch failed. Showing the most recent saved timetable ('+day+') at the current time; schedules usually repeat.';else if(note.dataset.fallback==='1')note.textContent='Playback stops at the present. Positions are estimates.';note.dataset.fallback=usingFallback?'1':'';
 $('#station-total').textContent=snapshot?.stationCount??'selected';$('#updated').textContent=Number.isInteger(snapshot?.stationCount)?(snapshot.stationCount-failed.size)+'/'+snapshot.stationCount+' sampled stations checked':'Snapshot station count unavailable';
 const candidates=legs.filter(t=>t.start<=time&&time<t.end),active=candidates.filter(t=>trajectory.pathAvailable(t.a,t.b,paths)),unknown=[...unlocated.filter(t=>t.start<=time&&time<t.end),...candidates.filter(t=>!trajectory.pathAvailable(t.a,t.b,paths)).map(t=>({...t,station:t.a.name}))],visible=active.filter(t=>trajectory.name([t.number,t.from,t.to,t.a.name,t.b.name].join(' ')).includes(query)),visibleUnknown=unknown.filter(t=>trajectory.name([t.number,t.from,t.to,t.station].join(' ')).includes(query));$('#count').textContent=active.length;$('#unknown-summary').textContent=unknown.length?unknown.length+' journeys without a mapped route':'';
 const key=day+'|'+query+'|'+visible.map(t=>t.key+'|'+t.start).join(';')+'|?'+visibleUnknown.map(t=>t.key+'|'+t.start).join(';');
 if(force||key!==shown){shown=key;markers.clearLayers();drawn.clear();updateStations(failed);const list=$('#list');list.replaceChildren();
  for(const t of visible){const coarse=t.quality==='coarse',p=trajectory.position(t.a,t.b,(time-t.start)/(t.end-t.start),paths),marker=L.marker([p.lat,p.lon],{icon:trainIcon(selected?.key===t.key)}).addTo(markers);
   const title=document.createElement('strong');title.textContent='№ '+t.number;const tag=document.createElement('span');tag.className='tag';tag.textContent='ESTIMATED';if(coarse)tag.style.color='#d19c49';const route=document.createElement('div');route.className='route';route.textContent=t.from+' → '+t.to;const between=document.createElement('div');between.className='between';between.textContent=(coarse?'From '+t.a.name+' toward '+t.b.name+' · stops unknown':'Between '+t.a.name+' and '+t.b.name)+' · estimated on railway';const timing=document.createElement('div');timing.className='timing';timing.textContent='From '+stamp(t.start)+' to '+stamp(t.end);const button=document.createElement('button');button.className='train';button.type='button';if(selected?.key===t.key)button.classList.add('selected');button.append(title,tag,route,between,timing);button.onclick=()=>showTrainRoute(t,marker,button);marker.on('click',()=>{showTrainRoute(t,marker,button);button.scrollIntoView({block:'nearest'})});marker.on('popupclose',()=>clearSelection());list.append(button);drawn.set(t.key+'|'+t.start,{t,marker});
  }
  if(selected){const entry=drawn.get(selected.key);if(entry)selected.marker=entry.marker;else clearSelection();}
  if(visibleUnknown.length){const heading=document.createElement('div');heading.className='unknown-heading';heading.textContent='Route unavailable · position not shown';list.append(heading);for(const t of visibleUnknown){const item=document.createElement('div');item.className='train unknown-train';const title=document.createElement('strong');title.textContent='№ '+t.number;const tag=document.createElement('span');tag.className='tag';tag.textContent='NO POSITION';const route=document.createElement('div');route.className='route';route.textContent=t.from+' → '+t.to;const detail=document.createElement('div');detail.className='between';detail.textContent='Last scheduled at '+t.station+' · '+stamp(t.start);item.append(title,tag,route,detail);list.append(item)}}
  const stationMatches=query?mappedStations.filter(s=>trajectory.name([s.name,...(s.names||[])].join(' ')).includes(query)).slice(0,30):[];if(stationMatches.length){const heading=document.createElement('div');heading.className='unknown-heading';heading.textContent='Mapped stations';list.append(heading);for(const s of stationMatches){const button=document.createElement('button');button.className='train';button.type='button';button.textContent=s.name;button.onclick=()=>map.setView([s.lat,s.lon],11);list.append(button)}}
  if(!visible.length&&!visibleUnknown.length&&!stationMatches.length){const empty=document.createElement('p');empty.className='empty';empty.textContent=active.length||unknown.length?'No trains match your search.':'No observed train journeys are active in the sampled timetable at this time.';list.append(empty)}
 }else for(const {t,marker} of drawn.values()){const p=trajectory.position(t.a,t.b,(time-t.start)/(t.end-t.start),paths);marker.setLatLng([p.lat,p.lon])}
}

// Merge the live worker feed with the committed snapshot: the worker carries
// today's freshly scraped rows, the snapshot adds earlier days and any
// tomorrow preview the GitHub Action last published.
function mergeFeed(live,saved){
 const dates=new Set((live.days||[]).map(d=>d.date));
 const extra=(saved?.days||[]).filter(d=>d&&Array.isArray(d.trains)&&!dates.has(d.date));
 return {...live,days:[...(live.days||[]),...extra]};
}
async function fetchJson(url,timeoutMs){const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),timeoutMs);try{const response=await fetch(url,{cache:'no-store',signal:ctrl.signal});if(!response.ok)throw Error('feed');const next=await response.json();if(!Array.isArray(next.stations)||!next.stations.length||typeof next.stations[0]!=='object')throw Error('invalid feed');return next}finally{clearTimeout(timer)}}
function adopt(next){data=next;try{localStorage.setItem('ktz-timetable-cache',JSON.stringify(next))}catch(e){}unlocated=[];legs=trajectory.segments(data,unlocated);if(!day){const s=liveStatus();if(s.live){day=s.today;time=s.now;followNow=true}else{const fb=latestAvailableDay();day=fb||data.date;followNow=!!fb;time=fb?mappedNow(fb):trajectory.dayStart(day)+12*3600000}}updateDays();draw(true)}
async function load(){try{
 const [live,saved]=await Promise.allSettled([fetchJson(FEED_URL+'?'+Date.now(),8000),fetchJson('timetable.json?'+Date.now(),8000)]);
 if(live.status==='fulfilled'){feedFailed=false;refreshFailed=saved.status!=='fulfilled';adopt(mergeFeed(live.value,saved.status==='fulfilled'?saved.value:null))}
 else if(saved.status==='fulfilled'){feedFailed=true;refreshFailed=false;adopt(saved.value)}
 else throw Error('all feeds failed');
}catch(e){console.error(e);refreshFailed=true;feedFailed=true;if(!data){const cached=restoreCache();if(cached){adopt(cached);return}$('#feed').textContent='Timetable unavailable';$('#list').textContent='The latest timetable could not be loaded.'}else draw(true)}}
function frame(timestamp){if(playing){if(lastFrame){const result=trajectory.advanceAcross(time,timestamp-lastFrame,Number(speed.value),availableDays());time=trajectory.capPresent(result.time,Date.now());day=dateAt(time);if(result.ended||time>=Date.now()-1000){stop();$('#timeline-note').textContent='Playback stopped at the present or the end of available data.'}}lastFrame=timestamp}if(timestamp-lastDraw>=200){draw();lastDraw=timestamp}requestAnimationFrame(frame)}
load();setInterval(load,300000);requestAnimationFrame(frame);
