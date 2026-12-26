'use strict';
const fs=require('node:fs');
const path=require('node:path');
const catalog=require('../catalog/scores.json');
const lines=['# Cadenza 在线曲库 · 来源清单','',
 '共 '+catalog.length+' 项。乐章独立计数，连播不会增加条目数。编号链接到曲源、历史版扫描件或录谱说明。历史谱源栏注明所据历史版或用于核对的早期版本，部分年份为约数。钢琴声由本机采样产生。',
 '',
 '## 来源和版本','',
 '- [Mutopia Project](https://www.mutopiaproject.org/) 的 Public Domain 条目。'+catalog.filter(t=>!t.provider).length+' 份单独的 MIDI 按需从原站下载。另有 30 个乐章选自原站合辑，使用本项目的独立编号。各条目原页面列有录谱信息。',
 '- 贝多芬钢琴奏鸣曲的 76 个乐章据巴黎 Durand 1915 年版整理，Paul Dukas 编校，版号 9327 和 9328。底本和音符数据参照 [Craig Stuart Sapp 的贝多芬钢琴奏鸣曲资料库](https://github.com/craigsapp/beethoven-piano-sonatas/tree/2d6627b8a2b085145b2be48e640fbb993771542b)。MIDI 由项目按历史谱面生成，演奏速度和力度包含试听设定。另 26 个乐章来自 Mutopia，出处逐项列在下表。',
 '- 15 项采用 [Noctave](https://noctavepiano.com/) 标注为 [CC0](https://creativecommons.org/publicdomain/zero/1.0/) 的数字谱及相应历史作品资料，钢琴改编、选段和原作配器可能不同。《野蜂飞舞》收录钢琴改编版，未标为拉赫玛尼诺夫改编版。',
 '',
 '《月光奏鸣曲》Op. 27 No. 2 的底本可分别查看'+catalog.filter(t=>t.suite==='beeth-14').sort((a,b)=>a.movement-b.movement).map(t=>'[第 '+t.movement+' 乐章]('+t.source+')').join('、')+'。贝多芬的这首奏鸣曲与德彪西《贝加马斯克组曲》中的《月光》是两部不同作品。',
 '',
 '项目曲库提供 '+catalog.filter(t=>t.provider==='cadenza').length+' 项 MIDI，随 Windows 程序附带校验副本。目录记录文件长度和 SHA-256。MIDI 与屏幕参考谱可能因版本、装饰音、速度、踏板或反复路线与手中乐谱有差异。',
 '',
 '## 曲目和乐章',
 '',
 '| 编号 | 作曲家或谱集 | 曲名 | 作品号 | 历史谱源 |',
 '| --- | --- | --- | --- | --- |'];
for(const item of catalog){
 const link=item.source||'https://www.mutopiaproject.org/cgibin/piece-info.cgi?id='+item.id;
 const values=['['+item.id+']('+link+')',item.composer,item.title,item.opus||'—',item.edition];
 lines.push('| '+values.map(v=>v.replaceAll('|','／')).join(' | ')+' |');
}
lines.push('','《向日葵慢舞》合著署名参见 [美国国会图书馆所藏 1901 年版封面](https://tile.loc.gov/storage-services/public/music/musihas-200033280/musihas-200033280.pdf#page=1)。巴赫谱集包含部分归属待考的附录曲目，按曲集归类。','');
fs.writeFileSync(path.resolve(__dirname,'../catalog/SOURCES.md'),lines.join('\n'),'utf8');
