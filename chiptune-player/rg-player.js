/*
 * Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório.
 * GPL 3 license with additional attribution terms (section 7): see ADDITIONAL-TERMS.md in the repository.
 */
/* =====================================================================
 * Registro Gamer — Player único de chiptunes
 *
 * Roda dentro do iframe do gadget (player.html). Uma única página e um
 * único AudioContext para todos os formatos:
 *   • Motor do Registro Gamer (rg-motor.wasm): VGM/VGZ/GYM, SPC, NSF/NSFE, GBS, AY, HES, MOD/S3M/XM/IT,
 *     SID e MUS (C64), MDX (Sharp X68000), V2M (Farbrausch) e MIDI — fontes em tools/rg-motor/,
 *     créditos das bibliotecas de emulação em LICENCAS.txt
 *   • Players de Juergen Wothke: PSF (PS1), GSF (GBA), USF (N64), 2SF (DS), KSS (MSX)
 *   • ASAP: SAP (Atari 8-bit)
 *   • Áudio gravado (MP3, WAV, OGG, FLAC, M4A/AAC, OPUS, WEBM...): decodificador do próprio navegador;
 *     o que ele não abre (WMA, APE, WavPack, Musepack, ALAC, TTA, TAK, AC-3, DTS, DSD...) vai para o
 *     rg-audiodec.wasm (FFmpeg mínimo, só baixado quando um arquivo desses é aberto)
 *
 * O áudio dos motores próprios passa por um buffer de ~1 s (AudioWorklet):
 * se a página engasgar por um instante, o som continua saindo do buffer.
 * O ritmo de renderização é ditado pelo próprio áudio (não por timers),
 * então continua funcionando com a aba em segundo plano / tela apagada.
 *
 * Protocolo (gadget → player):
 *   load {url, loops, sub}   pause   resume   seek {ms}   volume {level}
 *   voicemask {mask}   voicegain {gain: volume de cada canal, 1 = normal}   voicemasks {list:[{at,mask}]}   subtune {index}   loops {count}   stop
 *   mediainfo {title, artist, album}   ms-state {state}   scopes {on}   notes {on}   spec {on}
 *   eq {on, pre, bands: [[Hz, dB, Q], ...]}   (equalizador)
 * Respostas (player → gadget):
 *   ready   loaded {...}   position {posMs, durMs}   visdata {osc, fft}
 *   scopeinfo {n, names}   scopedata {n, w, data}   (osciloscópio de cada canal, ver rg-scope-worker.js)
 *   notedata {n, h0, k, now, hopMs, nt, pf, ns, lv}   (notas de cada canal, para o piano em pé: ver notas abaixo)
 *   visdata também leva keys (as 88 teclas, para as notas do som misturado) e spec com spec {on}
 *   ended   error {msg}   ms-action {action}
 * ===================================================================== */
