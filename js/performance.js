/* =====================================================
   HandChord — Performance (performance.html)

   Liga tudo: câmera → mãos → acorde → som e tela.

   1) abre a câmera pelo navegador (rastreador.js) e carrega o reconhecimento de mãos
   2) a cada quadro, descobre qual é a mão esquerda e qual é a direita (gestos.js)
   3) mão esquerda: dedos = grau (I a VII), inclinação = maior/menor, altura = semitom
      mão direita: dedos = qualidade do acorde, polegar = oitava, inclinação = filtro, altura = volume
   4) monta o acorde (musica.js), toca (audio.js) e mostra o acorde na tela

   Escrito em ES5 (o reconhecimento de mãos exige um navegador recente).
   ===================================================== */
(function () {
  'use strict';

  var HC = window.HandChord;
  if (!HC || !HC.musica || !HC.gestos || !HC.audio || !HC.rastreador) { return; }

  var Musica = HC.musica;
  var Gestos = HC.gestos;
  var Som = HC.audio;
  var Rastreador = HC.rastreador;

  var CHAVE = 'handchord:performance';
  var MEMORIA_DA_MAO_MS = 250;     // mão que some por menos que isso continua valendo
  var QUADROS_PARA_CONFIRMAR = 2;  // o gesto precisa se repetir para o acorde mudar (evita "piscar")
  var DIFERENCA_PARA_VOTAR = 0.12; // distância mínima entre as mãos para calibrar os rótulos
  var VOTOS_PARA_DECIDIR = 12;
  var NUMERO_DE_BARRAS = 8;

  function porId(id) { return document.getElementById(id); }

  var el = {
    palco: document.querySelector('.palco'),
    video: porId('video'),
    camada: porId('camada'),
    escala: porId('escala'),
    som: porId('som'),
    abrirGuia: porId('abrir-guia'),
    ajuda: porId('ajuda'),
    guia: porId('guia'),
    barras: porId('barras').children,
    tomTexto: porId('tom-texto'),
    acordeNome: porId('acorde-nome'),
    acordeGrau: porId('acorde-grau'),
    acordeQualidade: porId('acorde-qualidade'),
    dica: porId('dica'),
    anuncio: porId('anuncio'),
    inicio: porId('inicio'),
    comecar: porId('comecar'),
    inicioStatus: porId('inicio-status'),
    acorde: porId('acorde'),
    gravar: porId('gravar'),
    gravarTexto: porId('gravar-texto')
  };

  var contexto2d = el.camada.getContext('2d');

  /* ---------- Configurações guardadas (uma única chave) ---------- */

  var cfg = lerConfiguracao();

  function lerConfiguracao() {
    var c = { tonica: 0, som: 'quente', modo: 'duas', subir: false, abaixar: false, trocarMaos: false, rotulosInvertidos: false };
    try {
      var d = JSON.parse(window.localStorage.getItem(CHAVE));
      if (d && typeof d === 'object') {
        if (typeof d.tonica === 'number' && d.tonica >= 0 && d.tonica <= 11) { c.tonica = Math.floor(d.tonica); }
        if (Som.INSTRUMENTOS[d.som]) { c.som = d.som; }
        if (d.modo === 'duas' || d.modo === 'esquerda') { c.modo = d.modo; }
        c.subir = d.subir === true;
        c.abaixar = d.abaixar === true;
        c.trocarMaos = d.trocarMaos === true;
        c.rotulosInvertidos = d.rotulosInvertidos === true;
      }
    } catch (erro) { /* sem armazenamento: usa o padrão */ }
    return c;
  }

  function salvarConfiguracao() {
    try { window.localStorage.setItem(CHAVE, JSON.stringify(cfg)); } catch (erro) { /* armazenamento bloqueado */ }
  }

  /* ---------- Estado da performance ---------- */

  var estado = {
    rodando: false,
    contexto: null,
    motor: null,
    rastreador: null,
    analise: { esquerda: null, direita: null },
    visto: { esquerda: 0, direita: 0 },
    menor: false,
    chaveAplicada: null,
    candidato: null,
    candidatoQuadros: 0,
    acorde: null,
    tocando: false,
    volume: 0.5,
    tom: 0,
    votosConcordam: 0,
    votosDiscordam: 0,
    ultimaMaoVista: 0,
    ultimoTempoDoVideo: -1,
    ultimoTimestamp: 0,
    errosSeguidos: 0,
    ondaAlfa: 0,
    barrasAcesas: -1,
    tomMostrado: null,
    temporizadorDoAnuncio: null,
    dadosDaOnda: null,
    mudo: false,
    gravando: false,
    iniciandoGravacao: false,
    gravador: null,
    composto: null,
    ultimoQuadroComposto: 0,
    temporizadorDaGravacao: null,
    resultado: null
  };

  /* ---------- Controles: escala, som e guia ---------- */

  function sincronizarControles() {
    el.escala.value = String(cfg.tonica);
    el.som.value = cfg.som;

    var botoesDeModo = el.guia.querySelectorAll('[data-modo]');
    for (var i = 0; i < botoesDeModo.length; i++) {
      botoesDeModo[i].setAttribute('aria-pressed', botoesDeModo[i].getAttribute('data-modo') === cfg.modo ? 'true' : 'false');
    }
    porId('subir').setAttribute('aria-pressed', cfg.subir ? 'true' : 'false');
    porId('abaixar').setAttribute('aria-pressed', cfg.abaixar ? 'true' : 'false');
    porId('trocar-maos').setAttribute('aria-pressed', cfg.trocarMaos ? 'true' : 'false');
  }

  el.escala.addEventListener('change', function () {
    cfg.tonica = parseInt(el.escala.value, 10) || 0;
    salvarConfiguracao();
    estado.chaveAplicada = null; // refaz o acorde na nova escala
  });

  el.som.addEventListener('change', function () {
    cfg.som = el.som.value;
    salvarConfiguracao();
    if (estado.motor) { estado.motor.definirInstrumento(cfg.som); }
    if (estado.gravando) { estado.gravador.instrumento(cfg.som); }
  });

  var origemDoGuia = null;

  function abrirGuia(origem) {
    origemDoGuia = origem;
    if (typeof el.guia.showModal === 'function') { el.guia.showModal(); }
    else { el.guia.setAttribute('open', ''); }
  }

  function fecharGuia() {
    if (typeof el.guia.close === 'function') { el.guia.close(); }
    else { el.guia.removeAttribute('open'); if (origemDoGuia) { origemDoGuia.focus(); } }
  }

  el.abrirGuia.addEventListener('click', function () { abrirGuia(el.abrirGuia); });
  el.ajuda.addEventListener('click', function () { abrirGuia(el.ajuda); });
  porId('inicio-guia').addEventListener('click', function (evento) { abrirGuia(evento.currentTarget); });
  el.guia.addEventListener('close', function () { if (origemDoGuia) { origemDoGuia.focus(); } });
  el.guia.addEventListener('click', function (evento) { if (evento.target === el.guia) { fecharGuia(); } });
  el.guia.querySelector('[data-fechar]').addEventListener('click', fecharGuia);

  var botoesDeModo = el.guia.querySelectorAll('[data-modo]');
  for (var b = 0; b < botoesDeModo.length; b++) {
    botoesDeModo[b].addEventListener('click', function (evento) {
      cfg.modo = evento.currentTarget.getAttribute('data-modo');
      salvarConfiguracao();
      sincronizarControles();
      estado.chaveAplicada = null;
    });
  }

  function alternar(id, campo) {
    porId(id).addEventListener('click', function () {
      cfg[campo] = !cfg[campo];
      salvarConfiguracao();
      sincronizarControles();
      estado.chaveAplicada = null;
    });
  }
  alternar('subir', 'subir');
  alternar('abaixar', 'abaixar');
  alternar('trocar-maos', 'trocarMaos');

  /* ---------- Tela: tamanho, projeção e desenho ---------- */

  // Cores do site (as mesmas do style.css)
  var COR = { violeta: '#8B5CF6', violetaClaro: '#A78BFA', ciano: '#22D3EE', borda: '#2A2F4A', cinza: '#9CA1BE', painel: 'rgba(11, 13, 23, 0.82)' };
  var CORES_DAS_BARRAS = ['#22D3EE', '#31C2EF', '#40B1F0', '#4FA0F1', '#5E8FF3', '#6D7EF4', '#7C6DF5', '#8B5CF6'];
  var FONTE = '"JetBrains Mono", "Fira Code", ui-monospace, "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace';

  function ajustarCamada() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var largura = el.camada.clientWidth;
    var altura = el.camada.clientHeight;
    var w = Math.round(largura * dpr);
    var h = Math.round(altura * dpr);
    if (el.camada.width !== w || el.camada.height !== h) {
      el.camada.width = w;
      el.camada.height = h;
    }
    contexto2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Ponto do vídeo (0 a 1, sem espelhar) -> posição numa tela L x A (espelhada), considerando o "cover" do vídeo
  function projetarEm(x, y, L, A) {
    var vw = el.video.videoWidth || 1;
    var vh = el.video.videoHeight || 1;
    var escala = Math.max(L / vw, A / vh);
    var dx = (L - vw * escala) / 2;
    var dy = (A - vh * escala) / 2;
    var px = x * vw * escala + dx;
    var py = y * vh * escala + dy;
    return { x: 1 - px / L, y: py / A, px: L - px, py: py };
  }

  function projetar(x, y) { return projetarEm(x, y, el.palco.clientWidth, el.palco.clientHeight); }

  // Pontinhos brancos nas 21 articulações de cada mão
  function desenharPontos(c, L, A, agora, raio) {
    var lados = ['esquerda', 'direita'];
    c.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (var l = 0; l < lados.length; l++) {
      var an = estado.analise[lados[l]];
      if (an && an.pontos && agora - estado.visto[lados[l]] < 120) {
        for (var i = 0; i < an.pontos.length; i++) {
          var p = projetarEm(an.pontos[i].x, an.pontos[i].y, L, A);
          c.beginPath();
          c.arc(p.px, p.py, raio, 0, Math.PI * 2);
          c.fill();
        }
      }
    }
  }

  // Forma de onda do som, do violeta ao ciano, na parte de baixo
  function desenharOnda(c, L, A) {
    if (!(estado.ondaAlfa > 0.03 && estado.motor)) { return; }
    if (!estado.dadosDaOnda) { estado.dadosDaOnda = new Uint8Array(estado.motor.analisador.fftSize); }
    var dados = estado.dadosDaOnda;
    estado.motor.analisador.getByteTimeDomainData(dados);

    var gradiente = c.createLinearGradient(0, 0, L, 0);
    gradiente.addColorStop(0, COR.violeta);
    gradiente.addColorStop(0.5, COR.violetaClaro);
    gradiente.addColorStop(1, COR.ciano);

    c.save();
    c.globalAlpha = estado.ondaAlfa;
    c.strokeStyle = gradiente;
    c.lineWidth = 2;
    c.beginPath();
    for (var k = 0; k < dados.length; k++) {
      var x = (k / (dados.length - 1)) * L;
      var y = A * 0.78 + ((dados[k] - 128) / 128) * A * 0.12;
      if (k === 0) { c.moveTo(x, y); } else { c.lineTo(x, y); }
    }
    c.stroke();
    c.restore();
  }

  function desenhar(agora) {
    ajustarCamada();
    var L = el.camada.clientWidth;
    var A = el.camada.clientHeight;
    contexto2d.clearRect(0, 0, L, A);

    desenharPontos(contexto2d, L, A, agora, 3);
    estado.ondaAlfa = estado.tocando ? Math.min(0.9, estado.ondaAlfa + 0.15) : estado.ondaAlfa * 0.88;
    desenharOnda(contexto2d, L, A);
  }

  function retanguloArredondado(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  // Texto de um elemento da tela desenhado no vídeo gravado (copia posição e tamanho do que se vê)
  function desenharTextoDoElemento(c, elemento, k, cor) {
    var r = elemento.getBoundingClientRect();
    var tamanho = parseFloat(window.getComputedStyle(elemento).fontSize) * k;
    var peso = window.getComputedStyle(elemento).fontWeight;
    var texto = elemento.textContent.replace(/\u00A0/g, ' ').replace(/^\s+|\s+$/g, '');
    if (!texto) { return; }
    c.font = peso + ' ' + tamanho + 'px ' + FONTE;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    var x = (r.left + r.width / 2) * k;
    var y = (r.top + r.height / 2) * k;
    if (cor === 'gradiente') {
      var metade = c.measureText(texto).width / 2;
      var g = c.createLinearGradient(x - metade, 0, x + metade, 0);
      g.addColorStop(0, COR.violetaClaro);
      g.addColorStop(0.35, COR.violeta);
      g.addColorStop(1, COR.ciano);
      c.fillStyle = g;
    } else {
      c.fillStyle = cor;
    }
    c.fillText(texto, x, y);
  }

  // Acorde e medidor, como aparecem na tela, para ficarem também no vídeo gravado
  function desenharTextos(c, L, A) {
    var k = L / Math.max(1, el.palco.clientWidth);
    var i;

    var caixa = el.acorde.getBoundingClientRect();
    c.fillStyle = COR.painel;
    retanguloArredondado(c, caixa.left * k, caixa.top * k, caixa.width * k, caixa.height * k, 18 * k);
    c.fill();
    c.strokeStyle = 'rgba(139, 92, 246, 0.35)';
    c.lineWidth = Math.max(1, k);
    c.stroke();
    desenharTextoDoElemento(c, el.acordeNome, k, 'gradiente');
    desenharTextoDoElemento(c, el.acordeGrau, k, COR.ciano);
    desenharTextoDoElemento(c, el.acordeQualidade, k, COR.violetaClaro);

    for (i = 0; i < el.barras.length; i++) {
      var b = el.barras[i].getBoundingClientRect();
      c.fillStyle = el.barras[i].className.indexOf('acesa') !== -1 ? CORES_DAS_BARRAS[i] : COR.borda;
      retanguloArredondado(c, b.left * k, b.top * k, b.width * k, b.height * k, 2 * k);
      c.fill();
    }
    var t = el.tomTexto.getBoundingClientRect();
    c.font = '400 ' + (11 * k) + 'px ' + FONTE;
    c.textAlign = 'right';
    c.textBaseline = 'middle';
    c.fillStyle = COR.cinza;
    c.fillText(el.tomTexto.textContent, (t.right - 4) * k, (t.top + t.height / 2) * k);

    c.font = '400 ' + (11 * k) + 'px ' + FONTE;
    c.fillText('HandChord', L - 10 * k, A - 14 * k);
  }

  // Um quadro do vídeo gravado: câmera espelhada + pontinhos + onda + acorde
  function desenharComposto(c, L, A, agora) {
    var k = L / Math.max(1, el.palco.clientWidth);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.fillStyle = '#000';
    c.fillRect(0, 0, L, A);

    var vw = el.video.videoWidth;
    var vh = el.video.videoHeight;
    if (vw && vh) {
      var escala = Math.max(L / vw, A / vh);
      var dw = vw * escala;
      var dh = vh * escala;
      c.save();
      c.translate(L, 0);
      c.scale(-1, 1);
      c.drawImage(el.video, (L - dw) / 2, (A - dh) / 2, dw, dh);
      c.restore();
    }

    desenharPontos(c, L, A, agora, Math.max(2, 3 * k));
    desenharOnda(c, L, A);
    desenharTextos(c, L, A);
  }

  /* ---------- Acorde na tela ---------- */

  function mostrarAcorde(acorde, tocando) {
    if (!acorde) {
      el.acordeNome.textContent = '—';
      el.acordeGrau.textContent = '—';
      el.acordeQualidade.textContent = '\u00A0';
      return;
    }
    el.acordeNome.textContent = acorde.simbolo;
    el.acordeGrau.textContent = acorde.romano + ' · ' + acorde.funcao;
    el.acordeQualidade.textContent = tocando ? acorde.qualidade : '—';
  }

  // Leitor de tela: só anuncia depois que o acorde "assenta" (não a cada mudança de quadro)
  function anunciar(texto) {
    window.clearTimeout(estado.temporizadorDoAnuncio);
    estado.temporizadorDoAnuncio = window.setTimeout(function () { el.anuncio.textContent = texto; }, 700);
  }

  function atualizarMedidor(volume, tocando, tom) {
    var acesas = tocando ? Math.round(volume * NUMERO_DE_BARRAS) : 0;
    if (acesas !== estado.barrasAcesas) {
      estado.barrasAcesas = acesas;
      for (var i = 0; i < el.barras.length; i++) {
        // as barras acendem de baixo para cima
        var acesa = (NUMERO_DE_BARRAS - 1 - i) < acesas;
        el.barras[i].className = acesa ? 'barra acesa' : 'barra';
      }
    }
    if (tom !== estado.tomMostrado) {
      estado.tomMostrado = tom;
      el.tomTexto.textContent = 'Tom: ' + (tom > 0 ? '+' : (tom < 0 ? '−' : '')) + Math.abs(tom) + '%';
    }
  }

  /* ---------- Do quadro da câmera ao acorde ---------- */

  function processar(deteccoes, agora) {
    var vw = el.video.videoWidth;
    var vh = el.video.videoHeight;
    var lista = [];
    var i;

    for (i = 0; i < deteccoes.length; i++) {
      var d = deteccoes[i];
      if (!d.pontos || d.pontos.length < 21) { continue; }
      var centro = Gestos.centroDaPalma(d.pontos);
      var p = projetar(centro.x, centro.y);
      lista.push({ pontos: d.pontos, rotulo: d.rotulo, xTela: p.x, yTela: p.y });
    }

    // Calibração: com duas mãos, a posição na tela mostra se os rótulos do MediaPipe estão trocados
    if (lista.length === 2 && Math.abs(lista[0].xTela - lista[1].xTela) > DIFERENCA_PARA_VOTAR) {
      var maisAEsquerda = lista[0].xTela < lista[1].xTela ? lista[0] : lista[1];
      var ladoPeloRotulo = maisAEsquerda.rotulo === 'Left' ? 'direita' : 'esquerda';
      if (ladoPeloRotulo === 'esquerda') { estado.votosConcordam++; } else { estado.votosDiscordam++; }
      var total = estado.votosConcordam + estado.votosDiscordam;
      if (total >= VOTOS_PARA_DECIDIR) {
        var invertidos = estado.votosDiscordam > estado.votosConcordam;
        if (invertidos !== cfg.rotulosInvertidos) { cfg.rotulosInvertidos = invertidos; salvarConfiguracao(); }
      }
      if (total > 60) { estado.votosConcordam = Math.round(estado.votosConcordam / 2); estado.votosDiscordam = Math.round(estado.votosDiscordam / 2); }
    }

    var atribuicao = Gestos.atribuirMaos(lista, { inverterRotulos: cfg.rotulosInvertidos, trocarMaos: cfg.trocarMaos });
    var lados = ['esquerda', 'direita'];
    for (i = 0; i < lados.length; i++) {
      var lado = lados[i];
      var mao = atribuicao[lado];
      if (mao) {
        var analise = Gestos.analisarMao(mao.pontos, vw, vh, estado.analise[lado]);
        analise.pontos = mao.pontos;
        analise.xTela = mao.xTela;
        analise.yTela = mao.yTela;
        estado.analise[lado] = analise;
        estado.visto[lado] = agora;
        estado.ultimaMaoVista = agora;
      } else if (agora - estado.visto[lado] > MEMORIA_DA_MAO_MS) {
        estado.analise[lado] = null;
      }
    }

    decidir(agora);
  }

  function decidir() {
    // Com a janela da gravação aberta, o sintetizador fica em silêncio
    if (estado.mudo) {
      if (estado.motor) { estado.motor.parar(); }
      estado.tocando = false;
      estado.chaveAplicada = null;
      return;
    }

    var esq = estado.analise.esquerda;
    var dir = estado.analise.direita;
    var apenasEsquerda = cfg.modo === 'esquerda';

    var grau = esq ? Gestos.grauDaMaoEsquerda(esq.dedos) : 0;
    if (esq) { estado.menor = Gestos.eMenor(Gestos.inclinacaoParaDentro(esq.angulo, 'esquerda'), estado.menor); }
    var deslocamento = esq ? Gestos.deslocamentoPelaAltura(esq.yTela, cfg.subir, cfg.abaixar) : 0;

    var voz = apenasEsquerda ? 'triade' : (dir ? Gestos.vozDaMaoDireita(dir.quantidade) : null);
    var baixa = !apenasEsquerda && !!(dir && dir.polegarFora);
    var toca = grau > 0 && voz !== null; // sem mão direita (ou punho fechado) no modo de duas mãos: sem som

    var chave = [grau, estado.menor ? 'm' : 'M', voz, baixa ? 'b' : 'a', deslocamento, toca ? 1 : 0, cfg.tonica].join('|');
    if (chave === estado.chaveAplicada) {
      estado.candidato = null;
    } else if (chave === estado.candidato) {
      estado.candidatoQuadros++;
      if (estado.candidatoQuadros >= QUADROS_PARA_CONFIRMAR) {
        aplicar(chave, { grau: grau, menor: estado.menor, voz: voz, baixa: baixa, deslocamento: deslocamento, toca: toca });
      }
    } else {
      estado.candidato = chave;
      estado.candidatoQuadros = 1;
    }

    // Volume (altura da mão direita) e tom (inclinação da mão direita), suavizados
    var alvoDoVolume = apenasEsquerda ? 0.7 : (dir ? Gestos.volumePelaAltura(dir.yTela) : 0.5);
    var alvoDoTom = apenasEsquerda ? 0 : (dir ? Gestos.tomPelaInclinacao(Gestos.inclinacaoParaDentro(dir.angulo, 'direita')) : 0);
    estado.volume += (alvoDoVolume - estado.volume) * 0.35;
    estado.tom += (alvoDoTom - estado.tom) * 0.35;

    if (estado.motor) {
      estado.motor.definirVolume(estado.volume);
      estado.motor.definirFiltro(Gestos.frequenciaDoFiltro(estado.tom));
    }
    atualizarMedidor(estado.volume, estado.tocando, Math.round(estado.tom));
    if (estado.gravando) {
      estado.gravador.volume(estado.volume);
      estado.gravador.tom(estado.tom);
    }
  }

  function aplicar(chave, dados) {
    estado.chaveAplicada = chave;
    estado.candidato = null;

    if (dados.grau === 0) {
      estado.acorde = null;
      estado.tocando = false;
      if (estado.motor) { estado.motor.parar(); }
      mostrarAcorde(null, false);
      anunciar('Sem acorde');
      if (estado.gravando) { estado.gravador.acorde([], null, null); }
      return;
    }

    var acorde = Musica.montarAcorde({
      tonica: cfg.tonica,
      grau: dados.grau,
      menor: dados.menor,
      voz: dados.voz || 'triade',
      oitavaBaixa: dados.baixa,
      deslocamento: dados.deslocamento
    });
    estado.acorde = acorde;
    estado.tocando = dados.toca;

    if (estado.motor) {
      if (dados.toca) { estado.motor.tocar(acorde.notas); } else { estado.motor.parar(); }
    }
    mostrarAcorde(acorde, dados.toca);
    if (estado.gravando) { estado.gravador.acorde(dados.toca ? acorde.notas : [], acorde.simbolo, acorde.romano); }
    anunciar('Acorde ' + acorde.simbolo + ', grau ' + acorde.romano + ', ' + acorde.funcao + (dados.toca ? ', ' + acorde.qualidade : ', sem som'));
  }

  /* ---------- Laço de quadros ---------- */

  function laco(agora) {
    if (!estado.rodando) { return; }
    window.requestAnimationFrame(laco);
    if (document.hidden) { return; } // aba em segundo plano: não detecta nem refaz o acorde

    var video = el.video;
    if (estado.rastreador && video.readyState >= 2 && video.videoWidth > 0 && video.currentTime !== estado.ultimoTempoDoVideo) {
      estado.ultimoTempoDoVideo = video.currentTime;
      var t = window.performance.now();
      if (t <= estado.ultimoTimestamp) { t = estado.ultimoTimestamp + 1; }
      estado.ultimoTimestamp = t;

      var deteccoes = [];
      try {
        deteccoes = estado.rastreador.detectar(video, t);
        estado.errosSeguidos = 0;
      } catch (erro) {
        estado.errosSeguidos++;
        if (estado.errosSeguidos > 45) { falhaNoRastreio(); return; }
      }
      processar(deteccoes, t);
    }

    var semMaos = window.performance.now() - estado.ultimaMaoVista > 1500;
    if (semMaos) { el.dica.classList.add('visivel'); } else { el.dica.classList.remove('visivel'); }

    var agoraDoQuadro = window.performance.now();
    desenhar(agoraDoQuadro);
    if (estado.gravando && estado.composto && agoraDoQuadro - estado.ultimoQuadroComposto >= 33) {
      estado.ultimoQuadroComposto = agoraDoQuadro;
      desenharComposto(estado.composto.contexto, estado.composto.largura, estado.composto.altura, agoraDoQuadro);
    }
  }

  function falhaNoRastreio() {
    if (estado.gravando) { pararGravacao(false); }
    estado.rodando = false;
    el.gravar.disabled = true;
    if (estado.motor) { estado.motor.parar(); }
    mostrarInicio('O reconhecimento de mãos parou de responder. Toque para tentar de novo.', true, 'Tentar de novo');
  }

  /* ---------- Começar: câmera, som e reconhecimento ---------- */

  function mostrarInicio(texto, erro, rotuloDoBotao) {
    el.inicio.hidden = false;
    el.inicioStatus.textContent = texto || '';
    el.inicioStatus.className = erro ? 'inicio-status erro' : 'inicio-status';
    el.comecar.disabled = false;
    if (rotuloDoBotao) { el.comecar.textContent = rotuloDoBotao; }
  }

  function descreverFalha(erro) {
    if (erro && erro.etapa === 'camera') { return Rastreador.descreverErroDaCamera(erro); }
    if (erro && erro.etapa === 'modelo' && window.location.protocol === 'file:') {
      return 'Abra o site por um servidor (extensão Live Server do VS Code ou GitHub Pages). Abrindo o arquivo direto do computador, o navegador bloqueia o reconhecimento de mãos.';
    }
    if (erro && erro.etapa === 'modelo') {
      if (window.console && erro.detalhes) { window.console.warn('HandChord: falha ao carregar o MediaPipe', erro.detalhes); }
      return 'Não foi possível carregar o reconhecimento de mãos. Verifique sua conexão com a internet e tente de novo. ' +
        '(Quem programa pode colocar os arquivos em assets/mediapipe/ para funcionar offline; veja o LEIA-ME.txt dessa pasta.)';
    }
    return 'Algo deu errado ao iniciar. Tente de novo.';
  }

  function comecar(porTeclado) {
    el.comecar.disabled = true;
    el.inicioStatus.className = 'inicio-status';
    el.inicioStatus.textContent = 'Abrindo a câmera…';

    // O navegador só libera o som depois de um toque: o contexto de áudio nasce aqui
    var ContextoDeAudio = window.AudioContext || window.webkitAudioContext;
    if (!ContextoDeAudio) {
      mostrarInicio('Este navegador não consegue gerar som (Web Audio). Use uma versão recente do Chrome, Edge, Firefox ou Safari.', true);
      return;
    }
    if (!estado.contexto) {
      estado.contexto = new ContextoDeAudio();
      estado.motor = Som.criarMotor(estado.contexto);
      estado.motor.definirInstrumento(cfg.som);
    }
    if (estado.contexto.state === 'suspended') { estado.contexto.resume(); }

    Rastreador.abrirCamera(el.video).then(
      function () {
        el.inicioStatus.textContent = 'Carregando o reconhecimento de mãos…';
        return Rastreador.carregarModelo().then(null, function (erro) { erro.etapa = 'modelo'; throw erro; });
      },
      function (erro) { erro.etapa = 'camera'; throw erro; }
    ).then(function (rastreador) {
      estado.rastreador = rastreador;
      estado.rodando = true;
      estado.chaveAplicada = null;
      estado.ultimaMaoVista = window.performance.now();
      el.inicio.hidden = true;
      el.gravar.disabled = !(HC.gravacao && HC.midi);
      // teclado/leitor de tela: o foco vai para a primeira caixa; mouse e toque: sem contorno
      if (porTeclado) { el.escala.focus(); } else { el.palco.focus(); }
      anunciar('Câmera ativada. Mostre as mãos para a câmera.');
      window.requestAnimationFrame(laco);
    }).then(null, function (erro) {
      Rastreador.fecharCamera(el.video);
      mostrarInicio(descreverFalha(erro), true, 'Tentar de novo');
    });
  }

  el.comecar.addEventListener('click', function (evento) { comecar(evento.detail === 0); }); // detail 0 = ativado pelo teclado

  /* ---------- Gravação: gravar, baixar (vídeo, MP3, MIDI) e salvar ---------- */

  var Gravacao = HC.gravacao;
  var MIDI = HC.midi;

  var gr = {
    dialogo: porId('gravacao'),
    resumo: porId('gravacao-resumo'),
    previa: porId('gravacao-previa'),
    nome: porId('gravacao-nome'),
    video: porId('baixar-video'),
    videoExt: porId('baixar-video-ext'),
    mp3: porId('baixar-mp3'),
    midi: porId('baixar-midi'),
    status: porId('gravacao-status'),
    conta: porId('gravacao-conta'),
    salvar: porId('gravacao-salvar'),
    descartar: porId('gravacao-descartar'),
    fechar: porId('gravacao-fechar')
  };

  var gravacaoDisponivel = !!(Gravacao && MIDI);
  var enderecoDaPrevia = null;
  var aguardandoConfirmacao = false;
  var gerandoMp3 = false;
  var jaSalvou = false;
  var jaBaixou = false;

  function doisDigitos(n) { return (n < 10 ? '0' : '') + n; }

  function dataLocalISO(d) {
    return d.getFullYear() + '-' + doisDigitos(d.getMonth() + 1) + '-' + doisDigitos(d.getDate()) + 'T' +
      doisDigitos(d.getHours()) + ':' + doisDigitos(d.getMinutes()) + ':' + doisDigitos(d.getSeconds());
  }

  function nomePadrao() {
    var d = new Date();
    return 'Performance ' + doisDigitos(d.getDate()) + '-' + doisDigitos(d.getMonth() + 1) + '-' + d.getFullYear() +
      ' ' + doisDigitos(d.getHours()) + 'h' + doisDigitos(d.getMinutes());
  }

  // Avisos da gravação têm região própria, para não serem trocados pelo anúncio do acorde
  function falarAgora(texto) {
    var regiao = porId('anuncio-gravacao');
    regiao.textContent = '';
    window.setTimeout(function () { regiao.textContent = texto; }, 30);
  }

  function mostrarMensagem(texto, tipo) {
    gr.status.textContent = texto;
    gr.status.className = 'texto pequeno' + (tipo ? ' ' + tipo : '');
  }

  function atualizarBotaoGravar() {
    el.gravar.className = 'controle controle-gravar' + (estado.gravando ? ' gravando' : '');
    el.gravar.setAttribute('aria-pressed', estado.gravando ? 'true' : 'false');
    el.gravarTexto.textContent = estado.gravando
      ? 'Parar ' + Gravacao.formatarDuracao(estado.gravador ? estado.gravador.segundos() : 0)
      : 'Gravar';
  }

  // O vídeo gravado tem o mesmo formato da tela, com no máximo 960 pontos no lado maior
  function tamanhoDoVideo() {
    var L = el.palco.clientWidth;
    var A = el.palco.clientHeight;
    var escala = Math.min(1, 960 / Math.max(L, A));
    return { largura: Math.max(2, 2 * Math.round(L * escala / 2)), altura: Math.max(2, 2 * Math.round(A * escala / 2)) };
  }

  function iniciarGravacao() {
    if (!gravacaoDisponivel || !estado.rodando || estado.gravando || estado.iniciandoGravacao) { return; }
    estado.iniciandoGravacao = true;
    el.gravar.disabled = true;

    var tam = tamanhoDoVideo();
    var tela = document.createElement('canvas');
    tela.width = tam.largura;
    tela.height = tam.altura;
    var contextoDaTela = tela.getContext('2d');
    desenharComposto(contextoDaTela, tam.largura, tam.altura, window.performance.now()); // o vídeo já nasce com imagem

    var gravador = Gravacao.criarGravador({
      contexto: estado.contexto,
      saida: estado.motor.saida,
      canvas: tela,
      instrumento: cfg.som,
      limite: Gravacao.LIMITE_SEGUNDOS,
      aoLimite: function () { pararGravacao(true); }
    });

    gravador.iniciar().then(function () {
      estado.gravador = gravador;
      estado.composto = { contexto: contextoDaTela, largura: tam.largura, altura: tam.altura };
      estado.gravando = true;
      estado.iniciandoGravacao = false;

      // o que já está acontecendo entra no registro
      gravador.volume(estado.volume);
      gravador.tom(estado.tom);
      if (estado.tocando && estado.acorde) { gravador.acorde(estado.acorde.notas, estado.acorde.simbolo, estado.acorde.romano); }

      el.gravar.disabled = false;
      atualizarBotaoGravar();
      estado.temporizadorDaGravacao = window.setInterval(atualizarBotaoGravar, 500);
      falarAgora('Gravação iniciada.');
    }, function () {
      estado.iniciandoGravacao = false;
      el.gravar.disabled = false;
      falarAgora('Não foi possível iniciar a gravação neste navegador.');
    });
  }

  function pararGravacao(porLimite) {
    if (!estado.gravando || !estado.gravador) { return; }
    var gravador = estado.gravador;
    estado.gravando = false;
    estado.gravador = null;
    estado.composto = null;
    window.clearInterval(estado.temporizadorDaGravacao);
    el.gravar.disabled = true;
    atualizarBotaoGravar();

    gravador.parar().then(function (r) {
      el.gravar.disabled = !estado.rodando;
      abrirJanelaDaGravacao(r, porLimite);
    }, function () {
      el.gravar.disabled = !estado.rodando;
      falarAgora('Não foi possível finalizar a gravação.');
    });
  }

  el.gravar.addEventListener('click', function () {
    if (estado.gravando) { pararGravacao(false); } else { iniciarGravacao(); }
  });

  /* --- Janela "Gravação pronta" --- */

  function abrirJanelaDaGravacao(r, porLimite) {
    estado.resultado = r;
    aguardandoConfirmacao = false;
    gerandoMp3 = false;
    jaSalvou = false;
    jaBaixou = false;
    estado.mudo = true; // enquanto a janela está aberta, o sintetizador fica em silêncio

    var temAcordes = r.acordes > 0;
    var resumo = 'Duração ' + Gravacao.formatarDuracao(r.duracao) + ' · ' + r.acordes + (r.acordes === 1 ? ' acorde' : ' acordes') +
      ' · ' + (r.video ? 'vídeo ' + r.video.extensao.toUpperCase() : 'sem vídeo neste navegador') + '.';
    if (porLimite) { resumo += ' A gravação parou no limite de duração (' + Gravacao.formatarDuracao(Gravacao.LIMITE_SEGUNDOS) + ').'; }
    if (!temAcordes) { resumo += ' Nenhum acorde foi tocado, então o MIDI e o MP3 ficariam vazios.'; }
    gr.resumo.textContent = resumo;

    gr.nome.value = nomePadrao();

    if (r.video) {
      enderecoDaPrevia = window.URL.createObjectURL(r.video.blob);
      gr.previa.src = enderecoDaPrevia;
      gr.previa.hidden = false;
      gr.video.disabled = false;
      gr.videoExt.textContent = '(.' + r.video.extensao + ')';
    } else {
      gr.previa.hidden = true;
      gr.previa.removeAttribute('src');
      gr.video.disabled = true;
      gr.videoExt.textContent = '(indisponível neste navegador)';
    }
    gr.mp3.disabled = !temAcordes;
    gr.mp3.textContent = 'Áudio MP3';
    gr.midi.disabled = !temAcordes;
    mostrarMensagem('', '');

    var usuario = HC.usuarioLogado ? HC.usuarioLogado() : null;
    while (gr.conta.firstChild) { gr.conta.removeChild(gr.conta.firstChild); }
    if (!usuario) {
      gr.conta.appendChild(document.createTextNode('Entre na sua conta para salvar a performance em Minhas performances. '));
      var entrar = document.createElement('a');
      entrar.href = 'login.html';
      entrar.textContent = 'Entrar agora';
      gr.conta.appendChild(entrar);
      gr.salvar.disabled = true;
    } else if (!temAcordes) {
      gr.conta.appendChild(document.createTextNode('Não há o que salvar: nenhum acorde foi tocado.'));
      gr.salvar.disabled = true;
    } else {
      gr.conta.appendChild(document.createTextNode('Guarda os seus gestos neste navegador, na conta "' + usuario.usuario + '". Depois é só reproduzir ou baixar o MIDI em Minha área.'));
      gr.salvar.disabled = false;
    }
    gr.salvar.textContent = 'Salvar em Minhas performances';
    gr.descartar.textContent = 'Descartar gravação';
    gr.descartar.className = 'botao-secundario';

    if (typeof gr.dialogo.showModal === 'function') { gr.dialogo.showModal(); } else { gr.dialogo.setAttribute('open', ''); }
    falarAgora('Gravação encerrada. Escolha como baixar ou salvar.');
  }

  function fecharJanelaDaGravacao() {
    if (enderecoDaPrevia) { window.URL.revokeObjectURL(enderecoDaPrevia); enderecoDaPrevia = null; }
    gr.previa.removeAttribute('src');
    estado.resultado = null; // libera o áudio e o vídeo da memória
    estado.mudo = false;
    if (typeof gr.dialogo.close === 'function') { if (gr.dialogo.open) { gr.dialogo.close(); } } else { gr.dialogo.removeAttribute('open'); }
    el.gravar.focus();
  }

  // Fechar descarta a gravação: se ainda não foi baixada nem salva, pede confirmação
  function tentarFechar() {
    if (!estado.resultado || jaSalvou || jaBaixou || aguardandoConfirmacao) { fecharJanelaDaGravacao(); return; }
    aguardandoConfirmacao = true;
    gr.descartar.textContent = 'Descartar mesmo assim';
    gr.descartar.className = 'botao-secundario confirmando';
    mostrarMensagem('Você ainda não baixou nem salvou esta gravação. Baixe ou salve antes, ou confirme o descarte.', 'erro');
    gr.descartar.focus();
  }

  gr.dialogo.addEventListener('cancel', function (evento) { evento.preventDefault(); tentarFechar(); });
  gr.fechar.addEventListener('click', tentarFechar);
  gr.descartar.addEventListener('click', tentarFechar);

  /* --- Baixar --- */

  function nomeDoArquivo(extensao) {
    return Gravacao.nomeSeguro(gr.nome.value, 'performance-handchord') + '.' + extensao;
  }

  gr.video.addEventListener('click', function () {
    var r = estado.resultado;
    if (!r || !r.video) { return; }
    var arquivo = nomeDoArquivo(r.video.extensao);
    Gravacao.baixar(r.video.blob, arquivo);
    jaBaixou = true;
    mostrarMensagem('Vídeo baixado: ' + arquivo, 'sucesso');
  });

  gr.midi.addEventListener('click', function () {
    var r = estado.resultado;
    if (!r) { return; }
    var bytes = MIDI.criarArquivo(r.eventos, { nome: Gravacao.nomeSeguro(gr.nome.value, 'HandChord'), duracaoMs: r.duracao * 1000 });
    var arquivo = nomeDoArquivo('mid');
    Gravacao.baixar(new window.Blob([bytes], { type: 'audio/midi' }), arquivo);
    jaBaixou = true;
    mostrarMensagem('MIDI baixado: ' + arquivo, 'sucesso');
  });

  gr.mp3.addEventListener('click', function () {
    var r = estado.resultado;
    if (!r || gerandoMp3) { return; }
    gerandoMp3 = true;
    gr.mp3.disabled = true;
    gr.mp3.textContent = 'Gerando MP3… 0%';
    mostrarMensagem('Gerando o MP3 no seu dispositivo…', '');

    var pronto = r.mp3 ? Promise.resolve(r.mp3) : Gravacao.criarMp3(r.pcm, r.taxa, function (progresso) {
      if (estado.resultado === r) { gr.mp3.textContent = 'Gerando MP3… ' + Math.round(progresso * 100) + '%'; }
    });

    pronto.then(function (blob) {
      r.mp3 = blob;
      var arquivo = nomeDoArquivo('mp3');
      Gravacao.baixar(blob, arquivo);
      jaBaixou = true;
      if (estado.resultado === r) { mostrarMensagem('MP3 baixado: ' + arquivo, 'sucesso'); }
    }, function () {
      // Sem o codificador de MP3 (ele vem da internet na primeira vez), entrega em WAV
      var arquivo = nomeDoArquivo('wav');
      Gravacao.baixar(Gravacao.criarWav(r.pcm, r.taxa), arquivo);
      jaBaixou = true;
      if (estado.resultado === r) {
        mostrarMensagem('Não consegui carregar o codificador de MP3 (ele precisa de internet na primeira vez), então baixei em WAV, que toca em qualquer programa: ' + arquivo, 'erro');
      }
    }).then(function () {
      gerandoMp3 = false;
      if (estado.resultado === r) { gr.mp3.disabled = false; gr.mp3.textContent = 'Áudio MP3'; }
    });
  });

  /* --- Salvar em Minhas performances (Local Storage, por usuário) --- */

  gr.salvar.addEventListener('click', function () {
    var r = estado.resultado;
    var usuario = HC.usuarioLogado ? HC.usuarioLogado() : null;
    if (!r || !usuario || jaSalvou) { return; }

    var chave = HC.chavePerformances(usuario.usuario);
    var lista = [];
    try {
      var salvas = JSON.parse(window.localStorage.getItem(chave));
      if (Array.isArray(salvas)) { lista = salvas; }
    } catch (erro) { /* lista nova */ }

    var instrumentoInicial = r.eventos.length && r.eventos[0][1] === 'p' ? r.eventos[0][2] : cfg.som;
    lista.push({
      id: 'p-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      nome: Gravacao.nomeSeguro(gr.nome.value, 'Performance'),
      data: dataLocalISO(new Date()),
      duracao: Math.round(r.duracao),
      tipo: 'Gestos (MIDI)',
      midi: { versao: 1, instrumento: instrumentoInicial, tonica: cfg.tonica, eventos: r.eventos }
    });

    try {
      window.localStorage.setItem(chave, JSON.stringify(lista));
    } catch (erro2) {
      mostrarMensagem('Não foi possível salvar: o armazenamento do navegador está cheio. Exclua performances antigas em Minha área.', 'erro');
      return;
    }

    jaSalvou = true;
    gr.salvar.disabled = true;
    gr.salvar.textContent = 'Salva ✓';
    mostrarMensagem('Performance salva em Minhas performances.', 'sucesso');
    while (gr.conta.firstChild) { gr.conta.removeChild(gr.conta.firstChild); }
    gr.conta.appendChild(document.createTextNode('Salva! Veja e reproduza em '));
    var ver = document.createElement('a');
    ver.href = 'area-usuario.html';
    ver.textContent = 'Minha área';
    gr.conta.appendChild(ver);
    gr.conta.appendChild(document.createTextNode('.'));
  });

  // Não deixa fechar a página por engano com uma gravação em andamento ou ainda não guardada
  window.addEventListener('beforeunload', function (evento) {
    if (estado.gravando || (estado.resultado && !jaSalvou && !jaBaixou)) {
      evento.preventDefault();
      evento.returnValue = '';
      return '';
    }
    return undefined;
  });

  /* ---------- Limpeza ---------- */

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && estado.motor) {
      estado.motor.parar();
      estado.tocando = false;
      estado.chaveAplicada = null;
    }
  });

  window.addEventListener('pagehide', function () {
    if (estado.gravando && estado.gravador) { estado.gravando = false; try { estado.gravador.parar(); } catch (erro) { /* já parado */ } }
    estado.rodando = false;
    Rastreador.fecharCamera(el.video);
    if (estado.rastreador) { estado.rastreador.fechar(); }
    if (estado.contexto && estado.contexto.close) { try { estado.contexto.close(); } catch (erro) { /* já fechado */ } }
  });

  /* ---------- Para conferir o estado (usado nos testes) ---------- */

  HC.performance = {
    estado: function () {
      return {
        rodando: estado.rodando,
        acorde: estado.acorde ? estado.acorde.simbolo : null,
        romano: estado.acorde ? estado.acorde.romano : null,
        notas: estado.motor ? estado.motor.notasTocando() : [],
        tocando: estado.tocando,
        volume: estado.volume,
        tom: Math.round(estado.tom),
        maos: { esquerda: !!estado.analise.esquerda, direita: !!estado.analise.direita },
        rotulosInvertidos: cfg.rotulosInvertidos,
        configuracao: JSON.parse(JSON.stringify(cfg)),
        instrumento: estado.motor ? estado.motor.instrumentoAtual() : null,
        gravando: estado.gravando,
        mudo: estado.mudo
      };
    }
  };

  sincronizarControles();
  ajustarCamada();
  window.addEventListener('resize', ajustarCamada);
})();
