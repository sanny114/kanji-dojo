// 書き順判定。KanjiVGの中心線と、指でなぞった線を1画ずつ比べる。
// しきい値（thr・lenOk・dirOk・0.55）は回帰テストで調整済みなので変えないこと。
import {K} from './data.js'; // 選んだ学年のぶんだけ読みこまれている
export const N=28;
const meas=()=>document.getElementById('meas');
export function plen(p){let l=0;for(let i=1;i<p.length;i++)l+=Math.hypot(p[i].x-p[i-1].x,p[i].y-p[i-1].y);return l}
export function resample(p,n){
  if(p.length<2)return Array.from({length:n},()=>({x:p[0].x,y:p[0].y}));
  const L=plen(p),out=[{...p[0]}];let step=L/(n-1),acc=0,i=1,prev=p[0];
  if(L===0)return Array.from({length:n},()=>({...p[0]}));
  while(out.length<n-1&&i<p.length){const c=p[i],d=Math.hypot(c.x-prev.x,c.y-prev.y);
    if(acc+d>=step){const t=(step-acc)/d,q={x:prev.x+(c.x-prev.x)*t,y:prev.y+(c.y-prev.y)*t};out.push(q);prev=q;acc=0}else{acc+=d;prev=c;i++}}
  while(out.length<n)out.push({...p[p.length-1]});return out;
}
export function expected(k){
  const m=meas();
  m.innerHTML=K[k].p.map(d=>`<path d="${d}"/>`).join('');
  return [...m.children].map(el=>{const L=el.getTotalLength();return {L,pts:Array.from({length:N},(_,i)=>{const q=el.getPointAtLength(L*i/(N-1));return {x:q.x,y:q.y}})}});
}
function avgd(a,b){let s=0;for(let i=0;i<N;i++)s+=Math.hypot(a[i].x-b[i].x,a[i].y-b[i].y);return s/N}
export function judge(EX,i,raw,loose){
  const u=resample(raw,N),ul=plen(u),ur=[...u].reverse();
  const test=j=>{const e=EX[j];const f=avgd(u,e.pts),b=avgd(ur,e.pts);
    let thr=(e.L<20?16:e.L>70?19:16)*(loose?1.5:1);
    const lenOk=e.L<20?ul<e.L*3+22:(ul>e.L*.4&&ul<e.L*2.3);
    const dirOk=e.L<20||f<=b+1;
    return {ok:f<thr&&lenOk&&dirOk,rev:!dirOk&&b<thr&&lenOk,f}};
  const r=test(i);
  if(r.ok){for(let j=i+1;j<EX.length;j++){const t=test(j);if(t.ok&&t.f<r.f*.55)return {ok:false,msg:'書き順がちがうよ'}}return {ok:true}}
  for(let j=i+1;j<EX.length;j++)if(test(j).ok)return {ok:false,msg:'書き順がちがうよ'};
  if(r.rev)return {ok:false,msg:'書く向きが反対だよ'};
  return {ok:false,msg:'形をよく見て、もう一度'};
}
