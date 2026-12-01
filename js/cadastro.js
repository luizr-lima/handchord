/* =====================================================
   HandChord — Cadastro (cadastro.html)

   - confere se as duas senhas são iguais
   - salva o novo usuário no Local Storage (ver storage.js)
   - com tudo certo, leva o usuário para a página de login

   Campos vazios, e-mail inválido, nome de usuário fora do
   padrão e senha curta são verificados pelo próprio navegador
   (required, type="email", pattern e minlength).
   Escrito em ES5 para funcionar em navegadores antigos.
   ===================================================== */
(function () {
  'use strict';

  var formulario = document.getElementById('form-cadastro');
  if (!formulario || !window.HandChord) { return; }

  var campos = {
    nome: document.getElementById('cad-nome'),
    usuario: document.getElementById('cad-usuario'),
    email: document.getElementById('cad-email'),
    senha: document.getElementById('cad-senha'),
    confirma: document.getElementById('cad-confirma')
  };
  var aviso = document.getElementById('cad-erro');

  function limparErro() {
    aviso.hidden = true;
    aviso.textContent = '';
    campos.usuario.removeAttribute('aria-invalid');
    campos.email.removeAttribute('aria-invalid');
  }

  function mostrarErro(mensagem, campo) {
    aviso.textContent = mensagem;
    aviso.hidden = false;
    if (campo) {
      campo.setAttribute('aria-invalid', 'true');
      campo.focus();
    }
  }

  function conferirSenhas() {
    var diferente = campos.confirma.value !== '' && campos.confirma.value !== campos.senha.value;
    campos.confirma.setCustomValidity(diferente ? 'As senhas não são iguais.' : '');
  }

  campos.senha.addEventListener('input', conferirSenhas);
  campos.confirma.addEventListener('input', conferirSenhas);
  campos.usuario.addEventListener('input', limparErro);
  campos.email.addEventListener('input', limparErro);

  formulario.addEventListener('submit', function (evento) {
    evento.preventDefault();
    limparErro();
    conferirSenhas();

    if (typeof formulario.reportValidity === 'function' && !formulario.reportValidity()) {
      return;
    }

    var resultado = window.HandChord.cadastrar({
      nome: campos.nome.value,
      usuario: campos.usuario.value,
      email: campos.email.value,
      senha: campos.senha.value
    });

    if (resultado.ok) {
      window.location.href = 'login.html?cadastro=ok';
    } else if (resultado.erro === 'usuario') {
      mostrarErro('Este nome de usuário já está em uso. Escolha outro.', campos.usuario);
    } else if (resultado.erro === 'email') {
      mostrarErro('Este e-mail já está cadastrado. Use outro ou entre na sua conta.', campos.email);
    } else {
      mostrarErro('Não foi possível salvar o cadastro neste navegador. Verifique se o armazenamento está liberado.');
    }
  });
})();
