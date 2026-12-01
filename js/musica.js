/* =====================================================
   HandChord — Teoria musical (performance.html)

   Escalas, graus, acordes, nomes de notas e frequências.
   Não usa o DOM: é só cálculo (por isso dá para testar à parte).

   Notas são guardadas como número MIDI (60 = Dó central) e a
   tonalidade como número de 0 (Dó) a 11 (Si).

   Escrito em ES5 para funcionar em navegadores antigos.
   ===================================================== */
(function (global) {
  'use strict';

  var HC = global.HandChord = global.HandChord || {};

  var NOMES_SUSTENIDO = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var NOMES_BEMOL = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

  // Tonalidades escritas com bemóis (F, Sib, Mib, Láb, Réb, Solb); as demais usam sustenidos
  var TONICAS_COM_BEMOL = { 1: true, 3: true, 5: true, 6: true, 8: true, 10: true };

  // Caixa de seleção de escalas: de Dó a Si, com sustenidos e bemóis
  var ESCALAS = [
    { valor: 0, rotulo: 'Dó (C)' },
    { valor: 1, rotulo: 'Dó#/Réb (C#/Db)' },
    { valor: 2, rotulo: 'Ré (D)' },
    { valor: 3, rotulo: 'Ré#/Mib (D#/Eb)' },
    { valor: 4, rotulo: 'Mi (E)' },
    { valor: 5, rotulo: 'Fá (F)' },
    { valor: 6, rotulo: 'Fá#/Solb (F#/Gb)' },
    { valor: 7, rotulo: 'Sol (G)' },
    { valor: 8, rotulo: 'Sol#/Láb (G#/Ab)' },
    { valor: 9, rotulo: 'Lá (A)' },
    { valor: 10, rotulo: 'Lá#/Sib (A#/Bb)' },
    { valor: 11, rotulo: 'Si (B)' }
  ];

  // Semitons de cada grau da escala maior e o nome de cada grau
  var SEMITONS_DO_GRAU = [0, 2, 4, 5, 7, 9, 11];
  var GRAUS = [
    { romano: 'I', funcao: 'Tônica' },
    { romano: 'II', funcao: 'Supertônica' },
    { romano: 'III', funcao: 'Mediante' },
    { romano: 'IV', funcao: 'Subdominante' },
    { romano: 'V', funcao: 'Dominante' },
    { romano: 'VI', funcao: 'Superdominante' },
    { romano: 'VII', funcao: 'Sensível' }
  ];

  var OITAVA_BAIXA = 48; // Dó 3
  var OITAVA_ALTA = 60;  // Dó 4

  function modulo12(n) { return ((n % 12) + 12) % 12; }

  function usaBemol(tonica) { return !!TONICAS_COM_BEMOL[modulo12(tonica)]; }

  // Nome da nota na tonalidade escolhida (Fá#/Solb usa bemóis, como no app original: "Bb")
  function nomeNota(classeDeAltura, tonica) {
    var tabela = usaBemol(tonica) ? NOMES_BEMOL : NOMES_SUSTENIDO;
    return tabela[modulo12(classeDeAltura)];
  }

  function frequencia(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

  var LETRAS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  var CLASSE_DA_LETRA = [0, 2, 4, 5, 7, 9, 11];

  // Nome da terça dentro de um acorde: usa a letra da raiz + 2 (Dó menor -> Mib, não Ré#).
  // Se der um nome incômodo (dobrado ou Cb, Fb, E#, B#), usa o nome da tonalidade.
  function nomeDaTerca(nomeDaRaiz, classeDaTerca, tonica) {
    var letraDaRaiz = LETRAS.indexOf(nomeDaRaiz.charAt(0));
    var letra = (letraDaRaiz + 2) % 7;
    var diferenca = modulo12(classeDaTerca - CLASSE_DA_LETRA[letra]);
    if (diferenca > 6) { diferenca -= 12; }
    var nome = null;
    if (diferenca === 0) { nome = LETRAS[letra]; }
    else if (diferenca === 1) { nome = LETRAS[letra] + '#'; }
    else if (diferenca === -1) { nome = LETRAS[letra] + 'b'; }
    if (nome === null || nome === 'Cb' || nome === 'Fb' || nome === 'E#' || nome === 'B#') {
      return nomeNota(classeDaTerca, tonica);
    }
    return nome;
  }

  /*
    Monta o acorde que as mãos estão formando.
    opcoes:
      tonica        0 a 11
      grau          1 a 7
      menor         true = acorde menor (mão esquerda inclinada para fora)
      voz           'triade' | 'inversao' | 'setima' | 'dominante'   (dedos da mão direita)
      oitavaBaixa   true = uma oitava abaixo (polegar da mão direita para fora)
      deslocamento  -1, 0 ou +1 semitom (altura da mão esquerda)
  */
  function montarAcorde(opcoes) {
    var tonica = modulo12(opcoes.tonica || 0);
    var indiceGrau = Math.min(7, Math.max(1, opcoes.grau || 1)) - 1;
    var menor = !!opcoes.menor;
    var voz = opcoes.voz || 'triade';
    var baixa = !!opcoes.oitavaBaixa;
    var deslocamento = opcoes.deslocamento || 0;

    var raizPc = modulo12(tonica + SEMITONS_DO_GRAU[indiceGrau]);
    var raiz = (baixa ? OITAVA_BAIXA : OITAVA_ALTA) + raizPc;
    var terca = menor ? 3 : 4;

    var intervalos;
    var sufixo;
    var qualidade;
    var inversao = false;

    if (voz === 'inversao') {
      intervalos = [terca, 7, 12];
      sufixo = menor ? 'm' : '';
      qualidade = (menor ? 'Menor' : 'Maior') + ' · 1ª inversão';
      inversao = true;
    } else if (voz === 'setima') {
      intervalos = menor ? [0, 3, 7, 10] : [0, 4, 7, 11];
      sufixo = menor ? 'm7' : 'maj7';
      qualidade = menor ? '7ª menor' : '7ª maior';
    } else if (voz === 'dominante') {
      intervalos = menor ? [0, 3, 6, 9] : [0, 4, 7, 10];
      sufixo = menor ? 'dim7' : '7';
      qualidade = menor ? '7ª diminuta' : '7ª dominante';
    } else {
      intervalos = [0, terca, 7];
      sufixo = menor ? 'm' : '';
      qualidade = menor ? 'Menor' : 'Maior';
    }

    var notas = [];
    for (var i = 0; i < intervalos.length; i++) { notas.push(raiz + intervalos[i] + deslocamento); }

    var nomeDaRaiz = nomeNota(raizPc + deslocamento, tonica);
    var simbolo = nomeDaRaiz + sufixo;
    if (inversao) { simbolo += '/' + nomeDaTerca(nomeDaRaiz, modulo12(raizPc + terca + deslocamento), tonica); }

    if (baixa) { qualidade += ' (−8ª)'; }
    if (deslocamento > 0) { qualidade += ' · +1 semitom'; }
    if (deslocamento < 0) { qualidade += ' · −1 semitom'; }

    var romano = GRAUS[indiceGrau].romano;
    return {
      notas: notas,
      simbolo: simbolo,
      romano: menor ? romano.toLowerCase() : romano,
      funcao: GRAUS[indiceGrau].funcao,
      qualidade: qualidade,
      grau: indiceGrau + 1,
      menor: menor
    };
  }

  HC.musica = {
    ESCALAS: ESCALAS,
    GRAUS: GRAUS,
    nomeNota: nomeNota,
    usaBemol: usaBemol,
    frequencia: frequencia,
    montarAcorde: montarAcorde
  };

  if (typeof module !== 'undefined' && module.exports) { module.exports = HC.musica; }
})(typeof window !== 'undefined' ? window : globalThis);
