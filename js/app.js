import {K,GL,GR,QD,RADN,GRADES,QUIZ_GRADES,loadGrades,gradeLabel} from './data.js';
import {expected,judge} from './judge.js';
import {CH,NEEDTXT,charSVG,loadCharImages} from './characters.js';
import {kids,kidInfo,curId,setCur,kid,save,addKid,renameKid,NAME_MAX} from './store.js';
import * as sync from './sync.js';

const NS='http://www.w3.org/2000/svg';
const $=s=>document.querySelector(s);
const V=$('#view');
/* ---------- 学年（子どもごとに選ぶ。はじめは5年生） ---------- */
const grades=()=>{const g=(kid()&&kid().settings.grades||[]).filter(x=>GRADES.includes(x));return g.length?[...new Set(g)].sort((a,b)=>a-b):[5]};
let KL=[],QL=[],COMBO=[]; // 選んでいる学年の字・そのうち4択クイズに出す字（4年・5年）・部首パズルに出せる字
const quizGrades=()=>grades().filter(g=>QUIZ_GRADES.includes(g));
const OKURI=()=>quizGrades().flatMap(g=>QD[g].OKURI);
const DOUON=()=>quizGrades().flatMap(g=>QD[g].DOUON);
async function useGrades(){
  const gs=grades();await loadGrades(gs);
  KL=gs.flatMap(g=>GL[g]);QL=KL.filter(k=>QUIZ_GRADES.includes(GR[k]));COMBO=QL.filter(k=>K[k].parts);
}
function renderGrade(){const b=$('#gradeBtn');b.hidden=!curId();if(curId())b.textContent=gradeLabel(grades())}
$('#gradeBtn').addEventListener('click',()=>{if(curId())chooseGrades()});
// 学年を選ぶ（いくつでも。最低1つ）
function chooseGrades(){
  const sel=new Set(grades());
  const m=modal(`<h2>どの学年の漢字をやる？</h2><p>いくつでも えらべるよ</p><div class="grades">${GRADES.map(g=>`<button data-g="${g}" class="${sel.has(g)?'on':''}" aria-pressed="${sel.has(g)}">${g}年生</button>`).join('')}</div>
  <p class="msg ng" id="gMsg"></p><button class="btn" id="gOk">これにする</button><button class="btn s" data-close>やめる</button>`);
  m.querySelector('.grades').addEventListener('click',e=>{const b=e.target.closest('[data-g]');if(!b)return;const g=+b.dataset.g;
    sel.has(g)?sel.delete(g):sel.add(g);b.classList.toggle('on',sel.has(g));b.setAttribute('aria-pressed',sel.has(g));m.querySelector('#gMsg').textContent=''});
  m.querySelector('#gOk').addEventListener('click',()=>{
    if(!sel.size){m.querySelector('#gMsg').textContent='1つはえらんでね';return}
    const s=kid().settings;s.grades=[...sel].sort((a,b)=>a-b);s.gu=Date.now();save();m.remove();go('home');
  });
}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const today=()=>fmt(new Date());
const addDays=(s,n)=>{const [y,m,d]=s.split('-').map(Number);return fmt(new Date(y,m-1,d+n))};
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const pick=(a,n)=>shuffle(a).slice(0,n);
const kata=s=>s.replace(/[\u3041-\u3096]/g,c=>String.fromCharCode(c.charCodeAt(0)+96));
const IV=[0,1,3,7,14,30,60];

/* ---------- sound ---------- */
let ac=null;
function tone(fs,d=.12,type='sine'){try{ac=ac||new (window.AudioContext||window.webkitAudioContext)();let t=ac.currentTime;for(const f of fs){const o=ac.createOscillator(),g=ac.createGain();o.type=type;o.frequency.value=f;g.gain.setValueAtTime(.18,t);g.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+d);t+=d*.8}}catch(e){}}
const sOk=()=>tone([660,880]),sNg=()=>tone([220,180],.15,'triangle'),sFan=()=>tone([523,659,784,1046],.16);

/* ---------- characters ---------- */
// all: 選んでいる学年の字をぜんぶ書けたら1（きらりん）
const statOf=k=>({days:Object.keys(k.days).length,correct:k.correct,passed:Object.keys(k.passed).length,all:KL.length&&KL.every(c=>k.passed[c])?1:0});
const unlocked=(c,st)=>!c.need||st[c.need[0]]>=c.need[1];
function checkUnlock(){
  const k=kid(),st=statOf(k);
  for(const c of CH){if(!k.chars.includes(c.id)&&unlocked(c,st)){k.chars.push(c.id);save();sFan();
    modal(`${charSVG(c)}<h2>なかまがふえた！</h2><p style="font-size:24px;font-weight:900;margin:0">${c.name}</p><p>${c.say}</p><button class="btn" data-close>やったー！</button>`);return}}
}
/* ---------- activity ---------- */
function mark(good,k,mode){
  sync.logAnswer(curId(),mode,k,good);
  const K0=kid(),t=today(),first=!K0.days[t];
  K0.days[t]=K0.days[t]||{c:0,w:0};
  if(good){K0.correct++;K0.days[t].c++}
  save();
  if(first)toast('きょうのスタンプをゲット！');
  checkUnlock();
}
function srs(k,good){
  const s=kid().srs[k]||{b:0,ok:0,ng:0};
  if(good){s.b=Math.min(s.b+1,6);s.ok++;s.due=addDays(today(),IV[s.b])}else{s.b=0;s.ng++;s.due=today()}
  kid().srs[k]=s;save();
}
/* ---------- 習ってない字（「習ったよ」に戻すまで出さない） ---------- */
const notyet=()=>kid().settings.notyet||{};
const open=k=>!notyet()[k];
const openKL=()=>KL.filter(open);
function setNotyet(ks,on){
  const s=kid().settings,n={...(s.notyet||{})};
  for(const k of ks){if(on)n[k]=Date.now();else delete n[k]}
  s.notyet=n;save();
}
const dueList=()=>KL.filter(k=>{const s=kid().srs[k];return open(k)&&s&&s.due<=today()}).sort((a,b)=>kid().srs[a].due<kid().srs[b].due?-1:1);

