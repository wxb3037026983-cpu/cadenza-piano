'use strict';
const {chromium}=require('playwright-core');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {launchOptions}=require('../browser.cjs');
process.chdir(__dirname);
const output=path.resolve('../../dist/Between-Tides-Score-v1.1.pdf');
const tmp=path.resolve('tmp/pdfs');
fs.mkdirSync(tmp,{recursive:true});
fs.mkdirSync(path.dirname(output),{recursive:true});
const parts=['first','second','finale'].map(part=>require('../../library/sonata/'+part+'.cjs').score);
const plan=[[4,4,4,4,4,4,4],[4,4,4],[4,4,4,4,4,4,4,4,4,4]];
const widths=[835,835,835];
const chapters=parts.map((score,i)=>({score,layout:plan[i].map(n=>Array(n).fill(4)),staffWidth:widths[i]}));
(async()=>{
 const browser=await chromium.launch(launchOptions());
 try{
   const page=await browser.newPage({viewport:{width:880,height:1200},offline:true});
   const errors=[];
   page.on('pageerror',err=>errors.push(err.message));
   await page.emulateMedia({media:'print'});
   await page.setContent('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>潮汐之间 · D 小调钢琴奏鸣曲 | Cadenza</title><body></body></html>');
   await page.addStyleTag({path:'book.css'});
   await page.addScriptTag({path:path.resolve('../../node_modules/abcjs/dist/abcjs-basic-min.js')});
   await page.addScriptTag({path:'book.js'});
   const report=await page.evaluate(async list=>{await document.fonts.ready;const report=engrave(list);await document.fonts.ready;return report;},chapters);
   console.log(report);assert.equal(report.bars,320);
   assert.equal(report.n,22);assert.equal(report.systems,80);assert.deepEqual(errors,[]);assert.deepEqual(report.problems,[]);
   fs.writeFileSync(path.join(tmp,'proof.json'),JSON.stringify(report,null,2));
   await page.pdf({path:output,format:'A4',preferCSSPageSize:true,displayHeaderFooter:false,printBackground:true,outline:true,tagged:true});
   console.log(output,fs.statSync(output).size);
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
