import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

// Log middleware for troubleshooting
app.use((req, res, next) => {
  console.log(`[ZapFlow Backend] Match: ${req.method} ${req.url}`);
  next();
});

function getAIInstance(key: string) {
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface GenerateParams {
  contents: any;
  config?: any;
}

async function generateContentWithFallbackAndRetries(params: GenerateParams) {
  const apiKey1 = process.env.GEMINI_API_KEY1;
  const apiKeyDefault = process.env.GEMINI_API_KEY;
  const apiKeyChaveApi = process.env.chave_api;

  const models = [
    "gemini-3.5-flash",
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash",
    "gemini-2.0-flash"
  ];

  // Identificação e ordenação das chaves a serem testadas.
  const keysToTry: { key: string; label: string; isCustom: boolean }[] = [];
  if (apiKey1) {
    keysToTry.push({ key: apiKey1, label: "GEMINI_API_KEY1", isCustom: true });
  }
  if (apiKeyDefault && apiKeyDefault !== apiKey1) {
    keysToTry.push({ key: apiKeyDefault, label: "GEMINI_API_KEY", isCustom: false });
  }
  if (apiKeyChaveApi && apiKeyChaveApi !== apiKey1 && apiKeyChaveApi !== apiKeyDefault) {
    keysToTry.push({ key: apiKeyChaveApi, label: "chave_api", isCustom: true });
  }

  if (keysToTry.length === 0) {
    throw new Error("Nenhuma chave de API do Gemini encontrada. Por favor, adicione uma chave nas Configurações do AI Studio (Secrets).");
  }

  let lastError: any = null;
  let detailLogs: string[] = [];

  for (const keyObj of keysToTry) {
    console.log(`[ZapFlow AI] Tentando inferência com a chave: ${keyObj.label}`);
    
    for (const modelName of models) {
      try {
        const ai = getAIInstance(keyObj.key);
        const response = await ai.models.generateContent({
          model: modelName,
          contents: params.contents,
          config: params.config
        });
        
        if (response && response.text) {
          console.log(`[ZapFlow AI] Sucesso! Chave: ${keyObj.label}, Modelo: ${modelName}`);
          return response;
        }
        throw new Error("IA retornou resposta sem texto.");
      } catch (error: any) {
        lastError = error;
        const errMsg = error.message || String(error);
        console.warn(`[ZapFlow AI] Chave (${keyObj.label}) falhou com o modelo (${modelName}): ${errMsg}`);
        detailLogs.push(`-[${keyObj.label} / ${modelName}]: ${errMsg}`);
        
        // Se for um erro do tipo "Your project has been denied access (403)", não tentamos outros modelos desta chave,
        if (errMsg.includes("denied access") || errMsg.includes("PERMISSION_DENIED")) {
          console.warn(`[ZapFlow AI] Bloqueio definitivo (403) detectado para esta chave. Alternando para a próxima chave.`);
          break;
        }

        // Se a chave estiver com Cota Zero ou Limite Excedido do Google (ex: limit: 0), não vale a pena
        // tentar outros modelos para esta chave. Alternamos imediatamente para poupar tempo de processamento e evitar travamentos.
        if (
          errMsg.includes("limit: 0") || 
          errMsg.includes("limit of 0") || 
          errMsg.includes("limit:0") || 
          errMsg.includes("RESOURCE_EXHAUSTED") || 
          errMsg.includes("quota exceeded") || 
          errMsg.includes("Quota exceeded") || 
          errMsg.includes("429")
        ) {
          console.warn(`[ZapFlow AI] Cota esgotada ou limite zero detectado para (${keyObj.label}). Pulando para próxima chave.`);
          break;
        }
      }
    }
  }

  // Se atingir este ponto, todas as chaves e modelos falharam.
  // Vamos analisar os detalhes para dar um retorno claro e amigável em português.
  const has403User = detailLogs.some(log => (log.includes("GEMINI_API_KEY1") || log.includes("chave_api")) && (log.includes("PERMISSION_DENIED") || log.includes("denied access") || log.includes("403")));
  const has429UserLimitZero = detailLogs.some(log => (log.includes("GEMINI_API_KEY1") || log.includes("chave_api")) && (log.includes("limit: 0") || log.includes("limit of 0") || log.includes("limit:0")));
  const has429UserQuota = detailLogs.some(log => (log.includes("GEMINI_API_KEY1") || log.includes("chave_api")) && (log.includes("RESOURCE_EXHAUSTED") || log.includes("quota exceeded") || log.includes("Quota exceeded") || log.includes("429")));

  if (has403User) {
    throw new Error(`BLOQUEIO_DE_PROJETO_USUARIO: Uma das chaves de API personalizadas foi REJEITADA pelo Google (Acesso Negado 403). Verifique se a sua chave não pertence a uma conta restrita ou se expirou.`);
  }

  if (has429UserLimitZero) {
    throw new Error(`LIMITE_ZERO_USUARIO: O Google atribuiu cota zero (limit: 0) para sua chave de API personalizada. Isso indica que a conta do Gmail vinculada a essa chave foi bloqueada temporariamente para novos acessos free pelo Google.`);
  }

  if (has429UserQuota) {
    throw new Error(`LIMITE_DE_COTA_USUARIO: Sua chave personalizada atingiu o limite de requisições por minuto da versão gratuita do Gemini. Aguarde 30 a 60 segundos e tente de novo!`);
  }

  // Fallbacks gerais
  const lastMsg = lastError?.message || String(lastError);
  if (lastMsg.includes("denied access") || lastMsg.includes("PERMISSION_DENIED")) {
    throw new Error(`BLOQUEIO_DE_PROJETO: Acesso Negado (403/PERMISSION_DENIED) do Google.`);
  }
  if (lastMsg.includes("limit: 0") || lastMsg.includes("limit of 0")) {
    throw new Error(`LIMITE_ZERO: Cota de testes desativada pelo Google para estas chaves (limit: 0).`);
  }
  if (lastMsg.includes("RESOURCE_EXHAUSTED") || lastMsg.includes("quota exceeded") || lastMsg.includes("429")) {
    throw new Error(`LIMITE_DE_COTA: Limite diário ou por minuto ultrapassado no Gemini gratuito. Aguarde 60 segundos.`);
  }

  throw new Error(`ERRO_SISTEMA: ${lastMsg}`);
}

// API Routes
app.get(["/api/get-system-keys", "/get-system-keys"], (req, res) => {
  const keys = [];
  if (process.env.GEMINI_API_KEY1) keys.push(process.env.GEMINI_API_KEY1);
  if (process.env.GEMINI_API_KEY) keys.push(process.env.GEMINI_API_KEY);
  if (process.env.chave_api) keys.push(process.env.chave_api);
  
  const uniqueKeys = Array.from(new Set(keys)).map(k => k.trim()).filter(Boolean);
  res.json({ keys: uniqueKeys });
});

app.post(["/api/sales/analyze", "/sales/analyze"], async (req, res) => {
  const { conversation, leadInfo, goal, config, refinementInstruction, contextImage } = req.body;

  const businessContext = config?.businessContext || "Vendedor de produtos/serviços";
  const toneOfVoice = config?.toneOfVoice || "Profissional mas amigável (estilo vendedor atencioso)";
  const faq = config?.faq || "";
  const links = config?.links || "";
  const messageExamples = config?.messageExamples || "";
  const visualStyle = config?.visualStyle || "";
  
  // Seleção de links baseada no nicho do lead
  let nicheSpecificInfo = "";
  if (leadInfo.niche === 'beleza') nicheSpecificInfo = config?.nicheBelezaInfo || "";
  else if (leadInfo.niche === 'barbearia') nicheSpecificInfo = config?.nicheBarbeariaInfo || "";
  else if (leadInfo.niche === 'alimentacao') nicheSpecificInfo = config?.nicheAlimentacaoInfo || "";

  try {
    const promptText = `
        Você é um ESPECIALISTA EM VENDAS DE ALTA PERFORMANCE (Sales Ninja). Sua missão é converter leads em clientes.
        Você atua como um consultor estratégico, quebrando objeções e conduzindo o lead para o próximo passo do funil.

        ${refinementInstruction ? `IMPORTANTE: O usuário pediu um ajuste na mensagem anterior. Instrução de ajuste: "${refinementInstruction}"` : ""}

        OBJETIVO PRINCIPAL DESTA REQUISIÇÃO (BOTÃO CLICADO):
        O usuário clicou no botão de ação: "${goal || "Análise Geral de Venda"}".
        Você DEVE focar a sua sugestão de mensagem especificamente para cumprir este objetivo comercial:
        - Se o objetivo sugerir prosseguir na venda, focar na venda ou fechamento (Ex: "Prosseguir na venda"), crie uma mensagem altamente persuasiva focada no fechamento do negócio, conversão direta de vendas, tirando as últimas barreiras de fechamento do cliente.
        - Se o objetivo sugerir agendar reunião, agendamento ou chamada (Ex: "Agendar reunião"), conduza a abordagem de forma amigável e estratégica para convidar o lead para uma chamada rápida, agendamento de visita ou reunião, dando sugestões claras de horários.
        - Se o objetivo sugerir superar ou quebrar objeção (Ex: "Superar objeção"), identifique quais são as principais objeções (preço, falta de tempo ou dúvidas) vistas na conversa ou notas do lead e quebre-as explicando os benefícios, o valor intangível e oferecendo facilidades.
        - Se o objetivo sugerir reativar contato (Ex: "Reativar contato parado há 24h"), crie uma mensagem amigável, sutil e acolhedora para chamar a atenção do cliente e reabrir o diálogo após um tempo sem falar.
        - Se o objetivo sugerir mensagem inicial ou abertura, sugira a abertura de conversa ideal baseada na origem e interesses do lead.
        - Para qualquer outro objetivo, adapte a sugestão para cumprir o sentido exato do termo: "${goal}".

        CONTEXTO DO MEU NEGÓCIO:
        ${businessContext}

        MEU TOM DE VOZ (COMO EU FALO):
        ${toneOfVoice}

        ESTILO DE MENSAGEM (USE COMO BASE DE ESTILO, NÃO COPIE):
        Nas configurações, o usuário forneceu estes exemplos que ele gosta:
        "${messageExamples}"
        IMPORTANTE: Não copie estas mensagens palavra por palavra. Use-as apenas para entender o tom, a estrutura e o que funciona. Gere algo novo, original e com alto potencial de conversão baseado no momento atual do lead.

        NICHO ESPECÍFICO DESTE LEAD (${leadInfo.niche || 'Geral'}):
        ${nicheSpecificInfo}

        FAQ / INFOS IMPORTANTES:
        ${faq}

        LINKS ÚTEIS GERAIS:
        ${links}

        REFERÊNCIAS VISUAIS / ESTILO:
        ${visualStyle}

        CONTEXTO ESPECÍFICO SOBRE ESTE CLIENTE (ANOTAÇÕES/DETALHES):
        DÊ ATENÇÃO MÁXIMA A ISTO PARA PERSONALIZAR A MENSAGEM:
        ${leadInfo.notes || "Nenhuma nota adicional fornecida."}

        INFO DO LEAD: ${JSON.stringify(leadInfo)}
        HISTÓRICOS DA CONVERSA:
        ${conversation}
        
        REGRAS:
        1. Siga o tom de voz e a ESSÊNCIA dos exemplos, mas seja criativo e adapte ao contexto.
        2. Seja extremamente conciso. No WhatsApp, menos é mais.
        3. Se houver uma imagem anexa (anúncio ou perfil), analise-a para personalizar ainda mais a abordagem (ex: citar algo que viu no perfil).
        4. Foco Total: Siga à risca o OBJETIVO PRINCIPAL solicitado acima para redigir a mensagem e responder o momento atual do lead.
        5. Use gatilhos mentais de escassez, autoridade ou prova física se o contexto permitir.
        8. IMPORTANTE: Use parágrafos curtos (máximo 2 frases por parágrafo) e use o caractere de quebra de linha REAL (\n). NÃO utilize texto como "\n" ou "\\n", insira a quebra de linha física para criar espaço entre os blocos de texto. Adicione quebras de linha duplas para separar parágrafos e facilitar a leitura no WhatsApp.
      `;

    const parts: any[] = [{ text: promptText }];
    if (contextImage && contextImage.includes('base64,')) {
      const base64Data = contextImage.split('base64,')[1];
      parts.push({
        inlineData: {
          data: base64Data,
          mimeType: "image/jpeg"
        }
      });
    }

    const response = await generateContentWithFallbackAndRetries({
      contents: { parts },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            analysis: { type: Type.STRING, description: "Brief analysis of sales objections or progress" },
            suggestion: { type: Type.STRING, description: "The sales-focused next message" },
            isReadyToClose: { type: Type.BOOLEAN, description: "Whether the lead is ready for conversion/closing" }
          },
          required: ["analysis", "suggestion", "isReadyToClose"]
        }
      }
    });

    const responseText = response.text;
    if (!responseText) throw new Error("A IA retornou uma resposta vazia.");
    res.json(JSON.parse(responseText!));
  } catch (error: any) {
    console.error("AI Analysis Error:", error);
    res.status(500).json({ error: error.message || "Failed to analyze conversation" });
  }
});

