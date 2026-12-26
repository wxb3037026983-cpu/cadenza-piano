'use strict';
const fs=require('node:fs');
const path=require('node:path');
const catalog=require('../catalog/scores.json');
const lines=['# Cadenza 在线曲库 · 来源清单','',
 '共 '+catalog.length+' 项，分乐章的曲目分别列出。[Mutopia Project](https://www.mutopiaproject.org/) 将这些乐谱列为 Public Domain。每行的编号链接到原始条目，版本栏沿用原站记录，部分年份为约数。来源页另列有录谱人员和变更记录。',
 '',
 '曲库索引包含标题、版本信息、下载路径及校验值。仅在选中下载操作时使用源站的 MIDI，钢琴声音由本机音源产生。下载后的演奏与参考谱可能因版本、反复记号、装饰音和踏板记录而异。',
 '',
 '| 编号 | 作曲家或谱集 | 曲名 | 作品号 | 历史谱源 |',
 '| --- | --- | --- | --- | --- |'];
for(const item of catalog){
 const values=['['+item.id+'](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id='+item.id+')',item.composer,item.title,item.opus||'—',item.edition];
 lines.push('| '+values.map(v=>v.replaceAll('|','／')).join(' | ')+' |');
}
lines.push('','《向日葵慢舞》合著署名参见 [美国国会图书馆所藏 1901 年版封面](https://tile.loc.gov/storage-services/public/music/musihas-200033280/musihas-200033280.pdf#page=1)。巴赫谱集包含部分归属待考的附录曲目，按曲集归类。','');
fs.writeFileSync(path.resolve(__dirname,'../catalog/SOURCES.md'),lines.join('\n'),'utf8');
