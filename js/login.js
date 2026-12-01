/* =====================================================
   HandChord — Login (login.html)

   Confere usuário (ou e-mail) e senha no Local Storage
   (ver storage.js). Dando certo, abre a área do usuário.

   "Lembrar de mim" marcado: a sessão fica salva no navegador.
   Desmarcado: a sessão vale só até fechar o navegador.
   Escrito em ES5 para funcionar em navegadores antigos.
   ===================================================== */
(function () {
  'use strict';

  var formulario = document.getElementById('form-login');
  if (!formulario || !window.HandChord) { return; }

  var campoId = document.getElementById('login-id');
  var campoSenha = document.getElementById('login-senha');
  var erro = document.getElementById('login-erro');
  var aviso = document.getElementById('login-aviso');

  // Vindo do cadastro: avisa que a conta foi criada
  if (/[?&]cadastro=ok(&|$)/.test(window.location.search)) {
    aviso.hidden = false;
  }

  function limparErro() {
    erro.hidden = true;
    erro.textContent = '';
    campoId.removeAttribute('aria-invalid');
    campoSenha.removeAttribute('aria-invalid');
  }

  campoId.addEventListener('input', limparErro);
  campoSenha.addEventListener('input', limparErro);

  formulario.addEventListener('submit', function (evento) {
    evento.preventDefault();
    limparErro();

    var lembrar = formulario.elements.lembrar.checked;
    var resultado = window.HandChord.entrar(campoId.value, campoSenha.value, lembrar);

    if (!resultado.ok) {
      // Mensagem única: não revela se foi o usuário ou a senha que errou
      aviso.hidden = true; // o aviso de "conta criada" não faz mais sentido depois de um erro
      erro.textContent = 'Usuário ou senha incorretos. Confira os dados e tente de novo.';
      erro.hidden = false;
      campoId.setAttribute('aria-invalid', 'true');
      campoSenha.setAttribute('aria-invalid', 'true');
      campoSenha.value = '';
      campoSenha.focus();
      return;
    }

    window.location.href = 'area-usuario.html';
  });
})();