/* ---------- ui helpers ---------- */
function modal(html,onclose){
  const m=document.createElement('div');m.className='modal';m.innerHTML=`<div>${html}</div>`;document.body.append(m);
  m.addEventListener('click',e=>{const b=e.target.closest('[data-close]');if(b){m.remove();onclose&&onclose(b.dataset.close)}});
  return m;
}
function toast(t){const d=document.createElement('div');d.className='toast';d.textContent=t;document.body.append(d);setTimeout(()=>d.remove(),2200)}
function renderWho(){
  renderGrade();
  $('#who').innerHTML=kids().map(k=>`<button data-k="${k.id}" class="${curId()===k.id?'on':''}" style="--kc:${k.color}"><i></i>${esc(k.name)}</button>`).join('');
}
$('#who').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;setCur(b.dataset.k);renderWho();go('home')});
$('#homeBtn').addEventListener('click',()=>go('home'));
$('#parentBtn').addEventListener('click',()=>parentMenu());
function chooseKid(){
  const L=kids();
  if(!L.length){setup();return}
  if(L.length===1){setCur(L[0].id);renderWho();go('home');return}
  modal(`<h2>きょうは だれがやる？</h2><div class="kids">${L.map(k=>`<button data-close="${k.id}" style="background:${k.color}">${esc(k.name)}</button>`).join('')}</div>`,id=>{setCur(id);renderWho();go('home')});
}

/* ---------- kids: setup & parent menu ---------- */
let localOnly=false; // 「ログインせずに使う」を選んだ
// 初回：ログインするか選ぶ → 子どもの名前を登録する
function setup(){
  if(leave){leave();leave=null}
  const st=sync.status();
  if(st.available&&!st.user&&!localOnly){
    V.innerHTML=`<div class="setup"><h2>かんじ道場へようこそ</h2>
    <div class="choice"><button class="btn" id="goLogin">保護者のアカウントでログイン</button><p>ほかの端末と記録を共有できます。はじめての方も、ここからアカウントを作れます。</p></div>
    <div class="choice"><button class="btn s" id="goLocal">ログインせずに使う（この端末だけ）</button><p>あとからログインして、記録をアカウントに移せます。</p></div></div>`;
    $('#goLogin').addEventListener('click',()=>loginModal());
    $('#goLocal').addEventListener('click',()=>{localOnly=true;setup()});
    return;
  }
  const draw=()=>{
    const L=kids();
    V.innerHTML=`<div class="setup"><h2>はじめに、お子さんの名前を登録しましょう</h2>
    <p>${st.user?'名前はこの端末と、保護者のアカウントに保存されます。':'名前はこの端末に保存されます（ログインすると保護者のアカウントにも保存されます）。'}あとから「保護者メニュー」で変えたり、追加したりできます。</p>
    <form class="addkid" id="addf"><label for="nm">お子さんの名前</label><div class="row"><input id="nm" maxlength="${NAME_MAX}" autocomplete="off" placeholder="例：はなこ"><button class="btn">追加</button></div><p class="msg ng" id="nmsg"></p></form>
    <ul class="kidlist">${L.map(k=>`<li style="--kc:${k.color}"><i></i>${esc(k.name)}</li>`).join('')}</ul>
    <button class="btn y" id="startBtn" ${L.length?'':'disabled'}>はじめる</button></div>`;
    $('#addf').addEventListener('submit',e=>{e.preventDefault();const r=addKid($('#nm').value);if(!r.ok){$('#nmsg').textContent=r.msg;return}draw();$('#nm').focus()});
    $('#startBtn').addEventListener('click',()=>{if(!kids().length)return;renderWho();chooseKid()});
  };
  draw();
}
// 保護者メニュー：ログイン・同期の状態、子どもの名前変更・追加
function parentMenu(){
  const m=modal(`<div class="pm"><h2>保護者メニュー</h2><h3>アカウント</h3><div id="pmAcc"></div><h3>子ども</h3><div id="pmKids"></div>
  <form class="addkid" id="pmAdd"><label for="pmNm">子どもを追加</label><div class="row"><input id="pmNm" maxlength="${NAME_MAX}" autocomplete="off"><button class="btn">追加</button></div><p class="msg ng" id="pmAddMsg"></p></form>
  <button class="btn s" data-close>とじる</button></div>`);
  const draw=()=>{
    m.querySelector('#pmKids').innerHTML=kids().map(k=>`<form class="krow" data-id="${k.id}" style="--kc:${k.color}"><i></i><label class="vh" for="rn-${k.id}">${esc(k.name)}の名前</label><input id="rn-${k.id}" value="${esc(k.name)}" maxlength="${NAME_MAX}" autocomplete="off"><button class="btn s">名前を保存</button><span class="msg"></span></form>`).join('')||'<p>まだ登録されていません</p>';
  };
  draw();drawAccount();sync.flushAll();
  m.addEventListener('click',e=>{
    if(e.target.closest('#pmLogin')){m.remove();loginModal()}
    else if(e.target.closest('#pmLogout')){m.remove();logoutConfirm()}
  });
  m.addEventListener('submit',e=>{
    e.preventDefault();const f=e.target;
    if(f.id==='pmAdd'){const r=addKid(m.querySelector('#pmNm').value);const msg=m.querySelector('#pmAddMsg');if(!r.ok){msg.textContent=r.msg;return}msg.textContent='';m.querySelector('#pmNm').value='';draw();afterKidsChanged();return}
    const r=renameKid(f.dataset.id,f.querySelector('input').value),msg=f.querySelector('.msg');
    msg.className='msg '+(r.ok?'ok':'ng');msg.textContent=r.ok?'保存しました':r.msg;
    if(r.ok)afterKidsChanged();
  });
}
// 保護者メニューの「アカウント」欄（同期の状態が変わるたびに書きかえる）
function syncText(st){
  if(!st.linked)return 'アカウントとつないでいます…';
  if(st.phase==='syncing')return '送信中…';
  if(!st.pending)return 'すべて送信済み';
  if(st.phase==='offline')return `未送信 ${st.pending}件（インターネットにつながると自動で送ります）`;
  if(st.phase==='error')return `未送信 ${st.pending}件（送れませんでした。あとで自動でやり直します）`;
  return `未送信 ${st.pending}件（まもなく送ります）`;
}
function drawAccount(){
  const box=document.querySelector('#pmAcc');if(!box)return;
  const st=sync.status();
  box.innerHTML=!st.available?'<p>ログイン機能を読みこめませんでした。記録はこの端末に保存されています。</p>'
    :!st.user?'<p>ログインしていません。記録はこの端末だけに保存されています。</p><button class="btn" id="pmLogin">ログイン / アカウントを作る</button>'
    :`<p>ログイン中：<b>${esc(st.user.email)}</b></p><p class="sync" id="pmSync">${esc(syncText(st))}</p><button class="btn s" id="pmLogout">ログアウト</button>`;
}
sync.onStatus(()=>{const p=document.querySelector('#pmSync');p?(p.textContent=syncText(sync.status())):drawAccount()});

