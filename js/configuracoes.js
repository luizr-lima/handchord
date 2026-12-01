/* =====================================================
   HandChord — Engrenagem e configurações (area-usuario.html)

   - painel da engrenagem (e-mail, ajuda, idioma, configurações)
   - pop-ups: Idioma, Configurações (Geral e Conta) e Apagar conta
   - Geral: tema, animações e notificações (ver preferencias.js)
   - Conta: foto de perfil, nome completo, ID e apagar a conta

   Usa só DOM, Web Storage e APIs padrão do navegador, sem bibliotecas.
   Escrito em ES5 para funcionar em navegadores antigos.
   ===================================================== */
(function () {
  'use strict';

  var HC = window.HandChord;
  var engrenagem = document.getElementById('configuracoes');
  if (!HC || !engrenagem) { return; }

  var TIPOS_DE_FOTO = { 'image/png': true, 'image/jpeg': true, 'image/webp': true };
  var LIMITE_DA_FOTO = 5 * 1024 * 1024; // 5 MB

  var estado = { usuario: null, demo: false, somenteLeitura: true };
  var origens = {}; // id do pop-up -> elemento que o abriu (para devolver o foco)

  function porId(id) { return document.getElementById(id); }

  /* ---------- Avatar (foto ou iniciais), também usado pelo card Perfil ---------- */

  function iniciais(nome) {
    var partes = String(nome || '').replace(/^\s+|\s+$/g, '').split(/\s+/);
    var primeira = partes[0] ? partes[0].charAt(0) : '';
    var ultima = partes.length > 1 ? partes[partes.length - 1].charAt(0) : '';
    return (primeira + ultima) || '?';
  }

  function desenharAvatar(elemento, usuario) {
    while (elemento.firstChild) { elemento.removeChild(elemento.firstChild); }

    if (usuario && usuario.foto) {
      var imagem = document.createElement('img');
      imagem.className = 'avatar-img';
      imagem.setAttribute('src', usuario.foto);
      imagem.setAttribute('alt', '');
      elemento.appendChild(imagem);
    } else {
      elemento.appendChild(document.createTextNode(usuario ? iniciais(usuario.nome || usuario.usuario) : '?'));
    }
  }

  HC.avatar = { iniciais: iniciais, desenhar: desenharAvatar };

  /* ---------- Pop-ups (<dialog>) ---------- */

  function atualizarRolagem() {
    var raiz = document.documentElement;
    if (document.querySelectorAll('dialog[open]').length > 0) { raiz.classList.add('dialogo-aberto'); }
    else { raiz.classList.remove('dialogo-aberto'); }
  }

  function devolverFoco(dialogo) {
    var origem = origens[dialogo.id];
    if (origem && origem.focus) { origem.focus(); }
    atualizarRolagem();
  }

  function abrirDialogo(dialogo, origem, seletorDoFoco) {
    origens[dialogo.id] = origem;
    if (typeof dialogo.showModal === 'function') { dialogo.showModal(); }
    else { dialogo.setAttribute('open', ''); }
    atualizarRolagem();

    var alvo = seletorDoFoco ? dialogo.querySelector(seletorDoFoco) : null;
    if (alvo) { alvo.focus(); }
  }

  function fecharDialogo(dialogo) {
    if (typeof dialogo.close === 'function') {
      dialogo.close(); // dispara o evento "close", que devolve o foco
    } else {
      dialogo.removeAttribute('open');
      devolverFoco(dialogo);
    }
  }

  function acharDialogo(elemento) {
    while (elemento && elemento.tagName !== 'DIALOG') { elemento = elemento.parentNode; }
    return elemento;
  }

  var dialogos = document.querySelectorAll('dialog');
  var i;

  for (i = 0; i < dialogos.length; i++) {
    // Fecha com Esc (nativo) ou com o botão: nos dois casos o foco volta a quem abriu
    dialogos[i].addEventListener('close', function (evento) { devolverFoco(evento.target); });

    // Clicar fora da caixa (no fundo escurecido) também fecha
    dialogos[i].addEventListener('click', function (evento) {
      if (evento.target === evento.currentTarget) { fecharDialogo(evento.currentTarget); }
    });
  }

  var botoesFechar = document.querySelectorAll('[data-fechar]');
  for (i = 0; i < botoesFechar.length; i++) {
    botoesFechar[i].addEventListener('click', function (evento) {
      fecharDialogo(acharDialogo(evento.currentTarget));
    });
  }

  /* ---------- Painel da engrenagem ---------- */

  var resumo = engrenagem.querySelector('summary');

  function mostrarEmail() {
    porId('settings-email').textContent = estado.usuario ? estado.usuario.email : 'Visitante';
  }

  document.addEventListener('keydown', function (evento) {
    var tecla = evento.key || evento.keyCode;
    if ((tecla === 'Escape' || tecla === 'Esc' || tecla === 27) && engrenagem.open) {
      engrenagem.open = false;
      resumo.focus();
    }
  });

  document.addEventListener('click', function (evento) {
    if (engrenagem.open && !engrenagem.contains(evento.target)) { engrenagem.open = false; }
  });

  var botoesAbrir = engrenagem.querySelectorAll('[data-abrir]');
  for (i = 0; i < botoesAbrir.length; i++) {
    botoesAbrir[i].addEventListener('click', function (evento) {
      var dialogo = porId(evento.currentTarget.getAttribute('data-abrir'));
      engrenagem.open = false;
      if (dialogo.id === 'dialogo-config') {
        selecionarAba(abas[0], false);
        atualizarConta();
        abrirDialogo(dialogo, resumo, '#aba-geral');
      } else {
        abrirDialogo(dialogo, resumo, 'input:checked');
      }
    });
  }

  /* ---------- Abas (Geral / Conta) ---------- */

  var abas = [porId('aba-geral'), porId('aba-conta')];

  function selecionarAba(aba, focar) {
    for (var k = 0; k < abas.length; k++) {
      var ativa = abas[k] === aba;
      abas[k].setAttribute('aria-selected', ativa ? 'true' : 'false');
      abas[k].tabIndex = ativa ? 0 : -1;
      porId(abas[k].getAttribute('aria-controls')).hidden = !ativa;
    }
    if (focar) { aba.focus(); }
  }

  for (i = 0; i < abas.length; i++) {
    abas[i].addEventListener('click', function (evento) { selecionarAba(evento.currentTarget, false); });
    abas[i].addEventListener('keydown', function (evento) {
      var tecla = evento.key || evento.keyCode;
      var atual = abas.indexOf(evento.currentTarget);
      var destino = -1;

      if (tecla === 'ArrowRight' || tecla === 'Right' || tecla === 39) { destino = (atual + 1) % abas.length; }
      else if (tecla === 'ArrowLeft' || tecla === 'Left' || tecla === 37) { destino = (atual + abas.length - 1) % abas.length; }
      else if (tecla === 'Home' || tecla === 36) { destino = 0; }
      else if (tecla === 'End' || tecla === 35) { destino = abas.length - 1; }

      if (destino !== -1) {
        evento.preventDefault();
        selecionarAba(abas[destino], true);
      }
    });
  }

  /* ---------- Geral: tema, animações e notificações ---------- */

  function marcarOpcao(nome, valor) {
    var radios = document.querySelectorAll('input[name="' + nome + '"]');
    for (var k = 0; k < radios.length; k++) { radios[k].checked = radios[k].value === valor; }
  }

  function aoEscolher(nome, funcao) {
    var radios = document.querySelectorAll('input[name="' + nome + '"]');
    for (var k = 0; k < radios.length; k++) {
      radios[k].addEventListener('change', function (evento) {
        if (evento.currentTarget.checked) { funcao(evento.currentTarget.value); }
      });
    }
  }

  function prefereMovimentoReduzido() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  var prefs = HC.preferencias.ler();
  marcarOpcao('tema', prefs.tema === 'claro' ? 'claro' : 'escuro');
  marcarOpcao('movimento', prefs.movimento || (prefereMovimentoReduzido() ? 'reduzido' : 'completo'));

  aoEscolher('tema', function (valor) { HC.preferencias.salvar({ tema: valor }); });
  aoEscolher('movimento', function (valor) { HC.preferencias.salvar({ movimento: valor }); });

  var chaveNotificacoes = porId('notificacoes');
  var msgNotificacoes = porId('notificacoes-msg');

  function pedirPermissao(aoTerminar) {
    if (Notification.permission === 'granted' || Notification.permission === 'denied') {
      aoTerminar(Notification.permission);
      return;
    }
    var respondido = false;
    function responder(permissao) {
      if (respondido) { return; }
      respondido = true;
      aoTerminar(permissao);
    }
    try {
      var retorno = Notification.requestPermission(responder); // formato antigo (callback)
      if (retorno && typeof retorno.then === 'function') { retorno.then(responder); } // formato novo (promessa)
    } catch (erro) {
      responder('denied');
    }
  }

  if (!('Notification' in window)) {
    chaveNotificacoes.disabled = true;
    msgNotificacoes.textContent = 'Este navegador não oferece notificações.';
  } else {
    chaveNotificacoes.checked = prefs.notificacoes === true && Notification.permission === 'granted';
    if (Notification.permission === 'denied') {
      msgNotificacoes.textContent = 'As notificações estão bloqueadas nas permissões do navegador para este site.';
    }

    chaveNotificacoes.addEventListener('change', function () {
      if (!chaveNotificacoes.checked) {
        HC.preferencias.salvar({ notificacoes: false });
        msgNotificacoes.textContent = 'Notificações desativadas.';
        return;
      }

      pedirPermissao(function (permissao) {
        if (permissao === 'granted') {
          HC.preferencias.salvar({ notificacoes: true });
          msgNotificacoes.textContent = 'Notificações ativadas.';
          try {
            new Notification('HandChord', { body: 'As notificações estão ativadas neste navegador.', icon: 'icones/png/apple-touch-icon.png' });
          } catch (erro) { /* alguns navegadores só aceitam notificações em páginas seguras */ }
        } else {
          chaveNotificacoes.checked = false;
          HC.preferencias.salvar({ notificacoes: false });
          msgNotificacoes.textContent = permissao === 'denied'
            ? 'O navegador bloqueou as notificações. Libere nas permissões do site e tente de novo.'
            : 'A permissão não foi concedida.';
        }
      });
    });
  }

  /* ---------- Conta ---------- */

  function atualizarConta() {
    var aviso = porId('conta-aviso');
    var conteudo = porId('conta-conteudo');

    if (estado.somenteLeitura) {
      conteudo.hidden = true;
      aviso.hidden = false;
      aviso.textContent = estado.demo
        ? 'Modo demonstração: as opções de conta ficam desativadas.'
        : 'Entre na sua conta para gerenciar o perfil e os dados da conta.';
      return;
    }

    aviso.hidden = true;
    conteudo.hidden = false;
    porId('conta-nome').value = estado.usuario.nome;
    porId('conta-id').value = estado.usuario.id;
    desenharAvatar(porId('foto-previa'), estado.usuario);
    porId('foto-remover').disabled = !estado.usuario.foto;
  }

  function mensagem(id, texto, tipo) {
    var elemento = porId(id);
    elemento.textContent = '';
    elemento.className = 'dialogo-msg' + (tipo ? ' ' + tipo : '');
    window.setTimeout(function () { elemento.textContent = texto; }, 40); // garante que o leitor de tela anuncie de novo
  }

  /* Foto de perfil: PNG, JPEG ou WebP; vira um quadrado de 256 px salvo como JPEG leve */
  function tipoDeFotoValido(arquivo) {
    if (arquivo.type) { return !!TIPOS_DE_FOTO[arquivo.type]; }
    return /\.(png|jpe?g|webp)$/i.test(arquivo.name || '');
  }

  function prepararFoto(arquivo, aoTerminar) {
    if (!tipoDeFotoValido(arquivo)) { aoTerminar('Formato não aceito. Envie uma imagem PNG, JPEG ou WebP.'); return; }
    if (arquivo.size > LIMITE_DA_FOTO) { aoTerminar('A imagem tem mais de 5 MB. Escolha uma menor.'); return; }
    if (!window.FileReader) { aoTerminar('Este navegador não consegue ler imagens enviadas.'); return; }

    var leitor = new FileReader();
    leitor.onerror = function () { aoTerminar('Não foi possível ler o arquivo.'); };
    leitor.onload = function () {
      var imagem = new Image();
      imagem.onerror = function () { aoTerminar('Esse arquivo não parece ser uma imagem válida.'); };
      imagem.onload = function () {
        var lado = Math.min(imagem.width, imagem.height);
        var quadro = document.createElement('canvas');
        quadro.width = 256;
        quadro.height = 256;
        var desenho = quadro.getContext && quadro.getContext('2d');
        if (!desenho) { aoTerminar('Este navegador não consegue ajustar a imagem.'); return; }

        desenho.fillStyle = '#1D2138'; // fundo para PNG/WebP com transparência
        desenho.fillRect(0, 0, 256, 256);
        desenho.drawImage(imagem, (imagem.width - lado) / 2, (imagem.height - lado) / 2, lado, lado, 0, 0, 256, 256);

        var url;
        try { url = quadro.toDataURL('image/jpeg', 0.85); }
        catch (erro) { aoTerminar('Não foi possível ajustar a imagem.'); return; }
        aoTerminar(null, url);
      };
      imagem.src = leitor.result;
    };
    leitor.readAsDataURL(arquivo);
  }

  porId('foto-arquivo').addEventListener('change', function (evento) {
    var campo = evento.currentTarget;
    var arquivo = campo.files && campo.files[0];
    if (!arquivo || estado.somenteLeitura) { return; }

    prepararFoto(arquivo, function (erro, url) {
      campo.value = ''; // permite escolher o mesmo arquivo de novo
      if (erro) { mensagem('foto-msg', erro, 'erro'); return; }
      if (!HC.atualizarUsuario(estado.usuario.id, { foto: url })) {
        mensagem('foto-msg', 'Não foi possível salvar a foto. O armazenamento do navegador pode estar cheio.', 'erro');
        return;
      }
      mensagem('foto-msg', 'Foto de perfil atualizada.', 'sucesso');
    });
  });

  porId('foto-remover').addEventListener('click', function () {
    if (estado.somenteLeitura) { return; }
    HC.atualizarUsuario(estado.usuario.id, { foto: '' });
    mensagem('foto-msg', 'Foto removida.', 'sucesso');
  });

  porId('form-nome').addEventListener('submit', function (evento) {
    evento.preventDefault();
    if (estado.somenteLeitura) { return; }

    var campo = porId('conta-nome');
    var nome = campo.value.replace(/^\s+|\s+$/g, '');
    if (nome.length < 2) {
      mensagem('nome-msg', 'Digite seu nome completo (mínimo de 2 letras).', 'erro');
      campo.focus();
      return;
    }
    if (!HC.atualizarUsuario(estado.usuario.id, { nome: nome })) {
      mensagem('nome-msg', 'Não foi possível salvar o nome.', 'erro');
      return;
    }
    mensagem('nome-msg', 'Nome atualizado.', 'sucesso');
  });

  function copiarTexto(texto, aoTerminar) {
    function copiaAntiga() {
      var campo = porId('conta-id');
      campo.focus();
      campo.select();
      try { return document.execCommand('copy'); } catch (erro) { return false; }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(texto).then(function () { aoTerminar(true); }, function () { aoTerminar(copiaAntiga()); });
    } else {
      aoTerminar(copiaAntiga());
    }
  }

  porId('id-copiar').addEventListener('click', function () {
    if (estado.somenteLeitura) { return; }
    copiarTexto(estado.usuario.id, function (copiou) {
      if (copiou) { mensagem('id-msg', 'ID copiado.', 'sucesso'); }
      else { mensagem('id-msg', 'Não foi possível copiar. Selecione o ID e copie manualmente.', 'erro'); }
    });
  });

  /* ---------- Apagar a conta (pede a senha) ---------- */

  var dialogoApagar = porId('dialogo-apagar');

  porId('apagar-abrir').addEventListener('click', function (evento) {
    if (estado.somenteLeitura) { return; }
    porId('apagar-senha').value = '';
    porId('apagar-msg').textContent = '';
    abrirDialogo(dialogoApagar, evento.currentTarget, '#apagar-senha');
  });

  porId('form-apagar').addEventListener('submit', function (evento) {
    evento.preventDefault();
    var campo = porId('apagar-senha');

    if (!HC.conferirSenha(estado.usuario.id, campo.value)) {
      porId('apagar-msg').textContent = '';
      window.setTimeout(function () { porId('apagar-msg').textContent = 'Senha incorreta. Tente de novo.'; }, 40);
      campo.value = '';
      campo.focus();
      return;
    }

    if (HC.apagarConta(estado.usuario.id)) { window.location.href = 'index.html'; }
    else { porId('apagar-msg').textContent = 'Não foi possível apagar a conta.'; }
  });

  /* ---------- Interface com a página ---------- */

  HC.configuracoes = {
    iniciar: function (opcoes) {
      estado.usuario = opcoes.usuario;
      estado.demo = !!opcoes.demo;
      estado.somenteLeitura = !opcoes.usuario || !!opcoes.demo;
      mostrarEmail();
      atualizarConta();
    }
  };

  // Mudanças na conta (nome, foto) refletem na hora aqui dentro
  HC.aoMudarUsuario(function (usuario) {
    estado.usuario = usuario;
    mostrarEmail();
    atualizarConta();
  });
})();
