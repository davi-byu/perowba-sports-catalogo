
import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-app.js";

import {
  getFirestore,
  collection,
  doc,
  getDocs,
  getDoc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  serverTimestamp,
  runTransaction
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";

// Auth e Storage passam a ser carregados sob demanda (import dinâmico),
// para as páginas públicas (catálogo, produto, carrinho) não baixarem
// SDKs que não utilizam — reduz o tempo de bloqueio da página.
let moduloAuth = null;
let auth = null;
let carregamentoAuth = null;
let sessaoAnonimaPromise = null;

async function carregarAuth() {
  if (moduloAuth) return moduloAuth;
  if (!carregamentoAuth) {
    carregamentoAuth = import(
      "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js"
    ).then(modulo => {
      moduloAuth = modulo;
      auth = modulo.getAuth(app);
      return moduloAuth;
    }).finally(() => {
      carregamentoAuth = null;
    });
  }
  return carregamentoAuth;
}

let moduloStorage = null;
let storage = null;

async function carregarStorage() {
  if (!moduloStorage) {
    moduloStorage = await import(
      "https://www.gstatic.com/firebasejs/12.0.0/firebase-storage.js"
    );
    storage = moduloStorage.getStorage(app);
  }

  return moduloStorage;
}

const firebaseConfig = window.FIREBASE_CONFIG;

if (!firebaseConfig) {
  throw new Error(
    "Configuração do Firebase não encontrada. Verifique scripts/firebase-config.js."
  );
}

const app = getApps().length
  ? getApp()
  : initializeApp(firebaseConfig);

export const db = getFirestore(app);

function validarEmpresa(empresaId) {
  if (!empresaId || typeof empresaId !== "string") {
    throw new Error("Identificador da empresa inválido.");
  }

  return empresaId;
}

function validarProduto(produto) {
  if (!produto || typeof produto !== "object") {
    throw new Error("Dados do produto inválidos.");
  }

  if (!String(produto.nome || "").trim()) {
    throw new Error("Informe o nome do produto.");
  }

  if (!Number.isFinite(Number(produto.preco)) || Number(produto.preco) < 0) {
    throw new Error("Informe um preço válido.");
  }
}

function produtosRef(empresaId) {
  return collection(
    db,
    "empresas",
    validarEmpresa(empresaId),
    "produtos"
  );
}

function personalizacoesCatalogoRef(empresaId) {
  return collection(
    db,
    "empresas",
    validarEmpresa(empresaId),
    "catalogoPersonalizacoes"
  );
}

function pedidosRef(empresaId) {
  return collection(
    db,
    "empresas",
    validarEmpresa(empresaId),
    "pedidos"
  );
}

export async function listarProdutos(empresaId, opcoes = {}) {
  const [snapshot, personalizacoesSnapshot] = await Promise.all([
    getDocs(produtosRef(empresaId)),
    getDocs(personalizacoesCatalogoRef(empresaId))
  ]);

  const personalizacoes = new Map(
    personalizacoesSnapshot.docs.map(item => [item.id, item.data()])
  );

  const produtos = snapshot.docs.map(item => {
    const dados = item.data();
    const personalizacao = personalizacoes.get(item.id) || null;
    const vinculadoGestao = Boolean(
      dados.origemGestao?.companyId && dados.origemGestao?.productId
    );

    // A personalização vive em uma coleção separada. Assim, o gatilho de
    // sincronização do Gestão não sobrescreve nomes, fotos ou publicação.
    return {
      id: item.id,
      ...dados,
      ...(personalizacao ? {
        ...personalizacao,
        id: item.id,
        _dadosOficiais: dados,
        _vinculadoGestao: vinculadoGestao,
        _catalogoPublicado: personalizacao.publicado !== false
      } : {
        _dadosOficiais: dados,
        _vinculadoGestao: vinculadoGestao,
        _catalogoPublicado: true
      })
    };
  });

  return opcoes.incluirNaoPublicados
    ? produtos
    : produtos.filter(produto =>
        produto._catalogoPublicado !== false && produto.ativo !== false
      );
}

export async function buscarProduto(empresaId, produtoId) {
  const referencia = doc(produtosRef(empresaId), produtoId);
  const referenciaPersonalizacao = doc(
    personalizacoesCatalogoRef(empresaId),
    produtoId
  );
  const [snapshot, personalizacaoSnapshot] = await Promise.all([
    getDoc(referencia),
    getDoc(referenciaPersonalizacao)
  ]);

  if (!snapshot.exists()) {
    return null;
  }

  const dados = snapshot.data();
  const personalizacao = personalizacaoSnapshot.exists()
    ? personalizacaoSnapshot.data()
    : null;
  const vinculadoGestao = Boolean(
    dados.origemGestao?.companyId && dados.origemGestao?.productId
  );

  return {
    id: snapshot.id,
    ...dados,
    ...(personalizacao || {}),
    id: snapshot.id,
    _dadosOficiais: dados,
    _vinculadoGestao: vinculadoGestao,
    _catalogoPublicado: personalizacao?.publicado !== false
  };
}

export async function salvarProduto(
  empresaId,
  produto,
  produtoId = null
) {
  let dadosAtuais = null;
  let vinculadoGestao = false;

  if (produtoId) {
    const referencia = doc(produtosRef(empresaId), produtoId);
    const atual = await getDoc(referencia);

    if (!atual.exists()) {
      throw new Error("O produto não foi encontrado no cadastro do catálogo.");
    }

    dadosAtuais = atual.data();
    vinculadoGestao = Boolean(
      dadosAtuais.origemGestao?.companyId && dadosAtuais.origemGestao?.productId
    );
  }

  // Para produtos do Gestão, o painel altera somente dados editoriais.
  // Não exigimos preço, SKU, cor ou variações, pois esses campos pertencem
  // ao cadastro oficial e não devem ser reenviados pelo Perowba Sports.
  if (vinculadoGestao) {
    if (!produto || !String(produto.nome || "").trim()) {
      throw new Error("Informe o nome do produto.");
    }
  } else {
    validarProduto(produto);
  }

  if (produtoId && vinculadoGestao) {
      // Somente campos de apresentação são gravados fora do documento oficial.
      // SKU, preço, variações, cor, estoque e vínculo nunca são enviados daqui.
      const referenciaPersonalizacao = doc(
        personalizacoesCatalogoRef(empresaId),
        produtoId
      );
      const personalizacaoAtual = await getDoc(referenciaPersonalizacao);
      const publicado = personalizacaoAtual.exists()
        ? personalizacaoAtual.data().publicado !== false
        : true;

      const personalizacao = {
        nome: String(produto.nome || "").trim(),
        marca: String(produto.marca || "").trim(),
        categoria: String(produto.categoria || "").trim(),
        descricao: String(produto.descricao || "").trim(),
        condicao: String(produto.condicao || "novo"),
        destaque: Boolean(produto.destaque),
        imagem: String(produto.imagem || ""),
        imagemCaminho: produto.imagemCaminho || null,
        imagens: Array.isArray(produto.imagens) ? produto.imagens : [],
        publicado,
        atualizadoEm: serverTimestamp()
      };

      await setDoc(referenciaPersonalizacao, personalizacao, { merge: true });
      return produtoId;
  }

  const dados = {
    ...produto,
    nome: String(produto.nome).trim(),
    preco: Number(produto.preco),
    ativo: produto.ativo !== false,
    atualizadoEm: serverTimestamp()
  };

  delete dados.id;
  delete dados._dadosOficiais;
  delete dados._vinculadoGestao;
  delete dados._catalogoPublicado;

  if (produtoId) {
    const referencia = doc(produtosRef(empresaId), produtoId);
    await setDoc(referencia, dados, { merge: true });
    return produtoId;
  }

  const novoProduto = await addDoc(produtosRef(empresaId), {
    ...dados,
    criadoEm: serverTimestamp()
  });

  return novoProduto.id;
}

export async function excluirProduto(empresaId, produtoId) {
  const referencia = doc(produtosRef(empresaId), produtoId);
  const atual = await getDoc(referencia);

  if (!atual.exists()) {
    throw new Error("O produto não foi encontrado.");
  }

  const dados = atual.data();
  const vinculadoGestao = Boolean(
    dados.origemGestao?.companyId && dados.origemGestao?.productId
  );

  if (vinculadoGestao) {
    // Remoção lógica: o produto e seu estoque oficial permanecem intactos.
    await setDoc(doc(personalizacoesCatalogoRef(empresaId), produtoId), {
      publicado: false,
      removidoDoCatalogoEm: serverTimestamp(),
      atualizadoEm: serverTimestamp()
    }, { merge: true });
    return { removidoDoCatalogo: true };
  }

  await deleteDoc(referencia);
  return { removidoDoCatalogo: false };
}

export async function publicarProduto(empresaId, produtoId) {
  const referenciaProduto = doc(produtosRef(empresaId), produtoId);
  const produtoSnapshot = await getDoc(referenciaProduto);

  if (!produtoSnapshot.exists()) {
    throw new Error("O produto não foi encontrado.");
  }

  const dados = produtoSnapshot.data();
  if (!dados.origemGestao?.companyId || !dados.origemGestao?.productId) {
    throw new Error("A republicação por esta opção é destinada a produtos vinculados ao Perowba Gestão.");
  }

  await setDoc(doc(personalizacoesCatalogoRef(empresaId), produtoId), {
    publicado: true,
    atualizadoEm: serverTimestamp()
  }, { merge: true });
}

// Converte imagens JPG/PNG para WebP no navegador antes do envio,
// reduzindo o tamanho dos arquivos e acelerando o carregamento do site.
const FORMATOS_CONVERTER_WEBP = ["image/jpeg", "image/png"];
const QUALIDADE_WEBP = 0.82;

async function converterParaWebp(arquivo) {
  if (
    !FORMATOS_CONVERTER_WEBP.includes(arquivo.type) ||
    typeof createImageBitmap !== "function"
  ) {
    return arquivo;
  }

  try {
    const bitmap = await createImageBitmap(arquivo, {
      imageOrientation: "from-image"
    });

    let convertido = null;

    if (typeof OffscreenCanvas === "function") {
      const tela = new OffscreenCanvas(bitmap.width, bitmap.height);
      tela.getContext("2d").drawImage(bitmap, 0, 0);
      bitmap.close();
      convertido = await tela.convertToBlob({
        type: "image/webp",
        quality: QUALIDADE_WEBP
      });
    } else if (typeof document !== "undefined") {
      const tela = document.createElement("canvas");
      tela.width = bitmap.width;
      tela.height = bitmap.height;
      tela.getContext("2d").drawImage(bitmap, 0, 0);
      bitmap.close();
      convertido = await new Promise(resolucao =>
        tela.toBlob(resolucao, "image/webp", QUALIDADE_WEBP)
      );
    } else {
      bitmap.close();
      return arquivo;
    }

    if (!convertido || convertido.size <= 0) {
      return arquivo;
    }

    const nomeWebp = arquivo.name.replace(/\.[^.]+$/, "") + ".webp";

    return new File([convertido], nomeWebp, { type: "image/webp" });
  } catch (erro) {
    console.warn(
      "Não foi possível converter para WebP; enviando o arquivo original.",
      erro
    );
    return arquivo;
  }
}

export async function enviarImagemProduto(
  arquivo,
  empresaId = "perowba-sports"
) {
  if (!(arquivo instanceof File)) {
    throw new Error("Arquivo de imagem inválido.");
  }

  if (!arquivo.type.startsWith("image/")) {
    throw new Error("Selecione um arquivo de imagem.");
  }

  if (arquivo.size >= 5 * 1024 * 1024) {
    throw new Error("Cada imagem deve ter menos de 5 MB.");
  }

  const arquivoFinal = await converterParaWebp(arquivo);

  const nomeSeguro = arquivoFinal.name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]/g, "-");

  const caminho =
    `produtos/${validarEmpresa(empresaId)}/` +
    `${Date.now()}-${crypto.randomUUID()}-${nomeSeguro}`;

  const { ref, uploadBytes, getDownloadURL } = await carregarStorage();

  const referencia = ref(storage, caminho);

  await uploadBytes(referencia, arquivoFinal, {
    contentType: arquivoFinal.type
  });

  const url = await getDownloadURL(referencia);

  return {
    url,
    caminho
  };
}

