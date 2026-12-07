# DM Comex · Gestão de importação

Aplicação web para cadastrar **negociações de importação**, com **N itens por negociação**, despesas de nacionalização editáveis e cálculo do **custo total de aquisição** com comissão DM Comex.

- **NCM por item**: cada item escolhe um NCM e herda **II e IPI** do catálogo. **PIS, COFINS e ICMS** vêm do padrão da negociação e podem ser sobrescritos pelo NCM ou personalizados por item.
- Site estático (HTML + CSS + JavaScript), sem build e sem dependências de CDN no navegador.
- Roda em **modo local** (fallback com localStorage) ou em **modo nuvem** com Supabase (login e negociações compartilhadas).
- Visual baseado no padrão UBBPay, adaptado para a DM Comex.

## Publicação

GitHub Pages, branch `main`, raiz do repositório:

**https://frankduque.github.io/dm-comex/**

## Estrutura

```
index.html                 → shell da aplicação
styles.css                 → identidade visual e responsivo
app.js                     → rotas, telas, CRUD, autosave e Supabase
config.js                  → URL + anon key do Supabase (públicas)
js/calc.js                 → motor de cálculo (sem DOM)
js/supabase.js             → SDK vendorizado
fonts/                     → Plus Jakarta Sans + licença OFL
supabase/schema.sql        → tabelas (negociações, NCM, clientes), RLS e keep_alive
.github/workflows/keep-alive.yml
```

## Rodar localmente

```bash
python -m http.server 8080
# abra http://localhost:8080
```

Também funciona abrindo o `index.html` direto, mas servir por HTTP evita restrições de origem do navegador.

## Ativar a nuvem (Supabase)

