// Build from this directory with node build.cjs. The standalone edition needs no server.
const fs=require('node:fs');
const nodePath=require('node:path');
process.chdir(__dirname);
function option(name){const i=process.argv.indexOf(name);return i>=0?process.argv[i+1]:null}
const label=option('--label')||'v'+require('./package.json').version;
const read=path=>fs.readFileSync(path,'utf8');
const out=nodePath.resolve(option('--out')||'../dist/Cadenza.html');
const piano=require('esbuild').buildSync({entryPoints:['src/view.js'],bundle:true,minify:true,globalName:'Piano',format:'iife',write:false}).outputFiles[0].text;
const license=read(require('node:path').resolve(require.resolve('three'),'../../LICENSE'));
const catalog=require('./catalog/scores.json');
require('./tools/audit-catalog.cjs').auditIndex(catalog);
let source=read('index.html')
 .replace(/<link rel="stylesheet" href="(style|online)\.css">/g,(_,file)=>'<style>'+read(file+'.css')+'</style>')
 .replace('<!-- ONLINE_CATALOG -->',()=>'<script type="application/json" id="onlineIndex">'+JSON.stringify(catalog).replace(/</g,'\\u003c')+'</script>');
source=source.replace('<body>','<body data-neural>').replaceAll('v1.6.0-preview.1',()=>label);
source=source.replace(/<script src="([^"]+)"><\/script>/g,(_,path)=>{
  let js=path==='piano.js'?piano:read(path==='audio/samples.js'?'../audio/samples.js':path);
  if(path==='app.js')js=js.replace('src="preview.png"',()=> 'src="data:image/png;base64,'+fs.readFileSync('../preview.png').toString('base64')+'"');
  return '<script>\n'+js.replace(/<\/script/gi,'<\\/script')+'\n</script>';
});
source=source.replace('</body>',()=> '<!--\n'+license+'\n'+read('node_modules/abcjs/LICENSE.md')+'\n'+read('audio/SOURCES.md')+'\n'+read('SCORES.md')+'\n-->\n</body>');
fs.mkdirSync(nodePath.dirname(out),{recursive:true});
fs.writeFileSync(out,source);
console.log(out,fs.statSync(out).size);
