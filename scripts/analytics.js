import { registrarAcessoVisitante, atualizarPresencaVisitante } from "./firebase-service.js";

const EMPRESA_ID = "perowba-sports";
let encerrarPresenca = null;
let intervaloPresenca = null;

async function iniciarMetricasDeVisita() {
  try {
    await registrarAcessoVisitante(EMPRESA_ID);
    encerrarPresenca = await atualizarPresencaVisitante(EMPRESA_ID);

    // Renova a presença a cada 45 segundos. O painel considera online
    // quem atualizou a presença nos últimos 2 minutos.
    intervaloPresenca = window.setInterval(async () => {
      try {
        encerrarPresenca = await atualizarPresencaVisitante(EMPRESA_ID);
      } catch (erro) {
        console.warn("Falha ao atualizar presença do visitante:", erro);
      }
    }, 45_000);
  } catch (erro) {
    // O site continua funcionando mesmo se a autenticação anônima ainda
    // não estiver habilitada no Firebase.
    console.warn("Métricas de visita indisponíveis:", erro);
  }
}

window.addEventListener("pagehide", () => {
  if (intervaloPresenca) window.clearInterval(intervaloPresenca);
  if (typeof encerrarPresenca === "function") encerrarPresenca();
});

iniciarMetricasDeVisita();
