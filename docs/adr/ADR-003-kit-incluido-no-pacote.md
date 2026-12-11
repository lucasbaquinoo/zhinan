# ADR-003: Kit incluído no pacote da CLI

- **Status:** aceita (aprovada pelo responsável em 2026-12-10, incluindo o desvio de SEC-031)
- **Data:** 2026-12-10
- **Decisores:** responsável pelo projeto
- **Ticket:** sem ticket; change `embutir-kit-na-cli`

## Contexto
O ADR-002 fixou a origem do kit no repositório oficial, na tag da versão da CLI.
Cada instalação precisa de rede e de acesso ao GitHub, e uma versão publicada no
npm depende de uma tag que pode faltar ou ser movida. A CLI ainda não tem
usuários.

## Opções consideradas
1. **Kit dentro do pacote npm, lido do disco** — Prós: sem rede, conteúdo preso
   a uma versão imutável, sem código de transporte. Contras: pacote maior;
   mudar o kit exige publicar.
2. **Gerar um módulo com o conteúdo na publicação** — Contras: exige etapa de
   build.
3. **Não fazer nada** — continuam a dependência do GitHub e das tags.

Para o `diff`, que buscava o original no commit instalado: guardar uma cópia no
projeto, comparar só quando as versões coincidirem ou buscar no GitHub apenas
nesse comando.

## Decisão
Opção 1. O `diff` usa a cópia do original, guardada em `.zhinan/base/` com o
hash como nome e conferida antes do uso. O lock passa ao `schema` 2, sem fonte,
referência e commit, e o formato anterior não é lido; com isso sai também a
migração dos docs de `docs/standards/`. O `git` continua
necessário para comparar arquivos e verificar o projeto.

A versão passa a `3.1.0`, apesar da mudança incompatível no lock e na saída
`--json`: desvio de ARQ-003, decidido pelo responsável porque não há usuários.

O README continua recomendando `npx zhinan@latest`, desvio de SEC-031
(aprovado): sem o sufixo o `npx` pode usar uma cópia antiga;
o lock registra a versão, o plano é exibido antes de aplicar e `@X.Y.Z` está
documentado.

## Consequências
- Positivas: instalação sem rede; a tag git deixa de ser pré-requisito; sai o
  código de acesso remoto e de SSH.
- Negativas / dívidas assumidas: o lock não registra mais o commit; instalações
  da 3.0.0 precisam ser refeitas.
- Riscos e como mitigá-los: arquivo do kit fora do pacote (teste do conteúdo
  publicado); link simbólico ou arquivo enorme no pacote (recusados na
  leitura); cópia adulterada (conferida pelo hash).

## Regras relacionadas
ARQ-001, ARQ-003 (desvio na versão), ARQ-008, SEC-010, SEC-014, SEC-031 (desvio
na documentação), COD-024.

## Revisão
Reavaliar se surgir demanda por fork ou kit privado, ou se publicar a CLI a cada
mudança do kit se tornar um obstáculo.
