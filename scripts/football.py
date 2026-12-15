"""Playercompare • 12 competitions • source Bongda24h.vn"""
import json, os, re, time, urllib.request, urllib.robotparser
from pathlib import Path
from collections import defaultdict
from lxml import html

BASE='https://bongda24h.vn/'
UA='Playercompare/1.0 ('+os.getenv('GITHUB_REPOSITORY','noncommercial football statistics')+')'
aliases=json.loads(Path(__file__).with_name("aliases.json").read_text(encoding="utf8"))
def name(x):return aliases.get(x.strip(),x.strip())
def require(ok,msg):
    if not ok:raise ValueError(msg)
def get(path,robots=None):
    url=BASE+path
    if robots:require(robots.can_fetch(UA,url),'robots.txt: '+path)
    cache=Path('.cache/vleague')/path
    cache.parent.mkdir(parents=True,exist_ok=True)
    if cache.exists() and 0<=time.time()-cache.stat().st_mtime<1800:return cache.read_bytes()
    time.sleep(1.2)
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':UA}),timeout=35) as r:
        require(r.url==url,'Unexpected redirect')
        body=r.read(5000001)
        require(0<len(body)<=5000000,'Invalid response')
    cache.write_bytes(body)
    return body
def text(x):return ' '.join(x.text_content().split())
LEAGUES={
'MLS':('mls-nha-nghe-my',103),'Saudi Pro League':('vdqg-saudi-arabia',261),
'V.League 1':('vleague',25),'V.League 2':('hang-nhat-viet-nam',63),
'Vietnamese National Cup':('cup-quoc-gia-viet-nam',62),'Shopee Cup':('asean-club-championship',40),
'UEFA Europa League':('europa-league',18),'UEFA Conference League':('europa-conference-league',117),
'FA Cup':('cup-fa',17),'AFC Champions League Elite':('afc-champions-league',65),
'AFC Champions League Two':('afc-champions-league-two',66),'FIFA U17 World Cup':('u17-world-cup',298)}
def paths():
 for kind in ('bang-xep-hang','lich-thi-dau','ket-qua'):
    for league,(slug,num) in LEAGUES.items():
        if kind=='bang-xep-hang' and num in (17,62):continue
        yield league,kind,f'{slug}/{kind}-{num}.html'
def policy():
 r=urllib.robotparser.RobotFileParser()
 rules=get('robots.txt').decode('utf-8-sig')
 require('user-agent:' in rules.lower(),'Invalid robots.txt')
 r.parse(rules.splitlines())
 return r

from datetime import datetime, timedelta, timezone
VN=timezone(timedelta(hours=7))
today=datetime.now(VN).date()
window={(today+timedelta(days=i)).strftime('%d/%m'):today+timedelta(days=i) for i in range(-2,15)}
root=Path('src/data')
def load(p,default):
    return json.loads(p.read_text('utf8')) if p.exists() else default
def put(p,data):
    if load(p,None)==data:return
    tmp=p.with_suffix('.tmp')
    tmp.write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n','utf8')
    tmp.replace(p)
def stamp(f):
    return datetime.fromisoformat(f['date'].replace('Z','+00:00')).astimezone(VN).date()
def ident(l,d,h,a):
    return (l,d,*sorted([h,a]))
def key(f):
    return ident(f['league'],stamp(f),f['home']['name'],f['away']['name'])
def outcome(a,b):
    return 'W' if a>b else 'L' if a<b else 'D'
