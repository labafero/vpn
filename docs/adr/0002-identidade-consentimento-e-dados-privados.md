# ADR-0002: Identidade central e dados privados

- **Estado:** Aceita
- **Data:** 2026-10-28
- **Referência técnica corrente:** [fundação](../architecture/foundation.md)

## Contexto

News, Monitor e Sentry precisam compartilhar identidade sem compartilhar
credenciais de provedores ou tornar o banco privado acessível ao navegador.
Vínculo Twitch, monitoramento de live e processamento de clips têm finalidades
e permissões diferentes.

## Decisão

- A autenticação VPN central fornece a sessão entre os apps; APIs privadas
  validam a sessão no servidor.
- O dono pode emitir uma chave OBS de leitura para seu canal. Ela autoriza
  somente o feed dos overlays e permanece válida até substituição, revogação
  ou reconexão do canal. O Sentry verifica a chave pelo hash e mantém uma cópia
  cifrada no schema privado para reexibição ao dono autenticado no Monitor.
- Nunca usar `user_metadata` para promover ou autorizar usuários.
- Consentimentos são versionados e separados por finalidade. Revogação bloqueia
  imediatamente operações posteriores e cancela trabalho pendente aplicável.
- A captura local pelo agente Windows é iniciada pelo dono após confirmação
  explícita no próprio agente. Áudio e transcrição ficam na máquina; envio de
  detecção ao Sentry revalida consentimento de clips, conexão e escopo Twitch.
  O Sentry persiste somente frase/versionamento, timestamp aproximado e metadados
  do clip Twitch.
- Para clips, autorização manual, captura futura e consulta histórica são escopos
  separados. `clip-scheduled-v2` autoriza captura a partir do consentimento;
  `clip-history-v1` autoriza consultar da criação do canal Twitch até o horário
  do opt-in. Revogar o histórico mantém a captura futura ativa e impede consultas
  anteriores ao horário da revogação.
- OAuth usa escopos mínimos por capacidade. Tokens são cifrados e usados somente
  no Sentry; segredos não chegam ao browser nem a contratos públicos.
- Dados de monitoramento, consentimentos, credenciais e filas ficam em schema
  privado. O papel `vpn_sentry` recebe somente as permissões necessárias; RLS,
  grants e validações de dono são testados em conjunto.
- Guardar somente metadados necessários ao produto. Mídia e transcrições completas
  são temporárias até existir uma decisão de retenção específica.

## Consequências

Mudanças de auth, consentimento, RLS, grants, schemas ou retenção devem atualizar
`docs/architecture/foundation.md` e este ADR quando alterarem a decisão. Detalhes
operacionais e SQL continuam na fundação, migrations e registros de validação.
