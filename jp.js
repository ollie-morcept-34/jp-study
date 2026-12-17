// 日文分析：振假名、羅馬拼音、歌詞搜尋與翻譯（瀏覽器與 node 共用）
(function (root) {
  const READ_FIX = { 私: 'わたし', 明日: 'あした', 今日: 'きょう', 一人: 'ひとり', 二人: 'ふたり',
    大人: 'おとな', 貴方: 'あなた', 何処: 'どこ', 心: 'こころ' };
  const KANJI = /[㐀-鿿々ヶ]/;
  const kata2hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));

  const R = {};
  'きゃkya きゅkyu きょkyo しゃsha しゅshu しょsho ちゃcha ちゅchu ちょcho にゃnya にゅnyu にょnyo ひゃhya ひゅhyu ひょhyo みゃmya みゅmyu みょmyo りゃrya りゅryu りょryo ぎゃgya ぎゅgyu ぎょgyo じゃja じゅju じょjo びゃbya びゅbyu びょbyo ぴゃpya ぴゅpyu ぴょpyo ぢゃja ぢゅju ぢょjo しぇshe ちぇche じぇje てぃti でぃdi とぅtu ふぁfa ふぃfi ふぇfe ふぉfo うぃwi うぇwe うぉwo ゔぁva ゔぃvi ゔぇve ゔぉvo でゅdyu あa いi うu えe おo かka きki くku けke こko さsa しshi すsu せse そso たta ちchi つtsu てte とto なna にni ぬnu ねne のno はha ひhi ふfu へhe ほho まma みmi むmu めme もmo やya ゆyu よyo らra りri るru れre ろro わwa ゐi ゑe をo んn がga ぎgi ぐgu げge ごgo ざza じji ずzu ぜze ぞzo だda ぢji づzu でde どdo ばba びbi ぶbu べbe ぼbo ぱpa ぴpi ぷpu ぺpe ぽpo ゔvu ぁa ぃi ぅu ぇe ぉo ゃya ゅyu ょyo ゎwa'
    .split(' ').forEach(p => { const k = p.match(/^[^a-z]+/)[0]; R[k] = p.slice(k.length); });

  function romaji(h) {
    const out = [];
    for (let i = 0; i < h.length;) {
      const c = h[i];
      if (c === 'っ') {
        const r = R[h.substr(i + 1, 2)] || R[h[i + 1]] || '';
        out.push(r.startsWith('ch') ? 't' : r.slice(0, 1)); i++; continue;
      }
      if (c === 'ー') { const l = out[out.length - 1]; if (l) out.push(l.slice(-1)); i++; continue; }
      let r;
      if (R[h.substr(i, 2)]) { r = R[h.substr(i, 2)]; i += 2; }
      else { r = R[c] ?? c; i++; }
      if (out[out.length - 1] === 'n' && /^[aiueoy]/.test(r)) out[out.length - 1] = "n'";
      out.push(r);
    }
    return out.join('');
  }

  function splitRuby(surface, reading) {
    if (!KANJI.test(surface)) return [[surface, null]];
    // 把「背中合わせ」拆成 漢字/假名 段落，用假名段當錨點對讀音
    const runs = surface.match(/[\u3400-\u9fff\u3005\u30f6]+|[^\u3400-\u9fff\u3005\u30f6]+/g);
    const re = new RegExp('^' + runs.map(r => KANJI.test(r) ? '(.+?)' : '(' + kata2hira(r).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')').join('') + '$');
    const m = reading.match(re);
    if (m) return runs.map((r, i) => [r, KANJI.test(r) ? m[i + 1] : null]);
    return [[surface, reading]];
  }

  const VERBISH = ['動詞', '形容詞', '助動詞'];
  const NO_GLUE = ['でしょ', 'でしょう', 'です', 'だろ', 'だろう'];
  const CONTRACT = ['てる', 'でる', 'とく', 'どく', 'ちゃう', 'じゃう', 'てく', 'でく'];

  function analyze(tokenizer, text) {
    const ruby = [], words = [];
    let prev = '';
    for (const m of tokenizer.tokenize(text)) {
      const s = m.surface_form, pos = m.pos, d1 = m.pos_detail_1;
      if (!s.trim()) { ruby.push([s, null]); continue; }
      if (/^[\x00-\x7f０-９Ａ-ｚ、。！？「」『』…・〜～!?,.]+$/.test(s) || pos === '記号') {
        ruby.push([s, null]);
        if (/^[A-Za-z0-9'’]+$/.test(s)) {
          const l = words[words.length - 1];
          if (l && (/['’]$/.test(l) || /^['’]/.test(s)) && /[A-Za-z]/.test(l)) words[words.length - 1] += s; else words.push(s);
        }
        prev = ''; continue;
      }
      const reading = READ_FIX[s] || (m.reading && m.reading !== '*' ? kata2hira(m.reading) : kata2hira(s));
      ruby.push(...splitRuby(s, reading));
      const h = pos === '助詞' && ['は', 'へ', 'を'].includes(s) ? { は: 'わ', へ: 'え', を: 'お' }[s] : reading;
      const glue = d1 === '接尾' || (VERBISH.includes(prev) && (
        (pos === '助動詞' && !NO_GLUE.includes(s)) ||
        (pos === '助詞' && ['て', 'で', 'ば'].includes(s) && (d1 === '接続助詞' || prev === '助動詞')) ||
        (pos === '動詞' && d1 === '非自立' && CONTRACT.includes(s))));
      if (words.length && glue) words[words.length - 1] += h; else words.push(h);
      prev = pos;
    }
    return { ruby, romaji: words.map(w => /[぀-ゟ]/.test(w) ? romaji(w) : w).join(' ') };
  }


  // ---------- 韓文羅馬拼音（Revised Romanization + 連音、鼻音化、流音化）
  const CHO = ['g','kk','n','d','tt','r','m','b','pp','s','ss','','j','jj','ch','k','t','p','h'];
  const JUNG = ['a','ae','ya','yae','eo','e','yeo','ye','o','wa','wae','oe','yo','u','wo','we','wi','yu','eu','ui','i'];
  // 收尾音：[單獨時的發音, 連音時留下的, 連音時移到下一字的初聲index]
  const JONG = [null,['k','',0],['k','',1],['k','k',9],['n','',2],['n','n',12],['n','',2],['t','',3],['l','',5],
    ['k','l',0],['m','l',6],['l','l',7],['l','l',9],['l','l',16],['p','l',17],['l','',5],['m','',6],['p','',7],
    ['p','p',9],['t','',9],['t','',10],['ng',null,null],['t','',12],['t','',14],['k','',15],['t','',16],['p','',17],['t','',11]];
  const HANGUL = /[가-힣]/;
  function koRomanize(text) {
    const syl = [...text].map(c => {
      const n = c.charCodeAt(0) - 0xac00;
      return n >= 0 && n < 11172 ? { cho: Math.floor(n / 588), jung: Math.floor(n % 588 / 28), jong: n % 28 } : { ch: c };
    });
    for (let i = 0; i < syl.length - 1; i++) {
      const a = syl[i], b = syl[i + 1];
      if (a.ch !== undefined || b.ch !== undefined || !a.jong) continue;
      const J = JONG[a.jong];
      if (b.cho === 11 && J[2] !== null) {            // 連音：받침 + ㅇ
        if (a.jong === 27) { a.fin = ''; continue; }   // ㅎ 脫落
        a.fin = J[1]; b.cho = J[2];
        if (b.jung === 20 && [7, 25].includes(a.jong)) b.cho = a.jong === 7 ? 12 : 14; // 顎音化：같이→가치
        continue;
      }
      let f = J[0];
      if (a.jong === 27 && [0, 3, 12].includes(b.cho)) { a.fin = ''; b.cho = { 0: 15, 3: 16, 12: 14 }[b.cho]; continue; } // ㅎ 送氣化
      if ([2, 6].includes(b.cho)) f = { k: 'ng', t: 'n', p: 'm' }[f] || f;          // 鼻音化
      if (b.cho === 5) { if (f === 'n' || f === 'l') { f = 'l'; b.lr = 1; } else if (['ng', 'm'].includes(f)) b.rn = 1; else if (f === 'k') { f = 'ng'; b.rn = 1; } else if (f === 'p') { f = 'm'; b.rn = 1; } }
      if (b.cho === 2 && f === 'l') b.ln = 1;          // ㄹ + ㄴ → ㄹㄹ
      a.fin = f;
    }
    let out = '';
    syl.forEach((x, i) => {
      if (x.ch !== undefined) { out += x.ch; return; }
      let c = CHO[x.cho];
      if (x.lr || x.ln) c = 'l'; else if (x.rn) c = 'n';
      const prevHangul = i > 0 && syl[i - 1].ch === undefined;
      if (prevHangul && out && !out.endsWith('-') && c) out += '';
      out += c + JUNG[x.jung] + (x.fin !== undefined ? x.fin : (x.jong ? JONG[x.jong][0] : ''));
    });
    return out;
  }

  // 每一句判斷語言
  const KANA = /[぀-ヿ]/;
  function langOf(text) {
    if (HANGUL.test(text)) return 'ko';
    if (KANA.test(text) || KANJI.test(text)) return 'ja';
    return /[A-Za-z]/.test(text) ? 'en' : '';
  }
  function songLang(texts) {
    const c = { ja: 0, ko: 0, en: 0 };
    texts.forEach(t => { const l = langOf(t); if (l) c[l]++; });
    return c.ko > c.ja && c.ko >= c.en * 0.3 ? 'ko' : c.ja >= c.en * 0.3 && c.ja > 0 ? 'ja' : (c.ko ? 'ko' : 'en');
  }

  // ---------- 歌詞
  const NOISE = /(official|music\s*video|lyrics?\s*video|lyrics?|\bmv\b|\bpv\b|full\s*ver\.?|audio|video|\b4k\b|\bhd\b|歌詞|公式|フル|ミュージックビデオ|뮤직비디오|가사|공식|\bm\/v\b)/gi;
  function guessQueries(title, author) {
    const quoted = title.match(/[「『](.+?)[」』]/) || title.match(/\s['‘’"“”](.+?)['‘’"“”](?:\s|$)/);
    let t = title.replace(/[\[【(（].*?[\]】)）]/g, ' ').replace(/[「『」』“”"]/g, ' ');
    let artist = '', track = '';
    if (quoted) { track = quoted[1]; artist = title.slice(0, quoted.index).replace(/[\[【(（].*?[\]】)）]/g, ' '); }
    else if (/\s[-–—/|_]\s/.test(t)) { const i = t.search(/\s[-–—/|_]\s/); artist = t.slice(0, i); track = t.slice(i + 3); }
    else track = t;
    const clean = x => x.replace(NOISE, ' ').replace(/\s+/g, ' ').replace(/^[\s\-/|]+|[\s\-/|]+$/g, '');
    artist = clean(artist); track = clean(track);
    author = (author || '').replace(/\s*-\s*Topic$|official|channel|vevo/gi, '').trim();
    const who = artist || author;
    const qs = [];
    for (const v of nameVariants(track)) {
      if (artist) qs.push({ track_name: v, artist_name: artist });
      if (author && author !== artist) qs.push({ track_name: v, artist_name: author });
      if (who) qs.push({ q: `${who} ${v}` });
    }
    for (const v of nameVariants(track)) qs.push({ track_name: v });
    qs.push({ q: clean(t) });
    return { queries: qs, guess: `${who} ${track}`.trim(), artist: who };
  }

  // 「긴 소원 (Birthday Wish)」→ 整串、去括號「긴 소원」、括號內「Birthday Wish」；也拆 / 分隔的雙語歌名
  const SKIP = /^(feat|ft|prod|with|from|ver|version|remix|inst|op|ed|tv|sped|slowed|acoustic|live)\b/i;
  function nameVariants(name) {
    const out = [];
    const add = x => { x = (x || '').replace(/\s+/g, ' ').trim(); if (x && !out.includes(x)) out.push(x); };
    add(name);
    const bare = name.replace(/[\[【(（].*?[\]】)）]/g, ' ');
    add(bare);
    for (const m of name.matchAll(/[\[【(（](.+?)[\]】)）]/g)) if (!SKIP.test(m[1].trim())) add(m[1]);
    for (const part of bare.split(/\s[/|]\s|／/)) add(part);
    return out;
  }

  // 手動搜尋：「NMIXX 긴 소원 (Birthday Wish)」也拆成幾種寫法
  function manualQueries(text) {
    const vs = nameVariants(text), qs = vs.map(q => ({ q }));
    const first = text.trim().split(/\s+/)[0];
    for (const m of text.matchAll(/[\[【(（](.+?)[\]】)）]/g)) if (!SKIP.test(m[1].trim())) qs.push({ q: `${first} ${m[1].trim()}` });
    return qs;
  }

  const norm = x => (x || '').toLowerCase().replace(/[\[【(（].*?[\]】)）]/g, '').replace(/[^\p{L}\p{N}]/gu, '');
  async function searchLyrics(queries, artist) {
    const seen = new Set(), out = [];
    for (const q of queries) {
      let res = [];
      try { res = await (await fetch('https://lrclib.net/api/search?' + new URLSearchParams(q))).json(); } catch { }
      for (const r of res) {
        if (!r.syncedLyrics || seen.has(r.id)) continue;
        seen.add(r.id);
        // 原文比例：有幾句含日文/韓文字（只有拼音或翻譯的版本會很低）
        const ls = parseLrc(r.syncedLyrics).map(l => l.ja).filter(Boolean);
        const native = ls.length ? ls.filter(t => KANA.test(t) || KANJI.test(t) || HANGUL.test(t)).length / ls.length : 0;
        out.push({ id: r.id, track: r.trackName, artist: r.artistName, album: r.albumName, duration: r.duration, native });
      }
      if (out.length >= 3) break;
    }
    // 有原文的版本排前面
    const best = Math.max(0, ...out.map(c => c.native));
    out.forEach(c => c.translit = best > 0.3 && c.native < best * 0.5);
    // 歌手相符的排前面（只搜歌名時常混進別人的同名歌）
    const A = norm(artist);
    out.forEach(c => { const n = norm(c.artist); c.match = A && n && (n.includes(A) || A.includes(n)) ? 0 : 1; });
    out.sort((a, b) => (a.translit - b.translit) || (A ? a.match - b.match : 0));
    return out.slice(0, 15);
  }

  function parseLrc(lrc) {
    const lines = [];
    for (const raw of (lrc || '').split(/\r?\n/)) {
      const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
      // 有些版本把翻譯接在 ^ 或 ｜ 後面，只留原文
      const text = raw.replace(/\[[^\]]*\]/g, '').split(/\^|｜/)[0].trim();
      for (const s of stamps) lines.push({ t: +s[1] * 60 + +s[2], ja: text });
    }
    return lines.sort((a, b) => a.t - b.t);
  }

    // 翻譯：分段批次送 Google；失敗就逐句（Google → MyMemory），每段翻完就回報進度
  const get = async (url, ms = 9000) => {
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
    try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); }
    finally { clearTimeout(t); }
  };
  const SIMP = /[们这个为说时会么没过还来对开发现应该样东车门问见长马爱让给请认识语话谁读写觉经记录飞电视头号书买卖钱钟关难梦泪亲远运边进连选达迟灵颜忆归恋声动梦]/;
  let cc = null;
  async function toTrad(map, force) {
    if (!force && !Object.values(map).some(v => SIMP.test(v))) return map;
    try {
      if (!cc && typeof document !== 'undefined') {
        await new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'opencc-cn2t.js'; sc.onload = ok; sc.onerror = no; document.head.append(sc); });
        cc = root.OpenCC.Converter({ from: 'cn', to: 'tw' });
      }
      if (cc) for (const k in map) map[k] = cc(map[k]);
    } catch { }
    return map;
  }
  async function translate(texts, sl = 'auto', onPart, onTick) {
    const gtx = q => 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=' + sl + '&tl=zh-TW&dt=t&q=' + encodeURIComponent(q);
    const join = d => d[0].map(x => x[0] || '').join('');
    const uniq = [...new Set(texts.filter(Boolean))], out = {};
    let googleDown = false, usedMM = false, done = 0;
    const tick = n => { done += n; if (onTick) onTick(done, uniq.length); };
    const mm = async t => {
      usedMM = true;
      try {
        const d = await get('https://api.mymemory.translated.net/get?' + new URLSearchParams({ q: t, langpair: (sl === 'auto' ? 'en' : sl) + '|zh-TW' }), 8000);
        return (d.responseData && d.responseData.translatedText || '').trim();
      } catch { return ''; }
    };
    const one = async t => {
      if (!googleDown) { try { return join(await get(gtx(t), 5000)).trim(); } catch { googleDown = true; } }
      return mm(t);
    };
    // 每 15 句一段，所有段落同時送出
    const chunks = [];
    for (let i = 0; i < uniq.length; i += 15) chunks.push(uniq.slice(i, i + 15));
    await Promise.all(chunks.map(async chunk => {
      const part = {};
      let ok = false;
      if (!googleDown) {
        try {
          const lines = join(await get(gtx(chunk.join('\n')), 6000)).split('\n');
          if (lines.length === chunk.length) { chunk.forEach((t, k) => part[t] = lines[k].trim()); ok = true; tick(chunk.length); }
        } catch { googleDown = true; }
      }
      if (!ok) for (let k = 0; k < chunk.length; k += 8)   // 備援：一次 8 句並行
        await Promise.all(chunk.slice(k, k + 8).map(async t => { part[t] = await one(t); tick(1); }));
      Object.assign(out, await toTrad(part, usedMM));
      if (onPart) onPart(out);
    }));
    return out;
  }

  const api = { manualQueries, nameVariants, koRomanize, langOf, songLang, kata2hira, romaji, splitRuby, analyze, guessQueries, searchLyrics, parseLrc, translate };
  if (typeof module !== 'undefined') module.exports = api; else root.JP = api;
})(typeof window !== 'undefined' ? window : this);
