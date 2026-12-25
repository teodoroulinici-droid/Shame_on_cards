// Un telefono = un processo con il vero session.ts, mosso da un bot.
import {boot,createRoom,joinRoom,send,leave,session,wake,react} from '../src/session';
import {blanks,QUESTIONS} from '../src/cards';import {answerText} from '../src/engine';
const O=JSON.parse(process.env.BOT!);const R=Math.random;const out=(o:any)=>process.send!(o);
const socks=new Set<any>();const W=globalThis.WebSocket;(globalThis as any).WebSocket=class extends W{constructor(u:any,p:any){super(u,p);socks.add(this);this.addEventListener('close',()=>socks.delete(this))}};
process.on('uncaughtException',e=>{out({crash:String(e.stack)})});process.on('unhandledRejection',e=>{out({crash:'rej '+e})});
process.on('message',(m:any)=>{if(m.start){for(const g of O.sets||[])send(g);send({t:'start'})}if(m.leave){leave();setTimeout(()=>process.exit(0),700)}if(m.cut)socks.forEach(s=>s.close());if(m.wake)wake()});
let mute=!!O.mute,started='';
(async()=>{await boot();if(!session().me.code){O.code?await joinRoom(O.name,O.code):await createRoom(O.name)}out({code:session().me.code});
 let last='';setInterval(()=>{const v=session(),s=v.state;if(!s){if(v.notice&&v.notice!==last){last=v.notice;out({notice:last})}return}
  const me=s.players.find(p=>p.id===v.me.id);const all=s.players.flatMap(p=>[...p.hand,...(s.phase==='play'||s.phase==='judge'?s.played[p.id]||[]:[])]);
  out({st:{ph:s.phase,r:s.round,n:s.players.length,on:s.players.filter(p=>p.on).length,dup:all.length-new Set(all).size,h:s.history.length,sc:s.players.reduce((a,p)=>a+p.score,0),names:s.players.map(p=>p.name),fate:s.fate,q:s.question,lost:all.some(c=>answerText(s,c)==='Carta smarrita'),auto:s.players.some(p=>p.auto),bytes:JSON.stringify(s).length},in:!!me,notice:v.notice});
  if(!me||mute||R()>.35)return;const j=s.judge===me.id,rd=s.round;if(R()<.05)react(Math.floor(R()*5));
  if(s.phase==='play'&&!j&&!s.played[me.id]){if(me.swap&&R()<.1)return send({t:'swap',round:rd});const a={t:'play' as const,cards:me.hand.slice(0,blanks(QUESTIONS[s.question])),round:rd};send(a);if(R()<.3)send(a)}
  else if(s.phase==='judge'&&j){if(O.lazyJudge&&rd%3===0)return;const i=s.order.findIndex((_,i)=>!s.open.includes(i));if(i>=0)send({t:'open',i});else{send({t:'pick',i:Math.floor(R()*s.order.length),round:rd});if(R()<.3)send({t:'pick',i:0,round:rd})}}
  else if(s.phase==='result'&&(j||v.me.host)&&R()<.5){send({t:'next',round:rd});if(R()<.3)send({t:'next',round:rd})}
 },250)})();
