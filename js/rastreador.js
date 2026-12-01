/* =====================================================
   HandChord — Câmera e reconhecimento de mãos (performance.html)

   - abrirCamera(video): pede a câmera ao navegador (getUserMedia) e mostra no <video>.
     O vídeo fica só no dispositivo: nada é enviado para a internet.
   - carregarModelo(): carrega o reconhecimento de mãos (MediaPipe Hand Landmarker), que roda
     dentro do navegador (WebAssembly). Tenta primeiro os arquivos locais em assets/mediapipe/
     (funciona offline) e, se não existirem, baixa de uma CDN.
   - detectar(video, tempoMs): devolve as mãos vistas no quadro.

   Escrito em ES5 para funcionar em navegadores antigos (o MediaPipe em si exige um navegador recente).
   ===================================================== */
(function (global) {
  'use strict';

  var HC = global.HandChord = global.HandChord || {};

  var VERSAO = '0.10.14';
  var MODELO_OFICIAL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

  var FONTES = [
    {
      nome: 'arquivos locais',
      local: true,
      bundle: 'assets/mediapipe/vision_bundle.mjs',
      wasm: 'assets/mediapipe/wasm',
      modelo: 'assets/mediapipe/hand_landmarker.task'
    },
    {
      nome: 'jsDelivr',
      bundle: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + VERSAO + '/vision_bundle.mjs',
      wasm: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + VERSAO + '/wasm',
      modelo: MODELO_OFICIAL
    },
    {
      nome: 'unpkg',
      bundle: 'https://unpkg.com/@mediapipe/tasks-vision@' + VERSAO + '/vision_bundle.mjs',
      wasm: 'https://unpkg.com/@mediapipe/tasks-vision@' + VERSAO + '/wasm',
      modelo: MODELO_OFICIAL
    },
    // Reforço: se a versão fixada acima não existir na CDN, usa a versão mais nova da linha 0.10
    {
      nome: 'jsDelivr (0.10 mais nova)',
      bundle: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10/vision_bundle.mjs',
      wasm: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10/wasm',
      modelo: MODELO_OFICIAL
    },
    {
      nome: 'unpkg (0.10 mais nova)',
      bundle: 'https://unpkg.com/@mediapipe/tasks-vision@0.10/vision_bundle.mjs',
      wasm: 'https://unpkg.com/@mediapipe/tasks-vision@0.10/wasm',
      modelo: MODELO_OFICIAL
    }
  ];

  function absoluta(url) {
    try { return new URL(url, document.baseURI).href; } catch (erro) { return url; }
  }

  function arquivoExiste(url) {
    if (!global.fetch) { return Promise.resolve(false); }
    return global.fetch(url, { method: 'HEAD' }).then(
      function (resposta) { return resposta.ok; },
      function () { return false; }
    );
  }

  // import() dinâmico criado por Function: navegadores muito antigos não "quebram" ao ler este arquivo
  var importador = null;
  function importarModulo(url) {
    if (!importador) { importador = new Function('u', 'return import(u)'); }
    return importador(url);
  }

  function criarMarcador(modulo, visao, modelo, delegado) {
    return modulo.HandLandmarker.createFromOptions(visao, {
      baseOptions: { modelAssetPath: absoluta(modelo), delegate: delegado },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5
    });
  }

  function montar(marcador, nomeDaFonte) {
    return {
      fonte: nomeDaFonte,
      detectar: function (video, tempoMs) {
        var r = marcador.detectForVideo(video, tempoMs);
        var marcas = (r && r.landmarks) || [];
        var lados = (r && (r.handedness || r.handednesses)) || [];
        var saida = [];
        for (var i = 0; i < marcas.length; i++) {
          var categoria = lados[i] && lados[i][0];
          saida.push({
            pontos: marcas[i],
            rotulo: categoria ? (categoria.categoryName || categoria.displayName || '') : '',
            pontuacao: categoria ? categoria.score : 0
          });
        }
        return saida;
      },
      fechar: function () { try { marcador.close(); } catch (erro) { /* já fechado */ } }
    };
  }

  function carregarModelo() {
    var falhas = [];

    function tentar(i) {
      if (i >= FONTES.length) {
        var erro = new Error('Não foi possível carregar o reconhecimento de mãos.');
        erro.detalhes = falhas;
        return Promise.reject(erro);
      }

      var fonte = FONTES[i];
      var preparo = fonte.local
        ? Promise.all([arquivoExiste(absoluta(fonte.bundle)), arquivoExiste(absoluta(fonte.modelo))]).then(function (r) {
            if (!(r[0] && r[1])) { throw new Error('arquivos locais não encontrados'); }
          })
        : Promise.resolve();

      return preparo
        .then(function () { return importarModulo(absoluta(fonte.bundle)); })
        .then(function (modulo) {
          return modulo.FilesetResolver.forVisionTasks(absoluta(fonte.wasm)).then(function (visao) {
            // placa de vídeo primeiro (mais rápido); se não der, processador
            return criarMarcador(modulo, visao, fonte.modelo, 'GPU').catch(function () {
              return criarMarcador(modulo, visao, fonte.modelo, 'CPU');
            });
          });
        })
        .then(function (marcador) { return montar(marcador, fonte.nome); })
        .catch(function (erro) {
          falhas.push(fonte.nome + ': ' + ((erro && erro.message) || erro));
          return tentar(i + 1);
        });
    }

    return tentar(0);
  }

  /* ---------- Câmera ---------- */

  function abrirCamera(video) {
    var dispositivos = global.navigator && global.navigator.mediaDevices;
    if (!dispositivos || !dispositivos.getUserMedia) {
      return Promise.reject({ name: 'NaoSuportado' });
    }

    function pedir(restricoes) { return dispositivos.getUserMedia(restricoes); }

    return pedir({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .catch(function (erro) {
        // câmera que não aceita as medidas pedidas: tenta de novo sem exigências
        if (erro && erro.name === 'OverconstrainedError') { return pedir({ video: true, audio: false }); }
        throw erro;
      })
      .then(function (fluxo) {
        video.srcObject = fluxo;
        return new Promise(function (resolver, rejeitar) {
          function pronto() {
            video.removeEventListener('loadedmetadata', pronto);
            var reproducao = video.play();
            if (reproducao && reproducao.then) { reproducao.then(function () { resolver(fluxo); }, rejeitar); }
            else { resolver(fluxo); }
          }
          if (video.readyState >= 1) { pronto(); } else { video.addEventListener('loadedmetadata', pronto); }
        });
      });
  }

  function fecharCamera(video) {
    var fluxo = video && video.srcObject;
    if (fluxo && fluxo.getTracks) {
      var trilhas = fluxo.getTracks();
      for (var i = 0; i < trilhas.length; i++) { trilhas[i].stop(); }
    }
    if (video) { video.srcObject = null; }
  }

  function descreverErroDaCamera(erro) {
    var nome = (erro && erro.name) || '';
    if (nome === 'NotAllowedError' || nome === 'PermissionDeniedError' || nome === 'SecurityError') {
      return 'A permissão da câmera foi negada. Libere a câmera para este site (ícone de cadeado ao lado do endereço) e tente de novo.';
    }
    if (nome === 'NotFoundError' || nome === 'DevicesNotFoundError') {
      return 'Nenhuma câmera foi encontrada neste dispositivo.';
    }
    if (nome === 'NotReadableError' || nome === 'TrackStartError' || nome === 'AbortError') {
      return 'Não foi possível usar a câmera. Ela pode estar sendo usada por outro programa.';
    }
    if (nome === 'NaoSuportado') {
      return 'Este navegador não permite acessar a câmera. Use uma versão recente do Chrome, Edge, Firefox ou Safari, em uma página segura (https ou localhost).';
    }
    return 'Não foi possível abrir a câmera. Verifique a permissão e tente de novo.';
  }

  HC.rastreador = {
    abrirCamera: abrirCamera,
    fecharCamera: fecharCamera,
    carregarModelo: carregarModelo,
    descreverErroDaCamera: descreverErroDaCamera
  };
})(window);
