// MDXPlayer do Chip Player JS (Matt Montag, GPL-3.0), adaptado para o Registro Gamer:
//  - os arquivos ficam só na memória (o original grava no IndexedDB do navegador);
//  - se o PDX (samples) não for achado, a música toca assim mesmo, só sem os samples.
import Player from './chip-player-js/src/players/Player.js';
import pathe from 'pathe';
import autoBind from 'auto-bind';

const MOUNTPOINT = '/mdx';
const INT16_MAX = Math.pow(2, 16) - 1;

function writeFile(core, name, u8) {
  core.FS.mkdirTree(pathe.dirname(name));
  core.FS.writeFile(name, u8);
}
function resolveRelative(base, rel) {
  if (!base) return null;
  try { return new URL(String(rel).split('/').map(encodeURIComponent).join('/'), base).href; } catch (e) { return null; }
}

export default class MDXPlayer extends Player {
  constructor(...args) {
    super(...args);
    autoBind(this);
    try { this.core.FS.mkdirTree(MOUNTPOINT); } catch (e) {}
    this.playerKey = 'mdx';
    this.name = 'Sharp X68000 MDX Player';
    this.speed = 1;
    this.mdxCtx = this.core._mdx_create_context();
    this.core._mdx_set_rate(this.sampleRate);
    this.core._mdx_set_dir(this.mdxCtx, MOUNTPOINT);
    this.fileExtensions = ['mdx'];
    this.buffer = this.core._malloc(this.bufferSize * 4);
    this.isOpen = false;
  }

  async loadData(data, filename, persistedSettings) {
    const signal = this.pendingLoad?.signal || this.beginLoad();
    if (this.isOpen) { try { this.core._mdx_close(this.mdxCtx); } catch (e) {} this.isOpen = false; }
    const base = pathe.basename(String(filename).split('?')[0]).replace(/[^\w.\-]+/g, '_') || 'song.mdx';
    const mdxFilename = MOUNTPOINT + '/' + base;
    writeFile(this.core, mdxFilename, data);
    const pdx = this.core.ccall('mdx_get_pdx_filename', 'string', ['number', 'string'], [this.mdxCtx, mdxFilename]);
    if (pdx) {
      const pdxName = pdx.replace(/\\/g, '/');
      const local = MOUNTPOINT + '/' + pathe.basename(pdxName);
      const variants = [...new Set([pdxName, pdxName.toUpperCase(), pdxName.toLowerCase(),
        /\.pdx$/i.test(pdxName) ? pdxName : pdxName + '.PDX', /\.pdx$/i.test(pdxName) ? pdxName : pdxName + '.pdx'])];
      let ok = false;
      try { ok = this.core.FS.analyzePath(local).exists; } catch (e) {}
      for (const v of variants) {
        if (ok || signal.aborted) break;
        const url = resolveRelative(this.songUrl, v);
        if (!url) break;
        try {
          const r = await fetch(url, { signal });
          if (!r.ok) continue;
          writeFile(this.core, local, new Uint8Array(await r.arrayBuffer()));
          ok = true;
        } catch (e) {}
      }
      if (!ok) console.warn('MDX: PDX não encontrado (' + pdx + '), tocando sem samples');
    }
    if (signal.aborted) return;
    const err = this.core.ccall('mdx_open', 'number', ['number', 'string', 'string'], [this.mdxCtx, mdxFilename, null]);
    if (err !== 0) throw Error('mdx_open falhou (' + err + ')');
    this.isOpen = true;
    const ptr = this.core._malloc(256);
    this.core._mdx_get_title(this.mdxCtx, ptr);
    const buf = this.core.HEAPU8.subarray(ptr, ptr + 256);
    const len = buf.indexOf(0);
    let title = '';
    try { title = new TextDecoder('shift-jis').decode(buf.slice(0, len < 0 ? 0 : len)); } catch (e) {}
    this.core._free(ptr);
    this.metadata = { title: title || pathe.basename(filename) };
    this.resolveParamValues(persistedSettings || {});
    this.setTempo((persistedSettings && persistedSettings.tempo) || 1);
    this.resume();
    this.emit('playerStateUpdate', this.getBasePlayerState());
  }

  processAudioInner(channels) {
    let i, ch;
    if (this.paused || !this.isOpen) { for (ch = 0; ch < channels.length; ch++) channels[ch].fill(0); return; }
    const next = this.core._mdx_calc_sample(this.mdxCtx, this.buffer, this.bufferSize);
    if (next === 0) { this.handleSongEnd(); return; }
    const h = new Int16Array(this.core.HEAPU8.buffer, this.buffer, this.bufferSize * 2);
    for (ch = 0; ch < channels.length; ch++)
      for (i = 0; i < this.bufferSize; i++) channels[ch][i] = h[i * 2 + ch] / INT16_MAX;
  }

  getTempo() { return this.speed; }
  setTempo(val) { this.speed = val; return this.core._mdx_set_speed(this.mdxCtx, val); }
  getPositionMs() { return this.core._mdx_get_position_ms(this.mdxCtx); }
  getDurationMs() { return this.core._mdx_get_length(this.mdxCtx) * 1000; }
  isPlaying() { return !this.isPaused(); }

  getVoiceGroups() {
    if (!this.mdxCtx || !this.isOpen) return [];
    const groups = [];
    const n = this.core._mdx_get_tracks(this.mdxCtx);
    let cur;
    for (let i = 0; i < n; i++) {
      if (i === 0) { cur = { name: 'YM2151 (OPM)', icon: true, voices: [] }; groups.push(cur); }
      if (i === 8) { cur = { name: n === 9 ? 'OKI MSM6258' : 'Mercury Unit (PCM8)', icon: true, voices: [] }; groups.push(cur); }
      cur.voices.push({ idx: i, name: this.core.UTF8ToString(this.core._mdx_get_track_name(this.mdxCtx, i)) });
    }
    return groups;
  }
  getVoiceMask() {
    const m = [];
    if (!this.isOpen) return m;
    const mask = this.core._mdx_get_track_mask(this.mdxCtx);
    for (let i = 0; i < this.core._mdx_get_tracks(this.mdxCtx); i++) m.push(((mask >> i) & 1) === 0);
    return m;
  }
  setVoiceMask(vm) {
    let mask = 0;
    vm.forEach((on, i) => { if (!on) mask += 1 << i; });
    if (this.mdxCtx) this.core._mdx_set_track_mask(this.mdxCtx, mask);
  }
  seekMs(ms) { if (this.isOpen) this.core._mdx_set_position_ms(this.mdxCtx, ms); }
  stop() {
    super.stop();
    if (this.isOpen) { try { this.core._mdx_close(this.mdxCtx); } catch (e) {} this.isOpen = false; }
  }
}
