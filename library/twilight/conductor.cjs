'use strict';
// Both scores are in triple metre. All time maps use the notated bar number
// (starting at 1) with fractional parts for the second and third beats.
const ms = x => Math.round(x * 1000) / 1000;
const clamp = (x,lo,hi) => Math.max(lo,Math.min(hi,x));

function interpolate(points,bar) {
  let left = points[0];
  for (let i=1; i<points.length; i++) {
    const right = points[i];
    if (bar <= right[0]) {
      const f = clamp((bar-left[0])/(right[0]-left[0]),0,1);
      return left[1]+f*(right[1]-left[1]);
    }
    left=right;
  }
  return left[1];
}

function conduct(score, {bars, measure, speed, voice, changes, tail=2.3, release=.25}) {
  // 288 steps per bar includes sixteenths, duplets and triplets exactly.
  const ticks=288, map=[0];
  for(let i=0; i<bars*ticks; i++){
    const bar=1+(i+.5)/ticks;
    map.push(map[i]+180/ticks/speed(bar));
  }
  const head = map[Math.round(score[0][0]*ticks/measure)];
  const time = bar => .07 + map[Math.round((bar-1)*ticks)] - head;
  const groups = new Map();
  for(const n of score){
    if (!groups.has(n[0])) groups.set(n[0],[]);
    groups.get(n[0]).push(n);
  }
  const notes=[];
  for(const n of score){
    const [start,pitch,length,,staff]=n;
    const bar=1+start/measure, m=Math.floor(bar);
    const beat=3*((start%measure)/measure);
    const chord=groups.get(start), hand=chord.filter(x=>x[4]===staff);
    const {gain,delay,gate}=voice({
      bar,m,beat,pitch,length,staff,chord,hand,
      top:hand.at(-1)[1]===pitch, low:hand[0][1]===pitch,
      index:chord.indexOf(n),rank:hand.indexOf(n)
    });
    const at=ms(time(bar)+delay);
    const dur=time(bar+length/measure)-time(bar);
    notes.push([at,pitch,ms(dur*gate),ms(clamp(gain,.18,.90))]);
  }
  notes.sort((a,b)=>a[0]-b[0] || a[1]-b[1]);
  // Leave room to raise the key when the other hand takes over a held pitch.
  const last=new Map();
  for(const n of notes) {
    const prev=last.get(n[1]);
    if(prev) prev[2]=ms(Math.min(prev[2],n[0]-prev[0]-.034));
    last.set(n[1],n);
  }
  const end=ms(time(bars+1)+release);
  const pedals=changes.map((b,i)=>{
    const start=Math.max(.025,time(b)+.042);
    return [ms(start), i===changes.length-1 ? end : ms(time(changes[i+1])-.028)];
  });
  const duration=ms(end+tail);
  if (notes.some(n=>!n.every(Number.isFinite)||n[0]<0||n[2]<.05||n[0]+n[2]>duration) ||
      pedals.some(([s,e])=>!(s>=0&&s<e&&e<=duration))) {
    throw Error('Invalid piano event');
  }
  return {notes,pedals,duration};
}
module.exports={conduct,interpolate};
