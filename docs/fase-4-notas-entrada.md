# Módulo de notas de entrada — Fase 4

## Objetivo

Transformar uma NF-e totalmente conferida em entrada real de estoque, preservando rastreabilidade e evitando lançamentos parciais ou duplicados.

## Fluxo entregue

- código de lote obrigatório e validade opcional para cada linha que entrará no estoque;
- sugestão automática do lote no formato `NF-número-linha`, permitindo edição antes da confirmação;
- aviso final antes de movimentar o estoque;
- criação do lote com fornecedor, custo convertido e data da nota;
- movimentação do tipo `compra` vinculada à linha original da NF-e;
- atualização do custo de referência do item;
- alteração da nota para `confirmada`, com usuário e horário;
- visualização da confirmação e acesso direto ao estoque.

## Garantias

- a operação inteira ocorre dentro de uma única transação no PostgreSQL;
- qualquer erro reverte todos os lotes, movimentos e atualizações da nota;
- a nota é bloqueada durante a confirmação para impedir concorrência;
- cada linha da NF-e pode originar apenas uma movimentação;
- uma nova chamada para uma nota já confirmada não duplica o estoque;
- linhas explicitamente ignoradas não criam lote nem movimentação;
- somente usuários autenticados podem executar a função.

## Resultado

Após a confirmação, os lotes aparecem no estoque e a nota permanece disponível para consulta, sem permitir nova edição ou exclusão.
