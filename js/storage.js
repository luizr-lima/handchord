/* =====================================================
   HandChord — Armazenamento (Local Storage)

   Usuários, sessão e performances. Usa só a API Web Storage.

   Chaves:
   - "handchord:usuarios"            lista de usuários cadastrados (JSON)
       {id, nome, usuario, email, foto, sal, senhaHash, criadoEm}
   - "handchord:usuario"             sessão: {"id": "HC-1A2B3C4D"}
       (no Local Storage se marcou "Lembrar de mim";
        senão, no Session Storage: some ao fechar o navegador)
   - "handchord:performances:<usuario>"  performances salvas do usuário (JSON)
       [{id, nome, data, duracao, tipo}]

   SENHAS: não são guardadas em texto puro, só um hash SHA-256
   com "sal" próprio de cada usuário. Isso é uma proteção básica
   para o projeto; como tudo fica no navegador, uma validação de
   verdade exigiria um servidor.

   Escrito em ES5 para funcionar em navegadores antigos.
   ===================================================== */
(function (global) {
  'use strict';

  var HC = global.HandChord = global.HandChord || {};

  var CHAVE_USUARIOS = 'handchord:usuarios';
  var CHAVE_SESSAO = 'handchord:usuario';
  var PREFIXO_PERFORMANCES = 'handchord:performances:';

  var ouvintes = [];

  /* ---------- Web Storage ---------- */

  function ler(armazenamento, chave, padrao) {
    try {
      var texto = armazenamento.getItem(chave);
      return texto ? JSON.parse(texto) : padrao;
    } catch (erro) {
      return padrao;
    }
  }

  function gravar(armazenamento, chave, valor) {
    try {
      armazenamento.setItem(chave, JSON.stringify(valor));
      return true;
    } catch (erro) {
      return false;
    }
  }

  function remover(armazenamento, chave) {
    try { armazenamento.removeItem(chave); } catch (erro) { /* sem acesso */ }
  }

  function local() { return global.localStorage; }
  function sessao() { return global.sessionStorage; }

  /* ---------- SHA-256 (JavaScript puro, sem bibliotecas) ---------- */

  function girar(valor, quantidade) {
    return (valor >>> quantidade) | (valor << (32 - quantidade));
  }

  function sha256(texto) {
    var bytes = unescape(encodeURIComponent(String(texto))); // texto em bytes UTF-8
    var bits = bytes.length * 8;
    var K = [];
    var estado = [];
    var achados = 0;
    var candidato = 2;
    var i;
    var t;

    // Constantes: raízes quadradas (8) e cúbicas (64) dos primeiros primos
    while (achados < 64) {
      var primo = true;
      for (var d = 2; d * d <= candidato; d++) {
        if (candidato % d === 0) { primo = false; break; }
      }
      if (primo) {
        if (achados < 8) { estado[achados] = (Math.pow(candidato, 1 / 2) * 4294967296) | 0; }
        K[achados] = (Math.pow(candidato, 1 / 3) * 4294967296) | 0;
        achados++;
      }
      candidato++;
    }

    bytes += '\x80';
    while (bytes.length % 64 !== 56) { bytes += '\x00'; }

    var palavras = [];
    for (i = 0; i < bytes.length; i++) {
      palavras[i >> 2] = (palavras[i >> 2] || 0) | (bytes.charCodeAt(i) << ((3 - (i % 4)) * 8));
    }
    palavras.push(Math.floor(bits / 4294967296) | 0);
    palavras.push(bits | 0);

    for (var bloco = 0; bloco < palavras.length; bloco += 16) {
      var w = palavras.slice(bloco, bloco + 16);
      for (t = 16; t < 64; t++) {
        var s0 = girar(w[t - 15], 7) ^ girar(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        var s1 = girar(w[t - 2], 17) ^ girar(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }

      var a = estado[0], b = estado[1], c = estado[2], d2 = estado[3];
      var e = estado[4], f = estado[5], g = estado[6], h = estado[7];

      for (t = 0; t < 64; t++) {
        var S1 = girar(e, 6) ^ girar(e, 11) ^ girar(e, 25);
        var escolha = (e & f) ^ (~e & g);
        var temp1 = (h + S1 + escolha + K[t] + w[t]) | 0;
        var S0 = girar(a, 2) ^ girar(a, 13) ^ girar(a, 22);
        var maioria = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maioria) | 0;
        h = g; g = f; f = e; e = (d2 + temp1) | 0;
        d2 = c; c = b; b = a; a = (temp1 + temp2) | 0;
      }

      estado[0] = (estado[0] + a) | 0; estado[1] = (estado[1] + b) | 0;
      estado[2] = (estado[2] + c) | 0; estado[3] = (estado[3] + d2) | 0;
      estado[4] = (estado[4] + e) | 0; estado[5] = (estado[5] + f) | 0;
      estado[6] = (estado[6] + g) | 0; estado[7] = (estado[7] + h) | 0;
    }

    var hex = '';
    for (i = 0; i < 8; i++) {
      var parte = (estado[i] >>> 0).toString(16);
      while (parte.length < 8) { parte = '0' + parte; }
      hex += parte;
    }
    return hex;
  }

  function aleatorioHex(quantidade) {
    var texto = '';
    var cripto = global.crypto || global.msCrypto;
    if (cripto && cripto.getRandomValues) {
      var valores = new Uint8Array(Math.ceil(quantidade / 2));
      cripto.getRandomValues(valores);
      for (var i = 0; i < valores.length; i++) {
        texto += (valores[i] < 16 ? '0' : '') + valores[i].toString(16);
      }
    } else {
      while (texto.length < quantidade) { texto += Math.floor(Math.random() * 16).toString(16); }
    }
    return texto.slice(0, quantidade);
  }

  function hashDaSenha(senha, sal) { return sha256(sal + ':' + senha); }

  /* ---------- Usuários ---------- */

  function usuarios() {
    var lista = ler(local(), CHAVE_USUARIOS, []);
    return Array.isArray(lista) ? lista : [];
  }

  function salvarUsuarios(lista) { return gravar(local(), CHAVE_USUARIOS, lista); }

  function minusculo(texto) { return String(texto || '').toLowerCase(); }

  function acharPor(campo, valor) {
    var alvo = minusculo(valor).replace(/^\s+|\s+$/g, '');
    var lista = usuarios();
    for (var i = 0; i < lista.length; i++) {
      if (minusculo(lista[i][campo]) === alvo) { return lista[i]; }
    }
    return null;
  }

  function acharPorId(id) {
    var lista = usuarios();
    for (var i = 0; i < lista.length; i++) {
      if (lista[i].id === id) { return lista[i]; }
    }
    return null;
  }

  // Dados que a interface pode ver: nunca o hash nem o sal
  function publico(u) {
    return { id: u.id, nome: u.nome, usuario: u.usuario, email: u.email, foto: u.foto || '' };
  }

  function avisar(usuario) {
    for (var i = 0; i < ouvintes.length; i++) { ouvintes[i](usuario); }
  }

  function cadastrar(dados) {
    var nome = String(dados.nome || '').replace(/^\s+|\s+$/g, '');
    var usuario = String(dados.usuario || '').replace(/^\s+|\s+$/g, '');
    var email = String(dados.email || '').replace(/^\s+|\s+$/g, '');
    var senha = String(dados.senha || '');

    if (!nome || !usuario || !email || !senha) { return { ok: false, erro: 'campos' }; }
    if (acharPor('usuario', usuario)) { return { ok: false, erro: 'usuario' }; }
    if (acharPor('email', email)) { return { ok: false, erro: 'email' }; }

    var id;
    do { id = 'HC-' + aleatorioHex(8).toUpperCase(); } while (acharPorId(id));

    var sal = aleatorioHex(16);
    var lista = usuarios();
    lista.push({
      id: id, nome: nome, usuario: usuario, email: email, foto: '',
      sal: sal, senhaHash: hashDaSenha(senha, sal), criadoEm: new Date().toISOString()
    });

    if (!salvarUsuarios(lista)) { return { ok: false, erro: 'armazenamento' }; }
    return { ok: true, usuario: id };
  }

  function conferirSenha(id, senha) {
    var u = acharPorId(id);
    return !!u && u.senhaHash === hashDaSenha(String(senha), u.sal);
  }

  /* ---------- Sessão ---------- */

  function lerSessao() {
    var s = ler(sessao(), CHAVE_SESSAO, null) || ler(local(), CHAVE_SESSAO, null);
    return (s && typeof s === 'object' && s.id) ? s : null;
  }

  function entrar(identificador, senha, lembrar) {
    var u = acharPor('usuario', identificador) || acharPor('email', identificador);
    if (!u || u.senhaHash !== hashDaSenha(String(senha), u.sal)) { return { ok: false }; }

    remover(local(), CHAVE_SESSAO);
    remover(sessao(), CHAVE_SESSAO);
    gravar(lembrar ? local() : sessao(), CHAVE_SESSAO, { id: u.id });
    return { ok: true, usuario: publico(u) };
  }

  function sair() {
    remover(local(), CHAVE_SESSAO);
    remover(sessao(), CHAVE_SESSAO);
  }

  function usuarioLogado() {
    var s = lerSessao();
    if (!s) { return null; }
    var u = acharPorId(s.id);
    return u ? publico(u) : null; // conta apagada: a sessão deixa de valer
  }

  /* ---------- Alterações na conta ---------- */

  function atualizarUsuario(id, mudancas) {
    var lista = usuarios();
    for (var i = 0; i < lista.length; i++) {
      if (lista[i].id === id) {
        if (typeof mudancas.nome === 'string') { lista[i].nome = mudancas.nome; }
        if (typeof mudancas.foto === 'string') { lista[i].foto = mudancas.foto; }
        if (!salvarUsuarios(lista)) { return null; }
        var atualizado = publico(lista[i]);
        avisar(atualizado);
        return atualizado;
      }
    }
    return null;
  }

  function chavePerformances(usuario) { return PREFIXO_PERFORMANCES + usuario; }

  function apagarConta(id) {
    var lista = usuarios();
    var restantes = [];
    var apagado = null;
    for (var i = 0; i < lista.length; i++) {
      if (lista[i].id === id) { apagado = lista[i]; } else { restantes.push(lista[i]); }
    }
    if (!apagado) { return false; }
    if (!salvarUsuarios(restantes)) { return false; }
    remover(local(), chavePerformances(apagado.usuario));
    sair();
    return true;
  }

  HC.sha256 = sha256;
  HC.cadastrar = cadastrar;
  HC.entrar = entrar;
  HC.sair = sair;
  HC.usuarioLogado = usuarioLogado;
  HC.atualizarUsuario = atualizarUsuario;
  HC.conferirSenha = conferirSenha;
  HC.apagarConta = apagarConta;
  HC.chavePerformances = chavePerformances;
  HC.aoMudarUsuario = function (funcao) { ouvintes.push(funcao); };
})(window);
