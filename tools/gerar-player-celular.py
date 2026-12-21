# Gera chiptune-player/celular.html: a tela do Chiptune Player do programa para Android, para a aba Chiptune do gadget
# do celular (gadget-mobile.html). O gadget busca este arquivo e abre num quadro do próprio blog (srcdoc): as playlists,
# favoritas e arquivos do aparelho são os mesmos de antes, e a tela muda junto com a do PC sem recolar o gadget.
# Uso: python3 tools/gerar-player-celular.py gadget-chiptune-player.html chiptune-player/celular.html
import sys
g = open(sys.argv[1], encoding='utf-8').read()
CAB = """<!DOCTYPE html>
<!--
  Chiptune Player — aba Chiptune do celular. Gerado de gadget/chiptune-player.html por tools/gerar-player-celular.py.
  Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/chiptune-player
  SPDX-License-Identifier: GPL-3.0-or-later
  Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório.
-->
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<title>Chiptune Player</title>
<script>
// o contador de visitas é o do blog
window.rgEv=function(g,a,d){ try{ var p=window.parent; if(p.rgEv) p.rgEv(g,a,d); else (p.rgEvQ=p.rgEvQ||[]).push([g,a,d]); }catch(e){} };
</script>
<style>
html,body{background:#070d07;margin:0;height:100%;overflow:hidden;-webkit-tap-highlight-color:transparent}
body>#rgcp{max-width:420px}
#rexp{background:#040804!important}
#rexp:not(.wide) .rexp-panel{width:100vw!important;max-width:none!important;border-left:0;border-right:0}
#rexp-close{display:none!important}
/* outra aba do blog aberta com música tocando: só a barrinha */
#rg-mini{display:none;position:fixed;left:0;top:0;right:0;height:56px;box-sizing:border-box;z-index:100000;background:#070d07;border-bottom:1px solid #1a3a1a;align-items:center;gap:6px;padding:0 10px;font-family:'Share Tech Mono',monospace}
body.mini #rg-mini{display:flex}
body.mini #rexp{display:none!important}
#rg-mini .t{flex:1;min-width:0;cursor:pointer}
#rg-mini .t div{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rg-mini .n{color:#39ff14;font-size:13px}#rg-mini .p{color:#39a839;font-size:10px;margin-top:3px}
#rg-mini button{flex:none;width:40px;height:38px;background:rgba(57,255,20,.07);border:1px solid #1e3a1e;border-radius:4px;color:#00cc44;font-size:13px;padding:0}
#rg-mini button.pp{border-color:#00cc44;color:#39ff14;font-size:17px}
</style>
</head>
<body>
"""
ROD = r"""
<div id="rg-mini"><div class="t"><div class="n"></div><div class="p"></div></div><button type="button" data-c="rexp-prev">&#9664;&#9664;</button><button type="button" class="pp" data-c="rexp-pp">&#9654;</button><button type="button" data-c="rexp-next">&#9654;&#9654;</button></div>
<script>
(function(){
  function g(i){ return document.getElementById(i); }
  function abre(){ var b=g('rexpbtn'); if(b) b.click(); }
  if(document.readyState==='complete') setTimeout(abre,0); else window.addEventListener('load',function(){ setTimeout(abre,0); });
  var ex=g('rexp'); if(ex) ex.addEventListener('click',function(e){ if(e.target===ex) e.stopImmediatePropagation(); },true);
  var mini=g('rg-mini');
  mini.addEventListener('click',function(e){
    var b=e.target.closest('button'); if(b){ g(b.getAttribute('data-c')).click(); return; }
    try{ window.parent.rgm.goTab('chiptune'); }catch(x){}
  });
  // camadas abertas, para o Voltar do celular: menu/janelinha, tela cheia, busca e pastas
  function pop(){ var l=document.querySelectorAll('.rgr-pop,.rgr-ov,.rgr-milk'); return l.length?l[l.length-1]:null; }
  function cheia(){ return ex.classList.contains('visfull')||ex.classList.contains('scfull'); }
  function busca(){ var i=g('rexp-search-inp'); return !!(i&&i.value.trim()); }
  function pastas(){ return g('rexp-crumb').querySelectorAll('.sep').length; }
  function nivel(){ return (pop()?1:0)+(cheia()?1:0)+(busca()?1:0)+pastas(); }
  function esc(){ document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); }
  var ult=0, tinha='';
  window.rgCel={
    nivel:nivel,
    voltar:function(){
      var p=pop(), ok=true;
      if(p){ esc(); if(p.parentNode) p.remove(); }
      else if(cheia()) (ex.classList.contains('visfull')?g('rexp-vis-tam'):g('rsc-full')).click();
      else if(busca()) g('rexp-search-clr').click();
      else if(pastas()){ var s=[].filter.call(g('rexp-crumb').children,function(x){ return x.tagName==='SPAN'&&!x.classList.contains('sep'); }); if(s.length>1) s[s.length-2].click(); }
      else ok=false;
      ult=nivel(); return ok;
    },
    temMusica:function(){ return !g('rgame').classList.contains('idle'); },
    mini:function(on){ document.body.classList.toggle('mini',!!on); }
  };
  setInterval(function(){
    var n=nivel(); if(n!==ult){ ult=n; try{ window.parent.rgCelNivel(n); }catch(e){} }
    var nm=(g('rnowtrack').textContent||'').replace(/^\u266a\s*/,''), pl=[g('rgame').textContent,g('rexp-plat').textContent].filter(Boolean).join(' \u00b7 '), pp=g('rexp-pp').textContent, k=nm+'|'+pl+'|'+pp;
    if(k!==tinha){ tinha=k; mini.querySelector('.n').textContent=nm; mini.querySelector('.p').textContent=pl; mini.querySelector('.pp').textContent=pp; try{ window.parent.rgCelMusica(); }catch(e){} }
  },200);
})();
</script>
</body>
</html>
"""
open(sys.argv[2], 'w', encoding='utf-8').write(CAB + g + ROD)