export async function excluirImagemProduto(caminho) {
  if (!caminho || typeof caminho !== "string") {
    return;
  }

  const { ref, deleteObject } = await carregarStorage();

  await deleteObject(ref(storage, caminho));
}

export async function atualizarEstoque(
  empresaId,
  produtoId,
  novoEstoque
) {
  const quantidade = Number(novoEstoque);

  if (!Number.isFinite(quantidade) || quantidade < 0) {
    throw new Error(
      "O estoque deve ser igual ou maior que zero."
    );
  }

  const referencia = doc(produtosRef(empresaId), produtoId);
  const atual = await getDoc(referencia);
  if (atual.exists()) {
    const dados = atual.data();
    if (dados.origemGestao?.companyId && dados.origemGestao?.productId) {
      throw new Error("O estoque deste produto é controlado pelo Perowba Gestão.");
    }
  }

  await updateDoc(referencia, {
    estoque: quantidade,
    atualizadoEm: serverTimestamp()
  });
}

export async function listarPedidos(empresaId) {
  const referencia = query(
    pedidosRef(empresaId),
    orderBy("criadoEm", "desc")
  );

  const snapshot = await getDocs(referencia);

  return snapshot.docs.map(item => ({
    id: item.id,
    ...item.data()
  }));
}

export async function registrarPedido(empresaId, pedido) {
  if (
    !pedido ||
    !Array.isArray(pedido.itens) ||
    pedido.itens.length === 0
  ) {
    throw new Error("O pedido precisa ter pelo menos um item.");
  }

  return addDoc(pedidosRef(empresaId), {
    ...pedido,
    status: "recebido",
    criadoEm: serverTimestamp()
  });
}