// ログイン・アカウント作成
function loginModal(signup=false){
  const m=modal(`<div class="pm"><h2>${signup?'アカウントを作る':'保護者ログイン'}</h2>
  <form class="lg" id="lgf"><label for="lgE">メールアドレス</label><input id="lgE" type="email" autocomplete="email" required>
  <label for="lgP">パスワード${signup?'（6文字以上）':''}</label><input id="lgP" type="password" minlength="6" autocomplete="${signup?'new-password':'current-password'}" required>
  <p class="msg" id="lgMsg"></p><button class="btn" id="lgBtn">${signup?'アカウントを作る':'ログイン'}</button></form>
  <p><button class="link" id="lgSw">${signup?'アカウントがある方はこちら（ログイン）':'はじめての方はこちら（アカウントを作る）'}</button></p>
  <button class="btn s" data-close>やめる</button></div>`);
  const msg=m.querySelector('#lgMsg'),btn=m.querySelector('#lgBtn');
  const say=(t,ok)=>{msg.className='msg '+(ok?'ok':'ng');msg.textContent=t};
  m.querySelector('#lgSw').addEventListener('click',()=>{m.remove();loginModal(!signup)});
  m.querySelector('#lgf').addEventListener('submit',async e=>{
    e.preventDefault();
    const email=m.querySelector('#lgE').value.trim(),pw=m.querySelector('#lgP').value;
    btn.disabled=true;say(signup?'作っています…':'ログインしています…',true);
    const r=signup?await sync.signup(email,pw):await sync.login(email,pw);
    btn.disabled=false;
    if(!r.ok){say(r.msg);return}
    if(r.confirm){say('確認メールを送りました。メールのリンクを押すとログインできます。',true);btn.disabled=true;return}
    m.remove(); // このあとは sync.onSignedIn → linkAccount()
  });
  m.querySelector('#lgE').focus();
}
// ログインしたあと：この端末の子どもとアカウントの子どもをつなぐ
let linking=false;
async function linkAccount(){
  if(linking)return;linking=true;
  try{
    if(sync.status().linked){await sync.syncAll();refreshFromRemote();return}
    let r;
    try{r=await sync.prepareAttach()}
    catch(e){
      modal(`<h2>アカウントの記録を読みこめませんでした</h2><p>インターネットにつながっているか確かめてください。</p><button class="btn" data-close="retry">もう一度</button><button class="btn s" data-close>あとで</button>`,v=>{if(v==='retry')setTimeout(linkAccount,0)});
      return;
    }
    const mapping=r.local.length&&r.server.length?await askSameKid(r):{};
    const prev=curId();
    await sync.attach(mapping);
    toast('アカウントとつながりました');
    if(prev)setCur(mapping[prev]||prev); // まとめた子は、アカウントの同じ子を選んだままにする
    renderWho();
    if(!curId()){V.innerHTML='';chooseKid()}else refreshFromRemote();
  }finally{linking=false}
}
// この端末の子が、アカウントのどの子と同じかを聞く（同じ名前の子があれば、はじめからそれを選んでおく）
function askSameKid(r){
  return new Promise(done=>{
    const m=modal(`<div class="pm"><h2>この端末の記録をアカウントにまとめます</h2>
    ${r.local.map(k=>{const same=r.server.find(s=>s.name===k.name);return `<div class="same"><label for="sm-${k.id}">この端末の「<b>${esc(k.name)}</b>」は、アカウントの子と同じ子ですか？</label>
      <select id="sm-${k.id}" data-id="${k.id}">${r.server.map(s=>`<option value="${s.id}" ${same===s?'selected':''}>アカウントの「${esc(s.name)}」と同じ子（記録をまとめる）</option>`).join('')}<option value="" ${same?'':'selected'}>別の子（新しく追加する）</option></select></div>`}).join('')}
    <p class="note">同じ子にすると、書けた字・スタンプ・正解した数を合わせます。</p>
    <button class="btn" data-close="ok">これでまとめる</button></div>`,()=>{
      const map={};for(const s of m.querySelectorAll('select'))map[s.dataset.id]=s.value;done(map);
    });
  });
}
function logoutConfirm(){
  const n=sync.status().pending;
  modal(`<div class="pm"><h2>ログアウトしますか？</h2>
  ${n?`<p class="msg ng">まだ送れていない記録が ${n}件 あります。いまログアウトすると、その記録は消えてしまいます。インターネットにつないで「すべて送信済み」になってからのログアウトをおすすめします。</p>`:''}
  <p>ログアウトすると、この端末から子どもの名前と記録を消します（アカウントには残っています）。</p>
  <button class="btn" data-close="out">${n?'それでもログアウトする':'ログアウトする'}</button><button class="btn s" data-close>やめる</button></div>`,
  async v=>{if(v!=='out')return;await sync.logout();location.reload()});
}
// サーバーの内容で記録が変わったとき：ホーム画面なら表示しなおす
function refreshFromRemote(){
  renderWho();
  if(curId()&&V.querySelector('.hero')&&!document.querySelector('.modal'))go('home');
}
function afterKidsChanged(){
  renderWho();
  if(!curId())return;
  if(!document.querySelector('.wr,.qbox'))go('home'); // 書いている途中・クイズの途中は画面をそのままにする
}

