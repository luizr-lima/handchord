/* =====================================================
   HandChord — Admin (admin.html)

   Cadastro de usuários (nome e e-mail) com lista, pesquisa e
   exclusão. Usa SOMENTE as APIs DOM e Web Storage, sem bibliotecas.

   Local Storage: uma ÚNICA chave, "handchord:admin", cujo valor é
   um objeto JSON com a lista de usuários:

     {"usuarios": [
        {"id": "u-1...", "nome": "Maria Silva",
         "email": "maria@exemplo.com", "data": "2026-10-17T14:30:00.000Z"}
     ]}

   Funções principais (uma para cada requisito do projeto):
   - cadastrarUsuario(nome, email)    inclui na lista e no Local Storage
   - excluirUsuario(id)               exclui um item da lista e do Local Storage
   - excluirTodos()                   exclui todos os itens da lista e do Local Storage
   - pesquisarUsuarios(campo, termo)  devolve só os itens que atendem à pesquisa
   - limparFormulario()               limpa os campos do formulário

   Escrito em ES5 para funcionar em navegadores antigos.
   ===================================================== */
(function () {
  'use strict';

  var CHAVE = 'handchord:admin';

  var formulario = document.getElementById('form-admin');
  if (!formulario) { return; }

  var campoNome = document.getElementById('admin-nome');
  var campoEmail = document.getElementById('admin-email');
  var erro = document.getElementById('admin-erro');
  var sucesso = document.getElementById('admin-sucesso');

  var campoBusca = document.getElementById('busca-campo');
  var termoBusca = document.getElementById('busca-termo');

  var lista = document.getElementById('admin-lista');
  var vazio = document.getElementById('admin-vazio');
  var resumo = document.getElementById('admin-resumo');
  var contagem = document.getElementById('admin-contagem');
  var botaoExcluirTodos = document.getElementById('admin-excluir-todos');
  var status = document.getElementById('admin-status');
  var titulo = document.getElementById('admin-lista-titulo');
  var dialogo = document.getElementById('dialogo-excluir-todos');

  var usuarios = []; // cópia, em memória, do que está no Local Storage
  var origemDoDialogo = null;

  /* ---------- Web Storage ---------- */

  function lerArmazenamento() {
    var itens = [];
    try {
      var dados = JSON.parse(window.localStorage.getItem(CHAVE));
      if (dados && Array.isArray(dados.usuarios)) {
        for (var i = 0; i < dados.usuarios.length; i++) {
          var u = dados.usuarios[i];
          if (u && u.id && u.nome && u.email) { itens.push(u); }
        }
      }
    } catch (falha) { /* conteúdo inválido ou armazenamento bloqueado: começa vazio */ }
    return itens;
  }

  // Lista vazia: a chave some do Local Storage; com itens: grava o objeto JSON inteiro
  function salvarArmazenamento() {
    try {
      if (usuarios.length === 0) { window.localStorage.removeItem(CHAVE); }
      else { window.localStorage.setItem(CHAVE, JSON.stringify({ usuarios: usuarios })); }
      return true;
    } catch (falha) {
      return false;
    }
  }

  /* ---------- Funções do projeto ---------- */

  function gerarId() {
    return 'u-' + new Date().getTime() + '-' + Math.floor(Math.random() * 100000);
  }

  function cadastrarUsuario(nome, email) {
    var novo = { id: gerarId(), nome: nome, email: email, data: new Date().toISOString() };
    usuarios.push(novo);
    if (!salvarArmazenamento()) {
      usuarios.pop(); // não conseguiu gravar: desfaz para a lista e o Local Storage não divergirem
      return null;
    }
    renderizarLista();
    return novo;
  }

  function acharPosicao(id) {
    for (var i = 0; i < usuarios.length; i++) {
      if (usuarios[i].id === id) { return i; }
    }
    return -1;
  }

  function excluirUsuario(id) {
    var posicao = acharPosicao(id);
    if (posicao === -1) { return null; }
    var removido = usuarios.splice(posicao, 1)[0];
    salvarArmazenamento();
    renderizarLista();
    return removido;
  }

  function excluirTodos() {
    usuarios = [];
    salvarArmazenamento(); // remove a chave do Local Storage
    renderizarLista();
  }

  // Tira acentos e maiúsculas para "joao" achar "João"
  function normalizar(texto) {
    var t = String(texto || '').toLowerCase();
    if (t.normalize) { t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
    return t;
  }

  function pesquisarUsuarios(campo, termo) {
    var procurado = normalizar(termo).replace(/^\s+|\s+$/g, '');
    if (!procurado) { return usuarios.slice(); }

    var achados = [];
    for (var i = 0; i < usuarios.length; i++) {
      if (normalizar(usuarios[i][campo]).indexOf(procurado) !== -1) { achados.push(usuarios[i]); }
    }
    return achados;
  }

  function limparFormulario() {
    campoNome.value = '';
    campoEmail.value = '';
    esconderMensagens();
    campoNome.focus();
  }

  /* ---------- Formatação ---------- */

  function doisDigitos(n) { return (n < 10 ? '0' : '') + n; }

  function formatarData(data) {
    return doisDigitos(data.getDate()) + '/' + doisDigitos(data.getMonth() + 1) + '/' + data.getFullYear() +
      ' ' + doisDigitos(data.getHours()) + ':' + doisDigitos(data.getMinutes());
  }

  /* ---------- Lista na tela (DOM) ---------- */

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

  function criarItem(u) {
    var item = criar('li', 'admin-item');
    item.setAttribute('data-id', u.id);

    var data = new Date(u.data);
    var campoData = criar('span', 'admin-data');
    campoData.appendChild(criar('span', 'sr-only', 'Data de envio: '));
    if (isNaN(data.getTime())) {
      campoData.appendChild(document.createTextNode('—'));
    } else {
      var hora = document.createElement('time');
      hora.setAttribute('datetime', data.toISOString());
      hora.textContent = formatarData(data);
      campoData.appendChild(hora);
    }

    var campoNomeItem = criar('span', 'admin-nome');
    campoNomeItem.appendChild(criar('span', 'sr-only', 'Nome: '));
    campoNomeItem.appendChild(document.createTextNode(u.nome));

    var campoEmailItem = criar('span', 'admin-email');
    campoEmailItem.appendChild(criar('span', 'sr-only', 'E-mail: '));
    campoEmailItem.appendChild(document.createTextNode(u.email));

    var excluir = criar('button', 'btn btn-outline btn-sm');
    excluir.type = 'button';
    excluir.setAttribute('data-acao', 'excluir');
    excluir.setAttribute('data-id', u.id);
    excluir.setAttribute('aria-label', 'Excluir ' + u.nome);
    excluir.appendChild(criarIcone('lixeira', 18));
    excluir.appendChild(document.createTextNode('Excluir'));

    item.appendChild(campoData);
    item.appendChild(campoNomeItem);
    item.appendChild(campoEmailItem);
    item.appendChild(excluir);
    return item;
  }

  function tempo(texto) {
    var d = new Date(texto);
    return isNaN(d.getTime()) ? 0 : d.getTime();
  }

  // Resultado da pesquisa (ou a lista toda), do cadastro mais novo para o mais antigo
  function listaVisivel() {
    return pesquisarUsuarios(campoBusca.value, termoBusca.value).sort(function (a, b) {
      return tempo(b.data) - tempo(a.data);
    });
  }

  function renderizarLista() {
    var visiveis = listaVisivel();
    var total = usuarios.length;
    var pesquisando = termoBusca.value.replace(/^\s+|\s+$/g, '') !== '';

    while (lista.firstChild) { lista.removeChild(lista.firstChild); }
    for (var i = 0; i < visiveis.length; i++) { lista.appendChild(criarItem(visiveis[i])); }

    lista.hidden = visiveis.length === 0;
    vazio.hidden = total !== 0;
    contagem.textContent = String(total);
    botaoExcluirTodos.disabled = total === 0;

    if (total === 0) { resumo.textContent = ''; }
    else if (!pesquisando) { resumo.textContent = total + (total === 1 ? ' usuário cadastrado.' : ' usuários cadastrados.'); }
    else if (visiveis.length === 0) { resumo.textContent = 'Nenhum usuário encontrado para “' + termoBusca.value.replace(/^\s+|\s+$/g, '') + '”.'; }
    else { resumo.textContent = 'Mostrando ' + visiveis.length + ' de ' + total + (total === 1 ? ' usuário.' : ' usuários.'); }
  }

  function anunciar(texto) {
    status.textContent = '';
    window.setTimeout(function () { status.textContent = texto; }, 40); // faz o leitor de tela anunciar de novo
  }

  /* ---------- Mensagens do formulário ---------- */

  function esconderMensagens() {
    erro.hidden = true;
    erro.textContent = '';
    sucesso.hidden = true;
    sucesso.textContent = '';
    campoNome.removeAttribute('aria-invalid');
    campoEmail.removeAttribute('aria-invalid');
  }

  function mostrarErro(mensagem, campo) {
    esconderMensagens();
    erro.textContent = mensagem;
    erro.hidden = false;
    if (campo) {
      campo.setAttribute('aria-invalid', 'true');
      campo.focus();
    }
  }

  function emailJaCadastrado(email) {
    var alvo = String(email).toLowerCase();
    for (var i = 0; i < usuarios.length; i++) {
      if (String(usuarios[i].email).toLowerCase() === alvo) { return true; }
    }
    return false;
  }

  /* ---------- Eventos ---------- */

  formulario.addEventListener('submit', function (evento) {
    evento.preventDefault();

    var nome = campoNome.value.replace(/^\s+|\s+$/g, '');
    var email = campoEmail.value.replace(/^\s+|\s+$/g, '');

    if (!nome) { mostrarErro('Digite o nome do usuário.', campoNome); return; }
    if (nome.length < 2) { mostrarErro('O nome precisa ter pelo menos 2 letras.', campoNome); return; }
    if (!email) { mostrarErro('Digite o e-mail do usuário.', campoEmail); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { mostrarErro('Digite um e-mail válido, como nome@exemplo.com.', campoEmail); return; }
    if (emailJaCadastrado(email)) { mostrarErro('Este e-mail já está cadastrado na lista.', campoEmail); return; }

    var novo = cadastrarUsuario(nome, email);
    if (!novo) {
      mostrarErro('Não foi possível salvar neste navegador. Verifique se o armazenamento está liberado.');
      return;
    }

    campoNome.value = '';
    campoEmail.value = '';
    esconderMensagens();
    sucesso.textContent = 'Usuário “' + novo.nome + '” cadastrado com sucesso.';
    sucesso.hidden = false;
    campoNome.focus();
  });

  campoNome.addEventListener('input', esconderMensagens);
  campoEmail.addEventListener('input', esconderMensagens);
  document.getElementById('admin-limpar').addEventListener('click', limparFormulario);

  // Pesquisa: filtra a lista enquanto a pessoa digita
  termoBusca.addEventListener('input', renderizarLista);
  campoBusca.addEventListener('change', renderizarLista);
  document.getElementById('form-busca').addEventListener('submit', function (evento) { evento.preventDefault(); });
  document.getElementById('busca-limpar').addEventListener('click', function () {
    termoBusca.value = '';
    renderizarLista();
    termoBusca.focus();
  });

  // Excluir um item (botão de cada linha)
  lista.addEventListener('click', function (evento) {
    var alvo = evento.target;
    while (alvo && alvo !== lista) {
      if (alvo.tagName === 'BUTTON' && alvo.getAttribute('data-acao') === 'excluir') { break; }
      alvo = alvo.parentNode;
    }
    if (!alvo || alvo === lista) { return; }

    var id = alvo.getAttribute('data-id');
    var visiveis = listaVisivel();
    var indice = 0;
    for (var i = 0; i < visiveis.length; i++) {
      if (visiveis[i].id === id) { indice = i; break; }
    }

    var removido = excluirUsuario(id);
    if (!removido) { return; }
    anunciar('Usuário ' + removido.nome + ' excluído.');

    // O foco vai para o próximo botão Excluir (ou o anterior); sem itens, para o título da lista
    var proximo = lista.children[indice] || lista.children[indice - 1];
    var botao = proximo ? proximo.querySelector('button') : null;
    if (botao) { botao.focus(); } else { titulo.focus(); }
  });

  /* ---------- Excluir todos (com confirmação) ---------- */

  function fecharDialogo() {
    if (typeof dialogo.close === 'function') { dialogo.close(); }
    else { dialogo.removeAttribute('open'); }
  }

  function aposFecharDialogo() {
    if (origemDoDialogo && origemDoDialogo.focus && !origemDoDialogo.disabled) { origemDoDialogo.focus(); }
    else { titulo.focus(); }
  }

  botaoExcluirTodos.addEventListener('click', function (evento) {
    origemDoDialogo = evento.currentTarget;

    if (typeof dialogo.showModal === 'function') {
      dialogo.showModal();
    } else if (window.confirm('Excluir todos os usuários? Isso remove todos da lista e do Local Storage. Não dá para desfazer.')) {
      excluirTodos();
      anunciar('Todos os usuários foram excluídos.');
      titulo.focus();
    }
  });

  document.getElementById('confirmar-excluir-todos').addEventListener('click', function () {
    excluirTodos();
    fecharDialogo();
    anunciar('Todos os usuários foram excluídos.');
    titulo.focus();
  });

  var botoesFechar = dialogo.querySelectorAll('[data-fechar]');
  for (var i = 0; i < botoesFechar.length; i++) {
    botoesFechar[i].addEventListener('click', fecharDialogo);
  }

  dialogo.addEventListener('close', function () {
    if (!botaoExcluirTodos.disabled) { aposFecharDialogo(); }
  });

  // Clicar no fundo escurecido também fecha o pop-up
  dialogo.addEventListener('click', function (evento) {
    if (evento.target === dialogo) { fecharDialogo(); }
  });

  /* ---------- Início ---------- */

  usuarios = lerArmazenamento();
  renderizarLista();
})();