// -----------------------------------------------------------------------------
// Métricas públicas do catálogo (visitantes, presença e visualizações).
// Os visitantes usam autenticação anônima do Firebase; não precisam criar conta.
// -----------------------------------------------------------------------------
function estatisticasRef(empresaId, nomeColecao) {
  return collection(db, "empresas", validarEmpresa(empresaId), nomeColecao);
}

function dataLocalBrasil() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

async function obterUsuarioParaMetricas() {
  const modulo = await carregarAuth();
  if (auth.currentUser) return auth.currentUser;

  // Compartilha a mesma inicialização entre analytics.js e cliques rápidos
  // nos produtos, evitando tentativas simultâneas de login anônimo.
  if (!sessaoAnonimaPromise) {
    sessaoAnonimaPromise = modulo.signInAnonymously(auth)
      .then(resultado => resultado.user)
      .finally(() => { sessaoAnonimaPromise = null; });
  }

  const usuario = await sessaoAnonimaPromise;
  if (!usuario) {
    throw new Error("Não foi possível iniciar a sessão anônima de métricas.");
  }
  return usuario;
}

export async function registrarAcessoVisitante(empresaId) {
  const usuario = await obterUsuarioParaMetricas();
  const dia = dataLocalBrasil();
  const visitanteRef = doc(
    db,
    "empresas", validarEmpresa(empresaId),
    "estatisticasAcesso", dia,
    "visitantes", usuario.uid
  );
  await setDoc(visitanteRef, { visitadoEm: serverTimestamp() }, { merge: true });
  return usuario.uid;
}

