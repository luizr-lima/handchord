/* =====================================================
   HandChord — Sintetizador (performance.html)

   Gera os sons com a Web Audio API do navegador (osciladores e filtros),
   sem arquivos de áudio nem bibliotecas.

   criarMotor(contexto) devolve um motor com:
   - tocar(notasMidi)         toca o acorde (mantém as notas em comum e solta as outras)
   - parar()                  solta todas as notas
   - definirVolume(0 a 1)     volume geral (mão direita: altura)
   - definirFiltro(hz)        corte do filtro passa-baixa (mão direita: inclinação)
   - definirInstrumento(nome) 'quente' | 'brilhante' | 'retro' | 'cordas' | 'metais'
   - analisador               para desenhar a forma de onda
   - saida                    nó de saída do som (usado para gravar)
   O contexto pode ser um AudioContext (som ao vivo) ou um OfflineAudioContext (testes).

   Escrito em ES5 para funcionar em navegadores antigos.
   ===================================================== */
(function (global) {
  'use strict';

  var HC = global.HandChord = global.HandChord || {};

  // camadas: cada uma é um oscilador (tipo da onda, desafinação em centésimos de semitom,
  // volume relativo e, opcionalmente, deslocamento de oitava)
  var INSTRUMENTOS = {
    quente: {
      rotulo: 'Synth Quente',
      ataque: 0.07, soltura: 0.55, nivel: 0.30,
      camadas: [
        { tipo: 'triangle', cents: 0, ganho: 0.65 },
        { tipo: 'sawtooth', cents: 7, ganho: 0.18 },
        { tipo: 'sawtooth', cents: -7, ganho: 0.18 }
      ]
    },
    brilhante: {
      rotulo: 'Synth Brilhante',
      ataque: 0.015, soltura: 0.30, nivel: 0.20,
      camadas: [
        { tipo: 'sawtooth', cents: -10, ganho: 0.45 },
        { tipo: 'sawtooth', cents: 10, ganho: 0.45 },
        { tipo: 'square', cents: 0, ganho: 0.14, oitava: 1 }
      ]
    },
    retro: {
      rotulo: 'Synth Retrô',
      ataque: 0.005, soltura: 0.10, nivel: 0.20,
      camadas: [
        { tipo: 'square', cents: 0, ganho: 0.55 },
        { tipo: 'square', cents: 5, ganho: 0.22, oitava: 1 }
      ],
      vibrato: { hz: 6, cents: 9, atraso: 0.18 }
    },
    cordas: {
      rotulo: 'Cordas',
      ataque: 0.35, soltura: 0.85, nivel: 0.19,
      camadas: [
        { tipo: 'sawtooth', cents: -14, ganho: 0.34 },
        { tipo: 'sawtooth', cents: 0, ganho: 0.34 },
        { tipo: 'sawtooth', cents: 14, ganho: 0.34 }
      ],
      vibrato: { hz: 5.2, cents: 7, atraso: 0.5 }
    },
    metais: {
      rotulo: 'Metais',
      ataque: 0.10, soltura: 0.22, nivel: 0.22,
      camadas: [
        { tipo: 'sawtooth', cents: 0, ganho: 0.55 },
        { tipo: 'sawtooth', cents: 6, ganho: 0.35 }
      ],
      filtroDaVoz: { de: 600, para: 3600, tempo: 0.16 }
    }
  };

  function frequencia(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

  function criarVoz(ctx, saida, inst, midi, quando, nivel) {
    var envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, quando);
    envelope.gain.linearRampToValueAtTime(1, quando + inst.ataque);

    var nivelDaVoz = ctx.createGain();
    nivelDaVoz.gain.setValueAtTime(nivel, quando);

    var destinoDasCamadas = envelope;
    if (inst.filtroDaVoz) {
      var filtroDaVoz = ctx.createBiquadFilter();
      filtroDaVoz.type = 'lowpass';
      filtroDaVoz.Q.value = 1.2;
      filtroDaVoz.frequency.setValueAtTime(inst.filtroDaVoz.de, quando);
      filtroDaVoz.frequency.exponentialRampToValueAtTime(inst.filtroDaVoz.para, quando + inst.filtroDaVoz.tempo);
      filtroDaVoz.connect(envelope);
      destinoDasCamadas = filtroDaVoz;
    }

    envelope.connect(nivelDaVoz);
    nivelDaVoz.connect(saida);

    var osciladores = [];
    var f = frequencia(midi);
    var i;
    for (i = 0; i < inst.camadas.length; i++) {
      var c = inst.camadas[i];
      var osc = ctx.createOscillator();
      osc.type = c.tipo;
      osc.frequency.value = f * Math.pow(2, c.oitava || 0);
      osc.detune.value = c.cents;
      var g = ctx.createGain();
      g.gain.value = c.ganho;
      osc.connect(g);
      g.connect(destinoDasCamadas);
      osc.start(quando);
      osciladores.push(osc);
    }

    var lfo = null;
    if (inst.vibrato) {
      lfo = ctx.createOscillator();
      lfo.frequency.value = inst.vibrato.hz;
      var profundidade = ctx.createGain();
      profundidade.gain.setValueAtTime(0, quando);
      profundidade.gain.linearRampToValueAtTime(inst.vibrato.cents, quando + inst.vibrato.atraso + 0.4);
      lfo.connect(profundidade);
      for (i = 0; i < osciladores.length; i++) { profundidade.connect(osciladores[i].detune); }
      lfo.start(quando);
    }

    return {
      midi: midi,
      nivel: nivelDaVoz,
      soltar: function (t) {
        var g = envelope.gain;
        try {
          g.cancelScheduledValues(t);
          g.setValueAtTime(Math.max(g.value, 0.0001), t);
          g.setTargetAtTime(0, t, inst.soltura / 3);
        } catch (erro) { /* sem automação disponível */ }
        var fim = t + inst.soltura * 2.4 + 0.05; // só corta o oscilador quando o som já decaiu mais de 60 dB
        for (var k = 0; k < osciladores.length; k++) { try { osciladores[k].stop(fim); } catch (e1) { /* já parado */ } }
        if (lfo) { try { lfo.stop(fim); } catch (e2) { /* já parado */ } }
        osciladores[0].onended = function () {
          try { nivelDaVoz.disconnect(); envelope.disconnect(); } catch (e3) { /* já desligado */ }
        };
      }
    };
  }

  function criarMotor(ctx) {
    var filtro = ctx.createBiquadFilter();
    filtro.type = 'lowpass';
    filtro.frequency.value = 3000;
    filtro.Q.value = 0.7;

    var mestre = ctx.createGain();
    mestre.gain.value = 0;

    var compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.knee.value = 20;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.01;
    compressor.release.value = 0.2;

    var analisador = ctx.createAnalyser();
    analisador.fftSize = 1024;

    filtro.connect(mestre);
    mestre.connect(compressor);
    compressor.connect(ctx.destination);
    compressor.connect(analisador);

    var vozes = {};
    var instrumento = 'quente';
    var acordeAtual = [];
    var trocouInstrumento = false;

    function nivelDeCadaVoz(quantidade) {
      return INSTRUMENTOS[instrumento].nivel / Math.sqrt(Math.max(1, quantidade));
    }

    function soltarTudo() {
      var t = ctx.currentTime;
      for (var chave in vozes) {
        if (Object.prototype.hasOwnProperty.call(vozes, chave)) {
          vozes[chave].soltar(t);
          delete vozes[chave];
        }
      }
    }

    function tocar(notas) {
      var t = ctx.currentTime;
      var inst = INSTRUMENTOS[instrumento];
      var novas = {};
      var i;

      if (trocouInstrumento) { soltarTudo(); trocouInstrumento = false; }

      for (i = 0; i < notas.length; i++) { novas[notas[i]] = true; }

      // solta as notas que saíram do acorde
      for (var chave in vozes) {
        if (Object.prototype.hasOwnProperty.call(vozes, chave) && !novas[chave]) {
          vozes[chave].soltar(t);
          delete vozes[chave];
        }
      }

      // acende as notas novas; as notas em comum continuam soando sem corte
      var nivel = nivelDeCadaVoz(notas.length);
      for (i = 0; i < notas.length; i++) {
        if (!vozes[notas[i]]) { vozes[notas[i]] = criarVoz(ctx, filtro, inst, notas[i], t, nivel); }
        else { vozes[notas[i]].nivel.gain.setTargetAtTime(nivel, t, 0.05); }
      }
      acordeAtual = notas.slice();
    }

    function parar() {
      soltarTudo();
      acordeAtual = [];
    }

    return {
      contexto: ctx,
      saida: compressor,
      analisador: analisador,
      tocar: tocar,
      parar: parar,
      definirVolume: function (v) { mestre.gain.setTargetAtTime(Math.max(0, Math.min(1, v)), ctx.currentTime, 0.04); },
      definirFiltro: function (hz) { filtro.frequency.setTargetAtTime(Math.max(80, Math.min(20000, hz)), ctx.currentTime, 0.05); },
      definirInstrumento: function (nome) {
        if (INSTRUMENTOS[nome] && nome !== instrumento) {
          instrumento = nome;
          trocouInstrumento = true;
          if (acordeAtual.length) { tocar(acordeAtual); }
        }
      },
      notasTocando: function () { return acordeAtual.slice(); },
      instrumentoAtual: function () { return instrumento; }
    };
  }

  HC.audio = { INSTRUMENTOS: INSTRUMENTOS, criarMotor: criarMotor };
})(typeof window !== 'undefined' ? window : globalThis);