/* ---------- router ---------- */
let leave=null,goSeq=0;
async function go(v,arg){
  if(leave){leave();leave=null}
  if(!kids().length){setup();return}
  if(!curId()){chooseKid();return}
  const seq=++goSeq;
  renderGrade();
  if(grades().some(g=>!GL[g]))V.innerHTML='<p>よみこみ中…</p>';
  try{await useGrades()}
  catch(e){if(seq!==goSeq)return;V.innerHTML='<div class="setup"><h2>漢字のデータを読みこめませんでした</h2><p>インターネットにつながっているか確かめてね。</p><button class="btn" id="retry">もう一度</button></div>';$('#retry').onclick=()=>go(v,arg);return}
  if(seq!==goSeq)return; // 読みこみ中に別の画面へ移った
  window.scrollTo(0,0);
  ({home,list:kanjiList,detail,write,quiz,zukan})[v](arg);
}

/* ---------- home ---------- */
function home(){
  const k=kid(),st=statOf(k),due=dueList().length;
  const last=CH.filter(c=>k.chars.includes(c.id)).pop()||CH[0];
  const tdone=!!k.days[today()];
  const name=esc(kidInfo(curId()).name);
  const noQ=!QL.length,NOQ='4年か5年をえらぶとあそべるよ'; // 4択クイズは4年・5年だけ
  const T=[
   ['write','書','かきとり','指でなぞって5字書こう。1画ずつ判定するよ','#e2445f',true],
   ['review','復',`ふくしゅう（${due}字）`,due?'まちがえた字・そろそろの字をもう一度':'いまは ふくしゅうする字はないよ','#c46a00'],
   ['bushu','部','部首パズル','パーツを組み合わせて漢字を作ろう','#5b3fd0',false,noQ],
   ['yomi','読','読み・熟語','熟語の読みと、あてはまる漢字','#2f55a8',false,noQ],
   ['okuri','送','送りがな','「確かめる」？「確める」？','#1d7a5c',false,noQ],
   ['douon','同','使い分け','同じ読みの言葉を正しく使おう','#b02f6e',false,noQ],
   ['list','字','漢字いちらん',`${KL.length}字の書き順と読みを見る`,'#4f4a44'],
   ['zukan','星','なかま・スタンプ',`なかま ${k.chars.length}/${CH.length}・スタンプ ${st.days}こ`,'#8a6a00']];
  V.innerHTML=`<section class="hero"><div class="mas">${charSVG(last)}<div class="bubble">${name}ちゃん、${tdone?'きょうもよくがんばってるね！':'きょうのスタンプをもらおう！'}<br><small style="color:var(--sub)">${last.name}</small></div></div>
  <div class="stats"><div class="stat"><b>${KL.filter(c=>k.passed[c]).length}<small>/${KL.length}</small></b><small>書けた字</small></div><div class="stat"><b>${st.correct}</b><small>正解した数</small></div><div class="stat"><b>${st.days}</b><small>スタンプ</small></div></div></section>
  <section class="tiles">${T.map(t=>`<button class="tile${t[5]?' big':''}${t[6]?' off':''}" data-go="${t[0]}" style="--tc:${t[4]}" ${t[6]?'aria-disabled="true"':''}><span class="ic kj">${t[1]}</span><b>${t[2]}</b><small>${t[6]?NOQ:t[3]}</small></button>`).join('')}</section>`;
  V.querySelector('.tiles').addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(!b)return;const g=b.dataset.go;
    if(b.classList.contains('off')){toast(NOQ);return}
    if(g==='write'){const L=nextWriteSet();if(!L.length){toast('出せる字がないよ。漢字いちらんで「習ったよ」にもどしてね');return}go('write',{list:L})}
    else if(g==='review'){const d=dueList();if(!d.length){toast('ふくしゅうする字はないよ。かきとりをやってみよう');return}go('write',{list:d.slice(0,5),title:'ふくしゅう'})}
    else if(g==='list'||g==='zukan')go(g);
    else go('quiz',{type:g});
  });
}
// ex: 選ばない字（「習ってない」で入れかえるとき、いま出ている字を除く）
function nextWriteSet(n=5,ex=[]){
  const L=openKL().filter(k=>!ex.includes(k));
  const d=dueList().filter(k=>!ex.includes(k)).slice(0,2);
  const fresh=L.filter(k=>!kid().srs[k]&&!d.includes(k));
  const rest=shuffle(L.filter(k=>!d.includes(k)));
  return [...new Set([...d,...fresh.slice(0,n-d.length),...rest])].slice(0,n);
}

