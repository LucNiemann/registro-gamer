/*
 * Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/registro-gamer
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório.
 * GPL 3 license with additional attribution terms (section 7): see ADDITIONAL-TERMS.md in the repository.
 */
/* Registro Gamer — buffer de áudio (AudioWorklet)
 * Guarda alguns segundos de áudio já renderizado e toca em tempo real.
 * Se a página travar por um instante, o áudio continua saindo do buffer.
 *
 * Velocidade e tom (RGTempo): o som do buffer passa por dois estágios, os dois feitos aqui:
 *   1) WSOLA: estica ou encolhe o tempo sem mudar o tom (pedaços de ~43 ms sobrepostos pela metade, cada
 *      um escolhido numa janela de ±11 ms onde ele "encaixa" melhor no anterior, para não dar batimento);
 *   2) reamostragem (Hermite): muda o tom e o tempo juntos, como rotação de disco.
 * Com tom p e velocidade s: o WSOLA estica por s/p e a reamostragem anda p por amostra → tempo s, tom p.
 * O mesmo algoritmo está em Rust no programa (src-tauri/src/tempo.rs). */
class RGTempo {
  constructor() {
    this.N = 2048; this.H = 1024; this.T = 512;
    this.W = new Float32Array(this.N);
    for (let n = 0; n < this.N; n++) this.W[n] = 0.5 - 0.5 * Math.cos(2 * Math.PI * n / this.N);   // Hann: soma 1 a cada meia janela
    this.cap = 1 << 15;
    this.iL = new Float32Array(this.cap); this.iR = new Float32Array(this.cap);
    this.oL = new Float32Array(this.N); this.oR = new Float32Array(this.N);
    this.aL = new Float32Array(this.cap); this.aR = new Float32Array(this.cap);
    this.set(1, 0);
  }
  // velocidade (0,25 a 4) e tom em semitons (-12 a +12)
  set(speed, semis) {
    this.speed = Math.max(0.25, Math.min(4, +speed || 1));
    this.semis = Math.max(-24, Math.min(24, +semis || 0));
    this.p = Math.pow(2, this.semis / 12);
    this.a = this.speed / this.p;
    this.ativo = Math.abs(this.speed - 1) > 1e-4 || Math.abs(this.semis) > 1e-4;
    this.limpa();
  }
  limpa() {
    this.iN = 0;          // amostras de entrada guardadas (iL/iR[0..iN))
    this.ana = 0;         // posição ideal do próximo pedaço (na entrada)
    this.prev = 0; this.tem = false;   // início do pedaço anterior (na entrada; pode ficar negativo depois de compactar)
    this.oL.fill(0); this.oR.fill(0);
    // estágio 2: aL/aR[0..aLen) = saída do WSOLA ainda não reamostrada; fr = posição fracionária ali dentro
    // (começa em 1: a interpolação precisa de uma amostra antes)
    this.aLen = 1; this.fr = 1;
    this.aL[0] = this.aR[0] = 0;
  }
  // quanto de entrada falta para o próximo pedaço do WSOLA
  falta() { return this.a === 1 ? 0 : Math.max(0, Math.ceil(this.ana) + this.T + this.N + 1 - this.iN); }
  // põe entrada (devolve quantas amostras coube)
  entra(L, R, ini, n) {
    const k = Math.min(n, this.cap - this.iN);
    this.iL.set(L.subarray(ini, ini + k), this.iN); this.iR.set(R.subarray(ini, ini + k), this.iN);
    this.iN += k;
    return k;
  }
  // um pedaço do WSOLA: H amostras novas em aL/aR. false se faltou entrada
  pedaco() {
    const { N, H, T, W, iL, iR } = this;
    const ideal = Math.round(this.ana);
    if (ideal + T + N > this.iN) return false;
    let pos = ideal;
    if (this.tem) {
      // onde o pedaço novo mais se parece com a continuação natural do anterior (correlação normalizada,
      // em mono e de 4 em 4 amostras: rápido e bom o bastante para música)
      const nat = this.prev + H;
      let best = -1e30, bd = 0;
      const lo = Math.max(-T, -ideal);
      for (let d = lo; d <= T; d += 2) {
        const c0 = ideal + d;
        let xy = 0, yy = 1e-9;
        for (let k = 0; k < H; k += 4) {
          const x = iL[nat + k] + iR[nat + k], y = iL[c0 + k] + iR[c0 + k];
          xy += x * y; yy += y * y;
        }
        const s = xy / Math.sqrt(yy);
        if (s > best) { best = s; bd = d; }
      }
      pos = ideal + bd;
    }
    if (this.aLen + H > this.cap) return false;
    const oL = this.oL, oR = this.oR;
    for (let n = 0; n < N; n++) { oL[n] += W[n] * iL[pos + n]; oR[n] += W[n] * iR[pos + n]; }
    this.aL.set(oL.subarray(0, H), this.aLen); this.aR.set(oR.subarray(0, H), this.aLen);
    this.aLen += H;
    oL.copyWithin(0, H); oR.copyWithin(0, H); oL.fill(0, N - H); oR.fill(0, N - H);
    this.prev = pos; this.tem = true; this.ana += H * this.a;
    // descarta a entrada que não será mais usada
    const corte = Math.max(0, Math.min(Math.floor(this.ana) - T, this.prev + H) - 8);
    if (corte > 4096) {
      iL.copyWithin(0, corte, this.iN); iR.copyWithin(0, corte, this.iN);
      this.iN -= corte; this.ana -= corte; this.prev -= corte;
    }
    return true;
  }
  // tira até n amostras de saída; usa entrada direta se o WSOLA está desligado (a === 1)
  // devolve quantas saíram
  sai(l, r, ini, n) {
    let i = 0;
    const p = this.p;
    while (i < n) {
      // garante amostras suficientes no estágio 1
      const base = Math.floor(this.fr);
      if (base + 2 >= this.aLen) {
        if (this.a === 1) {
          // sem WSOLA: a entrada vai direto para a reamostragem
          if (this.iN === 0) break;
          const k = Math.min(this.iN, this.cap - this.aLen);
          if (k <= 0) break;
          this.aL.set(this.iL.subarray(0, k), this.aLen); this.aR.set(this.iR.subarray(0, k), this.aLen);
          this.aLen += k; this.iL.copyWithin(0, k, this.iN); this.iR.copyWithin(0, k, this.iN); this.iN -= k;
          continue;
        }
        if (!this.pedaco()) break;
        continue;
      }
      // Hermite de 4 pontos (amostras base-1 .. base+2)
      const t = this.fr - base;
      const aL = this.aL, aR = this.aR;
      const xm = base - 1 < 0 ? 0 : base - 1;
      l[ini + i] = herm(aL[xm], aL[base], aL[base + 1], aL[base + 2], t);
      r[ini + i] = herm(aR[xm], aR[base], aR[base + 1], aR[base + 2], t);
      i++;
      this.fr += p;
      // compacta: mantém uma amostra antes da posição atual
      const usado = Math.floor(this.fr) - 1;
      if (usado > 4096) {
        this.aL.copyWithin(0, usado, this.aLen); this.aR.copyWithin(0, usado, this.aLen);
        this.aLen -= usado; this.fr -= usado;
      }
    }
    return i;
  }
}
function herm(xm1, x0, x1, x2, t) {
  const c = (x1 - xm1) * 0.5, v = x0 - x1, w = c + v, a = w + v + (x2 - x0) * 0.5, b = w + a;
  return ((a * t - b) * t + c) * t + x0;
}

