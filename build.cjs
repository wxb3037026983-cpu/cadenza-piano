// Build from this directory with node build.cjs. The standalone edition needs no server.
const fs=require('node:fs');
process.chdir(__dirname);
require('./library/compile.cjs');
for (const script of ['library/sonata/write.cjs','library/reference/compile.cjs','library/transcribe.cjs','tools/audit-sonata.cjs'])
  require('node:child_process').execFileSync(process.execPath,[script],{stdio:'inherit'});
const read=path=>fs.readFileSync(path,'utf8');
require('esbuild').buildSync({entryPoints:['src/view.js'],bundle:true,minify:true,globalName:'Piano',format:'iife',outfile:'piano.js'});
const license=read(require('node:path').resolve(require.resolve('three'),'../../LICENSE'));
fs.writeFileSync('THREE-LICENSE.txt',license);
let source=read('index.html').replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+read('style.css')+'</style>');
source=source.replace(/<script src="([^"]+)"><\/script>/g,(_,path)=>{
  let js=read(path);
  if(path==='app.js')js=js.replace('src="preview.png"',()=> 'src="data:image/png;base64,'+fs.readFileSync('preview.png').toString('base64')+'"');
  return '<script>\n'+js.replace(/<\/script/gi,'<\\/script')+'\n</script>';
});
source=source.replace('</body>',()=> '<!--\n'+license+'\n'+read('node_modules/abcjs/LICENSE.md')+'\n'+read('audio/SOURCES.md')+'\n'+read('SCORES.md')+'\n-->\n</body>');
fs.mkdirSync('dist',{recursive:true});
const out='dist/Cadenza-Offline-Piano-v1.1.html';
fs.writeFileSync(out,source);
console.log(out,fs.statSync(out).size);
