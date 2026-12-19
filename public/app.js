{
const $=s=>document.querySelector(s), main=$('#main'), modal=$('#modal');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ls={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}}};
const DIFF=['Any','Easy','Medium','Hard'];
const COLORS=['#ff4f81','#2348d8','#17924d','#ff8a1f','#8b5cf6','#0ea5b7','#dc3049','#a16207'];
const DAY=864e5;
const DEFAULT_SET='gk',DEFAULT_SET_NAME='General Knowledge';
const S={ready:false,all:[],qs:[],sets:[],set:ls.get('ft-set')||DEFAULT_SET,players:[],prog:{},games:[],view:'home',
  setup:{pids:[],cat:'',diff:0,rounds:5,voice:ls.get('voice')==='1'},dset:{pid:ls.get('me')||'',cat:'',newMax:10,voice:ls.get('dvoice')==='1'},G:null,D:null,bank:{q:'',cat:'',type:'',n:60}};
const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const cats=()=>[...new Set(S.qs.map(q=>q.cat).filter(Boolean))].sort();
const qById=id=>S.qs.find(q=>q.id===id);
const pById=id=>S.players.find(p=>p.id===id);
const dots=d=>'●'.repeat(d)+'○'.repeat(3-d);
const note=t=>{const n=$('#note');n.hidden=!t;n.textContent=t||''};
const fail=e=>{console.error(e);note('Something went wrong: '+(e&&e.message||e))};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const W=Store.write;
const pName=p=>`<span class="dot" style="background:${esc(p.color)}"></span>${esc(p.name)}`;

/* ---------- spaced repetition (FSRS, see fsrs.js) and the review log ---------- */
/* A review is one attempt at one card, from a drill or a game. Each is saved as its own record so retention can be measured. */
const GRADES=['Again','Hard','Good','Easy'];
const fmtIv=d=>{const m=(d-Date.now())/6e4;if(m<60)return Math.max(1,Math.round(m))+' min';const days=FSRS.dayNum(d)-FSRS.dayNum(Date.now());if(days<=1)return days<1?'later today':'1 day';if(days<30)return days+' days';if(days<365)return Math.round(days/30.4)+' mo';return (days/365).toFixed(1)+' yr'};
function recordReview(pid,qid,g,ok,src){const now=Date.now(),old=(S.prog[pid]||{})[qid],before=old?FSRS.migrate(old):null;
  const c=FSRS.review(old,g+1,now);
  W('reviews',uid(),{pid,qid,at:now,g,ok:ok==null?null:!!ok,src,st:before?before.st:0,el:before?FSRS.elapsedDays(before,now):null,p:before?FSRS.recall(before,now):null,s:before?before.s??null:null});
  saveCard(pid,qid,c);return c}
function deckStats(pid,cat){const cards=S.prog[pid]||{},now=Date.now();let due=0,fresh=0,learned=0;
  for(const q of S.qs){if(cat&&q.cat!==cat)continue;const c=cards[q.id];if(!c)fresh++;else{if(c.d<=now)due++;if(FSRS.learned(c))learned++}}return{due,fresh,learned}}
function saveCard(pid,qid,c){S.prog[pid]={...(S.prog[pid]||{}),[qid]:c};W('cards',pid+'~'+qid,{...c,pid,qid})}

/* ---------- views ---------- */
function home(){
  const n=S.qs.length,c=cats().length,s=S.qs.length?S.qs[Math.floor(Math.random()*S.qs.length)]:null;
  const recent=S.games.slice(0,6).map(g=>{const ps=(g.players||[]).slice().sort((a,b)=>b.score-a.score);
    return `<div class="item"><div><b>${esc(ps[0]?.name||'Game')}</b> won${ps.length>1?` against ${ps.slice(1).map(p=>esc(p.name)).join(', ')}`:''}<div class="mut small">${esc(g.cat||'All categories')} · ${new Date(g.at).toLocaleDateString()}</div></div><b>${esc(ps[0]?.score??0)} pts</b></div>`}).join('');
  const due=S.players.map(p=>{const d=deckStats(p.id);return `<div class="item"><div>${pName(p)}<div class="mut small">${d.learned} cards learned</div></div><a class="btn" href="#flashcards" data-act="drillfor" data-id="${esc(p.id)}">${d.due?d.due+' due':'Practice'}</a></div>`}).join('');
  main.innerHTML=`<section class="band blue"><div class="wrap hero"><div><h1>zTrivia</h1>
  <p>${n} questions in ${c} ${c===1?'category':'categories'}. Play a game together, or practice on your own with flashcards that come back just before you forget them.</p>
  <div class="row"><a class="btn big sun" href="#play">Start a game</a><a class="btn big ghost" href="#flashcards">Practice flashcards</a></div></div>
  <div class="stack" aria-hidden="true"><div class="qc"></div><div class="qc"></div><div class="qc">${s?`<div class="meta"><span class="tag">${esc(s.cat)}</span><span class="tag dots">${dots(s.diff)}</span></div><h2>${esc(s.q)}</h2>`:'<h2>Add your first question to get started</h2>'}</div></div></div></section>
  <section class="band"><div class="wrap grid2"><div><h3>Flashcards waiting</h3><div class="list" style="margin-top:12px">${due||'<p class="mut">Add family members on the Players tab to track each person\'s practice.</p>'}</div></div>
  <div><h3>Recent games</h3><div class="list" style="margin-top:12px">${recent||'<p class="mut">No games yet. The first one goes here.</p>'}</div></div></div></section>`}

function playerChips(sel,multi){return S.players.map(p=>`<button class="chip" data-act="${multi?'tp':'dp'}" data-id="${esc(p.id)}" aria-pressed="${multi?sel.includes(p.id):sel===p.id}">${pName(p)}</button>`).join('')}
const setName=id=>(S.sets.find(x=>x.id===id)||{}).name||'';
function setBar(dark){return `<label class="f setbar${dark?' dark':''}">Question set<select id="sset">${S.sets.map(x=>`<option value="${esc(x.id)}" ${x.id===S.set?'selected':''}>${esc(x.name)} (${S.all.filter(q=>q.set===x.id).length})</option>`).join('')}</select></label>`}
function pickSet(id){S.set=id;ls.set('ft-set',id);S.setup.cat='';S.dset.cat='';S.bank.cat='';S.bank.n=60;if(S.T&&S.T.set)S.T.set.cat='';derive();render()}
function setForm(x){modal.innerHTML=`<div class="modal"><form class="panel form" data-form="set" data-id="${esc(x?x.id:'')}"><h2>${x?'Rename set':'New question set'}</h2>
  <label class="f">Name<input name="name" required maxlength="60" value="${esc(x?x.name:'')}" placeholder="e.g. Stoic philosophy, World capitals"></label>
  <label class="f">Description (optional)<textarea name="note" maxlength="300">${esc(x?x.note:'')}</textarea></label>
  <div class="row"><button class="btn pink">Save</button><button type="button" class="btn" data-act="close">Cancel</button></div></form></div>`;modal.querySelector('input').focus()}
function catSel(id,v){return `<select id="${id}"><option value="">All categories</option>${cats().map(c=>`<option ${c===v?'selected':''}>${esc(c)}</option>`).join('')}</select>`}
function seg(act,vals,cur,lab){return vals.map((v,i)=>`<button class="chip" data-act="${act}" data-v="${v}" aria-pressed="${v===cur}">${esc(lab?lab[i]:v)}</button>`).join('')}
function poolFor(cat,diff){return S.qs.filter(q=>(!cat||q.cat===cat)&&(!diff||q.diff===diff))}
const addPlayerForm=`<form class="row" data-form="addp" style="margin-top:12px"><input name="name" placeholder="Name" maxlength="24" style="flex:1 1 160px;width:auto" required><button class="btn">Add player</button></form>`;

function play(){
  if(S.G)return game();
  const u=S.setup,pool=poolFor(u.cat,u.diff).length;
  main.innerHTML=`<section class="band blue"><div class="narrow"><h1>New game</h1><p style="color:#e3e8ff">Pass the device around. Each player gets their own questions, and harder ones score more.</p>
  <div class="row"><a class="btn ghost" href="#tv">Play on a TV</a><a class="btn ghost" href="#join">Join a TV game</a></div></div></section>
  <section class="band"><div class="narrow form panel">
  <div><h3>Who's playing?</h3><div class="row" style="margin-top:10px">${playerChips(u.pids,true)||'<span class="mut">No players yet.</span>'}</div>${addPlayerForm}</div>
  <div class="fg">${setBar()}<label class="f">Category${catSel('gcat',u.cat)}</label></div>
  <div><h3>Difficulty</h3><div class="row" style="margin-top:10px">${seg('gdiff',[0,1,2,3],u.diff,DIFF)}</div></div>
  <div><h3>Questions per player</h3><div class="row" style="margin-top:10px">${seg('grounds',[3,5,10],u.rounds)}</div></div>
  ${modeChooser('gvoice',u.voice)}
  <p class="mut small">${pool} questions match.${u.pids.length&&pool<u.pids.length*u.rounds?' Some players will get fewer questions.':''}</p>
  <button class="btn big pink" data-act="gstart" ${!u.pids.length||!pool?'disabled':''}>${u.pids.length?'Start the game':'Pick at least one player'}</button></div></section>`}

function modeChooser(act,on){if(!Voice.canSpeak)return '';
  return `<div><h3>How to play</h3><div class="row" style="margin-top:10px"><button class="chip" data-act="${act}" data-v="0" aria-pressed="${!on}">Type answers</button><button class="chip" data-act="${act}" data-v="1" aria-pressed="${on}">Voice, hands-free</button></div>
  ${on?`<p class="mut small" style="margin:8px 0 0">${Voice.canListen?'Questions are read aloud and the app listens for the answer. Say "repeat", "skip" or "pause" at any time. Allow the microphone when asked.':'This browser can read questions aloud but can\'t listen, so you\'ll tap the answers.'}</p>`:''}</div>`}
