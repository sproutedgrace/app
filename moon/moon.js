/* Moon Garden Fast — a 72-hour water fast timed to your birth moon, for Sprouted Grace.
   Seedlings (free): the full fast, garden, timer, birth-moon dial with the next window, water tracker,
   check-in, meditation link, and calendar reminders.
   Cedars: the 7-day no-meat prep week, The Seven Seeds during the fast, six windows ahead,
   2-hour water reminders, and a water log for each fast day. */
(function(){
'use strict';
const SIGNS=['Aries','Taurus','Gemini','Cancer','Leo','Virgo','Libra','Scorpio','Sagittarius','Capricorn','Aquarius','Pisces'];
const GLYPH=['♈︎','♉︎','♊︎','♋︎','♌︎','♍︎','♎︎','♏︎','♐︎','♑︎','♒︎','♓︎'];
const H=3600e3, D=24*H;
const DEFAULT_MED='https://youtu.be/-V6ZAvxUPRo';

/* ---- moon & sun math (Meeus, truncated; within about a minute of published ingress tables) ---- */
const R=Math.PI/180, nrm=x=>((x%360)+360)%360, jd=t=>t/86400000+2440587.5;
const TERMS=[[0,0,1,0,6288774],[2,0,-1,0,1274027],[2,0,0,0,658314],[0,0,2,0,213618],[0,1,0,0,-185116],[0,0,0,2,-114332],[2,0,-2,0,58793],[2,-1,-1,0,57066],[2,0,1,0,53322],[2,-1,0,0,45758],[0,1,-1,0,-40923],[1,0,0,0,-34720],[0,1,1,0,-30383],[2,0,0,-2,15327],[0,0,1,2,-12528],[0,0,1,-2,10980],[4,0,-1,0,10675],[0,0,3,0,10034],[4,0,-2,0,8548],[2,1,-1,0,-7888],[2,1,0,0,-6766],[1,0,-1,0,-5163],[1,1,0,0,4987],[2,-1,1,0,4036],[2,0,2,0,3994],[4,0,0,0,3861],[2,0,-3,0,3665],[0,1,-2,0,-2689],[2,0,-1,2,-2602],[2,-1,-2,0,2390],[1,0,1,0,-2348],[2,-2,0,0,2236],[0,1,2,0,-2120],[0,2,0,0,-2069]];
function moonLon(ms){const t=(jd(ms)+69/86400-2451545)/36525;
const Lp=218.3164477+481267.88123421*t-0.0015786*t*t,Dd=297.8501921+445267.1114034*t-0.0018819*t*t,M=357.5291092+35999.0502909*t,Mp=134.9633964+477198.8675055*t+0.0087414*t*t,F=93.272095+483202.0175233*t-0.0036539*t*t,E=1-0.002516*t;
let s=0;for(const[a,b,c,f,k]of TERMS){let v=k*Math.sin((a*Dd+b*M+c*Mp+f*F)*R);if(Math.abs(b)===1)v*=E;if(Math.abs(b)===2)v*=E*E;s+=v}
s+=3958*Math.sin((119.75+131.849*t)*R)+1962*Math.sin((Lp-F)*R)+318*Math.sin((53.09+479264.29*t)*R);
return nrm(Lp+s/1e6-0.00478*Math.sin((125.04452-1934.136261*t)*R))}
function sunLon(ms){const t=(jd(ms)-2451545)/36525,L0=280.46646+36000.76983*t,M=(357.52911+35999.05029*t)*R;
return nrm(L0+(1.914602-0.004817*t)*Math.sin(M)+0.019993*Math.sin(2*M)+0.000289*Math.sin(3*M)-0.00569-0.00478*Math.sin((125.04-1934.136*t)*R))}
const signAt=ms=>Math.floor(moonLon(ms)/30);
const winCache={};
function windowsFor(sign,from,count){
  const ck=sign+'|'+Math.floor(from/H)+'|'+count; if(winCache[ck]) return winCache[ck];
  const out=[];let t=from-3*D,prev=signAt(t);
  while(t<from+420*D&&out.filter(w=>w.end&&w.end>from).length<count){const t2=t+H,s=signAt(t2);
    if(s!==prev){let a=t,b=t2;while(b-a>30e3){const m=(a+b)/2;signAt(m)===prev?a=m:b=m}
      if(s===sign)out.push({start:b});else if(prev===sign&&out.length)out[out.length-1].end=b;prev=s}t=t2}
  return (winCache[ck]=out.filter(w=>w.end&&w.end>from).slice(0,count));
}

/* ---- state: saved to the member's account (tool_state), or this device in preview ---- */
let M=null, saveT=null, loadedFor=null;
const fresh=()=>({sign:null,prep:false,goal:96,medUrl:'',safety:false,meditate:null,ended:false,water:{},lastSip:null,feels:[],done:[]});
async function load(){
  const who = S.preview ? 'preview' : (S.user?.id||'');
  if(M && loadedFor===who) return M;
  loadedFor=who;
  if(S.preview || !S.sb){ M={...fresh(), ...(store('sg.moon')||{})}; return M; }
  try{ const { data } = await S.sb.from('tool_state').select('data').eq('tool','moon').maybeSingle(); M={...fresh(), ...(data?.data||{})}; }
  catch(e){ M=fresh(); }
  return M;
}
function save(now){
  clearTimeout(saveT);
  const go=async()=>{ if(S.preview||!S.sb){ store('sg.moon',M); return; }
    const { error } = await S.sb.from('tool_state').upsert({user_id:S.user.id, tool:'moon', data:M, updated_at:new Date().toISOString()});
    if(error) toast('Not saved: '+error.message); };
  if(now) go(); else saveT=setTimeout(go,600);
}
const PAID=()=>partner();
const PREP=()=>!!M.prep&&PAID();

/* ---- time helpers ---- */
const fmt=ms=>new Date(ms).toLocaleString([], {weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const dur=ms=>{ms=Math.max(0,ms);const d=Math.floor(ms/D),h=Math.floor(ms%D/H),m=Math.floor(ms%H/60e3);return(d?d+'d ':'')+h+'h '+String(m).padStart(2,'0')+'m'};
const dayKey=ms=>new Date(ms).toLocaleDateString('en-CA');
function defaultMed(w){if(!w)return null;const d=new Date(w.end-H);d.setHours(19,0,0,0);
  if(d.getTime()>w.end-H)d.setDate(d.getDate()-1);if(d.getTime()<w.start)return w.start+(w.end-w.start)/2;return d.getTime()}

/* ---- phases ---- */
function phase(now){const m=M.meditate;if(!m||M.ended)return{k:'none',g:0};
  const fast=m-72*H,prep=fast-7*D;
  if(PREP()&&now<prep)return{k:'wait',g:0,next:prep,nextL:'Prep week begins in'};
  if(!PREP()&&now<fast)return{k:'wait',g:0,next:fast,nextL:'Your fast begins in'};
  if(now<fast)return{k:'prep',g:.25*(now-prep)/(7*D),day:Math.floor((now-prep)/D)+1,next:fast,nextL:'Your fast begins in'};
  if(now<m){const h=(now-fast)/H;const nm=[24,48,72].find(x=>x>h);return{k:'fast',g:.25+.75*h/72,h,next:fast+nm*H,nextL:nm===72?'Meditation in':'Hour '+nm+' milestone in'}}
  if(now<m+12*H)return{k:'bloom',g:1};
  return{k:'done',g:1}}

/* ---- the moonlit garden picture ---- */
function scene(g){let s=`<defs><linearGradient id="mgsk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1B2A4A"/><stop offset="1" stop-color="#3D4F7A"/></linearGradient>
<radialGradient id="mgglow"><stop offset="0" stop-color="#F7F1DC" stop-opacity=".55"/><stop offset="1" stop-color="#F7F1DC" stop-opacity="0"/></radialGradient>
<linearGradient id="mgsoil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5B4630"/><stop offset="1" stop-color="#2E2318"/></linearGradient></defs>
<rect width="400" height="300" fill="url(#mgsk)"/>`;
for(let i=0;i<34;i++){const x=(i*97)%400,y=(i*53)%170,r=i%5?0.9:1.6;s+=`<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity="${.35+(i%4)*.15}"/>`}
s+=`<circle cx="318" cy="64" r="58" fill="url(#mgglow)"/><circle cx="318" cy="64" r="26" fill="#F7F1DC"/><circle cx="309" cy="57" r="5" fill="#E2D9BC"/><circle cx="326" cy="72" r="3.5" fill="#E2D9BC"/>
<path d="M0 250 Q100 226 200 244 T400 238 V300 H0Z" fill="url(#mgsoil)"/><path d="M0 252 Q100 228 200 246 T400 240" fill="none" stroke="#8A6A45" stroke-width="1.5"/>`;
s+='<g class="mg-plant">';
if(g<=0){s+=`<ellipse cx="200" cy="250" rx="9" ry="6" fill="#8a6a3e"/><ellipse cx="197" cy="248" rx="3" ry="2" fill="#b8925c"/>`}
else{const h=18+168*g,top=250-h;
s+=`<path d="M200 252 Q${200+12*g} ${250-h/2} 200 ${top}" stroke="#239E46" stroke-width="${3+3*g}" fill="none" stroke-linecap="round"/>`;
const n=Math.max(1,Math.floor(g*9));
for(let i=0;i<n;i++){const y=246-(i+1)*(h/(n+1.4)),side=i%2?1:-1,sz=10+8*g;
s+=`<ellipse cx="${200+side*sz*.9}" cy="${y}" rx="${sz}" ry="${sz*.42}" fill="${i%3?'#65D916':'#2FB352'}" transform="rotate(${side*-28} ${200+side*sz*.9} ${y})"/>`}
if(g>=1){for(let i=0;i<8;i++)s+=`<ellipse cx="200" cy="${top-16}" rx="9" ry="20" fill="#F2F2F2" transform="rotate(${i*45} 200 ${top})"/>`;
s+=`<circle cx="200" cy="${top}" r="9" fill="#D4A017"/><circle cx="200" cy="${top}" r="40" fill="url(#mgglow)"/>`}
else if(g>.8)s+=`<ellipse cx="200" cy="${top-6}" rx="7" ry="11" fill="#F2F2F2" opacity="${(g-.8)*5}"/>`}
s+='</g>';return s}

const lockBox=(why)=>`<div class="mg-lock"><span class="mg-tag">🔒 Cedar</span><p class="note" style="margin:8px 0">${why}</p><a class="btn small" href="#/partner">Become a Cedar</a></div>`;
const birthMoon=()=>M.sign==null?'':`<span class="mg-sign">${GLYPH[M.sign]} ${SIGNS[M.sign]}</span>`;

const css=`
.mg-hero{background:linear-gradient(160deg,#1B2A4A,#3D4F7A);color:#F7F1DC;border-radius:16px;padding:16px 18px;margin-bottom:12px;border-top:3px solid var(--gold)}
.mg-hero h1{color:#fff;font-size:28px}.mg-hero p{color:#E6E3F2;margin:4px 0 0}
.mg-sign{font-size:13px;font-weight:700;color:var(--muted);letter-spacing:.02em}
.mg-hero .mg-sign{color:#E6E3F2}
.mg-tabs{display:flex;gap:6px;overflow-x:auto;margin:0 0 12px;padding-bottom:2px}
.mg-tabs a{flex:none;padding:9px 14px;border-radius:999px;border:1px solid var(--edge);background:var(--paper);color:var(--text);font-weight:700;font-size:15px;text-decoration:none}
.mg-tabs a.on{background:var(--green);border-color:var(--green);color:#fff}
.mg-scene{border-radius:18px;overflow:hidden;aspect-ratio:4/3;background:#1B2A4A;margin-bottom:10px}.mg-scene svg{display:block;width:100%;height:100%}
.mg-plant{transform-origin:200px 250px;animation:mgsway 6s ease-in-out infinite}
@keyframes mgsway{0%,100%{transform:rotate(-1.2deg)}50%{transform:rotate(1.2deg)}}
@media(prefers-reduced-motion:reduce){.mg-plant{animation:none}}
.mg-stage{font-family:var(--serif);font-size:24px;margin:6px 0 2px}
.mg-miles{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin:12px 0}
.mg-mile{text-align:center;font-size:13px;color:var(--muted);padding:8px 2px;border-radius:12px;border:1px solid var(--edge);background:var(--paper)}
.mg-mile.done{background:var(--green);color:#fff;border-color:var(--green)}.mg-mile.now{border:2px solid var(--gold);color:var(--gold-ink);font-weight:700}
.mg-big{font-family:var(--serif);font-size:34px;line-height:1.05;font-variant-numeric:tabular-nums}
.mg-list{list-style:none;padding:0;margin:0}.mg-list li{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:12px 0;border-top:1px solid var(--line)}.mg-list li:first-child{border-top:0}
.mg-when{white-space:nowrap;font-variant-numeric:tabular-nums}
.mg-glass{width:96px;height:150px;border:3px solid var(--muted);border-top:0;border-radius:0 0 24px 24px;position:relative;overflow:hidden;flex:none}
.mg-glass i{position:absolute;left:0;right:0;bottom:0;background:linear-gradient(#9FD3F2,#4A8FD0);transition:height .6s}
.mg-bar{height:10px;border-radius:9px;background:var(--line);overflow:hidden}.mg-bar i{display:block;height:100%;background:#4A8FD0}
.mg-signs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:10px}
.mg-signs button{padding:9px 4px;font-size:14px;border-radius:12px;border:1px solid var(--edge);background:var(--paper);color:var(--text);font-weight:600;cursor:pointer}
.mg-signs button.on{background:var(--green);color:#fff;border-color:var(--green)}
.mg-dial{max-width:360px;margin:0 auto;aspect-ratio:1}.mg-dial svg{width:100%;height:100%}
.mg-lock{text-align:center;padding:8px 0}.mg-tag{display:inline-block;font-size:13px;padding:3px 10px;border-radius:999px;background:#FFF6DA;color:var(--gold-ink);font-weight:800;border:1px solid var(--gold)}
.mg-feel{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px}
.mg-feel a{display:block;text-align:center;padding:10px 6px;border-radius:12px;border:1px solid var(--edge);background:var(--paper);color:var(--text);font-weight:700;text-decoration:none}
.mg-check{display:flex;gap:10px;align-items:flex-start;font-weight:400;margin:8px 0}.mg-check input{width:22px;height:22px;flex:none;margin-top:2px}
`;
let styled=false;
function style(){ if(styled) return; styled=true; const s=document.createElement('style'); s.textContent=css; document.head.appendChild(s); }

let feelsCache=null;
async function feelings(){
  if(feelsCache) return feelsCache;
  const fallback=['Fear','Guilt','Anger','Hurt','Frustration','Disappointment','Not enough'].map((f,i)=>({feeling:f,n:['I','II','III','IV','V','VI','VII'][i]}));
  if(S.preview||!S.sb) return (feelsCache=window.SEEDS_PREVIEW?.seeds||fallback);
  try{ const { data } = await S.sb.rpc('seeds_preview'); feelsCache = Array.isArray(data)&&data.length ? data : fallback; }catch(e){ feelsCache=fallback; }
  return feelsCache;
}

let tickH=null;
async function view(tab){
  style(); renderNav('tools'); clearInterval(tickH);
  if(!signedIn()){ $app.innerHTML=header()+`<div class="mg-hero"><h1>Moon Garden Fast</h1><p>A 3-day water fast, timed to your birth moon, that ends in prayer and meditation.</p></div>`+joinGate('Free account needed','Make a free account to plan your fast and keep your garden.')+footer(); return; }
  $app.innerHTML=header()+'<div class="empty">Opening your Moon Garden…</div>';
  await load();
  if(M.sign==null && tab!=='setup') tab='setup';
  tab = ['garden','moon','water','seeds','setup'].includes(tab) ? tab : 'garden';
  const tabs=[['garden','Garden'],['moon','Birth moon'],['water','Water'],['seeds','Seven Seeds'],['setup','Setup']];
  $app.innerHTML=header()+`<div class="reader-head"><button class="back" onclick="location.hash='#/tools'">‹ Tools</button></div>
    <div class="mg-hero"><h1>Moon Garden Fast</h1><p>Your birth moon ${M.sign!=null?birthMoon():'is not set yet'}</p></div>
    <nav class="mg-tabs">${tabs.map(([k,l])=>`<a href="#/tools/moon/${k}" class="${k===tab?'on':''}" ${k===tab?'aria-current="page"':''}>${l}</a>`).join('')}</nav>
    <div id="mgBody"></div>
    <p class="note" style="text-align:center;margin-top:14px">A guide for prayer and fasting, not medical advice. Talk with your doctor before a long fast.</p>${footer()}`;
  const body=document.getElementById('mgBody');
  const draw = () => { if(!document.body.contains(body)) return clearInterval(tickH); ({garden,moon,water,seeds,setup})[tab](body, Date.now()); };
  await draw();
  if(tab==='garden'||tab==='water') tickH=setInterval(()=>{ if(!location.hash.startsWith('#/tools/moon')) return clearInterval(tickH); draw(); },30e3);
}

function garden(el, now){
  const p=phase(now); let st='', sub='';
  const sign=SIGNS[M.sign];
  if(p.k==='none'){st='Plant your seed';sub='Pick a window on the Birth moon tab to plan your fast.'}
  else if(p.k==='wait'){st='Your seed is in the ground';sub='Meditation planned for '+fmt(M.meditate)+', during your birth moon.'}
  else if(p.k==='prep'){st='Prep week · day '+p.day+' of 7';sub='No meat this week. Lots of water, simple food, early nights.'}
  else if(p.k==='fast'){st='Fasting · hour '+Math.floor(p.h)+' of 72';sub='Water only. Your garden grows with every hour.'}
  else if(p.k==='bloom'){st='Your garden is in bloom';sub='Time for the meditation. Then break your fast gently.'}
  else {st='The harvest is in';sub='Well done. Plan your next birth moon when you’re ready.'}
  const fastStart=M.meditate?M.meditate-72*H:0;
  const steps=[['Prep'],['24 h'],['48 h'],['72 h'],['Pray']];
  const miles=steps.map(([l],i)=>{ let done=false, cur=false;
    if(i===0){ done=PREP()&&M.meditate&&now>=fastStart; cur=p.k==='prep'; }
    else if(i<4){ const hh=[24,48,72][i-1]; done=(p.k==='fast'&&p.h>=hh)||p.k==='bloom'||p.k==='done'; cur=p.k==='fast'&&i===[24,48,72].findIndex(x=>x>p.h)+1; }
    else { done=p.k==='done'; cur=p.k==='bloom'; }
    if(i===0&&!PREP()) return `<div class="mg-mile" title="Prep week is a Cedar feature">${PAID()?'Prep':'🔒 Prep'}</div>`;
    return `<div class="mg-mile ${cur?'now':done?'done':''}">${l}</div>`; }).join('');
  const med = /^https:\/\//.test(M.medUrl||'') ? M.medUrl : DEFAULT_MED;
  const ready = p.k==='bloom'||(p.k==='fast'&&p.h>=71);
  let seedCard='';
  if(p.k==='fast'||p.k==='prep') seedCard = PAID()
    ? `<div class="card"><h2 style="font-size:21px">Which seed is stirring?</h2><p class="note">Fasting brings up what's buried. Tap the feeling that's coming up for you.</p><div class="mg-feel" id="mgFeel"></div></div>`
    : `<div class="card">${lockBox('Fasting stirs things up. Cedars can tend each of the Seven Seeds as it comes up during the fast.')}</div>`;
  el.innerHTML=`<div class="mg-scene"><svg viewBox="0 0 400 300" role="img" aria-label="Your garden">${scene(p.g)}</svg></div>
    <p class="mg-stage">${esc(st)}</p><p class="note" style="margin:0">${esc(sub)}</p>
    <div class="mg-miles">${miles}</div>
    ${p.next?`<div class="card"><p class="note" style="margin:0">${esc(p.nextL)}</p><div class="mg-big">${dur(p.next-now)}</div></div>`:''}
    ${seedCard}
    <div class="row"><a class="btn" href="${esc(med)}" target="_blank" rel="noopener" style="${ready?'':'opacity:.7'}">Open the meditation</a>${p.k==='fast'||p.k==='prep'?'<button class="btn quiet" id="mgEnd">End fast early</button>':''}</div>
    <p class="note" style="margin-top:10px">After the meditation, break your fast gently: water, then broth or a little fruit, then small meals.</p>`;
  if(document.getElementById('mgFeel')) feelings().then(fs=>{ const f=document.getElementById('mgFeel'); if(f) f.innerHTML=fs.map((s,i)=>`<a href="#/seeds/s/${i+1}">${esc(s.feeling)}</a>`).join(''); });
  const e=document.getElementById('mgEnd'); if(e) e.onclick=()=>{
    openSheet(`<h3>End your fast early?</h3><p>Listening to your body is wisdom, not weakness. Your garden keeps what it grew.</p><div class="row"><button class="btn" id="mgEndOk">End my fast</button><button class="btn quiet" id="mgEndNo">Keep going</button></div>`);
    document.getElementById('mgEndNo').onclick=closeSheet;
    document.getElementById('mgEndOk').onclick=()=>{ M.ended=true; M.done.push({meditate:M.meditate, ended:Date.now()}); save(true); closeSheet(); view('garden'); };
  };
  if(p.k==='done' && !M.done.some(x=>x.meditate===M.meditate)){ M.done.push({meditate:M.meditate, finished:true}); save(); }
}

function moon(el, now){
  const lon=moonLon(now), cur=Math.floor(lon/30), cx=150, cy=150;
  let s=`<circle cx="150" cy="150" r="140" fill="var(--paper)" stroke="var(--edge)"/>`;
  for(let i=0;i<12;i++){const a0=(180+i*30)*R,a1=(180+(i+1)*30)*R,mine=i===M.sign;
    const pt=(a,r)=>[cx+r*Math.cos(a),cy-r*Math.sin(a)];const[a,b]=pt(a0,140),[c,d]=pt(a1,140),[e,f]=pt(a1,92),[g,h]=pt(a0,92);
    s+=`<path d="M${a} ${b} A140 140 0 0 0 ${c} ${d} L${e} ${f} A92 92 0 0 1 ${g} ${h}Z" fill="${mine?'#239E46':'transparent'}" stroke="var(--edge)"/>`;
    const[tx,ty]=pt((180+i*30+15)*R,116);s+=`<text x="${tx}" y="${ty+6}" text-anchor="middle" font-size="17" fill="${mine?'#fff':'var(--muted)'}">${GLYPH[i]}</text>`}
  const ma=(180+lon)*R,mx=cx+72*Math.cos(ma),my=cy-72*Math.sin(ma);
  s+=`<defs><radialGradient id="mgmoon"><stop offset="0" stop-color="#D4A017" stop-opacity=".45"/><stop offset="1" stop-color="#D4A017" stop-opacity="0"/></radialGradient></defs>
    <line x1="150" y1="150" x2="${mx}" y2="${my}" stroke="var(--muted)" stroke-dasharray="3 4"/><circle cx="${mx}" cy="${my}" r="22" fill="url(#mgmoon)"/><circle cx="${mx}" cy="${my}" r="11" fill="#F7F1DC" stroke="#BDB59C"/>
    <text x="150" y="147" text-anchor="middle" font-size="12" fill="var(--muted)">your birth moon</text><text x="150" y="163" text-anchor="middle" font-size="12" font-weight="700" fill="var(--green-ink)">${SIGNS[M.sign]}</text>`;
  const ws=windowsFor(M.sign,now,PAID()?6:1), w0=ws[0];
  const line = !w0 ? '' : (w0.start<=now ? 'Your birth moon is here now, until '+fmt(w0.end)+'.' : 'Your birth moon returns in '+dur(w0.start-now)+'.');
  el.innerHTML=`<div class="card"><div class="mg-dial"><svg viewBox="0 0 300 300" role="img" aria-label="Moon dial. The moon is moving toward your birth moon.">${s}</svg></div>
      <p class="mg-stage" style="text-align:center">${esc(line)}</p><p class="note" style="text-align:center;margin:0">The moon is passing through ${SIGNS[cur]} right now.</p></div>
    <div class="card"><h2 style="font-size:21px">When your birth moon returns</h2>
      <p class="note">About once a month the moon passes through the same part of the sky it was in for your birth sign, for about 2½ days. Pick a window and choose when you'll pray and meditate inside it. Your 72-hour fast counts back from that time.</p>
      <ul class="mg-list">${ws.map((w,i)=>{ const picked=M.meditate&&M.meditate>=w.start&&M.meditate<=w.end;
        return `<li><div><div class="mg-when">${fmt(w.start)}</div><div class="note mg-when">to ${fmt(w.end)}</div></div><button class="btn small ${picked?'':'outline'}" data-w="${i}">${picked?'Planned':'Pick'}</button></li>`; }).join('')}
      ${PAID()?'':`<li style="display:block">${lockBox('See your next six birth moons and plan ahead.')}</li>`}</ul></div>`;
  el.querySelectorAll('[data-w]').forEach(b=>b.onclick=()=>pickWindow(ws[+b.dataset.w]));
}

function pickWindow(w){
  const loc=ms=>{const d=new Date(ms-new Date(ms).getTimezoneOffset()*60e3);return d.toISOString().slice(0,16)};
  const safety = M.safety ? '' : `<div style="margin-top:12px"><b>Before you fast</b>
    <label class="mg-check"><input type="checkbox" class="mgsf"><span>I'm not pregnant or nursing, not under 18, and have no history of an eating disorder.</span></label>
    <label class="mg-check"><input type="checkbox" class="mgsf"><span>If I have diabetes, kidney or heart problems, low blood pressure, or take medicine, I've talked with my doctor first.</span></label>
    <label class="mg-check"><input type="checkbox" class="mgsf"><span>I'll stop and eat if I feel faint, confused, or my heart races, and get help if it doesn't pass.</span></label></div>`;
  openSheet(`<h3>When will you pray and meditate?</h3><p class="note">Choose a time during your birth moon.</p>
    <input type="datetime-local" id="mgPick" min="${loc(w.start)}" max="${loc(w.end)}" value="${loc(defaultMed(w))}">
    <p class="note" id="mgPlan"></p>${safety}
    <div class="row"><button class="btn" id="mgOk">Plant my seed</button><button class="btn quiet" id="mgNo">Cancel</button></div>`);
  const q=id=>document.getElementById(id);
  const plan=()=>{ const t=new Date(q('mgPick').value).getTime(); if(!t) return;
    q('mgPlan').textContent=(PREP()?'No-meat prep starts '+fmt(t-72*H-7*D)+'. ':'')+'Water fast starts '+fmt(t-72*H)+'.'; };
  q('mgPick').oninput=plan; plan(); q('mgNo').onclick=closeSheet;
  q('mgOk').onclick=()=>{ let t=new Date(q('mgPick').value).getTime(); if(!t) return; t=Math.min(Math.max(t,w.start),w.end);
    if(!M.safety){ if([...document.querySelectorAll('.mgsf')].some(c=>!c.checked)){ q('mgPlan').textContent='Please check each box first.'; return; } M.safety=true; }
    M.meditate=t; M.ended=false; save(true); closeSheet(); toast('Your seed is planted. 🌱'); location.hash='#/tools/moon/garden'; };
}

function water(el, now){
  const today=M.water[dayKey(now)]||[], oz=today.reduce((a,b)=>a+b,0);
  const m=M.meditate; let cal='';
  if(m){ const g=(t,e)=>{const z=x=>new Date(x).toISOString().replace(/[-:]|\.\d+/g,'');return'https://calendar.google.com/calendar/render?action=TEMPLATE&text='+encodeURIComponent(t)+'&dates='+z(e)+'/'+z(e+30*60e3)};
    const items=[]; if(PREP()) items.push(['No-meat prep week begins',m-72*H-7*D]); items.push(['Water fast begins (72 hours)',m-72*H],['Pray and meditate, then break fast gently',m]);
    const wr=g('Drink water — Moon Garden Fast',m-72*H+2*H)+'&recur='+encodeURIComponent('RRULE:FREQ=HOURLY;INTERVAL=2;COUNT=35');
    cal = items.map(([t,e])=>`<li><div><div>${esc(t)}</div><div class="note mg-when">${fmt(e)}</div></div><a class="btn small outline" href="${g(t,e)}" target="_blank" rel="noopener">Add</a></li>`).join('')
      + (PAID()?`<li><div><div>Water reminder every 2 hours</div><div class="note">During the 72 hours</div></div><a class="btn small outline" href="${wr}" target="_blank" rel="noopener">Add</a></li>`:`<li style="display:block">${lockBox('Water reminders every 2 hours, plus the prep week on your calendar.')}</li>`);
  } else cal='<li><span class="note">Plan a fast first.</span></li>';
  let days='';
  if(PAID()){ days = m ? [0,1,2].map(i=>{ const f=m-72*H, k=dayKey(f+i*D+H), v=(M.water[k]||[]).reduce((a,b)=>a+b,0);
      return `<div style="margin:10px 0"><div class="row" style="justify-content:space-between;margin:0"><span>Day ${i+1} · ${new Date(f+i*D).toLocaleDateString([], {weekday:'short',month:'short',day:'numeric'})}</span><span class="mg-when">${v} oz</span></div><div class="mg-bar"><i style="width:${Math.min(100,v/M.goal*100)}%"></i></div></div>`; }).join('')
    : '<p class="note">Plan a fast to see your three days here.</p>'; }
  else days = lockBox('See your water for each of your three fast days.');
  const last = M.lastSip ? 'Last water: '+dur(now-M.lastSip)+' ago. '+(now-M.lastSip>2*H?'Time for a glass.':'You’re on track.') : 'Log your first glass to start the clock.';
  el.innerHTML=`<div class="card"><div class="row" style="gap:18px;flex-wrap:nowrap;margin:0;align-items:center"><div class="mg-glass"><i style="height:${Math.min(100,oz/M.goal*100)}%"></i></div>
      <div><p class="note" style="margin:0">Today</p><div class="mg-big">${oz} oz</div><p class="note" style="margin:0">of ${M.goal} oz goal</p>
      <div class="row"><button class="btn small outline" data-oz="4">+4 oz</button><button class="btn small" data-oz="8">+8 oz</button><button class="btn small outline" data-oz="16">+16 oz</button><button class="btn small quiet" id="mgUndo">Undo</button></div></div></div></div>
    <div class="card"><h2 style="font-size:21px">How do you feel?</h2><p class="note">${esc(last)}</p>
      <div class="row"><button class="btn small outline" data-feel="strong">Strong</button><button class="btn small outline" data-feel="okay">Okay</button><button class="btn small outline" data-feel="shaky">Shaky or dizzy</button></div><p class="note" id="mgFeelMsg"></p></div>
    <div class="card"><h2 style="font-size:21px">Your three fast days</h2>${days}</div>
    <div class="card"><h2 style="font-size:21px">Reminders</h2><p class="note">Put your fast on your calendar so your phone reminds you, even when the app is closed.</p><ul class="mg-list">${cal}</ul></div>`;
  el.querySelectorAll('[data-oz]').forEach(b=>b.onclick=()=>{ const k=dayKey(Date.now()); (M.water[k]=M.water[k]||[]).push(+b.dataset.oz); M.lastSip=Date.now(); save(); water(el,Date.now()); });
  document.getElementById('mgUndo').onclick=()=>{ const k=dayKey(Date.now()); (M.water[k]||[]).pop(); save(); water(el,Date.now()); };
  el.querySelectorAll('[data-feel]').forEach(b=>b.onclick=()=>{ const f=b.dataset.feel; M.feels.push([Date.now(),f]); M.feels=M.feels.slice(-60); save();
    document.getElementById('mgFeelMsg').textContent = f==='shaky'
      ? 'Sit or lie down and sip some water. If you feel faint, confused, or your heart is racing, end the fast and eat something small. Get help if it doesn’t pass. Stopping is not failing.'
      : f==='okay' ? 'Steady is good. Keep sipping, rest when you can, and pray through what comes up.' : 'Praise God. Keep your water up and use the strength to pray.'; });
}

async function seeds(el){
  if(!PAID()){ el.innerHTML=`<div class="card"><h2 style="font-size:21px">The Seven Seeds</h2><p>Fasting brings up what's buried. The Seven Seeds walks you through each feeling as it comes up, so you tend it instead of fighting it.</p>${lockBox('Open for Cedars, and for 90 days with The Seven Seeds bundle.')}</div>`; return; }
  el.innerHTML='<div class="empty">Loading…</div>';
  const fs=await feelings();
  el.innerHTML=`<div class="card"><h2 style="font-size:21px">Tend your seeds</h2><p class="note">When a feeling comes up during the fast, open its seed. Name it, hear it, and heed it, then let it pass.</p>
    <div class="mg-feel">${fs.map((s,i)=>`<a href="#/seeds/s/${i+1}">${esc(s.feeling)}<br><small class="note">${esc(s.n||'')}${s.name?' · '+esc(s.name):''}</small></a>`).join('')}</div></div>`;
}

function setup(el){
  el.innerHTML=`<div class="card"><h2 style="font-size:21px">Your birth moon</h2><p class="note">Pick the sign you were born under. Not sure? Use your birth date below.</p>
      <div class="mg-signs">${SIGNS.map((n,i)=>`<button data-s="${i}" class="${i===M.sign?'on':''}" aria-pressed="${i===M.sign}">${GLYPH[i]} ${n}</button>`).join('')}</div>
      <label for="mgBday">Birth date and time</label><div class="row" style="flex-wrap:nowrap;margin-top:4px"><input type="date" id="mgBday"><input type="time" id="mgBtime" value="12:00"></div>
      <div class="row"><button class="btn outline small" id="mgFind">Find my birth moon</button></div><p class="note" id="mgSignMsg"></p></div>
    <div class="card"><h2 style="font-size:21px">Your fast</h2>
      <label class="mg-check"><input type="checkbox" id="mgPrep" ${M.prep&&PAID()?'checked':''} ${PAID()?'':'disabled'}><span>Add the 7-day no-meat prep before the fast (for the overachiever)${PAID()?'':' <span class="mg-tag">🔒 Cedar</span>'}</span></label>
      <label for="mgGoal">Daily water goal (oz)</label><input type="number" id="mgGoal" min="32" max="200" step="8" value="${M.goal}">
      <label for="mgMed">Meditation link</label><input type="url" id="mgMed" placeholder="${DEFAULT_MED}" value="${esc(M.medUrl||'')}">
      <p class="note">Leave it blank to use Dr. Joe Dispenza's pineal gland meditation.</p>
      <div class="row"><button class="btn quiet small" id="mgClear">Clear my planned fast</button></div></div>`;
  const q=id=>document.getElementById(id);
  el.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>{ M.sign=+b.dataset.s; M.meditate=null; save(true); toast('Saved. Now pick a window.'); location.hash='#/tools/moon/moon'; });
  q('mgFind').onclick=()=>{ const d=q('mgBday').value; if(!d) return (q('mgSignMsg').textContent='Enter your birth date first.');
    const t=new Date(d+'T'+(q('mgBtime').value||'12:00')).getTime(), l=sunLon(t), s=Math.floor(l/30), edge=Math.min(l%30,30-l%30);
    M.sign=s; M.meditate=null; save(true); setup(el);
    q('mgSignMsg').textContent='Your birth moon is '+SIGNS[s]+'.'+(edge<1.2?' You were born close to a sign change, so your birth time matters here.':''); };
  q('mgPrep').onchange=e=>{ M.prep=e.target.checked; save(); };
  q('mgGoal').onchange=e=>{ M.goal=Math.min(200,Math.max(32,+e.target.value||96)); save(); };
  q('mgMed').onchange=e=>{ M.medUrl=e.target.value.trim(); save(); };
  q('mgClear').onclick=()=>{ M.meditate=null; M.ended=false; save(true); toast('Cleared.'); };
}

// Small summary for the Home dashboard
async function stats(){
  if(!signedIn()) return null;
  await load(); const now=Date.now();
  if(M.sign==null) return {set:false};
  const p=phase(now), oz=(M.water[dayKey(now)]||[]).reduce((a,b)=>a+b,0);
  const w=windowsFor(M.sign,now,1)[0];
  return {set:true, k:p.k, hour:p.h, oz, goal:M.goal, next:w?w.start:null, inNow:w&&w.start<=now, meditate:M.meditate, sign:SIGNS[M.sign], done:M.done.length};
}
window.MOON = { route: parts => view(parts[2]||'garden'), stats, stop: ()=>clearInterval(tickH), _dur: dur };
})();
