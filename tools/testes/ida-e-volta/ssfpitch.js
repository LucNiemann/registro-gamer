const rip = require('./ssfrip.js');
const [fa, fb, t0, t1, slot, regArg] = process.argv.slice(2); const S = +(slot || 0), RG = parseInt(regArg || '10', 16);
(async () => {
  for (const f of [fa, fb]) {
    const R = await rip(f, +t1 + 1), L = R.log, out = [];
    for (let i = 0; i < L.length; i += 4) { if (L[i + 1] === 40 && L[i + 2] === S * 0x20 + RG && L[i] >= +t0 && L[i] <= +t1) out.push(L[i].toFixed(3) + ':' + L[i + 3].toString(16)); if (L[i+1]===41 && L[i+2]===S && L[i] >= +t0 && L[i] <= +t1) out.push(L[i].toFixed(3)+':ON'); }
    console.log(f.split('/').pop(), out.slice(0, 60).join(' '));
  }
})();