const VT={tok:0};const live=t=>t===VT.tok;
function vstate(text,cls){const el=$('#vs');if(el){el.className='vs '+(cls||'');el.querySelector('span').textContent=text}}
const vbar=paused=>`<div id="vs" class="vs"><i></i><span></span><button class="btn small" data-act="vlisten">Listen</button><button class="btn small" data-act="vpause">${paused?'Resume':'Pause'}</button></div>`;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function cancelVoice(){VT.tok++;Voice.stop()}
async function askVoice(tok,prompt,q,onAnswer){
  if(!Voice.canListen){vstate('Answer on screen','');return}
  for(let tries=0;tries<3;tries++){vstate('Listening…','on');
    const r=await Voice.listen(8000,t=>live(tok)&&vstate('“'+t+'”','on'));if(!live(tok))return;
    if(['not-allowed','service-not-allowed','start-failed','audio-capture'].includes(r.error)){vstate('Microphone is off. Tap Listen, or tap your answer.','');return}
    const cmd=Voice.command(r.alts);
    if(cmd==='repeat'){vstate('Repeating','talk');await Voice.speak(prompt);if(!live(tok))return;continue}
    if(cmd==='pause')return onAnswer({pause:true});
    if(cmd==='skip')return onAnswer({skip:true,heard:r.alts[0]});
    const m=r.alts.length?Voice.match(q,r.alts):{unclear:true};
    if(m.unclear&&tries<2){vstate(r.alts.length?'“'+r.alts[0]+'”: not sure what that was':'Didn\'t catch that','talk');await Voice.speak(r.alts.length?'Sorry, which one?':'Sorry, I didn\'t catch that.');if(!live(tok))return;continue}
    if(m.unclear){vstate(r.alts.length?'Not sure what that was. Tap Listen to try again, or answer on screen.':'Didn\'t hear anything. Tap Listen to try again, or answer on screen.','');return}
    return onAnswer({...m,heard:r.alts[0]||''})}
  vstate('Tap Listen to try again, or answer on screen.','')}
function gamePrompt(G){const q=G.qs[G.i],P=G.players[G.i%G.players.length];
  return `${G.players.length>1?P.name+', ':''}question ${G.i+1}. ${q.cat}. ${q.q}`}
async function voiceTurn(){const G=S.G,tok=++VT.tok,q=G.qs[G.i],prompt=gamePrompt(G);
  vstate('Reading the question…','talk');await Voice.speak(prompt);if(!live(tok))return;
  await askVoice(tok,prompt,q,r=>{if(r.pause){G.paused=true;game();return}
    G.heard=r.skip?'':r.heard;if(r.index>=0)G.pick=r.index;answer(!!r.ok)})}
async function voiceFeedback(){const G=S.G,tok=++VT.tok,q=G.qs[G.i],P=G.players[G.i%G.players.length];
  vstate('','talk');
  await Voice.speak((G.right?'Correct! ':G.heard?'Not quite. ':'')+`The answer is ${q.a}. ${q.note||''}`);
  if(!live(tok))return;
  if(G.i+1>=G.qs.length){vstate('','');await wait(600);if(live(tok)){G.i++;endGame()}return}
  vstate('Next question coming up…','');await wait(1800);if(!live(tok)||G.paused)return;nextQ()}
function nextQ(){const G=S.G;logTurn(G,G.right);G.i++;G.phase='ask';G.pick=null;G.heard=null;if(G.i>=G.qs.length)endGame();else{game();window.scrollTo(0,0)}}
function startGame(){const u=S.setup,pids=u.pids.filter(pById);if(!pids.length)return;
  const pool=shuffle(poolFor(u.cat,u.diff)),n=Math.min(pool.length,pids.length*u.rounds);
  const even=n-n%pids.length,qs=pool.slice(0,even||n);
  S.G={voice:u.voice&&Voice.canSpeak,paused:false,cat:u.cat,diff:u.diff,i:0,phase:'ask',pick:null,players:pids.map(id=>({id,name:pById(id).name,color:pById(id).color,score:0,right:0,total:0,missed:[]})),
    qs};game()}

function game(){const G=S.G;if(G.phase==='end')return results();
  const q=G.qs[G.i],P=G.players[G.i%G.players.length],done=G.phase==='done';
  let ans='';
  if(G.phase==='ask')ans=answerBox('ga',G.voice?'Or say it out loud':'')+`<div class="row" style="margin-top:10px"><button class="btn" data-act="giveup">I don't know</button><button class="btn" data-act="reveal">Answered out loud? Show the answer</button></div>`;
  else if(G.phase==='judge')ans=`<div class="fb"><div class="mut small">Answer</div><h2>${esc(q.a)}</h2></div><div class="row" style="margin-top:14px"><button class="btn big sun" data-act="judge" data-v="1">${esc(P.name)} got it</button><button class="btn big" data-act="judge" data-v="0">Missed it</button></div>`;
  const heard=G.heard!=null&&G.heard!==''?`<p class="small" style="margin:0 0 8px">Heard “${esc(G.heard)}”</p>`:'';
  const fb=done?`<div class="fb ${G.right?'ok':'no'}">${heard}${G.right?`Correct! +${q.diff} ${q.diff===1?'point':'points'} for ${esc(P.name)}.`:`Not this time. The answer is <b>${esc(q.a)}</b>.`}${q.note?`<p style="margin:8px 0 0;font-weight:600">${esc(q.note)}</p>`:''}</div>
    <div class="row" style="margin-top:14px"><button class="btn big pink" data-act="next">${G.i+1<G.qs.length?'Next question':'See the results'}</button>${!G.right&&G.heard?'<button class="btn" data-act="override">Count it as right</button>':''}</div>`:'';
  main.innerHTML=`<section class="band"><div class="narrow">
  <div class="score">${G.players.map(p=>`<span class="${p===P?'on':''}">${pName(p)} ${p.score}</span>`).join('')}</div>
  <div class="bar" aria-hidden="true"><i style="width:${G.i/G.qs.length*100}%"></i></div>
  <p class="turn">Question ${G.i+1} of ${G.qs.length} · <span style="color:${esc(P.color)}">${esc(P.name)}</span>'s turn</p>
  <article class="qc"><div class="meta"><span class="tag">${esc(q.cat)}</span><span class="tag dots" title="${DIFF[q.diff]}">${dots(q.diff)}</span></div><h2>${esc(q.q)}</h2></article>
  ${G.voice?vbar(G.paused):''}${ans}${fb}<p style="margin-top:28px"><button class="btn small" data-act="quit">End game early</button></p></div></section>`;
  if(G.voice&&!G.paused){if(G.phase==='ask')voiceTurn();else if(done)voiceFeedback()}else if(G.voice&&G.paused)vstate('Paused. Tap Resume when you\'re ready.','');
  if(G.phase==='ask'&&!G.voice)$('#ga')?.focus({preventScroll:true})}
const answerBox=(id,hint)=>`<form class="ans" data-form="${id}"><input id="${id}" name="a" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="160" placeholder="Type your answer" aria-label="Your answer"><button class="btn sun">Check</button></form>${hint?`<p class="mut small" style="margin:6px 0 0">${hint}</p>`:''}`;
function typed(q,text){const t=(text||'').trim();if(!t)return null;return{ok:!!Voice.match(q,[t]).ok,heard:t}}

function answer(ok){const G=S.G,q=G.qs[G.i],P=G.players[G.i%G.players.length];
  G.right=ok;P.total++;if(ok){P.right++;P.score+=q.diff}else P.missed.push(q.id);G.phase='done';game()}

/* Every answered game question is a review for that player: right counts as Good, wrong as Again. Logged once the turn is final, after any "Count it as right". */
function logTurn(X,ok){if(X.logged===X.i)return;const q=X.qs[X.i],P=X.players[X.i%X.players.length];if(!q||!P||!pById(P.id))return;X.logged=X.i;recordReview(P.id,q.id,ok?2:0,ok,X===S.T?'tv':'game')}
function endGame(){const G=S.G;if(G.phase==='done')logTurn(G,G.right);G.phase='end';results();saveGame(G.players,G.cat,G.diff)}

function results(){cancelVoice();const G=S.G,ps=G.players.slice().sort((a,b)=>b.score-a.score),top=ps[0],tie=ps.filter(p=>p.score===top.score).length>1;
  main.innerHTML=`<section class="band blue"><div class="narrow"><h1>${tie?"It's a tie!":esc(top.name)+' wins!'}</h1><p style="color:#e3e8ff">${G.players.some(p=>p.missed.length)?'Missed questions are now due in each player\'s flashcards.':'A perfect game. Each answer still counts toward flashcard practice.'}</p></div></section>
  <section class="band"><div class="narrow"><div class="list podium">${ps.map(p=>`<div class="item"><div>${pName(p)}<div class="mut small">${p.right} of ${p.total} right</div></div><b>${p.score} pts</b></div>`).join('')}</div>
  <div class="row" style="margin-top:20px"><button class="btn big pink" data-act="again">Play again</button><button class="btn big" data-act="newgame">Change setup</button></div></div></section>`;
  if(G.voice&&!G.saidEnd){G.saidEnd=1;Voice.speak((tie?"It's a tie! ":top.name+' wins! ')+ps.map(p=>`${p.name}, ${p.score} ${p.score===1?'point':'points'}.`).join(' '))}}

