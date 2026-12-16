(() => {
  "use strict";

  const CHAVE_FALLBACK = "perowba:android-back-fallback";
  const caminho = location.pathname.toLowerCase();
  const paginaInicial = /\/index\.html$/.test(caminho) || caminho.endsWith("/");

  let veioDePaginaInterna = false;
  try {
    veioDePaginaInterna = Boolean(
      document.referrer && new URL(document.referrer).origin === location.origin
    );
  } catch (_) {}

  let fallbackPendente = false;
  try {
    fallbackPendente = sessionStorage.getItem(CHAVE_FALLBACK) === "1";
    if (fallbackPendente) sessionStorage.removeItem(CHAVE_FALLBACK);
  } catch (_) {}

  // Se há histórico interno, deixa o Android/Chrome fazer o retorno nativo.
  // A proteção só é instalada quando a página foi aberta diretamente ou
  // quando esta é a página de destino de um retorno alternativo da loja.
  if (veioDePaginaInterna && !fallbackPendente) return;

  function instalarProtecao() {
    try {
      history.pushState({ perowbaBackGuard: true }, "", location.href);
    } catch (_) {
      return;
    }

    window.addEventListener("popstate", () => {
      if (paginaInicial) {
        // Na página inicial, o botão Voltar não deve fechar a loja.
        instalarProtecao();
        return;
      }

      try {
        sessionStorage.setItem(CHAVE_FALLBACK, "1");
      } catch (_) {}

      // Sem uma página anterior do próprio site, retorna à página inicial.
      // replace evita voltar imediatamente à página que acabou de ser deixada.
      location.replace("index.html");
    });
  }

  instalarProtecao();
})();