/* ---------- writing ---------- */
function wordHTML(k,trace){
  const [w,,kr]=K[k].w;
  return [...w].map(c=>c===k?(trace?`<span style="color:var(--acc)">${c}</span>`:`<span class="hole">${esc(kr)}</span>`):esc(c)).join('');
}
function write(opt){
  const list=opt.list,trace=!!opt.trace;let idx=0,results=[];
  const mode=trace?'trace':opt.title==='ふくしゅう'?'review':'write';
  const nyOK=mode!=='trace'&&!opt.title||mode==='review'; // 「習ってない」はかきとりとふくしゅうだけ
  const step=()=>{
    if(idx>=list.length){if(!results.length){go('home');return}return writeDone(list,results,opt)}
    const k=list[idx],EX=expected(k),n=EX.length;
    let cur=0,miss=Array(n).fill(0),total=0,helped=false,busy=false,pts=null,pid=null;
    V.innerHTML=`<div class="wr"><div class="prompt">
      <div class="prog">${esc(opt.title||'かきとり')}　${idx+1} / ${list.length}</div>
      <div class="word kj">${wordHTML(k,trace)}</div>
      <div style="color:var(--sub)">読み：${esc(K[k].w[1])}　／　<b>${n}画</b></div>
      <div class="msg" id="msg">${trace?'うすい字をなぞってね':'□に入る漢字を書こう'}</div>
      <div class="row"><button class="btn y" id="hint">1画ヒント</button><button class="btn s" id="anim">書き順を見る</button><button class="btn s" id="redo">さいしょから</button><button class="btn s" id="skip">わからない</button>${nyOK?'<button class="btn s" id="notyet">習ってない</button>':''}</div>
      <p id="cnt" style="color:var(--sub);font-weight:700"></p></div>
      <div class="padbox"><svg id="pad" viewBox="0 0 109 109">
        <line class="g" x1="54.5" y1="0" x2="54.5" y2="109"/><line class="g" x1="0" y1="54.5" x2="109" y2="54.5"/>
        <g id="tr" stroke="#e3e3e8" stroke-width="5">${trace?K[k].p.map(d=>`<path d="${d}"/>`).join(''):''}</g>
        <g id="hn" stroke="#ff5d73" stroke-width="5" opacity=".45"></g>
        <g id="dn" stroke="#1d2238" stroke-width="5.5"></g>
        <polyline id="live" stroke="#3a5bff" stroke-width="5.5" points=""/></svg>
        <div class="big-ok kj" id="bigok">◯</div></div></div>`;
    const pad=$('#pad'),live=$('#live'),dn=$('#dn'),hn=$('#hn'),msg=$('#msg');
    const setMsg=(t,c)=>{msg.textContent=t;msg.className='msg '+(c||'')};
    const cnt=()=>{$('#cnt').textContent=`${cur} / ${n} 画　まちがい ${total}`};cnt();
    const P=e=>{const r=pad.getBoundingClientRect();return {x:(e.clientX-r.left)/r.width*109,y:(e.clientY-r.top)/r.height*109}};
    const animStroke=(g,d,dur=500)=>new Promise(res=>{const p=document.createElementNS(NS,'path');p.setAttribute('d',d);g.append(p);const L=p.getTotalLength();p.style.strokeDasharray=L;p.style.strokeDashoffset=L;const a=p.animate([{strokeDashoffset:L},{strokeDashoffset:0}],{duration:dur,fill:'forwards',easing:'ease-in-out'});a.onfinish=()=>res(p);a.oncancel=()=>res(p)});
    pad.addEventListener('pointerdown',e=>{if(busy||pid!==null||cur>=n)return;pid=e.pointerId;pad.setPointerCapture(pid);pts=[P(e)];live.setAttribute('points','');e.preventDefault()});
    pad.addEventListener('pointermove',e=>{if(e.pointerId!==pid)return;for(const ev of (e.getCoalescedEvents?e.getCoalescedEvents():[e]))pts.push(P(ev));live.setAttribute('points',pts.map(p=>p.x.toFixed(1)+','+p.y.toFixed(1)).join(' '))});
    const up=e=>{if(e.pointerId!==pid)return;pid=null;const raw=pts;pts=null;live.setAttribute('points','');
      if(!raw||!raw.length)return;
      const r=judge(EX,cur,raw,miss[cur]>=3);
      if(r.ok){const p=document.createElementNS(NS,'path');p.setAttribute('d',K[k].p[cur]);dn.append(p);hn.innerHTML='';cur++;setMsg(cur<n?'いいね！':'できた！','ok');tone([520+cur*30],.08);cnt();if(cur>=n)finish()}
      else{miss[cur]++;total++;sNg();setMsg(r.msg,'ng');pad.classList.remove('shake');void pad.offsetWidth;pad.classList.add('shake');cnt();
        if(miss[cur]===3){setMsg('お手本の赤い線をなぞってね','ng');helped=true;hn.innerHTML='';animStroke(hn,K[k].p[cur],600)}}
    };
    pad.addEventListener('pointerup',up);pad.addEventListener('pointercancel',up);
    $('#hint').onclick=()=>{if(busy||cur>=n)return;helped=true;hn.innerHTML='';animStroke(hn,K[k].p[cur],600);setMsg(`${cur+1}画目はここから`,'')};
    $('#anim').onclick=async()=>{if(busy)return;busy=true;helped=true;const g=document.createElementNS(NS,'g');g.setAttribute('stroke','#ff5d73');g.setAttribute('stroke-width','5');g.setAttribute('opacity','.6');pad.append(g);
      for(let i=0;i<n;i++)await animStroke(g,K[k].p[i],Math.min(700,250+EX[i].L*6));await new Promise(r=>setTimeout(r,700));g.remove();busy=false;setMsg(`つづきの${cur+1}画目から書いてね`,'')};
    $('#redo').onclick=()=>{if(busy)return;dn.innerHTML='';hn.innerHTML='';cur=0;miss.fill(0);cnt();setMsg('さいしょから書こう','')};
    $('#skip').onclick=()=>{if(busy)return;results.push([k,false]);srs(k,false);mark(false,k,mode);idx++;showAnswer(k,step)};
    if(nyOK)$('#notyet').onclick=()=>{if(busy)return;setNotyet([k],true);toast(`「${k}」は もう出さないよ（習ったら いちらんで もどしてね）`);
      const nx=mode==='write'?nextWriteSet(1,list)[0]:null; // かきとりは別の字に入れかえる
      if(nx)list[idx]=nx;else list.splice(idx,1);step()};
    const finish=()=>{busy=true;const good=!helped&&total<=2;
      $('#bigok').textContent=good?'◯':'△';$('#bigok').classList.add('on');
      good?sFan():tone([440,520]);
      results.push([k,good]);srs(k,good);if(good)kid().passed[k]=1;mark(good,k,mode);
      if(!trace){const t=today();kid().days[t].w=(kid().days[t].w||0)+1;save()}
      setMsg(good?'よくできました！':'書けたね！ふくしゅうにも出すよ','ok');
      setTimeout(()=>{idx++;step()},1500)};
  };
  step();
}
function showAnswer(k,next){
  V.innerHTML=`<div class="qbox"><div class="q"><div class="ask">こたえ</div><div class="big kj">${esc(K[k].w[0])}</div><p>${esc(K[k].w[1])}</p>
  <div class="padbox" style="width:min(320px,80vw);margin:0 auto"><svg id="pad" viewBox="0 0 109 109"><line class="g" x1="54.5" y1="0" x2="54.5" y2="109"/><line class="g" x1="0" y1="54.5" x2="109" y2="54.5"/><g id="an" stroke="#1d2238" stroke-width="5"></g></svg></div>
  <p>ふくしゅうでまた出すね</p><button class="btn" id="nx">つぎへ</button></div></div>`;
  playOrder($('#an'),k);$('#nx').onclick=next;
}
async function playOrder(g,k,speed=1){
  g.innerHTML='';
  for(const d of K[k].p){if(!g.isConnected)return;const p=document.createElementNS(NS,'path');p.setAttribute('d',d);g.append(p);const L=p.getTotalLength();
    await p.animate([{strokeDasharray:L,strokeDashoffset:L},{strokeDasharray:L,strokeDashoffset:0}],{duration:(250+L*6)/speed,fill:'forwards'}).finished.catch(()=>{});}
}
function writeDone(list,res,opt){
  const g=res.filter(r=>r[1]).length;
  V.innerHTML=`<div class="qbox"><div class="q res"><div class="ask">${esc(opt.title||'かきとり')} おしまい</div><div class="sc">${g}<small style="font-size:32px">/${res.length}</small></div>
  <p class="kj" style="font-size:44px;letter-spacing:.1em">${res.map(r=>`<span style="color:${r[1]?'var(--ok)':'var(--acc)'}">${r[0]}</span>`).join('')}</p>
  <p>${g===res.length?'ぜんぶ◯！すばらしい！':'△の字は、ふくしゅうでもう一度出てくるよ'}</p>
  <div class="row" style="justify-content:center"><button class="btn" id="again">もう5字</button><button class="btn s" id="hm">ホームへ</button></div></div></div>`;
  $('#again').onclick=()=>go('write',{list:opt.title==='ふくしゅう'&&dueList().length?dueList().slice(0,5):nextWriteSet(),title:opt.title==='ふくしゅう'&&dueList().length?'ふくしゅう':undefined});
  $('#hm').onclick=()=>go('home');
}

