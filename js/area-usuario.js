/* =====================================================
   HandChord — Minha área (area-usuario.html)

   Usa apenas as APIs DOM e Web Storage (Local Storage).

   Usuário logado: vem de storage.js (HandChord.usuarioLogado),
   preenchido pela página de login.

   Performances salvas, no Local Storage, por usuário:
   - "handchord:performances:<usuario>"  (JSON)
       [{"id": "p-1", "nome": "Minha música", "data": "2026-10-10T15:30:00",
         "duracao": 155, "tipo": "Áudio + Vídeo"}]
       (duracao em segundos)
       Performances gravadas na página de performance também trazem "midi":
       {"versao": 1, "instrumento": "quente", "tonica": 0,
        "eventos": [[ms, "n", 60, 100], ...]}  (os gestos, em formato compacto).
       Com isso a lista mostra os botões Reproduzir e Baixar MIDI.

   Engrenagem e pop-ups de configurações: configuracoes.js

   Para ver a página com dados de exemplo (sem salvar nada),
   abra  area-usuario.html?demo

   Escrito em ES5 para funcionar em navegadores antigos.
   ===================================================== */
(function () {
  'use strict';

  var HC = window.HandChord;
  var lista = document.getElementById('perf-lista');
  if (!lista || !HC) { return; }

  var vazio = document.getElementById('perf-vazio');
  var contagem = document.getElementById('perf-contagem');
  var status = document.getElementById('perf-status');
  var titulo = document.getElementById('perf-titulo');

  var demo = /[?&]demo(=|&|$)/.test(window.location.search);

  // Reprodução e MIDI (vêm de audio.js, midi.js e gravacao.js)
  var Gravacao = HC.gravacao;
  var MIDI = HC.midi;
  var Som = HC.audio;
  var contextoDeSom = null;
  var motorDeSom = null;
  var reproducao = null;
  var tocandoId = null; // id da performance que está tocando agora

  var usuario = null;
  var performances = [];
  var modos = {}; // id da performance -> 'renomear' | 'excluir'

  /* ---------- Local Storage ---------- */

  function ler(chave, padrao) {
    try {
      var texto = window.localStorage.getItem(chave);
      return texto ? JSON.parse(texto) : padrao;
    } catch (erro) {
      return padrao;
    }
  }

  function chavePerformances() {
    if (!usuario || !usuario.usuario) { return null; }
    return HC.chavePerformances(usuario.usuario);
  }

  function salvarPerformances() {
    var chave = chavePerformances();
    if (demo || !chave) { return; }
    try {
      window.localStorage.setItem(chave, JSON.stringify(performances));
    } catch (erro) { /* armazenamento cheio ou bloqueado */ }
  }

  // Quatro acordes (C, F, G, C) para mostrar os botões de reproduzir e baixar no modo demonstração
  function eventosDeDemonstracao() {
    var acordes = [['C', 'I', [60, 64, 67]], ['F', 'IV', [65, 69, 72]], ['G', 'V', [67, 71, 74]], ['C', 'I', [60, 64, 67]]];
    var eventos = [[0, 'p', 'quente'], [0, 'v', 100]];
    var anterior = [];
    var i;
    for (i = 0; i < acordes.length; i++) {
      var ms = i * 1800;
      eventos.push([ms, 'c', acordes[i][0], acordes[i][1]]);
      for (var a = 0; a < anterior.length; a++) { eventos.push([ms, 'f', anterior[a]]); }
      for (var n = 0; n < acordes[i][2].length; n++) { eventos.push([ms, 'n', acordes[i][2][n], 100]); }
      anterior = acordes[i][2];
    }
    for (i = 0; i < anterior.length; i++) { eventos.push([acordes.length * 1800, 'f', anterior[i]]); }
    return eventos;
  }

  function carregar() {
    if (demo) {
      usuario = { id: 'HC-00000000', nome: 'Maria Silva', usuario: 'maria', email: 'maria@exemplo.com', foto: '' };
      performances = [
        { id: 'p-1', nome: 'Improviso em Dó maior', data: '2026-10-10T15:30:00', duracao: 155, tipo: 'Gestos (MIDI)', midi: { versao: 1, instrumento: 'quente', tonica: 0, eventos: eventosDeDemonstracao() } },
        { id: 'p-2', nome: 'Teste de gestos', data: '2026-10-08T20:10:00', duracao: 48, tipo: 'Áudio' },
        { id: 'p-3', nome: 'Sequência de acordes', data: '2026-10-05T09:45:00', duracao: 252, tipo: 'Áudio + Vídeo' }
      ];
      return;
    }

    usuario = HC.usuarioLogado();

    var chave = chavePerformances();
    var salvas = chave ? ler(chave, []) : [];
    performances = [];
    if (Array.isArray(salvas)) {
      for (var i = 0; i < salvas.length; i++) {
        if (salvas[i] && salvas[i].id && salvas[i].nome) { performances.push(salvas[i]); }
      }
    }
  }

  /* ---------- Formatação ---------- */

  function doisDigitos(numero) { return (numero < 10 ? '0' : '') + numero; }

  function lerData(texto) {
    var data = new Date(texto);
    return isNaN(data.getTime()) ? null : data;
  }

  function formatarData(data) {
    return doisDigitos(data.getDate()) + '/' + doisDigitos(data.getMonth() + 1) + '/' + data.getFullYear();
  }

  function dataISO(data) {
    return data.getFullYear() + '-' + doisDigitos(data.getMonth() + 1) + '-' + doisDigitos(data.getDate());
  }

  function formatarDuracao(segundos) {
    var total = Math.max(0, Math.round(Number(segundos) || 0));
    return doisDigitos(Math.floor(total / 60)) + ':' + doisDigitos(total % 60);
  }

  /* ---------- Saudação e perfil ---------- */

  function mostrarUsuario() {
    var logado = !!usuario;
    var nome = logado ? (usuario.nome || usuario.usuario || '') : '';

    document.getElementById('nome-usuario').textContent = nome || 'visitante';
    document.getElementById('perfil-nome').textContent = (logado && usuario.nome) || '—';
    document.getElementById('perfil-usuario').textContent = (logado && usuario.usuario) ? '@' + usuario.usuario : '—';
    document.getElementById('perfil-email').textContent = (logado && usuario.email) || '—';
    HC.avatar.desenhar(document.getElementById('perfil-avatar'), logado ? usuario : null);

    document.getElementById('aviso-sessao').hidden = logado;
    document.getElementById('aviso-demo').hidden = !demo;
  }

  /* ---------- Construção da lista (DOM) ---------- */

  function criar(tag, classe, texto) {
    var elemento = document.createElement(tag);
    if (classe) { elemento.className = classe; }
    if (texto !== undefined) { elemento.textContent = texto; }
    return elemento;
  }

  // SVG para navegadores modernos, PNG de fallback para os antigos
  function criarIcone(nome, tamanho) {
    var figura = document.createElement('picture');
    var fonte = document.createElement('source');
    fonte.setAttribute('type', 'image/svg+xml');
    fonte.setAttribute('srcset', 'assets/icons/' + nome + '.svg');
    var imagem = document.createElement('img');
    imagem.setAttribute('src', 'assets/icons/' + nome + '.png');
    imagem.setAttribute('alt', '');
    imagem.setAttribute('width', tamanho);
    imagem.setAttribute('height', tamanho);
    figura.appendChild(fonte);
    figura.appendChild(imagem);
    return figura;
  }

  function criarBotao(acao, id, classe, texto) {
    var botao = criar('button', classe, texto);
    botao.type = 'button';
    botao.setAttribute('data-acao', acao);
    botao.setAttribute('data-id', id);
    return botao;
  }

  function criarBotaoIcone(acao, id, icone, rotulo, perigo, ativo) {
    var botao = criarBotao(acao, id, 'btn-icone' + (perigo ? ' perigo' : '') + (ativo ? ' ativo' : ''));
    botao.setAttribute('aria-label', rotulo);
    botao.appendChild(criarIcone(icone, 20));
    return botao;
  }

  function criarFormularioNome(p) {
    var formulario = criar('form', 'perf-form');
    formulario.setAttribute('data-id', p.id);

    var idCampo = 'novo-nome-' + p.id;
    var rotulo = criar('label', 'sr-only', 'Novo nome da performance');
    rotulo.setAttribute('for', idCampo);

    var campo = criar('input');
    campo.type = 'text';
    campo.id = idCampo;
    campo.name = 'nome';
    campo.value = p.nome;
    campo.required = true;
    campo.maxLength = 60;
    campo.setAttribute('autocomplete', 'off');

    var salvar = criar('button', 'btn btn-primary btn-sm', 'Salvar');
    salvar.type = 'submit';

    formulario.appendChild(rotulo);
    formulario.appendChild(campo);
    formulario.appendChild(salvar);
    formulario.appendChild(criarBotao('cancelar', p.id, 'btn btn-outline btn-sm', 'Cancelar'));
    return formulario;
  }

  function criarInfo(p) {
    var info = criar('div', 'perf-info');
    var meta = criar('p', 'perf-meta');
    var data = lerData(p.data);

    if (data) {
      var hora = document.createElement('time');
      hora.setAttribute('datetime', dataISO(data));
      hora.textContent = formatarData(data);
      meta.appendChild(hora);
    } else {
      meta.appendChild(document.createTextNode('Data não informada'));
    }
    meta.appendChild(document.createTextNode(' · ' + formatarDuracao(p.duracao) + ' · ' + (p.tipo || 'Áudio + Vídeo')));

    info.appendChild(criar('h3', 'perf-nome', p.nome));
    info.appendChild(meta);
    return info;
  }

  function criarConfirmacao(p) {
    var grupo = criar('div', 'perf-confirma-acoes');
    grupo.setAttribute('role', 'group');
    grupo.setAttribute('aria-label', 'Confirmar exclusão');

    var pergunta = criar('p', 'perf-confirma', 'Excluir "' + p.nome + '"? Esta ação não pode ser desfeita.');
    pergunta.id = 'pergunta-' + p.id;

    var excluir = criarBotao('confirmar-excluir', p.id, 'btn btn-danger btn-sm', 'Excluir');
    excluir.setAttribute('aria-describedby', pergunta.id);

    grupo.appendChild(criarBotao('cancelar', p.id, 'btn btn-outline btn-sm', 'Cancelar'));
    grupo.appendChild(excluir);

    var bloco = document.createDocumentFragment();
    bloco.appendChild(pergunta);
    bloco.appendChild(grupo);
    return bloco;
  }

  function criarItem(p) {
    var item = criar('li', 'perf-item');
    item.setAttribute('data-id', p.id);
    var modo = modos[p.id];

    if (modo === 'renomear') {
      item.appendChild(criarFormularioNome(p));
      return item;
    }

    item.appendChild(criarInfo(p));

    if (modo === 'excluir') {
      item.appendChild(criarConfirmacao(p));
    } else {
      var acoes = criar('div', 'perf-acoes');
      if (temGestos(p)) {
        var tocando = tocandoId === p.id;
        acoes.appendChild(criarBotaoIcone('tocar', p.id, tocando ? 'parar' : 'tocar', (tocando ? 'Parar a reprodução de \"' : 'Reproduzir \"') + p.nome + '\"', false, tocando));
        acoes.appendChild(criarBotaoIcone('baixar-midi', p.id, 'baixar', 'Baixar o MIDI de \"' + p.nome + '\"', false));
      }
      acoes.appendChild(criarBotaoIcone('renomear', p.id, 'lapis', 'Renomear "' + p.nome + '"', false));
      acoes.appendChild(criarBotaoIcone('excluir', p.id, 'lixeira', 'Excluir "' + p.nome + '"', true));
      item.appendChild(acoes);
    }
    return item;
  }

  function tempo(texto) {
    var data = lerData(texto);
    return data ? data.getTime() : 0;
  }

  // Coloca o foco de volta num elemento do item (depois de redesenhar a lista)
  function focarNoItem(id, seletor) {
    for (var i = 0; i < lista.children.length; i++) {
      if (lista.children[i].getAttribute('data-id') === id) {
        var alvo = lista.children[i].querySelector(seletor);
        if (alvo) { alvo.focus(); }
        return;
      }
    }
  }

  function renderizarLista() {
    while (lista.firstChild) { lista.removeChild(lista.firstChild); }

    var ordenadas = performances.slice().sort(function (a, b) { return tempo(b.data) - tempo(a.data); });
    for (var i = 0; i < ordenadas.length; i++) {
      lista.appendChild(criarItem(ordenadas[i]));
    }

    contagem.textContent = String(performances.length);
    lista.hidden = performances.length === 0;
    vazio.hidden = performances.length !== 0;
  }

  function anunciar(texto) {
    status.textContent = '';
    window.setTimeout(function () { status.textContent = texto; }, 50);
  }

  function acharPosicao(id) {
    for (var i = 0; i < performances.length; i++) {
      if (performances[i].id === id) { return i; }
    }
    return -1;
  }

  /* ---------- Reproduzir e baixar o MIDI ---------- */

  function temGestos(p) {
    return !!(p.midi && Array.isArray(p.midi.eventos) && p.midi.eventos.length && Gravacao && MIDI && Som);
  }

  // Marca primeiro que nada está tocando, para o aviso de "terminada" não aparecer numa parada manual
  function pararReproducao() {
    var atual = reproducao;
    reproducao = null;
    tocandoId = null;
    if (atual) { atual.parar(); }
  }

  function alternarReproducao(id) {
    var posicao = acharPosicao(id);
    if (posicao === -1) { return; }
    var p = performances[posicao];

    if (tocandoId === id) {
      pararReproducao();
      renderizarLista();
      focarNoItem(id, '[data-acao=\"tocar\"]');
      anunciar('Reprodução parada.');
      return;
    }

    pararReproducao();
    if (!contextoDeSom) {
      var Contexto = window.AudioContext || window.webkitAudioContext;
      if (!Contexto) { anunciar('Este navegador não consegue tocar o som.'); renderizarLista(); return; }
      contextoDeSom = new Contexto(); // o navegador só libera o som depois de um clique, como este
      motorDeSom = Som.criarMotor(contextoDeSom);
    }
    if (contextoDeSom.state === 'suspended') { contextoDeSom.resume(); }

    motorDeSom.definirInstrumento(p.midi.instrumento || 'quente');
    tocandoId = id;
    reproducao = Gravacao.reproduzir(p.midi.eventos, motorDeSom, {
      aoTerminar: function () {
        if (tocandoId === id) {
          tocandoId = null;
          reproducao = null;
          renderizarLista();
          anunciar('Reprodução de \"' + p.nome + '\" terminada.');
        }
      }
    });
    renderizarLista();
    focarNoItem(id, '[data-acao=\"tocar\"]');
    anunciar('Tocando \"' + p.nome + '\".');
  }

  function baixarMidi(id) {
    var posicao = acharPosicao(id);
    if (posicao === -1) { return; }
    var p = performances[posicao];
    var bytes = MIDI.criarArquivo(p.midi.eventos, { nome: p.nome, duracaoMs: (Number(p.duracao) || 0) * 1000 });
    var arquivo = Gravacao.nomeSeguro(p.nome, 'performance') + '.mid';
    Gravacao.baixar(new window.Blob([bytes], { type: 'audio/midi' }), arquivo);
    anunciar('MIDI baixado: ' + arquivo);
  }

  /* ---------- Ações: renomear e excluir ---------- */

  function acharBotao(elemento) {
    while (elemento && elemento !== lista) {
      if (elemento.tagName === 'BUTTON' && elemento.getAttribute('data-acao')) { return elemento; }
      elemento = elemento.parentNode;
    }
    return null;
  }

  lista.addEventListener('click', function (evento) {
    var botao = acharBotao(evento.target);
    if (!botao) { return; }

    var acao = botao.getAttribute('data-acao');
    var id = botao.getAttribute('data-id');

    if (acao === 'renomear') {
      modos[id] = 'renomear';
      renderizarLista();
      focarNoItem(id, 'input');
    } else if (acao === 'excluir') {
      modos[id] = 'excluir';
      renderizarLista();
      focarNoItem(id, '[data-acao="cancelar"]');
    } else if (acao === 'cancelar') {
      var anterior = modos[id];
      delete modos[id];
      renderizarLista();
      focarNoItem(id, '[data-acao="' + (anterior === 'renomear' ? 'renomear' : 'excluir') + '"]');
    } else if (acao === 'tocar') {
      alternarReproducao(id);
    } else if (acao === 'baixar-midi') {
      baixarMidi(id);
    } else if (acao === 'confirmar-excluir') {
      var posicao = acharPosicao(id);
      if (posicao === -1) { return; }
      if (tocandoId === id) { pararReproducao(); }
      var nome = performances[posicao].nome;
      performances.splice(posicao, 1);
      delete modos[id];
      salvarPerformances();
      renderizarLista();
      anunciar('Performance "' + nome + '" excluída.');
      titulo.focus();
    }
  });

  lista.addEventListener('submit', function (evento) {
    evento.preventDefault();
    var formulario = evento.target;
    var id = formulario.getAttribute('data-id');
    var campo = formulario.elements.nome;
    var novoNome = campo.value.replace(/^\s+|\s+$/g, '');

    if (!novoNome) {
      campo.value = '';
      anunciar('Digite um nome para a performance.');
      campo.focus();
      return;
    }

    var posicao = acharPosicao(id);
    if (posicao === -1) { return; }
    performances[posicao].nome = novoNome;
    delete modos[id];
    salvarPerformances();
    renderizarLista();
    anunciar('Nome atualizado para "' + novoNome + '".');
    focarNoItem(id, '[data-acao="renomear"]');
  });

  window.addEventListener('pagehide', function () {
    pararReproducao();
    if (contextoDeSom && contextoDeSom.close) { try { contextoDeSom.close(); } catch (erro) { /* já fechado */ } }
  });

  /* ---------- Sair da conta (botão "Sair" do cabeçalho) ---------- */

  function sair() {
    if (!demo) { HC.sair(); }
  }

  var botoesSair = document.querySelectorAll('[data-sair]');
  for (var i = 0; i < botoesSair.length; i++) {
    botoesSair[i].addEventListener('click', sair);
  }

  /* ---------- Início ---------- */

  carregar();
  mostrarUsuario();
  renderizarLista();

  // A engrenagem usa o e-mail e os dados da conta; mudanças de nome e foto chegam aqui
  HC.configuracoes.iniciar({ usuario: usuario, demo: demo });
  HC.aoMudarUsuario(function (atualizado) {
    usuario = atualizado;
    mostrarUsuario();
  });
})();
