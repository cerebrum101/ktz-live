const clean=s=>s.replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/g,' ').replace(/\s+/g,' ').trim();
function parseRows(html,station){if(!html.includes('station_schedule_form'))throw Error('unexpected station page');const trains=[];
 for(const row of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)){const cells=[...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x=>clean(x[1]));if(cells.length!==7)continue;
  const values=cells.map(x=>x.replace(/^[^:]{0,40}:\s*/,'').trim()),number=values[3].match(/\d{1,4}[А-ЯЁA-Z]?/u)?.[0];if(!number)continue;
  const train={station,number,departure:values[0].match(/\d{2}:\d{2}/)?.[0]||'',duration:values[1].match(/(?:\d+\.)?\d{2}:\d{2}/)?.[0]||'',arrival:values[2].match(/\d{2}:\d{2}/)?.[0]||'',from:values[4],to:values[5],frequency:values[6]};
  if(!train.departure||!train.duration||!train.arrival||!train.from||!train.to)throw Error('incomplete train row');trains.push(train);
 }return trains;}
function collect(stations,date,fetchPage){const trains=[],failed=[];let consecutive=0;
 for(let i=0;i<stations.length;i++){const [station,id]=stations[i];try{trains.push(...parseRows(fetchPage(id),station));consecutive=0}catch(e){failed.push(station);if(++consecutive>=3){failed.push(...stations.slice(i+1).map(s=>s[0]));break}}}
 if(!trains.length)throw Error(`no timetable data for ${date}`);return {date,trains,failed,stationCount:stations.length};}
function utcDay(value) {
 const match = typeof value === 'string' && /^(\d{2})-(\d{2})-(\d{4})$/.exec(value);
 if (!match) return NaN;
 const [day, month, year] = match.slice(1).map(Number);
 const date = new Date(0);
 date.setUTCFullYear(year, month - 1, day);
 if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return NaN;
 return date.getTime();
}
function retainDays(old, updates, today) {
 const base = utcDay(today);
 if (!Number.isFinite(base)) throw Error('invalid timetable reference date');
 const byDate = new Map();
 for (const snapshot of [...old, ...updates]) {
  if (!snapshot || !Array.isArray(snapshot.trains)) continue;
  const timestamp = utcDay(snapshot.date);
  if (!Number.isFinite(timestamp)) continue;
  const delta = (timestamp - base) / 86400000;
  if (delta >= -6 && delta <= 1) byDate.set(snapshot.date, snapshot);
 }
 return [...byDate.values()].sort((a, b) => utcDay(a.date) - utcDay(b.date));
}
module.exports={parseRows,collect,retainDays};