/* ---------- quiz generators（4択クイズは選んでいる学年のうち4年・5年の字 QL から出す） ---------- */
const partSVG=(k,ss,label)=>`<span class="part"><svg viewBox="0 0 109 109"><g stroke="#1d2238" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round">${ss.map(i=>`<path d="${K[k].p[i]}"/>`).join('')}</g></svg>${label?esc(label):'&nbsp;'}</span>`;
const kjBtn=k=>`<span class="kj" style="font-size:52px">${esc(k)}</span>`;
const krPos=(w,r,k,kr)=>w.indexOf(k)===0?r.indexOf(kr):r.lastIndexOf(kr);
function qYomi(k){
  const [w,r,kr]=K[k].w;const pos=krPos(w,r,k,kr);
  const own=[...K[k].on].filter(x=>x!==kr&&x.length<=kr.length+1);
  const sim=QL.filter(x=>x!==k&&K[x].rad===K[k].rad).map(x=>K[x].w[2]);
  const any=QL.filter(x=>x!==k).map(x=>K[x].w[2]).filter(x=>x.length===kr.length&&x[0]!==kr[0]);
  const pool=[...shuffle(own).slice(0,1),...shuffle(sim),...shuffle(any)].filter(x=>x!==kr&&Math.abs(x.length-kr.length)<=1&&!/[.-]/.test(x));
  const opts=new Set();for(const o of pool){const s=r.slice(0,pos)+o+r.slice(pos+kr.length);if(s!==r)opts.add(s);if(opts.size>=3)break}
  const ch=shuffle([r,...opts]);
  return {k,html:`<div class="ask">この言葉の読みは？</div><div class="big kj">${[...w].map(c=>c===k?`<mark>${c}</mark>`:esc(c)).join('')}</div>`,ch:ch.map(esc),ans:ch.indexOf(r),exp:`${w}（${r}）`};
}
function qJuku(k){
  const [w,r,kr]=K[k].w;
  const same=QL.filter(x=>x!==k&&(K[x].w[2]===kr||K[x].on.includes(kr)));
  const rad=QL.filter(x=>x!==k&&K[x].rad&&K[x].rad===K[k].rad);
  const ds=[...new Set([...shuffle(same.filter(open)),...shuffle(rad.filter(open)),...shuffle(QL.filter(open)),...shuffle(QL)])].filter(x=>x!==k&&!w.includes(x)).slice(0,3);
  const ch=shuffle([k,...ds]);
  return {k,html:`<div class="ask">□に入る漢字は？</div><div class="big kj">${wordHTML(k)}</div><div class="ask">${esc(r)}</div>`,ch:ch.map(kjBtn),ans:ch.indexOf(k),exp:`${w}（${r}）`};
}
// item: [言葉, 読み, まちがいの選択肢に出さない書き方（辞書で許される書き方。例：断わる）]
function qOkuri(item){
  const [w,r,exc=[]]=item,k=w[0],kl=r.length-(w.length-1);
  const cand=[];for(let i=1;i<=r.length;i++)if(i!==kl)cand.push(i);
  cand.sort((a,b)=>Math.abs(a-kl)-Math.abs(b-kl));
  const opts=[...cand.map(i=>k+r.slice(i)),k+r].filter(c=>!exc.includes(c)).slice(0,3);
  const ch=shuffle([w,...opts]);
  return {k,html:`<div class="ask">正しい送りがなはどれ？</div><div class="sent"><em>${esc(r)}</em></div>`,ch:ch.map(c=>`<span class="kj" style="font-size:40px">${esc(c)}</span>`),ans:ch.indexOf(w),exp:`「${w}」と書くよ`};
}
function qDouon(item){
  const [s,a,o,h]=item;const ch=shuffle([a,...o]);
  return {k:[...a].find(c=>QL.includes(c))||[...a].find(c=>K[c])||null,html:`<div class="ask">（　）に合う漢字はどれ？</div><div class="sent kj">${esc(s).replace(/（(.+?)）/,'<em>（$1）</em>')}</div>`,ch:ch.map(c=>`<span class="kj" style="font-size:40px">${esc(c)}</span>`),ans:ch.indexOf(a),exp:h};
}
function qBushu(k){
  const P=K[k].parts,lab=el=>RADN[el]?RADN[el]:(el&&!/^CDP/.test(el)?el:'');
  if(Math.random()<.55){
    const els=P.map(p=>p[0]).filter(Boolean);
    const sh=COMBO.filter(x=>x!==k&&open(x)&&K[x].parts.some(p=>els.includes(p[0])));
    const ds=[...new Set([...shuffle(sh),...shuffle(COMBO.filter(open)),...shuffle(COMBO)])].filter(x=>x!==k).slice(0,3);
    const ch=shuffle([k,...ds]);
    return {k,html:`<div class="ask">組み合わせると どの漢字になる？</div><div class="parts">${partSVG(k,P[0][2],lab(P[0][0]))}<span class="op">＋</span>${partSVG(k,P[1][2],lab(P[1][0]))}</div>`,ch:ch.map(kjBtn),ans:ch.indexOf(k),exp:`${k}（${K[k].w[0]}）`};
  }
  const hide=Math.random()<.5?0:1,show=1-hide,pos=P[hide][1];
  const others=shuffle(COMBO.filter(x=>x!==k)).flatMap(x=>K[x].parts.filter(p=>p[1]===pos&&p[0]!==P[hide][0]).map(p=>[x,p]));
  const seen=new Set([P[hide][0]]),ds=[];for(const o of others){const key=o[1][0]||o[0];if(!seen.has(key)){seen.add(key);ds.push(o)}if(ds.length>=3)break}
  const all=shuffle([[k,P[hide]],...ds]);
  return {k,html:`<div class="ask">「<span class="kj" style="font-size:30px">${k}</span>」を作るには、どのパーツが足りない？</div><div class="parts">${partSVG(k,P[show][2],lab(P[show][0]))}<span class="op">＋</span><span class="part"><svg viewBox="0 0 109 109"><text x="54.5" y="72" font-size="50" text-anchor="middle" fill="#ff5d73" font-weight="900">？</text></svg>&nbsp;</span></div>`,
    ch:all.map(o=>`<svg viewBox="0 0 109 109"><g stroke="currentColor" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round">${o[1][2].map(i=>`<path d="${K[o[0]].p[i]}"/>`).join('')}</g></svg>`),ans:all.findIndex(o=>o[0]===k),exp:`${k}（${K[k].w[0]}）`};
}
// n問つくる。used: もう出した問題のキー（「習ってない」で入れかえるときに同じ問題を出さない）
// 問題の ny は「習ってない」を押したときに出さないようにする字、key は問題を見分けるためのもの
const dkj=item=>[...item[1]].filter(c=>K[c]);
function makeQs(type,n=10,used=[]){
  const fresh=k=>open(k)&&!used.includes(k);
  const learnedFirst=n=>{const A=QL.filter(fresh),L=A.filter(k=>kid().srs[k]);return [...shuffle(L).slice(0,Math.ceil(n/2)),...shuffle(A)].filter((v,i,a)=>a.indexOf(v)===i).slice(0,n)};
  const tag=(q,key,ny)=>({...q,key,ny});
  if(type==='yomi')return learnedFirst(n).map((k,i)=>tag(i%2?qJuku(k):qYomi(k),k,[k]));
  if(type==='okuri')return pick(OKURI().filter(o=>fresh(o[0][0])),n).map(o=>tag(qOkuri(o),o[0][0],[o[0][0]]));
  if(type==='douon')return pick(DOUON().filter(d=>dkj(d).every(open)&&!used.includes(d[0])),n).map(d=>tag(qDouon(d),d[0],dkj(d)));
  if(type==='bushu')return shuffle(COMBO.filter(fresh)).slice(0,n).map(k=>tag(qBushu(k),k,[k]));
}
const QT={yomi:'読み・熟語',okuri:'送りがな',douon:'使い分け',bushu:'部首パズル'};
function quiz(opt){
  const qs=makeQs(opt.type);let i=0,score=0,wrong=[];
  if(!qs.length){toast('出せる問題がないよ。漢字いちらんで「習ったよ」にもどしてね');go('home');return}
  const show=()=>{
    if(i>=qs.length)return i?quizDone():go('home');
    const q=qs[i];let done=false;
    V.innerHTML=`<div class="qbox"><div class="qhead"><b>${QT[opt.type]}</b><span class="prog">${i+1} / ${qs.length}　正解 ${score}</span></div><div class="bar"><i style="width:${i/qs.length*100}%"></i></div>
     <div class="q">${q.html}<div class="ch">${q.ch.map((c,j)=>`<button data-j="${j}">${c}</button>`).join('')}</div><div class="exp" id="exp"></div><div id="nxw">${q.ny.length?'<button class="btn s" id="notyet" style="margin-top:14px">習ってない</button>':''}</div></div></div>`;
    if(q.ny.length)$('#notyet').onclick=()=>{if(done)return;done=true;setNotyet(q.ny,true);
      toast(`${q.ny.map(c=>`「${c}」`).join('')}は もう出さないよ（習ったら いちらんで もどしてね）`);
      const nx=makeQs(opt.type,1,qs.map(x=>x.key))[0]; // 別の問題に入れかえる
      if(nx)qs[i]=nx;else qs.splice(i,1);show()};
    V.querySelector('.ch').addEventListener('click',e=>{const b=e.target.closest('button');if(!b||done)return;done=true;const j=+b.dataset.j,ok=j===q.ans;
      V.querySelectorAll('.ch button')[q.ans].classList.add('yes');
      if(ok){score++;sOk();$('#exp').innerHTML=`<span style="color:var(--ok);font-size:24px">◯ 正解！</span>　${esc(q.exp)}`}
      else{b.classList.add('no');sNg();wrong.push(q);$('#exp').innerHTML=`<span style="color:var(--acc);font-size:24px">✕ ざんねん</span>　${esc(q.exp)}`;if(q.k)srs(q.k,false)}
      mark(ok,q.k,opt.type);
      $('#nxw').innerHTML=`<button class="btn" id="nx" style="margin-top:14px">${i+1<qs.length?'つぎへ':'けっかを見る'}</button>`;$('#nx').onclick=()=>{i++;show()};
    });
  };
  const quizDone=()=>{
    V.innerHTML=`<div class="qbox"><div class="q res"><div class="ask">${QT[opt.type]} おしまい</div><div class="sc">${score}<small style="font-size:32px">/${qs.length}</small></div>
     <p style="font-size:22px;font-weight:900">${score===qs.length?'パーフェクト！':score>=7?'よくできました！':'まちがえた漢字は ふくしゅうに入れたよ'}</p>
     <div class="row" style="justify-content:center"><button class="btn" id="again">もう一回</button><button class="btn s" id="hm">ホームへ</button></div></div></div>`;
    $('#again').onclick=()=>go('quiz',opt);$('#hm').onclick=()=>go('home');
  };
  show();
}

