/* =====================================================
   HandChord — Gestos das mãos (performance.html)

   Recebe os 21 pontos de uma mão (landmarks do MediaPipe, em
   coordenadas normalizadas da câmera) e descobre:
   - quais dedos estão esticados e se o polegar está para fora
   - a inclinação da mão (para dentro ou para fora)
   - o grau da escala (mão esquerda) e a qualidade do acorde (mão direita)
   Não usa o DOM: é só cálculo (por isso dá para testar à parte).

   Pontos da mão: 0 punho; polegar 1-4; indicador 5-8; médio 9-12;
   anelar 13-16; mínimo 17-20 (a ponta de cada dedo é o último número).

   Escrito em ES5 para funcionar em navegadores antigos.
   ===================================================== */
(function (global) {
  'use strict';

  var HC = global.HandChord = global.HandChord || {};

  // "Retidão" do dedo = distância em linha reta (base até a ponta) dividida pelo comprimento
  // do dedo ao longo das juntas: perto de 1 = esticado; bem menor = dobrado.
  // Dois limites (histerese) evitam que o dedo "pisque" quando está no meio do caminho.
  var RETIDAO_SOBE = 0.80;
  var RETIDAO_DESCE = 0.70;

  // Polegar para fora: distância da ponta do polegar até a base do indicador, em tamanhos de palma
  var POLEGAR_FORA_SOBE = 0.62;
  var POLEGAR_FORA_DESCE = 0.48;

  var ARTICULACOES = {
    indicador: [5, 6, 7, 8],
    medio: [9, 10, 11, 12],
    anelar: [13, 14, 15, 16],
    minimo: [17, 18, 19, 20]
  };

  function ponto3d(p, largura, altura) {
    return { x: p.x * largura, y: p.y * altura, z: (p.z || 0) * largura };
  }

  function distancia(a, b) {
    var dx = a.x - b.x;
    var dy = a.y - b.y;
    var dz = a.z - b.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  function retidao(pontos, ids, largura, altura) {
    var a = ponto3d(pontos[ids[0]], largura, altura);
    var b = ponto3d(pontos[ids[1]], largura, altura);
    var c = ponto3d(pontos[ids[2]], largura, altura);
    var d = ponto3d(pontos[ids[3]], largura, altura);
    var percurso = distancia(a, b) + distancia(b, c) + distancia(c, d);
    return percurso > 0 ? distancia(a, d) / percurso : 0;
  }

  /*
    Analisa uma mão.
      pontos     21 pontos {x, y, z} normalizados (0 a 1) da câmera, sem espelhar
      largura    largura do vídeo em pixels (para não distorcer os ângulos)
      altura     altura do vídeo em pixels
      anterior   análise anterior da mesma mão (usada na histerese), ou null
  */
  function analisarMao(pontos, largura, altura, anterior) {
    var dedos = {};
    var nome;
    var estendidos = 0;

    for (nome in ARTICULACOES) {
      if (Object.prototype.hasOwnProperty.call(ARTICULACOES, nome)) {
        var r = retidao(pontos, ARTICULACOES[nome], largura, altura);
        var antes = !!(anterior && anterior.dedos[nome]);
        var esticado = antes ? r > RETIDAO_DESCE : r > RETIDAO_SOBE;
        dedos[nome] = esticado;
        if (esticado) { estendidos++; }
      }
    }

    // Polegar: tamanho de referência = punho até a base do dedo médio
    var punho = ponto3d(pontos[0], largura, altura);
    var palma = distancia(punho, ponto3d(pontos[9], largura, altura)) || 1;
    var razao = distancia(ponto3d(pontos[4], largura, altura), ponto3d(pontos[5], largura, altura)) / palma;
    var polegarAntes = !!(anterior && anterior.dedos.polegar);
    dedos.polegar = polegarAntes ? razao > POLEGAR_FORA_DESCE : razao > POLEGAR_FORA_SOBE;

    // Inclinação: ângulo do eixo da mão (punho até o meio das bases dos dedos); 0 = para cima,
    // positivo = inclinada para a direita da imagem original (sem espelhar)
    var bases = [5, 9, 13, 17];
    var mx = 0;
    var my = 0;
    for (var i = 0; i < bases.length; i++) {
      mx += pontos[bases[i]].x * largura / bases.length;
      my += pontos[bases[i]].y * altura / bases.length;
    }
    var angulo = Math.atan2(mx - punho.x, -(my - punho.y)) * 180 / Math.PI;

    // Centro da palma (coordenadas normalizadas da câmera)
    var palmaIds = [0, 5, 9, 13, 17];
    var cx = 0;
    var cy = 0;
    for (var j = 0; j < palmaIds.length; j++) {
      cx += pontos[palmaIds[j]].x / palmaIds.length;
      cy += pontos[palmaIds[j]].y / palmaIds.length;
    }

    return {
      dedos: dedos,
      quantidade: estendidos,      // dedos esticados, sem contar o polegar (0 a 4)
      polegarFora: dedos.polegar,
      angulo: angulo,
      centro: { x: cx, y: cy },
      tamanhoPalma: palma
    };
  }

  /*
    Mão esquerda: grau da escala (0 = nenhum / punho fechado).
    1 dedo = I, 2 = II, 3 = III, 4 dedos = IV, 5 (com o polegar) = V,
    indicador + mínimo = VI, indicador + mínimo + polegar = VII.
  */
  function grauDaMaoEsquerda(dedos) {
    var i = dedos.indicador;
    var m = dedos.medio;
    var a = dedos.anelar;
    var k = dedos.minimo;
    var p = dedos.polegar;

    if (i && k && !m && !a) { return p ? 7 : 6; }

    var n = (i ? 1 : 0) + (m ? 1 : 0) + (a ? 1 : 0) + (k ? 1 : 0);
    if (n === 4) { return p ? 5 : 4; }
    return n;
  }

  /*
    Mão direita: qualidade do acorde pelos dedos (sem o polegar, que escolhe a oitava).
    1 = posição fundamental, 2 = 1ª inversão, 3 = 7ª maior/menor, 4 = 7ª dominante/diminuta.
    0 dedos (punho fechado) = nenhuma: no modo de duas mãos o som para.
  */
  function vozDaMaoDireita(quantidade) {
    if (quantidade === 1) { return 'triade'; }
    if (quantidade === 2) { return 'inversao'; }
    if (quantidade === 3) { return 'setima'; }
    if (quantidade === 4) { return 'dominante'; }
    return null;
  }

  // Graus de inclinação "para dentro" (em direção ao centro da tela, vista espelhada).
  // Mão esquerda fica do lado esquerdo da tela; a direita, do lado direito.
  function inclinacaoParaDentro(angulo, lado) {
    return lado === 'esquerda' ? -angulo : angulo;
  }

  function limitar(valor, minimo, maximo) { return Math.min(maximo, Math.max(minimo, valor)); }

  // Mão esquerda inclinada para dentro = maior; para fora = menor (zona neutra de 5 graus: mantém o que estava)
  var FOLGA_MAIOR_MENOR = 5;
  function eMenor(grausParaDentro, eraMenor) {
    if (grausParaDentro > FOLGA_MAIOR_MENOR) { return false; }
    if (grausParaDentro < -FOLGA_MAIOR_MENOR) { return true; }
    return !!eraMenor;
  }

  // Ajuste de semitom pela altura da mão esquerda (0 = topo da tela, 1 = base):
  // topo 50% = sobe 1 semitom; meio 30% = normal; base 20% = desce 1 semitom
  function deslocamentoPelaAltura(alturaNaTela, subir, descer) {
    if (subir && alturaNaTela < 0.5) { return 1; }
    if (descer && alturaNaTela > 0.8) { return -1; }
    return 0;
  }

  // Volume pela altura da mão direita: mais alta = mais forte (0,04 a 1)
  function volumePelaAltura(alturaNaTela) {
    var v = limitar((0.9 - alturaNaTela) / 0.8, 0, 1);
    return 0.04 + 0.96 * v * v;
  }

  // "Tom" em porcentagem (-100 a +100): inclinação da mão direita para dentro = mais filtro (negativo)
  var ANGULO_MAXIMO_DO_TOM = 40;
  function tomPelaInclinacao(grausParaDentro) {
    return Math.round(-limitar(grausParaDentro / ANGULO_MAXIMO_DO_TOM, -1, 1) * 100);
  }

  // Frequência de corte do filtro passa-baixa: de 750 Hz (-100%) a 12 kHz (+100%), 3 kHz no meio
  function frequenciaDoFiltro(tomPercentual) {
    return 3000 * Math.pow(4, tomPercentual / 100);
  }

  // Centro da palma (coordenadas normalizadas da câmera), usado para saber de que lado da tela a mão está
  function centroDaPalma(pontos) {
    var ids = [0, 5, 9, 13, 17];
    var cx = 0;
    var cy = 0;
    for (var i = 0; i < ids.length; i++) {
      cx += pontos[ids[i]].x / ids.length;
      cy += pontos[ids[i]].y / ids.length;
    }
    return { x: cx, y: cy };
  }

  /*
    Define quem é a mão esquerda e quem é a direita.
      deteccoes   [{ rotulo: 'Left'|'Right', xTela: 0 a 1 (já espelhado), ... }]
      opcoes      { inverterRotulos: o app descobriu que os rótulos do MediaPipe vêm ao contrário,
                    trocarMaos: preferência de quem toca (ex.: canhoto) — troca esquerda e direita }
    Com duas mãos, vale a posição na tela (a mais à esquerda é a esquerda). Com uma, vale o rótulo
    do MediaPipe, que considera a imagem espelhada — por isso, com o vídeo "normal", ele é trocado.
  */
  function atribuirMaos(deteccoes, opcoes) {
    var o = opcoes || {};
    var saida = { esquerda: null, direita: null };

    if (deteccoes.length >= 2) {
      var ordenadas = deteccoes.slice(0, 2).sort(function (a, b) { return a.xTela - b.xTela; });
      saida.esquerda = ordenadas[0];
      saida.direita = ordenadas[1];
    } else if (deteccoes.length === 1) {
      var d = deteccoes[0];
      var ladoReal = d.rotulo === 'Left' ? 'direita' : 'esquerda';
      if (o.inverterRotulos) { ladoReal = ladoReal === 'direita' ? 'esquerda' : 'direita'; }
      saida[ladoReal] = d;
    }

    if (o.trocarMaos) {
      var troca = saida.esquerda;
      saida.esquerda = saida.direita;
      saida.direita = troca;
    }
    return saida;
  }

  HC.gestos = {
    analisarMao: analisarMao,
    grauDaMaoEsquerda: grauDaMaoEsquerda,
    vozDaMaoDireita: vozDaMaoDireita,
    inclinacaoParaDentro: inclinacaoParaDentro,
    eMenor: eMenor,
    deslocamentoPelaAltura: deslocamentoPelaAltura,
    volumePelaAltura: volumePelaAltura,
    tomPelaInclinacao: tomPelaInclinacao,
    frequenciaDoFiltro: frequenciaDoFiltro,
    atribuirMaos: atribuirMaos,
    centroDaPalma: centroDaPalma
  };

  if (typeof module !== 'undefined' && module.exports) { module.exports = HC.gestos; }
})(typeof window !== 'undefined' ? window : globalThis);
