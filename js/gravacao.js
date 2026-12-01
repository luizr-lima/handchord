/* =====================================================
   HandChord — Gravação da performance

   Tudo acontece no navegador, sem enviar nada para a internet:
   - criarRegistro: anota os acordes (notas ligadas e desligadas) com o tempo, para o MIDI
   - capturarPcm: guarda o som que o sintetizador produz (para MP3 e WAV)
   - criarGravadorDeVideo: grava a tela (câmera + desenhos) junto com o som (MP4 ou WebM)
   - criarWav / criarMp3: transformam o som em arquivo
   - baixar: entrega o arquivo ao dispositivo
   - reproduzir: toca de novo uma performance guardada (Minhas performances)

   Escrito em ES5 para funcionar em navegadores antigos.
   ===================================================== */
(function (global) {
  'use strict';

  var HC = global.HandChord = global.HandChord || {};

  var LIMITE_SEGUNDOS = 300; // 5 minutos: evita encher a memória do dispositivo

  /* ---------- Nomes e tempo ---------- */

  function nomeSeguro(nome, padrao) {
    var limpo = String(nome || '').replace(/[\\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s.]+|[\s.]+$/g, '');
    if (limpo.length > 60) { limpo = limpo.slice(0, 60).replace(/\s+$/, ''); }
    return limpo || padrao || 'performance-handchord';
  }

  function formatarDuracao(segundos) {
    var s = Math.max(0, Math.round(segundos));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }

  /* ---------- Registro dos eventos (vira MIDI e fica no Local Storage) ---------- */

  function limitar01(v) { return Math.max(0, Math.min(1, v)); }

  function criarRegistro(opcoes) {
    var o = opcoes || {};
    var agora = o.agora || function () { return Date.now(); };
    var inicio = agora();
    var eventos = [];
    var ligadas = {};
    var ultimoVolume = -100;
    var ultimoVolumeEm = -1000;
    var ultimoTom = -100;
    var ultimoTomEm = -1000;
    var acordes = 0;

    function tempo() { return Math.max(0, Math.round(agora() - inicio)); }

    if (o.instrumento) { eventos.push([0, 'p', o.instrumento]); }

    function desligarTudo(ms) {
      for (var nota in ligadas) {
        if (Object.prototype.hasOwnProperty.call(ligadas, nota)) {
          eventos.push([ms, 'f', Number(nota)]);
          delete ligadas[nota];
        }
      }
    }

    return {
      instrumento: function (nome) { eventos.push([tempo(), 'p', nome]); },

      // notas: números MIDI que estão soando agora (lista vazia = silêncio)
      acorde: function (notas, simbolo, romano) {
        var ms = tempo();
        var novas = {};
        var i;
        for (i = 0; i < notas.length; i++) { novas[notas[i]] = true; }

        if (simbolo && notas.length) {
          eventos.push([ms, 'c', simbolo, romano || '']);
          acordes++;
        }
        for (var nota in ligadas) {
          if (Object.prototype.hasOwnProperty.call(ligadas, nota) && !novas[nota]) {
            eventos.push([ms, 'f', Number(nota)]);
            delete ligadas[nota];
          }
        }
        for (i = 0; i < notas.length; i++) {
          if (!ligadas[notas[i]]) {
            eventos.push([ms, 'n', notas[i], 100]);
            ligadas[notas[i]] = true;
          }
        }
      },

      // volume de 0 a 1 (só anota mudanças que importam, no máximo 10 por segundo)
      volume: function (v) {
        var valor = Math.round(limitar01(v) * 127);
        var ms = tempo();
        if (ultimoVolume < 0 || (Math.abs(valor - ultimoVolume) >= 6 && ms - ultimoVolumeEm >= 100)) {
          eventos.push([ms, 'v', valor]);
          ultimoVolume = valor;
          ultimoVolumeEm = ms;
        }
      },

      // tom (filtro) de -100 a +100 por cento
      tom: function (percentual) {
        var valor = Math.round((Math.max(-100, Math.min(100, percentual)) + 100) / 200 * 127);
        var ms = tempo();
        if (ultimoTom < 0 || (Math.abs(valor - ultimoTom) >= 6 && ms - ultimoTomEm >= 100)) {
          eventos.push([ms, 't', valor]);
          ultimoTom = valor;
          ultimoTomEm = ms;
        }
      },

      acordes: function () { return acordes; },

      finalizar: function () {
        var ms = tempo();
        desligarTudo(ms);
        return { eventos: eventos, duracaoMs: ms, acordes: acordes };
      }
    };
  }

  /* ---------- Captura do som (PCM) ---------- */

  var CODIGO_DO_CAPTURADOR =
    "class HcCapturador extends AudioWorkletProcessor {" +
    "  process(entradas) {" +
    "    var canal = entradas[0] && entradas[0][0];" +
    "    if (canal) { this.port.postMessage(canal.slice(0)); }" +
    "    return true;" +
    "  }" +
    "}" +
    "registerProcessor('hc-capturador', HcCapturador);";

  // Liga um "gravador" na saída do sintetizador. Devolve uma promessa com { parar() -> promessa de { pcm, taxa } }
  function capturarPcm(contexto, origem) {
    var blocos = [];
    var total = 0;
    var no = null;
    var silencio = contexto.createGain();
    silencio.gain.value = 0;
    silencio.connect(contexto.destination);

    function guardar(dados) { blocos.push(dados); total += dados.length; }

    function encerrar() {
      return new Promise(function (resolver) {
        // espera chegarem os últimos blocos que ainda estão a caminho
        global.setTimeout(function () {
          try { origem.disconnect(no); } catch (erro) { /* já desligado */ }
          try { no.disconnect(); } catch (erro2) { /* já desligado */ }
          try { silencio.disconnect(); } catch (erro3) { /* já desligado */ }
          var pcm = new Float32Array(total);
          var posicao = 0;
          for (var i = 0; i < blocos.length; i++) { pcm.set(blocos[i], posicao); posicao += blocos[i].length; }
          blocos = [];
          resolver({ pcm: pcm, taxa: contexto.sampleRate });
        }, 80);
      });
    }

    function viaScriptProcessor() {
      no = contexto.createScriptProcessor(4096, 1, 1);
      no.onaudioprocess = function (evento) { guardar(new Float32Array(evento.inputBuffer.getChannelData(0))); };
      origem.connect(no);
      no.connect(silencio);
      return { parar: encerrar };
    }

    function viaWorklet() {
      var endereco = global.URL.createObjectURL(new global.Blob([CODIGO_DO_CAPTURADOR], { type: 'text/javascript' }));
      return contexto.audioWorklet.addModule(endereco).then(function () {
        global.URL.revokeObjectURL(endereco);
        no = new global.AudioWorkletNode(contexto, 'hc-capturador', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
        no.port.onmessage = function (evento) { guardar(evento.data); };
        origem.connect(no);
        no.connect(silencio);
        return { parar: encerrar };
      });
    }

    if (contexto.audioWorklet && global.AudioWorkletNode) {
      return viaWorklet().then(null, function () { return viaScriptProcessor(); });
    }
    return Promise.resolve(viaScriptProcessor());
  }

  /* ---------- Vídeo (câmera + desenhos + som) ---------- */

  function escolherFormatoDeVideo() {
    if (!global.MediaRecorder || !global.MediaRecorder.isTypeSupported) { return null; }
    var opcoes = [
      ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'mp4'],
      ['video/mp4', 'mp4'],
      ['video/webm;codecs=vp9,opus', 'webm'],
      ['video/webm;codecs=vp8,opus', 'webm'],
      ['video/webm', 'webm']
    ];
    for (var i = 0; i < opcoes.length; i++) {
      if (global.MediaRecorder.isTypeSupported(opcoes[i][0])) { return { mime: opcoes[i][0], extensao: opcoes[i][1] }; }
    }
    return null;
  }

  function criarGravadorDeVideo(o) {
    var formato = escolherFormatoDeVideo();
    if (!formato || !o.canvas || !o.canvas.captureStream) { return null; }

    var fluxo = o.canvas.captureStream(30);
    var destino = null;
    try {
      destino = o.contexto.createMediaStreamDestination();
      o.origem.connect(destino);
      var trilhas = destino.stream.getAudioTracks();
      if (trilhas.length) { fluxo.addTrack(trilhas[0]); }
    } catch (erro) { destino = null; }

    var partes = [];
    var gravador;
    try {
      gravador = new global.MediaRecorder(fluxo, { mimeType: formato.mime, videoBitsPerSecond: 2500000, audioBitsPerSecond: 128000 });
    } catch (erro2) { return null; }
    gravador.ondataavailable = function (evento) { if (evento.data && evento.data.size > 0) { partes.push(evento.data); } };

    return {
      formato: formato,
      iniciar: function () { gravador.start(1000); },
      parar: function () {
        return new Promise(function (resolver) {
          function concluir() {
            try { if (destino) { o.origem.disconnect(destino); } } catch (e1) { /* já desligado */ }
            var trilhasDoFluxo = fluxo.getTracks();
            for (var i = 0; i < trilhasDoFluxo.length; i++) { trilhasDoFluxo[i].stop(); }
            var tipo = formato.mime.split(';')[0];
            resolver(partes.length ? { blob: new global.Blob(partes, { type: tipo }), mime: tipo, extensao: formato.extensao } : null);
          }
          gravador.onstop = concluir;
          if (gravador.state !== 'inactive') { gravador.stop(); } else { concluir(); }
        });
      }
    };
  }

  /* ---------- Arquivos de áudio ---------- */

  function criarWav(pcm, taxa) {
    var n = pcm.length;
    var memoria = new global.ArrayBuffer(44 + n * 2);
    var v = new global.DataView(memoria);
    var i;
    function texto(posicao, s) { for (var k = 0; k < s.length; k++) { v.setUint8(posicao + k, s.charCodeAt(k)); } }

    texto(0, 'RIFF');
    v.setUint32(4, 36 + n * 2, true);
    texto(8, 'WAVE');
    texto(12, 'fmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);       // PCM
    v.setUint16(22, 1, true);       // mono
    v.setUint32(24, taxa, true);
    v.setUint32(28, taxa * 2, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    texto(36, 'data');
    v.setUint32(40, n * 2, true);
    for (i = 0; i < n; i++) {
      var x = Math.max(-1, Math.min(1, pcm[i]));
      v.setInt16(44 + i * 2, x < 0 ? x * 32768 : x * 32767, true);
    }
    return new global.Blob([memoria], { type: 'audio/wav' });
  }

  function reamostrar(pcm, de, para) {
    if (de === para) { return pcm; }
    var razao = de / para;
    var tamanho = Math.floor(pcm.length / razao);
    var saida = new Float32Array(tamanho);
    for (var i = 0; i < tamanho; i++) {
      var posicao = i * razao;
      var a = Math.floor(posicao);
      var b = Math.min(pcm.length - 1, a + 1);
      var fracao = posicao - a;
      saida[i] = pcm[a] * (1 - fracao) + pcm[b] * fracao;
    }
    return saida;
  }

  // O MP3 precisa de um codificador (lamejs). Vem de assets/lamejs/ se existir; senão, de uma CDN.
  var FONTES_DO_LAMEJS = [
    'assets/lamejs/lame.min.js',
    'https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js',
    'https://unpkg.com/lamejs@1.2.1/lame.min.js'
  ];

  function carregarScript(endereco) {
    return new Promise(function (resolver, rejeitar) {
      var s = document.createElement('script');
      s.src = endereco;
      s.async = true;
      s.onload = function () {
        if (global.lamejs && global.lamejs.Mp3Encoder) { resolver(global.lamejs); }
        else { if (s.parentNode) { s.parentNode.removeChild(s); } rejeitar(new Error('codificador ausente')); }
      };
      s.onerror = function () { if (s.parentNode) { s.parentNode.removeChild(s); } rejeitar(new Error('falha ao carregar ' + endereco)); };
      document.head.appendChild(s);
    });
  }

  function carregarLamejs() {
    if (global.lamejs && global.lamejs.Mp3Encoder) { return Promise.resolve(global.lamejs); }
    function tentar(i) {
      if (i >= FONTES_DO_LAMEJS.length) { return Promise.reject(new Error('Codificador de MP3 indisponível')); }
      return carregarScript(FONTES_DO_LAMEJS[i]).then(null, function () { return tentar(i + 1); });
    }
    return tentar(0);
  }

  function criarMp3(pcm, taxa, aoProgresso) {
    return carregarLamejs().then(function (lame) {
      var taxaFinal = (taxa === 32000 || taxa === 44100 || taxa === 48000) ? taxa : 44100;
      var dados = reamostrar(pcm, taxa, taxaFinal);
      var inteiros = new global.Int16Array(dados.length);
      for (var i = 0; i < dados.length; i++) {
        var x = Math.max(-1, Math.min(1, dados[i]));
        inteiros[i] = x < 0 ? x * 32768 : x * 32767;
      }

      var codificador = new lame.Mp3Encoder(1, taxaFinal, 128);
      var partes = [];
      var TAMANHO = 1152;
      var posicao = 0;

      return new Promise(function (resolver, rejeitar) {
        function passo() {
          try {
            var limite = Math.min(inteiros.length, posicao + TAMANHO * 40); // alguns blocos por vez, para a tela não travar
            while (posicao < limite) {
              var bloco = inteiros.subarray(posicao, Math.min(posicao + TAMANHO, inteiros.length));
              var mp3 = codificador.encodeBuffer(bloco);
              if (mp3.length) { partes.push(new global.Uint8Array(mp3)); }
              posicao += TAMANHO;
            }
            if (aoProgresso) { aoProgresso(inteiros.length ? Math.min(1, posicao / inteiros.length) : 1); }
            if (posicao < inteiros.length) { global.setTimeout(passo, 0); return; }
            var fim = codificador.flush();
            if (fim.length) { partes.push(new global.Uint8Array(fim)); }
            resolver(new global.Blob(partes, { type: 'audio/mpeg' }));
          } catch (erro) { rejeitar(erro); }
        }
        passo();
      });
    });
  }

  /* ---------- Entrega do arquivo ---------- */

  function baixar(blob, nomeDoArquivo) {
    var endereco = global.URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = endereco;
    a.download = nomeDoArquivo;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    global.setTimeout(function () { global.URL.revokeObjectURL(endereco); }, 15000);
  }

  /* ---------- Gravador completo (registro + som + vídeo) ---------- */

  function criarGravador(o) {
    var registro = null;
    var captura = null;
    var video = null;
    var temporizador = null;
    var ativo = false;
    var inicio = 0;

    return {
      // Devolve uma promessa; { video: true } quando a gravação de vídeo também começou
      iniciar: function () {
        return capturarPcm(o.contexto, o.saida).then(function (c) {
          captura = c;
          registro = criarRegistro({ instrumento: o.instrumento, agora: function () { return global.performance.now(); } });
          video = o.canvas ? criarGravadorDeVideo({ canvas: o.canvas, contexto: o.contexto, origem: o.saida }) : null;
          if (video) { video.iniciar(); }
          inicio = global.performance.now();
          ativo = true;
          temporizador = global.setTimeout(function () { if (ativo && o.aoLimite) { o.aoLimite(); } }, (o.limite || LIMITE_SEGUNDOS) * 1000);
          return { video: !!video, formato: video ? video.formato : null };
        });
      },
      gravando: function () { return ativo; },
      segundos: function () { return ativo ? (global.performance.now() - inicio) / 1000 : 0; },
      instrumento: function (nome) { if (ativo) { registro.instrumento(nome); } },
      acorde: function (notas, simbolo, romano) { if (ativo) { registro.acorde(notas, simbolo, romano); } },
      volume: function (v) { if (ativo) { registro.volume(v); } },
      tom: function (t) { if (ativo) { registro.tom(t); } },

      parar: function () {
        ativo = false;
        global.clearTimeout(temporizador);
        var fim = registro.finalizar();
        return Promise.all([captura.parar(), video ? video.parar() : Promise.resolve(null)]).then(function (r) {
          return {
            duracao: fim.duracaoMs / 1000,
            eventos: fim.eventos,
            acordes: fim.acordes,
            pcm: r[0].pcm,
            taxa: r[0].taxa,
            video: r[1]
          };
        });
      }
    };
  }

  /* ---------- Reprodução de uma performance guardada ---------- */

  function reproduzir(eventos, motor, opcoes) {
    var o = opcoes || {};
    var temporizadores = [];
    var ligadas = {};
    var lista = [];
    var i;

    for (i = 0; i < eventos.length; i++) {
      var e = eventos[i];
      if (e && typeof e[0] === 'number' && /^[pnfvtc]$/.test(e[1])) { lista.push({ e: e, indice: i }); }
    }
    lista.sort(function (a, b) { return (a.e[0] - b.e[0]) || (a.indice - b.indice); });

    var fimMs = lista.length ? lista[lista.length - 1].e[0] : 0;
    var proximo = 0;
    var terminou = false;

    function aplicarAte(ms) {
      var mudouNotas = false;
      while (proximo < lista.length && lista[proximo].e[0] <= ms) {
        var ev = lista[proximo++].e;
        if (ev[1] === 'p') { motor.definirInstrumento(ev[2]); }
        else if (ev[1] === 'n') { ligadas[ev[2]] = true; mudouNotas = true; }
        else if (ev[1] === 'f') { delete ligadas[ev[2]]; mudouNotas = true; }
        else if (ev[1] === 'v') { motor.definirVolume(ev[2] / 127); }
        else if (ev[1] === 't') { motor.definirFiltro(3000 * Math.pow(4, ((ev[2] / 127) * 200 - 100) / 100)); }
      }
      if (mudouNotas) {
        var notas = [];
        for (var chave in ligadas) { if (Object.prototype.hasOwnProperty.call(ligadas, chave)) { notas.push(Number(chave)); } }
        notas.sort(function (a, b) { return a - b; });
        if (notas.length) { motor.tocar(notas); } else { motor.parar(); }
      }
    }

    motor.definirVolume(0.7);
    motor.definirFiltro(3000);

    var instantes = {};
    for (i = 0; i < lista.length; i++) { instantes[lista[i].e[0]] = true; }
    Object.keys(instantes).forEach(function (chave) {
      var ms = Number(chave);
      temporizadores.push(global.setTimeout(function () { aplicarAte(ms); }, ms));
    });
    temporizadores.push(global.setTimeout(function () {
      terminou = true;
      motor.parar();
      if (o.aoTerminar) { o.aoTerminar(); }
    }, fimMs + 900));

    return {
      duracaoMs: fimMs,
      parar: function () {
        for (var k = 0; k < temporizadores.length; k++) { global.clearTimeout(temporizadores[k]); }
        temporizadores = [];
        motor.parar();
        if (!terminou) { terminou = true; if (o.aoTerminar) { o.aoTerminar(); } }
      }
    };
  }

  HC.gravacao = {
    LIMITE_SEGUNDOS: LIMITE_SEGUNDOS,
    nomeSeguro: nomeSeguro,
    formatarDuracao: formatarDuracao,
    criarRegistro: criarRegistro,
    capturarPcm: capturarPcm,
    criarGravadorDeVideo: criarGravadorDeVideo,
    criarGravador: criarGravador,
    criarWav: criarWav,
    reamostrar: reamostrar,
    carregarLamejs: carregarLamejs,
    criarMp3: criarMp3,
    baixar: baixar,
    reproduzir: reproduzir
  };

  if (typeof module !== 'undefined' && module.exports) { module.exports = HC.gravacao; }
})(typeof window !== 'undefined' ? window : globalThis);
