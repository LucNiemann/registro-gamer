/*
  Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer
  SPDX-License-Identifier: GPL-3.0-or-later
  Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório.

  Chiptune Player — ponte para o motor nativo do PROGRAMA (Windows, Linux e Android, feito com Tauri).
  Só existe dentro do programa: no site este arquivo nem é carregado e o rg-player.js toca tudo em WebAssembly.
  No programa, os formatos de chip (VGM, NSF, SPC, GBS, SID, MOD/XM, MDX, V2M, MIDI...) tocam no motor em
  C/C++ compilado para o computador, com o som saindo direto pela placa de som (continua tocando com a janela
  minimizada ou a tela do celular apagada). A interface, os osciloscópios e as notas continuam aqui.
*/
(function () {
  'use strict';
  // a ponte da janela principal (no Windows o player, dentro de um iframe, também ganha uma, mas os avisos do
  // programa — posição, fim da música, teclas de mídia — só chegam na janela principal)
  var T = null;
  try { T = (self.parent && self.parent.__TAURI__) || self.__TAURI__ || null; } catch (e) { T = self.__TAURI__ || null; }
  if (!T || !T.core) return;               // fora do programa: nada a fazer
  // só o player da janela principal usa o motor nativo (o do conversor de áudio, um nível abaixo, não)
  try { if (self.parent !== self.top) return; } catch (e) { return; }
  var invoke = T.core.invoke, listen0 = T.event.listen, solta = [];
  // escuta pela janela principal; quando este player sai (recarrega), para de escutar
  function listen(nome, fn) { listen0(nome, function (ev) { try { fn(ev); } catch (e) {} }).then(function (u) { solta.push(u); }); }
  self.addEventListener('pagehide', function () { solta.splice(0).forEach(function (u) { try { u(); } catch (e) {} }); });

  var N = self.RGNativo = { ativo: null, vol: 1, eq: null, pc: !/Android/i.test(navigator.userAgent) };   // pc: osciloscópio por canal nativo (canais.rs)
  var suportados = /^(mmf|pv|com|sv|prg|vgm|vgz|gym|xgm|xgc|xgz|xg2|xgm2|s98|dro|spc|nsf|nsfe|gbs|ay|hes|sid|mus|mod|s3m|xm|it|mptm|mdx|v2m|mid|midi|rmi|smf|ssf|minissf|snsf|minisnsf|psf|minipsf|psf2|minipsf2|sap|gsf|minigsf|usf|miniusf|2sf|mini2sf|qsf|miniqsf|ncsf|minincsf|fur|dmf|ftm|0cc|dnm|eft|tfm|tfe|vge|btm|fc|fc13|fc14|smod|hsc|sng|imf|wlf|adlib|a2m|a2t|amd|xms|bam|cmf|adl|d00|dfm|hsp|ksm|mad|mdy|ims|mdi|sci|laa|mkj|cff|dmo|dtm|mtk|mtr|rad|rac|raw|sat|sa2|xad|bmf|lds|plx|rol|xmi|xsm|pis|msc|rix|mkf|jbm|got|sop|hsq|sqx|sdb|agd|ha2|wm|fmk|ym|sndh|pt3|vtx|psg|m|m2|mz|hvl|ahx|thx|ptcop|pttune|org|kt|med|mmd0|mmd1|mmd2|mmd3|mtm|669|okt|okta|stm|ult|far|dbm|digi|psm|amf|dsm|gdm|mdl|ptm|umx|mt2|ice|st26|wow|j2b|stx|emod|rtm|abk|fnk|liq|mgt|coco|kss|mo3|ams|c67|m15|mms|nst|plm|sfx|stp|wsr|dsf|minidsf|spu|xmf|667|dsym|fmt|gtk|gt2|symmod|fst|itp|pt36|sfx2|stk|oxm|mdz|mdr|s3z|xmz|itz|mptmz|uax|cba|etx|gmc|puma|tcb|unic|arch|musx|ac1d|di|eu|fcm|fuzz|fuz|gv|hrt|kris|krs|np1|np2|np3|nru|ntp|p10|p18a|p20|p40a|p40b|p41a|p4x|p50a|p5x|p60|p60a|p61a|p6x|pha|pm10c|pm18a|pm20|pm40|pmz|polk|pp10|pp20|pp21|pp30|ppk|pr1|pr2|pru1|pru2|prun|prun1|prun2|pwr|pyg|pygmy|skyt|snt|star|stpk|stim|tdd|titanics|tp1|tp2|tp3|unic2|wn|xann|zen|crb|mdat|tfx|tfmx|tfmxpro|tfhd|hip|hipc|hip7|s7g|sog|soc|mcmd|aam|adsc|amc|aon|aon4|aon8|aps|ash|ast|avp|bd|bds|bfc|bp|bp2|bp3|bsi|bss|bye|cin|core|dl|dl_deli|dln|dlm1|dlm2|dm|dm1|dm2|dmu|dmu2|dns|dp|dsc|dsr|dss|dum|dw|dwold|dz|dzp|ea|ems|emsv6|fc3|fc4|fred|fw|glue|gm|gray|hd|hot|is|is10|is20|jam|jb|jc|jcb|jcbo|jd|jmf|jo|jpn|jpnd|jt|kh|kim|lme|ma|max|mc|mco|mcr|mcmd_org|mg|mii|mk2|mkii|mkiio|ml|mm4|mm8|mmdc|mok|mon|mon_old|mso|mth|mug|mug2|mw|osp|pap|powt|psa|pt|pvp|qc|qpa|rh|rho|riff|rjp|rk|rkb|s-c|sa|sas|sb|scn|scr|scumm|sct|sd2|sdr|sg|sid1|sid2|sj|sjs|sm|sm1|sm2|sm3|smn|smpro|smus|snk|snx|sonic|spl|ss|st|sun|syn|synmod|thm|tiny|tme|tmk|tpu|trc|tro|tron|tronic|vss|wb|zm|sndmon|opi|ovi|ozi|eup|sgc|prt|sc68|hst|4v|4q|mfp|asc|as0|ayc|ftc|gtr|psc|pt1|pt2|sqt|stc|st1|st3|ts|tfc|tfd|tf0|cop|md|dat|ps|tf|tw|two|one|ex|sc|p40|p41|p50|p61|pm10|pm18)$/i;
  var familiaPsf = /^(ssf|minissf|dsf|minidsf|snsf|minisnsf|psf|minipsf|psf2|minipsf2|gsf|minigsf|usf|miniusf|2sf|mini2sf|qsf|miniqsf|ncsf|minincsf)$/i;
  N.suporta = function (ext) { return suportados.test(String(ext || '')); };

  // posição e fim, vindos do motor (~4 vezes por segundo)
  listen('rg-nativo', function (ev) {
    var m = ev.payload || {}, e = N.ativo;
    if (!e) return;
    if (m.t === 'pos') { e._pos = m.posMs; e._at = performance.now(); e._dur = m.durMs; if (e._h && e._h.pos) e._h.pos(); }
    else if (m.t === 'fim') { e._fim = true; if (e._h && e._h.fim) e._h.fim(); }
  });

  function cmd(c) { return invoke('nativo_cmd', { c: c }); }
  // erros do player vão para o diário do programa (5 toques no número da versão mostram)
  function diario(m) { try { invoke('rg_log', { msg: '[player] ' + String(m).slice(0, 600) }); } catch (e) {} }
  self.addEventListener('error', function (e) { diario('erro: ' + (e.message || e)); });
  self.addEventListener('unhandledrejection', function (e) { diario('erro: ' + (e.reason && (e.reason.message || e.reason))); });
  ['error', 'warn'].forEach(function (k) { var o = console[k]; console[k] = function () { try { diario(k + ': ' + Array.prototype.map.call(arguments, function (a) { return a && a.message || String(a); }).join(' ')); } catch (e) {} return o.apply(console, arguments); }; });
  self.addEventListener('message', function (e) { var d = e.data; if (d && d.type === 'load') diario('tocar ' + decodeURIComponent(String(d.url || '').split('/').pop()) + (d.sub ? ' faixa ' + d.sub : '')); });

  // ── teclas de mídia (PC) e controles na notificação (Android) ──
  // o gadget manda 'mediainfo' (título, jogo) e 'pause'/'resume'; aqui isso vira o painel de mídia do sistema.
  // Os botões do sistema voltam como 'ms-action' para o gadget, igual ao Media Session do navegador.
  var midia = { title: '', artist: '', album: '', playing: false };
  function midiaManda() {
    try { self.parent.rgMidiaEstado = { title: midia.title, artist: midia.artist, album: midia.album, playing: midia.playing }; } catch (e) {}
    invoke('midia_info', { title: midia.title || 'Chiptune Player', artist: midia.artist || '', album: midia.album || '', playing: midia.playing }).catch(function () {});
  }
  function acao(a) {
    a = String(a || '');
    if (a === 'toggle') a = midia.playing ? 'pause' : 'play';
    var m = /^seek:(\d+)$/.exec(a);   // barra de tempo da notificação do Android (arrastada)
    try { self.parent.postMessage(m ? { type: 'ms-action', action: 'seek', ms: +m[1] } : { type: 'ms-action', action: a }, '*'); } catch (e) {}
  }
  try { self.parent.rgMidiaAcao = acao; } catch (e) {}
  // posição e duração para a notificação do Android (barra de tempo e o fundo animado do Android 13+)
  try { self.parent.rgMidiaPos = function () { var u = self.rgUltPos, e = N.ativo; if (u && u.dur > 0 && isFinite(u.dur)) return u; return e && e._dur > 0 ? { pos: Math.round(e.posMs()), dur: Math.round(e._dur) } : null; }; } catch (e) {}
  listen('rg-midia', function (ev) { acao(String(ev.payload || '')); });
  self.addEventListener('message', function (e) {
    var d = e.data; if (!d || !d.type) return;
    if (d.type === 'mediainfo') { midia.title = d.title || ''; midia.artist = d.artist || ''; midia.album = d.album || ''; midia.playing = true; midiaManda(); }
    else if (d.type === 'pause' || d.type === 'stop') { midia.playing = false; midiaManda(); }
    else if (d.type === 'resume' || d.type === 'load') { midia.playing = true; midiaManda(); }
    else if (d.type === 'ms-state') { midia.playing = d.state === 'playing'; midiaManda(); }
  });
  N.volume = function (v) { N.vol = v; cmd({ op: 'volume', level: v }).catch(function () {}); };
  // velocidade e tom: o motor nativo faz o mesmo WSOLA + reamostragem do rg-worklet.js (src-tauri/src/tempo.rs)
  N.vel = 1;
  N.tempo = function (speed, semis) { N.vel = +speed || 1; N.tempoArgs = { speed: N.vel, semis: +semis || 0 }; cmd({ op: 'tempo', speed: N.vel, semis: +semis || 0 }).catch(function () {}); };
  N.setEq = function (on, pre, bands) { N.eq = { on: on, pre: pre, bands: bands }; cmd({ op: 'eq', on: !!on, pre: +pre || 0, bands: bands || [] }).catch(function () {}); };

  // o motor nativo com a mesma cara dos motores do rg-player.js (só que kind 'native': ele mesmo toca)
  // h: {pos(), fim(), mdxNomePdx(u8), baixarPdx(url, nome), psgPorUltimo(groups)}
  N.engine = function (ext, h) {
    var info = null, base = null, dados = null, ext0 = String(ext).toLowerCase(), psf = familiaPsf.test(ext0), tags = {};
    // XGM (SGDK): o leitor (rg-xgm.js) refaz o driver e entrega um VGM, que é o que o motor nativo recebe; uma música por vez
    var raro = /^(p40|p41|p50|p61|pm10|pm18|emod|abk|fnk|liq|mgt|coco|arch|musx|ac1d|di|eu|fcm|fuzz|fuz|gv|hrt|kris|krs|ksm|np1|np2|np3|nru|ntp|p10|p18a|p20|p40a|p40b|p41a|p4x|p50a|p5x|p60|p60a|p61a|p6x|pha|pm10c|pm18a|pm20|pm40|pmz|polk|pp10|pp20|pp21|pp30|ppk|pr1|pr2|pru1|pru2|prun|prun1|prun2|pwr|pyg|pygmy|skyt|snt|star|stpk|stim|tdd|titanics|tp1|tp2|tp3|unic2|wn|xann|zen|crb|mdat|tfx|tfmx|tfmxpro|tfhd|hip|hipc|hip7|s7g|sog|soc|mcmd|aam|adsc|amc|aon|aon4|aon8|aps|ash|ast|avp|bd|bds|bfc|bp|bp2|bp3|bsi|bss|bye|cin|core|dl|dl_deli|dln|dlm1|dlm2|dm|dm1|dm2|dmu|dmu2|dns|dp|dsc|dsr|dss|dum|dw|dwold|dz|dzp|ea|ems|emsv6|fc3|fc4|fred|fw|glue|gm|gray|hd|hot|is|is10|is20|jam|jb|jc|jcb|jcbo|jd|jmf|jo|jpn|jpnd|jt|kh|kim|lme|ma|max|mc|mco|mcr|mcmd_org|mg|mii|mk2|mkii|mkiio|ml|mm4|mm8|mmdc|mok|mon|mon_old|mso|mth|mug|mug2|mw|osp|pap|powt|psa|pt|pvp|qc|qpa|rh|rho|riff|rjp|rk|rkb|s-c|sa|sas|sb|scn|scr|scumm|sct|sd2|sdr|sg|sid1|sid2|sj|sjs|sm|sm1|sm2|sm3|smn|smpro|smus|snk|snx|sonic|spl|ss|st|sun|syn|synmod|thm|tiny|tme|tmk|tpu|trc|tro|tron|tronic|vss|wb|zm|sndmon|opi|ovi|ozi|eup|sgc|prt|sc68|hst|4v|4q|mfp|md|dat|ps|tf|tw|two|one|ex|sc)$/.test(ext0) && !/^(p40|p41|p50|p61|pm10|pm18|emod|abk|fnk|liq|mgt|coco|arch|musx|ac1d|di|eu|fcm|fuzz|fuz|gv|hrt|kris|krs|ksm|np1|np2|np3|nru|ntp|p10|p18a|p20|p40a|p40b|p41a|p4x|p50a|p5x|p60|p60a|p61a|p6x|pha|pm10c|pm18a|pm20|pm40|pmz|polk|pp10|pp20|pp21|pp30|ppk|pr1|pr2|pru1|pru2|prun|prun1|prun2|pwr|pyg|pygmy|skyt|snt|star|stpk|stim|tdd|titanics|tp1|tp2|tp3|unic2|wn|xann|zen|crb)$/.test(ext0);   // vários arquivos: h.comAcompanhantes
    var xg = /^(xg(m|c|z|2|m2)|asc|as0|ayc|ftc|gtr|psc|pt1|pt2|sqt|stc|st1|st3|ts|tfc|tfd|tf0|cop)$/.test(ext0), ext1 = xg ? 'vgm' : ext0, xgo = null, xgT = 0;
    // S98 e DRO: o motor não diz a duração; sai da soma das esperas
    function duracao(r, b) { var d = r.durInfo || {}; return r.cls === 'vgm' && !(d.totalMs > 0) && b && h.duracaoLog && h.duracaoLog(b) || d; }
    function xgVgm(data, sub) { return (xgo ? Promise.resolve(xgo) : h.xgm(data, ext0)).then(function (o) { xgo = o; xgT = Math.max(0, Math.min(sub || 0, o.n - 1)); return o.vgm(xgT); }); }
    function subN(sub) { return xg ? 0 : Math.max(0, sub || 0); }
    var eng = {
      kind: 'native', cls: '', _h: h, _pos: 0, _at: 0, _dur: 0, _fim: false, _pausado: false,
      // normalização de volume (análise prévia): manda os arquivos ao motor e mede sem tocar; o load vem depois
      medir: function (data, path, url, sub, maxMs) {
        if (raro) return h.comAcompanhantes(data, String(path || 'musica'), url, function (b) {
          return invoke('nativo_dados', b, { headers: { 'rg-slot': 'musica' } }).then(function (id) {
            return invoke('nativo_medir', { ext: ext1, nome: String(path || ''), sub: subN(sub), ms: maxMs || 45000, teto: N.pc ? 250 : 1500, id: id });
          }).then(function (x) { eng._bloco = b; return x; });
        });
        return (xg ? xgVgm(data, sub) : eng._prepara(data, url)).then(function (d) {
          return invoke('nativo_dados', d, { headers: { 'rg-slot': 'musica' } });
        }).then(function (id) {
          // no máximo um instante de espera: o que faltar (SID, DS, N64...) é medido depois, com a música já tocando
          return invoke('nativo_medir', { ext: ext1, nome: String(path || ''), sub: subN(sub), ms: maxMs || 45000, teto: N.pc ? 250 : 1500, id: id });
        });
      },
      // o resto da medida, num processo à parte (programa de PC)
      medirResto: function (path, sub, maxMs) { return invoke('nativo_volume', { ext: ext1, nome: String(path || ''), sub: subN(sub), ms: maxMs || 120000 }); },
      // os bytes que o motor recebe: a música (PSF e família: todos os arquivos num bloco só) e o .pdx do MDX
      _prepara: function (data, url) {
        var pdxP = Promise.resolve(null);
        if (ext0 === 'mdx' && h.mdxNomePdx) {
          var pn = h.mdxNomePdx(data);
          pdxP = h.baixarPdx(url, pn).then(function (b) { return b ? invoke('nativo_dados', b, { headers: { 'rg-slot': 'pdx', 'rg-nome': encodeURIComponent(pn.split('/').pop()) } }) : null; });
        }
        if (psf) pdxP = h.psfCadeia(data, url).then(function (l) {
          tags = h.psfTags(data) || {};
          var tot = 0; l.forEach(function (b) { tot += 4 + b.length; });
          var out = new Uint8Array(tot), dv = new DataView(out.buffer), o = 0;
          l.forEach(function (b) { dv.setUint32(o, b.length, true); out.set(b, o + 4); o += 4 + b.length; });
          return out;
        });
        return pdxP.then(function (x) { return x instanceof Uint8Array ? x : data; });
      },
      load: function (data, path, url, sub) {
        N.ativo = eng; dados = data;
        var pdxP = Promise.resolve(null);
        if (xg) pdxP = xgVgm(data, sub).then(function (v) { data = dados = v; });
        if (ext0 === 'mdx' && h.mdxNomePdx) {
          var pn = h.mdxNomePdx(data);
          pdxP = h.baixarPdx(url, pn).then(function (b) { return b ? invoke('nativo_dados', b, { headers: { 'rg-slot': 'pdx', 'rg-nome': encodeURIComponent(pn.split('/').pop()) } }) : null; });
        }
        // PSF e família: o motor recebe todos os arquivos (_lib primeiro) num bloco só: [tamanho][arquivo]...
        if (psf) pdxP = h.psfCadeia(data, url).then(function (l) {
          tags = h.psfTags(data) || {};
          var tot = 0; l.forEach(function (b) { tot += 4 + b.length; });
          var out = new Uint8Array(tot), dv = new DataView(out.buffer), o = 0;
          l.forEach(function (b) { dv.setUint32(o, b.length, true); out.set(b, o + 4); o += 4 + b.length; });
          data = out;
        });
        function abre(b) {
          return invoke('nativo_dados', b, { headers: { 'rg-slot': 'musica' } }).then(function (id) {
            return invoke('nativo_abrir', { ext: ext1, nome: String(path || ''), sub: subN(sub), voltas: 1, id: id });
          });
        }
        return pdxP.then(function () {
          return raro ? h.comAcompanhantes(eng._bloco || data, String(path || 'musica'), url, abre) : abre(data);
        }).then(function (r) {
          info = r; base = duracao(r, data); eng.cls = r.cls; eng._nome = path;
          eng._pos = 0; eng._at = performance.now(); eng._fim = false; eng._pausado = false;
          cmd({ op: 'volume', level: N.vol });
          if (N.eq) cmd({ op: 'eq', on: !!N.eq.on, pre: +N.eq.pre || 0, bands: N.eq.bands || [] });
          if (N.tempoArgs) cmd({ op: 'tempo', speed: N.tempoArgs.speed, semis: N.tempoArgs.semis });
        });
      },
      posMs: function () {
        if (eng._pausado || eng._fim || !eng._at) return eng._pos;
        var p = eng._pos + (performance.now() - eng._at) * (N.vel || 1);
        return eng._dur > 0 ? Math.min(p, eng._dur) : p;
      },
      // a mesma conta do player web, a partir do que o motor informou com 1 volta
      durInfo: function (loops) {
        var b = base || {}, v = Math.max(1, loops || 1);
        if (psf) {   // a duração e o fade vêm das etiquetas do PSF (como no player do site)
          var dm = h.parseTime(tags.length || '') || h.DEFAULT_LEN_MS, fm = tags.fade !== undefined ? h.parseTime(tags.fade) : h.FADE_MS;
          return { durMs: dm, own: true, report: dm + fm, fadeMs: fm };
        }
        if (eng.cls === 'vgm' && b.totalMs != null) {
          var d = b.hasLoop ? b.introMs + b.loopMs * v : b.totalMs;
          return { durMs: d, own: !!b.hasLoop, report: d + (b.hasLoop ? 5000 : 0), hasLoop: !!b.hasLoop, introMs: b.introMs, loopMs: b.loopMs, totalMs: b.totalMs };
        }
        if (eng.cls === 'fur') {   // Furnace: tamanho total e onde o loop começa (como o player do site)
          var tot = b.totalMs || 0, ls = b.loopStartMs || 0;
          if (!(tot > 0)) return { durMs: h.DEFAULT_LEN_MS, own: true, report: h.DEFAULT_LEN_MS + h.FADE_MS };
          if (!b.hasLoop) return { durMs: tot, own: true, report: tot + h.FADE_MS };
          var df = ls + (tot - ls) * v;
          return { durMs: df, own: true, report: df + h.FADE_MS, hasLoop: true, introMs: ls, loopMs: tot - ls, totalMs: tot };
        }
        if (eng.cls === 'rgx') {   // formatos extras (AdLib, AY/YM, SNDH, PMD, HVL, PxTone, Organya, klystrack)
          var dr = b.durMs || 0;
          if (!(dr > 0)) return { durMs: h.DEFAULT_LEN_MS, own: true, report: h.DEFAULT_LEN_MS + h.FADE_MS };
          if (!b.hasLoop) return { durMs: dr, own: true, report: dr };
          var dl = (b.introMs || 0) + (b.loopMs || 0) * v;
          return { durMs: dl, own: true, report: dl + h.FADE_MS, hasLoop: true, introMs: b.introMs || 0, loopMs: b.loopMs || 0, totalMs: dr };
        }
        if (eng.cls === 'sap') {   // ASAP: duração da faixa e se ela repete (como o player do site)
          var ds = b.durMs || 0;
          if (!(ds > 0)) return { durMs: h.DEFAULT_LEN_MS, own: true, report: h.DEFAULT_LEN_MS + h.FADE_MS };
          var dd = b.hasLoop ? ds * v : ds;
          return { durMs: dd, own: true, report: dd + (b.hasLoop ? h.FADE_MS : 0), hasLoop: !!b.hasLoop };
        }
        if (eng.cls === 'xmp') { var dx = (b.durMs || 0) * v; return { durMs: dx, own: false, report: dx }; }
        return { durMs: b.durMs || 0, own: false, report: b.report || 0 };
      },
      // a duração que o rg-player.js escolheu (loops medidos, subfaixas, fade)
      setDur: function (durMs, own, report, fadeMs, loops) {
        eng._dur = report || 0;
        cmd({ op: 'loops', count: loops || 1 });
        cmd({ op: 'dur', durMs: durMs || 0, own: !!own, report: report || 0, fadeMs: fadeMs || 5000 });
      },
      setIndefinite: function () {},
      seek: function (ms) { eng._pos = Math.max(0, ms || 0); eng._at = performance.now(); eng._fim = false; cmd({ op: 'seek', ms: eng._pos }); },
      seeking: function () { return false; },
      scopeInfo: function () {
        if (!/^(vgm|gme|xmp|sid|fur)$/.test(eng.cls) || !dados) return null;
        return { cls: eng.cls, data: dados, nome: String(eng._nome || '').split('/').pop(), sub: eng.cls === 'gme' || eng.cls === 'sid' || eng.cls === 'fur' ? (info ? info.subtune : 0) : 0, loops: 1 };
      },
      voices: function () {
        var v = (info && info.voices) || { names: [], mask: [], groups: [] };
        var gs = v.groups || [];
        if (/^(usf|v2m)$/.test(eng.cls)) { var us = eng._us || 0; gs = gs.map(function (x) { return { name: x.name, voices: x.voices.filter(function (z) { return us >>> z.idx & 1; }) }; }); }
        return { names: v.names || [], mask: v.mask || [], chips: v.chips || [], groups: h.psgPorUltimo ? h.psgPorUltimo(gs) : gs };
      },
      setVoiceMask: function (m) {
        if (info && info.voices) info.voices.mask = m.slice();
        cmd({ op: 'mask', mask: m.map(function (x) { return !!x; }) });
      },
      // volume de cada canal (1 = normal)
      setVoiceGain: function (g) { eng._ganho = g.slice(); cmd({ op: 'gain', gain: eng._ganho }); },
      // USF e V2M: as vozes só são conhecidas quando tocam; avisa quando aparece uma nova
      vozesNovas: function () {
        if (!/^(usf|v2m)$/.test(eng.cls) || eng._usP) return false;
        var agora = eng._us || 0; eng._usP = true;
        cmd({ op: 'usadas' }).then(function (r) { eng._usP = false; if (r && typeof r.usadas === 'number') eng._us = r.usadas >>> 0; }, function () { eng._usP = false; });
        if (agora === (eng._usV || 0)) return false;
        eng._usV = agora; return true;
      },
      numSubtunes: function () { return xgo ? xgo.n : (info && info.numSubtunes) || 1; },
      subtune: function () { return xgo ? xgT : (info && info.subtune) || 0; },
      playSubtune: function (i) {
        if (xg) {   // outra música do mesmo .xgm: abre o VGM dela, com os mesmos canais mudos
          var m0 = info && info.voices && info.voices.mask;
          return eng.load(null, eng._nome, '', i).then(function () { if (m0) eng.setVoiceMask(m0); if (eng._ganho) eng.setVoiceGain(eng._ganho); });
        }
        eng._pos = 0; eng._at = performance.now(); eng._fim = false;
        return cmd({ op: 'sub', index: i, loops: 1 }).then(function (r) {
          if (r && r.ok) { var vm = info && info.voices && info.voices.mask; info = r; base = r.durInfo ? duracao(r, dados) : base; if (vm) info.voices.mask = vm; if (eng._ganho) eng.setVoiceGain(eng._ganho); }
        });
      },
      title: function () { return (psf ? tags.title : info && info.title) || ''; },
      durations: function () { return psf ? [eng.durInfo(1).durMs] : null; },
      pausar: function (p) {
        if (p && !eng._pausado) { eng._pos = eng.posMs(); }
        eng._pausado = !!p; eng._at = performance.now();
        cmd({ op: p ? 'pause' : 'resume' });
      },
      // quadros já tocados (na taxa sr da interface): para os osciloscópios acompanharem o som
      tocadoQuadros: function (sr) { return eng.posMs() / 1000 * sr; },
      stop: function () { if (N.ativo === eng) { N.ativo = null; cmd({ op: 'stop' }); } }
    };
    return eng;
  };

  // ── espectro e osciloscópio de cima: as amostras que estão saindo na caixa de som, analisadas aqui ──
  // (o mesmo que o AnalyserNode do WebAudio faria: janela de Blackman, FFT, suavização e dB)
  function fft(re, im) {
    var n = re.length, i, j, k, len;
    for (i = 1, j = 0; i < n; i++) { var bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { var t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (len = 2; len <= n; len <<= 1) {
      var ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (i = 0; i < n; i += len) {
        var cr = 1, ci = 0;
        for (k = 0; k < len / 2; k++) {
          var a = i + k, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          var nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
        }
      }
    }
  }
  var anal = {};
  // devolve Float32Array(n/2) em dB, como getFloatFrequencyData (suavização s)
  N.espectro = function (x, s) {
    var n = x.length, key = n, a = anal[key];
    if (!a) {
      a = anal[key] = { w: new Float32Array(n), sm: new Float32Array(n / 2), re: new Float64Array(n), im: new Float64Array(n) };
      for (var i = 0; i < n; i++) a.w[i] = 0.42 - 0.5 * Math.cos(2 * Math.PI * i / n) + 0.08 * Math.cos(4 * Math.PI * i / n);
    }
    for (var k = 0; k < n; k++) { a.re[k] = x[k] * a.w[k]; a.im[k] = 0; }
    fft(a.re, a.im);
    var out = new Float32Array(n / 2);
    for (var b = 0; b < n / 2; b++) {
      var mag = Math.sqrt(a.re[b] * a.re[b] + a.im[b] * a.im[b]) / n;
      a.sm[b] = s * a.sm[b] + (1 - s) * mag;
      out[b] = a.sm[b] > 0 ? 20 * Math.log10(a.sm[b]) : -200;
    }
    return out;
  };
  // níveis do VU meter: [RMS esq., RMS dir., pico esq., pico dir.]
  N.niveis = function () { return invoke('nativo_niveis').catch(function () { return null; }); };
  // tudo o que a tela precisa, do mesmo instante do som, num pedido só: {x: amostras, vu, n: canais (-1 = abrindo,
  // 0 = não separa), w, frac, data}. Os canais vêm do motor nativo (src-tauri/src/canais.rs)
  N.quadro = function (n, canais) {
    return invoke('nativo_quadro', { n: n, canais: !!canais }).then(function (b) {
      var f = b instanceof ArrayBuffer ? new Float32Array(b) : new Float32Array(new Uint8Array(b).buffer), na = f[0], nc = f[1], w = f[2], o = 8 + na, m = Math.max(0, nc);
      return { x: f.slice(8, o), vu: [f[3], f[4], f[5], f[6]], n: nc, w: w, frac: f.slice(o, o + m), data: f.slice(o + m, o + m + m * w) };
    });
  };
  N.amostras = function (n) {
    return invoke('nativo_amostras', { n: n }).then(function (b) { return new Float32Array(b instanceof ArrayBuffer ? b : new Uint8Array(b).buffer); });
  };
})();