if (typeof registerProcessor === 'function') {
  class RGRing extends AudioWorkletProcessor {
    constructor() {
      super();
      this.cap = 44100 * 4;                 // até 4 s guardados
      this.L = new Float32Array(this.cap);
      this.R = new Float32Array(this.cap);
      this.rd = 0; this.wr = 0; this.count = 0;
      this.played = 0; this.gen = 0; this.under = 0;
      this.tick = 0;
      this.tempo = new RGTempo();
      this.tmpL = new Float32Array(4096); this.tmpR = new Float32Array(4096);
      this.port.onmessage = (e) => {
        const m = e.data;
        if (m.t === 'data') {
          if (m.gen !== this.gen) return;   // dado de uma faixa/seek antigo
          const n = m.l.length;
          for (let i = 0; i < n; i++) {
            if (this.count >= this.cap) break;
            this.L[this.wr] = m.l[i]; this.R[this.wr] = m.r[i];
            this.wr = (this.wr + 1) % this.cap; this.count++;
          }
        } else if (m.t === 'flush') {
          this.rd = this.wr = this.count = 0; this.played = 0; this.gen = m.gen; this.under = 0;
          this.tempo.limpa();
          this.report();
        } else if (m.t === 'tempo') {
          this.tempo.set(m.speed, m.semis);
        }
      };
    }
    report() {
      this.port.postMessage({ t: 'st', gen: this.gen, played: this.played, buffered: this.count, under: this.under, speed: this.tempo.ativo ? this.tempo.speed : 1 });
    }
    // tira k amostras do buffer circular para tmpL/tmpR
    tira(k) {
      for (let i = 0; i < k; i++) {
        this.tmpL[i] = this.L[this.rd]; this.tmpR[i] = this.R[this.rd];
        this.rd = (this.rd + 1) % this.cap;
      }
      this.count -= k;
    }
    process(inputs, outputs) {
      const out = outputs[0];
      const l = out[0], r = out[1] || out[0];
      const n = l.length;
      let i = 0;
      const tp = this.tempo;
      if (!tp.ativo) {
        for (; i < n && this.count > 0; i++) {
          l[i] = this.L[this.rd]; r[i] = this.R[this.rd];
          this.rd = (this.rd + 1) % this.cap; this.count--;
        }
        this.played += i;
      } else {
        // alimenta o estágio de tempo com o que ele pede e tira a saída
        let guarda = 64;
        while (i < n && guarda-- > 0) {
          const s = tp.sai(l, r, i, n - i);
          i += s;
          if (i >= n) break;
          let quer = tp.a === 1 ? Math.min(2048, this.count) : Math.min(tp.falta() || 1024, this.count, 4096);
          if (quer <= 0) break;
          this.tira(quer);
          tp.entra(this.tmpL, this.tmpR, 0, quer);
        }
        this.played += i * tp.speed;
      }
      if (i < n) { for (; i < n; i++) { l[i] = 0; r[i] = 0; } if (this.played > 0) this.under++; }
      if (++this.tick >= 16) { this.tick = 0; this.report(); }   // ~a cada 46 ms
      return true;
    }
  }
  registerProcessor('rg-ring', RGRing);
}
if (typeof module !== 'undefined') module.exports = { RGTempo };
