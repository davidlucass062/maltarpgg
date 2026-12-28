# MALTA RP — INICIANTES RETORNO

Aplicação web para Netlify + Supabase. Interface inspirada nas referências enviadas: fundo escuro, tabela operacional, filtros e identidade Malta RP em vermelho/branco.

## 1. Pré-requisitos
- Conta Supabase
- Conta Netlify
- Node.js 20+

## 2. Banco de dados
1. Crie um projeto no Supabase.
2. Abra **SQL Editor → New query**.
3. Cole e execute `supabase/schema.sql`.
4. Em **Authentication → URL Configuration**, adicione:
   - `http://localhost:5173`
   - URL final do site Netlify (ex.: `https://seu-site.netlify.app`)
5. Em **Authentication → Providers**, habilite Google e Discord e configure as credenciais OAuth de cada provedor. Use a Callback URL mostrada pelo Supabase nos respectivos painéis OAuth.

## 3. Primeiro administrador
1. Configure `.env` com a URL e a chave `anon`/publishable do Supabase.
2. Rode `npm install` e `npm run dev`.
3. No Supabase, abra **Authentication → Users → Add user** e crie o usuário `davidviana0062@gmail.com`, definindo uma senha nova e segura diretamente no painel. Alternativamente, entre com Google/Discord usando esse mesmo e-mail, desde que o provedor retorne o e-mail verificado.
4. Se necessário, confirme o e-mail.
5. No Supabase SQL Editor, remova os comentários do bloco PROMOÇÃO DO ADMIN INICIAL no final de `supabase/schema.sql` e execute-o.
6. Execute também `supabase/admin_helpers.sql` no SQL Editor para habilitar a atribuição de cargos pelo painel.
7. Execute `supabase/migrations/20261216_limpar_entraram_hoje.sql` para habilitar o botão **LIMPAR ENTRARAM HOJE** (arquivamento lógico, sem exclusão de dados; auditoria em `entrant_today_clears`).
7. Saia e entre novamente. O usuário terá o cargo Diretor WallStreet.

**Importante:** não coloque senha em arquivos do projeto, variáveis `VITE_*`, SQL, Git ou no Netlify. Se uma senha real foi compartilhada em conversa, troque-a e defina uma nova diretamente no fluxo seguro do Supabase Auth. O projeto não contém nem reutiliza a senha informada na solicitação.

## 4. Rodar localmente
```bash
cp .env.example .env
# edite .env com VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```

## 5. Publicar no Netlify
1. Envie esta pasta para um repositório Git.
2. No Netlify, **Add new site → Import an existing project**.
3. Build command: `npm run build`; publish directory: `dist`.
4. Em **Site configuration → Environment variables**, cadastre:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_API_URL` (opcional; padrão já aponta para a API informada)
5. Faça deploy.
6. Adicione o domínio Netlify em Supabase → Authentication → URL Configuration e configure os Redirect URLs dos provedores.

## 6. Cargos e permissões
- Diretor WallStreet: administrador completo (gerencia cargos, cores, acessos, registros, mensagem e integração).
- Lobo WallStreet, Resp WallStreet, Aux WallStreet e Resp Interação: leitura de dados.
- O administrador atribui os cargos em **Administração → Equipe e cargos**. A conta precisa existir no site antes: a pessoa cria a conta com o e-mail desejado, confirma o cadastro e só então o cargo é atribuído pelo e-mail.
- Um usuário sem cargo não visualiza a área operacional.

O painel não é liberado por um botão público sem autenticação. Quando o Diretor já estiver autenticado, o botão **Administração** abre o painel diretamente.

## 7. API Santa Group e modo manual
O endereço `http://api.santagroup.com.br:4030` foi informado, mas não foi possível validar sua resposta, formato JSON, autenticação ou CORS no momento da geração. A integração tenta consultar o endpoint configurado e reconhece arrays comuns (`data`, `players`, `users`, `result`, `results`) e nomes usuais de campos. Isso precisa ser ajustado se a API usar outro contrato.

A hospedagem Netlify usa HTTPS. Se a API permanecer apenas em HTTP, o navegador pode bloquear a chamada por conteúdo misto; a API também precisa liberar CORS para o domínio Netlify. Se isso ocorrer, use um proxy HTTPS (por exemplo, uma Netlify Function com endpoint permitido) ou o modo manual.

No painel Admin → **Lançamento manual**, insira nome, ID, Discord, horários, tempo jogado, spawn e organização. Discord aceita ID numérico ou menção como `<@1274828933556338710>`. O botão Discord abre `https://discord.com/users/ID`.

## 8. Regra do relatório
A tabela **Entraram ontem** mostra os registros cuja data de entrada é o dia anterior e que estão marcados como não retornaram no dia seguinte. Como o endpoint ainda não foi validado, a classificação automática real depende do formato e dos dados que a API fornecer. No modo manual, o administrador define a data e o estado de retorno.
