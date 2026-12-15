import fs from 'node:fs'
const allowedTables=JSON.parse(fs.readFileSync('scripts/baseline.json','utf8'))
const leagues='MLS|Saudi Pro League|V.League 1|V.League 2|Vietnamese National Cup|Shopee Cup|UEFA Europa League|UEFA Conference League|FA Cup|AFC Champions League Elite|AFC Champions League Two|FIFA U17 World Cup'.split('|')
const dir='src/data/', merge=process.argv.includes('--merge')
let errors=0
function check(ok,path,msg){if(!ok){errors++;console.error(path+' — '+msg)}return !!ok}
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
function fields(o,path,allowed){
 if(!check(obj(o),path,'Cần object'))return false
 for(const k of Object.keys(o))check(allowed.split(' ').includes(k),path+'.'+k,'Trường ngoài đặc tả')
 return true
}
function read(k,manual=true){
 const file=dir+k+(manual?'-manual':'')+'.json'
 try{
 const root=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(fs.readFileSync(file)))
 const key=k==='fixtures'?'fixtures':'tables'
 if(manual)fields(root,file,key)
 if(check(key==='fixtures'?Array.isArray(root?.fixtures):obj(root?.tables),file,'Sai cấu trúc '+key))return root
 }catch(e){check(false,file,e.message)}
 return {}
}
const norm=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('đ','d').replace(/[^\p{L}\p{N}]+/gu,' ').replace(/\b(fc|cf|sc|ac|afc|cd|club)\b/g,'').replaceAll(' ','')
const names=new Map()
function team(o,p){
 if(!fields(o,p,'name')||!check(typeof o.name==='string'&&o.name.trim()===o.name,p+'.name','Tên không hợp lệ'))return ''
 const id=norm(o.name)
 check(id&&!/^(tbd|tba|unknown|tobedetermined)$/.test(id),p+'.name','Thiếu tên hoặc chưa xác định')
 if(names.has(id)&&names.get(id)!==o.name)console.warn(p,'Kiểm tra tên khác nhau:',names.get(id),o.name)
 names.set(id,o.name);return id
}
const day=t=>new Date(t+7*3600000).toISOString().slice(0,10)
const now=Date.now(), from=day(now-2*86400000),to=day(now+14*86400000)
const key=(t,h,a)=>JSON.stringify([day(t),...[h,a].sort()])
const fixtures=read('fixtures').fixtures??[],tables=read('standings').tables??{}
const seen=new Set(),uint=x=>Number.isSafeInteger(x)&&x>=0
for(const [i,f] of fixtures.entries()){
 const p='fixtures-manual.json.fixtures['+i+']'
 if(!fields(f,p,'date league status home away round venue goals'))continue
 check(leagues.includes(f.league),p+'.league','Tên giải không chuẩn')
 const h=team(f.home,p+'.home'),a=team(f.away,p+'.away')
 check(h!==a,p,'Trùng hai đội')
 const t=typeof f.date==='string'?Date.parse(f.date):NaN
 if(check(Number.isFinite(t)&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(f.date)&&new Date(t).toISOString().slice(0,19)===f.date.slice(0,19),p+'.date','Cần ngày giờ UTC hợp lệ kết thúc Z')){
 check(day(t)>=from&&day(t)<=to,p+'.date','Ngoài khoảng '+from+' đến '+to+' GMT+7')
 const id=key(t,h,a);check(!seen.has(id),p,'Trùng ngày và cặp đội');seen.add(id)
 }
 for(const k of ['round','venue'])if(k in f)check(typeof f[k]==='string'&&f[k].trim(),p+'.'+k,'Bỏ trường thiếu')
 if(['NS','PST','CANC'].includes(f.status))check(!('goals'in f),p+'.goals','Phải bỏ tỷ số')
 else if(check('1H HT 2H ET LIVE FT AET PEN'.split(' ').includes(f.status),p+'.status','Trạng thái không hợp lệ')&&fields(f.goals,p+'.goals','home away'))
 for(const k of ['home','away'])check(uint(f.goals[k]),p+'.goals.'+k,'Cần số nguyên không âm')
}
for(const [league,b] of Object.entries(tables)){
 const p='standings-manual.json.tables.'+league
 check(Object.hasOwn(allowedTables,league)&&!['FA Cup','Vietnamese National Cup'].includes(league),p,'Giải chưa được phép có bảng')
 if(!fields(b,p,'season rows'))continue
 const m=typeof b.season==='string'&&b.season.match(/^(\d{4})(?:\/(\d{4}))?$/)
 check(m&&(!m[2]||+m[2]===+m[1]+1),p+'.season','Mùa không hợp lệ')
 if(!check(Array.isArray(b.rows)&&b.rows.length,p+'.rows','Cần bảng có đội'))continue
 const ids=new Set()
 for(const [i,r] of b.rows.entries()){
 const q=p+'.rows['+i+']'
 if(!fields(r,q,'pos team played won draw lost gf ga gd points form'))continue
 const id=team(r.team,q+'.team');check(!ids.has(id),q+'.team','Trùng đội');ids.add(id)
 check(r.pos===i+1,q+'.pos','Phải là '+(i+1))
 for(const k of ['played','won','draw','lost','gf','ga'])check(uint(r[k]),q+'.'+k,'Cần số nguyên không âm')
 check(r.played===r.won+r.draw+r.lost,q+'.played','Sai tổng thắng hòa thua')
 check(Number.isSafeInteger(r.gd)&&r.gd===r.gf-r.ga,q+'.gd','Sai hiệu số')
 if(check(Number.isSafeInteger(r.points),q+'.points','Cần điểm thực tế')&&r.points!==3*r.won+r.draw)console.warn(q,'Kiểm tra điểm thực tế',r.points)
 check(typeof r.form==='string'&&/^[WDL]{0,5}$/.test(r.form)&&(!r.form||r.form.length===Math.min(5,r.played)),q+'.form','Cần chuỗi rỗng hoặc phong độ gần nhất')
 }
}
if(errors)process.exit(1)
console.log(from,to,fixtures.length,'trận,',Object.keys(tables).length,'bảng. Chỉ kiểm tra cấu trúc và phép tính.')
if(!fixtures.length||!Object.keys(tables).length)console.warn('Có tập dữ liệu trống')
if(merge){
 const f=read('fixtures',false),s=read('standings',false)
 if(errors)process.exit(1)
 const previous=fs.existsSync('.cache/previous-manual.json')?JSON.parse(fs.readFileSync('.cache/previous-manual.json','utf8')).fixtures:[]
 const prior=new Set(previous.map(g=>JSON.stringify(g)))
 const base=f.fixtures.filter(g=>!prior.has(JSON.stringify(g))&&!seen.has(key(Date.parse(g.date),norm(g.home.name),norm(g.away.name))))
 f.fixtures=base.concat(fixtures).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date))
 s.tables={...s.tables,...tables}
 for(const [k,v] of Object.entries({fixtures:f,standings:s}))fs.writeFileSync(dir+k+'.json.tmp',JSON.stringify(v,null,2)+'\n')
 for(const k of ['fixtures','standings'])fs.renameSync(dir+k+'.json.tmp',dir+k+'.json')
}