/* ---------- list & detail ---------- */
function kanjiList(){
  const k=kid();
  const ny=notyet();
  V.innerHTML=`<h2>${gradeLabel(grades())}の漢字 ${KL.length}字</h2><div class="legend"><span><i></i>まだ</span><span><i style="background:color-mix(in srgb,var(--sun) 45%,var(--card))"></i>れんしゅう中</span><span><i style="background:var(--ok);border-color:var(--ok)"></i>書けた</span><span><i class="nyi"></i>習ってない</span></div>
  <div id="klists">${grades().map(g=>`<h3>${g}年生（${GL[g].length}字・書けた字 ${GL[g].filter(c=>k.passed[c]).length}）</h3>
  <div class="klist">${GL[g].map(c=>`<button class="kj ${ny[c]?'ny':k.passed[c]?'l2':k.srs[c]?'l1':''}" data-k="${c}">${c}</button>`).join('')}</div>`).join('')}</div>`;
  $('#klists').addEventListener('click',e=>{const b=e.target.closest('.klist button');if(b)go('detail',b.dataset.k)});
}
function detail(k){
  const D=K[k],s=kid().srs[k],ny=!!notyet()[k];
  V.innerHTML=`<button class="btn s" id="bk">← いちらん</button>
  ${ny?`<div class="nybox"><p>この字は「習ってない」にしているので、かきとりやクイズに出ないよ。</p><button class="btn" id="learned">習ったよ</button></div>`:''}
  <div class="det" style="margin-top:16px"><div class="padbox" style="width:min(380px,88vw)"><svg id="pad" viewBox="0 0 109 109"><line class="g" x1="54.5" y1="0" x2="54.5" y2="109"/><line class="g" x1="0" y1="54.5" x2="109" y2="54.5"/><g stroke="#e6e6ea" stroke-width="5">${D.p.map(d=>`<path d="${d}"/>`).join('')}</g><g id="an" stroke="#1d2238" stroke-width="5"></g></svg></div>
  <div><h2 class="kj" style="font-size:44px">${k}</h2><dl>
  <dt>画数</dt><dd>${D.p.length}画</dd>
  <dt>音読み</dt><dd>${esc(D.on.map(kata).join('・')||'—')}</dd>
  <dt>訓読み</dt><dd>${esc(D.kun.slice(0,4).map(x=>x.replace('.','（')+(x.includes('.')?'）':'')).join('・')||'—')}</dd>
  <dt>部首</dt><dd>${D.rad?`<span class="kj">${esc(D.rad)}</span>${RADN[D.rad]?'（'+RADN[D.rad]+'）':''}`:'—'}</dd>
  <dt>ことば</dt><dd><span class="kj" style="font-size:26px">${esc(D.w[0])}</span>（${esc(D.w[1])}）</dd>
  <dt>きろく</dt><dd>${s?`◯ ${s.ok}回・△ ${s.ng}回`:'まだ書いていない'}</dd></dl>
  <div class="row" style="margin-top:18px"><button class="btn y" id="pl">書き順を見る</button><button class="btn s" id="tr">なぞって練習</button><button class="btn" id="ts">テストする</button></div>
  <p style="color:var(--sub);font-size:14px">※ 訓読みには中学校で習う読みもふくまれます</p></div></div>`;
  $('#bk').onclick=()=>go('list');
  if(ny)$('#learned').onclick=()=>{setNotyet([k],false);toast(`「${k}」を また出すね`);detail(k)};
  $('#pl').onclick=()=>playOrder($('#an'),k);
  $('#tr').onclick=()=>go('write',{list:[k],trace:true,title:'なぞり練習'});
  $('#ts').onclick=()=>go('write',{list:[k],title:'テスト'});
  playOrder($('#an'),k);
}

