# Guia de Configuração — Minha Agenda por Voz (R$ 0/mês)

Este aplicativo foi construído para rodar **100% de graça** para uso pessoal, funcionando no celular (Android e iPhone como app instalado na tela inicial) e no computador, com tudo sincronizado na nuvem.

---

## Como testar agora mesmo no seu computador

1. Abra o PowerShell dentro desta pasta e execute:
   ```powershell
   python dev_server.py
   ```
2. Abra o navegador em: **http://localhost:8000**
3. Mesmo antes de configurar as chaves abaixo, o app já abre em **Modo Local** com 3 tarefas de exemplo para você testar as visões **Dia**, **Semana**, **Mês** e **Buscar**.

---

## Passo 1 — Ativar a IA de Áudio (Gemini API Gratuita)

1. Acesse [Google AI Studio — API Keys](https://aistudio.google.com/apikey) com sua conta Google.
2. Clique em **Create API key** (não precisa cadastrar cartão de crédito para usar o plano gratuito).
3. Copie a chave gerada (começa com `AIza...`).

> **Para testar localmente:** copie o arquivo `.env.example` para `.env.local` na raiz desta pasta e cole a chave em `GEMINI_API_KEY=...`. Depois reinicie o `python dev_server.py`.

---

## Passo 2 — Ativar a Nuvem + Login com Google (Firebase Grátis)

O **Firebase (Plano Spark — grátis)** não pausa o banco por inatividade e permite sincronizar celular e computador em tempo real.

1. Acesse [Firebase Console](https://console.firebase.google.com/) e clique em **Criar um projeto** (pode desativar o Google Analytics).
2. **Ativar Login com Google:**
   - No menu lateral, vá em **Criação → Authentication → Vamos começar**.
   - Em **Método de login**, clique em **Google**, ative a chave e salve.
3. **Criar o Banco de Dados (Firestore):**
   - No menu lateral, vá em **Criação → Firestore Database → Criar banco de dados**.
   - Escolha a região mais próxima (ex: `southamerica-east1` — São Paulo) e inicie no modo de **produção**.
   - Na aba **Regras (Rules)** do Firestore, substitua todo o conteúdo pelo conteúdo do arquivo `firestore.rules` desta pasta e clique em **Publicar**.
4. **Pegar as chaves do App Web:**
   - Clique na engrenagem ⚙️ (**Configurações do projeto**) → role até **Seus apps** → clique no ícone `</>` (**Web**).
   - Dê um nome (ex: `Agenda Voz`) e clique em **Registrar app**.
   - Copie os 6 valores exibidos (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`) para o `.env.local` (para testes locais) e depois para a Vercel.

---

## Passo 3 — Publicar de graça na Vercel (para usar no celular)

> **Importante:** o microfone no navegador do celular só funciona em sites com **HTTPS** (ou `localhost` no PC). A Vercel já entrega HTTPS automático e gratuito!

1. Crie uma conta gratuita no [GitHub](https://github.com/) e suba esta pasta para um repositório privado (não suba o arquivo `.env.local` — ele já está bloqueado no `.gitignore`).
2. Crie uma conta gratuita na [Vercel](https://vercel.com/) usando seu GitHub.
3. Clique em **Add New → Project** e importe o repositório.
4. Antes de clicar em **Deploy**, abra **Environment Variables** e adicione:
   - `GEMINI_API_KEY`
   - `FIREBASE_API_KEY`
   - `FIREBASE_AUTH_DOMAIN`
   - `FIREBASE_PROJECT_ID`
   - `FIREBASE_STORAGE_BUCKET`
   - `FIREBASE_MESSAGING_SENDER_ID`
   - `FIREBASE_APP_ID`
5. Clique em **Deploy**. Em ~30 segundos a Vercel gera o link do seu app (ex: `https://agenda-voz-xyz.vercel.app`).
6. **Último passo obrigatório para o Login Google funcionar no celular:**
   - Volte ao **Firebase Console → Authentication → Settings (Configurações) → Domínios autorizados (Authorized domains)**.
   - Clique em **Adicionar domínio** e cole o endereço gerado pela Vercel (ex: `agenda-voz-xyz.vercel.app`).

---

## Passo 4 — Instalar na Tela Inicial do Celular (como App)

### No Android (Chrome)
1. Abra o link da Vercel no **Google Chrome**.
2. Toque nos **3 pontinhos** (canto superior direito) → **Adicionar à tela inicial** → **Instalar**.
3. O ícone **Agenda Voz** aparecerá junto aos outros aplicativos do celular.

### No iPhone (Safari)
1. Abra o link da Vercel no **Safari**.
2. Toque no botão **Compartilhar** (quadrado com seta para cima, na barra inferior).
3. Role e toque em **Adicionar à Tela de Início** → **Adicionar**.

---

## Dicas de uso no dia a dia

- **Fale naturalmente:** você pode dizer *"Amanhã às 9 horas preciso levar o resultado do exame no cardiologista, é muito importante, e também lembrar na sexta de pagar o condomínio"* — a IA separa automaticamente em **2 tarefas**, cada uma na data certa e com o nível de importância!
- **Áudio já gravado:** se gravou um áudio sem internet no gravador do celular (ou recebeu no WhatsApp), toque em **📎 Áudio** na barra inferior para enviar o arquivo para a IA organizar.
- **Revisitar anotações antigas:** use as setas `<` `>` no calendário **Mês** para voltar meses no passado ou use a aba **Buscar** para procurar qualquer palavra (inclusive palavras que foram ditas no áudio original).
