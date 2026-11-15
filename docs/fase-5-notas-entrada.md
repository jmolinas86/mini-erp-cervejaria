# Módulo de notas de entrada — Fase 5

## Objetivo

Fechar a rastreabilidade das entradas por NF-e e permitir o estorno seguro de uma nota confirmada sem apagar o lançamento original.

## Fluxo entregue

- histórico das notas em conferência, confirmadas e estornadas;
- consulta dos lotes, quantidades, custos e datas gerados pela confirmação;
- botão de estorno disponível somente para notas confirmadas;
- motivo obrigatório entre 10 e 500 caracteres;
- aviso de confirmação antes de alterar o saldo;
- criação de uma movimentação `ajuste_saida` para cada entrada original;
- vínculo explícito entre a linha da nota e sua movimentação de estorno;
- atualização da nota para o estado `revertida`, preservando usuário, data e motivo;
- recálculo do custo de referência pelo lançamento válido mais recente.

## Garantias

- a compra e o lote originais nunca são apagados;
- o estorno inteiro ocorre em uma única transação no PostgreSQL;
- se qualquer lote não tiver saldo suficiente, nenhuma linha é estornada;
- a nota e seus lotes são bloqueados durante a operação para evitar concorrência;
- cada linha pode possuir no máximo uma movimentação de estorno;
- chamadas repetidas não duplicam movimentações;
- somente usuários autenticados podem executar a função;
- itens ignorados durante a conferência continuam sem movimentação.

## Resultado

O módulo de notas de entrada passa a ter o ciclo completo: importar, conferir, confirmar, consultar e estornar com auditoria.
