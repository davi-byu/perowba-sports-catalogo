# Configuração de segurança — Perowba Sports

## O que esta configuração faz
- Mantém a leitura pública dos produtos da empresa `perowba-sports` para o catálogo.
- Restringe cadastro e alterações administrativas ao UID administrador já usado pelo painel.
- Em produtos sincronizados pelo Perowba Gestão (`origemGestao`), o painel grava nome comercial, marca exibida, categoria, fotos, descrição, condição e destaque somente em `catalogoPersonalizacoes`.
- Produtos vinculados podem ser removidos do catálogo por exclusão lógica (`publicado: false`), sem apagar o cadastro oficial, preço, SKU, variações ou estoque do Gestão.
- Bloqueia caminhos não declarados.

## Antes de publicar
1. Faça backup/exportação dos produtos e das regras atuais.
2. Confirme que o UID administrador no Firebase Authentication é o mesmo usado pelo painel.
3. Teste primeiro em projeto de homologação, se disponível.
4. Publique somente as regras do Firestore deste projeto; não use este `firebase.json` para publicar Hosting.

## Publicação isolada das regras
Com o Firebase CLI instalado e o projeto `perowba-sports` selecionado:

```bash
firebase use perowba-sports
firebase deploy --only firestore:rules
```

Não publique antes de validar cadastro, edição de fotos/descrição e exclusão de produto não vinculado.

## Integração com o Gestão
O backend do Gestão usa Admin SDK para escrever no Firestore do Sports. Essas escritas não dependem das regras do cliente. A credencial do projeto Sports deve ser armazenada como Secret Manager secret no projeto do Gestão; nunca coloque chave JSON no site ou no repositório.

## Personalizações independentes do catálogo (atualização)

Os produtos sincronizados pelo Perowba Gestão continuam em `empresas/perowba-sports/produtos`. O Perowba Sports agora grava somente os campos de apresentação na coleção separada:

`empresas/perowba-sports/catalogoPersonalizacoes/{productId}`

Essa coleção guarda nome comercial, marca exibida, categoria, descrição, condição, fotos, destaque e o estado `publicado`. O documento do produto oficial não é alterado pelo painel ao editar esses campos.

- **Editar produto vinculado:** atualiza somente `catalogoPersonalizacoes/{productId}`.
- **Remover do catálogo:** define `publicado: false`; não apaga o produto, o estoque nem as imagens do cadastro oficial.
- **Publicar novamente:** define `publicado: true`.
- **Preço, SKU, cor, tamanhos e estoque:** permanecem somente leitura no painel para produtos vinculados ao Gestão.
- **Produtos não vinculados:** continuam com o fluxo de cadastro/edição/exclusão próprio do Sports.

### Publicar as novas regras

Antes de testar a nova versão contra o Firebase, publique as regras atualizadas no projeto `perowba-sports`, após conferir o UID administrador e comparar com as regras atualmente publicadas:

```bash
firebase deploy --project perowba-sports --only firestore:rules
```

A coleção `catalogoPersonalizacoes` permite leitura pública para montar o catálogo e escrita somente pelo UID administrador configurado nas regras. Não publique regras sem confirmar que o UID corresponde à conta administrativa correta.

**Importante:** a nova versão não altera o projeto `perowba-finance`, suas Cloud Functions ou as regras do Perowba Gestão. A separação depende de manter a sincronização do Gestão escrevendo apenas no documento oficial em `produtos`, sem apagar a subcoleção `catalogoPersonalizacoes`.


## Caminho correto para publicar as regras deste ZIP

A pasta `firebase.json` está na raiz interna `perowba-sports-catalogo`. Se o ZIP for extraído criando uma pasta externa com o mesmo nome, entre na pasta interna antes de publicar:

```powershell
cd C:\Users\GAMES\Downloads\perowba-sports-catalogo\perowba-sports-catalogo
Test-Path .\firebase.json
firebase deploy --project perowba-sports --only firestore:rules
```

O comando `Test-Path` deve retornar `True`. Se retornar `False`, ainda não está na pasta que contém `firebase.json`.

A publicação acima altera somente as regras do Firestore do projeto `perowba-sports`. Não publica Hosting, não altera `perowba-finance` e não altera os dados do Perowba Gestão.


## Estatísticas de visitantes e popularidade do catálogo

As métricas usam Firebase Authentication anônimo. No Console do Firebase do projeto `perowba-sports`:

1. Acesse **Authentication > Sign-in method**.
2. Ative **Anonymous (Anônimo)** e salve.
3. Publique as regras atualizadas de `firebase/firestore.rules` no Firestore.
4. Publique novamente o site.

O catálogo registra uma visualização ao abrir a página de um produto (uma vez por produto por aba/sessão). A ordenação padrão prioriza os produtos mais visualizados; empates recebem uma ordem rotativa diária. O painel mostra visitantes únicos por UID anônimo no dia, presença recente (janela de 2 minutos) e os cinco produtos mais visualizados.

Observação: visitantes únicos representam navegadores/dispositivos com sessão anônima persistente, não pessoas identificadas. A presença online é uma estimativa baseada em atividade recente; pode levar até 2 minutos para um visitante desconectado deixar de aparecer.
