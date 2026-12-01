/* =====================================================
   HandChord — Preferências (tema e animações)

   Carregado SEM defer no <head> de todas as páginas, para
   o tema escolhido já estar aplicado antes da página
   aparecer (evita o "piscar" do tema escuro).

   Guarda em "handchord:preferencias" (JSON):
   { "tema": "escuro" | "claro",
     "movimento": "completo" | "reduzido" | "nenhum",
     "notificacoes": true | false,
     "idioma": "pt-BR" }

   Sem escolha salva: tema escuro e animações seguem a
   configuração do sistema (prefers-reduced-motion).

   Escrito em ES5 para funcionar em navegadores antigos.
   ===================================================== */
(function (global) {
  'use strict';

  var CHAVE = 'handchord:preferencias';
  var HC = global.HandChord = global.HandChord || {};

  var COR_DA_BARRA = { escuro: '#0B0D17', claro: '#F5F6FB' };

  function ler() {
    try {
      var texto = global.localStorage.getItem(CHAVE);
      var dados = texto ? JSON.parse(texto) : {};
      return (dados && typeof dados === 'object') ? dados : {};
    } catch (erro) {
      return {};
    }
  }

  function aplicar(prefs) {
    var raiz = document.documentElement;

    if (prefs.tema === 'claro' || prefs.tema === 'escuro') { raiz.setAttribute('data-tema', prefs.tema); }
    else { raiz.removeAttribute('data-tema'); }

    if (prefs.movimento === 'completo' || prefs.movimento === 'reduzido' || prefs.movimento === 'nenhum') {
      raiz.setAttribute('data-movimento', prefs.movimento);
    } else {
      raiz.removeAttribute('data-movimento');
    }

    // Cor da barra do navegador no celular acompanha o tema
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) { meta.setAttribute('content', COR_DA_BARRA[prefs.tema === 'claro' ? 'claro' : 'escuro']); }
  }

  function salvar(parcial) {
    var prefs = ler();
    for (var chave in parcial) {
      if (Object.prototype.hasOwnProperty.call(parcial, chave)) { prefs[chave] = parcial[chave]; }
    }
    try { global.localStorage.setItem(CHAVE, JSON.stringify(prefs)); } catch (erro) { /* armazenamento bloqueado */ }
    aplicar(prefs);
    return prefs;
  }

  HC.preferencias = { ler: ler, salvar: salvar, aplicar: aplicar };

  aplicar(ler());
})(window);
