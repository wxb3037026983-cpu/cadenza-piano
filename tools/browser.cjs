'use strict';
// All browser checks use an installed Chromium-based browser. Set
// PIANO_BROWSER to its executable if it is not in a standard location.
const fs=require('node:fs');

function launchOptions(){
  const args=['--mute-audio','--enable-gpu','--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist','--use-angle=d3d11'];
  const configured=process.env.PIANO_BROWSER;
  if(configured){
    if(!fs.existsSync(configured))throw new Error('PIANO_BROWSER does not exist: '+configured);
    return {executablePath:configured,args};
  }
  const windowsChrome='C:/Program Files/Google/Chrome/Application/chrome.exe';
  if(process.platform==='win32'&&fs.existsSync(windowsChrome))return {executablePath:windowsChrome,args};
  // On macOS and Linux, let Playwright resolve the installed Chrome channel.
  // Elsewhere, point PIANO_BROWSER at any installed Chromium-based browser.
  return {channel:'chrome',args};
}

module.exports={launchOptions};