/* ---------- zukan ---------- */
function zukan(){
  const k=kid(),st=statOf(k);
  const now=new Date(),y=now.getFullYear(),m=now.getMonth(),first=new Date(y,m,1).getDay(),dim=new Date(y,m+1,0).getDate();
  const cells=[...'日月火水木金土'].map(d=>`<div class="hd">${d}</div>`).join('')+Array(first).fill('<div class="hd"></div>').join('')+
    Array.from({length:dim},(_,i)=>{const ds=fmt(new Date(y,m,i+1));return `<div class="${k.days[ds]?'st':''} ${ds===today()?'td':''}"><span>${i+1}</span></div>`}).join('');
  V.innerHTML=`<h2>なかま ${k.chars.length} / ${CH.length}</h2>
  <div class="chars">${CH.map(c=>{const has=k.chars.includes(c.id);const need=c.need,all=need&&need[0]==='all';
    const v=!need?1:all?KL.filter(x=>k.passed[x]).length:Math.min(st[need[0]],need[1]),max=!need?1:all?KL.length:need[1];
    return `<div class="chr">${charSVG(c,!has)}<b>${has?c.name:'？？？'}</b><small>${!need?'さいしょのなかま':all?NEEDTXT.all:`${NEEDTXT[need[0]]} ${need[1]}${need[0]==='days'?'こ':need[0]==='passed'?'字':'問'}`}</small>${need&&!has?`<div class="pb"><i style="width:${v/max*100}%"></i></div><small>${v} / ${max}</small>`:''}</div>`}).join('')}</div>
  <h3>${m+1}月のスタンプ（ぜんぶで ${st.days}こ）</h3><div class="cal">${cells}</div>`;
}

/* ---------- boot ---------- */
renderWho();
sync.onRemote(refreshFromRemote);
sync.onSignedIn(()=>linkAccount());
const [st0]=await Promise.all([sync.init(),loadCharImages()]);
V.innerHTML='';
chooseKid();
if(st0.user)linkAccount();

