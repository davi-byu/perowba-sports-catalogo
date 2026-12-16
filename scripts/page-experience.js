(() => {
  "use strict";

  const chavePosicao = `perowba-scroll:${location.pathname}${location.search}${location.hash}`;
  const navegacao = performance.getEntriesByType?.("navigation")?.[0];
  const foiAtualizacao = navegacao?.type === "reload";
  let restauracaoCancelada = false;
  let quadroPendente = false;

  try {
    if ("scrollRestoration" in history) {
      history.scrollRestoration = "manual";
    }
  } catch (_) {}

  function salvarPosicao() {
    try {
      sessionStorage.setItem(chavePosicao, String(window.scrollY || 0));
    } catch (_) {}
  }

  function salvarDuranteRolagem() {
    if (quadroPendente) return;
    quadroPendente = true;
    requestAnimationFrame(() => {
      quadroPendente = false;
      salvarPosicao();
    });
  }

  window.addEventListener("scroll", salvarDuranteRolagem, { passive: true });
  window.addEventListener("pagehide", salvarPosicao);
  window.addEventListener("beforeunload", salvarPosicao);

  function cancelarRestauracaoPeloUsuario() {
    restauracaoCancelada = true;
  }

  ["wheel", "touchstart", "pointerdown", "keydown"].forEach(tipo => {
    window.addEventListener(tipo, cancelarRestauracaoPeloUsuario, {
      passive: true,
      once: true
    });
  });

  function restaurarPosicao() {
    if (!foiAtualizacao || restauracaoCancelada) return;

    let posicao = 0;
    try {
      posicao = Number(sessionStorage.getItem(chavePosicao) || 0);
    } catch (_) {}

    if (!Number.isFinite(posicao) || posicao <= 0) return;

    // Repete a restauração enquanto o conteúdo dinâmico termina de ocupar espaço.
    // Se o visitante começar a interagir, a restauração é interrompida.
    [0, 80, 220, 450, 800, 1200].forEach(atraso => {
      window.setTimeout(() => {
        if (restauracaoCancelada) return;
        const limite = Math.max(
          0,
          document.documentElement.scrollHeight - window.innerHeight
        );
        window.scrollTo(0, Math.min(posicao, limite));
      }, atraso);
    });
  }

  window.addEventListener("pageshow", restaurarPosicao);
  window.addEventListener("load", restaurarPosicao, { once: true });

  function esconderCarregamento() {
    const tela = document.getElementById("perowba-loading-screen");
    if (!tela || tela.classList.contains("is-hidden")) return;
    tela.classList.add("is-hidden");
    window.setTimeout(() => tela.remove(), 350);
  }

  window.addEventListener("load", () => {
    window.setTimeout(esconderCarregamento, 180);
  }, { once: true });

  // Evita que a tela de carregamento fique presa se algum recurso externo demorar.
  window.setTimeout(esconderCarregamento, 12000);
})();