def extract(doc,league,fixtures,history):
    seen=set()
    for b in doc.xpath('//div[@class="football-match"]'):
        def val(c):
            return next((text(x) for x in b.xpath('.//*[contains(concat(" ",normalize-space(@class)," ")," '+c+' ")]')),'')
        teams=[name(el.get('title') or ''.join(el.xpath('./text()'))) for el in b.xpath('.//*[contains(@class,"name-club")]')]
        if len(teams)!=2 or any(not x or x.upper() in ('TBD','TBA','UNKNOWN','CHƯA XÁC ĐỊNH') for x in teams):continue
        h,a=teams
        clock=val('time')
        date=val('date')
        score=re.fullmatch(r'(\d+)\s*[-–:]\s*(\d+)',val('soccer-scores'))
        ns=bool(re.fullmatch(r'([01]\d|2[0-3]):[0-5]\d',clock))
        status='NS' if ns else {'Hoãn':'PST','Hủy':'CANC','Huỷ':'CANC','H1':'1H','H2':'2H','KT':'FT'}.get(clock,clock)
        if re.fullmatch(r"\d+(?:\+\d+)?['′]",clock):status='LIVE'
        if status not in 'NS FT AET PEN PST CANC 1H HT 2H ET LIVE'.split():continue
        if status not in ('NS','PST','CANC'):
            if not score:continue
            x,y=map(int,score.groups())
            if status=='FT':
                match=(date,h,a)
                if match not in seen:
                    seen.add(match)
                    history[h].append((x,y,match))
                    history[a].append((y,x,match))
        if date not in window:continue
        day=window[date]
        k=ident(league,day,h,a)
        prev=fixtures.get(k,{})
        if ns:
            if prev.get('status') in ('FT','AET','PEN'):continue
            utc=datetime.fromisoformat(str(day)+'T'+clock).replace(tzinfo=VN).astimezone(timezone.utc)
            for other,prior in list(fixtures.items()):
                if other!=k and other[0]==league and other[2:]==k[2:] and prior['status']=='NS' and abs((datetime.fromisoformat(prior['date'].replace('Z','+00:00'))-utc).total_seconds())<=21600:
                    fixtures.pop(other)
            dateiso=utc.strftime('%Y-%m-%dT%H:%M:%SZ')
        else:
            dateiso=prev.get('date')
            if not dateiso:
                print('::warning::Missing kickoff',league,date,h,a)
                continue
        f=dict(date=dateiso,league=league,status=status,home={'name':h},away={'name':a})
        rnd=val('vongbang') or prev.get('round')
        if prev.get('round') and rnd in ('V.Bảng','Khác','CK','Play off','Bảng A','Bảng B'):rnd=prev['round']
        if rnd:f['round']='Regular Season - '+rnd if rnd.isdigit() and league in ('MLS','V.League 1','V.League 2','Saudi Pro League') else rnd
        if prev.get('venue'):f['venue']=prev['venue']
        if status not in ('NS','PST','CANC'):f['goals']=dict(home=x,away=y)
        fixtures[k]=f

def standings(table,old,history):
    prior={r['team']['name']:r for r in old['rows']}
    rows=[];used=defaultdict(int)
    for tr in table.xpath('.//tr'):
        cols=[text(c) for c in tr.xpath('./td|./th')]
        if len(cols)<8 or not cols[0].isdigit():continue
        club=name(cols[1])
        b=prior.pop(club)
        pos,p,w,d,l,gd,points=map(int,[cols[0]]+cols[2:8])
        require(pos==len(rows)+1 and min(w,d,l)>=0 and p==w+d+l,club+' inconsistent W/D/L')
        delta=p-b['played']
        require(0<=delta<=len(history[club]),club+' missing results or stale table')
        new=history[club][:delta]
        for _,_,mid in new:used[mid]+=1
        changes=''.join(outcome(x,y) for x,y,_ in new[::-1])
        for field,v,c in [('won',w,'W'),('draw',d,'D'),('lost',l,'L')]:
            require(v==b[field]+changes.count(c),club+' inconsistent '+field)
        gf=b['gf']+sum(x for x,y,_ in new)
        ga=b['ga']+sum(y for x,y,_ in new)
        require(gf-ga==gd,club+' GD mismatch')
        form=''.join(cols[8].split()).translate(str.maketrans('THB','WDL')) if len(cols)>8 else ''
        if len(form)!=min(5,p) or not set(form)<=set('WDL'):
            form=(b.get('form','')+changes)[-5:]
            if len(form)!=min(5,p):form=''
        require(not form or (len(form)==min(5,p) and set(form)<=set('WDL') and form.endswith(changes[-5:])),club+' invalid form')
        rows.append(dict(pos=pos,team={'name':club},played=p,won=w,draw=d,lost=l,gf=gf,ga=ga,gd=gd,points=points,form=form))
    require(not prior and all(n==2 for n in used.values()),'Incomplete table or unpaired results')
    require(sum(r['gd'] for r in rows)==sum(r['won']-r['lost'] for r in rows)==0,'Unbalanced table')
    return dict(season=old['season'],rows=rows)
