# VPN unificada — plano de execução

Uma redação central administra várias cidades por instalação. O portal substitui a home institucional. News e Monitor passam a ser painéis da mesma aplicação Nuxt. O Sentry continua separado. Uma futura marca terá fork, domínio, banco e credenciais próprios.

A indisponibilidade durante a transição é aceitável. Não haverá importação de dados históricos nem operação paralela obrigatória. O plano é temporário. Manter decisões nos PRDs e ADRs, registrar verificações nos PRs e remover este arquivo ao final.

## Entregas em ordem

Cada item pode ocupar mais de um PR. Registrar aqui a referência e marcar somente após verificar o resultado.

- [ ] **01 — Produto e arquitetura.** Atualizar [PRD](../../../PRD.md), [roadmap](../../../ROADMAP.md), PRDs dos módulos, design e decisão que sucede a ADR 0001. Inventariar páginas, endpoints, permissões, callbacks e overlays. Dar a cada item destino ou justificativa de remoção.
- [ ] **02 — Aplicação única.** Organizar portal, conta, redação, monitoramento e overlays no vpn-site. Usar Nuxt Layers onde houver separação real. Validar rotas sem colisões e manter workers e segredos no Sentry.
- [ ] **03 — Banco e identidade.** Testar em Supabase isolado a criação a partir de migrations e dados fictícios. Definir atribuição administrativa explícita ao proprietário, acesso por cidade, consentimento e retenção. Verificar login, logout, acesso negado pela API e isolamento entre duas cidades.
- [ ] **04 — Primeiro fluxo navegável.** Montar layout público e painel Nuxt UI compartilhado. Abrir /, entrar, alternar /monitor e /news e voltar pelo navegador sem recarregar o documento entre painéis. Testar celular, teclado e acesso direto por URL.
- [ ] **05 — Portal e redação.** Entregar manchetes, editorias, cidades, matérias, mídia e valores. Criar um rascunho, revisar e publicar. Verificar SEO e impedir leitura pública de rascunhos.
- [ ] **06 — Monitor.** Integrar Twitch, sessões, convites, alertas, gatilhos, clips e evidências. Exercitar clipe de 60 segundos, ausência de VOD, reprocessamento sem gatilhos e preservação de aprovações.
- [ ] **07 — OBS.** Atualizar endereços das fontes, plugin e agente. Testar cenas sem o painel, reconfiguração das fontes e captura local. Verificar se o usuário precisa renovar URLs.
- [ ] **08 — Equipes.** Disponibilizar gestão central e delegação regional. Testar proprietário, editor regional, repórter e cidadão com acessos distintos. Revogação deve impedir novos acessos à fonte privada.
- [ ] **09 — Pautas.** Permitir contribuição autorizada do Monitor, triagem, associação de múltiplas evidências e edição no News. Demonstrar que compartilhar com a redação não publica o clipe. Exigir revisão humana e testar retirada de acesso e retenção.
- [ ] **10 — Distribuição.** Centralizar marca, tema, domínio e configurações. Subir uma segunda instalação de teste isolada e verificar independência de dados e credenciais.
- [ ] **11 — Implantação e limpeza.** Executar a sequência abaixo. Atualizar CI e Vercel para Site e Sentry, retirar as aplicações antigas após validar os fluxos novos e revisar a necessidade do PR de deploy seletivo.

## Implantação com banco limpo

1. Repetir criação e testes em banco descartável. Verificar CI, contratos, permissões e bootstrap do proprietário antes de apagar dados hospedados.
2. Validar destino VPN_RP e prévia somente leitura segundo o [procedimento de reset](../../operations/reset-prototype-data.md). Conferir se continua sendo um protótipo de usuário único. A autorização de descarte dos dados do banco não se estende automaticamente à exclusão de objetos do Storage ou revogação de integrações externas.
3. Preparar a janela de manutenção. Resolver o escopo das operações externas antes de executar o script completo. Conferir backup protegido, pausa e retomada de jobs, seed e referências a arquivos. O script preserva schema, migrations, buckets e Vault. Testar e aplicar separadamente as mudanças de estrutura necessárias.
4. Recriar acesso do proprietário conforme [acesso editorial](../../operations/editorial-access.md), validar privilégios, reconectar provedores e configurar dados iniciais. Nunca promover automaticamente o primeiro visitante.
5. Verificar domínios, OAuth, cookies, overlays, jobs e percurso de contribuição até matéria publicada. Em falha, manter a manutenção, diagnosticar a etapa e recuperar pelo procedimento documentado. Reverter código sozinho não recupera dados apagados.

## Referências para implementação

[Nuxt Layers](https://nuxt.com/docs/4.x/getting-started/layers) · [Nuxt UI Dashboard](https://dashboard-template.nuxt.dev/) · [Fundação](../../architecture/foundation.md) · [Entrega](../../workflows/entrega.md)