export async function atualizarPresencaVisitante(empresaId) {
  const usuario = await obterUsuarioParaMetricas();
  const presencaRef = doc(
    db,
    "empresas", validarEmpresa(empresaId),
    "visitantesOnline", usuario.uid
  );
  await setDoc(presencaRef, { ultimaAtividade: serverTimestamp() }, { merge: true });
  return async () => {
    try {
      await deleteDoc(presencaRef);
    } catch (erro) {
      console.warn("Não foi possível encerrar a presença imediatamente:", erro);
    }
  };
}

export async function registrarVisualizacaoProduto(empresaId, produtoId) {
  if (!produtoId) return;
  const usuario = await obterUsuarioParaMetricas();
  const metricasRef = doc(
    db,
    "empresas", validarEmpresa(empresaId),
    "estatisticasProdutos", String(produtoId)
  );

  await runTransaction(db, async transacao => {
    const snapshot = await transacao.get(metricasRef);
    const visualizacoes = snapshot.exists()
      ? Number(snapshot.data().visualizacoes || 0)
      : 0;
    transacao.set(metricasRef, {
      visualizacoes: visualizacoes + 1,
      atualizadoEm: serverTimestamp()
    }, { merge: true });
  });
}

export async function listarMetricasProdutos(empresaId) {
  const snapshot = await getDocs(estatisticasRef(empresaId, "estatisticasProdutos"));
  return snapshot.docs.map(item => ({
    id: item.id,
    visualizacoes: Number(item.data().visualizacoes || 0)
  }));
}

export async function obterEstatisticasAcesso(empresaId) {
  const dia = dataLocalBrasil();
  const raiz = ["empresas", validarEmpresa(empresaId)];
  const visitantesHojeRef = collection(
    db, ...raiz, "estatisticasAcesso", dia, "visitantes"
  );
  const onlineRef = collection(db, ...raiz, "visitantesOnline");
  const metricasRef = collection(db, ...raiz, "estatisticasProdutos");

  const [visitantesSnapshot, onlineSnapshot, metricasSnapshot] = await Promise.all([
    getDocs(visitantesHojeRef),
    getDocs(onlineRef),
    getDocs(metricasRef)
  ]);

  const agora = Date.now();
  const limiteOnline = 2 * 60 * 1000;
  const online = onlineSnapshot.docs.filter(item => {
    const atividade = item.data().ultimaAtividade;
    return atividade && typeof atividade.toMillis === "function" &&
      agora - atividade.toMillis() <= limiteOnline;
  }).length;

  const produtosMaisVisitados = metricasSnapshot.docs
    .map(item => ({
      id: item.id,
      visualizacoes: Number(item.data().visualizacoes || 0)
    }))
    .sort((a, b) => b.visualizacoes - a.visualizacoes)
    .slice(0, 5);

  return {
    dia,
    visitantesHoje: visitantesSnapshot.size,
    online,
    produtosMaisVisitados
  };
}

export async function entrarAdmin(email, senha) {
  const { signInWithEmailAndPassword } = await carregarAuth();

  const resultado = await signInWithEmailAndPassword(
    auth,
    email,
    senha
  );

  return resultado.user;
}

export async function sairAdmin() {
  const { signOut } = await carregarAuth();

  await signOut(auth);
}

export async function observarAutenticacao(callback) {
  const { onAuthStateChanged } = await carregarAuth();

  return onAuthStateChanged(auth, callback);
}
