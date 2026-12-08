# Testes de regressão das conversões
Ideia do usuário (permanente): importar com perfeição para o Furnace, exportar com perfeição, e conferir cada formato
com ida e volta; todo arquivo consertado vira teste, e a cada mudança todos rodam de novo.
- `conv-fur.js`: converte VGM/VGZ em .fur (OUT=pasta node conv-fur.js arquivos...). Rodar antes e depois da mudança
  (com o vgm-midi.js antigo e o novo) e comparar os .fur (`cmp`): só pode mudar o que a mudança pretendia.
- `lista-vgm.txt`: 60 VGMs do acervo usados na comparação (2 por pasta).
- `taxa-hz.js`: mostra a taxa de quadros e a linha escolhidas.
- `ritmo-lag.py ref.wav fur.wav`: atraso entre o original e o convertido a cada 4 s (constante = ritmo certo).
- `compara-som.py`: parecença do espectro, volume, pico, estouro e largura do estéreo contra /tmp/mx/s_orig.wav (ajustar).
- `ida-e-volta/rodar-opn.sh CHIP [Hz]`: ida e volta do projeto de teste da família OPN e do AY (2203, 2608, 2610,
  2610b, ay) com todos os efeitos; `rodar-opn-reais.sh lista saida`: o mesmo com músicas reais ("chip|arquivo").