1. Crie uma conta em [supabase.com](https://supabase.com) e um projeto novo (plano **Free**, região **São Paulo**).
2. No **SQL Editor**, cole e execute todo o conteúdo de `supabase/schema.sql`. Se o projeto já existia antes do NCM, rode novamente: o schema é idempotente e cria/atualiza `ncms`, `clients` e as colunas de vínculo da negociação.
3. Importe o catálogo oficial: execute `supabase/ncms-catalogo.sql` ou, se o editor travar, as partes `ncms-catalogo-parte1..4.sql` em ordem. Isso carrega os 10.515 NCMs com II/IPI da TEC/TIPI; PIS/COFINS/ICMS ficam nulos (usam o padrão da negociação).
4. Em **Authentication → Users**, crie uma conta (e-mail + senha) para cada pessoa da equipe. Não é preciso configurar SMTP.
5. Em **Project Settings → API**, copie **Project URL** e **anon public key**.
6. Preencha `config.js`:

```js
window.DM_CONFIG = {
  SUPABASE_URL: 'https://SEU-PROJETO.supabase.co',
  SUPABASE_ANON_KEY: 'eyJ...'
};
```

7. Publique. A tela de login aparece automaticamente quando as duas chaves estão preenchidas.

> A chave `anon` é pública por design. A proteção vem das políticas **RLS** do `schema.sql`: só usuários autenticados leem/escrevem, e a chave anônima só executa a função `keep_alive()`. **Nunca** use a chave `service_role` no front-end.

### Manter o projeto free acordado

O plano free pausa projetos após ~1 semana sem atividade. O workflow `.github/workflows/keep-alive.yml` consulta a função `keep_alive()` a cada 3 dias. Para ativá-lo, cadastre em **Settings → Secrets and variables → Actions**:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`

Observação: o GitHub desativa workflows agendados após 60 dias sem commits no repositório. Se isso acontecer, reative o workflow ou aponte um monitor gratuito (UptimeRobot, cron-job.org) para `SEU-PROJETO.supabase.co/rest/v1/rpc/keep_alive`.

## Uso

- **Menu lateral**: Clientes, Negociações e NCMs e tributos. Relatórios está marcado como “em breve”.
- **Negociações**: lista em tabela, com filtros por **cliente**, **NCM** e **status**. A tabela mostra cliente, status, itens, custo total e data de atualização.
- **Nova negociação**: título, **cliente do cadastro**, referência/PI e data. Parâmetros, despesas padrão e o cadastro de NCM já vêm prontos.
- **Catálogo de NCM**: tela separada (`#/ncms`) com os **10.515 NCMs de 8 dígitos** importados da TEC/TIPI, busca por código ou descrição, paginação e edição. O NCM guarda II/IPI e pode sobrescrever PIS/COFINS/ICMS; em branco, usa o padrão da negociação.
- **Cadastro de clientes**: tela separada (`#/clientes`) com nome, documento, contato, e-mail, telefone e observações. A negociação usa esse cadastro e pode ser filtrada por cliente.
- **Itens avulsos**: cada item da proposta é independente e editável (código, descrição, **NCM**, quantidade, FOB, CBM, peso e **foto**). O seletor de NCM busca no catálogo por **código ou descrição**. O item pode **personalizar II, IPI, PIS, COFINS e ICMS**; o que ficar em branco herda do NCM ou do padrão da negociação.
- **Cubagem**: escolha o **tipo de contêiner** (20' · 33 m³, 40' · 67,7 m³, 40' HC · 76 m³ ou 45' HC · 86 m³) ou **Personalizado**. O painel **Cubagem total da carga** soma os itens e compara com a capacidade (contêineres × cubagem por contêiner), mostrando a ocupação e alertando quando a carga excede. Para carga embalada, o aproveitamento real costuma ser 85–90% do volume interno.
- **Despesas**: o **frete internacional** vem do parâmetro de carga e aparece como linha calculada. Pode ser cobrado por **contêiner completo** ou **proporcional à cubagem** (contêiner compartilhado). As demais despesas são editáveis. O rateio pode ser por FOB, CBM, PESO ou QTD, com troca em massa e restauração dos rateios padrão. Siscomex é uma linha fixa, mas com valor editável.
- **Margem de repasse**: em Parâmetros, com **0%** para importação direta no CNPJ do cliente e acima de 0% para quando a DM importa e revende. A margem é aplicada sobre o preço de venda: `venda = custo ÷ (1 − margem ÷ 100)`.
- **Proposta**: custo unitário e total por item, com o resumo de mercadoria/despesas, tributos e comissão. Quando há margem, a proposta também mostra o valor de venda. Os créditos tributários (IPI, PIS, COFINS e ICMS) aparecem **apenas como informação** — não são abatidos do custo.
- **Custo de aquisição por produto**: tabela em seções — valor aduaneiro, demais despesas, impostos e comissão — com cada linha em **R$ e US$** (R$ em cima, US$ embaixo) e subtotais para conferência.
- **Autosave**: cada alteração é salva automaticamente; o estado aparece no topo do editor.
- **Exportar/Importar JSON**: backup e migração entre navegadores/contas.
- **Imprimir / PDF**: **Analítico** traz produtos + memória de cálculo completa; **Resumido** traz produtos + apenas os totalizadores por seção; **Síntese** é a proposta comercial, com fotos, preço de venda, subtítulo, condições comerciais e valor total. A4 com margens de 20 mm.

## Modelo de cálculo

O motor em `js/calc.js` calcula o custo de aquisição da importação:

- FOB × câmbio, rateio das despesas por FOB/CBM/PESO/QTD e seguro rateado por FOB;
- valor aduaneiro = FOB + frete + seguro; **II e IPI vêm do NCM selecionado**; **PIS, COFINS e ICMS** vêm do padrão da negociação, com override opcional do NCM e prioridade final do item personalizado;
- precedência por tributo: **item → NCM → parâmetro da negociação**;
- comissão DM Comex = maior valor entre o percentual sobre o custo de aquisição (sem ela) e o mínimo;
- custo total de aquisição = mercadoria e despesas + tributos + comissão (quando incluída);
- créditos tributários são informativos e não reduzem o custo — o aproveitamento depende do regime do importador.

O frete é um **parâmetro por contêiner** em Câmbio e carga. No modo **contêiner completo**, `frete total = frete por contêiner × contêineres × câmbio`. No modo **proporcional à cubagem** (contêiner compartilhado), `frete total = frete por contêiner × (CBM total ÷ cubagem do contêiner) × câmbio`, limitado ao número de contêineres informado. Na tabela de despesas ele aparece como linha calculada (não editável), e qualquer mudança em contêineres, frete, cubagem ou câmbio recalcula despesas, tributos, comissão e custo total. Os parâmetros **Contêineres** e **Cubagem por contêiner** também definem a capacidade do painel de cubagem e o alerta de volume.

### Validar o cálculo

O caso da planilha 301126, reduzido a 1 produto (392 vasos a US$ 31,20), está em `tests/planilha-301126.case.json`. Para comparar o motor com a planilha linha por linha:

```bash
node tests/validate-planilha.js
node tests/validate-ncm.js
```

### Modo local

O modo local (localStorage) existe apenas como **fallback** quando `config.js` está sem as chaves do Supabase. O atalho `?local=1` foi **descontinuado**.

## Dados

Cada negociação é uma linha da tabela `negotiations`, com os parâmetros, itens e despesas em um campo `payload` (JSONB). A lista usa apenas colunas leves (`titulo`, `cliente`, `status`, `itens_count`, `total_venda`, `updated_at`).

O cadastro de NCM fica na tabela `ncms` (`codigo`, `descricao`, `descricao_completa`, `ii`, `ipi`, `pis`, `cofins`, `icms`, `fonte`, `busca`), compartilhado entre a equipe. Os 10.515 NCMs de 8 dígitos são importados da TEC/TIPI; `pis`, `cofins` e `icms` ficam nulos por padrão e herdam os parâmetros da negociação. Cada item guarda o `ncm` escolhido, a descrição, a foto (data URL redimensionada), possíveis overrides de tributos e os demais dados no `payload`.

O cadastro de `clients` alimenta a proposta e o filtro por cliente. A negociação guarda `cliente_id` e `ncm_codigos` (para o filtro por NCM) além do snapshot dos itens no `payload`.
