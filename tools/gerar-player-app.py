# Gera a página do Chiptune Player fora do blog (lucniemann.github.io/chiptune-player/app/) a partir do gadget do Blogger.
# Uso: python3 tools/gerar-player-app.py gadget-chiptune-player.html saida/index.html
import sys
g = open(sys.argv[1], encoding='utf-8').read()
CAB = """<!DOCTYPE html>
<!--
  Chiptune Player — fora do blog. Gerado de gadget/chiptune-player.html por tools/gerar-player-app.py (repositório registro-gamer).
  Copyright (C) 2026 Luc Niemann — https://github.com/LucNiemann/chiptune-player
  SPDX-License-Identifier: GPL-3.0-or-later
  Licença GPL 3 com termos adicionais de crédito (seção 7): veja ADDITIONAL-TERMS.md no repositório.
  GPL 3 license with additional attribution terms (section 7): see ADDITIONAL-TERMS.md in the repository.
-->
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Chiptune Player</title>
<meta name="description" content="Chiptune Player: música de videogame no navegador com o som do chip original.">
<meta name="theme-color" content="#070d07">
<link rel="icon" href="/registro-gamer/chiptune-player/icones/player.svg" type="image/svg+xml">
<link rel="manifest" href="/chiptune-player/manifest.webmanifest">
<style>
html,body{background:#070d07;margin:0;min-height:100%}
body{display:flex;justify-content:center;align-items:flex-start;padding:24px 12px}
body>#rgcp{max-width:420px}
</style>
</head>
<body>
"""
ROD = """
<script>
/* Fora do blog: abre direto na janela expandida; "fechar" volta para a página de apresentação */
(function(){
  function abre(){ var b=document.getElementById('rexpbtn'); if(b) b.click(); }
  if(document.readyState==='complete') setTimeout(abre,0); else window.addEventListener('load',function(){ setTimeout(abre,0); });
  var x=document.getElementById('rexp-close');
  if(x){ x.title='Chiptune Player'; x.addEventListener('click',function(e){ e.stopImmediatePropagation(); e.preventDefault(); location.href='/chiptune-player/'; },true); }
  var ex=document.getElementById('rexp');
  if(ex) ex.addEventListener('click',function(e){ if(e.target===ex) e.stopImmediatePropagation(); },true);
})();
</script>
<script src="/registro-gamer/chiptune-player/rg-stats.js" data-site="blog" async></script>
</body>
</html>
"""
open(sys.argv[2], 'w', encoding='utf-8').write(CAB + g + ROD)