function drill(){if(S.D)return session();
  const u=S.dset;if(u.pid&&!pById(u.pid))u.pid='';if(!u.pid&&S.players.length===1)u.pid=S.players[0].id;
  const st=u.pid?deckStats(u.pid,u.cat):null;
  main.innerHTML=`<section class="band blue"><div class="narrow"><h1>Flashcards</h1><p style="color:#e3e8ff">Recall each answer from memory and type or say it. The app checks it, then you say how hard it was. Each card comes back on the day you're likely to start forgetting it, so a few minutes every day keeps everything at about 90% recall.</p></div></section>
  <section class="band"><div class="narrow form panel"><div><h3>Who's practicing?</h3><div class="row" style="margin-top:10px">${playerChips(u.pid,false)||'<span class="mut">No players yet.</span>'}</div>${addPlayerForm}</div>
  ${st?`<div class="stat"><div><b>${st.due}</b>due now</div><div><b>${st.fresh}</b>not seen yet</div><div><b>${st.learned}</b>learned</div></div>`:''}
  <div class="fg">${setBar()}<label class="f">Category${catSel('dcat',u.cat)}</label></div>
  <div><h3>New cards this session</h3><div class="row" style="margin-top:10px">${seg('dnew',[0,5,10,20],u.newMax)}</div></div>
  ${modeChooser('dvoice',u.voice)}
  <button class="btn big pink" data-act="dstart" ${!st||!(st.due||(st.fresh&&u.newMax))?'disabled':''}>${!st?'Pick a player':st.due||(st.fresh&&u.newMax)?`Start (${st.due+Math.min(st.fresh,u.newMax)} cards)`:'All caught up for now'}</button></div></section>`}

function startDrill(){const u=S.dset,cards=S.prog[u.pid]||{},now=Date.now(),pool=S.qs.filter(q=>!u.cat||q.cat===u.cat);
  const due=pool.filter(q=>cards[q.id]&&cards[q.id].d<=now).sort((a,b)=>cards[a.id].d-cards[b.id].d).map(q=>q.id);
  const fresh=shuffle(pool.filter(q=>!cards[q.id])).sort((a,b)=>a.diff-b.diff).slice(0,u.newMax).map(q=>q.id);
  S.D={voice:u.voice&&Voice.canSpeak,pid:u.pid,queue:shuffle([...due,...fresh]),cards:{...cards},flip:false,n:0,total:due.length+fresh.length};session()}

function session(){const D=S.D,id=D.queue[0],q=qById(id);
  if(!id){main.innerHTML=`<section class="band blue"><div class="narrow"><h1>Session done!</h1><p style="color:#e3e8ff">${D.n} cards reviewed. Come back tomorrow for the next batch.</p><div class="row"><button class="btn big sun" data-act="dexit">Back to flashcards</button><a class="btn big ghost" href="#play">Play a game</a></div></div></section>`;return}
  if(!q){D.queue.shift();return session()}
  const c=D.cards[id];
  main.innerHTML=`<section class="band"><div class="narrow"><div class="row" style="justify-content:space-between"><span class="turn">${pName(pById(D.pid)||{name:'',color:'#999'})}</span><span class="mut">${D.queue.length} left</span></div>
  <div class="bar" aria-hidden="true"><i style="width:${Math.min(100,D.n/(D.total||1)*100)}%"></i></div>
  <div class="flip ${D.flip?'on':''}" data-act="flip" role="button" tabindex="0" aria-label="Flip card"><div class="in">
  <article class="qc"><div class="meta"><span class="tag">${esc(q.cat)}</span><span class="tag dots">${dots(q.diff)}</span>${c?'':'<span class="tag">New</span>'}</div><h2>${esc(q.q)}</h2><p class="small" style="margin:auto 0 0">Recall the answer, then flip</p></article>
  <article class="qc back"><div class="meta"><span class="tag" style="background:var(--sun)">Answer</span></div><h2>${esc(q.a)}</h2>${q.note?`<p style="margin:0">${esc(q.note)}</p>`:''}</article></div></div>
  ${D.voice?vbar(D.paused):''}<div id="ctl">${ctl()}</div>
  <p style="margin-top:24px"><button class="btn small" data-act="dexit">Stop for now</button></p></div></section>`;
  if(D.voice&&!D.paused)drillVoice();else if(D.voice)vstate('Paused. Tap Resume when you\'re ready.','')}
