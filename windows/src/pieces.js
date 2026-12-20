// 两首为离线钢琴编写的原创小品。谱面以八分音符为一个时间单位，中央 C 为 C4。
(() => {
  'use strict';
  const pitch = name => {
    const [, letter, alter, octave] = /^([A-G])([#b]?)(\d)$/.exec(name);
    return (+octave + 1) * 12 + 'C D EF G A B'.indexOf(letter)
      + (alter === '#' ? 1 : alter === 'b' ? -1 : 0);
  };
  const round = number => Math.round(number * 1000) / 1000;

  function score(title, swing = 0.5) {
    const notes = [], pedals = [];
    let origin = 0, unit = 1;
    function time(t) {
      const beat = Math.floor(t / 2) * 2, x = t - beat;
      const offset = x < 1 ? x * swing : swing + (x - 1) * (1 - swing);
      return origin + unit * (beat + 2 * offset);
    }
    function play(t, names, length, velocity, delay = 0, spread = 0.012) {
      const chord = names.split('+');
      chord.forEach((name, i) => {
        const start = time(t) + delay + i * spread;
        const v = velocity * (i === chord.length - 1 ? 1 : 0.78);
        notes.push([start, pitch(name), time(t + length) + delay, v]);
      });
    }
    function pedal(a, b) { pedals.push([round(time(a)), round(time(b))]); }
    function bar(seconds, count, write) {
      unit = seconds / count;
      write();
      origin += seconds;
    }
    function finish() {
      notes.sort((a, b) => a[0] - b[0]);
      const next = new Map();
      for (let i = notes.length - 1; i >= 0; --i) {
        const [start, key, end, v] = notes[i];
        const stop = Math.min(end, (next.get(key) ?? Infinity) - 0.045);
        notes[i] = [round(start), key, round(stop - start), round(v)];
        next.set(key, start);
      }
      const last = Math.max(...notes.map(n => n[0] + n[2]), ...pedals.map(p => p[1]));
      return { title, notes, pedals, duration: round(last + 1.45) };
    }
    return { play, pedal, bar, finish };
  }

  // D 大调，6/8。每小节分别指定速度、力度、左手分解和弦与右手乐句。
  // 右手事件为 [起拍, 音或和弦, 长度, 局部力度]。
  function lake() {
    const s = score('湖上微光');
    function line(seconds, level, left, right, split = false) {
      s.bar(seconds, 6, () => {
        left.split(' ').forEach((note, i) => {
          if (note === '-') return;
          const weight = [0.75, 0.56, 0.59, split ? 0.74 : 0.63, 0.54, 0.5][i];
          s.play(i, note, i % 3 === 0 ? 1.52 : 1.05, level * weight,
            [0, 0.008, 0.002, 0.007, 0.012, 0.006][i]);
        });
        for (const [t, notes, length, accent = 1] of right) {
          s.play(t, notes, length, level * accent, t % 3 === 0 ? 0.017 : 0.008, 0.021);
        }
        if (split) { s.pedal(0.1, 2.94); s.pedal(3.1, 5.94); }
        else s.pedal(0.1, 5.94);
      });
    }
    const d = 'D2 A2 D3 F#3 A3 E4';
    const ac = 'C#2 A2 E3 A3 C#4 E3';
    const bm = 'B1 F#2 B2 D3 F#3 A3';
    const fa = 'A1 E2 A2 C#3 F#3 A3';
    const g = 'G2 D3 G3 B3 D4 B3';
    const df = 'F#2 A2 D3 A3 D4 A3';
    const em = 'E2 B2 E3 G3 D4 B3';
    const dominant = 'A1 E2 B2 A2 G3 C#4';
    // 第一段
    line(2.26, .61, d,  [[0,'F#4',1.9,.93],[2,'A4',.94],[3,'E5',1.93,1.12],[5,'D5',.96,.92]]);
    line(2.14, .59, ac, [[0,'C#5',3.16],[3.5,'B4',.49,.91],[4,'A4',1.73,.85]]);
    line(2.12, .62, bm, [[0,'F#4',1.77,.92],[2,'A4',.95],[3,'D5',1.84,1.09],[5,'C#5',.97,.94]]);
    line(2.31, .58, fa, [[0,'A4',2.78],[3,'F#4',2.12,.84]]);
    line(2.09, .66, g,  [[0,'B4',1.88,.93],[2,'D5',1],[3,'A5',1.82,1.08],[5,'G5',.91,.94]]);
    line(2.07, .64, df, [[0,'A4+F#5',2.54],[3,'E5',.93],[4,'D5',.89,.94],[5,'A4',.92,.88]]);
    line(2.14, .63, em, [[0,'G4',1.9,.91],[2,'B4',.88],[3,'D5',1.43,1.05],[4.5,'F#5',1.28,1.1]]);
    line(2.35, .62, dominant, [[0,'E5',1.92],[2,'D5',.9,.93],[3,'C#5',1.62],[5,'A4',.91,.82]], true);
    // 中段转向关系小调，旋律渐进至高音区。
    line(2.04, .68, bm, [[0,'F#4+D5',1.36,.95],[1.5,'F#5',1.42],[3,'B5',1.88,1.1],[5,'A5',.92,.91]]);
    line(2.06, .66, fa, [[0,'C#5+A5',1.94],[2,'G#5',.86,.92],[3,'F#5',1.87],[5,'E5',.93,.85]]);
    line(2.04, .69, g,  [[0,'B4',1.37,.85],[1.5,'D5',1.38,.96],[3,'B4+F#5',1.36],[4.5,'A5',1.32,1.08]]);
    line(2.15, .65, df, [[0,'A4+F#5',2.71],[3,'E5',.79,.92],[4,'D5',.94,.89],[5,'A4',.89,.82]]);
    line(2.03, .71, em, [[0,'G4',1.85,.89],[2,'B4',.84],[3,'G4+E5',1.26],[4.5,'F#5',1.37,1.07]]);
    line(2.01, .73, df, [[0,'D5+A5',1.31],[1.5,'B5',.47,1.04],[2,'A5',.89,.94],[3,'F#5',1.48],[4.5,'D5',1.36,.88]]);
    line(2.14, .76, g,  [[0,'D5+B5',1.92,1.06],[2,'A5',.88,.96],[3,'B4+G5',1.89],[5,'E5',.86,.91]]);
    line(2.49, .68, dominant, [[0,'E5',1.76],[2,'D5',.9,.93],[3,'G4+C#5',1.42],[4.5,'A4',1.04,.78]], true);
    // 再现与尾声
    line(2.26, .62, d,  [[0,'F#4',1.9,.91],[2,'A4',.89],[3,'A4+E5',1.95,1.07],[5,'D5',.88,.94]]);
    line(2.16, .61, ac, [[0,'E4+C#5',3.22],[3.5,'B4',.47,.89],[4,'A4',1.74,.86]]);
    line(2.12, .61, bm, [[0,'F#4',1.79,.95],[2,'A4',.91],[3,'F#4+D5',1.87,1.09],[5,'C#5',.87,.94]]);
    line(2.22, .59, fa, [[0,'A4',2.6],[3,'F#4',1.68,.83],[5,'A4',.88,.9]]);
    line(2.14, .66, g,  [[0,'B4',1.91,.96],[2,'D5',.91],[3,'B4+A5',1.83,1.09],[5,'G5',.91,.95]]);
    line(2.25, .61, 'F#2 A2 D3 E2 B2 G3', [[0,'A4+F#5',2.76],[3,'G4+E5',1.84,.93],[5,'D5',.89,.89]], true);
    line(2.69, .56, dominant, [[0,'E4+B4',1.8,.93],[2,'D5',.85],[3,'G4+C#5',1.92,.92],[5,'A4',.68,.8]], true);
    s.bar(4.1, 9, () => {
      s.play(0,'D2+A2',4,.42,0,.045);
      s.play(0,'F#4+A4+D5',5.6,.54,.072,.037);
      s.play(1,'D3',1.5,.34);
      s.play(2,'A3',1.25,.31);
      s.play(3,'E4',2.6,.3);
      s.play(4.3,'A5',1.98,.35);
      s.pedal(.08,8.5);
    });
    return s.finish();
  }

  // F 大调，4/4。轻摇摆八分音符，左手在低音与和弦之间交替。
  function alley() {
    const s = score('巷口晴天', .616);
    const F  = ['F2','A3+D4+G4','C3'];
    const D7 = ['D2','F#3+C4+Eb4','A2'];
    const Gm = ['G2','Bb3+D4+F4','D3'];
    const C7 = ['C2','Bb3+E4+A4','G2'];
    const Am = ['A2','G3+C4+E4','E3'];
    const Bb = ['Bb2','A3+C4+D4','F3'];
    const Bbm = ['Bb2','Ab3+Db4+F4','F3'];
    const FA = ['A2','G3+C4+F4','C3'];
    const A7 = ['A2','G3+Bb3+C#4','E3'];
    const Dm = ['D2','F3+C4+E4','A2'];
    function bar(chord, mode, dynamics, right, second = null, seconds = 2.035) {
      s.bar(seconds, 8, () => {
        const [bass, shell, fifth] = chord;
        const [low, high] = second || [fifth, shell];
        s.play(0, bass, 1.46, dynamics * .81);
        if (mode === 0) {
          s.play(2, shell, .79, dynamics * .59, .014);
          s.play(4, low, 1.23, dynamics * .69);
          s.play(6, high, .96, dynamics * .63, .009);
        } else if (mode === 1) {
          s.play(1, shell, 1.94, dynamics * .62, .01);
          s.play(4, low, 1.1, dynamics * .71);
          s.play(5, high, 1.66, dynamics * .64);
          s.pedal(1.06, 2.85);
        } else {
          s.play(2, shell, 1.27, dynamics * .64);
          s.play(4, low, 1.56, dynamics * .74);
          s.play(7, high, .61, dynamics * .61);
        }
        right.forEach(([t, note, len, accent]) => {
          s.play(t, note, len, dynamics * (accent ?? (t % 2 ? 1 : .93)), .014, .009);
        });
      });
    }
    const theme = [[1,'A4',.88],[2,'C5',.84],[3,'D5',1.79,1.1],[5,'C5',.81],[6,'A4',1.18,.88]];
    const answer = [[1,'Bb4',.82],[2,'D5',.89],[3,'F5',1.15],[5,'G5',.79,1.1],[6,'F5',.82],[7,'D5',.77,.86]];
    bar(F,0,.69, theme);
    bar(D7,1,.68, [[0,'F#4',.87],[1,'A4',.84],[2,'C5',.87],[3,'Eb5',1.66,1.06],[5,'D5',1.05],[7,'A4',.7,.9]]);
    bar(Gm,0,.72, answer);
    bar(C7,2,.69, [[0,'E5',2.54,1.02],[3,'D5',.77],[4,'Bb4',.93],[5,'G4',1.14,.86]]);
    bar(Am,1,.69, [[1,'C5',.83],[2,'E5',.86],[3,'G5',1.71,1.1],[5,'E5',.81],[6,'C5',1.09,.86]]);
    bar(D7,0,.71, [[0,'F#5',1.54],[2,'E5',.81],[3,'C5',1.31],[5,'A4',.79],[6,'F#4',1.14,.86]]);
    bar(Gm,2,.71, [[0,'Bb4',1.61],[2,'D5',.8],[3,'F5',1.63],[5,'G5',1.94,1.09]]);
    bar(C7,1,.74, [[0,'A5',1.39,1.04],[2,'G5',.84],[3,'E5',.8],[4,'D5',.82],[5,'C5',1.47],[7,'E5',.63]]);
    // 桥段从下属大和弦进入同主小调的借用和弦。
    bar(Bb,0,.74, [[0,'D5',.79],[1,'F5',.85],[2,'A5',.81],[3,'F5+C6',2.26,1.11],[6,'A5',1.32,.95]]);
    bar(Bbm,1,.7, [[0,'Db5',.84],[1,'F5',.81],[2,'Ab5',.81],[3,'F5+Bb5',1.48,1.1],[5,'F5',.77],[6,'Db5',1.21,.88]]);
    bar(FA,0,.69, [[0,'C5',1.34],[2,'A4',.82],[3,'C5',.85],[4,'D5',.82],[5,'A5',1.82,1.08]]);
    bar(D7,2,.67, [[0,'F#5',1.33],[2,'D5',.8],[3,'C5',.91],[4,'A4',.8],[5,'Eb5',.79],[6,'D5',1.22]]);
    bar(Gm,1,.71, answer);
    bar(A7,0,.75, [[1,'C#5',.81],[2,'E5',.89],[3,'G5',1.62],[5,'Bb5',.71,1.09],[6,'A5',1.25,.96]]);
    bar(Dm,2,.72, [[0,'D5+A5',1.36,1.05],[2,'D5',.79],[3,'F5',.82],[4,'A5',.8],[5,'E5',1.81]]);
    bar(Gm,0,.71, [[0,'G5',.83],[1,'F5',.78],[2,'D5',1.31],[4,'E5',.86],[5,'C5',.78],[6,'G4',1.19,.9]], C7);
    bar(F,0,.68, theme);
    bar(D7,1,.7, [[0,'F#4',.84],[1,'A4',.86],[2,'C5',.81],[3,'F#4+Eb5',1.68,1.06],[5,'D5',1.06],[7,'A4',.69,.87]]);
    bar(Gm,0,.74, answer);
    bar(C7,2,.7, [[0,'Bb4+E5',2.34,1.03],[3,'D5',.77],[4,'Bb4',.94],[5,'G4',1.09,.88]]);
    bar(Am,1,.7, [[1,'C5',.87],[2,'E5',.89],[3,'G5',1.73,1.09],[5,'E5',.88],[6,'C5',1.14]]);
    bar(D7,0,.71, [[0,'F#5',1.38,1.06],[2,'E5',.81],[3,'D5',.78],[4,'C5',.8],[5,'A4',.78],[6,'F#4',1.13,.9]]);
    bar(Gm,1,.74, [[0,'G4',.88],[1,'Bb4',.82],[2,'D5',.81],[3,'F5',1.31],[5,'E5',.77],[6,'D5',.89],[7,'C5',.67]], C7, 2.12);
    s.bar(3.23, 11, () => {
      s.play(0,'F2+C3',2.68,.61);
      s.play(0,'A4+C5+F5',2.28,.77,.013);
      s.pedal(.08,2.76);
      s.play(3,'A3+D4+G4',.82,.45);
      s.play(3,'A5',.81,.62,.012);
      s.play(4,'F2+C3',4.64,.53);
      s.play(4,'C5+F5+A5',4.33,.71,.028,.023);
      s.pedal(4.1,10.21);
    });
    return s.finish();
  }

  window.PIANO_ORIGINALS = [lake(), alley()].map((p,i)=>({...p,composer:'Cadenza',work:i?'摇摆小品':'D 大调小品'}));
})();
