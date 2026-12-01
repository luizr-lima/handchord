/* =====================================================
   HandChord — Arquivo MIDI (.mid)

   Transforma a lista de eventos de uma performance em um arquivo
   MIDI padrão (formato 0, uma trilha), que abre em qualquer programa
   de música (GarageBand, FL Studio, MuseScore, Reaper...).
   Não usa o DOM: é só cálculo (por isso dá para testar à parte).

   Eventos (guardados também no Local Storage, de forma compacta):
     [ms, 'p', 'quente']              troca de instrumento
     [ms, 'c', 'Bb', 'III']           acorde (vira um marcador no arquivo)
     [ms, 'n', 60, 100]               nota ligada (número MIDI, intensidade)
     [ms, 'f', 60]                    nota desligada
     [ms, 'v', 0 a 127]               volume (controle 7)
     [ms, 't', 0 a 127]               tom / filtro (controle 74)

   Escrito em ES5 para funcionar em navegadores antigos.
   ===================================================== */
(function (global) {
  'use strict';

  var HC = global.HandChord = global.HandChord || {};

  var DIVISAO = 480;          // pulsos por semínima
  var MICROSSEGUNDOS = 500000; // 120 batidas por minuto
  var TICKS_POR_SEGUNDO = 960; // 480 pulsos x 2 batidas por segundo

  // Programas do General MIDI (começam em 0) parecidos com cada som do sintetizador
  var PROGRAMAS = { quente: 89, brilhante: 81, retro: 80, cordas: 48, metais: 61 };

  function textoParaBytes(texto) {
    var utf8 = unescape(encodeURIComponent(String(texto)));
    var bytes = [];
    for (var i = 0; i < utf8.length; i++) { bytes.push(utf8.charCodeAt(i) & 255); }
    return bytes;
  }

  // Número de tamanho variável (VLQ): 7 bits por byte, o último sem o bit alto
  function variavel(valor) {
    var v = Math.max(0, Math.floor(valor));
    var bytes = [v & 127];
    v = v >> 7;
    while (v > 0) {
      bytes.unshift((v & 127) | 128);
      v = v >> 7;
    }
    return bytes;
  }

  function quatroBytes(n) { return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]; }
  function doisBytes(n) { return [(n >>> 8) & 255, n & 255]; }

  function limitar(n, a, b) { return Math.min(b, Math.max(a, Math.round(n))); }

  // Ordem dentro do mesmo instante: instrumento, marcador, controles, notas desligadas, notas ligadas
  var PRIORIDADE = { p: 0, c: 1, v: 2, t: 2, f: 3, n: 4 };

  function criarArquivo(eventos, opcoes) {
    var o = opcoes || {};
    var canal = 0;
    var lista = [];
    var i;

    for (i = 0; i < eventos.length; i++) {
      var e = eventos[i];
      if (!e || typeof e[0] !== 'number' || !PRIORIDADE.hasOwnProperty(e[1])) { continue; }
      lista.push({ ticks: Math.round(e[0] * TICKS_POR_SEGUNDO / 1000), ordem: PRIORIDADE[e[1]], indice: i, e: e });
    }
    lista.sort(function (a, b) { return (a.ticks - b.ticks) || (a.ordem - b.ordem) || (a.indice - b.indice); });

    var trilha = [];
    var ultimo = 0;

    function acrescentar(ticks, bytes) {
      trilha = trilha.concat(variavel(ticks - ultimo), bytes);
      ultimo = ticks;
    }

    // Cabeçalho da trilha: nome, compasso 4/4 e andamento
    var nome = textoParaBytes(o.nome || 'HandChord');
    trilha = trilha.concat([0, 255, 3], variavel(nome.length), nome);
    trilha = trilha.concat([0, 255, 88, 4, 4, 2, 24, 8]);
    trilha = trilha.concat([0, 255, 81, 3, (MICROSSEGUNDOS >> 16) & 255, (MICROSSEGUNDOS >> 8) & 255, MICROSSEGUNDOS & 255]);

    // Instrumento inicial (pode ser trocado durante a performance); se os eventos já começam
    // com a escolha do instrumento em 0 s, ela é que vale e não se repete aqui
    var jaTemInstrumentoNoInicio = false;
    for (i = 0; i < lista.length; i++) {
      if (lista[i].e[1] === 'p' && lista[i].ticks === 0 && PROGRAMAS.hasOwnProperty(lista[i].e[2])) { jaTemInstrumentoNoInicio = true; }
    }
    if (!jaTemInstrumentoNoInicio) {
      var instrumentoInicial = PROGRAMAS.hasOwnProperty(o.instrumento) ? PROGRAMAS[o.instrumento] : PROGRAMAS.quente;
      trilha = trilha.concat([0, 192 | canal, instrumentoInicial]);
    }

    for (i = 0; i < lista.length; i++) {
      var ev = lista[i].e;
      var t = lista[i].ticks;
      var tipo = ev[1];

      if (tipo === 'p') {
        if (PROGRAMAS.hasOwnProperty(ev[2])) { acrescentar(t, [192 | canal, PROGRAMAS[ev[2]]]); }
      } else if (tipo === 'c') {
        var marcador = textoParaBytes(ev[2] + (ev[3] ? ' (' + ev[3] + ')' : ''));
        acrescentar(t, [255, 6].concat(variavel(marcador.length), marcador));
      } else if (tipo === 'n') {
        acrescentar(t, [144 | canal, limitar(ev[2], 0, 127), limitar(ev[3] === undefined ? 100 : ev[3], 1, 127)]);
      } else if (tipo === 'f') {
        acrescentar(t, [128 | canal, limitar(ev[2], 0, 127), 0]);
      } else if (tipo === 'v') {
        acrescentar(t, [176 | canal, 7, limitar(ev[2], 0, 127)]);
      } else if (tipo === 't') {
        acrescentar(t, [176 | canal, 74, limitar(ev[2], 0, 127)]);
      }
    }

    // Fim da trilha, logo depois do último evento (ou após a duração, se informada)
    var fim = o.duracaoMs !== undefined ? Math.round(o.duracaoMs * TICKS_POR_SEGUNDO / 1000) : ultimo;
    acrescentar(Math.max(ultimo, fim), [255, 47, 0]);

    var cabecalho = textoParaBytes('MThd').concat(quatroBytes(6), doisBytes(0), doisBytes(1), doisBytes(DIVISAO));
    var corpo = textoParaBytes('MTrk').concat(quatroBytes(trilha.length), trilha);
    return new Uint8Array(cabecalho.concat(corpo));
  }

  HC.midi = {
    criarArquivo: criarArquivo,
    variavel: variavel,
    PROGRAMAS: PROGRAMAS,
    TICKS_POR_SEGUNDO: TICKS_POR_SEGUNDO
  };

  if (typeof module !== 'undefined' && module.exports) { module.exports = HC.midi; }
})(typeof window !== 'undefined' ? window : globalThis);
