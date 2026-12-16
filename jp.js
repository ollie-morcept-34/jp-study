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

  // ---------- 歌詞
  const NOISE = /(official|music\s*video|lyrics?\s*video|lyrics?|\bmv\b|\bpv\b|full\s*ver\.?|audio|video|\b4k\b|\bhd\b|歌詞|公式|フル|ミュージックビデオ)/gi;
  function guessQueries(title, author) {
    const quoted = title.match(/[「『](.+?)[」』]/);
    let t = title.replace(/[\[【(（].*?[\]】)）]/g, ' ').replace(/[「『」』]/g, ' ');
    let artist = '', track = '';
    if (quoted) { track = quoted[1]; artist = title.split(/[「『]/)[0]; }
    else if (/\s[-–—/|]\s/.test(t)) { const i = t.search(/\s[-–—/|]\s/); artist = t.slice(0, i); track = t.slice(i + 3); }
    else track = t;
    const clean = x => x.replace(NOISE, ' ').replace(/\s+/g, ' ').replace(/^[\s\-/|]+|[\s\-/|]+$/g, '');
    artist = clean(artist); track = clean(track);
    author = (author || '').replace(/\s*-\s*Topic$|official|channel|vevo/gi, '').trim();
    const qs = [];
    if (track) {
      if (artist) qs.push({ track_name: track, artist_name: artist });
      if (author && author !== artist) qs.push({ track_name: track, artist_name: author });
      qs.push({ q: `${artist || author} ${track}`.trim() });
      qs.push({ track_name: track });
    }
    qs.push({ q: clean(t) });
    return { queries: qs, guess: `${artist || author} ${track}`.trim() };
  }

  async function searchLyrics(queries) {
    const seen = new Set(), out = [];
    for (const q of queries) {
      let res = [];
      try { res = await (await fetch('https://lrclib.net/api/search?' + new URLSearchParams(q))).json(); } catch { }
      for (const r of res) {
        if (!r.syncedLyrics || seen.has(r.id)) continue;
        seen.add(r.id);
        out.push({ id: r.id, track: r.trackName, artist: r.artistName, album: r.albumName, duration: r.duration });
      }
      if (out.length >= 3) break;
    }
    return out.slice(0, 15);
  }

  function parseLrc(lrc) {
    const lines = [];
    for (const raw of (lrc || '').split(/\r?\n/)) {
      const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
      const text = raw.replace(/\[[^\]]*\]/g, '').trim();
      for (const s of stamps) lines.push({ t: +s[1] * 60 + +s[2], ja: text });
    }
    return lines.sort((a, b) => a.t - b.t);
  }

  const gtx = q => 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=ja&tl=zh-TW&dt=t&q=' + encodeURIComponent(q);
  async function translate(texts) {
    const uniq = [...new Set(texts.filter(Boolean))], out = {};
    if (!uniq.length) return out;
    try {
      const d = await (await fetch(gtx(uniq.join('\n')))).json();
      const parts = d[0].map(x => x[0] || '').join('').split('\n');
      if (parts.length === uniq.length) { uniq.forEach((t, i) => out[t] = parts[i].trim()); return out; }
    } catch { }
    for (const t of uniq) {
      try { const d = await (await fetch(gtx(t))).json(); out[t] = d[0].map(x => x[0] || '').join('').trim(); }
      catch {
        try {
          const d = await (await fetch('https://api.mymemory.translated.net/get?' + new URLSearchParams({ q: t, langpair: 'ja|zh-TW' }))).json();
          out[t] = (d.responseData && d.responseData.translatedText || '').trim();
        } catch { out[t] = ''; }
      }
    }
    return out;
  }

  const api = { kata2hira, romaji, splitRuby, analyze, guessQueries, searchLyrics, parseLrc, translate };
  if (typeof module !== 'undefined') module.exports = api; else root.JP = api;
})(this);
