// Copyright (C) 2026 Luc Niemann - https://github.com/LucNiemann/registro-gamer
// SPDX-License-Identifier: GPL-3.0-or-later
// node converter.js musica.xgm saida.vgm
const X=require('../../xgm.js'),fs=require('fs');const [a,b]=process.argv.slice(2);const d=new Uint8Array(fs.readFileSync(a));const e=a.split('.').pop();const t0=Date.now();const v=X.toVgm(d,{ext:e});fs.writeFileSync(b,v);console.log(X.detect(d,e),'faixas',X.tracks(d,e),Date.now()-t0+'ms',v.length)