app.post(["/api/sales/suggest-first", "/sales/suggest-first"], async (req, res) => {
  const { leadSource, leadName, leadNiche, leadNotes, config, contextImage } = req.body;

  const businessContext = config?.businessContext || "Vendedor de produtos/serviços";
  const toneOfVoice = config?.toneOfVoice || "Profissional mas amigável";
  const messageExamples = config?.messageExamples || "";
  const links = config?.links || "";

  let nicheSpecificInfo = "";
  if (leadNiche === 'beleza') nicheSpecificInfo = config?.nicheBelezaInfo || "";
  else if (leadNiche === 'barbearia') nicheSpecificInfo = config?.nicheBarbeariaInfo || "";
  else if (leadNiche === 'alimentacao') nicheSpecificInfo = config?.nicheAlimentacaoInfo || "";

  try {
    const promptText = `
        Você é um Especialista em Vendas. Sugira uma mensagem de abertura IMPACTANTE para um lead chamado "${leadName || "N/A"}" que veio de: ${leadSource}.
        
        ANOTAÇÕES ESPECÍFICAS/CONTEXTO DO CLIENTE (MUITO IMPORTANTE):
        ${leadNotes || "Sem notas adicionais."}

        CONTEXTO DO NEGÓCIO: ${businessContext}
        TOM DE VOZ: ${toneOfVoice}
        ESTILO BASE (NÃO COPIAR): ${messageExamples}
        NICHO: ${leadNiche || 'Geral'}
        INFO NICHO: ${nicheSpecificInfo}
        LINKS: ${links}

        A mensagem deve ser irresistível, começar com o pé direito e convidar para uma conversa.
        IMPORTANTE: Use parágrafos curtos (máximo 2 frases por parágrafo) e use o caractere de quebra de linha REAL (\n). NÃO utilize texto como "\n" ou "\\n", insira a quebra de linha física para criar espaço entre os blocos de texto. Adicione quebras de linha duplas para separar parágrafos e facilitar a leitura no WhatsApp. Use alguns emojis de forma estratégica.
        Use as anotações do cliente para fazer uma abordagem extremamente personalizada desde a primeira frase.
        Se houver uma imagem (anúncio ou print), use as informações nela para ser mais específico e gerar maior conexão imediata.
        Seja curto e direto.
      `;

    const parts: any[] = [{ text: promptText }];
    if (contextImage && contextImage.includes('base64,')) {
      const base64Data = contextImage.split('base64,')[1];
      parts.push({
        inlineData: {
          data: base64Data,
          mimeType: "image/jpeg"
        }
      });
    }

    const response = await generateContentWithFallbackAndRetries({
      contents: { parts },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            suggestion: { type: Type.STRING }
          },
          required: ["suggestion"]
        }
      }
    });

    const responseText = response.text;
    if (!responseText) throw new Error("A IA retornou uma resposta vazia.");
    res.json(JSON.parse(responseText!));
  } catch (error: any) {
    console.error("AI First Suggestion Error:", error);
    res.status(500).json({ error: error.message || "Failed to suggest message" });
  }
});

// Vite middleware for development
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

if (typeof process.env.VERCEL === "undefined") {
  startServer();
}

export default app;