async function drillVoice(){const D=S.D,id=D.queue[0],q=qById(id),tok=++VT.tok;if(!q)return;
  const prompt=q.q;
  vstate('Reading the card…','talk');await Voice.speak(prompt);if(!live(tok))return;
  await askVoice(tok,prompt,q,async r=>{if(r.pause){D.paused=true;session();return}
    D.heard=r.skip?'':r.heard;D.ok=!!r.ok&&!r.skip;if(!D.flip)doFlip();
    vstate('','talk');await Voice.speak((D.ok?'Correct. ':D.heard?'Not quite. ':'')+`The answer is ${q.a}.`+(Voice.canListen?(D.ok?' Hard, good, or easy?':D.heard?' Say count it if you were right.':''):''));if(!live(tok))return;
    if(!D.ok&&D.heard&&Voice.canListen){vstate('Say “count it” if you were right','on');const rr=await Voice.listen(4000);if(!live(tok))return;
      if(rr.alts.some(x=>/\b(count it|i was right|that was right|that's right|correct)\b/i.test(x))){D.ok=true;$('#ctl').innerHTML=ctl();vstate('','talk');await Voice.speak('Okay. Hard, good, or easy?');if(!live(tok))return}}
    let g=D.ok?2:0;if(D.ok&&Voice.canListen){vstate('Say hard, good or easy','on');const rr=await Voice.listen(5000);if(!live(tok))return;const k=Voice.rating(rr.alts);if(k>0)g=k}
    rate(g)})}

/* Grades allowed after the flip. When the person typed or said an answer, the answer checker decides right or wrong:
   right allows Hard, Good or Easy; wrong allows only Again (or "Count it as right" when the checker missed it).
   With no answer given (recalled silently), the person grades all four. */
function allowed(D){return D.heard==null?[0,1,2,3]:D.ok?[1,2,3]:[0]}
function ctl(){const D=S.D,c=D.cards[D.queue[0]];if(!D.flip)return `<div style="margin-top:16px">${answerBox('da','Type or say your answer so the app can check it. Or recall it in your head and flip.')}</div><div class="row" style="margin-top:10px"><button class="btn big" data-act="flip" style="flex:1">Show answer</button></div>`;
  const ok=allowed(D),pv=FSRS.preview(c),sg=D.heard==null?2:D.ok?2:0;
  const msg=D.heard!=null?`<p class="small" style="margin:14px 0 0;font-weight:700">${D.heard?`You answered “${esc(D.heard)}”: ${D.ok?'that\'s right':'not a match'}`:'Skipped'}</p>`:'';
  return `${msg}<div class="rate" style="grid-template-columns:repeat(${ok.length},minmax(0,1fr))">${ok.map(g=>`<button class="btn ${g===sg?'sun':''}" data-act="rate" data-v="${g}">${GRADES[g]}<small>${fmtIv(pv[g])}</small></button>`).join('')}</div>${D.heard&&!D.ok?'<p style="text-align:center;margin:10px 0 0"><button class="btn small" data-act="dcount">Count it as right</button></p>':''}<p class="mut small keys" style="text-align:center">${D.heard==null?'Keys 1 to 4 also work.':'Keys also work.'}</p>`}
function doFlip(){const D=S.D;D.flip=!D.flip;$('.flip')?.classList.toggle('on',D.flip);$('#ctl').innerHTML=ctl()}
function rate(g){const D=S.D;if(!allowed(D).includes(g))return;cancelVoice();const id=D.queue.shift(),graded=D.heard!=null;
  D.cards[id]=recordReview(D.pid,id,g,graded?D.ok:null,'drill');D.heard=null;D.ok=null;D.n++;D.flip=false;
  if(g===0&&D.queue.length)D.queue.splice(Math.min(D.queue.length,3),0,id);else if(g===0)D.queue.push(id);
  session()}

function bank(){const b=S.bank;
  main.innerHTML=`<section class="band blue"><div class="wrap"><h1>Question sets</h1><p style="color:#e3e8ff">Games and flashcards draw from the set you pick. Add questions any time and the whole family gets them.</p>
  <div class="row" style="align-items:flex-end">${setBar(true)}<button class="btn ghost" data-act="setnew">New set</button><button class="btn ghost" data-act="setedit">Rename</button>${S.qs.length||S.sets.length<2?'':'<button class="btn ghost" data-act="setdel">Delete empty set</button>'}</div>
  <div class="row"><button class="btn sun" data-act="qnew">Add a question</button><button class="btn ghost" data-act="qimport">Import into this set</button></div></div></section>
  <section class="band"><div class="wrap"><div class="fg"><label class="f">Search<input id="bq" type="search" value="${esc(b.q)}" placeholder="Words, answers or tags"></label><label class="f">Category${catSel('bcat',b.cat)}</label>
</div>
  <div id="blist" style="margin-top:18px"></div></div></section>`;bankList()}
function bankList(){const el=$('#blist');if(!el)return;const b=S.bank,t=b.q.trim().toLowerCase();
  const m=S.qs.filter(q=>(!b.cat||q.cat===b.cat)&&(!t||[q.q,q.a,...(q.tags||[])].join(' ').toLowerCase().includes(t)));
  el.innerHTML=`<p class="mut small">${m.length} of ${S.qs.length} questions</p><div class="list">${m.slice(0,b.n).map(q=>`<div class="item"><div><b>${esc(q.q)}</b><div>${esc(q.a)}</div><div class="mut small">${esc(q.cat)} · ${DIFF[q.diff]}${q.tags?.length?' · '+q.tags.map(esc).join(', '):''}</div></div><button class="btn" data-act="qedit" data-id="${esc(q.id)}">Edit</button></div>`).join('')||'<div class="empty mut">No questions match.</div>'}</div>
  ${m.length>b.n?'<p><button class="btn" data-act="more">Show more</button></p>':''}`}

function qForm(q){q=q||{diff:1,tags:[]};
  modal.innerHTML=`<div class="modal"><form class="panel form" data-form="q" data-id="${esc(q.id||'')}"><h2>${q.id?'Edit question':'New question'}</h2>
  <label class="f">Question<textarea name="q" required maxlength="400">${esc(q.q)}</textarea></label>
  <div class="fg"><label class="f">Set<select name="set">${S.sets.map(x=>`<option value="${esc(x.id)}" ${x.id===(q.set||S.set)?'selected':''}>${esc(x.name)}</option>`).join('')}</select></label><label class="f">Difficulty<select name="diff">${[1,2,3].map(d=>`<option value="${d}" ${q.diff===d?'selected':''}>${DIFF[d]}</option>`).join('')}</select></label></div>
  <label class="f">Correct answer<input name="a" required maxlength="160" value="${esc(q.a)}" placeholder="Keep it short and precise"></label>
  <label class="f">Also accept, for spoken or typed answers (optional, separate with commas)<input name="alt" maxlength="200" value="${esc((q.alt||[]).join(', '))}" placeholder="USA, United States, America"></label>
  <div class="fg"><label class="f">Category<input name="cat" required list="catlist" maxlength="40" value="${esc(q.cat)}"></label><label class="f">Tags<input name="tags" value="${esc((q.tags||[]).join(', '))}" placeholder="stoicism, 20th century"></label></div>
  <datalist id="catlist">${cats().map(c=>`<option value="${esc(c)}">`).join('')}</datalist>
  <label class="f">Explanation or context shown after answering (optional)<textarea name="note" maxlength="400">${esc(q.note)}</textarea></label>
  <p id="ferr" class="small" style="color:var(--bad);margin:0"></p>
  <div class="row"><button class="btn pink">Save</button><button type="button" class="btn" data-act="close">Cancel</button>${q.id?'<button type="button" class="btn danger" data-act="qdel" style="margin-left:auto">Delete</button>':''}</div></form></div>`;
  modal.querySelector('form').q.focus()}

function readQ(f){const a=f.a.value.trim();
  return{q:f.q.value.trim(),type:'short',set:f.set.value||S.set,a,cat:f.cat.value.trim(),diff:+f.diff.value,tags:f.tags.value.split(',').map(s=>s.trim().toLowerCase()).filter(Boolean),alt:f.alt.value.split(',').map(s=>s.trim()).filter(Boolean),note:f.note.value.trim()}}

function importForm(){modal.innerHTML=`<div class="modal"><form class="panel form" data-form="imp"><h2>Import into ${esc(setName(S.set))}</h2>
  <p class="mut" style="margin:0">Paste rows from a spreadsheet or a CSV file. The first row should be these column names (only the first two are required):</p>
  <p style="margin:0"><code>question, answer, category, difficulty, tags, note, accept</code></p>
  <p class="mut small" style="margin:0">Every question is free recall: players type or say the answer. Rows whose answer is just True or False are skipped, and any wrong-answer columns are ignored. Difficulty is 1, 2 or 3. Separate tags, and extra accepted answers, with semicolons.</p>
  <textarea name="t" style="min-height:200px" placeholder="question,answer,category,difficulty,tags,note,accept&#10;Who wrote the Nicomachean Ethics?,Aristotle,Philosophy,2,ethics,,"></textarea>
  <p id="ferr" class="small" style="margin:0"></p><div class="row"><button class="btn pink">Import</button><button type="button" class="btn" data-act="close">Close</button></div></form></div>`}

function parseRows(t){const d=t.split('\n')[0].includes('\t')?'\t':',',rows=[];let r=[],f='',q=false;
  for(let i=0;i<t.length;i++){const c=t[i];if(q){if(c==='"'){if(t[i+1]==='"'){f+='"';i++}else q=false}else f+=c}
    else if(c==='"'&&!f)q=true;else if(c===d){r.push(f);f=''}else if(c==='\n'||c==='\r'){if(c==='\r'&&t[i+1]==='\n')i++;r.push(f);rows.push(r);r=[];f=''}else f+=c}
  if(f||r.length){r.push(f);rows.push(r)}return rows.map(r=>r.map(s=>s.trim())).filter(r=>r.some(Boolean))}
function rowsToQs(rows){let h=['question','answer','category','difficulty','tags','note','accept'];
  if(rows[0]&&rows[0][0].toLowerCase()==='question'){h=rows[0].map(s=>s.toLowerCase());rows=rows.slice(1)}
  return rows.map(r=>{const o={};h.forEach((k,i)=>o[k]=r[i]||'');const a=o.answer.trim(),tl=a.toLowerCase();
    return o.question&&a&&tl!=='true'&&tl!=='false'?{q:o.question,a,type:'short',cat:o.category||'General',diff:Math.min(3,Math.max(1,parseInt(o.difficulty)||1)),tags:(o.tags||'').split(/[;|]/).map(s=>s.trim().toLowerCase()).filter(Boolean),alt:(o.accept||o['also accept']||o.alt||'').split(/[;|]/).map(s=>s.trim()).filter(Boolean),note:o.note||o.explanation||o.fact||''}:null}).filter(Boolean)}

function players(){
  main.innerHTML=`<section class="band blue"><div class="narrow"><h1>Players</h1><p style="color:#e3e8ff">Everyone gets their own scores and their own flashcard schedule.</p></div></section>
  <section class="band"><div class="narrow"><div class="list">${S.players.map(p=>{const d=deckStats(p.id),gs=S.games.filter(g=>(g.players||[]).some(x=>x.id===p.id)),wins=gs.filter(g=>{const ps=g.players||[];const m=Math.max(...ps.map(x=>x.score));return ps.length>1&&ps.find(x=>x.id===p.id).score===m}).length;
    return `<div class="item"><div><b>${pName(p)}</b><div class="mut small">${d.learned} cards learned · ${d.due} due · ${gs.length} games · ${wins} wins</div></div><button class="btn danger" data-act="pdel" data-id="${esc(p.id)}">Remove</button></div>`}).join('')||'<div class="empty mut">No players yet. Add the first one below.</div>'}</div>
  <form class="panel form" data-form="addp" style="margin-top:20px"><h3>Add a player</h3><div class="fg"><label class="f">Name<input name="name" required maxlength="24"></label></div>
  <div class="row" role="radiogroup" aria-label="Color">${COLORS.map((c,i)=>`<label class="chip"><input type="radio" name="color" value="${c}" ${i===S.players.length%COLORS.length?'checked':''} style="width:auto;min-height:0"><span class="dot" style="background:${c}"></span></label>`).join('')}</div>
  <button class="btn pink">Add player</button></form>
  <div class="panel form" style="margin-top:20px"><h3>This device</h3><p class="mut" style="margin:0">Everything is saved on this device first, so games and flashcards work offline. Changes sync with the family when there's a connection.</p>
  <p style="margin:0"><b>${esc(Store.status.text||'Not synced yet')}</b>${Store.status.lastSync?` · last synced ${new Date(Store.status.lastSync).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}`:''}</p>
  <div class="row"><button class="btn" data-act="syncnow">Sync now</button><button class="btn" data-act="export">Download a backup</button><button class="btn danger" data-act="forget">Sign out this device</button></div></div></div></section>`}

/* ---------- routing & events ---------- */

/* ---------- retention: what each person will still remember, measured from the review log ---------- */
const pct=x=>x==null||isNaN(x)?'–':Math.round(x*100)+'%';
const BUCKETS=[[1,2,'1–2 days'],[3,7,'3–7 days'],[8,30,'1–4 weeks'],[31,90,'1–3 months'],[91,365,'3–12 months'],[366,1e9,'Over a year']];
function retention(){const pid=pById(S.dset.pid)?S.dset.pid:(S.players[0]||{}).id;
  if(!pid){main.innerHTML=`<section class="band blue"><div class="narrow"><h1>Retention</h1><p style="color:#e3e8ff">Add a player first.</p></div></section>`;return}
  const now=Date.now(),cards=S.prog[pid]||{},revs=[...Store.mem.reviews.values()].filter(r=>r&&r.pid===pid);
  const gap=revs.filter(r=>r.st===2&&r.el>=1),recent=gap.filter(r=>r.at>now-30*DAY),rate=a=>a.length?a.filter(r=>r.g>0).length/a.length:null;
  const live=Object.entries(cards).filter(([qid])=>S.all.some(q=>q.id===qid)).map(([qid,c])=>({qid,c:FSRS.migrate(c)}));
  const learnedC=live.filter(x=>x.c.st===2),avg=a=>a.length?a.reduce((t,x)=>t+x,0)/a.length:null;
  const rNow=avg(learnedC.map(x=>FSRS.recall(x.c,now))),rYear=avg(learnedC.map(x=>FSRS.recall(x.c,now+365*DAY)));
  const days=new Set(revs.filter(r=>r.at>now-30*DAY).map(r=>FSRS.dayNum(r.at)));let streak=0,dn=FSRS.dayNum(now);if(!days.has(dn))dn--;while(days.has(dn)){streak++;dn--}
  const rows=BUCKETS.map(([a,b,l])=>{const x=gap.filter(r=>r.el>=a&&r.el<=b),pr=x.filter(r=>r.p!=null);return x.length?`<tr><td>${l}</td><td>${x.length}</td><td><b>${pct(rate(x))}</b></td><td>${pct(avg(pr.map(r=>r.p)))}</td></tr>`:''}).join('');
  const st=[['Still learning',x=>x.c.st!==2],['Under a week',x=>x.c.st===2&&x.c.s<7],['1–4 weeks',x=>x.c.st===2&&x.c.s>=7&&x.c.s<30],['1–6 months',x=>x.c.st===2&&x.c.s>=30&&x.c.s<180],['6 months or more',x=>x.c.st===2&&x.c.s>=180]];
  const sets=S.sets.map(t=>{const ids=new Set(S.all.filter(q=>q.set===t.id).map(q=>q.id)),mine=learnedC.filter(x=>ids.has(x.qid));return ids.size?`<tr><td>${esc(t.name)}</td><td>${mine.length} of ${ids.size}</td><td>${pct(avg(mine.map(x=>FSRS.recall(x.c,now))))}</td><td>${pct(avg(mine.map(x=>FSRS.recall(x.c,now+365*DAY))))}</td></tr>`:''}).join('');
  main.innerHTML=`<section class="band blue"><div class="narrow"><h1>Retention</h1><p style="color:#e3e8ff">How much you'll still remember weeks and months from now, not how you did in one session. The goal is ${pct(FSRS.TARGET)} recall each time a card comes back.</p>
  <div class="row">${S.players.map(p=>`<button class="chip" data-act="rp" data-id="${esc(p.id)}" aria-pressed="${p.id===pid}">${pName(p)}</button>`).join('')}</div></div></section>
  <section class="band"><div class="narrow">
  <div class="stat"><div><b>${pct(rate(recent))}</b>recall when cards came back, last 30 days${recent.length?` (${recent.length})`:''}</div><div><b>${pct(rNow)}</b>predicted recall of learned cards today</div><div><b>${pct(rYear)}</b>predicted recall a year from now with no practice</div></div>
  <p class="mut small" style="margin:0 0 24px">${learnedC.length} cards learned · practiced ${days.size} of the last 30 days${streak>1?` · ${streak}-day streak`:''}. ${recent.length<20?'The first number needs a few weeks of daily practice before it means much.':''}</p>
  <div class="panel"><h3>Recall by time since you last saw the card</h3><p class="mut small" style="margin:6px 0 12px">This is your forgetting curve. "Recalled" is what actually happened; "predicted" is what the scheduler expected. When they're close, cards are coming back at the right time.</p>
  ${rows?`<table class="tbl"><thead><tr><th>Gap</th><th>Reviews</th><th>Recalled</th><th>Predicted</th></tr></thead><tbody>${rows}</tbody></table>`:'<p class="mut" style="margin:0">Nothing yet. This fills in once cards start coming back after a day or more.</p>'}</div>
  <div class="panel" style="margin-top:20px"><h3>How long your memories will last</h3><p class="mut small" style="margin:6px 0 12px">For each card, how long until your odds of recalling it drop to 90% if you stop practicing.</p>
  <table class="tbl"><tbody>${st.map(([l,f])=>`<tr><td>${l}</td><td><b>${live.filter(f).length}</b> ${live.filter(f).length===1?'card':'cards'}</td></tr>`).join('')}</tbody></table></div>
  ${sets?`<div class="panel" style="margin-top:20px"><h3>By question set</h3><table class="tbl"><thead><tr><th>Set</th><th>Learned</th><th>Recall today</th><th>In a year</th></tr></thead><tbody>${sets}</tbody></table></div>`:''}
  <p class="mut small" style="margin-top:20px">Every flashcard and every game answer counts as a review. A review is one try at one card.</p></div></section>`}
const VIEWS={home,play,flashcards:drill,crossword:()=>Crossword.view(),retention,questions:bank,players,tv,join};
function route(){cancelVoice();Crossword.stop();document.body.classList.remove('tvmode');const v=location.hash.slice(1);S.view=VIEWS[v]?v:'home';
  document.querySelectorAll('#nav a').forEach(a=>a.toggleAttribute('aria-current',a.getAttribute('href')==='#'+S.view));
  render();window.scrollTo(0,0)}
function render(){VIEWS[S.view]()}
function refresh(){if(!S.ready)return;if(S.view==='tv'&&S.T&&S.T.phase!=='lobby')return;if(S.view==='join'&&S.R&&S.R.state)return;if(S.view==='crossword'&&Crossword.active())return;if(S.view==='questions')return bankList();if((S.view==='play'&&S.G)||(S.view==='flashcards'&&S.D))return;render()}
addEventListener('hashchange',route);

function addPlayer(f){const name=f.name.value.trim();if(!name)return;
  const color=f.color?.value||COLORS[S.players.length%COLORS.length];f.reset();
  const id=uid();W('players',id,{name,color,at:Date.now()});
  if(S.view==='play'&&!S.setup.pids.includes(id))S.setup.pids.push(id);if(S.view==='flashcards'){S.dset.pid=id;ls.set('me',id)}render()}

document.addEventListener('submit',async e=>{const f=e.target;e.preventDefault();const k=f.dataset.form;
  if(k==='addp')return addPlayer(f);
  if(k==='set'){const name=f.name.value.trim();if(!name)return;const id=f.dataset.id||uid(),old=Store.mem.sets.get(id)||{};W('sets',id,{...old,name,note:f.note.value.trim(),at:old.at||Date.now()});modal.innerHTML='';return pickSet(id)}
  if(k==='join')return joinRoom(f.code.value,S.jpid||ls.get('me')||'');
  if(k==='ga'){const G=S.G,m=G&&G.phase==='ask'&&typed(G.qs[G.i],f.a.value);if(!m)return f.a.focus();cancelVoice();G.heard=m.heard;return answer(m.ok)}
  if(k==='da'){const D=S.D,q=D&&qById(D.queue[0]),m=q&&!D.flip&&typed(q,f.a.value);if(!m)return f.a.focus();cancelVoice();D.heard=m.heard;D.ok=m.ok;return doFlip()}
  if(k==='ja'){const t=f.a.value.trim(),st=S.R&&S.R.state;if(!t||!st)return;cancelVoice();vstate('Sent “'+t+'”','talk');f.querySelector('button').disabled=true;return sendEv({t:'answer',i:st.i,pid:S.R.pid,typed:t})}
  if(k==='q'){const q=readQ(f);if(typeof q==='string'){$('#ferr').textContent=q;return}q.at=Date.now();const old=f.dataset.id&&Store.mem.questions.get(f.dataset.id);if(old&&old.v)q.v=1e9;W('questions',f.dataset.id||uid(),q);modal.innerHTML=''}
  if(k==='imp'){const qs=rowsToQs(parseRows(f.t.value)),out=$('#ferr');if(!qs.length){out.textContent='No questions found. Check that each row has a question and an answer.';return}
    const now=Date.now();qs.forEach((q,i)=>W('questions',uid()+i,{...q,set:S.set,at:now+i}));
    out.textContent=`Imported ${qs.length} questions.`;f.t.value=''}});

document.addEventListener('change',e=>{const t=e.target;
  if(t.id==='sset')return pickSet(t.value);
  if(t.id==='gcat'){S.setup.cat=t.value;play()}if(t.id==='tcat'&&S.T){S.T.set.cat=t.value;tv()}if(t.id==='dcat'){S.dset.cat=t.value;drill()}
  if(t.id==='bcat'){S.bank.cat=t.value;S.bank.n=60;bankList()}});
document.addEventListener('input',e=>{if(e.target.id==='bq'){S.bank.q=e.target.value;S.bank.n=60;bankList()}});

document.addEventListener('click',async e=>{const b=e.target.closest('[data-act]');if(!b)return;const a=b.dataset.act,v=b.dataset.v,id=b.dataset.id,u=S.setup;
  switch(a){
  case 'tp':u.pids=u.pids.includes(id)?u.pids.filter(x=>x!==id):[...u.pids,id];play();break;
  case 'gdiff':u.diff=+v;play();break;case 'grounds':u.rounds=+v;play();break;
  case 'gstart':startGame();break;
  case 'tvopen':tvOpen();break;
  case 'tdiff':S.T.set.diff=+v;tv();break;case 'trounds':S.T.set.rounds=+v;tv();break;case 'tread':S.T.set.read=v;tv();break;
  case 'tvstart':tvStart();break;case 'tvnext':S.T.paused=false;tvNext();break;case 'tvoverride':tvOverride();break;
  case 'tvrepeat':cancelVoice();tvAsk(true);break;case 'tvskip':cancelVoice();tvJudge(false,'');break;
  case 'tvpause':{const T=S.T;T.paused=!T.paused;if(T.paused){cancelVoice();tvPublish()}else if(T.phase==='done')tvNext();else tvAsk(true);break}
  case 'tvend':cancelVoice();tvEnd();break;
  case 'tvagain':S.T.phase='lobby';S.T.qs=[];S.T.players=[];tvPublish();break;
  case 'tvclose':{const T=S.T;cancelVoice();clearTimeout(T&&T.timer);S.T=null;tv();document.body.classList.remove('tvmode');break}
  case 'jp':S.jcode=document.querySelector('[data-form=join] [name=code]')?.value||'';S.jpid=id;join();break;
  case 'jstart':sendEv({t:'start'});break;case 'jnext':sendEv({t:'next'});break;case 'joverride':sendEv({t:'override'});break;
  case 'jskip':cancelVoice();sendEv({t:'answer',i:S.R.state.i,pid:S.R.pid,cmd:'skip'});break;
  case 'jlisten':{cancelVoice();const st=S.R.state;S.R.heardKey=st.i+':'+st.retry;phoneTurn({...st,say:null});break}
  case 'jleave':{const R=S.R;if(R){sendEv({t:'leave'});clearTimeout(R.timer)}cancelVoice();S.R=null;join();break}
  case 'gvoice':u.voice=v==='1';ls.set('voice',v);play();break;
  case 'dvoice':S.dset.voice=v==='1';ls.set('dvoice',v);drill();break;
  case 'vpause':{const X=S.G&&S.view==='play'?S.G:S.D;if(!X)break;X.paused=!X.paused;cancelVoice();if(S.view==='play')game();else session();break}
  case 'vlisten':{cancelVoice();const X=S.view==='play'?S.G:S.D;if(!X)break;X.paused=false;const tok=++VT.tok;
    if(S.view==='play'){const G=S.G;if(G.phase!=='ask')break;await askVoice(tok,gamePrompt(G),G.qs[G.i],r=>{if(r.pause){G.paused=true;game();return}G.heard=r.skip?'':r.heard;if(r.index>=0)G.pick=r.index;answer(!!r.ok)})}
    else drillVoice();break}
  case 'override':{const G=S.G,q=G.qs[G.i],P=G.players[G.i%G.players.length];if(G.right)break;cancelVoice();G.right=true;P.right++;P.score+=q.diff;P.missed=P.missed.filter(x=>x!==q.id);G.paused=true;game();break}
  case 'giveup':cancelVoice();S.G.heard='';answer(false);break;
  case 'reveal':cancelVoice();S.G.phase='judge';game();break;case 'judge':answer(v==='1');break;
  case 'next':cancelVoice();S.G.paused=false;nextQ();break;
  case 'quit':cancelVoice();S.G.qs=S.G.qs.slice(0,S.G.i+(S.G.phase==='done'?1:0));if(!S.G.qs.length){S.G=null;play()}else endGame();break;
  case 'again':S.G=null;startGame();break;case 'newgame':S.G=null;play();break;
  case 'drillfor':S.dset.pid=id;ls.set('me',id);break;
  case 'dp':S.dset.pid=id;ls.set('me',id);drill();break;case 'dnew':S.dset.newMax=+v;drill();break;
  case 'dstart':startDrill();break;
  case 'flip':if(S.D.voice&&!S.D.flip)cancelVoice();doFlip();break;
  case 'rate':rate(+v);break;
  case 'rp':S.dset.pid=id;ls.set('me',id);retention();break;
  case 'dcount':if(S.D&&S.D.flip&&S.D.heard){S.D.ok=true;$('#ctl').innerHTML=ctl()}break;
  case 'dexit':cancelVoice();S.D=null;drill();break;
  case 'setnew':setForm();break;case 'setedit':setForm(S.sets.find(x=>x.id===S.set));break;
  case 'setdel':if(S.qs.length)break;if(b.dataset.sure){Store.remove('sets',S.set);pickSet((S.sets.find(x=>x.id!==S.set)||{}).id||DEFAULT_SET)}else{b.dataset.sure=1;b.textContent='Tap again to delete'}break;
  case 'qnew':qForm();break;case 'qedit':qForm(qById(id));break;case 'qimport':importForm();break;
  case 'syncnow':Store.sync();break;case 'export':exportFile();break;
  case 'forget':if(b.dataset.sure){if(Store.status.pending&&!b.dataset.sure2){b.dataset.sure2=1;b.textContent=`${Store.status.pending} changes not synced. Tap to sign out anyway`;break}await Store.forget();location.reload()}else{b.dataset.sure=1;b.textContent='Tap again to sign out'}break;
  case 'close':modal.innerHTML='';break;case 'more':S.bank.n+=60;bankList();break;
  case 'qdel':if(b.dataset.sure){Store.remove('questions',modal.querySelector('form').dataset.id);modal.innerHTML=''}else{b.dataset.sure=1;b.textContent='Tap again to delete'}break;
  case 'pdel':if(b.dataset.sure){Store.remove('players',id);for(const k of [...Store.mem.cards.keys()])if(k.startsWith(id+'~'))Store.remove('cards',k);for(const[k,r]of [...Store.mem.reviews])if(r&&r.pid===id)Store.remove('reviews',k)}else{b.dataset.sure=1;b.textContent='Tap again to remove'}break;
  }});
document.addEventListener('keydown',e=>{if(S.view!=='flashcards'||!S.D||modal.innerHTML||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;
  if(e.key===' '||e.key==='Enter'){e.preventDefault();doFlip()}
  else if(S.D.flip&&'1234'.includes(e.key)&&e.key.length===1){const ok=allowed(S.D),g=S.D.heard==null?+e.key-1:ok[+e.key-1];if(g!=null)rate(g)}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&modal.innerHTML)modal.innerHTML=''});

/* ---------- TV mode: the TV shows and reads the game, phones are the microphones ---------- */
function saveGame(players,cat,diff){if(!players.some(p=>p.total))return;
  W('games',uid(),{at:Date.now(),cat:cat||'',diff,players:players.map(p=>({id:p.id,name:p.name,score:p.score,right:p.right,total:p.total}))});}
async function rapi(method,path,body){const r=await fetch('/api/room'+path,{method,cache:'no-store',headers:{authorization:'Bearer '+(ls.get('ft-passphrase')||''),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  const j=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(new Error(j.error||'Error '+r.status),{status:r.status});return j}
const DEV=ls.get('ft-dev')||(()=>{const d=uid();ls.set('ft-dev',d);return d})();
const IS_TV=/AFT|AFTM|AFTS|Silk\/.*TV|SMART-TV|SmartTV|BRAVIA|Android TV|GoogleTV|CrKey|Tizen|Web0S/i.test(navigator.userAgent);
const tvPrompt=(T,q,P)=>`${T.players.length>1?P.name+', ':''}question ${T.i+1}. ${q.cat}. ${q.q}`;

/* ----- TV (host) ----- */
function tv(){const a=document.activeElement,fk=a&&a.dataset&&a.dataset.act?`[data-act="${a.dataset.act}"]${a.dataset.v!=null?`[data-v="${a.dataset.v}"]`:''}`:null;document.body.classList.toggle('tvmode',!!S.T&&S.view==='tv');tvRender();const t=fk&&document.querySelector(fk);if(t)t.focus({preventScroll:true});else if(IS_TV)document.querySelector('main .btn.pink:not([disabled]),main .btn.sun:not([disabled])')?.focus({preventScroll:true})}
function tvRender(){const T=S.T;
  if(!T){main.innerHTML=`<section class="band blue tvband"><div class="wrap"><h1>Play on the TV</h1>
    <p style="color:#e3e8ff;max-width:40em">The TV shows each question and reads it aloud. Each player answers into their own phone. Open this on the TV, then join from your phones.</p>
    <div class="row"><button class="btn big sun" data-act="tvopen">Open a TV game</button></div>
    <p style="color:#e3e8ff" class="small">Using a remote? Move with the arrow keys and press Select.</p></div></section>`;return}
  const u=T.set,seated=tvSeated(T);
  if(T.phase==='lobby'){main.innerHTML=`<section class="band blue tvband"><div class="tvlobby"><div>
    <p class="tvlabel">Join code</p><p class="tvcode">${esc(T.code)}</p>
    <p class="tvhelp">On each phone, open zTrivia, tap <b>Play</b>, then <b>Join a TV game</b> and enter this code.</p>
    <div class="score" style="margin-top:14px">${seated.map(p=>`<span>${pName(p)}</span>`).join('')||'<span>Waiting for phones to join…</span>'}</div></div>
    <div class="panel form tvset">${setBar()}<label class="f">Category${catSel('tcat',u.cat)}</label>
    <div><h3>Difficulty</h3><div class="row">${seg('tdiff',[0,1,2,3],u.diff,DIFF)}</div></div>
    <div><h3>Questions each</h3><div class="row">${seg('trounds',[3,5,10],u.rounds)}</div></div>
    <div><h3>Read aloud on</h3><div class="row">${seg('tread',['tv','phone'],u.read,['The TV','Player\'s phone'])}</div></div>
    <div class="row"><button class="btn big pink" data-act="tvstart" ${seated.length?'':'disabled'}>${seated.length?'Start the game':'Waiting for players'}</button><button class="btn" data-act="tvclose">Close</button></div></div></div></section>`;return}
  if(T.phase==='end'){const ps=T.players.slice().sort((a,b)=>b.score-a.score),tie=ps.length>1&&ps[0].score===ps[1].score;
    main.innerHTML=`<section class="band blue tvband"><div class="wrap"><h1 class="tvh">${tie?"It's a tie!":esc(ps[0].name)+' wins!'}</h1></div></section>
    <section class="band"><div class="wrap"><div class="list podium tvlist">${ps.map(p=>`<div class="item"><div>${pName(p)}<div class="mut small">${p.right} of ${p.total} right</div></div><b>${p.score} pts</b></div>`).join('')}</div>
    <div class="row" style="margin-top:24px"><button class="btn big pink" data-act="tvagain">Play again</button><button class="btn big" data-act="tvclose">Close the game</button></div></div></section>`;return}
  const q=T.qs[T.i],P=T.players[T.i%T.players.length],R=T.result,done=T.phase==='done';
  main.innerHTML=`<section class="band tvgame"><div class="wrap">
    <div class="score tvscore">${T.players.map(p=>`<span class="${p===P?'on':''}">${pName(p)} ${p.score}</span>`).join('')}<span class="mut" style="margin-left:auto">Code ${esc(T.code)}</span></div>
    <p class="turn tvturn">Question ${T.i+1} of ${T.qs.length} · <span style="color:${esc(P.color)}">${esc(P.name)}</span>'s turn</p>
    <article class="qc tvq"><div class="meta"><span class="tag">${esc(q.cat)}</span><span class="tag dots">${dots(q.diff)}</span></div><h2>${esc(q.q)}</h2></article>
    ${done?`<div class="fb ${R.ok?'ok':'no'} tvfb">${R.heard?`<p class="small" style="margin:0 0 6px">${esc(P.name)} answered “${esc(R.heard)}”</p>`:''}${R.ok?`Correct! +${q.diff} for ${esc(P.name)}.`:`The answer is <b>${esc(q.a)}</b>.`}${q.note?`<p style="margin:8px 0 0;font-weight:600">${esc(q.note)}</p>`:''}</div>`
      :`<div class="vs ${T.phase==='listen'?'on':'talk'} tvwait"><i></i><span>${T.phase==='listen'?`${esc(P.name)}, answer on your phone${T.hint?' · '+esc(T.hint):''}`:'Reading the question…'}</span></div>`}
    <div class="row" style="margin-top:20px">${done?`<button class="btn big pink" data-act="tvnext">${T.i+1<T.qs.length?'Next question':'See the results'}</button>${!R.ok&&R.heard?'<button class="btn big" data-act="tvoverride">Count it as right</button>':''}`:`<button class="btn" data-act="tvrepeat">Read it again</button><button class="btn" data-act="tvskip">Skip</button>`}<button class="btn" data-act="tvpause">${T.paused?'Resume':'Pause'}</button><button class="btn" data-act="tvend">End game</button></div></div></section>`}
function tvSeated(T){const seen=new Set(),out=[];for(const s of Object.values(T.seats)){const p=pById(s.pid);if(p&&!seen.has(p.id)){seen.add(p.id);out.push(p)}}return out}
function tvState(T){const base={code:T.code,phase:T.phase,read:T.set.read,players:(T.phase==='lobby'?tvSeated(T).map(p=>({id:p.id,name:p.name,color:p.color,score:0})):T.players.map(p=>({id:p.id,name:p.name,color:p.color,score:p.score,right:p.right,total:p.total}))),seats:T.seats,say:T.say||null,hint:T.hint||'',retry:T.retry||0,paused:!!T.paused};
  if(T.phase==='lobby'||T.phase==='end')return base;
  const q=T.qs[T.i],P=T.players[T.i%T.players.length];
  return{...base,i:T.i,total:T.qs.length,turn:P.id,q:{q:q.q,cat:q.cat,diff:q.diff},result:T.phase==='done'?{...T.result,answer:q.a,note:q.note||''}:null}}
let tvPub=Promise.resolve();
function tvPublish(){const T=S.T;if(!T)return;const st=tvState(T);tvPub=tvPub.then(()=>rapi('PUT','/'+T.code,{state:st})).catch(e=>note('TV game: '+e.message));if(S.view==='tv')tv()}
async function tvOpen(){Voice.speak(' ');let r;try{r=await rapi('POST','')}catch(e){return note('Could not open a TV game: '+e.message)}
  S.T={code:r.code,phase:'lobby',seats:{},set:{cat:'',diff:0,rounds:3,read:'tv'},lastEv:0,players:[],qs:[],i:0};tvPublish();tvPoll()}
function tvPoll(){const T=S.T;if(!T)return;clearTimeout(T.timer);
  T.timer=setTimeout(async()=>{if(S.T!==T)return;try{const{events}=await rapi('GET',`/${T.code}/events?after=${T.lastEv}`);for(const ev of events){T.lastEv=ev.id;tvEvent(T,ev)}}catch(e){}tvPoll()},T.phase==='listen'?600:1000)}
function tvEvent(T,ev){
  if(ev.t==='join'){if(pById(ev.pid))T.seats[ev.dev]={pid:ev.pid};tvPublish();return}
  if(ev.t==='leave'){delete T.seats[ev.dev];tvPublish();return}
  if(ev.t==='start'&&T.phase==='lobby')return tvStart();
  if(ev.t==='next'&&T.phase==='done')return tvNext();
  if(ev.t==='override'&&T.phase==='done')return tvOverride();
  if(T.phase!=='listen')return;
  const P=T.players[T.i%T.players.length];if(ev.pid!==P.id||(ev.i!=null&&ev.i!==T.i))return;
  if(ev.cmd==='repeat')return tvAsk(true);
  if(ev.cmd==='skip')return tvJudge(false,'');
  if(ev.cmd==='pause'){T.paused=true;tvPublish();return}
  const q=T.qs[T.i];
  if(typeof ev.typed==='string'&&ev.typed.trim()){const m=typed(q,ev.typed);return tvJudge(m.ok,m.heard)}
  if(ev.selfJudge!=null)return tvJudge(!!ev.selfJudge,ev.selfJudge?'(said it out loud)':'');
  const m=Voice.match(q,ev.alts||[]);
  if(m.unclear){T.retry=(T.retry||0)+1;T.hint=ev.alts&&ev.alts.length?`heard “${ev.alts[0]}”, try again`:'didn\'t catch that, try again';if(T.set.read==='tv')Voice.speak('Sorry, try again.');tvPublish();return}
  tvJudge(m.ok,(ev.alts||[])[0]||'',m.index)}
function tvStart(){const T=S.T,u=T.set,players=tvSeated(T);if(!players.length)return;
  const pool=shuffle(poolFor(u.cat,u.diff)),n=Math.min(pool.length,players.length*u.rounds),even=n-n%players.length;
  T.qs=pool.slice(0,even||n);
  T.players=players.map(p=>({id:p.id,name:p.name,color:p.color,score:0,right:0,total:0,missed:[]}));T.i=0;T.logged=-1;T.paused=false;tvAsk()}
const sayTime=t=>1200+t.length*65;
async function tvSay(T,text){if(T.set.read==='tv'){await Voice.speak(text)}else{T.say={id:uid(),text};tvPublish();await wait(sayTime(text))}}
async function tvAsk(again){const T=S.T,tok=++VT.tok,q=T.qs[T.i],P=T.players[T.i%T.players.length],prompt=tvPrompt(T,q,P);
  if(!again){T.retry=0;T.hint=''}T.result=null;
  if(T.set.read==='tv'){T.phase='ask';T.say=null;tvPublish();await Voice.speak(prompt);if(!live(tok)||S.T!==T)return;T.phase='listen';T.retry=(T.retry||0)+(again?1:0);tvPublish()}
  else{T.phase='listen';T.say={id:uid(),text:prompt,listen:true};T.retry=(T.retry||0)+(again?1:0);tvPublish()}}
async function tvJudge(ok,heard,pick){const T=S.T,q=T.qs[T.i],P=T.players[T.i%T.players.length],tok=++VT.tok;
  P.total++;if(ok){P.right++;P.score+=q.diff}else P.missed.push(q.id);
  T.result={ok,heard,pick:pick??-1};T.phase='done';T.hint='';T.say=null;tvPublish();
  await tvSay(T,(ok?'Correct! ':'')+`The answer is ${q.a}. ${q.note||''}`);if(!live(tok)||S.T!==T)return;
  await wait(1500);if(!live(tok)||S.T!==T||T.paused||T.phase!=='done')return;tvNext()}
function tvNext(){const T=S.T;cancelVoice();if(T.result)logTurn(T,T.result.ok);T.i++;if(T.i>=T.qs.length)return tvEnd();tvAsk()}
function tvOverride(){const T=S.T,q=T.qs[T.i],P=T.players[T.i%T.players.length];if(T.result.ok)return;cancelVoice();
  T.result.ok=true;P.right++;P.score+=q.diff;P.missed=P.missed.filter(x=>x!==q.id);T.paused=true;tvPublish()}
async function tvEnd(){const T=S.T;cancelVoice();if(T.phase==='done'&&T.result)logTurn(T,T.result.ok);T.phase='end';T.say=null;saveGame(T.players,T.set.cat,T.set.diff);tvPublish();
  const ps=T.players.slice().sort((a,b)=>b.score-a.score),tie=ps.length>1&&ps[0].score===ps[1].score;
  await tvSay(T,(tie?"It's a tie! ":ps[0].name+' wins! ')+ps.map(p=>`${p.name}, ${p.score} ${p.score===1?'point':'points'}.`).join(' '))}

/* ----- phone (remote) ----- */
function join(){const R=S.R;
  if(!R||!R.state){main.innerHTML=`<section class="band blue"><div class="narrow"><h1>Join a TV game</h1><p style="color:#e3e8ff">Enter the code shown on the TV.</p></div></section>
    <section class="band"><form class="narrow panel form" data-form="join"><label class="f">Join code<input name="code" maxlength="4" autocomplete="off" autocapitalize="characters" style="font-size:32px;letter-spacing:8px;text-transform:uppercase" value="${esc(R?.code||S.jcode||'')}" required></label>
    <div><h3>Who are you?</h3><div class="row" style="margin-top:10px">${playerChips(S.jpid||ls.get('me')||'',false).replace(/data-act="dp"/g,'data-act="jp"')||'<span class="mut">Add yourself on the Players tab first.</span>'}</div></div>
    <p id="jerr" class="small" style="color:var(--bad);margin:0"></p><button class="btn big pink">Join</button></form></section>`;return}
  const st=R.state,me=st.players.find(p=>p.id===R.pid)||pById(R.pid)||{name:'?',color:'#999'};
  const head=`<div class="row" style="justify-content:space-between;margin-bottom:10px"><span class="turn" style="margin:0">${pName(me)}</span><span class="mut">TV game ${esc(R.code)}</span></div>`;
  const scores=`<div class="score">${st.players.map(p=>`<span class="${p.id===st.turn?'on':''}">${pName(p)} ${p.score}</span>`).join('')}</div>`;
  let body='';
  if(st.phase==='lobby')body=`<div class="panel"><h2>You're in!</h2><p class="mut">Waiting for everyone to join. Start when you're ready, from here or the TV.</p><div class="list">${st.players.map(p=>`<div class="item"><div>${pName(p)}</div></div>`).join('')}</div>
    <div class="row" style="margin-top:16px"><button class="btn big pink" data-act="jstart">Start the game</button></div></div>`;
  else if(st.phase==='end'){const ps=st.players.slice().sort((a,b)=>b.score-a.score);body=`<div class="panel"><h2>${esc(ps[0]?.name||'')} wins!</h2><div class="list podium">${ps.map(p=>`<div class="item"><div>${pName(p)}</div><b>${p.score} pts</b></div>`).join('')}</div><p class="mut">Start another round from the TV.</p></div>`}
  else{const mine=st.turn===R.pid,q=st.q,res=st.result;
    body=`${scores}<article class="qc"><div class="meta"><span class="tag">${esc(q.cat)}</span><span class="tag dots">${dots(q.diff)}</span><span class="tag">${st.i+1} of ${st.total}</span></div><h2>${esc(q.q)}</h2></article>`;
    if(st.phase==='done')body+=`<div class="fb ${res.ok?'ok':'no'}">${res.ok?'Correct!':'The answer is <b>'+esc(res.answer)+'</b>.'}${res.note?`<p style="margin:8px 0 0;font-weight:600">${esc(res.note)}</p>`:''}</div>
      <div class="row" style="margin-top:14px"><button class="btn big pink" data-act="jnext">Next question</button>${mine&&!res.ok&&res.heard?'<button class="btn" data-act="joverride">Count it as right</button>':''}</div>`;
    else if(!mine)body+=`<div class="vs talk"><i></i><span>${esc(st.players.find(p=>p.id===st.turn)?.name||'')} is answering…</span></div>`;
    else if(st.phase==='ask')body+=`<div class="vs talk"><i></i><span>Listen to the TV…</span></div>`;
    else body+=`<div id="vs" class="vs"><i></i><span>Your turn!</span>${Voice.canListen?'<button class="btn small" data-act="jlisten">Speak</button>':''}</div>
      <div style="margin-top:14px">${answerBox('ja',Voice.canListen?'Or tap Speak and say it.':'')}</div><div class="row" style="margin-top:10px"><button class="btn" data-act="jskip">I don't know</button></div>`}
  main.innerHTML=`<section class="band"><div class="narrow">${head}${body}<p style="margin-top:24px"><button class="btn small" data-act="jleave">Leave the TV game</button></p></div></section>`;
  if(st.phase==='listen'&&st.turn===R.pid&&!st.paused){const key=st.i+':'+st.retry;if(R.heardKey!==key){R.heardKey=key;phoneTurn(st)}}}
async function phoneTurn(st){const R=S.R,tok=++VT.tok;
  if(st.say&&st.say.listen&&st.read==='phone'&&R.said!==st.say.id){R.said=st.say.id;vstate('Reading the question…','talk');await Voice.speak(st.say.text);if(!live(tok))return}
  if(!Voice.canListen)return;
  vstate('Listening… say your answer','on');
  const r=await Voice.listen(8000,t=>live(tok)&&vstate('“'+t+'”','on'));if(!live(tok))return;
  if(['not-allowed','service-not-allowed','start-failed','audio-capture'].includes(r.error)){vstate('Tap Speak to answer','');return}
  if(!r.alts.length){vstate('Didn\'t hear anything. Tap Speak to try again','');return}
  vstate('“'+r.alts[0]+'”','talk');
  const cmd=Voice.command(r.alts);sendEv(cmd?{t:'answer',i:st.i,pid:R.pid,cmd}:{t:'answer',i:st.i,pid:R.pid,alts:r.alts})}
function sendEv(ev){const R=S.R;if(!R)return;rapi('POST',`/${R.code}/events`,{event:{...ev,dev:DEV}}).catch(e=>note('Could not reach the TV game: '+e.message))}
function joinPoll(){const R=S.R;if(!R)return;clearTimeout(R.timer);
  R.timer=setTimeout(async()=>{if(S.R!==R)return;try{const j=await rapi('GET',`/${R.code}?v=${R.v}`);if(j.state){R.v=j.v;const prev=R.state;R.state=j.state;
      if(R.state.read==='phone'&&R.state.say&&!R.state.say.listen&&R.state.say.id!==R.said&&(R.state.turn===R.pid||R.state.phase==='end'&&R.state.players[0]?.id===R.pid)){R.said=R.state.say.id;Voice.speak(R.state.say.text)}
      if(S.view==='join')join()}}
    catch(e){if(e.status===404){S.R=null;note('That TV game has closed.');if(S.view==='join')join();return}}joinPoll()},900)}
async function joinRoom(code,pid){code=code.trim().toUpperCase();const err=$('#jerr');
  if(!pid){if(err)err.textContent='Pick who you are.';return}
  try{const j=await rapi('GET','/'+code+'?v=-1');S.R={code,pid,v:j.v,state:j.state};ls.set('me',pid);Voice.speak(' ');sendEv({t:'join',pid});join();joinPoll()}
  catch(e){if(err)err.textContent=e.status===404?'No TV game with that code.':e.message}}

/* ----- remote-control friendly arrows (TVs) ----- */
function spatialNav(e){const d={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];if(!d)return;
  if(/INPUT|TEXTAREA/.test(e.target.tagName)&&d[1]===0)return;
  const els=[...document.querySelectorAll('button:not([disabled]),a[href],select,input')].filter(el=>el.offsetParent),cur=document.activeElement;
  if(!els.includes(cur)){(document.querySelector('main .btn.pink:not([disabled]),main .btn.sun:not([disabled])')||document.querySelector('main button:not([disabled])')||els[0])?.focus();e.preventDefault();return}
  const r=cur.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;let best=null,bs=1e9;
  for(const el of els){if(el===cur)continue;const b=el.getBoundingClientRect(),x=b.left+b.width/2-cx,y=b.top+b.height/2-cy,along=x*d[0]+y*d[1];if(along<=4)continue;
    const sc=along+2*Math.abs(d[0]?y:x);if(sc<bs){bs=sc;best=el}}
  if(best){best.focus();best.scrollIntoView({block:'nearest'});e.preventDefault()}}
document.addEventListener('keydown',e=>{if(IS_TV||S.view==='tv')spatialNav(e)});
if(IS_TV)document.documentElement.classList.add('is-tv');

/* ---------- data, sync and sign-in ---------- */
function derive(){const M=Store.mem;
  S.all=[...M.questions].map(([id,x])=>({...x,id,set:x.set||DEFAULT_SET,diff:Math.min(3,Math.max(1,+x.diff||1)),type:'short',tags:Array.isArray(x.tags)?x.tags:[],alt:Array.isArray(x.alt)?x.alt:[]})).sort((a,b)=>(a.at||0)-(b.at||0));
  const sets=new Map([...M.sets].map(([id,x])=>[id,{...x,id}]));for(const q of S.all)if(!sets.has(q.set))sets.set(q.set,{id:q.set,name:q.set===DEFAULT_SET?DEFAULT_SET_NAME:'Untitled set'});
  if(!sets.size)sets.set(DEFAULT_SET,{id:DEFAULT_SET,name:DEFAULT_SET_NAME});
  S.sets=[...sets.values()].sort((a,b)=>String(a.name).localeCompare(String(b.name)));if(!sets.has(S.set))S.set=S.sets[0].id;
  S.qs=S.all.filter(q=>q.set===S.set);
  S.players=[...M.players].map(([id,x])=>({...x,id})).sort((a,b)=>(a.at||0)-(b.at||0));
  S.setup.pids=S.setup.pids.filter(pById);
  const p={};for(const c of M.cards.values()){if(!c||!c.pid)continue;(p[c.pid]||(p[c.pid]={}))[c.qid]=c}
  if(S.D)p[S.D.pid]={...(p[S.D.pid]||{}),...S.D.cards};S.prog=p;
  S.games=[...M.games].map(([id,x])=>({...x,id})).sort((a,b)=>b.at-a.at).slice(0,200)}
function showSync(st){const el=$('#sync');el.textContent=st.text+(st.pending&&st.state!=='syncing'?` · ${st.pending} waiting`:'');el.className='sync '+(st.state==='offline'?'off':st.state==='error'||st.state==='login'?'err':'')}
function loginView(msg){document.body.innerHTML=`<div class="login"><form class="panel form" id="login"><h1 style="color:var(--ink)">zTrivia</h1>
  <p class="mut" style="margin:0">Enter the family passphrase to join. You only need to do this once on each device.</p>
  <label class="f">Family passphrase<input name="p" type="password" autocomplete="current-password" required autofocus></label>
  <p id="lerr" class="small" style="color:var(--bad);margin:0">${esc(msg||'')}</p><button class="btn big pink">Join</button></form></div>`;
  document.getElementById('login').addEventListener('submit',async e=>{e.preventDefault();const f=e.target,err=document.getElementById('lerr');f.querySelector('button').disabled=true;err.textContent='Checking…';
    try{if(await Store.login(f.p.value.trim()))location.reload();else{err.textContent='That passphrase is not right.';f.querySelector('button').disabled=false}}
    catch(x){err.textContent=navigator.onLine?'Could not reach the server: '+x.message:'You are offline. Connect to the internet to join the first time.';f.querySelector('button').disabled=false}})}
/* Loads the starter deck into an empty bank, and replaces starter questions from an older deck version (the first deck had multiple choice). */
const STARTER_V=3;
async function seedStarter(){if(Store.status.state!=='ok')return;const Q=Store.mem.questions,empty=!Store.seen.questions.size;
  if(!Store.seen.sets.has(DEFAULT_SET)&&(empty||[...Q.values()].some(x=>!x.set||x.set===DEFAULT_SET)))W('sets',DEFAULT_SET,{name:DEFAULT_SET_NAME,note:'The starter deck: adult general knowledge.',at:Date.now()});
  const stale=[...Q].filter(([id,x])=>/^s\d{3}$/.test(id)&&x&&(x.v||1)<STARTER_V);if(!empty&&!stale.length)return;
  let qs;try{qs=await (await fetch('/starter.json',{cache:'no-store'})).json()}catch(e){return console.warn('Starter deck not loaded',e)}
  if(empty){if(Store.seen.questions.size)return;for(const q of qs){const{id,...rest}=q;W('questions',id,rest)}return}
  const byId=new Map(qs.map(q=>[q.id,q]));
  for(const[id,old]of stale){const n=byId.get(id);if(n){const{id:_,...rest}=n;W('questions',id,rest)}else Store.remove('questions',id);
    if(!n||n.q!==old.q)for(const k of [...Store.mem.cards.keys()])if(k.endsWith('~'+id))Store.remove('cards',k)}}
function exportFile(){const blob=new Blob([JSON.stringify(Store.exportAll(),null,1)],{type:'application/json'}),a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download='family-trivia-backup-'+new Date().toLocaleDateString('en-CA')+'.json';document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000)}

/* Crossword (crossword.js) uses these. Each clue counts as a review, like a game answer: solved alone = Good, needed help = Again (comes back soon). */
function crosswordReview(pid,qid,ok){if(pById(pid)&&S.all.some(q=>q.id===qid))recordReview(pid,qid,ok?2:0,ok,'crossword')}
window.ZT={get S(){return S},main,esc,pName,note,cats,setBar,setName,crosswordReview,Voice};

(async()=>{await Store.load();
  if(!Store.hasKey())return loginView();
  derive();S.ready=true;route();
  let last=0;Store.on(st=>{showSync(st);if(st.needsLogin&&st.state==='login'&&!Store.seen.players.size&&!Store.seen.questions.size)return loginView('Please sign in again.');
    derive();const now=Date.now();if(now-last>150){last=now;refresh()}else setTimeout(refresh,160)});
  await Store.sync();await seedStarter();
  if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
})();

}
