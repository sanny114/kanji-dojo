// キャラクター（なかま）の定義と、画像がないときのSVG描画
export const CH=[
 {id:'fude',name:'ふでまる',c:'#ffd88a',ear:'none',acc:'brush',need:null,say:'いっしょに書こう！'},
 {id:'usa',name:'すずぴょん',c:'#ffb8cc',ear:'bunny',acc:'none',need:['days',2],say:'2日目もきてくれたね'},
 {id:'neko',name:'もじにゃん',c:'#ffab5e',ear:'cat',acc:'none',need:['correct',30],say:'正解30こ、すごいにゃ'},
 {id:'tori',name:'ことりん',c:'#8fd3ff',ear:'bird',acc:'none',need:['days',5],say:'5日つづけたね！'},
 {id:'hana',name:'はなっぴ',c:'#c9a7ff',ear:'round',acc:'flower',need:['correct',100],say:'100問正解のお祝い！'},
 {id:'kuma',name:'くまごろう',c:'#c68b59',ear:'round',acc:'none',need:['passed',20],say:'20字も書けたクマ'},
 {id:'hoshi',name:'ほしぽん',c:'#ffe14d',ear:'none',acc:'star',need:['days',10],say:'10日分のスタンプだ'},
 {id:'kumo',name:'くもじい',c:'#dfe6f2',ear:'none',acc:'cloud',need:['correct',300],say:'ほっほ、300問とな'},
 {id:'ryu',name:'りゅうた',c:'#5bd1a5',ear:'horn',acc:'none',need:['passed',100],say:'100字マスター！'},
 {id:'kira',name:'きらりん',c:'#ff7ab6',ear:'bunny',acc:'crown',need:['all',1],say:'えらんだ学年の字、ぜんぶ書けたね！'}
];
// all: 選んでいる学年の字をぜんぶ書けたら（学年を変えると数も変わる）
export const NEEDTXT={days:'スタンプ',correct:'正解',passed:'書けた字',all:'えらんだ学年の字をぜんぶ書く'};
// assets/characters/{id}.png を置くと、その画像に差し替わる（ない子は下のSVGで描く）。
// まだ仲間になっていない子は、画像をCSSでシルエットにする（.chimg.lock）
const charImg=id=>`assets/characters/${id}.png`;
const HAS=new Set();
export function loadCharImages(timeout=2000){
  const probe=c=>new Promise(res=>{const i=new Image();i.onload=()=>{HAS.add(c.id);res()};i.onerror=()=>res();i.src=charImg(c.id)});
  return Promise.race([Promise.all(CH.map(probe)),new Promise(r=>setTimeout(r,timeout))]);
}
export function charSVG(c,lock){
  if(HAS.has(c.id))return `<img class="chimg${lock?' lock':''}" src="${charImg(c.id)}" alt="${lock?'まだひみつ':c.name}" draggable="false">`;
  const f=lock?'#c3c7d6':c.c,d=lock?'#a7abbd':'rgba(0,0,0,.12)';
  const ear={bunny:`<ellipse cx="42" cy="22" rx="9" ry="24" fill="${f}"/><ellipse cx="78" cy="22" rx="9" ry="24" fill="${f}"/>`,
   cat:`<path d="M26 44 30 12 52 34Z M94 44 90 12 68 34Z" fill="${f}"/>`,
   round:`<circle cx="30" cy="38" r="13" fill="${f}"/><circle cx="90" cy="38" r="13" fill="${f}"/>`,
   bird:`<path d="M60 30 C52 10 66 6 64 22 C72 8 80 16 66 32Z" fill="${f}"/>`,
   horn:`<path d="M38 36 30 8 50 30Z M82 36 90 8 70 30Z" fill="${lock?f:'#ffe08a'}"/>`,none:''}[c.ear];
  const acc=lock?'':{brush:`<rect x="54" y="2" width="12" height="26" rx="4" fill="#8a5a2b"/><path d="M52 26h16l-8 12z" fill="#222"/>`,
   flower:`<g transform="translate(88 30)">${[0,72,144,216,288].map(a=>`<circle cx="${Math.cos(a*Math.PI/180)*7}" cy="${Math.sin(a*Math.PI/180)*7}" r="6" fill="#ff8fb1"/>`).join('')}<circle r="4" fill="#ffd23f"/></g>`,
   star:`<path d="M60 4l6 12 13 2-9 9 2 13-12-6-12 6 2-13-9-9 13-2z" fill="#ff9f1c"/>`,
   cloud:`<path d="M20 108 q-10 0 -8-10 q2-8 10-6 q4-10 14-4 q-4 20-16 20z" fill="#fff" stroke="#c9d2e3"/><path d="M48 92 q12 20 24 0" fill="#fff" stroke="#c9d2e3" stroke-width="2"/>`,
   crown:`<path d="M40 30 44 8 54 20 60 4 66 20 76 8 80 30Z" fill="#ffd23f" stroke="#e0a800" stroke-width="2"/>`,none:''}[c.acc];
  const face=lock?`<text x="60" y="84" font-size="34" text-anchor="middle" fill="#fff" font-weight="900">?</text>`:
   `<circle cx="46" cy="70" r="6" fill="#2b2b3a"/><circle cx="74" cy="70" r="6" fill="#2b2b3a"/><circle cx="48" cy="68" r="2" fill="#fff"/><circle cx="76" cy="68" r="2" fill="#fff"/>
    <ellipse cx="36" cy="82" rx="7" ry="4" fill="#ff8fa3" opacity=".7"/><ellipse cx="84" cy="82" rx="7" ry="4" fill="#ff8fa3" opacity=".7"/>
    <path d="M54 82 q6 6 12 0" stroke="#2b2b3a" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  return `<svg viewBox="0 0 120 120" role="img" aria-label="${lock?'まだひみつ':c.name}">${ear}<ellipse cx="60" cy="74" rx="44" ry="40" fill="${f}"/><ellipse cx="60" cy="102" rx="20" ry="9" fill="${d}"/>${face}${acc}</svg>`;
}