def main():
    root.mkdir(parents=True,exist_ok=True)
    fp=root/'fixtures-manual.json';sp=root/'standings-manual.json'
    fixtures={key(f):f for f in load(fp,{'fixtures':[]})['fixtures'] if stamp(f) in window.values()}
    tables=load(sp,{'tables':{}})['tables']
    baseline=load(Path(__file__).with_name('baseline.json'),{})
    policyfile=policy()
    pages={};warnings=[]
    for l,k,p in paths():
        try:
            doc=html.fromstring(get(p,policyfile).decode('utf8'))
            require(doc.xpath('//h1'),'Missing heading')
            pages[l,k]=doc
        except Exception as exc:warnings.append(f'{l} {k}: {exc}')
    require(any(k=='lich-thi-dau' for _,k in pages) and any(k=='ket-qua' for _,k in pages),'No usable fixture feeds')
    for l in LEAGUES:
        hist=defaultdict(list)
        for k in ['lich-thi-dau','ket-qua']:
            if (l,k) not in pages:continue
            try:extract(pages[l,k],l,fixtures,hist if k=='ket-qua' else defaultdict(list))
            except Exception as exc:warnings.append(f'{l} {k}: {exc}')
        doc=pages.get((l,'bang-xep-hang'))
        count=0
        if doc is not None:
            season=re.search(r'Mùa\s+(\d{4}(?:/\d{4})?)',' '.join(map(text,doc.xpath('//h2'))))
            for t in doc.xpath('//table[@class="table-bxh"]'):
                label=text(t.xpath('.//tr')[0][0]).removeprefix('Bảng ')
                if l=='MLS' and label!='TT':continue
                suffix={'Miền Đông':'East','Miền Tây':'West'}.get(label,'Group '+label)
                keyname=l if label=='TT' else l+' - '+suffix
                try:
                    old=tables.get(keyname,baseline.get(keyname))
                    require(old and season and old['season']==season[1],'Missing season baseline')
                    tables[keyname]=standings(t,old,hist)
                    count+=1
                except Exception as exc:warnings.append(f'{keyname}: {exc}')
            if not count:warnings.append(l+' no valid table updates')
        print(l,sum(f['league']==l for f in fixtures.values()),'fixtures;',count,'tables verified')
    for keyname,old in baseline.items():
        if keyname not in tables:
            league=keyname.split(' - ')[0]
            doc=pages.get((league,'bang-xep-hang'))
            if doc is not None and any('Mùa '+old['season']+')' in text(h) for h in doc.xpath('//h2')):
                tables[keyname]=old
                warnings.append(keyname+' using bundled baseline dated 2026-12-15')
    for match,f in list(fixtures.items()):
        if f['status']=='NS' and stamp(f)<today and datetime.fromisoformat(f['date'].replace('Z','+00:00'))<datetime.now(VN)-timedelta(hours=4):
            warnings.append('No verified result for '+str(match))
            del fixtures[match]
    for msg in warnings:print('::warning::'+msg)
    put(fp,{'fixtures':sorted(fixtures.values(),key=lambda f:f['date'])})
    put(sp,{'tables':tables})
    if os.getenv('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'],'a') as out:
            print(f'Bongda24h.vn • {len(pages)}/34 pages • {len(fixtures)} fixtures • {len(tables)} tables',file=out)
            for msg in warnings:print('- '+msg,file=out)
if __name__=='__main__':main()