(function () {
  'use strict';

  var BASE = location.href.split('?')[0].replace(/[^\/]*$/, '');
  self.RG_PLAYER_BASE = BASE;
  window.WASM_SEARCH_PATH = BASE;

  // O player de MIDI tenta abrir dispositivos MIDI do computador; não é necessário aqui
  try {
    var noMidi = function () {
      var empty = { size: 0, forEach: function () {}, get: function () {}, has: function () { return false; },
                    keys: function () { return [][Symbol.iterator](); }, values: function () { return [][Symbol.iterator](); },
                    entries: function () { return [][Symbol.iterator](); } };
      return Promise.resolve({ inputs: empty, outputs: empty, onstatechange: null, sysexEnabled: false });
    };
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: noMidi, configurable: true, writable: true });
  } catch (e) {}

  var SR = 44100;
  var CHUNK = 4096;                 // quadros por bloco renderizado
  var AHEAD = Math.round(SR * 1.0); // manter ~1 s pronto no buffer
  var FADE_MS = 5000;
  var SILENCE_END_MS = 4000;        // silêncio contínuo (depois de já ter tocado) que encerra a faixa
  var NOSOUND_END_MS = 15000;       // faixa que nunca soou
  var DEFAULT_LEN_MS = 180000;      // duração padrão quando o arquivo não informa

  var EXT_CHIP = /\.(asc|as0|ayc|ftc|gtr|psc|pt1|pt2|sqt|stc|st1|st3|ts|tfc|tfd|tf0|cop|vt2|stp2|st11|st13|zxs|s98|dro|vgm|vgz|gym|xgm|xgc|xgz|xg2|xgm2|msdk|spc|nsf|nsfe|gbs|ay|hes|mod|s3m|xm|it|mptm|sid|mus|mid|midi|smf|mdx|v2m)$/i;
  var EXT_WOTHKE = {
    psx: /\.(psf|minipsf)$/i,
    gsf: /\.(gsf|minigsf)$/i,
    n64: /\.(usf|miniusf)$/i,
    ds:  /\.(2sf|mini2sf)$/i,
    nez: /\.kss$/i
  };
  var EXT_SAP = /\.sap$/i;
  var EXT_SNSF = /\.(snsf|minisnsf)$/i;
  var EXT_SSF = /\.(ssf|minissf)$/i;   // Sega Saturn (rg-ssf: Highly Theoretical)
  var EXT_DSF = /\.(dsf|minidsf)$/i;   // Dreamcast (o mesmo rg-ssf); o .dsf que não começa com PSF é áudio DSD (vai para o tocador de áudio)
  var EXT_QSF = /\.(qsf|miniqsf)$/i;   // Capcom QSound (rg-qsf: Highly Quixotic)
  var EXT_NCSF = /\.(ncsf|minincsf)$/i; // Nintendo DS, Nitro Composer (rg-ncsf: SSEQPlayer do in_xsf)
  var EXT_PSF2 = /\.(psf2|minipsf2)$/i; // PlayStation 2 (rg-psf2: Highly Experimental, o mesmo motor do programa)
  // projetos de tracker que o Furnace abre (Furnace, DefleMask, FamiTracker/0CC/Dn-FamiTracker, TFM Music Maker, Future Composer)
  var EXT_FUR = /\.(fur|dmf|ftm|0cc|dnm|eft|tfm|tfe|vge|btm|fc|fc13|fc14|smod)$/i;
  var EXT_AHX = /\.(ahx|thx)$/i;
  // OpenMPT: só o libopenmpt toca certo (tempo moderno, swing...); e os outros módulos que só ele abre (MED, MTM, 669, OKT...)
  var EXT_OMPT = /\.(mptm|med|mmd0|mmd1|mmd2|mmd3|mtm|669|okt|okta|stm|stx|stp|ult|far|dbm|digi|psm|amf|ams|dsm|gdm|mdl|ptm|umx|mt2|ice|st26|wow|j2b|plm|mo3|c67|sfx|mms|m15|nst|667|dsym|fmt|gtk|gt2|symmod|fst|itp|pt36|sfx2|stk|oxm|mdz|mdr|s3z|xmz|itz|mptmz|uax|cba|etx|gmc|puma|tcb|unic|rtm|as3m)$/i;
  // formatos raros (tools/formatos/listas.py): rg-raros.wasm (nuade e TFMX do Amiga, libxmp) e rg-zx.wasm (trackers do ZX
  // Spectrum e do Sam Coupé, que viram VGM). No Amiga o tipo costuma vir na frente do nome: mdat.turrican
  var EXT_RAROS = /\.(xmf|p40|p41|p50|p61|pm10|pm18|emod|abk|fnk|liq|mgt|coco|arch|musx|ac1d|di|eu|fcm|fuzz|fuz|gv|hrt|kris|krs|ksm|np1|np2|np3|nru|ntp|p10|p18a|p20|p40a|p40b|p41a|p4x|p50a|p5x|p60|p60a|p61a|p6x|pha|pm10c|pm18a|pm20|pm40|pmz|polk|pp10|pp20|pp21|pp30|ppk|pr1|pr2|pru1|pru2|prun|prun1|prun2|pwr|pyg|pygmy|skyt|snt|star|stpk|stim|tdd|titanics|tp1|tp2|tp3|unic2|wn|xann|zen|crb|fuchs|mdat|tfx|tfmx|tfmxpro|tfhd|hip|hipc|hip7|s7g|sog|soc|mcmd|aam|adsc|amc|aon|aon4|aon8|aps|ash|ast|avp|bd|bds|bfc|bp|bp2|bp3|bsi|bss|bye|cin|core|dl|dl_deli|dln|dlm1|dlm2|dm|dm1|dm2|dmu|dmu2|dns|dp|dsc|dsr|dss|dum|dw|dwold|dz|dzp|ea|ems|emsv6|fc3|fc4|fred|fw|glue|gm|gray|hd|hot|is|is10|is20|jam|jb|jc|jcb|jcbo|jd|jmf|jo|jpn|jpnd|jt|kh|kim|lme|ma|max|mc|mco|mcr|mcmd_org|mg|mii|mk2|mkii|mkiio|ml|mm4|mm8|mmdc|mok|mon|mon_old|mso|mth|mug|mug2|mw|osp|pap|powt|psa|pt|pvp|qc|qpa|rh|rho|riff|rjp|rk|rkb|s-c|sa|sas|sb|scn|scr|scumm|sct|sd2|sdr|sg|sid1|sid2|sj|sjs|sm|sm1|sm2|sm3|smn|smpro|smus|snk|snx|sonic|spl|ss|st|sun|syn|synmod|thm|tiny|tme|tmk|tpu|trc|tro|tron|tronic|vss|wb|zm|sndmon|opi|ovi|ozi|eup|sgc|prt|sc68|hst|4v|4q|mfp|pac|ssmith|mtp|ntg|xrns|amad|fxm|skm|madk|bbsong|uni|md|dat|ps|tf|tw|two|one|ex|sc)$/i;
  // Arkos Tracker (rg-arkos), Psycle (rg-psycle), Delitracker Custom do Amiga (rg-uade); e o áudio dos consoles mais novos (rg-vgmstream)
  var EXT_MAIS = /\.(snd|aks|psy|cus|cust|ymst|uds|lion|arp|jpo|jpold|fp|dh|pn|sjs|doda|cm|qts|hn|mtp2|dmu3|bsf|sho|smufi|tss|tsd|vt|kdm|buz|buz2|jxs|bmx|bmw|mxtx|axs|brt|t0ast|pmd|ixs|sn|sn2|mix|sks|128|chp|wyz|ned|mgb|omf|mxm|cym|strc|fls|fmf|ftf|d01|sig|lem|cal|vib|edl|mgs|mbm|mpk|opx)$/i, MOTOR_MAIS = { aks: 'arkos', psy: 'psycle', cus: 'uade', cust: 'uade' };
  // formatos do Amiga que o rg-uade toca com o tocador de cada um; os que o rg-mais (bbmp) toca; os que viram outro formato antes
  // de tocar, com os canais separados: pelo Arkos Tracker 3 (rg-at3) e pelo rg-mais
  'ymst uds lion arp jpo jpold fp dh pn sjs doda cm qts hn mtp2 dmu3'.split(' ').forEach(function (x) { MOTOR_MAIS[x] = 'uade'; });
  'snd bsf sho smufi tss tsd vt kdm buz buz2 jxs bmx bmw mxtx axs brt t0ast pmd ixs sn sn2 mix'.split(' ').forEach(function (x) { MOTOR_MAIS[x] = 'mais'; });
  'sks 128 chp wyz'.split(' ').forEach(function (x) { MOTOR_MAIS[x] = 'at3'; });
  'ned mgb omf mxm cym strc fls fmf ftf d01 sig lem cal vib edl mgs mbm mpk opx'.split(' ').forEach(function (x) { MOTOR_MAIS[x] = 'conv'; });
  // o mesmo formato com outro nome (assim o Modland chama)
  var APELIDO = { psid: 'sid', rsid: 'sid', emul: 'ay' };
  var EXT_VGMS = /\.(11k|2dx|2dx9|3do|9tav|a3c|aa3|aaf|aax|acb|acm|acx|adc|adm|adm2|adp|adpcm|adpcmx|ads|adw|adx|afc|afs2|agsc|ahv|aix|akb|amb|amx|as4|asbin|asd|asr|at3|at9|at9psv|atsl|atsl3|atsl4|atslx|atx|aud|audiopkg|aus|awa|awc|awd|awx|b1s|baa|baf|bao|baka|bcstm|bcwav|bcv|bdm|bfstm|bfwav|bg00|bgm|bgw|bigrp|bik|bika|binka|bkr|blk|bnm|bns|bnsf|brstm|brstmspm|brwav|brwsd|bsnd|btsnd|bvg|bwav|cads|ckb|ckd|cnk|cpk|csb|csmp|cvs|cwav|cwv|cxk|cxs|dcs|ddsp|de2|dmsg|dsp|dspw|dtk|dty|eas|emff|enm|eno|esf|ezw|flx|fsb|fwav|fwse|g1l|gbts|gca|gcub|gcw|ged|genh|gtd|gwb|gwm|h4m|hab|hbd|hca|his|hps|hsf|hvqm|hvg|hwx|hx2|hx3|hxc|hxd|hxg|hxx|hwas|hwb|hwd|iab|iadp|iap|idmsf|idsp|idvi|idwav|idxma|ikm|ilf|ilv|imc|is14|isb|isws|ivaud|ivag|ivb|ivs|ixa|k2sb|ka1a|kces|kcey|km9|kmx|kovs|kno|kns|koe|kraw|ktac|ktsl2asbin|ktss|kvs|kwa|laac|ladpcm|laif|laiff|laifc|lac3|lasf|lbin|ldat|ldt|lep|lflac|lmp2|lmp3|lmp4|lmpc|logg|lopus|lpcm|lps|lrmh|lsf|lstm|lwav|lwd|lwma|mc3|mca|mcadpcm|mdsp|mib|mio|mogg|mpdsp|mpds|msb|msd|msenc|msf|mss|msv|msvp|msx|mta2|mtaf|mtt|mups|musc|mwa|mwv|naac|ndp|nlsd|nps|nsa|nsopus|nub|nub2|nusnub|nus3audio|nus3bank|nwa|nwav|nxa|nxms|nxse|nxopus|ogg_|ogs|oma|omu|oor|opu|opusnsw|opusnx|opusx|pona|ps3|ps3audio|pwb|qwv|rpgmvo|rsd|rsf|rsnd|rsoundast|rsoundsnd|rsp|rstm|rvw|rvws|rwar|rwav|rws|rwsd|rwx|sab|sad|saf|sbk|sbv|scd|se3|sfa|sfl|sgd|shaa|shsa|skx|smh|sn0|snds|sngw|snr|sns|snu|snz|sod|soundstream|spk|spsd|spsis14|spsis22|spw|sre|srsa|ss2|ssm|ssp|sspr|sss|ste|ster|strm|sts_cp3|svag|svg|swag|swar|swav|swd|switch_audio|sxd|sxd2|sxd3|szd|szd1|szd3|tgq|tgv|thp|tsdse3|tsdse4|txtp|ue4opus|ueopus|ueba|ulw|um3|usm|utk|va3|vab|vag|vai|vam|vas|vbk|vbx|vgi|vgs|vgv|vm4|vms|vsf|vsv|waa|wad|waf|wavc|wavebatch|wavm|wavx|wb2|wbd|wbk|wem|wiive|wp2|wsd|wua|wv2|wv6|wxv|x360audio|xa|xa2|xa30|xai|xag|xau|xav|xma|xma2|xsh|xsf|xsnd|xsew|xss|xvag|xwav|xwb|xopus|xwc|xwm|xwma|xws|xwv|ydsp|ymf|zic|zsd|zsm|zwv|vgmstream)$/i;
  // extensões de outros formatos que também são áudio de console: se o motor de costume não abrir, tenta o vgmstream
  var TAMBEM_VGMS = /^(abk|ahx|aifc?|ams|asf|ast|awb|caf|dbm|gsf|hd|imf|mad|med|mon|mus|musx|nst|ogg|oga|rac|rad|raw|sap|sfx|sm[1-3]|sng|spc|stm|stx|wave?|wb|wma|xms|xmf|sb|dsp|ads|opus)$/;
  var EXT_ZX = /\.(asc|as0|ayc|ftc|gtr|psc|pt1|pt2|sqt|stc|st1|st3|ts|tfc|tfd|tf0|cop|vt2|stp2|st11|st13|zxs)$/i;
  var PRE_AMIGA = /^(cust|cus|uds|lion|arp|jpo|jpold|fp|dh|pn|doda|cm|qts|mtp2|dmu3|mdat|tfx|tfmx|tfmxpro|tfhd|hip|hipc|hip7|s7g|sog|soc|mcmd|aam|adsc|amc|aon|aon4|aon8|aps|ash|ast|avp|bd|bds|bfc|bp|bp2|bp3|bsi|bss|bye|cin|core|dl|dl_deli|dln|dlm1|dlm2|dm|dm1|dm2|dmu|dmu2|dns|dp|dsc|dsr|dss|dum|dw|dwold|dz|dzp|ea|ems|emsv6|fc3|fc4|fred|fw|glue|gm|gray|hd|hot|is|is10|is20|jam|jb|jc|jcb|jcbo|jd|jmf|jo|jpn|jpnd|jt|kh|kim|lme|ma|max|mc|mco|mcr|mcmd_org|mg|mii|mk2|mkii|mkiio|ml|mm4|mm8|mmdc|mok|mon|mon_old|mso|mth|mug|mug2|mw|osp|pap|powt|psa|pt|pvp|qc|qpa|rh|rho|riff|rjp|rk|rkb|s-c|sa|sas|sb|scn|scr|scumm|sct|sd2|sdr|sg|sid1|sid2|sj|sjs|sm|sm1|sm2|sm3|smn|smpro|smus|snk|snx|sonic|spl|ss|st|sun|syn|synmod|thm|tiny|tme|tmk|tpu|trc|tro|tron|tronic|vss|wb|zm|sndmon|opi|ovi|ozi|eup|sgc|prt|sc68|hst|4v|4q|mfp|p40|p41|p50|p61|pm10|pm18|emod|abk|fnk|liq|mgt|coco|arch|musx|ac1d|di|eu|fcm|fuzz|fuz|gv|hrt|kris|krs|ksm|np1|np2|np3|nru|ntp|p10|p18a|p20|p40a|p40b|p41a|p4x|p50a|p5x|p60|p60a|p61a|p6x|pha|pm10c|pm18a|pm20|pm40|pmz|polk|pp10|pp20|pp21|pp30|ppk|pr1|pr2|pru1|pru2|prun|prun1|prun2|pwr|pyg|pygmy|skyt|snt|star|stpk|stim|tdd|titanics|tp1|tp2|tp3|unic2|wn|xann|zen|crb|md|dat|ps|tf|tw|two|one|ex|sc|gmc|puma|unic|mod|med|okt|okta|ahx|thx|hvl|fc|fc13|fc14|smod|digi|sfx|mmd0|mmd1|mmd2|mmd3|dbm)\./i;
  // motor rgx (rg-extra.wasm): AdLib (AdPlug), Atari ST (YM, SNDH), AY (PT3, VTX, PSG), PC-98 (PMD), HivelyTracker, PxTone, Organya, klystrack
  var EXT_RGX = /\.(mmf|pv|com|sv|prg|hsc|sng|imf|wlf|adlib|a2m|a2t|amd|xms|bam|cmf|adl|d00|dfm|hsp|ksm|mad|mdy|ims|mdi|sci|laa|mkj|cff|dmo|dtm|mtk|mtr|rad|rac|raw|sat|sa2|xad|bmf|lds|plx|rol|xmi|xsm|pis|msc|rix|mkf|jbm|got|sop|hsq|sqx|sdb|agd|ha2|wm|fmk|ym|sndh|pt3|vtx|psg|m|m2|mz|hvl|ptcop|pttune|org|kt|wsr|spu)$/i;
  var EXT_BYTEBEAT = /\.bytebeat$/i;   // fórmula de bytebeat (texto) — avaliada numa página isolada
  var EXT_MOD_FALLBACK = /\.(mod|s3m|xm|it)$/i; // se o libxmp não abrir, tenta o libopenmpt
  // Áudio gravado: quem decodifica é o próprio navegador (nada a mais para baixar). O que cada navegador
  // abre varia: AIFF e CAF, por exemplo, só no Safari; se não abrir, avisa "formato não suportado".
  var EXT_AUDIO = /\.(mp3|mp2|mpga|wav|wave|bwf|ogg|oga|opus|flac|m4a|m4b|mp4|aac|adts|webm|weba|aif|aiff|aifc|caf|3gp|3ga|wma|asf|ape|wv|mpc|mpp|mp\+|alac|tta|tak|shn|ac3|eac3|ec3|dts|dtshd|dsf|dff|amr|awb|ra|rm|aa|w64)$/i;

  // ───────────────────────── arquivos do computador ─────────────────────────
  // A página manda os bytes (load com "files"); aqui eles viram endereços blob: e qualquer pedido para
  // https://rg-local.invalid/<nome> (inclusive as bibliotecas .gsflib/.psflib/... que os players pedem
  // sozinhos) é atendido com esses bytes. Nada é guardado: some quando a página fecha.
  var LOCAL = 'https://rg-local.invalid/', localFiles = {};
  function addLocalFiles(files) {
    (files || []).forEach(function (f) {
      if (!f || !f.name || !f.buf) return;
      var k = String(f.name).toLowerCase();
      if (localFiles[k]) { try { URL.revokeObjectURL(localFiles[k]); } catch (e) {} }
      localFiles[k] = URL.createObjectURL(new Blob([f.buf]));
    });
  }
  function localUrl(url) {
    url = String(url || '');
    if (url.indexOf(LOCAL) !== 0) return url;
    var n = url.slice(LOCAL.length).split('?')[0].split('#')[0];
    try { n = decodeURIComponent(n); } catch (e) {}
    n = n.split('/').pop().toLowerCase();
    return localFiles[n] || url;
  }
  (function () {
    var of = window.fetch;
    // Online Archive (rg-online.js): quem busca a música (e as bibliotecas dela) é o programa (online.rs) ou, no site, a ponte
    var ON = 'https://online.rg/', online = null;
    if (of) window.fetch = function (input, init) {
      if (typeof input === 'string' && input.indexOf(ON) === 0) {
        if (!online) online = window.RGOnline ? Promise.resolve() : loadScript(BASE + 'rg-online.js?v=7');
        return online.then(function () { return window.RGOnline.ler(input); }).then(function (b) { return new Response(b); }, function (e) { online = null; throw new Error(String(e && e.message || e)); });
      }
      if (typeof input === 'string' && input.indexOf(LOCAL) === 0) input = localUrl(input);
      else if (input && input.url && input.url.indexOf(LOCAL) === 0) input = localUrl(input.url);
      return of.call(this, input, init);
    };
    var oo = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (m, url) {
      var a = Array.prototype.slice.call(arguments);
      if (typeof url === 'string' && url.indexOf(LOCAL) === 0) a[1] = localUrl(url);
      return oo.apply(this, a);
    };
  })();

  // ───────────────────────── utilidades ─────────────────────────
  function send(m, tr) { try { parent.postMessage(m, '*', tr || []); } catch (e) {} }
  var statusEl = null;
  function status(t, cls) {
    if (!statusEl) statusEl = document.getElementById('status');
    if (statusEl) { statusEl.textContent = t; statusEl.className = cls || ''; }
  }
  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = function () { rej(new Error('Falha ao carregar ' + src)); };
      document.head.appendChild(s);
    });
  }
  function fileName(url) {
    // link com o nome do arquivo depois do # (The Mod Archive: downloads.php?moduleid=…#nome.mod)
    var hs = String(url).split('#')[1];
    if (hs && /\.[a-z0-9]{1,6}$/i.test(hs)) { try { return decodeURIComponent(hs); } catch (e) { return hs; } }
    var n = String(url).split('?')[0].split('/').pop();
    try { n = decodeURIComponent(n); } catch (e) {}
    return n;
  }
  function parseTime(s) {        // "1:23.5" | "83" | "83.5" → ms
    if (s == null || s === '') return 0;
    s = String(s).trim();
    var p = s.split(':'), t = 0;
    for (var i = 0; i < p.length; i++) t = t * 60 + (parseFloat(p[i].replace(',', '.')) || 0);
    return Math.round(t * 1000);
  }

  // ───────────────────────── áudio ─────────────────────────
  var ctx = null, bus = null, fadeGain = null, volGain = null, limiter = null, analyser = null, eqIn = null;
  var volume = 1;
  function ensureCtx() {
    if (ctx) return ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    try { ctx = new AC({ sampleRate: SR, latencyHint: 'playback' }); }
    catch (e) { ctx = new AC(); }
    if (sinkId && ctx.setSinkId) ctx.setSinkId(sinkId).catch(function () {});   // a saída de áudio escolhida (MAIS > Saída de áudio)
    SR = ctx.sampleRate;
    AHEAD = Math.round(SR * 1.0);
    window._gPlayerAudioCtx = ctx;            // os players do Wothke usam este mesmo contexto
    bus = ctx.createGain();                    // entrada comum de todos os motores
    fadeGain = ctx.createGain();               // fade-out do fim da faixa
    volGain = ctx.createGain();                // volume do gadget (inclui o auto volume)
    volGain.gain.value = volume;
    limiter = ctx.createWaveShaper();          // limitador suave: linear até 0.8
    var N = 4096, curve = new Float32Array(N);
    for (var k = 0; k < N; k++) {
      var x = k * 2 / (N - 1) - 1, ax = Math.abs(x), T = 0.8;
      var y = ax <= T ? ax : T + (1 - T) * Math.tanh((ax - T) / (1 - T));
      curve[k] = x < 0 ? -y : y;
    }
    limiter.curve = curve; limiter.oversample = '2x';
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0.8;
    eqIn = ctx.createGain(); eqIn.connect(volGain);   // entrada do equalizador (sem faixas: passa direto)
    bus.connect(fadeGain); fadeGain.connect(eqIn); volGain.connect(limiter); limiter.connect(ctx.destination);
    eqAplica();
    // O analisador mede o som ANTES do volume: o auto volume do gadget precisa do nível original da música
    // (se medisse depois, ele "corrigiria" o próprio ganho e o volume que você escolheu)
    fadeGain.connect(analyser);
    // VU meter: esquerdo e direito separados (música mono vai igual nos dois)
    try {
      var est = ctx.createGain(), sep = ctx.createChannelSplitter(2); est.channelCount = 2; est.channelCountMode = 'explicit'; est.channelInterpretation = 'speakers';
      fadeGain.connect(est); est.connect(sep); vuAn = [0, 1].map(function (c) { var a = ctx.createAnalyser(); a.fftSize = 2048; sep.connect(a, c); return a; });
    } catch (e) { vuAn = null; }
    return ctx;
  }
  // ───────────────────────── equalizador ─────────────────────────
  // eq {on, pre (dB), bands: [[Hz, dB, Q], ...]}: filtros peaking em série entre o fade e o volume.
  // Mesmo número de faixas: só mexe nos ganhos (sem estalo); outro número: monta a corrente de novo.
  var eq = { on: false, pre: 0, bands: [], nodes: [] };
  function eqAplica() {
    if (self.RGNativo) RGNativo.setEq(eq.on, eq.pre, eq.bands);
    if (!ctx || !eqIn) return;
    var t = ctx.currentTime, bs = eq.on ? eq.bands : [];
    var igual = eq.nodes.length === bs.length && eq.nodes.every(function (n, i) { return Math.abs(n.frequency.value - bs[i][0]) < 0.01 && Math.abs(n.Q.value - bs[i][2]) < 0.001; });
    if (!igual) {
      try { eqIn.disconnect(); } catch (e) {}
      eq.nodes.forEach(function (n) { try { n.disconnect(); } catch (e) {} });
      eq.nodes = bs.map(function (b) { var f = ctx.createBiquadFilter(); f.type = 'peaking'; f.frequency.value = b[0]; f.Q.value = b[2]; f.gain.value = b[1]; return f; });
      var ant = eqIn; eq.nodes.forEach(function (n) { ant.connect(n); ant = n; }); ant.connect(volGain);
    } else {
      eq.nodes.forEach(function (n, i) { try { n.gain.setTargetAtTime(bs[i][1], t, 0.03); } catch (e) { n.gain.value = bs[i][1]; } });
    }
    var pg = Math.pow(10, (eq.on ? eq.pre : 0) / 20);
    try { eqIn.gain.setTargetAtTime(pg, t, 0.03); } catch (e) { eqIn.gain.value = pg; }
  }
  function resumeCtx() { try { if (ctx && ctx.state !== 'running') ctx.resume(); } catch (e) {} }
  function setVolume(v) {
    volume = Math.max(0, Math.min(4, v));
    if (self.RGNativo) RGNativo.volume(volume);      // programa: o motor nativo tem o próprio volume
    if (!volGain) return;
    try { volGain.gain.setTargetAtTime(volume, ctx.currentTime, 0.04); } catch (e) { volGain.gain.value = volume; }
  }
  function setFade(v, secs) {
    if (!fadeGain) return;
    try {
      fadeGain.gain.cancelScheduledValues(ctx.currentTime);
      fadeGain.gain.setValueAtTime(fadeGain.gain.value, ctx.currentTime);
      if (secs > 0) fadeGain.gain.linearRampToValueAtTime(v, ctx.currentTime + secs);
      else fadeGain.gain.setValueAtTime(v, ctx.currentTime);
    } catch (e) { fadeGain.gain.value = v; }
  }

  // ───────────────────────── visualizador ─────────────────────────
  var visTimer = null;
  var oscBuf = null, fftBuf = null, vuAn = null, vuBuf = null;
  // níveis para o VU: [RMS esq., RMS dir., pico esq., pico dir.] (amplitude, antes do volume), dos últimos ~45 ms
  function vuCalc() {
    if (!vuAn) return null; if (!vuBuf) vuBuf = new Float32Array(2048); var r = [0, 0, 0, 0];
    for (var c = 0; c < 2; c++) { vuAn[c].getFloatTimeDomainData(vuBuf); var s = 0, m = 0; for (var i = 0; i < 2048; i++) { var x = vuBuf[i]; s += x * x; if (x < 0) x = -x; if (x > m) m = x; } r[c] = Math.sqrt(s / 2048); r[c + 2] = m; }
    return r;
  }
  function startVis() {
    if (visTimer) return;
    var vez = 0;
    visTimer = setInterval(function () {
      if (cur && cur.engine.kind === 'native') { if (RGNativo.pc) quadroNativo(!(vez++ & 1)); else if (!(vez++ & 1)) nativoVis(); return; }
      if (vez++ & 1) return;
      if (!analyser || !ctx || ctx.state !== 'running' || document.hidden) return;
      if (!oscBuf) { oscBuf = new Uint8Array(analyser.fftSize); fftBuf = new Float32Array(analyser.frequencyBinCount); }
      analyser.getByteTimeDomainData(oscBuf);
      analyser.getFloatFrequencyData(fftBuf);
      var osc = new Uint8Array(256), fft = new Float32Array(128);
      var st = Math.floor(oscBuf.length / 256);
      for (var i = 0; i < 256; i++) osc[i] = oscBuf[i * st];
      for (var j = 0; j < 128; j++) fft[j] = fftBuf[Math.floor(j * fftBuf.length / 128)];
      var vd = { type: 'visdata', osc: osc, fft: fft, vu: vuCalc() }, tr = [];
      if (spec.on) specCalc(vd, tr);
      send(vd, tr.length ? tr : undefined);
      scopeSend();
      notesSend();
    }, 16);
  }

  // programa de PC: um pedido por quadro traz tudo do mesmo instante do som. Os canais vão a ~60 por segundo; o
  // espectro, o VU e as notas, um sim, um não (cheio)
  function quadroNativo(cheio) {
    if (nativoVisOcupado || document.hidden || !self.RGNativo) return;
    var ch = scope.on && scope.nativo && !notes.on, quer = scope.on && scope.nativo;
    if (!cheio && !ch) return;
    nativoVisOcupado = true;
    var t = cur, id = scope.id;
    RGNativo.quadro(!cheio ? 0 : spec.on ? 8192 : 2048, quer).then(function (q) {
      nativoVisOcupado = false;
      if (t !== cur) return;
      if (cheio) {
        var x = q.x, n = x.length, x2 = x.subarray(n - 2048), osc = new Uint8Array(256), fft = new Float32Array(128);
        for (var i = 0; i < 256; i++) osc[i] = Math.max(0, Math.min(255, Math.round(128 + x2[i * 8] * 128)));
        var f = RGNativo.espectro(x2, 0.8);
        for (var j = 0; j < 128; j++) fft[j] = f[Math.floor(j * f.length / 128)];
        var vd = { type: 'visdata', osc: osc, fft: fft, vu: q.vu }, tr = [];
        if (spec.on && n >= 8192) specNativo(vd, tr, RGNativo.espectro(x, 0.5));
        send(vd, tr.length ? tr : undefined);
        if (notes.on) { nativoScopes(); notesSend(); }
      }
      if (quer && scope.nativo && id === scope.id) {
        if (q.n > 0) {
          if (scope.nNat !== q.n) { scope.nNat = q.n; scopeInfo(q.n); }
          scGanho(q.data, q.n, q.w);
          send({ type: 'scopedata', n: q.n, w: q.w, data: q.data, frac: q.frac }, [q.data.buffer, q.frac.buffer]);
        } else if (q.n === 0 && scope.nNat !== 0) { scope.nNat = 0; scopeInfo(0, 'erro'); }
      }
    }, function () { nativoVisOcupado = false; });
  }

  // programa (motor nativo): o som sai pela placa de som direto, então o osciloscópio de cima e o espectro
  // usam as amostras que o programa devolve (rg-nativo.js), com a mesma análise do AnalyserNode
  var nativoVisOcupado = false;
  function nativoVis() {
    if (nativoVisOcupado || document.hidden || !self.RGNativo) return;
    nativoVisOcupado = true;
    Promise.all([RGNativo.amostras(spec.on ? 8192 : 2048), RGNativo.niveis()]).then(function (rs) {
      var x = rs[0];
      nativoVisOcupado = false;
      var n = x.length, x2 = x.subarray(n - 2048), osc = new Uint8Array(256), fft = new Float32Array(128);
      for (var i = 0; i < 256; i++) osc[i] = Math.max(0, Math.min(255, Math.round(128 + x2[i * 8] * 128)));
      var f = RGNativo.espectro(x2, 0.8);
      for (var j = 0; j < 128; j++) fft[j] = f[Math.floor(j * f.length / 128)];
      var vd = { type: 'visdata', osc: osc, fft: fft, vu: rs[1] }, tr = [];
      if (spec.on && n >= 8192) specNativo(vd, tr, RGNativo.espectro(x, 0.5));
      send(vd, tr.length ? tr : undefined);
      nativoScopes();
      scopeSend();
      notesSend();
    }, function () { nativoVisOcupado = false; });
  }
  function specNativo(vd, tr, b) {
    var nb = b.length, hz = SR / 8192;
    function faixa(f0, f1) {
      var a = f0 / hz, z = f1 / hz;
      if (z - a < 1) { var c = (a + z) / 2, i = Math.floor(c), t = c - i; i = Math.min(nb - 2, Math.max(0, i)); return b[i] * (1 - t) + b[i + 1] * t; }
      var m = -200; for (var k = Math.ceil(a); k <= Math.floor(z) && k < nb; k++) if (b[k] > m) m = b[k];
      return Math.max(-110, Math.min(-10, m));
    }
    var sp = new Float32Array(SPEC_N), r = Math.log(SPEC_HI / SPEC_LO);
    for (var i = 0; i < SPEC_N; i++) sp[i] = faixa(SPEC_LO * Math.exp(r * i / SPEC_N), SPEC_LO * Math.exp(r * (i + 1) / SPEC_N));
    var ks = new Float32Array(88);
    for (var k = 0; k < 88; k++) { var f = 27.5 * Math.pow(2, k / 12); ks[k] = faixa(f * Math.pow(2, -0.5 / 12), f * Math.pow(2, 0.5 / 12)); }
    vd.spec = sp; vd.keys = ks; tr.push(sp.buffer, ks.buffer);
  }
  // os canais (Worker) andam junto com o que o motor nativo já tocou: pede os blocos até ~1 s adiante
  function nativoScopes() {
    var t = cur;
    if (!t || t.engine.kind !== 'native' || !scope.ready || !scope.worker) return;
    var alvo = t.engine.tocadoQuadros(SR) - (t.scopeFrom || 0) / 1000 * SR + SR;
    var guard = 0;
    while ((t.scopeAt || 0) < alvo && guard++ < 32) {
      scope.worker.postMessage({ t: 'chunk', id: scope.id, from: t.scopeFrom || 0, at: t.scopeAt || 0, n: CHUNK, R: Math.round((t.scopeFrom || 0) / 1000 * SR) + (t.scopeAt || 0), gen: ring.gen, pitch: notes.on });
      t.scopeAt = (t.scopeAt || 0) + CHUNK;
    }
  }

  // ───────────────────────── espectro fino (cascata e piano) ─────────────────────────
  // Só com o gadget pedindo (spec {on}): um segundo analisador com 8192 pontos (5 Hz por faixa) dá o grave
  // separado nota a nota. Sai em duas formas: spec (SPEC_N faixas em escala de notas, de 30 Hz a 16 kHz) e
  // keys (energia de cada uma das 88 teclas do piano, A0 a C8), em dB.
  var spec = { on: false, an: null, buf: null }, SPEC_N = 240, SPEC_LO = 30, SPEC_HI = 16000;
  function specCalc(vd, tr) {
    if (!ctx || !fadeGain) return;
    if (!spec.an) {
      spec.an = ctx.createAnalyser(); spec.an.fftSize = 8192; spec.an.smoothingTimeConstant = 0.5;
      spec.an.minDecibels = -110; spec.an.maxDecibels = -10;
      fadeGain.connect(spec.an); spec.buf = new Float32Array(spec.an.frequencyBinCount);
    }
    spec.an.getFloatFrequencyData(spec.buf);
    var b = spec.buf, nb = b.length, hz = ctx.sampleRate / spec.an.fftSize;
    function faixa(f0, f1) {           // maior valor entre f0 e f1 (interpola quando a faixa é menor que um ponto)
      var a = f0 / hz, z = f1 / hz;
      if (z - a < 1) { var c = (a + z) / 2, i = Math.floor(c), t = c - i; i = Math.min(nb - 2, Math.max(0, i)); return b[i] * (1 - t) + b[i + 1] * t; }
      var m = -200; for (var k = Math.ceil(a); k <= Math.floor(z) && k < nb; k++) if (b[k] > m) m = b[k];
      return m;
    }
    var sp = new Float32Array(SPEC_N), r = Math.log(SPEC_HI / SPEC_LO);
    for (var i = 0; i < SPEC_N; i++) sp[i] = faixa(SPEC_LO * Math.exp(r * i / SPEC_N), SPEC_LO * Math.exp(r * (i + 1) / SPEC_N));
    var ks = new Float32Array(88);
    for (var k = 0; k < 88; k++) { var f = 27.5 * Math.pow(2, k / 12); ks[k] = faixa(f * Math.pow(2, -0.5 / 12), f * Math.pow(2, 0.5 / 12)); }
    vd.spec = sp; vd.keys = ks; tr.push(sp.buffer, ks.buffer);
  }

  // ───────────────────────── notas de cada canal (piano em pé) ─────────────────────────
  // Com o gadget pedindo (notes {on}), o mesmo Worker do osciloscópio mede a altura (nota) de cada canal a cada
  // NOTE_HOP quadros (~23 ms). Como o player renderiza ~1 s adiante, as notas chegam antes de tocar: dá para
  // desenhar as notas caindo até o teclado na hora certa. Cada canal guarda, por bloco de NOTE_HOP quadros:
  //   nt  a nota (MIDI) em que a nota começou, -1 sem nota
  //   pf  a altura de verdade naquele bloco (MIDI × 32): no slide, no vibrato e no bend ela anda e a nota não
  //   ns  1 no bloco em que a nota começa (nota nova, mesmo que seja a mesma tecla atacada de novo)
  //   lv  o volume (0-255)
  // Nota nova: depois de silêncio, num ataque (o volume pula), num pulo grande de altura, ou quando a altura
  // pula direto de uma nota inteira para outra (legato). Altura que anda aos poucos (slide, vibrato) é a mesma nota.
  var NOTE_HOP = 1024, NOTE_CAP = 512, NOTE_PAST = 4, NOTE_FUT = 120;
  var notes = { on: false, n: 0, nt: null, pf: null, ns: null, lv: null, st: null, upTo: 0 };
  function notesReset(n) {
    if (n != null) {
      notes.n = n; notes.nt = []; notes.pf = []; notes.ns = []; notes.lv = []; notes.st = [];
      for (var c = 0; c < n; c++) {
        notes.nt.push(new Int8Array(NOTE_CAP).fill(-1)); notes.pf.push(new Int16Array(NOTE_CAP)); notes.ns.push(new Uint8Array(NOTE_CAP));
        notes.lv.push(new Uint8Array(NOTE_CAP)); notes.st.push({ base: -1, p: 0, v: 0 });
      }
    } else if (notes.nt) {
      for (var i = 0; i < notes.n; i++) { notes.nt[i].fill(-1); notes.pf[i].fill(0); notes.ns[i].fill(0); notes.lv[i].fill(0); notes.st[i] = { base: -1, p: 0, v: 0 }; }
    }
    notes.upTo = 0;
  }
  // pt: [nota (float, -1 sem nota), volume, ...] por canal e por bloco; h0: o bloco (de NOTE_HOP quadros) do primeiro
  function notesPut(h0, k, pt) {
    if (!notes.nt || !pt) return;
    for (var c = 0; c < notes.n; c++) {
      var nt = notes.nt[c], pf = notes.pf[c], ns = notes.ns[c], lv = notes.lv[c], st = notes.st[c];
      for (var j = 0; j < k; j++) {
        var h = h0 + j; if (h < 0) continue;
        var o = (c * k + j) * 2, m = pt[o], v = pt[o + 1], q = h % NOTE_CAP;
        var vb = Math.min(255, Math.round(Math.sqrt(Math.min(1, v * 4)) * 255));
        if (!(m >= 0 && m < 127.5 && v > 0.004)) { st.base = -1; nt[q] = -1; ns[q] = 0; pf[q] = 0; lv[q] = 0; st.v = 0; continue; }
        var nova = st.base < 0;
        if (!nova) {
          var pulo = Math.abs(m - st.p), inteira = Math.abs(m - Math.round(m)) < 0.15 && Math.abs(st.p - Math.round(st.p)) < 0.15;
          nova = pulo > 2.5 || (pulo > 0.6 && inteira) || vb > st.v * 1.8 + 12;
        }
        if (nova) st.base = Math.round(m);
        nt[q] = st.base; ns[q] = nova ? 1 : 0; pf[q] = Math.round(m * 32); lv[q] = vb;
        st.p = m; st.v = vb;
      }
    }
    notes.upTo = Math.max(notes.upTo, h0 + k);
  }
  function notesSend() {
    var nat = cur && cur.engine.kind === 'native';
    if (!notes.on || !notes.nt || !notes.n || (!ctx && !nat) || !scope.ready) return;
    var tocado;
    if (nat) tocado = cur.engine.tocadoQuadros(SR);
    else {
      tocado = ring.played + (ring.playedAt ? (performance.now() - ring.playedAt) / 1000 * SR : 0);
      tocado -= ((ctx.outputLatency || 0) + (ctx.baseLatency || 0)) * SR;
    }
    var now = Math.max(0, tocado / NOTE_HOP), h0 = Math.max(0, Math.floor(now) - NOTE_PAST);
    var h1 = Math.min(notes.upTo, Math.floor(now) + NOTE_FUT), k = Math.max(0, h1 - h0), n = notes.n;
    var nt = new Int8Array(n * k), pf = new Int16Array(n * k), ns = new Uint8Array(n * k), lv = new Uint8Array(n * k);
    for (var c = 0; c < n; c++) for (var j = 0; j < k; j++) {
      var h = (h0 + j) % NOTE_CAP, d = c * k + j;
      nt[d] = notes.nt[c][h]; pf[d] = notes.pf[c][h]; ns[d] = notes.ns[c][h]; lv[d] = notes.lv[c][h];
    }
    send({ type: 'notedata', n: n, h0: h0, k: k, now: now, hopMs: NOTE_HOP / SR * 1000, nt: nt, pf: pf, ns: ns, lv: lv }, [nt.buffer, pf.buffer, ns.buffer, lv.buffer]);
  }


  // ───────────────────────── osciloscópio de cada canal ─────────────────────────
  // Só funciona com o gadget pedindo ('scopes' on: janela expandida aberta). Um Worker (rg-scope-worker.js)
  // abre a mesma música uma vez por canal e anda em passo com o render daqui: cada bloco renderizado aqui
  // (posição R no buffer) volta de lá como o mesmo bloco de cada canal, guardado na mesma posição R.
  // Na hora de desenhar, pega a janela que está saindo na caixa de som agora (ring.played).
  // Motores com canais separados por enquanto: VGM/GYM/S98/DRO, SPC/NSF/GBS/AY/HES, MOD/S3M/XM/IT e SID.
  var SCOPE_DEC = 2, SCOPE_W = 512;
  var scope = { on: false, worker: null, id: 0, ready: false, n: 0, names: [], chips: [], bufs: null, cap: 0, gen: -1, upTo: 0 };
  function scopeWorker() {
    if (scope.worker === null) {
      try {
        scope.worker = new Worker(BASE + 'rg-scope-worker.js?v=8');
        scope.worker.onmessage = scopeMsg;
        scope.worker.onerror = function () { scope.worker = false; scope.ready = false; scopeInfo(0, 'erro'); };
      } catch (e) { scope.worker = false; }
    }
    return scope.worker || null;
  }
  function scopeInfo(n, why) { send({ type: 'scopeinfo', n: n, names: n ? scope.names.slice(0, n) : [], chips: n ? scope.chips.slice(0, n) : [], order: n ? (scope.order || []).filter(function (i) { return i < n; }) : [], why: why || '' }); }
  function scopeStop() {
    scope.ready = false; scope.n = 0; scope.nativo = false; scope.id++;
    if (scope.worker) { try { scope.worker.postMessage({ t: 'close' }); } catch (e) {} }
  }
  function scopeReset() {
    notesReset();
    scope.gen = ring.gen; scope.upTo = 0;
    if (scope.bufs) scope.bufs.forEach(function (b) { b.fill(0); });
  }
  // começa (ou recomeça) os canais da faixa t — chamado depois de abrir a faixa, trocar de subfaixa ou ligar
  function scopeStart(t) {
    scopeStop();
    if (!(scope.on || notes.on) || !t) return;
    var inf = t.engine.scopeInfo ? t.engine.scopeInfo() : null;
    if (!inf) { scopeInfo(0, 'formato'); return; }
    var id = ++scope.id;
    var vz = t.engine.voices();
    scope.names = (vz.names || []).slice();
    scope.chips = scope.names.map(function () { return ''; });       // chip de cada canal (para o rótulo)
    (vz.groups || []).forEach(function (g) { (g.voices || []).forEach(function (v) { scope.chips[v.idx] = g.name; }); });
    // ordem de exibição dos quadros (a mesma dos grupos: FM/PCM primeiro, PSG por último)
    scope.order = [];
    (vz.groups || []).forEach(function (g) { (g.voices || []).forEach(function (v) { scope.order.push(v.idx); }); });
    for (var oi = 0; oi < scope.names.length; oi++) if (scope.order.indexOf(oi) < 0) scope.order.push(oi);
    t.scopeFrom = t.scopeFrom || 0;
    // programa de PC: os canais saem do motor nativo; o Worker só abre para as notas (altura de cada canal)
    if (t.engine.kind === 'native' && self.RGNativo && RGNativo.pc) { scope.nativo = true; scope.nNat = scope.names.length; scopeInfo(scope.nNat); if (!notes.on) return; }
    var w = scopeWorker();
    if (!w) { if (!scope.nativo) scopeInfo(0, 'erro'); return; }
    // os blocos já renderizados desta faixa (osciloscópio ligado no meio): o Worker chega lá sozinho
    w.postMessage({ t: 'open', id: id, cls: inf.cls, nome: inf.nome || '', v: FUR_V, data: inf.data.slice(), sub: inf.sub || 0, loops: inf.loops || 1, sr: SR, msdk: inf.msdk || null, msdkV: inf.msdkV });
  }
  // os canais do osciloscópio saem no volume normal: aqui entra o volume que a pessoa pôs em cada um
  function scGanho(d, n, w) {
    var g = cur && cur.ganhoVoz; if (!g) return;
    for (var c = 0; c < n; c++) if (typeof g[c] === 'number' && g[c] !== 1) for (var i = c * w, f = i + w; i < f; i++) d[i] *= g[c];
  }
  function scopeMsg(e) {
    var m = e.data;
    if (m.id !== scope.id) return;
    if (m.t === 'opened') {
      scope.n = m.n; scope.cap = Math.round(SR / SCOPE_DEC * 4);
      scope.bufs = []; for (var i = 0; i < m.n; i++) scope.bufs.push(new Float32Array(scope.cap));
      scope.ready = true; scope.gen = ring.gen; scope.upTo = 0;
      notesReset(m.n);
      if (!scope.nativo) scopeInfo(m.n);
      // o player já renderizou ~1 s adiante enquanto o Worker abria: pede esse trecho também (a partir do que
      // está tocando agora), senão os quadros ficam vazios até a música chegar no primeiro bloco novo
      var t = cur;
      if (t && t.engine.kind === 'ring' && scope.worker) {
        var ini = Math.max(0, Math.floor(ring.played / CHUNK) * CHUNK), fim = ring.rendered;
        for (var R = ini; R < fim; R += CHUNK)
          scope.worker.postMessage({ t: 'chunk', id: scope.id, from: t.scopeFrom || 0, at: R, n: Math.min(CHUNK, fim - R), R: R, gen: ring.gen, pitch: notes.on });
      }
    } else if (m.t === 'chunk') {
      if (!scope.ready || m.gen !== scope.gen) return;
      var p0 = Math.floor(m.R / SCOPE_DEC), cap = scope.cap;
      for (var c = 0; c < scope.n; c++) {
        var b = scope.bufs[c], o = c * m.n;
        for (var k = 0; k < m.n; k++) b[(p0 + k) % cap] = m.data[o + k];
      }
      scope.upTo = Math.max(scope.upTo, p0 + m.n);
      if (m.pt) notesPut(Math.round(m.R / NOTE_HOP) + (m.ph0 || 0), m.pk, m.pt);
    } else if (m.t === 'fail') {
      scope.ready = false; if (!scope.nativo) scopeInfo(0, 'erro');
    }
  }
  // um bloco renderizado: pede o mesmo bloco de cada canal
  function scopeChunk(t, n) {
    if (!scope.ready || !scope.worker) return;
    scope.worker.postMessage({ t: 'chunk', id: scope.id, from: t.scopeFrom || 0, at: t.scopeAt || 0, n: n, R: ring.rendered, gen: ring.gen, pitch: notes.on });
  }
  function scopeSend() {
    if (!scope.on || scope.nativo || !scope.ready || !scope.n || (!ctx && !(cur && cur.engine.kind === 'native'))) return;
    var tocado;
    if (cur && cur.engine.kind === 'native') tocado = cur.engine.tocadoQuadros(SR);
    else {
      tocado = ring.played + (ring.playedAt ? (performance.now() - ring.playedAt) / 1000 * SR : 0);
      tocado -= ((ctx.outputLatency || 0) + (ctx.baseLatency || 0)) * SR;      // o que está saindo na caixa de som agora
      tocado = Math.min(tocado, ring.rendered);
    }
    var pos = Math.floor(tocado / SCOPE_DEC);
    // os canais ficaram para trás do som (computador ocupado): linha parada até alcançar, nunca som atrasado
    var atrasado = pos > scope.upTo + SR / SCOPE_DEC * 0.12;
    pos = Math.min(pos, scope.upTo);
    var W = SCOPE_W, cap = scope.cap, n = scope.n, out = new Float32Array(n * W), frac = new Float32Array(n);
    if (pos < W * 3 || atrasado) { send({ type: 'scopedata', n: n, w: W, data: out, frac: frac }, [out.buffer, frac.buffer]); return; }
    for (var c = 0; c < n; c++) {
      var b = scope.bufs[c], ini = pos - W, k, v, mn = 1e9, mx = -1e9;
      for (k = pos - 2 * W; k < pos; k++) { v = b[k % cap]; if (v < mn) mn = v; if (v > mx) mx = v; }
      // gatilho: a subida mais recente que passa pelo meio da onda (não pelo zero: o PSG, por exemplo, não é
      // centrado), com histerese para o ruído não fazer a onda pular, e com a fração da amostra onde a
      // subida acontece: o desenho desloca essa fração e a onda fica parada de verdade
      var st = ini, fr = 0;
      if (mx - mn > 1e-4) {
        var lvl = (mx + mn) / 2, h = (mx - mn) * 0.08, armado = false;
        for (k = ini - W; k <= ini; k++) {
          var a0 = b[(k - 1) % cap], a1 = b[k % cap];
          if (a0 < lvl - h) armado = true;
          if (armado && a0 < lvl && a1 >= lvl) { st = k - 1; fr = (lvl - a0) / ((a1 - a0) || 1); armado = false; }
        }
      }
      var o = c * W;
      for (var i = 0; i < W; i++) out[o + i] = b[(st + i) % cap];
      frac[c] = fr;
    }
    scGanho(out, n, W);
    send({ type: 'scopedata', n: n, w: W, data: out, frac: frac }, [out.buffer, frac.buffer]);
  }

  // ───────────────────────── buffer (worklet) ─────────────────────────
  var ring = { node: null, sp: null, gen: 0, rendered: 0, played: 0, ready: false, pending: null };
  function ensureRing() {
    if (ring.ready) return Promise.resolve();
    if (ring.pending) return ring.pending;
    ensureCtx();
    ring.pending = (ctx.audioWorklet ? ctx.audioWorklet.addModule(BASE + 'rg-worklet.js?v=2') : Promise.reject(new Error('sem worklet')))
      .then(function () {
        ring.node = new AudioWorkletNode(ctx, 'rg-ring', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
        ring.node.port.onmessage = function (e) {
          var m = e.data;
          if (m.t !== 'st' || m.gen !== ring.gen) return;
          ring.played = m.played; ring.under = m.under; ring.playedAt = performance.now();
          pump();
        };
        ring.node.connect(bus);
        ring.ready = true;
        tempoAplica();
      })
      .catch(function () {
        // Navegador sem AudioWorklet: ScriptProcessor com buffer grande
        var q = [], qi = 0;
        ring.sp = ctx.createScriptProcessor(8192, 0, 2);
        ring.fallbackQueue = q;
        ring.sp.onaudioprocess = function (ev) {
          var l = ev.outputBuffer.getChannelData(0), r = ev.outputBuffer.getChannelData(1);
          var n = l.length, i = 0;
          while (i < n && q.length) {
            var c = q[0], take = Math.min(n - i, c.l.length - qi);
            l.set(c.l.subarray(qi, qi + take), i); r.set(c.r.subarray(qi, qi + take), i);
            i += take; qi += take; ring.played += take;
            if (qi >= c.l.length) { q.shift(); qi = 0; }
          }
          for (; i < n; i++) { l[i] = 0; r[i] = 0; }
          pump();
        };
        ring.flushFallback = function () { q.length = 0; qi = 0; };
        ring.sp.connect(bus);
        ring.ready = true;
      });
    return ring.pending;
  }
  // velocidade e tom: vale para todas as faixas até mudar de novo
  var tempoAtual = { speed: 1, semis: 0 };
  function tempoAplica() {
    if (self.RGNativo && RGNativo.tempo) RGNativo.tempo(tempoAtual.speed, tempoAtual.semis);
    if (ring.node) ring.node.port.postMessage({ t: 'tempo', speed: tempoAtual.speed, semis: tempoAtual.semis });
  }
  function ringFlush() {
    ring.gen++; ring.rendered = 0; ring.played = 0; ring.playedAt = 0;
    scopeReset();
    if (ring.node) ring.node.port.postMessage({ t: 'flush', gen: ring.gen });
    if (ring.flushFallback) ring.flushFallback();
  }
  function ringPush(l, r) {
    ring.rendered += l.length;
    if (ring.node) ring.node.port.postMessage({ t: 'data', gen: ring.gen, l: l, r: r }, [l.buffer, r.buffer]);
    else if (ring.fallbackQueue) ring.fallbackQueue.push({ l: l, r: r });
  }

  // ───────────────────────── estado da faixa ─────────────────────────
  // ───────────────────────── mapa de loops (loops.json) ─────────────────────────
  // Para NSF/GBS/SID/KSS/SAP o loop não vem no arquivo: ele foi medido antes
  // (tools/rgloop), observando os comandos enviados ao chip quadro a quadro.
  //   "Chiptunes/.../jogo.nsf": { "3": [introMs, loopMs], "7": [fimMs] }
  var loopMap = null, loopMapPromise = null;
  function loadLoopMap() {
    if (!loopMapPromise) {
      loopMapPromise = fetch(BASE + 'loops.json').then(function (r) { return r.ok ? r.json() : {}; })
        .catch(function () { return {}; })
        .then(function (j) { loopMap = j || {}; return loopMap; });
    }
    return loopMapPromise;
  }
  function loopInfoFor(url, sub) {
    if (!loopMap) return null;
    var u = String(url || '');
    try { u = decodeURIComponent(u); } catch (e) {}
    u = u.split('?')[0];
    var i = u.indexOf('Chiptunes/');
    if (i < 0) return null;
    var e = loopMap[u.slice(i)];
    var v = e && e[String(sub || 0)];
    return (v && v.length) ? v : null;
  }
  // índice que o mapa usa: o do player (SID: a música que está tocando de fato)
  function loopSubOf(engine, sub) {
    if (engine.cls === 'sid') { try { return engine.subtune(); } catch (e) {} }
    return sub || 0;
  }

  var cur = null;        // { engine, url, loops, endFrame, ended, ... }
  var loadToken = 0;
  var lastPosSent = 0;
  var voiceMuted = false, voiceBaixa = false;   // canal calado ou quase: silêncio não quer dizer fim da música
  // máscaras de canal marcadas para um ponto da música ('voicemasks' {list:[{at, mask}]}, at = posMs do 'position'):
  // o buffer renderiza ~1 s adiantado, então a máscara entra quando a renderização chega no ponto — e soa na hora certa
  var maskPlan = [], maskTimers = [];
  function maskPlanSet(list) {
    maskTimers.forEach(clearTimeout); maskTimers = [];
    maskPlan = (list || []).filter(function (x) { return x && x.mask && typeof x.at === 'number'; }).sort(function (a, b) { return a.at - b.at; });
    var t = cur;
    if (t && t.engine.kind !== 'ring') {
      // motores que tocam em tempo real: aplica por relógio
      var now = playedPosMs();
      maskPlan.forEach(function (x) { maskTimers.push(setTimeout(function () { if (cur === t) { voiceMuted = x.mask.some(function (v) { return !v; }); t.engine.setVoiceMask(x.mask); } }, Math.max(0, x.at - now))); });
      maskPlan = [];
    }
  }
  function maskPlanRun(t, posMs) {
    while (maskPlan.length && maskPlan[0].at <= posMs) {
      var x = maskPlan.shift();
      voiceMuted = x.mask.some(function (v) { return !v; });
      t.engine.setVoiceMask(x.mask);
    }
  }

  function newTrackState(engine, url, loops) {
    return {
      engine: engine, url: url, loops: loops, token: loadToken,
      endFrame: -1, endedSent: false, heard: false, silentMs: 0, renderedMs: 0,
      fading: false, fadeStartPos: 0, posAtRender: 0, durMs: 0, ownDuration: false
    };
  }

  // Renderiza blocos até ter ~1 s pronto no buffer
  function pump() {
    var t = cur;
    if (!t || t.engine.kind !== 'ring' || t.endFrame >= 0) { checkRingEnd(); return; }
    if (t.engine.seeking && t.engine.seeking()) {   // ainda avançando até o ponto pedido
      if (!pump.espera) pump.espera = setTimeout(function () { pump.espera = 0; pump(); }, 30);
      return;
    }
    var guard = 0;
    while (!t.switching && ring.rendered - ring.played < AHEAD && guard++ < 16) {
      var l = new Float32Array(CHUNK), r = new Float32Array(CHUNK);
      var res;
      if (maskPlan.length) maskPlanRun(t, (t.ownDuration ? (t.clockMs || 0) : t.engine.posMs()) + CHUNK / SR * 500);
      try { res = t.engine.render(l, r, CHUNK); }
      catch (e) { console.error(e); res = { ended: true }; }
      // VGM/SAP: posição pelo próprio relógio (o motor volta a contar do início do loop)
      t.clockMs = (t.clockMs || 0) + CHUNK / SR * 1000;
      var pos = t.ownDuration ? t.clockMs : t.engine.posMs();
      t.posAtRender = pos;
      // Fim por duração (VGM/SAP com loops, arquivos sem fim próprio)
      if (t.ownDuration && t.durMs > 0 && !t.fading && pos >= t.durMs) { t.fading = true; t.fadeStartPos = pos; }
      if (t.fading) {
        var fm = t.fadeMs || FADE_MS;
        var g0 = 1 - (pos - t.fadeStartPos) / fm;
        var g1 = 1 - (pos + CHUNK / SR * 1000 - t.fadeStartPos) / fm;
        for (var i = 0; i < CHUNK; i++) { var gg = g0 + (g1 - g0) * i / CHUNK; gg = gg < 0 ? 0 : gg; l[i] *= gg; r[i] *= gg; }
        if (g1 <= 0) res = { ended: true };
      }
      // Detecção de silêncio (faixas que terminam antes da duração informada)
      var s = 0;
      for (var k = 0; k < CHUNK; k += 4) s += l[k] * l[k] + r[k] * r[k];
      var silent = Math.sqrt(s / (CHUNK / 2)) < 0.0008;
      var ms = CHUNK / SR * 1000;
      t.renderedMs += ms;
      if (!silent) { t.heard = true; t.silentMs = 0; } else t.silentMs += ms;
      // KSS: muitas faixas do arquivo são mudas — pula para a próxima que tiver som
      if ((t.engine.type === 'nez' || t.engine.rgKss) && !t.overrideMs && !t.loopInfo && !t.heard && t.renderedMs > 2500 && t.engine.subtune() < 60) {
        t.scopeAt = (t.scopeAt || 0) + CHUNK;
        ringPush(l, r);
        t.switching = true;
        Promise.resolve(t.engine.playSubtune(t.engine.subtune() + 1)).then(function () {
          t.switching = false; t.heard = false; t.renderedMs = 0; t.silentMs = 0; t.clockMs = 0;
          if (t === cur) pump();
        });
        break;
      }
      if (!voiceMuted && !voiceBaixa && !t.fading && !t.engine.noSilenceEnd) {
        if (t.heard && t.silentMs >= SILENCE_END_MS) res = { ended: true };
        if (!t.heard && t.renderedMs >= NOSOUND_END_MS) res = { ended: true };
      }
      scopeChunk(t, CHUNK); t.scopeAt = (t.scopeAt || 0) + CHUNK;
      ringPush(l, r);
      if (res && res.ended) { t.endFrame = ring.rendered; break; }
    }
    reportPosition();
    checkRingEnd();
  }
  function checkRingEnd() {
    var t = cur;
    if (!t || t.engine.kind !== 'ring' || t.endFrame < 0 || t.endedSent) return;
    if (ring.played >= t.endFrame) { t.endedSent = true; status('Fim', ''); send({ type: 'ended' }); }
  }
  function playedPosMs() {
    var t = cur; if (!t) return 0;
    if (t.engine.kind === 'ring') {
      var lagMs = (ring.rendered - ring.played) / SR * 1000;
      return Math.max(0, t.posAtRender - lagMs);
    }
    return t.engine.posMs();
  }
  function reportPosition(force) {
    var now = Date.now();
    if (!force && now - lastPosSent < 240) return;
    lastPosSent = now;
    var t = cur; if (!t) return;
    var pos = playedPosMs();
    if (t.endedSent) pos = Math.max(pos, t.durMs);
    self.rgUltPos = { pos: Math.round(pos), dur: Math.round(t.reportDurMs || t.durMs || 0) };   // barra de tempo da notificacao do Android
    send({ type: 'position', posMs: Math.round(pos), durMs: Math.round(t.reportDurMs || 0) });
    // N64 e V2M: os canais aparecem na lista conforme tocam pela primeira vez
    if (t.engine.vozesNovas && t.engine.vozesNovas()) send({ type: 'vozes', voices: t.engine.voices() });
  }

  // ───────────────────────── motor do Registro Gamer (rg-motor.wasm) ─────────────────────────
  // VGM/VGZ/GYM/S98/DRO (libvgm), SPC/NSF/NSFE/GBS/AY/HES (Game Music Emu), MOD/S3M/XM/IT (libxmp),
  // SID/MUS (libsidplayfp + reSIDfp), MDX (mdxmini), V2M (sintetizador V2 da Farbrausch) e MIDI
  // (sequenciador próprio + FluidLite). As ligações entre o player e as bibliotecas são do Registro Gamer
  // (código em tools/rg-motor/); os créditos das bibliotecas estão em chiptune-player/LICENCAS.txt.
  var motorPromise = null, M = null, motorAtivo = null;
  function loadChipCore() {
    if (motorPromise) return motorPromise;
    motorPromise = loadScript(BASE + 'rg-motor.js?v=5').then(function () {
      return self.RGMotor({ locateFile: function (f) { return BASE + f + '?v=5'; }, print: function () {}, printErr: function () {} });
    }).then(function (m) { M = m; return m; });
    return motorPromise;
  }
  function musC64(b) {
    if (!b || b.length < 8) return false;
    var v1 = 8 + (b[2] | (b[3] << 8)), v2 = v1 + (b[4] | (b[5] << 8)), v3 = v2 + (b[6] | (b[7] << 8));
    if (v3 > b.length) return false;
    var hlt = function (o) { return o >= 2 && ((b[o - 2] << 8) | b[o - 1]) === 0x14F; };
    return hlt(v1) && hlt(v2) && hlt(v3);
  }
  // XGM, XGM2 e XGC (SGDK, Mega Drive): o leitor refaz o driver do Z80 (mistura os canais de PCM) e entrega um VGM ao libvgm
  var xgmPromise = null;
  function loadXgm() {
    if (!xgmPromise) xgmPromise = loadScript(BASE + 'rg-xgm.js?v=4').then(function () { return self.RGXGM; }).catch(function (e) { xgmPromise = null; throw e; });
    return xgmPromise;
  }
  // .msdk (MegaSampleDK, Mega Drive): FM e PSG vão ao libvgm; os canais de amostra ou onda do DAC são tocados pelo rg-msdk.js, separados
  var MSDK_V = 3, msdkPromise = null;
  function loadMsdk() {
    if (!msdkPromise) msdkPromise = loadScript(BASE + 'rg-msdk.js?v=' + MSDK_V).then(function () { return self.RGMSDK; }).catch(function (e) { msdkPromise = null; throw e; });
    return msdkPromise;
  }
  // trackers do ZX Spectrum e do Sam Coupé: rg-zx.wasm devolve um VGM; a mesma interface do leitor de XGM
  var zxPromise = null;
  function loadZx() {
    if (!zxPromise) zxPromise = loadScript(BASE + 'rg-zx.js?v=2').then(function () { return RGZX({ print: function () {}, printErr: function () {}, locateFile: function (f) { return BASE + f + '?v=2'; } }); }).then(function (M) {
      return {
        tracks: function () { return 1; },
        toVgm: function (b, o) {
          var p = M._malloc(b.length), e = M._malloc(16), n = 0; M.HEAPU8.set(b, p); M.stringToUTF8(String(o.ext).replace(/^zx/, ''), e, 16);
          try { n = M._zx_vgm(p, b.length, e); } catch (x) { zxPromise = null; }
          M._free(p); M._free(e); if (!n) throw new Error('Formato não suportado');
          return M.HEAPU8.slice(M._zx_dados(), M._zx_dados() + n);
        }
      };
    }).catch(function (e) { zxPromise = null; throw e; });
    return zxPromise;
  }
  var CONVS = {}, convN = 0;   // músicas convertidas em VGM (convEngine)
  function viraVgm(ext) { return CONVS[ext] ? 'conv' : /^xg(m|c|z|2|m2)$/.test(ext) ? 'xgm' : EXT_ZX.test('.' + ext) || ext === 'zxpsm' || ext === 'zxstp' ? 'zx' : ''; }
  function leitorVgm(ext) { return CONVS[ext] ? Promise.resolve(CONVS[ext]) : viraVgm(ext) === 'zx' ? loadZx() : loadXgm(); }
  function chipClassFor(ext) {
    if (ext === 'mdx') return 'mdx';
    if (ext === 'v2m') return 'v2m';
    if (ext === 'sid' || ext === 'mus') return 'sid';   // MUS = Compute's Sidplayer (Commodore 64), tocado pelo motor do SID
    if (/^(vgm|vgz|gym|s98|dro|xgm|xgc|xgz|xg2|xgm2|msdk)$/.test(ext) || EXT_ZX.test('.' + ext) || ext === 'zxpsm' || ext === 'zxstp') return 'vgm';   // (XGM: vira VGM em rg-xgm.js)
    if (/^(spc|nsf|nsfe|gbs|ay|hes)$/.test(ext)) return 'gme';
    if (/^(mod|s3m|xm|it|mptm)$/.test(ext)) return 'xmp';
    return 'midi';
  }
  function readVgmHeader(u8) {
    try {
      var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
      if (dv.getUint32(0, true) !== 0x206d6756) return null;
      var tot = dv.getUint32(0x18, true), lo = dv.getUint32(0x1C, true), ls = dv.getUint32(0x20, true);
      var has = lo > 0 && ls > 0;
      return { hasLoop: has, totalMs: tot / 44.1, introMs: Math.max(0, (tot - ls) / 44.1), loopMs: ls / 44.1 };
    } catch (e) { return null; }
  }
  // S98 e DRO: a duração (e o laço do S98) sai da soma das esperas
  function duracaoLog(u8) {
    try {
      var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), id = String.fromCharCode.apply(null, u8.subarray(0, 8)), ms;
      if (id === 'DBRAWOPL') { ms = dv.getUint32(dv.getUint32(8, true) === 2 ? 16 : 12, true); return ms > 0 ? { hasLoop: false, totalMs: ms, introMs: 0, loopMs: 0 } : null; }
      if (id.slice(0, 3) !== 'S98') return null;
      var q = (dv.getUint32(4, true) || 10) * 1000 / (dv.getUint32(8, true) || 1000), p = dv.getUint32(0x14, true), lp = dv.getUint32(0x18, true), n = 0, em = -1;
      while (p < u8.length) {
        if (lp && p === lp) em = n; var c = u8[p++];
        if (c === 0xFD) break; if (c === 0xFF) n++; else if (c === 0xFE) { var v = 0, k = 0, b; do { b = u8[p++]; v += (b & 127) * Math.pow(2, k); k += 7; } while (b & 128 && p < u8.length); n += v + 2; } else p += 2;
      }
      return n ? { hasLoop: em >= 0 && em < n, totalMs: n * q, introMs: em > 0 ? em * q : 0, loopMs: em >= 0 ? (n - em) * q : 0 } : null;
    } catch (e) { return null; }
  }
  function gunzipIfNeeded(u8) {
    if (u8[0] === 0x1f && u8[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
      var st = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'));
      return new Response(st).arrayBuffer().then(function (b) { return new Uint8Array(b); });
    }
    return Promise.resolve(u8);
  }

  // nível de saída de cada formato (igual ao motor anterior, para os ganhos medidos continuarem valendo)
  var MOTOR_GANHO = { vgm: 1, gme: 0.5, xmp: 0.5, sid: 1, mdx: 0.5, v2m: 1, midi: 1 };
  function cstr(s) {   // texto para a memória do motor (libere com M._free)
    var b = new TextEncoder().encode(String(s) + '\0'), p = M._malloc(b.length);
    M.HEAPU8.set(b, p); return p;
  }
  function memDados(u8) { var p = M._malloc(u8.length || 1); M.HEAPU8.set(u8, p); return p; }
  function textoMotor(ptr) { try { return M.UTF8ToString(ptr) || ''; } catch (e) { return ''; } }
  // MIDI: o banco de sons (soundfont) é baixado uma vez e fica só na memória
  var midiProntoPromise = null;
  function midiPronto() {
    if (midiProntoPromise) return midiProntoPromise;
    midiProntoPromise = fetch(BASE + 'soundfonts/gmgsx-plus.sf2').then(function (r) {
      if (!r.ok) throw new Error('Banco de sons do MIDI: HTTP ' + r.status);
      return r.arrayBuffer();
    }).then(function (buf) {
      try { M.FS.mkdir('/sf'); } catch (e) {}
      M.FS.writeFile('/sf/gm.sf2', new Uint8Array(buf));
      if (M._rgm_midi_init(SR)) throw new Error('Sintetizador de MIDI não iniciou');
      var p = cstr('/sf/gm.sf2'), e = M._rgm_midi_soundfont(p); M._free(p);
      if (e) throw new Error('Banco de sons do MIDI não abriu');
      try { M.FS.unlink('/sf/gm.sf2'); } catch (x) {}   // já está carregado no sintetizador
    });
    midiProntoPromise.catch(function () { midiProntoPromise = null; });
    return midiProntoPromise;
  }
  // MDX: o PDX (samples) fica ao lado do .mdx, com o nome escrito no cabeçalho
  function mdxNomePdx(u8) {
    var i = 0;
    while (i + 2 < u8.length && !(u8[i] === 0x0D && u8[i + 1] === 0x0A && u8[i + 2] === 0x1A)) i++;
    i += 3;
    var n = '';
    while (i < u8.length && u8[i] !== 0) n += String.fromCharCode(u8[i++]);
    n = n.replace(/\\/g, '/').trim();
    if (n && !/\.pdx$/i.test(n)) n += '.pdx';
    return n;
  }
  function baixarPdx(url, nome) {
    if (!nome || !url) return Promise.resolve(null);
    var base = String(url).split('#')[0].split('?')[0];
    var tentativas = [nome, nome.toUpperCase(), nome.toLowerCase()].filter(function (v, k, a) { return a.indexOf(v) === k; });
    var i = 0;
    function prox() {
      if (i >= tentativas.length) return Promise.resolve(null);
      // biblioteca online: o endereço de verdade vai dentro do caminho (.../u/<endereço>/<nome>); o vizinho é na pasta dele
      var u, on = /^(.*\/u\/)([^\/]+)\/[^\/]*$/.exec(base), rel = tentativas[i++].split('/').map(encodeURIComponent).join('/');
      try {
        if (on) { var de = decodeURIComponent(on[2]); if (/[?#]/.test(de)) return Promise.resolve(null); u = on[1] + encodeURIComponent(new URL(rel, de).href) + '/' + rel.split('/').pop(); }
        else u = new URL(rel, base).href;
      } catch (e) { return prox(); }
      return fetch(u).then(function (r) { return r.ok ? r.arrayBuffer() : prox(); }).then(function (b) { return b && b.byteLength ? new Uint8Array(b) : (b === null ? null : prox()); }).catch(function () { return prox(); });
    }
    return prox();
  }

  // Quando a música usa mais de um chip, os PSG (SN76489, AY-3-8910/YM2149, T6W28, SAA1099, APU do NES,
  // Game Boy, POKEY) aparecem por último: FM e PCM primeiro. Só muda a ordem de exibição (o índice de cada
  // canal continua o mesmo), então mudo/solo e o osciloscópio de cada canal seguem certos.
  var CHIP_PSG = /SN76|PSG|NCR8496|T6W28|AY-?3-?89|AY-?89[13]|YM2149|YM3439|SAA1099|NES APU|2A03|GB DMG|Game ?Boy|POKEY/i;
  function psgPorUltimo(groups) {
    if (!groups || groups.length < 2) return groups;
    var a = [], b = [];
    groups.forEach(function (g) { (CHIP_PSG.test(g.name || '') ? b : a).push(g); });
    return a.length && b.length ? a.concat(b) : groups;
  }

  function makeChipEngine(core, P, cls, ext) {
    var st = { ended: false, own: false, seekTarget: null, seekId: 0 };
    var vgm = null, sidSong = 0, sidFim = 0, mdxPaths = null, nVoices = 0, mute = [], ganho = [], v2mVistas = 0;
    var gain = MOTOR_GANHO[cls] || 1;
    var bufL = 0, bufR = 0, bufN = 0;
    // tira o DC (nível parado fora do zero) que alguns chips deixam no som: o APU do NES no VGM, por exemplo,
    // fica deslocado para baixo e, com o ganho da faixa, o lado de baixo da onda batia no limitador (som estourado).
    // Passa-altas de 1 polo em ~10 Hz: não mexe no grave que se ouve.
    var dcR = 1 - 2 * Math.PI * 10 / SR, dcXL = 0, dcYL = 0, dcXR = 0, dcYR = 0;
    function buffers(n) {
      if (bufN < n) { if (bufL) { M._free(bufL); M._free(bufR); } bufL = M._malloc(n * 4); bufR = M._malloc(n * 4); bufN = n; }
    }
    function fechar() {
      try {
        if (cls === 'vgm') M._rgm_vgm_close(); else if (cls === 'gme') M._rgm_gme_close(); else if (cls === 'xmp') M._rgm_xmp_close();
        else if (cls === 'sid') M._rgm_sid_close(); else if (cls === 'mdx') M._rgm_mdx_close(); else if (cls === 'v2m') M._rgm_v2m_close();
      } catch (e) {}
    }
    // avança até o ponto pedido em passos curtos, sem travar a página (SPC, SID e MDX não pulam direto)
    function avancarAte(ms, passo) {
      var id = ++st.seekId; st.seekTarget = ms;
      (function prox() {
        if (st.seekId !== id || motorAtivo !== eng) return;
        var t0 = Date.now(), pos = eng.posMs();
        try {
          while (Date.now() - t0 < 30) {
            var alvo = Math.min(ms, Math.max(pos, 0) + passo);
            if (cls === 'gme') M._rgm_gme_seek_ms(alvo);
            else if (cls === 'sid') M._rgm_sid_skip_to_ms(alvo);
            else if (cls === 'mdx') { var a = cstr(mdxPaths[0]), b = cstr(mdxPaths[1]); M._rgm_mdx_skip_to_ms(alvo, a, b); M._free(a); M._free(b); }
            pos = alvo;
            if (pos >= ms) { st.seekTarget = null; return; }
          }
        } catch (e) { st.seekTarget = null; return; }
        setTimeout(prox, 0);
      })();
    }
    function aplicarMudos() {
      var i, m = 0;
      if (cls === 'vgm') { for (i = 0; i < nVoices; i++) if (msdk && i >= msdk.v0) msdk.pcm.mudo[i - msdk.v0] = !!mute[i]; else M._rgm_vgm_mute(i, mute[i] ? 1 : 0); return; }
      if (cls === 'xmp') { for (i = 0; i < nVoices; i++) M._rgm_xmp_mute(i, mute[i] ? 1 : 0); return; }
      for (i = 0; i < nVoices && i < 32; i++) if (mute[i]) m |= (1 << i);
      if (cls === 'gme') M._rgm_gme_set_mute_mask(m);
      else if (cls === 'sid') M._rgm_sid_set_mute_mask(m);
      else if (cls === 'mdx') M._rgm_mdx_set_mute_mask(m);
      else if (cls === 'midi') M._rgm_midi_set_mute_mask(m);
      else if (cls === 'v2m') M._rgm_v2m_set_mute_mask(m);
    }
    // volume de cada canal (1 = normal). As bibliotecas guardam o da música anterior: sempre manda todos
    function aplicarGanhos() { var f = M['_rgm_' + cls + '_gain']; for (var i = 0; i < nVoices; i++) if (msdk && i >= msdk.v0) msdk.pcm.ganho[i - msdk.v0] = ganho[i]; else f(i, ganho[i]); }
    function contarVozes() {
      if (cls === 'vgm') { nVoices = M._rgm_vgm_voice_count(); if (msdk) { msdk.v0 = nVoices - msdk.L.SOBRAM; nVoices = msdk.v0 + msdk.pcm.vozes; } }
      else if (cls === 'gme') nVoices = M._rgm_gme_voice_count();
      else if (cls === 'xmp') nVoices = M._rgm_xmp_channels();
      else if (cls === 'sid') nVoices = Math.max(1, M._rgm_sid_chips()) * 3;
      else if (cls === 'mdx') nVoices = M._rgm_mdx_tracks();
      else if (cls === 'midi' || cls === 'v2m') nVoices = 16;
      else nVoices = 0;
      mute = []; ganho = []; v2mVistas = 0; for (var i = 0; i < nVoices; i++) { mute.push(false); ganho.push(1); }
      aplicarGanhos();
    }
    // MUS: procura o fim numa cópia do motor, em passos curtos (a música já toca e a página não para);
    // enquanto não acha, vale o padrão de 2:30
    function procurarFimSid(song) {
      if (!M._rgm_sid_fim_abrir) return;
      var d = st.data;
      var p = memDados(d), e = M._rgm_sid_fim_abrir(p, d.length, song, 360000); M._free(p);
      if (e) return;
      (function passo() {
        if (motorAtivo !== eng || st.data !== d || sidSong + 1 !== song) { M._rgm_sid_fim_fechar(); return; }
        var t0 = Date.now(), r = -1;
        try { while (r < 0 && Date.now() - t0 < 25) r = M._rgm_sid_fim_passo(2); } catch (x) { r = 0; }
        if (r < 0) { setTimeout(passo, 0); return; }
        if (r > 0) { sidFim = r; durMudou(eng); }
      })();
    }
    var xgm = null;   // XGM aberto: { le, raw, ext, n, t }
    var msdk = null;  // .msdk aberto: { L: leitor, raw, pcm: os 8 canais, v0: número do primeiro deles }
    function abrirXgm(t) {
      xgm.t = Math.min(t, xgm.n - 1);
      var v = xgm.le.toVgm(xgm.raw, { ext: xgm.ext, track: xgm.t }), p = memDados(v), e = M._rgm_vgm_open(p, v.length, SR); M._free(p);
      if (e) throw new Error('XGM não abriu (' + e + ')');
      st.data = v; vgm = readVgmHeader(v); contarVozes();
    }
    function abrirSid(song) {
      var p = memDados(st.data), e = M._rgm_sid_open(p, st.data.length, SR, song); M._free(p);
      if (e) throw new Error('SID: ' + (textoMotor(M._rgm_sid_error()) || 'não abriu (' + e + ')'));
    }
    var eng = {
      kind: 'ring', cls: cls, player: null,
      load: function (data, path, url, sub) {
        if (motorAtivo && motorAtivo !== eng && motorAtivo.stop) { try { motorAtivo.stop(); } catch (e) {} }
        motorAtivo = eng;
        st.ended = false; st.seekTarget = null; st.data = data; st.seekId++;
        var p, e;
        if (cls === 'vgm' && viraVgm(ext)) {
          return Promise.all([leitorVgm(ext), gunzipIfNeeded(data)]).then(function (a) {
            if (motorAtivo !== eng) return;
            var x = ext === 'xgz' ? 'xgm' : ext;
            xgm = { le: a[0], raw: a[1], ext: x, n: a[0].tracks(a[1], x), t: 0 };
            return abrirXgm(Math.max(0, sub || 0));
          });
        }
        if (ext === 'msdk') {
          return Promise.all([loadMsdk(), gunzipIfNeeded(data)]).then(function (a) {
            if (motorAtivo !== eng) return;
            var m = a[0].abrir(a[1]), v = a[0].vgm(m), p = memDados(v), e = M._rgm_vgm_open(p, v.length, SR); M._free(p);
            if (e) throw new Error('MSDK não abriu (' + e + ')');
            msdk = { L: a[0], raw: a[1], pcm: new a[0].Pcm(m, SR), v0: 0 };
            st.data = v; vgm = readVgmHeader(v); contarVozes();
          });
        }
        if (cls === 'vgm') {
          p = memDados(data); e = M._rgm_vgm_open(p, data.length, SR); M._free(p);
          if (e) return Promise.reject(new Error('VGM não abriu (' + e + ')'));
          contarVozes();
          return gunzipIfNeeded(data).then(function (raw) { vgm = readVgmHeader(raw) || duracaoLog(raw); });
        }
        if (cls === 'gme') {
          p = memDados(data); e = M._rgm_gme_open(p, data.length, SR);
          st.gmeMem = p;   // o Game Music Emu lê o arquivo direto da memória: só libera ao fechar
          if (e) return Promise.reject(new Error('Arquivo não abriu (' + e + ')'));
          M._rgm_gme_start(Math.max(0, sub || 0));
          contarVozes(); eng.setIndefinite(st.own);
          return Promise.resolve();
        }
        if (cls === 'xmp') {
          p = memDados(data); e = M._rgm_xmp_open(p, data.length, SR); M._free(p);
          if (e) return Promise.reject(new Error('Módulo não abriu (' + e + ')'));
          M._rgm_xmp_set_loops((cur && cur.loops) || 1);
          contarVozes();
          return Promise.resolve();
        }
        if (cls === 'sid') {
          // .mus que não é do Sidplayer do C64 (as 3 vozes terminam no HLT, 01 4F): é o MUS do AdLib (Visual Composer),
          // tocado pelo AdPlug (motor rgx)
          if (ext === 'mus' && !musC64(data)) { var em = new Error('MUS do AdLib'); em.rgMusAdlib = true; return Promise.reject(em); }
          sidSong = Math.max(0, sub || 0);
          try { abrirSid(sidSong + 1); } catch (x) { return Promise.reject(x); }
          // MUS (Sidplayer): a música acaba (o player para no HLT das 3 vozes); acha onde, varrendo só com o 6510
          sidFim = 0;
          if (ext === 'mus') procurarFimSid(sidSong + 1);
          contarVozes();
          return Promise.resolve();
        }
        if (cls === 'v2m') {
          p = memDados(data); e = M._rgm_v2m_open(p, data.length, SR); M._free(p);
          if (e) return Promise.reject(new Error('V2M não abriu (' + e + ')'));
          contarVozes();
          return Promise.resolve();
        }
        if (cls === 'mdx') {
          var nome = (String(path || 'musica.mdx').split('/').pop().replace(/[^\w.\-]+/g, '_')) || 'musica.mdx';
          var pdx = mdxNomePdx(data);
          try { M.FS.mkdir('/mdx'); } catch (x) {}
          try { M.FS.readdir('/mdx').forEach(function (f) { if (f !== '.' && f !== '..') M.FS.unlink('/mdx/' + f); }); } catch (x) {}
          M.FS.writeFile('/mdx/' + nome, data);
          return baixarPdx(url, pdx).then(function (pdxData) {
            if (motorAtivo !== eng) return;
            if (pdxData) M.FS.writeFile('/mdx/' + pdx.split('/').pop(), pdxData);
            else if (pdx) console.warn('MDX: samples (' + pdx + ') não encontrados; tocando sem eles');
            mdxPaths = ['/mdx/' + nome, '/mdx'];
            var a = cstr(mdxPaths[0]), b = cstr(mdxPaths[1]); e = M._rgm_mdx_open(a, b, SR); M._free(a); M._free(b);
            if (e) throw new Error('MDX não abriu (' + e + ')');
            contarVozes();
          });
        }
        // MIDI
        return midiPronto().then(function () {
          p = memDados(data); e = M._rgm_midi_open(p, data.length); M._free(p);
          if (e) throw new Error('MIDI não abriu (' + e + ')');
          contarVozes();
        });
      },
      render: function (l, r, n) {
        if (st.ended || st.seekTarget != null) { l.fill(0); r.fill(0); return { ended: st.ended }; }
        buffers(n);
        var got = 0, fim = false;
        if (cls === 'vgm') got = M._rgm_vgm_render(bufL, bufR, n);
        else if (cls === 'gme') { got = M._rgm_gme_render(bufL, bufR, n); fim = !!M._rgm_gme_ended(); }
        else if (cls === 'xmp') { got = M._rgm_xmp_render(bufL, bufR, n); fim = !!M._rgm_xmp_ended(); }
        else if (cls === 'sid') { got = M._rgm_sid_render(bufL, bufR, n); fim = !got || (!st.own && M._rgm_sid_pos_ms() > (sidFim || 150000)); }
        else if (cls === 'mdx') { got = M._rgm_mdx_render(bufL, bufR, n); fim = !!M._rgm_mdx_ended(); }
        else if (cls === 'v2m') { got = M._rgm_v2m_render(bufL, bufR, n); fim = !got; }
        else { got = M._rgm_midi_render(bufL, bufR, n); fim = !!M._rgm_midi_ended(); }
        var hl = new Float32Array(M.HEAPF32.buffer, bufL, n), hr = new Float32Array(M.HEAPF32.buffer, bufR, n);
        if (msdk && got !== 0) msdk.pcm.render(hl, hr, n);
        var xl = dcXL, yl = dcYL, xr = dcXR, yr = dcYR, k = dcR;
        for (var i = 0; i < n; i++) {
          var a = hl[i], b = hr[i];
          yl = a - xl + k * yl; xl = a; yr = b - xr + k * yr; xr = b;
          l[i] = yl * gain; r[i] = yr * gain;
        }
        dcXL = xl; dcYL = yl; dcXR = xr; dcYR = yr;
        if (fim || (cls === 'vgm' && M._rgm_vgm_ended())) st.ended = true;
        return { ended: st.ended };
      },
      posMs: function () {
        try {
          if (st.seekTarget != null) return st.seekTarget;
          if (cls === 'vgm') return M._rgm_vgm_pos_ms();
          if (cls === 'gme') return M._rgm_gme_pos_ms();
          if (cls === 'xmp') return M._rgm_xmp_pos_ms();
          if (cls === 'sid') return M._rgm_sid_pos_ms();
          if (cls === 'mdx') return M._rgm_mdx_pos_ms();
          if (cls === 'v2m') return M._rgm_v2m_pos_ms();
          return M._rgm_midi_pos_ms();
        } catch (e) { return 0; }
      },
      durInfo: function (loops) {
        if (cls === 'vgm' && vgm) {
          var d = vgm.hasLoop ? vgm.introMs + vgm.loopMs * loops : vgm.totalMs;
          return { durMs: d, own: vgm.hasLoop, report: d + (vgm.hasLoop ? FADE_MS : 0),
                   hasLoop: vgm.hasLoop, introMs: vgm.introMs, loopMs: vgm.loopMs, totalMs: vgm.totalMs };
        }
        var dd = 0;
        try {
          if (cls === 'gme') dd = M._rgm_gme_len(3);
          else if (cls === 'xmp') dd = M._rgm_xmp_length_ms() * loops;
          else if (cls === 'sid') dd = sidFim || 150000;   // o SID não informa a duração: 2:30 por música (o MUS, onde acaba)
          else if (cls === 'mdx') dd = M._rgm_mdx_length_ms();
          else if (cls === 'v2m') dd = M._rgm_v2m_length_ms();
          else if (cls === 'midi') dd = M._rgm_midi_length_ms();
        } catch (e) {}
        if (!dd || dd <= 0) dd = 0;
        var fade = cls === 'gme' ? FADE_MS : 0;
        return { durMs: dd, own: false, report: dd ? dd + fade : 0 };
      },
      // quando a duração é do player (loops medidos, subfaixas), o motor toca sem parar sozinho
      setIndefinite: function (own) {
        st.own = !!own;
        if (cls === 'gme' && M) { try { M._rgm_gme_set_fade(st.own ? -1 : M._rgm_gme_len(3), FADE_MS); } catch (e) {} }
      },
      seek: function (ms) {
        st.ended = false; st.seekId++; st.seekTarget = null;
        ms = Math.max(0, ms || 0);
        if (cls === 'vgm') { M._rgm_vgm_seek_ms(ms); if (msdk) msdk.pcm.seek(ms); }
        else if (cls === 'xmp') M._rgm_xmp_seek_ms(ms);
        else if (cls === 'v2m') M._rgm_v2m_seek_ms(ms);
        else if (cls === 'midi') M._rgm_midi_seek_ms(ms);
        else if (cls === 'gme') { if (ms < eng.posMs()) M._rgm_gme_seek_ms(0); avancarAte(ms, 5000); }
        else if (cls === 'sid') avancarAte(ms, 3000);
        else if (cls === 'mdx') avancarAte(ms, 5000);
        aplicarMudos();
      },
      seeking: function () { return st.seekTarget != null; },
      // osciloscópio por canal (rg-scope-worker.js): formatos em que o motor separa os canais
      scopeInfo: function () {
        if (!/^(vgm|gme|xmp|sid)$/.test(cls) || !st.data) return null;
        return { cls: cls, msdk: msdk ? msdk.raw : null, msdkV: MSDK_V, data: st.data, sub: cls === 'gme' ? (st.track || 0) : cls === 'sid' ? sidSong : 0, loops: (cur && cur.loops) || 1 };
      },
      voices: function () {
        var names = [], groups = [], i;
        if (cls === 'vgm') {
          var g = null;
          for (i = 0; i < nVoices; i++) {
            var ePcm = msdk && i >= msdk.v0, chip = ePcm ? 'MegaSampleDK' : textoMotor(M._rgm_vgm_voice_chip(i)), nm = ePcm ? 'PCM ' + (i - msdk.v0 + 1) : textoMotor(M._rgm_vgm_voice_name(i));
            if (!g || g.name !== chip) { g = { name: chip, voices: [] }; groups.push(g); }
            names.push(nm); g.voices.push({ idx: i, name: nm });
          }
        } else if (cls === 'gme') {
          var sys = textoMotor(M._rgm_gme_type()), gg = { name: sys || 'Chip', voices: [] };
          for (i = 0; i < nVoices; i++) { var vn = textoMotor(M._rgm_gme_voice_name(i)) || ('Ch ' + (i + 1)); names.push(vn); gg.voices.push({ idx: i, name: vn }); }
          if (nVoices) groups.push(gg);
        } else if (cls === 'sid') {
          for (i = 0; i < nVoices; i++) {
            if (i % 3 === 0) groups.push({ name: nVoices > 3 ? 'SID ' + (i / 3 + 1) : 'SID', voices: [] });
            names.push('Voz ' + (i % 3 + 1)); groups[groups.length - 1].voices.push({ idx: i, name: names[i] });
          }
        } else if (cls === 'mdx') {
          for (i = 0; i < nVoices; i++) {
            if (i === 0) groups.push({ name: 'YM2151 (OPM)', voices: [] });
            if (i === 8) groups.push({ name: nVoices === 9 ? 'OKI MSM6258' : 'PCM8', voices: [] });
            names.push(i < 8 ? 'FM ' + (i + 1) : 'PCM ' + (i - 7)); groups[groups.length - 1].voices.push({ idx: i, name: names[i] });
          }
        } else if (cls === 'midi') {
          var usados = M._rgm_midi_used_channels();
          for (i = 0; i < 16; i++) names.push((i === 9 ? 'Bateria' : 'Canal ' + (i + 1)) + (((usados >> i) & 1) ? '' : ' (vazio)'));
        } else if (cls === 'v2m') {
          var g2 = { name: 'Farbrausch V2', voices: [] };
          for (i = 0; i < 16; i++) { names.push('Canal ' + (i + 1)); if (v2mVistas >>> i & 1) g2.voices.push({ idx: i, name: names[i] }); }
          groups.push(g2);
        } else {
          for (i = 0; i < nVoices; i++) names.push('Ch ' + (i + 1));
        }
        return { names: names, mask: mute.map(function (m) { return !m; }), groups: psgPorUltimo(groups) };
      },
      setVoiceMask: function (m) {
        for (var i = 0; i < nVoices && i < m.length; i++) mute[i] = !m[i];
        try { aplicarMudos(); } catch (e) {}
      },
      setVoiceGain: function (g) {
        for (var i = 0; i < nVoices; i++) ganho[i] = typeof g[i] === 'number' ? g[i] : 1;
        try { aplicarGanhos(); } catch (e) {}
      },
      vozesNovas: function () {
        if (cls !== 'v2m' || !nVoices) return false;
        var u = M._rgm_v2m_used() >>> 0; if (u === v2mVistas) return false;
        v2mVistas = u; return true;
      },
      numSubtunes: function () {
        try { if (cls === 'gme') return M._rgm_gme_track_count() || 1; if (cls === 'sid') return M._rgm_sid_songs() || 1; if (xgm) return xgm.n; } catch (e) {}
        return 1;
      },
      subtune: function () {
        try { if (cls === 'gme') return st.track || 0; if (cls === 'sid') return Math.max(0, M._rgm_sid_current() - 1); if (xgm) return xgm.t; } catch (e) {}
        return 0;
      },
      playSubtune: function (i) {
        st.ended = false; st.seekId++; st.seekTarget = null;
        if (cls === 'gme') { st.track = i; M._rgm_gme_start(i); eng.setIndefinite(st.own); aplicarMudos(); return; }
        if (xgm) { if (i === xgm.t) return; var g0 = ganho.slice(), m0 = mute.slice(); M._rgm_vgm_close(); abrirXgm(i); mute = mute.map(function (x, k) { return !!m0[k]; }); aplicarMudos(); eng.setVoiceGain(g0); return; }
        if (cls === 'sid') { if (i === sidSong) return; sidSong = i; M._rgm_sid_select(i + 1); aplicarMudos(); }
      },
      title: function () {
        try {
          if (cls === 'vgm') { var p = cstr('TITLE'), t = textoMotor(M._rgm_vgm_tag(p)); M._free(p); return t; }
          if (cls === 'gme') return textoMotor(M._rgm_gme_text(st.track || 0, 2));
          if (cls === 'xmp') return textoMotor(M._rgm_xmp_title());
          if (cls === 'sid') return textoMotor(M._rgm_sid_info(0));
          if (cls === 'mdx') {
            var q = M._rgm_mdx_title(), a = [];
            for (var k = 0; k < 512 && M.HEAPU8[q + k]; k++) a.push(M.HEAPU8[q + k]);
            try { return new TextDecoder('shift-jis').decode(new Uint8Array(a)).trim(); } catch (e) { return ''; }
          }
        } catch (e) {}
        return '';
      },
      stop: function () {
        st.ended = true; st.seekId++; st.seekTarget = null;
        if (motorAtivo === eng) { fechar(); motorAtivo = null; }
        if (st.gmeMem) { try { M._free(st.gmeMem); } catch (e) {} st.gmeMem = 0; }
      }
    };
    if (cls === 'gme') { var gl = eng.load; eng.load = function (d, pa, u, s) { st.track = Math.max(0, s || 0); if (st.gmeMem) { M._rgm_gme_close(); M._free(st.gmeMem); st.gmeMem = 0; } return gl(d, pa, u, s); }; }
    return eng;
  }

  // ───────────────────────── motor: ASAP (SAP) ─────────────────────────
  var asapModPromise = null;
  function makeSapEngine() {
    if (!asapModPromise) asapModPromise = import(BASE + 'asap.js?v=2');
    var asap = null, mod = null, info = null, song = 0, buf = null, chans = 1, posMs = 0;
    return {
      kind: 'ring',
      load: function (data, path) {
        return asapModPromise.then(function (m) {
          mod = m; asap = new m.ASAP();
          asap.load(fileName(path), data, data.length);
          info = asap.getInfo(); chans = info.getChannels();
          song = info.getDefaultSong();
          asap.playSong(song, -1);
        });
      },
      render: function (l, r, n) {
        if (!buf || buf.length < n * chans * 2) buf = new Uint8Array(n * chans * 2);
        var got = asap.generate(buf, n * chans * 2, mod.ASAPSampleFormat.S16_L_E);
        var frames = Math.floor(got / (2 * chans));
        var dv = new DataView(buf.buffer);
        for (var i = 0; i < frames; i++) {
          var a = dv.getInt16(i * chans * 2, true) / 32768;
          var b = chans > 1 ? dv.getInt16(i * chans * 2 + 2, true) / 32768 : a;
          l[i] = a; r[i] = b;
        }
        for (var j = frames; j < n; j++) { l[j] = 0; r[j] = 0; }
        return { ended: frames < n };
      },
      posMs: function () { try { return asap.getPosition(); } catch (e) { return 0; } },
      durInfo: function (loops) {
        var d = -1, lp = false;
        try { d = info.getDuration(song); lp = info.getLoop(song); } catch (e) {}
        if (d <= 0) return { durMs: DEFAULT_LEN_MS, own: true, report: DEFAULT_LEN_MS + FADE_MS };
        var dd = lp ? d * loops : d;
        return { durMs: dd, own: true, report: dd + (lp ? FADE_MS : 0), hasLoop: lp };
      },
      seek: function (ms) { try { asap.seek(ms); } catch (e) {} },
      voices: function () {
        var n = chans === 2 ? 8 : 4, names = [], mask = [];
        for (var i = 0; i < n; i++) { names.push('Ch ' + (i + 1)); mask.push(true); }
        return { names: names, mask: mask, groups: [{ name: 'POKEY', voices: names.map(function (x, i) { return { idx: i, name: x }; }) }] };
      },
      setVoiceMask: function (m) {
        var bits = 0; for (var i = 0; i < m.length; i++) if (!m[i]) bits |= (1 << i);
        try { asap.mutePokeyChannels(bits & 0xFF); } catch (e) {}
      },
      setVoiceGain: function (g) { try { asap.rgGanhos(g); } catch (e) {} },
      numSubtunes: function () { try { return info.getSongs(); } catch (e) { return 1; } },
      subtune: function () { return song; },
      durations: function () { var a = []; try { for (var i = 0; i < info.getSongs(); i++) a.push(info.getDuration(i)); } catch (e) {} return a; },
      playSubtune: function (i) { song = i; try { asap.playSong(i, -1); } catch (e) {} },
      title: function () { try { return info.getTitle() || ''; } catch (e) { return ''; } },
      stop: function () {}
    };
  }


  // ───────────────────────── motor: SNSF (Super Nintendo, sobre o snsf9x/Snes9x) ─────────────────────────
  // rg-snsf.js/.wasm: fonte em tools/snsf-player. Os arquivos .snsf/.minisnsf podem pedir bibliotecas
  // (_lib, _lib2...): carregadas na ordem do psflib (_lib, depois o próprio arquivo, depois _lib2...).
  var snsfPromise = null;
  function loadSnsf() {
    if (!snsfPromise) snsfPromise = loadScript(BASE + 'rg-snsf.js?v=3').then(function () { return RGSNSF({ print: function () {}, printErr: function () {}, locateFile: function (f) { return BASE + f + '?v=3'; } }); });
    return snsfPromise;
  }
  // PSF e família (SSF, SNSF, PSF...): todos os arquivos na ordem de carga do psflib (_lib, o próprio, _lib2...).
  // Usado pelo motor nativo do programa (o makeSnsfEngine tem a mesma conta dentro dele).
  function psfCadeia(bytes, url, depth) {
    depth = depth || 0;
    if (depth > 10) return Promise.resolve([]);
    var t = psfTags(bytes), list = [], p = Promise.resolve();
    function busca(rel) {
      var u = new URL(rel, new URL(url, location.href)).href;
      return fetch(u).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status + ' (' + fileName(u) + ')'); return r.arrayBuffer(); })
        .then(function (a) { return psfCadeia(new Uint8Array(a), u, depth + 1); });
    }
    if (t._lib) p = p.then(function () { return busca(t._lib).then(function (l) { list = list.concat(l); }); });
    p = p.then(function () { list.push(bytes); });
    for (var i = 2; i < 10; i++) (function (k) { p = p.then(function () { if (t[k]) return busca(t[k]).then(function (l) { list = list.concat(l); }); }); })('_lib' + i);
    return p.then(function () { return list; });
  }
  function psfTags(b) {
    var t = {};
    if (b.length < 16) return t;
    var dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    var at = 16 + dv.getUint32(4, true) + dv.getUint32(8, true);
    if (at + 5 > b.length) return t;
    var head = String.fromCharCode.apply(null, b.subarray(at, at + 5));
    if (head !== '[TAG]') return t;
    var txt;
    try { txt = new TextDecoder('utf-8').decode(b.subarray(at + 5)); } catch (e) { txt = ''; }
    txt.split(/\r?\n/).forEach(function (l) {
      var i = l.indexOf('='); if (i < 1) return;
      var k = l.slice(0, i).trim().toLowerCase(), v = l.slice(i + 1).trim();
      t[k] = (t[k] !== undefined && k !== 'length' && k !== 'fade') ? t[k] + '\n' + v : v;
    });
    return t;
  }
  // RG: o SSF do Saturn usa o mesmo caminho (psflib) com as funções ssf_* do rg-ssf.wasm e 32 canais do SCSP para calar
  var ssfPromise = null;
  function loadSsf() {
    if (!ssfPromise) ssfPromise = loadScript(BASE + 'rg-ssf.js?v=3').then(function () { return RGSSF({ print: function () {}, printErr: function () {}, locateFile: function (f) { return BASE + f + '?v=3'; } }); });
    return ssfPromise;
  }
  // RG: QSF (rg-qsf.wasm) e NCSF (rg-ncsf.wasm) também: as mesmas funções <formato>_begin/_add_psf/_start/_render
  var qsfPromise = null, ncsfPromise = null;
  function loadQsf() {
    if (!qsfPromise) qsfPromise = loadScript(BASE + 'rg-qsf.js?v=2').then(function () { return RGQSF({ print: function () {}, printErr: function () {}, locateFile: function (f) { return BASE + f + '?v=2'; } }); });
    return qsfPromise;
  }
  function loadNcsf() {
    if (!ncsfPromise) ncsfPromise = loadScript(BASE + 'rg-ncsf.js?v=2').then(function () { return RGNCSF({ print: function () {}, printErr: function () {}, locateFile: function (f) { return BASE + f + '?v=2'; } }); });
    return ncsfPromise;
  }
  var psf2Promise = null;
  function loadPsf2() {
    if (!psf2Promise) psf2Promise = loadScript(BASE + 'rg-psf2.js?v=3').then(function () { return RGPSF2({ print: function () {}, printErr: function () {}, locateFile: function (f) { return BASE + f + '?v=3'; } }); });
    return psf2Promise;
  }
  // GSF, USF e 2SF: as mesmas fontes do motor nativo do programa (tools/psfs-player), com os canais separados. O PSF do
  // PlayStation 1 toca no rg-psf2 (o motor é o mesmo). Se um deles não carregar, volta o motor antigo (Wothke)
  var psfsPromise = {};
  function loadPsfs(arq, nome) {
    if (!psfsPromise[arq]) psfsPromise[arq] = loadScript(BASE + arq + '.js?v=1').then(function () { return self[nome]({ print: function () {}, printErr: function () {}, locateFile: function (f) { return BASE + f + '?v=1'; } }); })
      .catch(function (e) { delete psfsPromise[arq]; throw e; });
    return psfsPromise[arq];
  }
  var PSFS = { psx: [loadPsf2, 'psf'], gsf: [function () { return loadPsfs('rg-gsf', 'RGGSF'); }, 'gsf'], n64: [function () { return loadPsfs('rg-usf', 'RGUSF'); }, 'usf_rg'], ds: [function () { return loadPsfs('rg-2sf', 'RG2SF'); }, 'ds'] };
  // [vozes, grupos: [nome do chip, nome das vozes, primeira, quantas]...]
  var PSF_VOZES = {
    ssf: [32], dsf: [64, ['Dreamcast AICA', 'Canal ', 0, 64]], snsf: [8, ['Super Nintendo S-DSP', 'Voz ', 0, 8]], ncsf: [16], ds: [16, ['Nintendo DS SPU', 'Canal ', 0, 16]],
    psf2: [48, ['PlayStation 2 SPU2 · núcleo 0', 'Voz ', 0, 24], ['PlayStation 2 SPU2 · núcleo 1', 'Voz ', 24, 24]], psf: [24, ['PlayStation SPU', 'Voz ', 0, 24]],
    qsf: [19, ['Capcom QSound', 'PCM ', 0, 16], ['Capcom QSound', 'ADPCM ', 16, 3]], usf_rg: [32, ['Nintendo 64 RSP', 'Voz ', 0, 32]],
    gsf: [6, ['Direct Sound', ['PCM A', 'PCM B'], 4, 2], ['GB APU', ['Pulso 1', 'Pulso 2', 'Onda', 'Ruído'], 0, 4]]
  };
  function makeSnsfEngine(M, P) {
    P = P || 'snsf';
    var F = { begin: M['_' + P + '_begin'], add: M['_' + P + '_add_psf'], start: M['_' + P + '_start'], render: M['_' + P + '_render'] };
    var ssf = P === 'ssf', dc = P === 'dsf', ps2 = P === 'psf2', n64 = P === 'usf_rg', VZ = PSF_VOZES[P], nVoz = VZ[0], mask = [], ganho = [], vistas = 0;
    for (var q = 0; q < nVoz; q++) { mask.push(true); ganho.push(1); }
    var tags = {}, durMs = 0, fadeMs = FADE_MS, frames = 0, buf = 0, files = [], nivel = (P === 'gsf' ? 0.76 : 1) / 32768;   // GSF: o nível do motor antigo (os volumes medidos continuam valendo)
    function fetchBytes(u) {
      return fetch(u).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status + ' (' + fileName(u) + ')'); return r.arrayBuffer(); })
        .then(function (a) { return new Uint8Array(a); });
    }
    // monta a lista de arquivos na ordem de carga
    function chain(bytes, url, depth) {
      if (depth > 10) return Promise.resolve([]);
      var t = psfTags(bytes), list = [];
      var p = Promise.resolve();
      if (t._lib) p = p.then(function () {
        var u = new URL(t._lib, new URL(url, location.href)).href;
        return fetchBytes(u).then(function (b) { return chain(b, u, depth + 1); }).then(function (l) { list = list.concat(l); });
      });
      p = p.then(function () { list.push(bytes); });
      for (var i = 2; i < 10; i++) (function (k) {
        p = p.then(function () {
          if (!t[k]) return;
          var u = new URL(t[k], new URL(url, location.href)).href;
          return fetchBytes(u).then(function (b) { return chain(b, u, depth + 1); }).then(function (l) { list = list.concat(l); });
        });
      })('_lib' + i);
      return p.then(function () { return list; });
    }
    function start() {
      F.begin();
      for (var i = 0; i < files.length; i++) {
        var f = files[i], ptr = M._malloc(f.length);
        M.HEAPU8.set(f, ptr);
        var r = F.add(ptr, f.length);
        M._free(ptr);
        if (r) throw new Error(P.toUpperCase() + ' inválido (' + r + ')');
      }
      if (F.start(SR)) throw new Error(P.toUpperCase() + ': não carregou');
      if (nVoz) { setMask(); setGain(); }
      frames = 0;
    }
    function setGain() { var f = M['_' + P + '_ganho']; for (var i = 0; i < nVoz; i++) f(i, ganho[i]); }
    function setMask() {
      if (ps2) { var c0 = 0, c1 = 0; for (var j = 0; j < 24; j++) { if (!mask[j]) c0 |= (1 << j); if (!mask[24 + j]) c1 |= (1 << j); } M._psf2_mute(c0 >>> 0, c1 >>> 0); return; }   // dois núcleos de 24 vozes
      if (dc) { var d0 = 0, d1 = 0; for (var q2 = 0; q2 < 32; q2++) { if (!mask[q2]) d0 |= (1 << q2); if (!mask[32 + q2]) d1 |= (1 << q2); } M._dsf_mute(d0 >>> 0, d1 >>> 0); return; }   // AICA: 64 canais
      var b = 0; for (var i = 0; i < nVoz; i++) if (!mask[i]) b |= (1 << i); M['_' + P + '_mute'](b >>> 0);
    }
    return {
      kind: 'ring',
      load: function (data, path, url) {
        if (dc && !(data && data.length > 4 && data[0] === 0x50 && data[1] === 0x53 && data[2] === 0x46 && data[3] === 0x12)) {   // 'PSF' 0x12
          var e0 = new Error('não é DSF do Dreamcast'); e0.rgNaoPsf = true; return Promise.reject(e0);
        }
        tags = psfTags(data);
        return chain(data, url, 0).then(function (l) {
          files = l;
          start();
          if (!buf) buf = M._malloc(CHUNK * 4);
          durMs = parseTime(tags.length || '') || DEFAULT_LEN_MS;
          fadeMs = tags.fade !== undefined ? parseTime(tags.fade) : FADE_MS;
        });
      },
      render: function (l, r, n) {
        var done = 0;
        while (done < n) {
          var k = Math.min(CHUNK, n - done);
          F.render(buf, k);
          var h = M.HEAP16, o = buf >> 1;
          for (var i = 0; i < k; i++) { l[done + i] = h[o + 2 * i] * nivel; r[done + i] = h[o + 2 * i + 1] * nivel; }
          done += k;
        }
        frames += n;
        return { ended: false };
      },
      posMs: function () { return frames * 1000 / SR; },
      durInfo: function () { return { durMs: durMs, own: true, report: durMs + fadeMs, fadeMs: fadeMs }; },
      seek: function (ms) {          // recomeça e emula sem tocar até o ponto (o Snes9x roda bem mais rápido que o tempo real)
        start();
        var alvo = Math.floor(Math.max(0, ms) * SR / 1000);
        while (frames < alvo) { var k = Math.min(CHUNK, alvo - frames); F.render(buf, k); frames += k; }
      },
      voices: function () {
        var nm = mask.map(function (v, i) { return (ssf ? 'SCSP ' : 'Canal ') + (i + 1); }), gs = VZ.slice(1).map(function (g) {
          var o = { name: g[0], voices: [] };
          for (var k = 0; k < g[3]; k++) { var i = g[2] + k; nm[i] = typeof g[1] === 'string' ? g[1] + (k + 1) : g[1][k]; if (!n64 || vistas >>> i & 1) o.voices.push({ idx: i, name: nm[i] }); }
          return o;
        });
        if (P === 'qsf') gs = [{ name: gs[0].name, voices: gs[0].voices.concat(gs[1].voices) }];
        return { names: nm, mask: mask.slice(), groups: gs };
      },
      setVoiceMask: function (m) { if (!nVoz) return; for (var i = 0; i < nVoz; i++) mask[i] = m[i] !== false; setMask(); },
      setVoiceGain: function (g) { for (var i = 0; i < nVoz; i++) ganho[i] = typeof g[i] === 'number' ? g[i] : 1; setGain(); },
      // N64: as vozes saem do programa de som do jogo; aparecem conforme tocam pela primeira vez
      vozesNovas: function () { if (!n64) return false; var u = M._usf_rg_usadas() >>> 0; if ((u | vistas) >>> 0 === vistas) return false; vistas = (vistas | u) >>> 0; return true; },
      numSubtunes: function () { return 1; },
      subtune: function () { return 0; },
      durations: function () { return [durMs]; },
      playSubtune: function () {},
      title: function () { return tags.title || ''; },
      stop: function () {}
    };
  }

  // ───────────────────────── motor: Furnace (projetos de tracker) ─────────────────────────
  // rg-furnace.js/.wasm: o motor do Furnace do fork, sem interface (src/rgplayer.cpp, build com -DRG_PLAYER=ON).
  // Toca tudo o que o Furnace abre; cada chip é emulado como no Tracker do blog.
  var furPromise = null;
  var FUR_V = 32;   // sobe a cada motor novo: vale para o .js e o .wasm (separados, o navegador ficava com o .wasm velho)
  function loadFur() {
    if (!furPromise) furPromise = loadScript(BASE + 'rg-furnace.js?v=' + FUR_V).then(function () {
      return RGFUR({ print: function () {}, printErr: function () {}, locateFile: function (f) { return BASE + (f === 'furnace.wasm' ? 'rg-furnace.wasm' : f) + '?v=' + FUR_V; } });
    }).then(function (M) {
      if (!M._rgf_init(SR)) throw new Error('Furnace: não iniciou');
      return M;
    });
    return furPromise;
  }
  function makeFurEngine(M) {
    var L = 0, R = 0, cap = 0, frames = 0, info = null, mask = [], ganho = [], names = [], sub = 0, nsub = 1, arq = null, arqNome = '';
    function bufs(n) {
      if (n <= cap) return;
      if (L) { M._free(L); M._free(R); }
      cap = n; L = M._malloc(n * 4); R = M._malloc(n * 4);
    }
    function medir() {
      var p = M._malloc(24);
      M._rgf_times(p);
      var t = M.HEAPF64.subarray(p >> 3, (p >> 3) + 3);
      var tot = t[0], ls = t[1], lp = t[2] > 0;
      M._free(p);
      if (!(tot > 0)) return { durMs: DEFAULT_LEN_MS, hasLoop: false };
      if (!lp || ls >= tot) return { durMs: tot, hasLoop: false };
      return { durMs: tot, hasLoop: true, introMs: ls, loopMs: tot - ls, totalMs: tot };
    }
    function prepara() {
      frames = 0;
      info = medir();
      var n = M._rgf_channels();
      var m0 = mask, g0 = ganho; names = []; mask = []; ganho = [];
      for (var i = 0; i < n; i++) { names.push(M.UTF8ToString(M._rgf_channel_name(i))); mask.push(m0.length === n ? m0[i] : true); ganho.push(g0.length === n ? g0[i] : 1); if (!mask[i]) M._rgf_mute(i, 1); if (ganho[i] !== 1) M._rgf_gain(i, ganho[i]); }   // (outra subfaixa: continua como estava)
    }
    return {
      kind: 'ring',
      load: function (data, path) {
        var p = M._malloc(data.length);
        M.HEAPU8.set(data, p);
        var nm = M._malloc(256), nome = fileName(path || 'x.fur').slice(-200);
        M.stringToUTF8 ? M.stringToUTF8(nome, nm, 256) : (function () { for (var i = 0; i < nome.length; i++) M.HEAPU8[nm + i] = nome.charCodeAt(i) & 255; M.HEAPU8[nm + nome.length] = 0; })();
        var ok = M._rgf_load(p, data.length, nm);
        M._free(p); M._free(nm);
        if (!ok) throw new Error('Furnace: ' + M.UTF8ToString(M._rgf_error()));
        nsub = Math.max(1, M._rgf_subsongs()); sub = 0; arq = data; arqNome = nome;
        prepara();
      },
      render: function (l, r, n) {
        var done = 0;
        bufs(CHUNK);
        while (done < n) {
          var k = Math.min(CHUNK, n - done);
          M._rgf_render(L, R, k);
          var h = M.HEAPF32, a = L >> 2, b = R >> 2;
          for (var i = 0; i < k; i++) { l[done + i] = h[a + i]; r[done + i] = h[b + i]; }
          done += k;
        }
        frames += n;
        return { ended: false };
      },
      posMs: function () { return frames * 1000 / SR; },
      durInfo: function (loops) {
        if (!info || !info.hasLoop) return { durMs: info ? info.durMs : DEFAULT_LEN_MS, own: true, report: (info ? info.durMs : DEFAULT_LEN_MS) + FADE_MS };
        var d = info.introMs + info.loopMs * loops;
        return { durMs: d, own: true, report: d + FADE_MS, hasLoop: true, introMs: info.introMs, loopMs: info.loopMs, totalMs: info.totalMs };
      },
      seek: function (ms) {          // o motor avança os tiques sem gerar som (rápido) e volta a tocar dali
        var got = M._rgf_seek(Math.max(0, ms));
        for (var i = 0; i < mask.length; i++) if (!mask[i]) M._rgf_mute(i, 1);   // o salto religa os canais no motor
        frames = Math.round(got * SR / 1000);
      },
      // osciloscópio por canal: o Worker abre o mesmo motor e tira a onda de todos os canais numa passada
      scopeInfo: function () { return arq && M._rgf_scope_render ? { cls: 'fur', data: arq, nome: arqNome, sub: sub, loops: 1, v: FUR_V } : null; },
      voices: function () {
        var sys = M.UTF8ToString(M._rgf_info(3)) || 'Furnace';
        return { names: names.slice(), mask: mask.slice(), chips: M.UTF8ToString(M._rgf_info(6)).split('|').filter(Boolean), groups: [{ name: sys, voices: names.map(function (x, i) { return { idx: i, name: x }; }) }] };
      },
      setVoiceMask: function (m) { for (var i = 0; i < mask.length; i++) { var v = m[i] !== false; if (v !== mask[i]) { mask[i] = v; M._rgf_mute(i, v ? 0 : 1); } } },
      setVoiceGain: function (g) { for (var i = 0; i < ganho.length; i++) { ganho[i] = typeof g[i] === 'number' ? g[i] : 1; M._rgf_gain(i, ganho[i]); } },
      numSubtunes: function () { return nsub; },
      subtune: function () { return sub; },
      durations: function () { return [info ? (info.hasLoop ? info.introMs + info.loopMs : info.durMs) : 0]; },
      playSubtune: function (i) { if (i >= 0 && i < nsub) { M._rgf_subsong(i); sub = i; prepara(); } },
      title: function () {
        var t = M.UTF8ToString(M._rgf_info(0)), a = M.UTF8ToString(M._rgf_info(1));
        return t ? (a ? a + ' - ' + t : t) : '';
      },
      stop: function () {}
    };
  }

  // ───────────────────────── motor: rgx (formatos extras) ─────────────────────────
  // rg-extra.js/.wasm: AdPlug, AtariAudio, ayumi + pt3player, pmdmini, HivelyTracker, libpxtone, organya.h e klystron
  // num só motor (fontes em tools/rgx; o programa compila as mesmas). Arquivos de apoio (bancos do ROL, amostras do PMD)
  // vêm pelos "files" do gadget, com o nome.
  var rgxPromise = null;
  function loadRgx() {
    if (!rgxPromise) rgxPromise = loadScript(BASE + 'rg-extra.js?v=10').then(function () {
      return RGX({ print: function () {}, printErr: function () {}, locateFile: function (f) { return BASE + f + '?v=10'; } });
    });
    return rgxPromise;
  }
  // rg-raros.wasm (tools/rgx/rgy.cpp): as mesmas funções do rg-extra, para os formatos raros
  var rarosPromise = null;
  function loadRaros() {
    if (!rarosPromise) rarosPromise = loadScript(BASE + 'rg-raros.js?v=3').then(function () {
      return RGRAROS({ print: function () {}, printErr: function () {}, locateFile: function (f) { return BASE + f + '?v=3'; } });
    }).catch(function (e) { rarosPromise = null; throw e; });
    return rarosPromise;
  }
  // Música em vários arquivos (mdat.x + smpl.x, música + instrumentos...): o motor responde "FALTA:nomes"; aqui eles são
  // buscados na mesma pasta e tudo vai num bloco só ("RGPK"). tenta(bytes) → Promise; rejeita com a mensagem do motor.
  function comAcompanhantes(data, nome, url, tenta) {
    var tem = [], pedidos = {}, volta = 0, enc = new TextEncoder();
    function bloco(fim) {
      var l = [[enc.encode(nome), data]].concat(tem), n = 5; l.forEach(function (x) { n += 8 + x[0].length + x[1].length; });
      var o = new Uint8Array(n), dv = new DataView(o.buffer), p = 5; o.set([82, 71, 80, 75, fim ? 1 : 0]);
      l.forEach(function (x) { dv.setUint32(p, x[0].length, true); dv.setUint32(p + 4, x[1].length, true); o.set(x[0], p + 8); o.set(x[1], p + 8 + x[0].length); p += 8 + x[0].length + x[1].length; });
      return o;
    }
    function passo(b) {
      return Promise.resolve().then(function () { return tenta(b); }).catch(function (e) {
        var t = String(e && e.message || e), k = t.indexOf('FALTA:'); if (k < 0) throw e;
        var nomes = t.slice(k + 6).split('\n').map(function (x) { return x.trim(); }).filter(function (x) { return x && !pedidos[x.toLowerCase()]; });
        nomes.forEach(function (x) { pedidos[x.toLowerCase()] = 1; });
        var antes = tem.length, fila = nomes.slice(0, 40);
        function um() { var x = fila.shift(); return !x ? null : baixarPdx(url, x).then(function (a) { if (a) tem.push([enc.encode(x.split(/[\/\\]/).pop()), a]); return um(); }); }
        return Promise.all([um(), um(), um(), um(), um(), um()]).then(function () { return passo(bloco(tem.length === antes || ++volta > 5)); });
      });
    }
    return passo(data);
  }
  function rgxStr(M, s) { var n = M.lengthBytesUTF8(s) + 1, p = M._malloc(n); M.stringToUTF8(s, p, n); return p; }
  function makeRgxEngine(M, raro) {
    var buf = 0, frames = 0, info = null, mask = [], ganho = [], nsub = 1, sub = 0;
    function prepara() {
      frames = 0;
      var p = M._rgx_info(sub) >> 3, h = M.HEAPF64;
      info = { durMs: h[p], introMs: h[p + 1], loopMs: h[p + 2], hasLoop: h[p + 3] > 0 };
      var n = M._rgx_voices(); if (mask.length !== n) { mask = []; ganho = []; for (var i = 0; i < n; i++) { mask.push(true); ganho.push(1); } }
      aplica();
    }
    function aplica() { var b = 0; for (var i = 0; i < mask.length && i < 32; i++) if (!mask[i]) b |= (1 << i); M._rgx_mute(b >>> 0); for (i = 0; i < ganho.length && i < 32; i++) M._rgx_gain(i, ganho[i]); }
    return {
      kind: 'ring',
      load: function (data, path, url, sub_, fica) {   // fica: os arquivos de apoio já foram postos
        // arquivos de apoio da mesma pasta (bancos de instrumentos): o MUS/IMS do AdLib usa o .snd/.tim/.tbr de mesmo nome
        // ou timbres.snd (e os .bnk no IMS); o ROL, standard.bnk. os que não existem ficam de fora
        if (!fica) M._rgx_clear_files();
        if (raro) return comAcompanhantes(data, fileName(path || 'musica'), url, function (b) {
          var nm = rgxStr(M, fileName(path || 'musica').slice(-200)), p = M._malloc(b.length); M.HEAPU8.set(b, p); if (!fica) M._rgx_clear_files();
          var r = M._rgx_open(nm, p, b.length, SR); M._free(p); M._free(nm);
          if (r) throw new Error(M.UTF8ToString(M._rgx_str(4)) || 'Formato não suportado');
          if (!buf) buf = M._malloc(CHUNK * 4);
          nsub = Math.max(1, M._rgx_tracks()); sub = 0; prepara();
        });
        var nome = fileName(path || 'musica'), base = nome.replace(/\.[^.]*$/, ''), ex = (nome.split('.').pop() || '').toLowerCase();
        var apoio = /^(mus|mdy|ims)$/.test(ex) ? [base + '.snd', base + '.tim', base + '.tbr', 'timbres.snd', 'TIMBRES.SND', 'timbres.tim', 'implay.bnk', 'standard.bnk']
          : ex === 'rol' ? ['standard.bnk', 'STANDARD.BNK'] : [];
        var pasta = String(url || '').replace(/[?#].*$/, '').replace(/[^\/]*$/, '');
        if (!apoio.length || !pasta) return abre();
        return Promise.all(apoio.map(function (n) {
          return fetch(pasta + encodeURIComponent(n)).then(function (r) { return r.ok ? r.arrayBuffer() : null; }).then(function (b) {
            if (!b || !b.byteLength) return;
            var pn = rgxStr(M, n), pd = M._malloc(b.byteLength); M.HEAPU8.set(new Uint8Array(b), pd);
            M._rgx_add_file(pn, pd, b.byteLength); M._free(pn); M._free(pd);
          }, function () {});
        })).then(abre);
        function abre() {
        var nm = rgxStr(M, fileName(path || 'musica').slice(-200)), p = M._malloc(data.length);
        M.HEAPU8.set(data, p);
        var r = M._rgx_open(nm, p, data.length, SR);
        M._free(p); M._free(nm);
        if (r) throw new Error(M.UTF8ToString(M._rgx_str(4)) || 'Formato não suportado');
        if (!buf) buf = M._malloc(CHUNK * 4);
        nsub = Math.max(1, M._rgx_tracks()); sub = 0;
        prepara();
        }
      },
      render: function (l, r, n) {
        var done = 0;
        while (done < n) {
          var k = Math.min(CHUNK, n - done);
          M._rgx_render(buf, k);
          var h = M.HEAP16, o = buf >> 1;
          for (var i = 0; i < k; i++) { l[done + i] = h[o + 2 * i] / 32768; r[done + i] = h[o + 2 * i + 1] / 32768; }
          done += k;
        }
        frames += n;
        return { ended: !!M._rgx_ended() };
      },
      posMs: function () { return frames * 1000 / SR; },
      durInfo: function (loops) {
        if (!info || !(info.durMs > 0)) return { durMs: DEFAULT_LEN_MS, own: true, report: DEFAULT_LEN_MS + FADE_MS };
        if (!info.hasLoop) return { durMs: info.durMs, own: true, report: info.durMs };
        var d = info.introMs + info.loopMs * Math.max(1, loops || 1);
        return { durMs: d, own: true, report: d + FADE_MS, hasLoop: true, introMs: info.introMs, loopMs: info.loopMs, totalMs: info.durMs };
      },
      seek: function (ms) { M._rgx_seek(Math.max(0, ms)); frames = Math.round(Math.max(0, ms) * SR / 1000); },
      voices: function () {
        var g = M.UTF8ToString(M._rgx_str(3)) || M.UTF8ToString(M._rgx_str(2)), names = [];
        for (var i = 0; i < mask.length; i++) names.push(M.UTF8ToString(M._rgx_voice_name(i)));
        return { names: names, mask: mask.slice(), groups: names.length ? [{ name: g, voices: names.map(function (x, i) { return { idx: i, name: x }; }) }] : [] };
      },
      setVoiceMask: function (m) { for (var i = 0; i < mask.length; i++) mask[i] = m[i] !== false; aplica(); },
      setVoiceGain: function (g) { for (var i = 0; i < ganho.length; i++) ganho[i] = typeof g[i] === 'number' ? g[i] : 1; aplica(); },
      numSubtunes: function () { return nsub; },
      subtune: function () { return sub; },
      durations: function () { return [info ? (info.hasLoop ? info.introMs + info.loopMs : info.durMs) : 0]; },
      playSubtune: function (i) { if (i >= 0 && i < nsub) { sub = i; M._rgx_set_track(i); prepara(); } },
      title: function () {
        var t = M.UTF8ToString(M._rgx_str(0)), a = M.UTF8ToString(M._rgx_str(1));
        return t ? (a ? a + ' - ' + t : t) : '';
      },
      stop: function () {}
    };
  }

  // ───────────────────────── motor: bytebeat ─────────────────────────
  // .bytebeat: texto com a fórmula (em JavaScript, função de t), e opcionalmente linhas "rate=8000" e
  // "mode=bytebeat|signed|floatbeat|funcbeat"; ou um link do editor do dollchan (#v3b64...). A fórmula roda numa página
  // isolada (iframe sem a origem do site), que devolve blocos de amostras por mensagem; aqui elas ficam numa fila.
  function bytebeatLer(txt) {
    var cfg = { code: '', rate: 8000, mode: 'bytebeat' }, linhas = [];
    var url = /#v3b64([A-Za-z0-9+\/=_-]+)/.exec(txt);
    if (url) {
      var b = atob(url[1].replace(/-/g, '+').replace(/_/g, '/')), u = new Uint8Array(b.length);
      for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
      return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text().then(function (j) {
        var o = JSON.parse(j);
        var md = String(o.mode || 'Bytebeat').toLowerCase();
        return { code: o.code || '', rate: +o.sampleRate || 8000, mode: md.indexOf('float') >= 0 ? 'floatbeat' : md.indexOf('func') >= 0 ? 'funcbeat' : md.indexOf('signed') >= 0 ? 'signed' : 'bytebeat' };
      });
    }
    String(txt).split(/\r?\n/).forEach(function (l) {
      var m = /^\s*(rate|samplerate|sample_rate|mode)\s*[=:]\s*(\S+)\s*$/i.exec(l);
      if (m) { if (/mode/i.test(m[1])) cfg.mode = m[2].toLowerCase(); else cfg.rate = parseFloat(m[2]) || 8000; }
      else linhas.push(l);
    });
    cfg.code = linhas.join('\n').trim();
    return Promise.resolve(cfg);
  }
  function makeBytebeatEngine() {
    var fr = null, fila = [], filaN = 0, frames = 0, pedido = false, cfg = null, erro = '', t0 = 0, gen = 0;
    var GERADOR = '<script>var f=null,cfg=null;' +
      'onmessage=function(e){var m=e.data;try{if(m.op==="init"){cfg=m;var c=m.code;' +
      'with(Math){f=m.mode==="funcbeat"?(new Function(c))():new Function("t","with(Math){return ("+c+"\\n)}")}' +
      'parent.postMessage({op:"ok",g:m.g},"*");}' +
      'else if(m.op==="run"){var n=m.n,L=new Float32Array(n),R=new Float32Array(n),st=cfg.rate/cfg.sr,ts=m.t;' +
      'for(var i=0;i<n;i++){var tt=Math.floor((ts+i)*st),v=cfg.mode==="funcbeat"?f(tt/cfg.rate,cfg.rate):f(tt),a,b;' +
      'if(Array.isArray(v)){a=v[0];b=v[1]}else{a=b=v}' +
      'if(cfg.mode==="floatbeat"||cfg.mode==="funcbeat"){a=Math.max(-1,Math.min(1,+a||0));b=Math.max(-1,Math.min(1,+b||0))}' +
      'else if(cfg.mode==="signed"){a=(((a|0)+128)&255)/127.5-1;b=(((b|0)+128)&255)/127.5-1}' +
      'else{a=((a|0)&255)/127.5-1;b=((b|0)&255)/127.5-1}L[i]=a;R[i]=b}' +
      'parent.postMessage({op:"pcm",g:m.g,L:L,R:R},"*",[L.buffer,R.buffer]);}}catch(x){parent.postMessage({op:"erro",g:m.g,msg:String(x&&x.message||x)},"*")}}' +
      '<\/script>';
    function ouvir(e) {
      if (!fr || e.source !== fr.contentWindow) return;
      var m = e.data; if (!m || m.g !== gen) return;
      if (m.op === 'pcm') { fila.push(m); filaN += m.L.length; pedido = false; }
      else if (m.op === 'erro') { erro = m.msg; pedido = false; }
    }
    function pede() {
      if (pedido || !fr || erro) return;
      if (filaN > SR * 2) return;
      pedido = true; fr.contentWindow.postMessage({ op: 'run', g: gen, t: t0, n: SR / 2 | 0 }, '*'); t0 += SR / 2 | 0;
    }
    function inicia(desde) {
      gen++; fila = []; filaN = 0; pedido = false; erro = ''; t0 = desde || 0;
      return new Promise(function (ok, no) {
        var g = gen, tm = setTimeout(function () { no(new Error('Bytebeat: a fórmula não respondeu')); }, 4000);
        function pronto(e) {
          if (!fr || e.source !== fr.contentWindow || !e.data || e.data.g !== g) return;
          if (e.data.op === 'ok') { window.removeEventListener('message', pronto); clearTimeout(tm); pede(); ok(); }
          else if (e.data.op === 'erro') { window.removeEventListener('message', pronto); clearTimeout(tm); no(new Error('Bytebeat: ' + e.data.msg)); }
        }
        window.addEventListener('message', pronto);
        fr.contentWindow.postMessage({ op: 'init', g: g, code: cfg.code, mode: cfg.mode, rate: cfg.rate, sr: SR }, '*');
      });
    }
    return {
      kind: 'ring',
      load: function (data) {
        var txt = new TextDecoder('utf-8').decode(data);
        return bytebeatLer(txt).then(function (c) {
          cfg = c; if (!cfg.code) throw new Error('Bytebeat: arquivo sem fórmula');
          fr = document.createElement('iframe');
          fr.setAttribute('sandbox', 'allow-scripts'); fr.style.display = 'none'; fr.srcdoc = GERADOR;
          window.addEventListener('message', ouvir);
          return new Promise(function (ok) { fr.onload = ok; document.body.appendChild(fr); });
        }).then(function () { return inicia(0); });
      },
      render: function (l, r, n) {
        var done = 0;
        while (done < n && fila.length) {
          var b = fila[0], k = Math.min(n - done, b.L.length - (b.o || 0)), o = b.o || 0;
          for (var i = 0; i < k; i++) { l[done + i] = b.L[o + i] * 0.8; r[done + i] = b.R[o + i] * 0.8; }
          done += k; b.o = o + k; filaN -= k;
          if (b.o >= b.L.length) fila.shift();
        }
        for (; done < n; done++) { l[done] = 0; r[done] = 0; }
        frames += n; pede();
        return { ended: false };
      },
      posMs: function () { return frames * 1000 / SR; },
      durInfo: function () { return { durMs: DEFAULT_LEN_MS, own: true, report: DEFAULT_LEN_MS + FADE_MS }; },
      seek: function (ms) { frames = Math.round(Math.max(0, ms) * SR / 1000); inicia(frames); },
      voices: function () { return { names: [], mask: [], groups: [] }; },
      setVoiceMask: function () {},
      numSubtunes: function () { return 1; },
      subtune: function () { return 0; },
      durations: function () { return [0]; },
      playSubtune: function () {},
      title: function () { return ''; },
      stop: function () { window.removeEventListener('message', ouvir); if (fr && fr.parentNode) fr.parentNode.removeChild(fr); fr = null; }
    };
  }

  // ───────────────────────── motor: AHX (Amiga, Abyss' Highest eXperience) ─────────────────────────
  // O replayer (ahx.js) só calcula o estado dos 4 canais a cada quadro do Amiga (50 Hz);
  // a mistura é feita aqui, em estéreo como no Amiga (canais 1 e 4 à esquerda, 2 e 3 à direita,
  // com um pouco de cada lado para não cansar no fone).
  var ahxPromise = null;
  function loadAhx() {
    if (!ahxPromise) ahxPromise = loadScript(BASE + 'ahx.js?v=1');
    return ahxPromise;
  }
  function makeAhxEngine() {
    var song = null, pl = null, frameLen = 0, fl = null, fr = null, fill = 0, fpos = 0;
    var pos = [0, 0, 0, 0], mask = [true, true, true, true], ganho = [1, 1, 1, 1], irqs = 0, info = null;
    var PAN = [0.8, 0.2, 0.2, 0.8];           // parte que vai para a esquerda, por canal
    var waves = null;
    function novoPlayer() {
      var p = AHXPlayer(waves); p.InitSong(song); p.InitSubsong(0); return p;
    }
    function irqMs() { return 20 / (song.SpeedMultiplier || 1); }
    // Simula a música sem gerar som para achar a introdução e o tamanho do loop
    function medir() {
      var p = novoPlayer(), n = 0, max = Math.round(15 * 60 * 1000 / irqMs()), loopIrq = -1;
      var restart = song.Restart || 0;
      while (n < max) {
        if (loopIrq < 0 && p.PosNr === restart && p.NoteNr === 0 && p.GetNewPosition) loopIrq = n;
        p.PlayIRQ(); n++;
        if (p.SongEndReached) break;
      }
      var total = n * irqMs();
      if (n >= max || total <= 0) return { durMs: DEFAULT_LEN_MS, hasLoop: false, introMs: 0, loopMs: 0, totalMs: DEFAULT_LEN_MS };
      var intro = loopIrq > 0 ? loopIrq * irqMs() : 0;
      return { hasLoop: true, introMs: intro, loopMs: Math.max(1, total - intro), totalMs: total };
    }
    function quadro() {          // gera 1 quadro do Amiga (1/50 s) em fl/fr
      var per = Math.floor(frameLen / song.SpeedMultiplier), k = 0;
      for (var i = 0; i < frameLen; i++) { fl[i] = 0; fr[i] = 0; }
      for (var f = 0; f < song.SpeedMultiplier; f++) {
        pl.PlayIRQ(); irqs++;
        var n = (f === song.SpeedMultiplier - 1) ? frameLen - k : per;
        for (var v = 0; v < 4; v++) {
          var vo = pl.Voices[v], vol = vo.VoiceVolume, prd = vo.VoicePeriod, buf = vo.VoiceBuffer;
          if (!vol || !prd || !mask[v] || !buf || !buf.length) continue;
          var delta = Math.floor(3579545.25 / prd * 65536 / SR), p = pos[v], lim = buf.length << 16;
          vol *= ganho[v];
          var gl = PAN[v] * vol / 64, gr = (1 - PAN[v]) * vol / 64;
          for (var i = 0; i < n; i++) {
            if (p >= lim) p -= lim;
            var smp = buf[p >> 16] | 0;
            fl[k + i] += smp * gl; fr[k + i] += smp * gr;
            p += delta;
          }
          pos[v] = p;
        }
        k += n;
      }
      for (var j = 0; j < frameLen; j++) { fl[j] /= 320; fr[j] /= 320; }   // folga para não estourar
      fill = frameLen; fpos = 0;
    }
    return {
      kind: 'ring',
      load: function (data) {
        var str = '';
        for (var i = 0; i < data.length; i += 8192) str += String.fromCharCode.apply(null, data.subarray(i, i + 8192));
        var ds = new dataType(); ds.data = str;
        song = new AHXSong(); song.InitSong(ds);
        if (!song.PositionNr || !song.Positions.length) throw new Error('AHX inválido');
        waves = waves || new AHXWaves();
        pl = novoPlayer();
        frameLen = Math.round(SR / 50); fl = new Float32Array(frameLen); fr = new Float32Array(frameLen);
        fill = 0; fpos = 0; irqs = 0; pos = [0, 0, 0, 0];
        info = medir();
      },
      render: function (l, r, n) {
        for (var i = 0; i < n; i++) {
          if (fpos >= fill) quadro();
          l[i] = fl[fpos]; r[i] = fr[fpos]; fpos++;
        }
        return { ended: false };
      },
      posMs: function () { return irqs * irqMs(); },
      durInfo: function (loops) {
        if (!info.hasLoop) return { durMs: info.durMs, own: true, report: info.durMs + FADE_MS };
        var d = info.introMs + info.loopMs * loops;
        return { durMs: d, own: true, report: d + FADE_MS, hasLoop: true, introMs: info.introMs, loopMs: info.loopMs, totalMs: info.totalMs };
      },
      seek: function (ms) {          // AHX é leve: refaz do começo sem gerar som até o ponto pedido
        pl = novoPlayer(); irqs = 0; pos = [0, 0, 0, 0]; fill = 0; fpos = 0;
        var alvo = Math.floor(Math.max(0, ms) / irqMs());
        while (irqs < alvo) { pl.PlayIRQ(); irqs++; }
      },
      voices: function () {
        var names = ['Ch 1', 'Ch 2', 'Ch 3', 'Ch 4'];
        return { names: names, mask: mask.slice(), groups: [{ name: 'Paula (AHX)', voices: names.map(function (x, i) { return { idx: i, name: x }; }) }] };
      },
      setVoiceMask: function (m) { for (var i = 0; i < 4; i++) mask[i] = m[i] !== false; },
      setVoiceGain: function (g) { for (var i = 0; i < 4; i++) ganho[i] = typeof g[i] === 'number' ? g[i] : 1; },
      numSubtunes: function () { return 1; },
      subtune: function () { return 0; },
      durations: function () { return [info ? (info.hasLoop ? info.introMs + info.loopMs : info.durMs) : 0]; },
      playSubtune: function () {},
      title: function () { return (song && song.Name) || ''; },
      stop: function () {}
    };
  }

  // ───────────────────────── motor: libopenmpt (MPTM e módulos que o libxmp não abre) ─────────────────────────
  // libopenmpt.js é o build WebAssembly do libopenmpt do pacote chiptune3 (DrSnuggles, licença MIT).
  // rg-mpt.js/.wasm (tools/mpt-player): o libopenmpt das fontes do programa, com os canais separados (calar e volume).
  // O libopenmpt.js fica de reserva.
  var omptPromise = null, mptPromise = null;
  function loadOmpt() {
    if (!mptPromise) mptPromise = loadScript(BASE + 'rg-mpt.js?v=2').then(function () { return RGMPT({ print: function () {}, printErr: function () {}, locateFile: function (f) { return BASE + f + '?v=2'; } }); })
      .catch(function () { mptPromise = null; return loadOmptAntigo(); });
    return mptPromise;
  }
  function loadOmptAntigo() {
    if (!omptPromise) {
      // import() montado em tempo de execução: navegadores antigos (TVs) que não conhecem import()
      // continuam lendo este arquivo normalmente; só o MPTM deixa de tocar neles.
      var importar;
      try { importar = new Function('u', 'return import(u)'); } catch (e) { return Promise.reject(e); }
      omptPromise = importar(BASE + 'libopenmpt.js?v=1').then(function (m) { return m.default(); })
        .catch(function (e) { omptPromise = null; throw e; });
    }
    return omptPromise;
  }
  function makeOmptEngine(lib) {
    var mod = 0, pL = 0, pR = 0, cap = 0, posSmp = 0, durS = 0, introS = 0, ended = false, loopsSet = -1, mask = [], ganho = [];
    function aplica() { for (var i = 0; i < mask.length; i++) lib._rgm_mpt_gain(i, mask[i] ? ganho[i] : 0); }
    function cstr(txt) { var n = lib.lengthBytesUTF8(txt) + 1, p = lib._malloc(n); lib.stringToUTF8(txt, p, n); return p; }
    function meta(k) {
      try { var kp = cstr(k), rp = lib._openmpt_module_get_metadata(mod, kp); lib._free(kp);
        var t = rp ? lib.UTF8ToString(rp) : ''; if (rp) lib._openmpt_free_string(rp); return t; } catch (e) { return ''; }
    }
    function liberar() {
      if (mod) { try { lib._openmpt_module_destroy(mod); } catch (e) {} mod = 0; }
      if (pL) { lib._free(pL); lib._free(pR); pL = pR = 0; cap = 0; }
    }
    return {
      kind: 'ring',
      load: function (data) {
        liberar();
        var p = lib._malloc(data.length); lib.HEAPU8.set(data, p);
        mod = lib._openmpt_module_create_from_memory2(p, data.length, 0, 0, 0, 0, 0, 0, 0);
        lib._free(p);
        if (!mod) throw new Error('libopenmpt não abriu o arquivo');
        durS = lib._openmpt_module_get_duration_seconds(mod) || 0;
        // onde o loop recomeça (ordem/linha de reinício): o que vem antes é introdução
        mask = []; ganho = [];
        if (lib._rgm_mpt_gain) { var nc = lib._openmpt_module_get_num_channels(mod); for (var ci = 0; ci < nc; ci++) { mask.push(true); ganho.push(1); } lib._rgm_mpt_gain(-1, 1); }
        if (lib._rgm_mpt_intro) { introS = lib._rgm_mpt_intro(mod); introS = introS > 0 && introS < durS ? introS : 0; }
        else try {
          var ro = lib._openmpt_module_get_restart_order(mod, 0), rr = lib._openmpt_module_get_restart_row(mod, 0);
          var t = lib._openmpt_module_get_time_at_position(mod, ro, rr);
          introS = (t > 0 && t < durS) ? t : 0;
        } catch (e) { introS = 0; }
        lib._openmpt_module_set_repeat_count(mod, 0);
        posSmp = 0; ended = false; loopsSet = -1;
      },
      render: function (l, r, n) {
        if (ended || !mod) { l.fill(0); r.fill(0); return { ended: true }; }
        if (cap < n) { if (pL) { lib._free(pL); lib._free(pR); } pL = lib._malloc(n * 4); pR = lib._malloc(n * 4); cap = n; }
        var got = lib._openmpt_module_read_float_stereo(mod, SR, n, pL, pR);
        l.set(lib.HEAPF32.subarray(pL >> 2, (pL >> 2) + got));
        r.set(lib.HEAPF32.subarray(pR >> 2, (pR >> 2) + got));
        if (got < n) { l.fill(0, got); r.fill(0, got); ended = true; }
        posSmp += got;
        return { ended: ended };
      },
      posMs: function () { return posSmp * 1000 / SR; },
      durInfo: function (loops) {
        loops = Math.max(1, loops || 1);
        if (mod && loopsSet !== loops) { lib._openmpt_module_set_repeat_count(mod, loops - 1); loopsSet = loops; }
        if (!durS) return { durMs: 0, own: false, report: 0 };
        var intro = introS * 1000, loopMs = (durS - introS) * 1000, d = intro + loopMs * loops;
        return { durMs: d, own: false, report: d, hasLoop: true, introMs: intro, loopMs: loopMs, totalMs: durS * 1000 };
      },
      seek: function (ms) {
        if (!mod || !durS) return;
        var s = Math.max(0, ms / 1000), loopS = durS - introS;
        // depois da 1a passada, o ponto equivalente dentro do trecho que repete
        var dentro = s < durS ? s : introS + ((s - introS) % (loopS || durS));
        lib._openmpt_module_set_position_seconds(mod, dentro);
        posSmp = Math.round(s * SR); ended = false;
      },
      voices: function () { return { names: mask.map(function (m, i) { return 'Ch ' + (i + 1); }), mask: mask.slice(), groups: [] }; },
      setVoiceMask: function (m) { for (var i = 0; i < mask.length; i++) mask[i] = m[i] !== false; aplica(); },
      setVoiceGain: function (g) { for (var i = 0; i < ganho.length; i++) ganho[i] = typeof g[i] === 'number' ? g[i] : 1; aplica(); },
      numSubtunes: function () { return 1; },
      subtune: function () { return 0; },
      durations: function () { return [durS * 1000]; },
      playSubtune: function () {},
      title: function () { return mod ? meta('title') : ''; },
      stop: function () { liberar(); }
    };
  }

  // ───────────────────────── motor: áudio gravado (MP3, WAV, OGG, FLAC...) ─────────────────────────
  // O arquivo é decodificado inteiro (já na taxa do player) e as amostras vão para o mesmo buffer dos
  // outros formatos: visualizador, volume automático, posição, pausar e avançar funcionam igual.
  // AIFF/AIFC sem compressão (o Chrome e o Firefox não abrem; só o Safari): leitura própria, bem simples
  function readAiff(u8) {
    var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    function id(o) { return String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]); }
    if (u8.length < 12 || id(0) !== 'FORM' || (id(8) !== 'AIFF' && id(8) !== 'AIFC')) return null;
    var nc = 0, frames = 0, bits = 0, rate = 0, comp = 'NONE', data = -1, o = 12;
    while (o + 8 <= u8.length) {
      var ck = id(o), sz = dv.getUint32(o + 4), b = o + 8;
      if (ck === 'COMM') {
        nc = dv.getUint16(b); frames = dv.getUint32(b + 2); bits = dv.getUint16(b + 6);
        var ex = dv.getUint16(b + 8) & 0x7fff, hi = dv.getUint32(b + 10);   // taxa em ponto flutuante de 80 bits
        rate = hi * Math.pow(2, ex - 16383 - 31);
        if (id(8) === 'AIFC' && sz >= 22) comp = id(b + 18);
      } else if (ck === 'SSND') data = b + 8 + dv.getUint32(b);
      o = b + sz + (sz & 1);
    }
    if (!nc || !frames || data < 0 || !rate) return null;
    var le = comp === 'sowt', flt = comp === 'fl32' || comp === 'FL32';
    if (comp !== 'NONE' && comp !== 'twos' && !le && !flt) return null;   // AIFC comprimido: não
    var bps = flt ? 4 : Math.ceil(bits / 8), out = [];
    frames = Math.min(frames, Math.floor((u8.length - data) / (bps * nc)));
    for (var c = 0; c < nc; c++) out.push(new Float32Array(frames));
    for (var f = 0, q = data; f < frames; f++) for (c = 0; c < nc; c++, q += bps) {
      var v;
      if (flt) v = dv.getFloat32(q, le);
      else if (bps === 1) v = dv.getInt8(q) / 128;
      else if (bps === 2) v = dv.getInt16(q, le) / 32768;
      else if (bps === 3) v = (le ? (u8[q + 2] << 24 | u8[q + 1] << 16 | u8[q] << 8) : (u8[q] << 24 | u8[q + 1] << 16 | u8[q + 2] << 8)) / 2147483648;
      else v = dv.getInt32(q, le) / 2147483648;
      out[c][f] = v;
    }
    return { rate: Math.round(rate), ch: out };
  }
  // amostras numa taxa qualquer → AudioBuffer na taxa do player
  function resampleTo(chs, rate) {
    var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    var n = chs.length, len = chs[0].length, outLen = Math.max(1, Math.round(len * SR / rate));
    var oc = new OAC(n, outLen, SR), ab = oc.createBuffer(n, len, rate);
    for (var c = 0; c < n; c++) ab.getChannelData(c).set(chs[c]);
    var src = oc.createBufferSource(); src.buffer = ab; src.connect(oc.destination); src.start();
    return oc.startRendering();
  }
  // decodificador próprio (FFmpeg mínimo em WebAssembly): só carrega quando precisa
  var audioDecPromise = null;
  function loadAudioDec() {
    if (!audioDecPromise) audioDecPromise = loadScript(BASE + 'rg-audiodec.js?v=1').then(function () {
      return self.RGAudioDec({ locateFile: function (f) { return BASE + (f === 'furnace.wasm' ? 'rg-furnace.wasm' : f) + '?v=6'; } });
    }).catch(function (e) { audioDecPromise = null; throw e; });
    return audioDecPromise;
  }
  function decodeWithLib(data, name) {
    return loadAudioDec().then(function (M) {
      var p = M._malloc(data.length); M.HEAPU8.set(data, p);
      var nm = 'x.' + (String(name).split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9+]/g, '');
      var nl = M.lengthBytesUTF8(nm) + 1, np = M._malloc(nl); M.stringToUTF8(nm, np, nl);
      var n = M._rg_decode(p, data.length, np);
      M._free(p); M._free(np);
      if (n <= 0) { M._rg_free(); throw new Error('Formato de áudio não suportado'); }
      var rate = M._rg_rate(), lp = M._rg_left() >> 2, rp = M._rg_right() >> 2;
      var L = M.HEAPF32.slice(lp, lp + n), R = M.HEAPF32.slice(rp, rp + n);
      var title = M.UTF8ToString(M._rg_title());
      M._rg_free();
      return resampleTo([L, R], rate).then(function (ab) { ab._title = title; return ab; });
    });
  }
  function makeAudioEngine() {
    var ch = [], len = 0, pos = 0, ended = false, title = '';
    return {
      kind: 'ring',
      noSilenceEnd: true,      // gravação pode ter silêncio longo de propósito: só termina no fim do arquivo
      load: function (data, name) {
        var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        var dec = new OAC(2, 1, SR);   // decodifica já na taxa do player
        var buf = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
        return new Promise(function (ok, fail) {
          var pr = dec.decodeAudioData(buf, ok, function () {
            var aif = null; try { aif = readAiff(data); } catch (e) {}
            if (aif) resampleTo(aif.ch, aif.rate).then(ok, fail);
            else decodeWithLib(data, name).then(ok, fail);   // WMA, APE, WavPack, ALAC...
          });
          if (pr && pr.catch) pr.catch(function () {});
        }).then(function (ab) {
          ch = []; title = ab._title || '';
          for (var c = 0; c < ab.numberOfChannels; c++) ch.push(ab.getChannelData(c));
          len = ab.length; pos = 0; ended = false;
          if (!len) throw new Error('Arquivo de áudio vazio');
        });
      },
      render: function (l, r, n) {
        var L = ch[0], R = ch[1] || ch[0], k = Math.min(n, len - pos);
        if (k > 0) { l.set(L.subarray(pos, pos + k)); r.set(R.subarray(pos, pos + k)); }
        if (k < n) { l.fill(0, Math.max(0, k)); r.fill(0, Math.max(0, k)); ended = true; }
        pos += Math.max(0, k);
        return { ended: ended };
      },
      posMs: function () { return pos * 1000 / SR; },
      durInfo: function () { var d = len * 1000 / SR; return { durMs: d, own: false, report: d }; },
      seek: function (ms) { pos = Math.max(0, Math.min(len, Math.round(ms * SR / 1000))); ended = pos >= len; },
      voices: function () { return { names: [], mask: [], groups: [] }; },
      setVoiceMask: function () {},
      numSubtunes: function () { return 1; },
      subtune: function () { return 0; },
      durations: function () { return [len * 1000 / SR]; },
      playSubtune: function () {},
      title: function () { return title; },
      stop: function () { ch = []; len = 0; pos = 0; }   // libera a memória do áudio decodificado
    };
  }

  // ───────────────────────── motor: Wothke (PSF/GSF/USF/2SF/KSS) ─────────────────────────
  var spPromise = null, wothkeAdapters = {}, wothkeActive = null, wothkeScripts = {};
  var WOTHKE = {
    gsf: { script: 'backend_gsf.js', make: function () { return new GSFBackendAdapter(true); } },
    n64: { script: 'backend_n64.js', make: function () { return new N64BackendAdapter(); } },
    ds:  { script: 'backend_ds.js',  make: function () { return new DsBackendAdapter(); } },
    nez: { script: 'backend_nez.js', make: function () { return new NEZBackendAdapter(); } }
  };
  var wothkeEndCb = null;
  function ensureWothke(type) {
    ensureCtx();
    if (!spPromise) spPromise = loadScript(BASE + 'scriptprocessor_player.min.js');
    return spPromise.then(function () {
      if (!wothkeScripts[type]) wothkeScripts[type] = loadScript(BASE + WOTHKE[type].script);
      return wothkeScripts[type];
    }).then(function () {
      if (wothkeActive === type && window.player) return;
      var ad = wothkeAdapters[type];
      if (!ad) {
        ad = WOTHKE[type].make();
        try { ad.setProcessorBufSize(16384); } catch (e) {}   // buffer grande: não engasga
        wothkeAdapters[type] = ad;
      }
      return ScriptNodePlayer.initialize(ad, function () { if (wothkeEndCb) wothkeEndCb(); }, [], false, undefined)
        .then(function () {
          wothkeActive = type;
          hookWothkePlayer();
        });
    });
  }
  // O player do Wothke tem o próprio ScriptProcessor; aqui ele fica desligado e nós
  // puxamos as amostras dele para o mesmo buffer de ~1 s dos outros formatos.
  function hookWothkePlayer() {
    var p = window.player; if (!p) return;
    // O ScriptProcessor dele só é criado no primeiro loadMusicFromURL: desliga sempre que existir um novo
    var node = p._producerNode;
    if (node && !node._rgOff) {
      node._rgOff = true;
      try { node.onaudioprocess = null; } catch (e) {}
      try { node.disconnect(); } catch (e) {}
    }
    var gn = p._gainNode;
    if (gn && !gn._rgOff) { gn._rgOff = true; try { gn.disconnect(); } catch (e) {} }
    var tk = p._tickerNode;
    if (tk && !tk._rgOff) { tk._rgOff = true; try { tk.onaudioprocess = null; tk.disconnect(); } catch (e) {} }
  }

  function makeWothkeEngine(type) {
    var opts = {}, track = 0, durMs = 0, fadeMs = FADE_MS, ended = false;
    var L = null, R = null;
    var fake = { outputBuffer: { numberOfChannels: 2, getChannelData: function (c) { return c ? R : L; } } };
    var eng = {
      kind: 'ring', type: type,
      load: function (data, path, url, sub) {
        track = sub || 0;
        return ensureWothke(type).then(function () { return eng._open(url); });
      },
      _open: function (url) {
        ended = false;
        opts = type === 'nez' ? { track: track, timeout: 0 } : {};
        wothkeEndCb = function () { ended = true; };
        var pr = ScriptNodePlayer.loadMusicFromURL(url, opts);
        hookWothkePlayer();          // o processador dele acabou de ser criado: desliga já
        return pr.then(function () {
          var p = window.player;
          hookWothkePlayer();
          try { p.setVolume(1); } catch (e) {}
          try { if (p.isPaused && p.isPaused()) p.resume(); } catch (e) {}
          var info = {};
          try { info = p.getSongInfo() || {}; } catch (e) {}
          durMs = parseTime(info.length || info.songLength || '');
          fadeMs = info.fade ? Math.max(500, parseTime(info.fade)) : FADE_MS;
          if (!durMs) { var mx = 0; try { mx = p.getMaxPlaybackPosition(); } catch (e) {} durMs = mx > 0 ? mx : DEFAULT_LEN_MS; }
          try { eng.titleText = decodeURIComponent(info.title || ''); } catch (e) { eng.titleText = info.title || ''; }
        });
      },
      render: function (l, r, n) {
        if (ended) { l.fill(0); r.fill(0); return { ended: true }; }
        L = l; R = r;
        try { window.player._backendAdapter._transformer.genSamples(fake); }
        catch (e) { console.error(e); ended = true; }
        return { ended: ended };
      },
      posMs: function () { return 0; },          // usa o relógio próprio (ownDuration)
      durInfo: function () { return { durMs: durMs, own: true, report: durMs + fadeMs, fadeMs: fadeMs }; },
      seek: function (ms) { ended = false; try { window.player.seekPlaybackPosition(ms); } catch (e) {} },
      voices: function () { return { names: [], mask: [], groups: [] }; },
      setVoiceMask: function () {},
      numSubtunes: function () { return 1; },   // KSS não informa quantas faixas existem de verdade
      subtune: function () { return track; },
      playSubtune: function (i) { track = i; return eng._open(cur.url); },
      title: function () { return eng.titleText || ''; },
      stop: function () { ended = true; try { window.player.pause(); } catch (e) {} }
    };
    return eng;
  }

  // ───────────────────────── carregar faixa ─────────────────────────
  function stopCurrent() {
    var t = cur;
    cur = null;
    if (!t) return;
    scopeStop();
    try { t.engine.stop(); } catch (e) {}
    ringFlush();
  }

  // o que o motor nativo do programa (rg-nativo.js) precisa do player
  function nativoH() {
    return {
      pos: function () { if (cur && cur.engine.kind === 'native') { reportPosition(); } },
      fim: function () { var t = cur; if (t && t.engine.kind === 'native' && !t.endedSent) { t.endedSent = true; status('Fim', ''); send({ type: 'ended' }); } },
      mdxNomePdx: mdxNomePdx, duracaoLog: duracaoLog, baixarPdx: baixarPdx, comAcompanhantes: comAcompanhantes, psgPorUltimo: psgPorUltimo,
      // XGM: { n: quantas músicas, vgm(i): o VGM da música i }
      xgm: function (data, ext) {
        return Promise.all([leitorVgm(ext), gunzipIfNeeded(data)]).then(function (a) {
          var L = a[0], b = a[1], x = ext === 'xgz' ? 'xgm' : ext;
          return { n: L.tracks(b, x), vgm: function (i) { return L.toVgm(b, { ext: x, track: i }); } };
        });
      },
      psfTags: psfTags, psfCadeia: psfCadeia, parseTime: parseTime, DEFAULT_LEN_MS: DEFAULT_LEN_MS, FADE_MS: FADE_MS
    };
  }

  // o tipo na frente do nome (Amiga): mdat.turrican vale como turrican.mdat para escolher o motor
  function nomeComTipo(n) {
    var m = PRE_AMIGA.exec(n.split('\uff5c').pop()); if (!m) return n;   // (arquivo de pasta do aparelho: pasta\uff5cnome)
    return /\.(sunvox|gbr|ptk|ntk)$/i.test(n) || EXT_CHIP.test(n) || EXT_FUR.test(n) || EXT_AHX.test(n) || EXT_OMPT.test(n) || EXT_RGX.test(n) || EXT_RAROS.test(n) || EXT_ZX.test(n) || EXT_MAIS.test(n) || EXT_VGMS.test(n) ? n : n + '.' + m[1].toLowerCase();
  }
  // extensões usadas por mais de um formato: se o motor de costume não abrir, tentam-se os outros, pelo conteúdo
  var OUTROS = { ftm: ['ompt', 'raros'], ims: ['ompt'], psm: ['zx'], stp: ['zx'], sng: ['goat', 'raros', 'conv', 'sam', 'mais'], mus: ['raros', 'conv'], dtm: ['mais'], dsm: ['conv'], fmt: ['conv'], ym: ['mais'], bgm: ['conv'], snd: ['vgms'], aks: ['at3'], buz: ['mais'], ptm: ['raros'], psf: ['raros'], okt: ['raros'], okta: ['raros'], med: ['raros'], sfx: ['raros'], fc: ['raros'], fc13: ['raros'], fc14: ['raros'],
    smod: ['raros'], mod: ['ompt', 'raros'], ts: ['pt3'], unic: ['raros'], gmc: ['raros'], puma: ['raros'], ice: ['raros'], abk: ['raros'], emod: ['raros'], mad: ['raros'] };
  // GoatTracker (.sng): o rg-goat.wasm monta o .sid com o tocador do próprio GoatTracker, e o motor do SID toca
  function loadPtk() {
    return loadScript(BASE + 'rg-ptk.js?v=2').then(function () {
      if (!loadPtk.m) loadPtk.m = RGPTK({ print: function () {}, printErr: function () {}, locateFile: function (f) { return BASE + f + '?v=2'; } });
      return loadPtk.m;
    }).catch(function (e) { loadPtk.m = null; throw e; });
  }
  // SunVox: a biblioteca do próprio SunVox (o som sai pronto, sem canais separados)
  function loadSunvox() {
    return loadScript(BASE + 'rg-sunvox.js?v=1').then(function () {
      if (!loadSunvox.m) loadSunvox.m = RGSUNVOX({ print: function () {}, printErr: function () {}, locateFile: function (f) { return BASE + f.replace(/^.*\//, '').replace(/^sunvox\.wasm$/, 'rg-sunvox.wasm') + '?v=1'; } });
      return loadSunvox.m;
    }).catch(function (e) { loadSunvox.m = null; throw e; });
  }
  // motores com as funções rgx_*, carregados quando a primeira música deles toca
  var MAIS = { vgms: ['rg-vgmstream', 'RGVGMSTREAM', 1], arkos: ['rg-arkos', 'RGARKOS', 1], psycle: ['rg-psycle', 'RGPSYCLE', 1], uade: ['rg-uade', 'RGUADE', 2], mais: ['rg-mais', 'RGMAIS', 1], at3: ['rg-at3', 'RGAT3', 1] };
  function loadMais(q) {
    var m = MAIS[q], v = '?v=' + m[2]; if (m.p) return m.p;
    m.p = loadScript(BASE + m[0] + '.js' + v).then(function () { return self[m[1]]({ print: function () {}, printErr: function () {}, locateFile: function (f) { return BASE + f + v; } }); });
    m.p.catch(function () { m.p = null; }); return m.p;
  }
  // GBR (Game Boy): os bancos do cartucho com os endereços da música → GBS, que o motor do Game Boy toca
  function gbrParaGbs(b) {
    if (b.length < 0x4020 || b[0] !== 71 || b[1] !== 66 || b[2] !== 82 || b[3] !== 70) return b;
    var rom = b.slice(0x20), p = (b[7] & 1) || !(b[7] & 2) ? 10 : 12;
    if (rom.length <= 0x8000 && b[5] === 1 && b[6] === 0) { var x = rom.slice(0, 0x4000); rom.copyWithin(0, 0x4000); rom.set(x, 0x4000); }
    var o = new Uint8Array(0x70 + rom.length - 0x400);
    o.set([71, 66, 83, 1, 255, 1, 0, 4, b[8], b[9], b[p], b[p + 1], 0xFE, 0xFF, p === 12 ? b[14] : 0, p === 12 ? b[15] | 4 : 0]); o.set(rom.subarray(0x400), 0x70); return o;
  }
  // o que muda no arquivo antes do motor: GBR vira GBS; o .mus estéreo do Sidplayer leva junto a segunda parte (.str)
  function preparaBytes(b, real, url) {
    if (/\.gbr$/i.test(real)) return gbrParaGbs(b);
    if (!/\.mus$/i.test(real) || !musC64(b)) return b;
    return baixarPdx(url, real.replace(/\.mus$/i, '.str')).then(function (s) {
      if (!s || !musC64(s)) return b;
      var o = new Uint8Array(b.length + s.length); o.set(b); o.set(s, b.length); return o;
    }, function () { return b; });
  }
  function goatSid(b) {
    if (b.length < 100 || b[0] !== 71 || b[1] !== 84 || b[2] !== 83) return Promise.reject(new Error('Formato não suportado'));   // "GTS"
    return loadScript(BASE + 'rg-goat.js?v=1').then(function () { return RGGOAT({ print: function () {}, printErr: function () {}, locateFile: function (f) { return BASE + f + '?v=1'; } }); }).then(function (M) {
      M.FS.writeFile('/m.sng', b); M._gt_sid(); return M.FS.readFile('/m.sid');
    });
  }
  function vizinhoDe(url) { return function (n) { return baixarPdx(url, n); }; }
  function uadeEngine(M) {
    var e = makeRgxEngine(M, true), abre = e.load;
    e.load = function (b, nome, url, sub) { nome = fileName(nome || 'musica'); return RGCOMUM.abreUade(M, nome, vizinhoDe(url), function () { return abre.call(e, b, nome, url, sub); }); };
    return e;
  }
  function maisEngine(M) {
    var e = makeRgxEngine(M, true), abre = e.load;
    e.load = function (b, nome, url, sub) {
      nome = fileName(nome || 'musica'); var ext = (nome.split('.').pop() || '').toLowerCase();
      return RGCOMUM.comApoio(M, ext, nome, vizinhoDe(url), function () { return ''; }).then(function () { return abre.call(e, b, nome, url, sub, true); });
    };
    return e;
  }
  // música que vira outro formato antes de tocar (rg-comum.js)
  function convEngine(q, ext) {
    var f = { kind: 'ring', stop: function () { if (f.rgReal && f.rgReal.stop) f.rgReal.stop(); }, load: function (b, nome, url, sub) {
      nome = fileName(nome || 'musica'); if ((nome.split('.').pop() || '').toLowerCase() !== ext) nome += '.' + ext;
      return Promise.all([loadMais(q === 'at3' ? 'at3' : 'mais').then(function (M) { return RGCOMUM.converte(M, q, ext, b, nome, vizinhoDe(url)); }), ensureRing()]).then(function (a) {
        var c = a[0], x = c.ext, d = c.faz(0);
        return (/^(vgm|nsf|gbs)$/.test(x) ? loadChipCore() : x === 'd00' ? loadRgx() : loadOmpt()).then(function (m) {
          var e;
          if (x === 'vgm') { var id = 'conv' + ++convN; delete CONVS['conv' + (convN - 4)]; CONVS[id] = { tracks: function () { return c.n; }, toVgm: function (z, o) { var v = c.faz(o.track || 0); if (!v) throw new Error('Formato não suportado'); return v; } }; e = makeChipEngine(m, null, 'vgm', id); }
          else e = /^(nsf|gbs)$/.test(x) ? makeChipEngine(m, null, 'gme', x) : x === 'd00' ? makeRgxEngine(m) : makeOmptEngine(m);
          f.rgReal = e; e.rgConv = d; e.rgExt = x; return e.load(d, nome + '.' + x, url, x === 'vgm' || x === 'nsf' || x === 'gbs' ? sub : 0);
        });
      });
    } };
    return f;
  }
  function motorDe(q, ext) {
    if (q === 'conv' || q === 'at3') return Promise.resolve(convEngine(q, ext));
    if (q === 'uade') return Promise.all([ensureRing(), loadMais(q)]).then(function (a) { return uadeEngine(a[1]); });
    if (q === 'mais') return Promise.all([ensureRing(), loadMais(q)]).then(function (a) { return maisEngine(a[1]); });
    if (q === 'sam') { q = 'zx'; ext = 'cop'; }   // música do E-Tracker (Sam Coupé) com o nome .sng
    if (q === 'goat') return Promise.all([ensureRing(), loadChipCore()]).then(function (a) {
      var e = makeChipEngine(a[1], a[2], 'sid', 'sid'), abre = e.load;
      e.load = function (b, n, u, s) { return goatSid(b).then(function (x) { e.rgConv = x; return abre.call(e, x, n + '.sid', u, s); }); };
      return e;
    });
    if (q === 'raros') return Promise.all([ensureRing(), loadRaros()]).then(function (a) { return makeRgxEngine(a[1], true); });
    if (MAIS[q]) return Promise.all([ensureRing(), loadMais(q)]).then(function (a) { return makeRgxEngine(a[1], true); });
    if (q === 'ptk') return Promise.all([ensureRing(), loadPtk()]).then(function (a) { return makeRgxEngine(a[1], true); });   // ProTrekkr, NoiseTrekker
    if (q === 'sunvox') return Promise.all([ensureRing(), loadSunvox()]).then(function (a) { return makeRgxEngine(a[1], true); });
    if (q === 'ompt') return Promise.all([ensureRing(), loadOmpt()]).then(function (a) { return makeOmptEngine(a[1]); });
    if (q === 'pt3') return Promise.all([ensureRing(), loadRgx()]).then(function (a) { return makeRgxEngine(a[1]); });
    return Promise.all([ensureRing(), loadChipCore()]).then(function (a) { return makeChipEngine(a[1], a[2], 'vgm', 'zx' + ext); });
  }
  // Cria o motor certo para o formato e carrega o arquivo (usado para tocar e para medir o volume)
  function openEngine(url, sub, stale, nativo) {
    var name = nomeComTipo(fileName(url)), real = fileName(url).split('\uff5c').pop(), ext = (name.split('.').pop() || '').toLowerCase();
    if (ext === 'gbr') { name += '.gbs'; ext = 'gbs'; }
    if (APELIDO[ext]) { ext = APELIDO[ext]; name += '.' + ext; }
    var wtype = null;
    for (var k in EXT_WOTHKE) if (EXT_WOTHKE[k].test(name)) wtype = k;

    var enginePromise;
    if (nativo && self.RGNativo && RGNativo.suporta(ext)) {
      // programa: o motor nativo toca (o som sai direto pela placa de som)
      enginePromise = Promise.resolve(RGNativo.engine(ext, nativoH()));
    } else if (wtype) {
      // PSF, GSF, USF, 2SF e KSS: os motores com os canais separados; se um não carregar ou não abrir o arquivo, o antigo
      enginePromise = Promise.all([ensureRing(), wtype === 'nez' ? loadRgx() : PSFS[wtype][0]()]).then(function (a) {
        if (wtype !== 'nez') return makeSnsfEngine(a[1], PSFS[wtype][1]);
        var k = makeRgxEngine(a[1]); k.rgKss = true; return k;
      }, function (e) { if (!WOTHKE[wtype]) throw e; return makeWothkeEngine(wtype); });   // (o PSF só tem o motor novo)
    } else if (EXT_SAP.test(name)) {
      enginePromise = ensureRing().then(function () { return makeSapEngine(); });
    } else if (EXT_SNSF.test(name)) {
      enginePromise = Promise.all([ensureRing(), loadSnsf()]).then(function (a) { return makeSnsfEngine(a[1]); });
    } else if (EXT_SSF.test(name)) {
      enginePromise = Promise.all([ensureRing(), loadSsf()]).then(function (a) { return makeSnsfEngine(a[1], 'ssf'); });
    } else if (EXT_DSF.test(name)) {
      enginePromise = Promise.all([ensureRing(), loadSsf()]).then(function (a) { return makeSnsfEngine(a[1], 'dsf'); });
    } else if (EXT_QSF.test(name)) {
      enginePromise = Promise.all([ensureRing(), loadQsf()]).then(function (a) { return makeSnsfEngine(a[1], 'qsf'); });
    } else if (EXT_NCSF.test(name)) {
      enginePromise = Promise.all([ensureRing(), loadNcsf()]).then(function (a) { return makeSnsfEngine(a[1], 'ncsf'); });
    } else if (EXT_PSF2.test(name)) {
      enginePromise = Promise.all([ensureRing(), loadPsf2()]).then(function (a) { return makeSnsfEngine(a[1], 'psf2'); });
    } else if (EXT_FUR.test(name)) {
      enginePromise = Promise.all([ensureRing(), loadFur()]).then(function (a) { return makeFurEngine(a[1]); });
    } else if (EXT_RGX.test(name)) {
      enginePromise = Promise.all([ensureRing(), loadRgx()]).then(function (a) { return makeRgxEngine(a[1]); });
    } else if (EXT_BYTEBEAT.test(name)) {
      enginePromise = ensureRing().then(function () { return makeBytebeatEngine(); });
    } else if (EXT_AHX.test(name)) {
      enginePromise = Promise.all([ensureRing(), loadAhx()]).then(function () { return makeAhxEngine(); });
    } else if (EXT_RAROS.test(name)) {
      enginePromise = motorDe('raros', ext);
    } else if (/\.(ptk|ntk)$/i.test(name)) {
      enginePromise = motorDe('ptk', ext);
    } else if (EXT_MAIS.test(name)) {
      enginePromise = motorDe(MOTOR_MAIS[ext], ext);
    } else if (EXT_VGMS.test(name)) {
      enginePromise = motorDe('vgms', ext);
    } else if (/\.sunvox$/i.test(name)) {
      enginePromise = motorDe('sunvox', ext);
    } else if (EXT_OMPT.test(name)) {
      enginePromise = Promise.all([ensureRing(), loadOmpt()]).then(function (a) { return makeOmptEngine(a[1]); });
    } else if (EXT_AUDIO.test(name)) {
      enginePromise = ensureRing().then(function () { return makeAudioEngine(); });
    } else if (EXT_CHIP.test(name)) {
      enginePromise = Promise.all([ensureRing(), loadChipCore()]).then(function (a) {
        return makeChipEngine(a[1], a[2], chipClassFor(ext), ext);
      });
    } else {
      enginePromise = Promise.reject(new Error('Formato não suportado'));
    }

    var engine, bytes = null;
    return enginePromise.then(function (e) {
      engine = e;
      if (stale()) throw 'stale';
      if (engine.type) return engine.load(null, url, url, sub);   // Wothke busca o arquivo (e as libs) sozinho
      // Os outros: o pausado do Wothke precisa parar
      try { if (window.player && window.player.pause) window.player.pause(); } catch (x) {}
      return fetch(url).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.arrayBuffer();
      }).then(function (buf) {
        return preparaBytes(new Uint8Array(buf), real, url);
      }).then(function (buf) {
        if (stale()) throw 'stale';
        bytes = buf;
        return engine.load(bytes, EXT_RAROS.test(name) || EXT_VGMS.test(name) || (EXT_MAIS.test(name) && MOTOR_MAIS[ext]) ? real : name, url, sub);
      });
    }).catch(function (err) {
      // programa: o motor nativo não abriu este arquivo → toca pelo motor do site (WebAssembly)
      if (err !== 'stale' && engine && engine.kind === 'native') {
        try { engine.stop(); } catch (x) {}
        console.warn('motor nativo: ' + (err && err.message || err) + ' — tocando pelo motor do site');
        return openEngine(url, sub, stale, false).then(function (e2) { engine = e2; });
      }
      if (err !== 'stale' && wtype && WOTHKE[wtype] && engine && !engine.type && engine.kind !== 'native') {
        console.warn(wtype + ': ' + (err && err.message || err) + ' \u2014 tocando pelo motor antigo');
        engine = makeWothkeEngine(wtype);
        return Promise.resolve(engine.load(null, url, url, sub));
      }
      // .mus do AdLib: AdPlug (motor rgx)
      if (err && err.rgMusAdlib && bytes) {
        try { if (engine && engine.stop) engine.stop(); } catch (x) {}
        return Promise.all([ensureRing(), loadRgx()]).then(function (a) {
          if (stale()) throw 'stale';
          engine = makeRgxEngine(a[1]);
          return engine.load(bytes, name, url, sub);
        }).catch(function (x) {   // nem do Sidplayer nem do AdLib: FAC SoundTracker (MSX), First Samurai...
          if (x === 'stale') throw x;
          return motorDe('conv', ext).then(function (e2) { if (stale()) throw 'stale'; engine = e2; return engine.load(bytes, real, url, sub); }).catch(function (y) { if (y === 'stale') throw y; return motorDe('raros', ext).then(function (e3) { engine = e3; return engine.load(bytes, real, url, sub); }); }).catch(function (y) { throw y === 'stale' ? y : x; });
        });
      }
      // .dsf que não é do Dreamcast (não começa com PSF): é áudio DSD, toca pelo tocador de áudio
      if (err && err.rgNaoPsf && bytes) {
        try { if (engine && engine.stop) engine.stop(); } catch (x) {}
        return ensureRing().then(function () {
          if (stale()) throw 'stale';
          engine = makeAudioEngine();
          return engine.load(bytes, name, url, sub);
        });
      }
      // Módulo que o libxmp não abre (ex.: variantes do StarTrekker): tenta o libopenmpt
      var amiga = PRE_AMIGA.test(ext + '.') && !MOTOR_MAIS[ext];   // formato do Amiga que o motor de costume não abriu: o tocador original, pelo UADE
      if (err !== 'stale' && bytes && (OUTROS[ext] || TAMBEM_VGMS.test(ext) || amiga)) {
        var fila = (OUTROS[ext] || []).slice(), prim = err; if (TAMBEM_VGMS.test(ext)) fila.push('vgms'); if (amiga) fila.push('uade');
        return (function prox() {
          var q = fila.shift(); if (!q) throw prim;
          try { if (engine && engine.stop) engine.stop(); } catch (x) {}
          return motorDe(q, ext).then(function (e2) { if (stale()) throw 'stale'; engine = e2; e2.rgExt = q === 'zx' ? 'zx' + ext : q === 'ompt' ? 'mod' : q === 'pt3' ? 'pt3' : q === 'goat' ? 'sid' : q === 'sam' ? 'zxcop' : ''; return engine.load(bytes, q === 'pt3' ? name + '.pt3' : /^(raros|vgms|uade|mais|conv|at3)$/.test(q) ? real : name, url, sub); })
            .catch(function (x) { if (x === 'stale') throw x; if (/^(Sem internet|Falta o)/.test(x && x.message || '')) prim = x; return prox(); });
        })();
      }
      if (err === 'stale' || !bytes || !EXT_MOD_FALLBACK.test(name)) throw err;
      try { if (engine && engine.stop) engine.stop(); } catch (x) {}
      return Promise.all([ensureRing(), loadOmpt()]).then(function (a) {
        if (stale()) throw 'stale';
        engine = makeOmptEngine(a[1]);
        return engine.load(bytes, name, url, sub);
      });
    }).then(function () { if (engine.rgReal) engine = engine.rgReal; if (bytes) engine.rgBytes = engine.rgConv || bytes; return engine; });
  }

  // ───────────────────────── plataforma e chips da música ─────────────────────────
  // Sai só do que o motor está tocando: os chips (e o relógio deles, que muda de um aparelho para outro) dizem a
  // plataforma. Não usa etiqueta, pasta nem nome de arquivo. Se o conjunto de chips não é o de um aparelho de verdade
  // (música multichip, feita à mão), mostra só os chips.
  // CHIPS: [como o motor chama, código, nome na tela]
  var CHIPS = [
    [/DualPCM|YM2612|YM3438|OPN2/i, 'OPN2', 'YM2612'], [/YM2610B|OPNB2/i, 'OPNB2', 'YM2610B'], [/YM2610|OPNB/i, 'OPNB', 'YM2610'],
    [/YM2608|OPNA/i, 'OPNA', 'YM2608'], [/YM2203|\(OPN\)/i, 'OPN', 'YM2203'], [/YM2151|OPM\b/i, 'OPM', 'YM2151'], [/YM2414|OPZ/i, 'OPZ', 'YM2414'],
    [/YM2413|OPLL|FM-?PAC/i, 'OPLL', 'YM2413'], [/VRC7/i, 'VRC7', 'VRC7'], [/YMF278|OPL4/i, 'OPL4', 'YMF278B'], [/YMF262|OPL3/i, 'OPL3', 'YMF262'], [/ESFM|ES1xxx/i, 'ESFM', 'ESFM'],
    [/YM3812|OPL2/i, 'OPL2', 'YM3812'], [/Y8950/i, 'Y8950', 'Y8950'], [/YM3526|\(OPL\)/i, 'OPL', 'YM3526'], [/YMF271/i, 'OPX', 'YMF271'], [/YMZ280/i, 'YMZ280', 'YMZ280B'],
    [/YMU759|Yamaha MA/i, 'MA', 'Yamaha MA'], [/T6W28/i, 'T6W28', 'T6W28'], [/SEGA ?PSG/i, 'PSG', 'SN76489'], [/SN7648|SN7649|SN94624|NCR/i, 'SN', 'SN76489'],
    [/32X|\bPWM\b/i, 'PWM', '32X PWM'], [/RF5C164/i, 'RF164', 'RF5C164'], [/RF5C68/i, 'RF68', 'RF5C68'], [/MultiPCM/i, 'MPCM', 'MultiPCM'], [/Sega ?PCM/i, 'SEGAPCM', 'Sega PCM'],
    [/SCSP/i, 'SCSP', 'SCSP'], [/AICA/i, 'AICA', 'AICA'], [/SPU2/i, 'SPU2', 'SPU2'], [/PlayStation/i, 'SPU', 'SPU'], [/Nintendo DS/i, 'NDS', 'SPU'], [/S-DSP|\bSNES\b|Super Nintendo/i, 'SDSP', 'S-DSP'],
    [/Direct Sound|DMA Sound|MinMod/i, 'GBADMA', 'Direct Sound'], [/Game ?Boy|\bDMG\b|GB APU/i, 'DMG', 'DMG'], [/NES APU|2A03|\bNES\b|5E01/i, '2A03', '2A03'],
    [/VRC6/i, 'VRC6', 'VRC6'], [/\bFDS\b|Famicom Disk/i, 'FDS', 'FDS'], [/MMC5/i, 'MMC5', 'MMC5'], [/163/i, 'N163', 'N163'], [/Sunsoft|5B\b/i, 'S5B', 'Sunsoft 5B'],
    [/C6280|PC Engine/i, 'HUC', 'HuC6280'], [/SID3|SID2/i, 'SIDF', 'SID'], [/SID|MOS 6581|MOS 8580/i, 'SID', 'SID'], [/POKEY/i, 'POKEY', 'POKEY'], [/\bTIA\b/i, 'TIA', 'TIA'], [/Lynx|Mikey/i, 'LYNX', 'Mikey'],
    [/Paula|Amiga|\bAHX\b|HVL|Hively/i, 'PAULA', 'Paula'], [/WonderSwan/i, 'WS', 'WonderSwan'], [/Virtual Boy|VSU/i, 'VB', 'VSU'], [/SAA1099/i, 'SAA', 'SAA1099'], [/Supervision/i, 'SV', 'Supervision'],
    [/VIC-20|\bVIC\b/i, 'VIC', 'VIC'], [/\bTED\b/i, 'TED', 'TED'], [/\bPET\b/i, 'PET', '6522 VIA'], [/\bDave\b/i, 'DAVE', 'DAVE'], [/PV-1000/i, 'PV', 'D65010G031'], [/1771/i, 'D1771', 'µPD1771C'], [/SM8521/i, 'SM85', 'SM8521'],
    [/Pok.mon Mini/i, 'PMINI', 'Pokémon Mini'], [/\bVERA\b/i, 'VERA', 'VERA'], [/PC Speaker/i, 'SPK', 'PC Speaker'], [/Beeper/i, 'BEEP', 'Beeper'],
    [/QSound/i, 'QSOUND', 'QSound'], [/6295/i, 'OKI', 'MSM6295'], [/6258|PCM8/i, 'M6258', 'MSM6258'], [/5205/i, 'M5205', 'MSM5205'], [/5232/i, 'M5232', 'MSM5232'], [/GA20/i, 'GA20', 'GA20'], [/uPD7759|7759/i, 'UPD', 'µPD7759'],
    [/K0?53260/i, 'K053260', 'K053260'], [/K0?54539/i, 'K054539', 'K054539'], [/K0?07232/i, 'K007232', 'K007232'], [/SCC|K0?51649|K052539/i, 'SCC', 'SCC'], [/Bubble/i, 'BWSG', 'WSG'],
    [/C352/i, 'C352', 'C352'], [/C140/i, 'C140', 'C140'], [/C219/i, 'C219', 'C219'], [/WSG|Namco.*C15|Namco.*C30/i, 'WSG', 'Namco WSG'], [/X1-010/i, 'X1', 'X1-010'], [/ES550|ES550[3-6]/i, 'ES', 'ES5506'], [/ICS2115/i, 'ICS', 'ICS2115'],
    [/PCM DAC/i, 'DAC', 'PCM'], [/AY-?3|AY-?8|YM2149|\bPSG\b|AY8930/i, 'AY', 'AY-3-8910']
  ];
  // APARELHOS: [nome, chips obrigatórios, opcionais]; "CHIP*2" = dois do mesmo. A ordem importa: vale o primeiro que serve.
  var APARELHOS = [
    ['32X', 'PWM', 'OPN2 PSG SN RF68 RF164'], ['Mega CD', 'RF164', 'OPN2 PSG SN'], ['Mega CD', 'RF68 OPN2 PSG', ''], ['Mega CD', 'RF68 OPN2 SN', ''], ['FM Towns', 'RF68 OPN2', ''],
    ['Arcade', 'OPN2*2 RF68', ''], ['Arcade', 'OPN2 MPCM', ''], ['Mega Drive', 'OPN2', 'PSG SN'],
    ['Master System (FM)', 'PSG OPLL', ''], ['Master System (FM)', 'SN OPLL', ''], ['Master System / Game Gear', 'PSG', ''], ['Neo Geo Pocket', 'T6W28', ''],
    ['NES / Famicom', '2A03', 'VRC6 VRC7 FDS MMC5 N163 S5B AY'], ['Super Nintendo', 'SDSP', ''], ['Game Boy Advance', 'GBADMA', 'DMG'], ['Game Boy', 'DMG', ''], ['Virtual Boy', 'VB', ''], ['Nintendo DS', 'NDS', ''], ['Pokémon Mini', 'PMINI', ''],
    ['PC Engine / TurboGrafx-16', 'HUC', ''], ['Neo Geo', 'OPNB', ''], ['WonderSwan', 'WS', ''], ['Saturn', 'SCSP', ''], ['Dreamcast', 'AICA', ''], ['PlayStation 2', 'SPU2', ''], ['PlayStation 2', 'SPU2*2', ''], ['PlayStation', 'SPU', ''],
    ['Commodore 64', 'SID', ''], ['Commodore 64', 'SID*2', ''], ['Commodore 64', 'SID*3', ''], ['VIC-20', 'VIC', ''], ['Commodore 16 / Plus/4', 'TED', ''], ['Commodore PET', 'PET', ''], ['Amiga', 'PAULA', ''],
    ['Atari 8-bit', 'POKEY', ''], ['Atari 8-bit', 'POKEY*2', ''], ['Atari 7800', 'TIA POKEY', ''], ['Atari 2600', 'TIA', ''], ['Atari Lynx', 'LYNX', ''],
    ['Sharp X68000', 'OPM M6258', ''], ['NEC PC-88 / PC-98', 'OPNA', 'DAC SPK'], ['NEC PC-88 / PC-98', 'OPN DAC', ''], ['Commander X16', 'VERA', 'OPM'], ['SAM Coupé', 'SAA', ''], ['PC (Game Blaster)', 'SAA*2', ''],
    ['Enterprise 64/128', 'DAVE', ''], ['Casio PV-1000', 'PV', ''], ['Watara Supervision', 'SV', ''], ['Super Cassette Vision', 'D1771', ''], ['Game.com', 'SM85', ''], ['Celular', 'MA', ''],
    ['MSX', 'AY SCC', 'OPLL Y8950'], ['MSX', 'AY OPLL', 'Y8950'], ['MSX', 'AY Y8950', ''], ['MSX', 'AY OPL4', 'OPLL SCC'], ['MSX', 'SCC', 'OPLL'], ['MSX / Master System', 'OPLL', ''], ['MSX', 'Y8950', ''],
    ['ZX Spectrum', 'BEEP', 'AY'], ['ZX Spectrum (TurboSound)', 'OPN*2', ''],
    ['PC (Sound Blaster / AdLib)', 'OPL2', ''], ['PC (Sound Blaster / AdLib)', 'OPL2*2', ''], ['PC (Sound Blaster / AdLib)', 'OPL3', ''], ['PC (Sound Blaster / AdLib)', 'OPL', ''], ['PC', 'OPL4', ''], ['PC', 'ESFM', ''], ['PC', 'SPK', 'OPL2 OPL3'],
    // placas de fliperama
    ['Arcade', 'OPM', ''], ['Arcade', 'OPM*2', ''], ['Arcade', 'OPM SEGAPCM', ''], ['Arcade', 'OPN SEGAPCM', ''], ['Arcade', 'OPM OKI', 'OPN2 OPN HUC'], ['Arcade', 'OPM OKI*2', 'OPN HUC'], ['Arcade', 'OPM K053260', ''], ['Arcade', 'OPM K054539', ''],
    ['Arcade', 'OPM K007232', 'SCC'], ['Arcade', 'OPM C140', 'WSG'], ['Arcade', 'OPM WSG', ''], ['Arcade', 'OPM UPD', ''], ['Arcade', 'OPM GA20', ''], ['Arcade', 'OPM M5205', ''], ['Arcade', 'OPM OPN', ''], ['Arcade', 'OPM AY', ''], ['Arcade', 'OPM SN', ''], ['Arcade', 'OPM ES', ''],
    ['Arcade', 'OPN OPL2', ''], ['Arcade', 'OPN OPL', ''], ['Arcade', 'OPN OKI', ''], ['Arcade', 'OPN M5205', ''], ['Arcade', 'OPN AY', ''], ['Arcade', 'OPN Y8950', ''], ['Arcade', 'OPNB2', ''], ['Arcade', 'OPN2 OKI', ''],
    ['Arcade', 'OPL2 OKI', ''], ['Arcade', 'OPL2 M5205', ''], ['Arcade', 'OPL2 Y8950', ''], ['Arcade', 'OPL Y8950', ''], ['Arcade', 'OPL2 UPD', ''], ['Arcade', 'OPL2 K007232', ''], ['Arcade', 'OPL3 OKI', ''], ['Arcade', 'OPL4 OKI', ''], ['Arcade', 'OPLL OKI', ''],
    ['Arcade', 'QSOUND', ''], ['Arcade', 'C352', ''], ['Arcade', 'C140', ''], ['Arcade', 'C219', ''], ['Arcade', 'WSG', ''], ['Arcade', 'BWSG', 'AY'], ['Arcade', 'K054539', ''], ['Arcade', 'K054539*2', ''], ['Arcade', 'K053260', ''], ['Arcade', 'YMZ280', ''], ['Arcade', 'YMZ280 OKI', ''],
    ['Arcade', 'OPX', ''], ['Arcade', 'X1', ''], ['Arcade', 'ES', ''], ['Arcade', 'ICS', ''], ['Arcade', 'OKI', ''], ['Arcade', 'OKI*2', ''], ['Arcade', 'SEGAPCM', ''], ['Arcade', 'MPCM', ''], ['Arcade', 'M5232', 'AY'],
    ['Arcade', 'SN*2', ''], ['Arcade', 'SN*3', ''], ['Arcade', 'SN*4', ''], ['Arcade', 'SN AY', ''], ['Arcade', 'SN M5205', ''], ['Arcade', 'AY M5205', ''], ['Arcade', 'AY OKI', ''], ['Arcade', 'AY*3', ''], ['Arcade', 'AY*4', ''], ['Arcade', 'OPN*3', '']
  ];
  // formatos que são o próprio som de um aparelho só (o motor é o emulador dele)
  var EXT_DO_CHIP = { spc: 'S-DSP', snsf: 'S-DSP', minisnsf: 'S-DSP', gbs: 'DMG', gsf: 'DMG|Direct Sound', minigsf: 'DMG|Direct Sound', psf: 'PlayStation', minipsf: 'PlayStation', spu: 'PlayStation', psf2: 'SPU2', minipsf2: 'SPU2',
    ssf: 'SCSP', minissf: 'SCSP', dsf: 'AICA', minidsf: 'AICA', '2sf': 'Nintendo DS', mini2sf: 'Nintendo DS', ncsf: 'Nintendo DS', minincsf: 'Nintendo DS', qsf: 'QSound', miniqsf: 'QSound', hes: 'HuC6280', wsr: 'WonderSwan',
    sap: 'POKEY', gym: 'YM2612|SEGA PSG', mmf: 'YMU759', ahx: 'Paula', thx: 'Paula', hvl: 'Paula', sv: 'Supervision', pv: 'PV-1000', com: 'Dave' };
  var EXT_PLACA = { bsf: ['Game Boy Advance', 'DMG'], mgb: ['Game Boy', 'DMG'], sho: ['Super Nintendo (Mario Paint)', 'PCM'], vt: ['VIC-20', 'VIC'], snd: ['PC', 'PC Speaker'], mix: ['Atari ST', 'YM2149 (PCM)'], mxtx: ['Amiga', 'Paula'], pmd: ['P/ECE', 'PCM'],
    smufi: ['', 'Picatune'], tss: ['', 'TSS'], tsd: ['', 'TSS'], buz: ['', 'Buzzic'], buz2: ['', 'Buzzic'], axs: ['', 'AXS'], brt: ['', 'BeRoTracker'], t0ast: ['', '0ok'], bmx: ['', 'Buzz'], bmw: ['', 'Buzz'],
    usf: ['Nintendo 64', 'RCP'], miniusf: ['Nintendo 64', 'RCP'], mid: ['', 'General MIDI'], midi: ['', 'General MIDI'], rmi: ['', 'General MIDI'], smf: ['', 'General MIDI'], xmi: ['', 'General MIDI'],
    v2m: ['', 'V2'], org: ['', 'Organya'], ptcop: ['', 'PxTone'], pttune: ['', 'PxTone'], kt: ['', 'klystrack'], bytebeat: ['', 'Bytebeat'] };
  var EXT_PCM = /^(kdm|jxs|ixs|sn|sn2|fuchs|as3m|ptk|ntk|pac|ssmith|mtp|ntg|xrns|skm|madk|psy|uni|sunvox|mod|s3m|xm|it|mptm|mo3|med|mmd[0-3]|mtm|669|okta?|stm|stx|stp|ult|far|dbm|digi|psm|amf|ams|dsm|gdm|mdl|ptm|umx|mt2|ice|st26|wow|j2b|plm|c67|sfx|mms|m15|nst|xmf|667|dsym|fmt|gtk|gt2|symmod|fst|itp|pt36|sfx2|stk|oxm|mdz|mdr|s3z|xmz|itz|mptmz|uax|cba|etx|gmc|puma|tcb|unic|rtm|p40|p41|p50|p61|pm10|pm18|emod|abk|fnk|liq|mgt|coco|arch|musx|ac1d|di|eu|fcm|fuzz|fuz|gv|hrt|kris|krs|ksm|np1|np2|np3|nru|ntp|p10|p18a|p20|p40a|p40b|p41a|p4x|p50a|p5x|p60|p60a|p61a|p6x|pha|pm10c|pm18a|pm20|pm40|pmz|polk|pp10|pp20|pp21|pp30|ppk|pr1|pr2|pru1|pru2|prun|prun1|prun2|pwr|pyg|pygmy|skyt|snt|star|stpk|stim|tdd|titanics|tp1|tp2|tp3|unic2|wn|xann|zen|crb)$/;

  // chips dos bytes do arquivo que o motor não detalha: expansões do NSF, modelo do SID
  function chipsDosBytes(ext, b, nomes) {
    if (!b) return nomes;
    if (ext === 'nsf' && b.length > 0x80) {
      var x = b[0x7B], o = ['2A03']; ['VRC6', 'VRC7', 'FDS', 'MMC5', 'N163', 'Sunsoft 5B'].forEach(function (n, i) { if (x >> i & 1) o.push(n); }); return o;
    }
    if (ext === 'nsfe') {
      for (var p = 4; p + 8 <= b.length;) { var t = b[p] | b[p + 1] << 8 | b[p + 2] << 16 | b[p + 3] << 24, id = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]);
        if (id === 'INFO') { var z = new Uint8Array(0x81); z[0x7B] = b[p + 8 + 7]; return chipsDosBytes('nsf', z, nomes); } if (t < 0) break; p += 8 + t; }
    }
    return nomes;
  }
  function modeloSid(ext, b) {
    if (ext !== 'sid' || !b || b.length < 0x78 || (b[4] << 8 | b[5]) < 2) return '';
    return ['', '6581', '8580', '6581/8580'][b[0x77] >> 4 & 3];
  }
  // {plat, chips}: nomes = o que o motor informou; rel = relógios {AY, SN, OPN, YM: 1 se o AY é um YM2149} do cabeçalho do VGM
  function plataformaDe(ext, nomes, b, rel, nVozes) {
    ext = String(ext || '').toLowerCase(); rel = rel || {};
    if (EXT_PLACA[ext]) return { plat: EXT_PLACA[ext][0], chips: EXT_PLACA[ext][1] };
    if (EXT_PCM.test(ext)) {           // módulo de samples: 4 canais de 8 bits é o Paula do Amiga; o resto é mistura por programa, sem chip
      var amiga = /^(mod|okta?|m15|stp|sfx|ice|st26|wow|digi|med|mmd[0-3]|pt36|sfx2|stk|etx|gmc|puma|tcb|unic|p40|p41|p50|p61|pm10|pm18|emod|abk|ac1d|di|eu|fcm|fuzz|fuz|gv|hrt|kris|krs|ksm|np1|np2|np3|nru|ntp|p10|p18a|p20|p40a|p40b|p41a|p4x|p50a|p5x|p60|p60a|p61a|p6x|pha|pm10c|pm18a|pm20|pm40|pmz|polk|pp10|pp20|pp21|pp30|ppk|pr1|pr2|pru1|pru2|prun|prun1|prun2|pwr|pyg|pygmy|skyt|snt|star|stpk|stim|tdd|titanics|tp1|tp2|tp3|unic2|wn|xann|zen|crb)$/.test(ext) && nVozes > 0 && nVozes <= 4;
      return amiga ? { plat: 'Amiga', chips: 'Paula' } : { plat: '', chips: 'PCM' };
    }
    if (EXT_DO_CHIP[ext]) nomes = EXT_DO_CHIP[ext].split('|');
    // AdLib: o nosso motor toca tudo num OPL3, mas estes formatos são de OPL2
    if (/^(musadlib|hsc|sng|imf|wlf|adlib|amd|bam|cmf|adl|d00|dfm|hsp|ksm|mad|mdy|ims|mdi|sci|laa|cff|dtm|mtk|mtr|raw|bmf|lds|plx|rol|xsm|pis|msc|rix|mkf|jbm|got|hsq|sqx|sdb|agd|ha2|fmk)$/.test(ext) && /OPL|YMF262/.test(nomes.join())) nomes = ['YM3812'];
    if (ext === 'msdk') nomes = nomes.filter(function (n) { return !/MegaSampleDK/.test(n); });   // os 8 canais saem do DAC do YM2612, que já está na lista
    if (/Genesis|Mega Drive/.test(nomes.join())) nomes = ['YM2612', 'SEGA PSG'];   // Furnace sem a lista de chips
    nomes = chipsDosBytes(ext, b, nomes);
    var ids = [], cont = {}, tela = {};
    nomes.join(' + ').split(/\s\+\s|\|/).forEach(function (n) {
      n = n.trim(); if (!n) return;
      for (var i = 0; i < CHIPS.length; i++) if (CHIPS[i][0].test(n)) {
        var id = CHIPS[i][1], nm = CHIPS[i][2];
        if (id === 'AY' && /2149/.test(n)) nm = 'YM2149'; if (id === 'AY' && /8930/.test(n)) nm = 'AY8930';
        if (id === 'SID') nm = 'SID' + (/6581/.test(n) ? ' 6581' : /8580/.test(n) ? ' 8580' : (modeloSid(ext, b) ? ' ' + modeloSid(ext, b) : ''));
        if (!cont[id]) { cont[id] = 0; ids.push(id); tela[id] = nm; } cont[id]++; return;
      }
      var o = '?' + n; if (!cont[o]) { cont[o] = 0; ids.push(o); tela[o] = n.replace(/\s*#\d+$/, ''); } cont[o]++;
    });
    if (/^(tfc|tfd|tf0)$/.test(ext) && cont.OPN) cont.OPN = 2;      // TurboFM: dois YM2203 (o motor conta o SSG à parte)
    if (ext === 's98' && (cont.OPNA || cont.OPN) && cont.AY) { delete cont.AY; ids = ids.filter(function (d) { return d !== 'AY'; }); }   // o SSG é parte do OPN/OPNA
    if (cont.SPU2) cont.SPU2 = 1;      // os dois núcleos são o mesmo chip
    if (!ids.length) return { plat: '', chips: '' };
    var fim = ids.filter(function (d) { return /^(PSG|SN|AY|DAC)$/.test(d); });   // o PSG por último: YM2612 + SN76489
    ids = ids.filter(function (d) { return fim.indexOf(d) < 0; }).concat(fim);
    var plat = '';
    function serve(a) {
      var ob = a[1].split(' '), op = a[2] ? a[2].split(' ') : [], vistos = {};
      for (var i = 0; i < ob.length; i++) { var q = ob[i].split('*'); if (cont[q[0]] !== +(q[1] || 1)) return false; vistos[q[0]] = 1; }
      return ids.every(function (d) { return vistos[d] || (op.indexOf(d) >= 0 && cont[d] === 1); });
    }
    // um chip só, usado em vários aparelhos: o relógio decide
    var so = ids.length === 1 ? ids[0] : '', perto = function (v, alvo) { return v > 0 && Math.abs(v - alvo) / alvo < 0.012; };
    if (so === 'AY' && cont.AY <= 2) {
      var c = rel.AY;
      if (/^(ym|sndh)$/.test(ext)) plat = 'Atari ST';
      else if (ext === 'ayc') plat = 'Amstrad CPC';
      else if (/^(pt3|vtx|psg|ay|zxpsm|zxstp)$/.test(ext) || EXT_ZX.test('.' + ext)) plat = cont.AY > 1 ? 'ZX Spectrum (TurboSound)' : 'ZX Spectrum';
      else if (ext === 'kss') plat = 'MSX';
      else if (perto(c, 2000000) && rel.YM) plat = 'Atari ST';
      else if (perto(c, 1773400) || perto(c, 1750000)) plat = perto(c, 1789772) && !perto(c, 1773400) ? 'MSX' : 'ZX Spectrum';
      else if (perto(c, 1789772)) plat = 'MSX';
      else if (perto(c, 1000000)) plat = 'Amstrad CPC';
      else if (c) plat = 'Arcade';
      if (perto(c, 1789772) && Math.abs(c - 1789772) < Math.abs(c - 1773400) && !/^(ym|sndh|pt3|vtx|psg|ay)$/.test(ext)) plat = 'MSX';
    } else if (so === 'SN' && cont.SN === 1) {
      plat = ext === 'kss' || !rel.SN ? 'Master System / Game Gear' : perto(rel.SN, 3579545) ? 'SG-1000 / ColecoVision' : perto(rel.SN, 4000000) ? 'BBC Micro' : 'Arcade';
    } else if (so === 'OPN' && cont.OPN === 1) plat = rel.OPN && !perto(rel.OPN, 3993600) ? 'Arcade' : 'NEC PC-88 / PC-98';
    else if (EXT_ZX.test('.' + ext) && cont.OPN) plat = 'ZX Spectrum (TurboFM)';
    else if (ext === 'cop') plat = 'Sam Coupé';
    else for (var k = 0; k < APARELHOS.length; k++) if (serve(APARELHOS[k])) { plat = APARELHOS[k][0]; break; }
    if (plat === 'NES / Famicom' && cont.AY) tela.AY = 'Sunsoft 5B';
    return { plat: plat, chips: ids.map(function (d) { return tela[d] + (cont[d] > 1 ? ' ×' + cont[d] : ''); }).join(' + ') };
  }
  // relógios do cabeçalho do VGM (o .vgz é aberto aqui só para isso)
  function relogiosVgm(ext, b) {
    if (!/^(vgm|vgz)$/.test(ext) || !b || b.length < 0x40) return Promise.resolve({});
    function le(h) {
      var d = new DataView(h.buffer, h.byteOffset, h.byteLength), v = d.getUint32(8, true), fim = v >= 0x150 ? d.getUint32(0x34, true) + 0x34 : 0x40;
      function r(o) { return o + 4 <= fim && o + 4 <= h.length ? d.getUint32(o, true) & 0x3FFFFFFF : 0; }
      return { SN: r(0x0C), OPN: v >= 0x151 ? r(0x44) : 0, AY: v >= 0x151 ? r(0x74) : 0, YM: v >= 0x151 && fim > 0x78 && h[0x78] >= 0x10 ? 1 : 0 };
    }
    try {
      if (b[0] !== 0x1F || b[1] !== 0x8B) return Promise.resolve(le(b));
      var rd = new Response(new Blob([b])).body.pipeThrough(new DecompressionStream('gzip')).getReader();
      return rd.read().then(function (x) { rd.cancel().catch(function () {}); return x.value && x.value.length >= 0x40 ? le(x.value) : {}; }).catch(function () { return {}; });
    } catch (e) { return Promise.resolve({}); }
  }
  function mandaPlataforma(engine, name, v, token) {
    var ext = engine.rgExt || (nomeComTipo(name).split('.').pop() || '').toLowerCase(), b = engine.rgBytes || null;
    if (b && ext === 'mus') ext = musC64(b) ? 'mus64' : 'musadlib';
    var nomes = v.chips && v.chips.length ? v.chips : (v.groups || []).map(function (g) { return String(g.name || '').replace(/^SID \d+$/, 'SID'); });
    if (ext === 'mus64') nomes = ['SID'];
    relogiosVgm(ext, b).then(function (rel) {
      if (token !== loadToken) return;
      var p = plataformaDe(ext, nomes, b, rel, (v.names || []).length);
      send({ type: 'plataforma', plat: p.plat, chips: p.chips });
    });
  }
  self.rgPlataformaTeste = { de: plataformaDe, relogios: relogiosVgm };

  var pendingSeek = null;     // seek pedido enquanto a faixa ainda carregava
  function loadTrack(url, loops, sub, overrideMs) {
    var token = ++loadToken;
    var lmP = loadLoopMap();
    pendingSeek = null;
    ensureCtx(); resumeCtx(); startVis();
    stopCurrent();
    setFade(1, 0);
    voiceMuted = voiceBaixa = false;
    var name = fileName(url);
    status('Carregando ' + name.replace(/\.[^.]+$/, '') + '...', '');

    var engine;
    return openEngine(url, sub, function () { return token !== loadToken; }, true).then(function (e) {
      engine = e;
    }).then(function () { return lmP; }).then(function () {
      if (token !== loadToken) throw 'stale';
      var t = newTrackState(engine, url, loops);
      t.overrideMs = overrideMs > 0 ? overrideMs : 0;
      cur = t;
      if (engine.kind === 'ring') {
        if (sub && engine.numSubtunes() > 1) engine.playSubtune(sub);
        ringFlush();
      }
      t.loopInfo = loopInfoFor(url, loopSubOf(engine, sub));
      applyDuration();
      resumeCtx();
      var v = engine.voices();
      var info = t.lastInfo || engine.durInfo(loops);
      send({
        type: 'loaded',
        durMs: Math.round(t.reportDurMs || 0),
        hasLoop: !!info.hasLoop, introMs: info.introMs || 0, loopMs: info.loopMs || 0, totalMs: info.totalMs || 0,
        numSubtunes: engine.numSubtunes(), subtune: engine.subtune(),
        durations: engine.durations ? engine.durations() : null,
        voices: v, title: engine.title ? engine.title() : '', engine: engine.kind
      });
      mandaPlataforma(engine, name, v, token);
      status('♪ ' + name.replace(/\.[^.]+$/, ''), 'playing');
      t.scopeFrom = 0; t.scopeAt = 0; scopeStart(t);
      if (pendingSeek != null) { var ps = pendingSeek; pendingSeek = null; doSeek(ps); }
      else if (engine.kind === 'ring') pump();
      reportPosition(true);
    }).catch(function (err) {
      if (err === 'stale') return;
      console.error(err);
      status('Erro: ' + (err && err.message || err), 'error');
      var emsg = String(err && err.message || err);
      // OPL4 (YMF278B): precisa da ROM de sons da Yamaha (yrw801), que tem direitos autorais e não vai no site
      if (/yrw801/i.test(emsg)) { status('OPL4: sons da Yamaha com direitos autorais', 'error'); send({ type: 'error', msg: emsg, known: 'opl4' }); return; }
      send({ type: 'error', msg: emsg });
    });
  }

  // o motor descobriu a duração depois de já estar tocando (o fim do MUS): atualiza a barra
  function durMudou(engine) {
    var t = cur; if (!t || t.engine !== engine) return;
    applyDuration();
    var li = t.lastInfo || {};
    send({ type: 'duration', durMs: Math.round(t.reportDurMs || 0), hasLoop: !!li.hasLoop, introMs: li.introMs || 0, loopMs: li.loopMs || 0 });
  }
  function applyDuration() {
    var t = cur; if (!t) return;
    var info = t.engine.durInfo(t.loops);
    var li = t.loopInfo;
    if (li && li.length >= 2 && li[1] > 0) {
      // loop medido: introdução + N voltas, e o fade começa exatamente no fim da última volta
      var d = li[0] + li[1] * Math.max(1, t.loops);
      info = { durMs: d, own: true, report: d + FADE_MS, fadeMs: FADE_MS, hasLoop: true, introMs: li[0], loopMs: li[1] };
    } else if (li && li[0] > 0) {
      // a música termina sozinha: toca até o fim, sem repetir
      info = { durMs: li[0], own: true, report: li[0] + 600, fadeMs: 600 };
    } else if (t.overrideMs > 0) {          // duração vinda do mapa de subfaixas (.m3u)
      info = { durMs: t.overrideMs * Math.max(1, t.loops), own: true, report: t.overrideMs * Math.max(1, t.loops) + FADE_MS, fadeMs: FADE_MS };
    }
    t.lastInfo = info;
    // SPC/NSF/GBS têm um fade próprio no fim da duração informada (2:30 por padrão) e o SID para em 2:30:
    // quando a duração é nossa, o motor tem que tocar sem parar para o nosso fade valer
    try { if (t.engine.setIndefinite) t.engine.setIndefinite(!!info.own); } catch (e) {}
    t.durMs = info.durMs || 0;
    t.ownDuration = !!info.own;
    t.reportDurMs = info.report || 0;
    t.fadeMs = info.fadeMs || FADE_MS;
    if (t.engine.setDur) t.engine.setDur(t.durMs, t.ownDuration, t.reportDurMs, t.fadeMs, t.loops);
  }

  function doSeek(ms) {
    var t = cur; if (!t) return;
    ms = Math.max(0, ms);
    t.engine.seek(ms);
    t.fading = false; t.endFrame = -1; t.endedSent = false; t.silentMs = 0; t.clockMs = ms;
    t.scopeFrom = ms; t.scopeAt = 0;
    setFade(1, 0);
    ringFlush(); t.posAtRender = ms; pump();
    reportPosition(true);
  }

  // ───────────────────────── comandos do gadget ─────────────────────────
  // ── saída de áudio (MAIS > Saída de áudio): setSinkId do Chrome/Edge (o Firefox mostra a própria lista) ──
  var sinkId = '';
  function sinksLista() {
    var md = navigator.mediaDevices;
    if (!md || !md.enumerateDevices) return Promise.resolve({ lista: [], pode: false });
    return md.enumerateDevices().then(function (ds) {
      var outs = ds.filter(function (x) { return x.kind === 'audiooutput' && x.deviceId && x.deviceId !== 'default' && x.deviceId !== 'communications'; });
      var semNome = outs.some(function (x) { return !x.label; }) || !outs.length;
      return { lista: outs.map(function (x, i) { return { id: x.deviceId, nome: x.label || ('Saída ' + (i + 1)) }; }), semNome: semNome,
               pode: !!(window.AudioContext && AudioContext.prototype.setSinkId), escolhe: !!md.selectAudioOutput, atual: sinkId || null };
    });
  }
  function sinkUsa(id) {
    sinkId = id || '';
    if (ctx && ctx.setSinkId) return ctx.setSinkId(sinkId);
    return Promise.resolve();
  }
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || typeof d !== 'object' || !d.type) return;
    switch (d.type) {
      case 'sinks':
        // os nomes das saídas só aparecem depois de a página ter acesso ao microfone (regra do navegador);
        // "revela" pede uma vez e solta na hora (nada é gravado); o Firefox abre a lista própria
        var antes = d.revela ? (navigator.mediaDevices && navigator.mediaDevices.selectAudioOutput
          ? navigator.mediaDevices.selectAudioOutput().then(function (x) { return sinkUsa(x.deviceId); })
          : navigator.mediaDevices.getUserMedia({ audio: true }).then(function (st) { st.getTracks().forEach(function (tr) { tr.stop(); }); })) : Promise.resolve();
        antes.catch(function () {}).then(sinksLista).then(function (r) { r.type = 'sinks'; send(r); }, function () { send({ type: 'sinks', lista: [], pode: false }); });
        break;
      case 'sink':
        sinkUsa(d.id).then(function () { send({ type: 'sink-ok', id: sinkId }); }, function (x) { send({ type: 'sink-ok', id: sinkId, erro: String(x && x.message || x) }); });
        break;
      case 'load':
        maskPlanSet([]);
        if (d.files) addLocalFiles(d.files);
        if (d.url && d.medir) {   // normalização de volume: mede antes de tocar (o gadget guarda o ganho; da próxima vez já vem pronto)
          var dm = d;
          medirAntes(dm.url, dm.sub || 0, 240000).then(function (res) {
            if (res === null) return;   // outro pedido de tocar chegou no meio
            // não deu para medir tudo no instante de espera: toca já com a estimativa e acerta quando a medida terminar
            var parcial = !!(res && res.cortada && self.RGNativo && RGNativo.pc);
            send({ type: 'medido', chave: dm.medir, db: ganhoMedido(parcial ? { p90: res.p90, peakDb: res.peakDb, secs: 100 } : res), p90: res && res.p90, peakDb: res && res.peakDb, parcial: parcial });
            loadTrack(dm.url, Math.max(1, dm.loops || 1), dm.sub || 0, dm.durMs || 0);
            if (parcial) {
              var nm = fileName(dm.url);
              RGNativo.engine((nomeComTipo(nm).split('.').pop() || '').toLowerCase(), nativoH()).medirResto(nm, dm.sub || 0, 120000).then(function (r) {
                r.inteira = r.secs < 119;
                send({ type: 'medido', chave: dm.medir, db: ganhoMedido(r), p90: r.p90, peakDb: r.peakDb, depois: true });
              }, function () {
                // a medida completa falhou: a estimativa vem só do começo, que pode ser bem mais calmo que o resto; não sobe o volume
                var gp = ganhoMedido({ p90: res.p90, peakDb: res.peakDb, secs: 100 });
                if (gp != null && gp > 0) send({ type: 'medido', chave: dm.medir, db: 0, parcial: true, depois: true });
              });
            }
          });
        } else if (d.url) loadTrack(d.url, Math.max(1, d.loops || 1), d.sub || 0, d.durMs || 0);
        break;
      case 'pause':
        if (cur && cur.engine.pausar) cur.engine.pausar(true);
        try { if (ctx && ctx.state === 'running') ctx.suspend(); } catch (x) {}
        break;
      case 'resume':
        if (cur && cur.engine.pausar) cur.engine.pausar(false);
        resumeCtx();
        break;
      case 'stop':
        stopCurrent();
        try { if (ctx && ctx.state === 'running') ctx.suspend(); } catch (x) {}
        break;
      case 'volume':
        if (typeof d.level === 'number') setVolume(d.level);
        break;
      case 'loops':
        if (cur && typeof d.count === 'number') {
          cur.loops = Math.max(1, d.count); applyDuration();
          if (cur.fading && cur.engine.kind === 'ring' && cur.posAtRender < cur.durMs) cur.fading = false;
          send({ type: 'duration', durMs: Math.round(cur.reportDurMs || 0) });
        }
        break;
      case 'seek':
        maskPlanSet([]);
        if (typeof d.ms === 'number') { if (cur) doSeek(d.ms); else pendingSeek = d.ms; }
        break;
      case 'subtune':
        if (cur && typeof d.index === 'number') {
          var tt = cur;
          tt.overrideMs = d.durMs > 0 ? d.durMs : 0;
          tt.fading = false; tt.endFrame = -1; tt.endedSent = false; tt.heard = false; tt.silentMs = 0; tt.renderedMs = 0; tt.clockMs = 0;
          setFade(1, 0); resumeCtx();
          Promise.resolve(tt.engine.playSubtune(d.index)).then(function () {
            if (tt !== cur) return;
            if (tt.engine.kind === 'ring') ringFlush();
            tt.scopeFrom = 0; tt.scopeAt = 0; scopeStart(tt);
            tt.loopInfo = loopInfoFor(tt.url, loopSubOf(tt.engine, d.index));
            applyDuration();
            var li2 = tt.lastInfo || {};
            send({ type: 'duration', durMs: Math.round(tt.reportDurMs || 0), hasLoop: !!li2.hasLoop, introMs: li2.introMs || 0, loopMs: li2.loopMs || 0 });
            if (tt.engine.kind === 'ring') pump();
          });
        }
        break;
      case 'voicemasks':
        maskPlanSet(d.list);
        break;
      case 'voicemask':
        if (cur && d.mask) {
          voiceMuted = d.mask.some(function (v) { return !v; });
          cur.engine.setVoiceMask(d.mask);
        }
        break;
      case 'voicegain':            // volume de cada canal (1 = normal)
        if (cur && d.gain) {
          cur.ganhoVoz = d.gain.some(function (x) { return x !== 1; }) ? d.gain.slice() : null;
          voiceBaixa = d.gain.some(function (x) { return x < 0.2; });
          if (cur.engine.setVoiceGain) cur.engine.setVoiceGain(d.gain);
        }
        break;
      case 'render':
        if (d.files) addLocalFiles(d.files);
        renderTrack(d.url, d).then(function (res) {
          send({ type: 'render-done', id: d.id, l: res.l.buffer, r: res.r.buffer, sr: res.sr, numSubtunes: res.numSubtunes, title: res.title, durations: res.durations });
        }).catch(function (err) {
          if (err === 'stale') return;
          var emsg = String(err && err.message || err);
          send({ type: 'render-error', id: d.id, msg: emsg, known: /yrw801/i.test(emsg) ? 'opl4' : '' });
        });
        break;
      case 'mediainfo':
        if ('mediaSession' in navigator) {
          try {
            var md = { title: d.title || '', artist: d.artist || '', album: d.album || 'Registro Gamer' };
            if (d.artwork && d.artwork.length) md.artwork = d.artwork;   // capa animada da notificação (4 quadros)
            navigator.mediaSession.metadata = new MediaMetadata(md);
            var ms = navigator.mediaSession;
            ms.setActionHandler('nexttrack', function () { send({ type: 'ms-action', action: 'next' }); });
            ms.setActionHandler('previoustrack', function () { send({ type: 'ms-action', action: 'prev' }); });
            ms.setActionHandler('play', function () { send({ type: 'ms-action', action: 'play' }); });
            ms.setActionHandler('pause', function () { send({ type: 'ms-action', action: 'pause' }); });
            ms.playbackState = 'playing';
          } catch (x) {}
        }
        break;
      case 'scopes':
        scope.on = !!d.on;
        if (scope.on) { var ww = self.RGNativo && RGNativo.pc && cur && cur.engine.kind === 'native' ? null : scopeWorker(); if (ww) ww.postMessage({ t: 'warm' }); if (cur && !scope.ready && !scope.nativo) scopeStart(cur); }   // já carrega o motor do Worker
        else if (!notes.on) scopeStop();
        break;
      case 'notes':          // piano em pé: o Worker dos canais também mede a nota de cada canal
        var nOn = !!d.on; if (nOn === notes.on) break;
        notes.on = nOn;
        if (nOn) { var wn = scopeWorker(); if (wn) wn.postMessage({ t: 'warm' }); if (cur) scopeStart(cur); }   // recomeça para medir desde o que está tocando
        else if (!scope.on) scopeStop();
        break;
      case 'eq':
        eq.on = !!d.on; eq.pre = +d.pre || 0;
        eq.bands = (d.bands || []).filter(function (b) { return b && b[0] > 0 && b[0] < SR / 2; });
        eqAplica();
        break;
      case 'spec':
        spec.on = !!d.on;
        break;
      case 'tempo':          // velocidade (0,25–4) e tom (semitons): feitos no buffer (rg-worklet.js) ou no motor nativo
        tempoAtual = { speed: +d.speed || 1, semis: +d.semis || 0 };
        tempoAplica();
        break;
      case 'ms-state':
        if ('mediaSession' in navigator) { try { navigator.mediaSession.playbackState = d.state; } catch (x) {} }
        break;
    }
  });

  // ───────────────────── medição de volume (análise prévia) ─────────────────────
  // Usada pela ferramenta tools/medir_volume.py (navegador sem tela): toca a faixa
  // "no silêncio", o mais rápido possível, com o MESMO motor do site, e mede o
  // volume das partes altas (loudness K-weighted, janelas de 3 s, percentil 90).
  // Como é o próprio player que mede, o número já vem na escala certa do site.
  function kFilter() {   // ITU-R BS.1770 (shelf +4 dB @1681 Hz e passa-altas @38 Hz), 44,1 kHz
    function biq(b0, b1, b2, a1, a2) { var x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      return function (x) { var y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }; }
    function sh() { var G = 3.99984385397, Q = 0.7071752369554193, fc = 1681.9744509555319, K = Math.tan(Math.PI * fc / SR);
      var Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.499666774155), a0 = 1 + K / Q + K * K;
      return biq((Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0); }
    function hp() { var Q = 0.5003270373253953, fc = 38.13547087613982, K = Math.tan(Math.PI * fc / SR), d = 1 + K / Q + K * K;
      return biq(1, -2, 1, 2 * (K * K - 1) / d, (1 - K / Q + K * K) / d); }
    var a = sh(), b = hp();
    return function (x) { return b(a(x)); };
  }
  // ───────────── normalização de volume (análise prévia, como no Audio Overload) ─────────────
  // Faixas sem ganho medido (arquivos do aparelho, músicas novas): mede até 4 minutos da música (no máximo uns 4 s de espera) sem som, o mais rápido
  // possível, com a mesma conta do medir_volume.py (mesmo alvo e mesmos limites do ganhos.json), e só então toca.
  // No programa, quem mede é o motor nativo (nativo_medir), bem mais rápido.
  var ALVO_DB = -13.5, TETO_PICO_DB = 1.5, MAX_GANHO_DB = 15;
  function ganhoMedido(r) {
    if (!r || r.p90 == null || r.peakDb == null) return null;
    // Música que não coube na medida: o resto pode ser mais alto que o começo (Lights of are Minds começa 3,3 dB mais baixa do
    // que fica depois: com 30 s medidos o ganho passava do ponto e o som saturava). Fica uma folga no pico
    var folga = r.inteira || r.secs == null ? 0 : r.secs < 60 ? 4.5 : 1.5;
    var g = Math.min(ALVO_DB - r.p90 - folga / 3, TETO_PICO_DB - folga - r.peakDb);
    return Math.round(Math.max(-MAX_GANHO_DB, Math.min(MAX_GANHO_DB, g)) * 10) / 10;
  }
  function medirAntes(url, sub, maxMs) {
    var name = fileName(url), ext = (nomeComTipo(name).split('.').pop() || '').toLowerCase();
    status('Medindo o volume…', 'loading');
    var vivo = setInterval(function () { send({ type: 'medindo' }); }, 1000);   // (para o gadget não achar que travou)
    function fim(x) { clearInterval(vivo); return x; }
    if (self.RGNativo && RGNativo.suporta(ext)) {
      var token = ++loadToken;
      stopCurrent();
      return fetch(url).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(function (buf) {
        if (token !== loadToken) return null;
        return RGNativo.engine(ext, nativoH()).medir(new Uint8Array(buf), EXT_RAROS.test(nomeComTipo(name)) ? name.split('\uff5c').pop() : name, url, sub, Math.min(maxMs, 120000));
      }).then(function (r) { if (r && r.secs != null) r.inteira = r.secs < Math.min(maxMs, 120000) / 1000 - 1; return token !== loadToken ? null : r; })
        .catch(function (e) { return token !== loadToken ? null : { erro: String(e && e.message || e) }; }).then(fim);
    }
    return measureTrack(url, sub, maxMs, 4000).then(fim);
  }

  function measureTrack(url, sub, maxMs, tetoMs) {   // tetoMs: tempo de espera máximo (mede pelo menos 30 s de música)
    var token = ++loadToken;
    stopCurrent();
    ensureCtx();
    var lmP = loadLoopMap(), engine;
    return openEngine(url, sub || 0, function () { return token !== loadToken; }).then(function (e) {
      engine = e; return lmP;
    }).then(function () {
      if (engine.kind === 'ring' && sub && engine.numSubtunes() > 1) engine.playSubtune(sub);
      try { if (engine.setIndefinite) engine.setIndefinite(true); } catch (x) {}
      // quanto medir: até o fim do 1º loop (ou o fim da música), no máximo maxMs
      var li = loopInfoFor(url, engine.cls === 'sid' ? engine.subtune() : (sub || 0));
      var lim = maxMs || 150000;
      if (li && li.length >= 2 && li[1] > 0) lim = Math.min(lim, li[0] + li[1] + 1000);
      else if (li && li[0] > 0) lim = Math.min(lim, li[0] + 500);
      return lim;
    }).then(function (lim) {
      var fL = kFilter(), fR = kFilter();
      var secPow = [], acc = 0, accN = 0, peak = 0, done = 0, total = Math.ceil(lim / 1000 * SR);
      var l = new Float32Array(CHUNK), r = new Float32Array(CHUNK), silentMs = 0, heard = false, t0 = Date.now(), cortada = false;
      return new Promise(function (resolve) {
        function step() {
          if (token !== loadToken) return resolve(null);
          var end = false;
          for (var k = 0; k < 40 && !end; k++) {
            var res;
            try { res = engine.render(l, r, CHUNK); } catch (x) { res = { ended: true }; }
            var s = 0;
            for (var i = 0; i < CHUNK; i++) {
              var a = l[i], b = r[i];
              if (a > peak) peak = a; else if (-a > peak) peak = -a;
              if (b > peak) peak = b; else if (-b > peak) peak = -b;
              var x = fL(a), y = fR(b);
              acc += x * x + y * y; accN++;
              if (accN >= SR) { secPow.push(acc / accN); acc = 0; accN = 0; }
              s += a * a + b * b;
            }
            if (Math.sqrt(s / (2 * CHUNK)) < 0.0008) silentMs += CHUNK / SR * 1000; else { heard = true; silentMs = 0; }
            done += CHUNK;
            if ((res && res.ended) || done >= total || (heard && silentMs > SILENCE_END_MS) || (!heard && done > SR * 20)) end = true;
          }
          if (!end && tetoMs && Date.now() - t0 > tetoMs && done > SR * 30) { end = true; cortada = true; }
          if (!end) return setTimeout(step, 0);
          try { engine.stop(); } catch (x) {}
          if (accN > SR / 4) secPow.push(acc / accN);
          var st = [];
          for (var j = 0; j + 3 <= secPow.length || (j === 0 && secPow.length); j++) {
            var w = secPow.slice(j, j + 3), m = 0; w.forEach(function (v) { m += v; }); m /= w.length;
            var lu = -0.691 + 10 * Math.log10(m + 1e-20);
            if (lu > -70) st.push(lu);
            if (j + 3 > secPow.length) break;
          }
          st.sort(function (a, b) { return a - b; });
          var p90 = st.length ? st[Math.min(st.length - 1, Math.floor(st.length * 0.9))] : null;
          resolve({ p90: p90, peakDb: 20 * Math.log10(peak + 1e-9), secs: done / SR, ms: Date.now() - t0, inteira: !cortada });
        }
        step();
      });
    }).catch(function (e) { return { erro: String(e && e.message || e) }; });
  }

  // ───────────────────────── Chiptune → Áudio ─────────────────────────
  // Toca a faixa "no silêncio", o mais rápido possível, com o MESMO motor do player, e devolve o som
  // (Float32, estéreo, na taxa do player). Duração como no player: introdução + N voltas do loop + fade,
  // ou até a música terminar. opts: loops, fadeMs (fade do fim), maxMs (limite), sub (subfaixa), mask (canais calados).
  function renderTrack(url, opts) {
    var token = ++loadToken;
    stopCurrent();
    ensureCtx();
    var sub = opts.sub || 0, loops = Math.max(1, opts.loops || 1);
    var lmP = loadLoopMap(), engine, t;
    return openEngine(url, sub, function () { return token !== loadToken; }).then(function (e) {
      engine = e; return lmP;
    }).then(function () {
      if (token !== loadToken) throw 'stale';
      if (engine.kind === 'ring' && sub && engine.numSubtunes() > 1) return Promise.resolve(engine.playSubtune(sub));
    }).then(function () {
      // canais calados (exportar em WAV "como está tocando"): a mesma máscara do player
      if (opts.mask && opts.mask.length) { try { engine.setVoiceMask(opts.mask); } catch (x) {} }
      if (opts.gain && opts.gain.length && engine.setVoiceGain) { try { engine.setVoiceGain(opts.gain); } catch (x) {} }
      // mesma conta de duração do player (applyDuration usa "cur"; aqui só emprestado, sem tocar)
      t = newTrackState(engine, url, loops);
      t.overrideMs = opts.durMs > 0 ? opts.durMs : 0;
      t.loopInfo = loopInfoFor(url, loopSubOf(engine, sub));
      var keep = cur; cur = t; applyDuration(); cur = keep;
      if (opts.fadeMs != null && opts.fadeMs >= 0) t.fadeMs = opts.fadeMs;
    }).then(function () {
      var maxMs = opts.maxMs || 20 * 60000;
      var plan = t.ownDuration && t.durMs > 0 ? t.durMs + (t.fadeMs || 0) : (t.durMs > 0 ? t.durMs : maxMs);
      var total = Math.ceil(Math.min(maxMs, plan) / 1000 * SR);
      var cap = Math.ceil(maxMs / 1000 * SR);
      var parts = [], done = 0, clockMs = 0, fading = false, fadeStart = 0, heard = false, silentMs = 0, lastSent = 0;
      return new Promise(function (resolve, reject) {
        function step() {
          if (token !== loadToken) return reject('stale');
          var end = false;
          for (var k = 0; k < 24 && !end; k++) {
            var l = new Float32Array(CHUNK), r = new Float32Array(CHUNK), res;
            try { res = engine.render(l, r, CHUNK); } catch (x) { console.error(x); res = { ended: true }; }
            clockMs += CHUNK / SR * 1000;
            var pos = t.ownDuration ? clockMs : engine.posMs();
            if (t.ownDuration && t.durMs > 0 && !fading && pos >= t.durMs) { fading = true; fadeStart = pos; }
            if (fading) {
              var fm = Math.max(1, t.fadeMs || 0);
              var g0 = 1 - (pos - fadeStart) / fm, g1 = 1 - (pos + CHUNK / SR * 1000 - fadeStart) / fm;
              for (var i = 0; i < CHUNK; i++) { var gg = g0 + (g1 - g0) * i / CHUNK; gg = gg < 0 ? 0 : gg; l[i] *= gg; r[i] *= gg; }
              if (g1 <= 0) end = true;
            }
            var sq = 0;
            for (var j = 0; j < CHUNK; j += 4) sq += l[j] * l[j] + r[j] * r[j];
            if (Math.sqrt(sq / (CHUNK / 2)) < 0.0008) silentMs += CHUNK / SR * 1000; else { heard = true; silentMs = 0; }
            parts.push([l, r]);
            done += CHUNK;
            if (res && res.ended) end = true;
            if (!fading && !engine.noSilenceEnd && heard && silentMs >= SILENCE_END_MS) end = true;
            if (!heard && done > SR * 20) end = true;
            if (done >= cap) end = true;
            if (!t.ownDuration && done >= total) end = true;
          }
          var now = Date.now();
          if (now - lastSent > 200 || end) { lastSent = now; send({ type: 'render-progress', id: opts.id, done: done / SR, total: total / SR }); }
          if (!end) return setTimeout(step, 0);
          try { engine.stop(); } catch (x) {}
          // tira o silêncio do fim (o que sobrou depois da música acabar)
          var n = parts.length * CHUNK, cut = n;
          if (!fading) {
            var lim = 0.0004;
            outer: for (var pi = parts.length - 1; pi >= 0; pi--) {
              var L = parts[pi][0], R = parts[pi][1];
              for (var q = CHUNK - 1; q >= 0; q--) { if (Math.abs(L[q]) > lim || Math.abs(R[q]) > lim) { cut = pi * CHUNK + q + 1; break outer; } }
              cut = pi * CHUNK;
            }
            cut = Math.min(n, cut + Math.round(SR * 0.5));
          }
          var outL = new Float32Array(cut), outR = new Float32Array(cut);
          for (var p2 = 0, o = 0; p2 < parts.length && o < cut; p2++) {
            var m = Math.min(CHUNK, cut - o);
            outL.set(m === CHUNK ? parts[p2][0] : parts[p2][0].subarray(0, m), o);
            outR.set(m === CHUNK ? parts[p2][1] : parts[p2][1].subarray(0, m), o);
            o += m;
          }
          resolve({ l: outL, r: outR, sr: SR, numSubtunes: engine.numSubtunes ? engine.numSubtunes() : 1,
            title: engine.title ? engine.title() : '', durations: engine.durations ? engine.durations() : null });
        }
        step();
      });
    });
  }

  // Diagnóstico (console): RG.state()
  window.RG = { measure: measureTrack, state: function () { return { cur: cur, ring: { rendered: ring.rendered, played: ring.played, under: ring.under }, ctx: ctx && ctx.state }; },
                level: function () { if (!analyser) return 0; var b = new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(b); var s = 0; for (var i = 0; i < b.length; i++) s += b[i] * b[i]; return Math.sqrt(s / b.length); } };

  // Remove o service worker antigo (ele redirecionava o motor antigo para um arquivo inexistente)
  try {
    if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistrations().then(function (rs) { rs.forEach(function (r) { r.unregister(); }); });
  } catch (e) {}

  // Toca direto se a página foi aberta com ?url= (compatibilidade / teste)
  var qp = new URLSearchParams(location.search);
  status('Pronto', '');
  send({ type: 'ready' });
  if (qp.get('url')) loadTrack(qp.get('url'), parseInt(qp.get('loops') || '1', 10) || 1, parseInt(qp.get('sub') || '0', 10) || 0);
})();
