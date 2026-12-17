const fs=require('fs');
function parse(name) {
 const data=fs.readFileSync(__dirname+'/'+name+'.mid');
 if(data.toString('ascii',0,4)!=='MThd')throw Error('Invalid MIDI file');
 const div=data.readUInt16BE(12),tracks=data.readUInt16BE(10);
 let p=8+data.readUInt32BE(4);
 const take=()=>data[p++],vl=()=>{let b,val=0;do{b=take();val=128*val+(b&127)}while(b&128);return val};
 const notes=[],meta=[],control=[],debug=[];
 for(let tr=0;tr<tracks;tr++){
   if(data.toString('ascii',p,p+4)!=='MTrk')throw Error('Invalid track');
   const end=p+8+data.readUInt32BE(p+4),active=new Map();p+=8;
   let tick=0,last=0,miss=0;
   while(p<end){
     tick+=vl();
     let op=take();if(op<128){p--;op=last}
     if(op===255){
       const key=take(),len=vl(),val=data.subarray(p,p+len);p+=len;
       if(key===81)meta.push([tick/div,'bpm',Math.round(60000000/val.readUIntBE(0,3)*100)/100]);
       if(key===88)meta.push([tick/div,'meter',val[0],2**val[1]]);
       if(key===3)meta.push([tick/div,'part',val.toString()]);
     }else if(op===240||op===247){const len=vl();p+=len}
     else{
       last=op;const kind=op>>4,a=take(),b=[12,13].includes(kind)?0:take(),id=(op&15)*128+a;
       if(kind===9&&b){if(!active.has(id))active.set(id,[]);active.get(id).push([tick,b])}
       else if(kind===9||kind===8){
         const item=active.get(id)?.shift();
         if(item)notes.push([item[0]/div,a,(tick-item[0])/div,item[1],tr]);
         else miss++;
       }else if(kind===11)control.push([tick/div,a,b,tr]);
     }
   }
   debug.push({tr,miss,left:[...active.values()].flat().length,end:tick/div});
 }
 notes.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 return {notes,meta,control,debug,div};
}
if(require.main===module)for(const arg of process.argv.slice(2)){
 const {notes,debug,meta,control,div}=parse(arg);
 console.log(arg,notes.length,div,debug,meta.slice(0,10),'cc',control.length,control.slice(0,5));
 for(const tr of [...new Set(notes.map(n=>n[4]))]){
   const part=notes.filter(n=>n[4]===tr);console.log('tr',tr,part.length,part.slice(0,5),part.slice(-3),[...new Set(part.map(n=>n[3]))].slice(0,20));
 }
}
module.exports=parse;
