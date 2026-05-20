import { useState, useEffect } from 'react';
import { db, auth, Lead, Interaction, AppConfig, signInWithGoogle, getCachedAccessToken } from './lib/firebase';
import { onAuthStateChanged, User, signInAnonymously } from 'firebase/auth';
import { collection, query, where, onSnapshot, orderBy, addDoc, serverTimestamp, doc, updateDoc, deleteDoc, setDoc, deleteField } from 'firebase/firestore';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { 
  Users, 
  MessageSquare, 
  Settings, 
  Plus, 
  Search, 
  Filter, 
  ExternalLink, 
  MoreVertical,
  LogOut,
  Send,
  Calendar,
  CheckCircle2,
  XCircle,
  FileText,
  Clock,
  Zap,
  Lock as LockIcon,
  Trash2,
  Pencil,
  Image as ImageIcon,
  AlertTriangle
} from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { motion, AnimatePresence } from 'motion/react';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [password, setPassword] = useState('');
  const [passError, setPassError] = useState(false);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [search, setSearch] = useState('');
  const [showTodayOnly, setShowTodayOnly] = useState(false);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [aiSuggestion, setAiSuggestion] = useState<string>('');
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [refinementText, setRefinementText] = useState('');
  const [appConfig, setAppConfig] = useState<AppConfig | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [leadToDelete, setLeadToDelete] = useState<Lead | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveIndicator, setSaveIndicator] = useState<'saved' | 'idle'>('idle');
  const [isScheduleDialogOpen, setIsScheduleDialogOpen] = useState(false);
  const [meetingDate, setMeetingDate] = useState(new Date().toISOString().split('T')[0]);
  const [meetingTime, setMeetingTime] = useState("14:00");

  const [activeTab, setActiveTab] = useState('leads');

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);



  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassError(false);
    
    if (password.trim() === '1306') {
      setIsAuthenticating(true);
      try {
        await signInAnonymously(auth);
        console.log("Login anônimo bem-sucedido");
      } catch (err: any) {
        console.error("Login error:", err);
        // Se a senha estava certa mas o Firebase bloqueou, mostramos um alerta explicativo
        if (err.code === 'auth/operation-not-allowed' || err.code === 'auth/admin-restricted-operation') {
          alert("Acesso autorizado (1306)! No entanto, o Login Anônimo está desativado no seu Firebase. \n\nPara liberar o acesso, você precisa ir no Console do Firebase > Authentication > Sign-in method e ATIVAR o 'Anonymous'.");
        } else {
          alert("Erro de conexão com o Firebase: " + err.message);
        }
      } finally {
        setIsAuthenticating(false);
      }
    } else {
      setPassError(true);
    }
  };

  useEffect(() => {
    if (!user) {
      setAppConfig(null);
      return;
    }

    const q = query(collection(db, 'configs'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      if (!snapshot.empty) {
        setAppConfig({ id: snapshot.docs[0].id, ...snapshot.docs[0].data() } as any);
      } else {
        setAppConfig({ ownerId: user.uid });
      }
    });

    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (!user) {
      setLeads([]);
      return;
    }

    const q = query(
      collection(db, 'leads'),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const leadData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Lead[];
      setLeads(leadData);
    });

    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (!selectedLead) {
      setInteractions([]);
      return;
    }

    const q = query(
      collection(db, `leads/${selectedLead.id}/interactions`),
      orderBy('timestamp', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const interactionData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Interaction[];
      setInteractions(interactionData);
    });

    return () => unsubscribe();
  }, [selectedLead]);

  const handleAddLead = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user) return;
    const formData = new FormData(e.currentTarget);
    const phoneNumber = formData.get('phoneNumber') as string;
    const name = formData.get('name') as string;
    const source = formData.get('source') as string;
    const niche = formData.get('niche') as any;
    const customNiche = formData.get('customNiche') as string;
    const instagram = formData.get('instagram') as string;
    const facebook = formData.get('facebook') as string;

    try {
      await addDoc(collection(db, 'leads'), {
        phoneNumber,
        name,
        source,
        niche,
        customNiche,
        instagram,
        facebook,
        status: 'new',
        ownerId: user.uid,
        createdAt: new Date().toISOString(),
        lastContactAt: null
      });
      setIsAddModalOpen(false);
      // @ts-ignore
      e.target.reset();
    } catch (error) {
      console.error("Error adding lead:", error);
    }
  };

  const handleEditLead = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user || !editingLead) return;
    const formData = new FormData(e.currentTarget);
    const updates = {
      phoneNumber: formData.get('phoneNumber') as string,
      name: formData.get('name') as string,
      source: formData.get('source') as string,
      niche: formData.get('niche') as any,
      customNiche: formData.get('customNiche') as string,
      instagram: formData.get('instagram') as string,
      facebook: formData.get('facebook') as string,
    };

    try {
      await updateDoc(doc(db, 'leads', editingLead.id), updates);
      setIsEditModalOpen(false);
      setEditingLead(null);
    } catch (error) {
      console.error("Error updating lead:", error);
    }
  };

  const handleDeleteLead = (lead: Lead) => {
    setLeadToDelete(lead);
    setIsDeleteModalOpen(true);
  };

  const confirmDeleteLead = async () => {
    if (!leadToDelete) return;
    try {
      await deleteDoc(doc(db, 'leads', leadToDelete.id));
      if (selectedLead?.id === leadToDelete.id) setSelectedLead(null);
      setIsDeleteModalOpen(false);
      setLeadToDelete(null);
    } catch (error) {
      console.error("Error deleting lead:", error);
    }
  };

  const handleUpdateStatus = async (leadId: string, status: Lead['status']) => {
    if (status === 'meeting_scheduled') {
      setIsScheduleDialogOpen(true);
      return;
    }
    await updateLeadStatus(leadId, status);
  };

  const confirmMeetingSchedule = async () => {
    if (!selectedLead) return;
    
    await updateLeadStatus(selectedLead.id, 'meeting_scheduled');
    
    const token = getCachedAccessToken();
    if (!token) {
      if (confirm("Você gostaria de agendar esta reunião no seu Google Agenda? Precisamos que você faça login com o Google primeiro.")) {
        try {
          const res = await signInWithGoogle();
          if (!res) return;
        } catch (err) {
          console.error("Google login failed", err);
          return;
        }
      }
    }

    const [year, month, day] = meetingDate.split('-').map(Number);
    const [hours, minutes] = meetingTime.split(':').map(Number);
    
    const start = new Date(year, month - 1, day, hours, minutes);
    const end = new Date(start.getTime() + 60 * 60 * 1000); // 1h duration
    
    const format = (d: Date) => d.toISOString().replace(/-|:|\.\d\d\d/g, "");
    
    const title = encodeURIComponent(`Reunião: ${selectedLead.name || selectedLead.phoneNumber} (ZapFlow)`);
    const details = encodeURIComponent(`Lead: ${selectedLead.name}\nWhatsApp: ${selectedLead.phoneNumber}\nNotas: ${selectedLead.notes || ''}\nAgendado via EasyZapFlow`);
    
    const url = `https://www.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${format(start)}/${format(end)}&details=${details}&location=WhatsApp`;
    window.open(url, '_blank');
    
    setIsScheduleDialogOpen(false);
  };

  const updateLeadStatus = async (leadId: string, status: Lead['status']) => {
    try {
      setIsSaving(true);
      await updateDoc(doc(db, 'leads', leadId), { status });
      if (selectedLead?.id === leadId) setSelectedLead({ ...selectedLead, status });
      
      setSaveIndicator('saved');
      setTimeout(() => setSaveIndicator('idle'), 2000);

      // If meeting scheduled, prompt for Google Calendar
      if (status === 'meeting_scheduled' && selectedLead) {
        const token = getCachedAccessToken();
        if (!token) {
          if (confirm("Você gostaria de agendar esta reunião no seu Google Agenda? Precisamos que você faça login com o Google primeiro.")) {
            try {
              const res = await signInWithGoogle();
              if (res) {
                scheduleMeetingOnGoogle(selectedLead);
              }
            } catch (err) {
              console.error("Google login failed", err);
            }
          }
        } else {
          scheduleMeetingOnGoogle(selectedLead);
        }
      }
    } catch (error) {
      console.error("Error updating status:", error);
    } finally {
      setIsSaving(false);
    }
  };

  const scheduleMeetingOnGoogle = async (lead: Lead) => {
    const token = getCachedAccessToken();
    if (!token) return;

    // We can either use a direct URL for ease of use or the API
    // Let's use a pre-filled Google Calendar URL for now as it's more reliable for user timezone handling
    const startTime = new Date();
    startTime.setHours(startTime.getHours() + 1);
    const endTime = new Date(startTime.getTime() + 60 * 60 * 1000);
    
    const title = encodeURIComponent(`Reunião: ${lead.name || lead.phoneNumber} (ZapFlow)`);
    const details = encodeURIComponent(`Lead: ${lead.name}\nWhatsApp: ${lead.phoneNumber}\nOrigem: ${lead.source}\nStatus: Reunião Agendada via EasyZapFlow`);
    
    const url = `https://www.google.com/calendar/render?action=TEMPLATE&text=${title}&details=${details}&location=WhatsApp`;
    window.open(url, '_blank');
  };

  const saveConfig = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user || !appConfig) return;
    const formData = new FormData(e.currentTarget);
    const data = {
      businessContext: formData.get('businessContext') as string,
      toneOfVoice: formData.get('toneOfVoice') as string,
      faq: formData.get('faq') as string,
      links: formData.get('links') as string,
      messageExamples: formData.get('messageExamples') as string,
      nicheBelezaInfo: formData.get('nicheBelezaInfo') as string,
      nicheBarbeariaInfo: formData.get('nicheBarbeariaInfo') as string,
      nicheAlimentacaoInfo: formData.get('nicheAlimentacaoInfo') as string,
      visualStyle: formData.get('visualStyle') as string,
      ownerId: user.uid
    };

    try {
      // @ts-ignore
      const configId = appConfig.id || user.uid;
      await setDoc(doc(db, 'configs', configId), data);
      setIsSettingsOpen(false);
    } catch (error) {
      console.error("Error saving config:", error);
    }
  };

  const getAiResponseWithClientBypass = async (
    type: 'analyze' | 'suggest',
    params: {
      convoText?: string;
      selectedLead: Lead;
      goal?: string;
      refinementInstruction?: string;
      contextImage?: string;
    }
  ): Promise<any> => {
    try {
      const endpoint = type === 'analyze' ? '/api/sales/analyze' : '/api/sales/suggest-first';
      const bodyPayload = type === 'analyze' ? {
        conversation: params.convoText,
        leadInfo: params.selectedLead,
        goal: params.goal,
        config: appConfig,
        refinementInstruction: params.refinementInstruction,
        contextImage: params.contextImage
      } : {
        leadSource: params.selectedLead.source,
        leadName: params.selectedLead.name,
        leadNiche: params.selectedLead.niche,
        leadNotes: params.selectedLead.notes,
        config: appConfig,
        contextImage: params.contextImage
      };

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload)
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const errMsg = errorData.error || `Erro ${response.status} do servidor`;
        throw new Error(errMsg);
      }

      return await response.json();
    } catch (serverError: any) {
      const errMsg = serverError.message || String(serverError);
      console.warn(`[ZapFlow Backend] Backend falhou (${errMsg}). Iniciando Bypass com Conexão Direta do Navegador...`);

      try {
        const keysRes = await fetch("/api/get-system-keys");
        if (!keysRes.ok) {
          throw new Error("Não foi possível carregar chaves de API do servidor para conexão direta.");
        }
        const { keys } = await keysRes.json();
        if (!keys || keys.length === 0) {
          throw new Error("Nenhuma Chave de API cadastrada nos Secrets do AI Studio. Por favor adicione GEMINI_API_KEY.");
        }

        const config = appConfig;
        const leadInfo = params.selectedLead;
        const contextImage = params.contextImage;
        
        let nicheSpecificInfo = "";
        if (leadInfo.niche === 'beleza') nicheSpecificInfo = config?.nicheBelezaInfo || "";
        else if (leadInfo.niche === 'barbearia') nicheSpecificInfo = config?.nicheBarbeariaInfo || "";
        else if (leadInfo.niche === 'alimentacao') nicheSpecificInfo = config?.nicheAlimentacaoInfo || "";

        let promptText = "";
        let responseSchema: any = null;

        if (type === 'analyze') {
          const refinementInstruction = params.refinementInstruction;
          const goal = params.goal;
          const businessContext = config?.businessContext || "Vendedor de produtos/serviços";
          const toneOfVoice = config?.toneOfVoice || "Profissional mas amigável (estilo vendedor atencioso)";
          const faq = config?.faq || "";
          const links = config?.links || "";
          const messageExamples = config?.messageExamples || "";
          const visualStyle = config?.visualStyle || "";
          const conversation = params.convoText;

          promptText = `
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
8. INTRODUZA MENSAGEM: Use parágrafos curtos (máximo 2 frases por parágrafo) e use o caractere de quebra de linha REAL (\n). NÃO utilize texto como "\n" ou "\\n", insira a quebra de linha física para criar espaço entre os blocos de texto. Adicione quebras de linha duplas para separar parágrafos e facilitar a leitura no WhatsApp.
`;

          responseSchema = {
            type: "OBJECT",
            properties: {
              analysis: { type: "STRING", description: "Brief analysis of sales objections or progress" },
              suggestion: { type: "STRING", description: "The sales-focused next message" },
              isReadyToClose: { type: "BOOLEAN", description: "Whether the lead is ready for conversion/closing" }
            },
            required: ["analysis", "suggestion", "isReadyToClose"]
          };
        } else {
          // suggest first message
          const leadSource = leadInfo.source;
          const leadName = leadInfo.name;
          const leadNiche = leadInfo.niche;
          const leadNotes = leadInfo.notes;
          const messageExamples = config?.messageExamples || "";
          const links = config?.links || "";
          const businessContext = config?.businessContext || "Vendedor de produtos/serviços";
          const toneOfVoice = config?.toneOfVoice || "Profissional mas amigável";

          promptText = `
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

          responseSchema = {
            type: "OBJECT",
            properties: {
              suggestion: { type: "STRING" }
            },
            required: ["suggestion"]
          };
        }

        const models = [
          "gemini-3.5-flash",
          "gemini-3.1-flash-lite",
          "gemini-2.5-flash",
          "gemini-2.0-flash"
        ];

        let directError: any = null;

        for (const key of keys) {
          for (const model of models) {
            try {
              console.log(`[ZapFlow Gateway] Conectando navegador ao modelo ${model}...`);
              const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;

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

              const payload = {
                contents: [{ parts }],
                generationConfig: {
                  responseMimeType: "application/json",
                  responseSchema: responseSchema
                }
              };

              const directRes = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
              });

              if (!directRes.ok) {
                const body = await directRes.json().catch(() => ({}));
                const msg = body?.error?.message || `HTTP ${directRes.status}`;
                throw new Error(msg);
              }

              const responseData = await directRes.json();
              const textContent = responseData?.candidates?.[0]?.content?.parts?.[0]?.text;
              
              if (!textContent) {
                throw new Error("A IA retornou resposta vazia.");
              }

              console.log(`[ZapFlow Gateway] Conexão Direta do Navegador funcionou com sucesso usando ${model}!`);
              return JSON.parse(textContent);
            } catch (err: any) {
              directError = err;
              const innerMsg = err.message || String(err);
              console.warn(`[ZapFlow Gateway] Modelo ${model} falhou com erro: ${innerMsg}`);
              
              if (innerMsg.includes("API key not valid") || innerMsg.includes("invalid key") || innerMsg.includes("403")) {
                console.warn("[ZapFlow Gateway] Chave inválida ou bloqueio 403. Pulando para próxima chave.");
                break;
              }

              if (
                innerMsg.includes("limit: 0") || 
                innerMsg.includes("limit of 0") || 
                innerMsg.includes("limit:0") || 
                innerMsg.includes("RESOURCE_EXHAUSTED") || 
                innerMsg.includes("quota exceeded") || 
                innerMsg.includes("Quota exceeded") || 
                innerMsg.includes("429")
              ) {
                console.warn("[ZapFlow Gateway] Limite de cota esgotado ou limite zero para essa chave. Pulando para próxima chave.");
                break;
              }
            }
          }
        }

        const finalMsg = directError?.message || String(directError);
        throw new Error(finalMsg);
      } catch (bypassError: any) {
        const innerMsg = bypassError.message || String(bypassError);
        throw new Error(innerMsg);
      }
    }
  };

  const generateAiSuggestion = async (goal: string, refinementInstruction?: string) => {
    if (!selectedLead) {
      alert("Selecione um lead primeiro.");
      return;
    }
    setIsAiLoading(true);
    setAiError(null);
    if (!refinementInstruction) setAiSuggestion('');
    
    const sortedInteractions = [...interactions].sort((a, b) => {
      const timeA = a.timestamp?.toDate().getTime() || 0;
      const timeB = b.timestamp?.toDate().getTime() || 0;
      return timeA - timeB;
    });

    const convoText = sortedInteractions.map(i => `${i.type === 'outbound' ? 'Eu' : 'Cliente'}: ${i.content}`).join('\n');
    
    try {
      const data = await getAiResponseWithClientBypass('analyze', {
        convoText,
        selectedLead,
        goal,
        refinementInstruction,
        contextImage: selectedLead.contextImage
      });

      if (data.suggestion) {
        const cleanSuggestion = data.suggestion.replace(/\\n/g, '\n');
        setAiSuggestion(cleanSuggestion);
        setRefinementText('');
      } else {
        throw new Error("A IA não gerou uma sugestão válida.");
      }
    } catch (error: any) {
      console.error("AI Error:", error);
      const errMsg = error.message || "Erro na geração da IA";
      setAiError(errMsg);
    } finally {
      setIsAiLoading(false);
    }
  };

  const getFirstMessage = async (lead: Lead) => {
    if (!lead) return;
    setIsAiLoading(true);
    setAiError(null);
    setAiSuggestion('');

    try {
      const data = await getAiResponseWithClientBypass('suggest', {
        selectedLead: lead,
        contextImage: lead.contextImage
      });

      if (data.suggestion) {
        const cleanSuggestion = data.suggestion.replace(/\\n/g, '\n');
        setAiSuggestion(cleanSuggestion);
      } else {
        throw new Error("A IA não gerou uma mensagem válida.");
      }
    } catch (error: any) {
      console.error("AI Error:", error);
      const errMsg = error.message || "Erro ao gerar mensagem";
      setAiError(errMsg);
    } finally {
      setIsAiLoading(false);
    }
  };

  const uploadImage = async (file: File) => {
    if (!selectedLead) return;
    
    if (file.size > 2 * 1024 * 1024) {
      alert("A imagem deve ter no máximo 2MB");
      return;
    }

    setIsAiLoading(true); // Mostrar carregamento enquanto processa imagem
    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64String = reader.result as string;
      try {
        await updateDoc(doc(db, 'leads', selectedLead.id), {
          contextImage: base64String
        });
        setSelectedLead({ ...selectedLead, contextImage: base64String });
        alert("Imagem anexada com sucesso via área de transferência!");
      } catch (error) {
        console.error("Error uploading image:", error);
      } finally {
        setIsAiLoading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    uploadImage(e.target.files[0]);
  };

  useEffect(() => {
    if (!isDetailsModalOpen || !selectedLead) return;

    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf("image") !== -1) {
          const file = items[i].getAsFile();
          if (file) {
            uploadImage(file);
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [isDetailsModalOpen, selectedLead]);

  const logInteraction = async (content: string, type: Interaction['type']) => {
    if (!selectedLead) return;
    try {
      await addDoc(collection(db, `leads/${selectedLead.id}/interactions`), {
        content,
        type,
        timestamp: serverTimestamp()
      });
      await updateDoc(doc(db, 'leads', selectedLead.id), {
        lastContactAt: serverTimestamp(),
        status: type === 'outbound' ? 'contacted' : selectedLead.status
      });
    } catch (error) {
      console.error("Error logging interaction:", error);
    }
  };

  const openWhatsApp = (phoneNumber: string, message?: string) => {
    const cleanNumber = phoneNumber.replace(/\D/g, '');
    const url = `https://wa.me/${cleanNumber}${message ? `?text=${encodeURIComponent(message)}` : ''}`;
    window.open(url, '_blank');
  };

  if (loading) return <div className="h-screen flex items-center justify-center font-sans">Carregando EasyZapFlow...</div>;

  if (!user) {
    return (
      <div className="h-screen flex flex-col items-center justify-center bg-natural-bg font-sans p-4">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-md w-full text-center space-y-8"
        >
          <div className="flex justify-center flex-col items-center">
            <div className="bg-natural-accent p-3 rounded-2xl mb-4 shadow-lg shadow-natural-accent/20">
              <Zap className="h-10 w-10 text-white" />
            </div>
            <h1 className="text-4xl font-serif font-light text-natural-text">EasyZapFlow</h1>
            <p className="mt-2 text-natural-muted">Painel de Automação e Captação</p>
          </div>
          
          <Card className="border-natural-border shadow-xl bg-white/80 backdrop-blur rounded-3xl">
            <CardContent className="pt-8 pb-8 space-y-6">
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-2 text-left">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-natural-light ml-4">Código de Acesso</label>
                  <div className="relative">
                    <LockIcon className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-natural-light" />
                    <Input 
                      type="password" 
                      placeholder="••••" 
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className={`h-12 pl-11 rounded-full bg-natural-bg/50 border-natural-border focus-visible:ring-natural-accent ${passError ? 'border-red-400' : ''}`}
                    />
                  </div>
                  {passError && <p className="text-[10px] text-red-500 font-bold ml-4">CÓDIGO INCORRETO</p>}
                </div>
                <Button 
                  type="submit" 
                  disabled={isAuthenticating}
                  className="w-full h-12 text-sm font-bold tracking-widest bg-natural-accent hover:bg-natural-accent-dark transition-all rounded-full"
                >
                  {isAuthenticating ? 'VERIFICANDO...' : 'ENTRAR AGORA'}
                </Button>
              </form>
              <p className="text-[10px] text-natural-light uppercase font-bold tracking-tighter">
                Sistema restrito para gestão de vendas via WhatsApp
              </p>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    );
  }

  const filteredLeads = leads.filter(l => {
    const matchesSearch = l.phoneNumber.includes(search) || 
      (l.name && l.name.toLowerCase().includes(search.toLowerCase())) ||
      l.source.toLowerCase().includes(search.toLowerCase());
    
    if (!showTodayOnly) return matchesSearch;

    // Filter for leads that need attention:
    // 1. Status is 'new'
    // 2. Needs follow-up (lastContactAt > 24h ago AND status not final)
    const isNew = l.status === 'new';
    const isPendingFollowup = l.lastContactAt && 
      (new Date().getTime() - l.lastContactAt.toDate().getTime()) > 86400000 &&
      !['converted', 'lost', 'blacklist'].includes(l.status);
    
    return matchesSearch && (isNew || isPendingFollowup);
  });

  return (
    <div className="flex h-screen bg-natural-bg font-sans overflow-hidden text-natural-text">
      {/* Sidebar */}
      <aside className="w-64 bg-white border-r border-natural-border hidden md:flex flex-col p-6">
        <div className="flex items-center gap-3 mb-10">
          <div className="bg-natural-accent p-1.5 rounded-lg">
            <Zap className="h-5 w-5 text-white" />
          </div>
          <span className="font-bold text-xl tracking-tight text-natural-text font-serif">EasyZapFlow</span>
        </div>
        
        <nav className="flex-1 space-y-1">
          <div className="flex flex-col space-y-1">
            <Button 
              variant="ghost" 
              onClick={() => setActiveTab('leads')}
              className={`w-full justify-start gap-3 rounded-xl px-4 py-2 hover:bg-stone-50 border-none shadow-none ${activeTab === 'leads' ? 'bg-natural-bg text-natural-accent font-bold' : 'text-natural-muted'}`}
            >
              <Users className="h-5 w-5" /> Leads
            </Button>
            <Button 
              variant="ghost" 
              onClick={() => setActiveTab('automation')}
              className={`w-full justify-start gap-3 rounded-xl px-4 py-2 hover:bg-stone-50 border-none shadow-none ${activeTab === 'automation' ? 'bg-natural-bg text-natural-accent font-bold' : 'text-natural-muted'}`}
            >
              <MessageSquare className="h-5 w-5" /> Automação
            </Button>
            <Button variant="ghost" className="w-full justify-start gap-3 rounded-xl px-4 py-2 text-natural-muted hover:bg-stone-50" onClick={() => setIsSettingsOpen(true)}>
              <Settings className="h-5 w-5" /> Configurações
            </Button>
          </div>
        </nav>

        {/* Settings Dialog */}
        <Dialog open={isSettingsOpen} onOpenChange={setIsSettingsOpen}>
          <DialogContent className="rounded-3xl max-w-[95vw] lg:max-w-6xl max-h-[90vh] overflow-auto">
            <DialogHeader>
              <DialogTitle className="font-serif text-3xl">Treinar Assistente</DialogTitle>
              <p className="text-base text-natural-muted">Personalize como a IA deve falar e o que ela deve saber sobre o seu negócio para gerar as melhores respostas.</p>
            </DialogHeader>
            <form onSubmit={saveConfig}>
              <div className="grid lg:grid-cols-2 gap-10 pt-8 pb-8">
                <div className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase tracking-widest text-natural-light">Sobre o Negócio / Produto</label>
                    <Textarea 
                      name="businessContext" 
                      defaultValue={appConfig?.businessContext}
                      placeholder="Ex: Vendo cursos de inglês para executivos, foco em conversação rápida..."
                      className="rounded-2xl min-h-[150px] text-base" 
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase tracking-widest text-natural-light">Tom de Voz</label>
                    <Input 
                      name="toneOfVoice" 
                      defaultValue={appConfig?.toneOfVoice}
                      placeholder="Ex: Informal, usa muitos emojis, direto ao ponto..."
                      className="rounded-full h-12 text-base" 
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase tracking-widest text-natural-light">Comunicação Visual / Referências</label>
                    <Textarea 
                      name="visualStyle" 
                      defaultValue={appConfig?.visualStyle}
                      placeholder="Ex: Identidade moderna, cores sóbrias, imagens minimalistas..."
                      className="rounded-2xl min-h-[120px] text-base" 
                    />
                  </div>
                </div>

                <div className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase tracking-widest text-natural-light">FAQ / Perguntas Frequentes</label>
                    <Textarea 
                      name="faq" 
                      defaultValue={appConfig?.faq}
                      placeholder="Valor: R$ 200, Aceita PIX: Sim, Garantia: 7 dias..."
                      className="rounded-2xl min-h-[150px] text-base" 
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase tracking-widest text-natural-light">Links Importantes (Global)</label>
                    <Textarea 
                      name="links" 
                      defaultValue={appConfig?.links}
                      placeholder="Ex: Site: easy.com, Catalogo: bit.ly/cat..."
                      className="rounded-2xl min-h-[100px] text-base" 
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase tracking-widest text-[#B45309]">Exemplos de Mensagens de Sucesso</label>
                    <Textarea 
                      name="messageExamples" 
                      defaultValue={appConfig?.messageExamples}
                      placeholder="Cole aqui exemplos de mensagens que você já enviou e deram certo para a IA aprender seu estilo..."
                      className="rounded-2xl min-h-[120px] text-sm border-dashed border-amber-200" 
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase tracking-widest text-[#B45309]">Links/Info - BELEZA</label>
                    <Textarea 
                      name="nicheBelezaInfo" 
                      defaultValue={appConfig?.nicheBelezaInfo}
                      placeholder="Links e detalhes específicos para o nicho de Beleza..."
                      className="rounded-2xl min-h-[80px] text-sm bg-amber-50/30 border-amber-100" 
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase tracking-widest text-[#1e3a8a]">Links/Info - BARBEARIA</label>
                    <Textarea 
                      name="nicheBarbeariaInfo" 
                      defaultValue={appConfig?.nicheBarbeariaInfo}
                      placeholder="Links e detalhes específicos para o nicho de Barbearia..."
                      className="rounded-2xl min-h-[80px] text-sm bg-blue-50/30 border-blue-100" 
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase tracking-widest text-[#166534]">Links/Info - ALIMENTAÇÃO</label>
                    <Textarea 
                      name="nicheAlimentacaoInfo" 
                      defaultValue={appConfig?.nicheAlimentacaoInfo}
                      placeholder="Links e detalhes específicos para o nicho de Alimentação..."
                      className="rounded-2xl min-h-[80px] text-sm bg-green-50/30 border-green-100" 
                    />
                  </div>
                </div>
              </div>
              <Button type="submit" className="w-full bg-natural-accent hover:bg-natural-accent-dark text-white rounded-full h-14 text-lg font-bold shadow-lg shadow-natural-accent/20">Salvar Treinamento do Agente</Button>
            </form>
          </DialogContent>
        </Dialog>

        <div className="mt-auto pt-6">
          <div className="p-4 bg-natural-card-bg rounded-2xl border border-natural-border mb-4">
            <p className="text-[10px] text-natural-light uppercase font-bold tracking-widest mb-2">Assistente EasyZapFlow</p>
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div>
              <span className="text-xs font-medium">Pronto para Enviar</span>
            </div>
            <p className="text-[10px] text-natural-muted mt-2 leading-tight">Copiloto de IA ativo e analisando novos leads.</p>
          </div>
          
          <div className="flex items-center gap-3 p-2 bg-white rounded-2xl">
            <div className="h-8 w-8 rounded-full bg-natural-accent flex items-center justify-center text-white text-xs font-bold font-serif">
              A
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-natural-text truncate">Admin</p>
              <Button variant="link" onClick={() => auth.signOut()} className="h-auto p-0 text-[10px] text-red-500 hover:text-red-600">
                Sair do sistema
              </Button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 p-8">
        {activeTab === 'leads' ? (
          <>
            <header className="flex justify-between items-end mb-8 shrink-0">
              <div>
                <h1 className="text-3xl font-serif font-light text-natural-text">Gestão de Leads & Vendas</h1>
                <p className="text-natural-muted text-sm">Acompanhamento automatizado de contatos captados das redes sociais.</p>
              </div>
              
              <div className="flex items-center gap-3">
                <Button 
                  variant={showTodayOnly ? "default" : "outline"}
                  onClick={() => setShowTodayOnly(!showTodayOnly)}
                  className={`gap-2 rounded-full h-10 px-6 font-bold text-[10px] uppercase tracking-widest shadow-sm transition-all ${
                    showTodayOnly ? 'bg-amber-100 text-amber-700 hover:bg-amber-200 border-amber-300' : 'border-natural-border text-natural-muted'
                  }`}
                >
                  <Calendar className="h-3.5 w-3.5" /> 
                  {showTodayOnly ? 'Exibindo: Chamar Hoje' : 'Filtrar: Chamar Hoje'}
                </Button>
                <div className="relative w-64">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-natural-light" />
                  <Input 
                    placeholder="Buscar leads..." 
                    className="pl-9 bg-white border-natural-border focus-visible:ring-1 focus-visible:ring-natural-accent rounded-full h-10"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <Dialog open={isAddModalOpen} onOpenChange={setIsAddModalOpen}>
                  <DialogTrigger render={
                    <Button className="gap-2 bg-natural-accent hover:bg-natural-accent-dark text-white rounded-full h-10 px-6 shadow-sm shadow-natural-accent/20">
                      <Plus className="h-4 w-4" /> Novo Lead
                    </Button>
                  } />
                  <DialogContent className="rounded-3xl">
                    <DialogHeader>
                      <DialogTitle>Adicionar Novo Lead</DialogTitle>
                    </DialogHeader>
                    <form onSubmit={handleAddLead} className="space-y-4 pt-4">
                      <div className="space-y-2">
                        <label className="text-sm font-medium">Nome (Opcional)</label>
                        <Input name="name" placeholder="Ex: Maria Silva" className="rounded-xl" />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <label className="text-sm font-medium">WhatsApp (Com DDI)</label>
                          <Input name="phoneNumber" placeholder="Ex: +5519997474575" required className="rounded-xl" />
                        </div>
                        <div className="space-y-2">
                          <label className="text-sm font-medium text-natural-text">NICHO DO LEAD</label>
                          <select name="niche" required className="flex h-10 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
                            <option value="beleza">Beleza / Estética Fem</option>
                            <option value="barbearia">Barbearia</option>
                            <option value="alimentacao">Alimentação</option>
                            <option value="outro">Outro Nicho</option>
                          </select>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <label className="text-sm font-medium">Descreva o Nicho (Se escolheu 'Outro')</label>
                        <Input name="customNiche" placeholder="Ex: Fotografia, Advocacia..." className="rounded-xl" />
                      </div>
                      <div className="space-y-2">
                        <label className="text-sm font-medium">Origem</label>
                        <Input name="source" placeholder="Ex: Grupo Facebook - Marketing" required className="rounded-xl" />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <label className="text-sm font-medium">Instagram (Link)</label>
                          <Input name="instagram" placeholder="Ex: instagram.com/user" className="rounded-xl" />
                        </div>
                        <div className="space-y-2">
                          <label className="text-sm font-medium">Facebook (Link)</label>
                          <Input name="facebook" placeholder="Ex: facebook.com/user" className="rounded-xl" />
                        </div>
                      </div>
                      <Button type="submit" className="w-full bg-emerald-600 hover:bg-emerald-700 rounded-xl">Cadastrar Lead</Button>
                    </form>
                  </DialogContent>
                </Dialog>
              </div>
            </header>

            <div className="flex-1 overflow-hidden flex flex-col md:flex-row gap-8">
              {/* Leads List */}
              <div className={`flex-1 overflow-hidden flex flex-col ${selectedLead ? 'hidden lg:flex' : 'flex'}`}>
                <div className="bg-white rounded-3xl border border-natural-border shadow-sm overflow-hidden flex flex-col flex-1">
                  <div className="px-6 py-4 border-b border-natural-border bg-natural-card-bg flex justify-between items-center">
                    <h3 className="font-medium text-sm text-natural-text">Pipeline de Leads</h3>
                    <div className="text-[10px] text-natural-light uppercase font-bold tracking-widest">{filteredLeads.length} contatos encontrados</div>
                  </div>
                  <div className="flex-1 overflow-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent border-natural-border">
                          <TableHead className="px-6 py-4 text-natural-light uppercase text-[10px] font-bold tracking-widest">Lead</TableHead>
                          <TableHead className="px-6 py-4 text-natural-light uppercase text-[10px] font-bold tracking-widest">Origem</TableHead>
                          <TableHead className="px-6 py-4 text-natural-light uppercase text-[10px] font-bold tracking-widest text-center">Status</TableHead>
                          <TableHead className="px-6 py-4 text-natural-light uppercase text-[10px] font-bold tracking-widest text-right">Captação</TableHead>
                          <TableHead className="px-6 py-4 text-natural-light uppercase text-[10px] font-bold tracking-widest text-right">Ações</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        <AnimatePresence>
                          {filteredLeads.map((lead) => (
                            <TableRow 
                              key={lead.id} 
                              className={`cursor-pointer transition-colors border-natural-border ${selectedLead?.id === lead.id ? 'bg-natural-bg' : 'hover:bg-natural-card-bg'}`}
                              onClick={() => {
                                setSelectedLead(lead);
                                setIsDetailsModalOpen(true);
                              }}
                            >
                              <TableCell className="px-6 py-4">
                                <div className="flex flex-col">
                                  <span className="font-medium text-natural-text">{lead.name || 'Sem Nome'}</span>
                                  <div className="flex items-center gap-2">
                                    <span className="text-[10px] text-natural-muted font-mono tracking-tighter">{lead.phoneNumber}</span>
                                    <Badge variant="outline" className={`text-[8px] h-4 px-1 lowercase font-bold ${
                                      lead.niche === 'beleza' ? 'bg-pink-50 text-pink-600 border-pink-100' :
                                      lead.niche === 'barbearia' ? 'bg-blue-50 text-blue-600 border-blue-100' :
                                      lead.niche === 'alimentacao' ? 'bg-green-50 text-green-600 border-green-100' :
                                      'bg-stone-50 text-stone-500 border-stone-100'
                                    }`}>
                                      {lead.niche === 'outro' ? lead.customNiche || 'outro' : lead.niche}
                                    </Badge>
                                  </div>
                                </div>
                              </TableCell>
                              <TableCell className="px-6 py-4">
                                <span className="text-xs italic text-natural-muted">{lead.source}</span>
                              </TableCell>
                              <TableCell className="px-6 py-4 text-center">
                                <div className={`mx-auto w-24 py-1 text-[10px] text-center font-bold rounded-full ${
                                  lead.status === 'new' ? 'bg-stone-200 text-stone-600' :
                                  lead.status === 'contacted' ? 'bg-natural-accent text-white' :
                                  lead.status === 'following_up' ? 'bg-amber-100 text-amber-700' :
                                  lead.status === 'converted' ? 'bg-emerald-600 text-white' :
                                  lead.status === 'meeting_scheduled' ? 'bg-indigo-600 text-white' :
                                  lead.status === 'blacklist' ? 'bg-red-100 text-red-600' :
                                  'bg-stone-100 text-stone-400'
                                }`}>
                                  {lead.status === 'new' ? 'NOVO' : 
                                   lead.status === 'contacted' ? 'CONTATADO' :
                                   lead.status === 'following_up' ? 'FOLLOW-UP' :
                                   lead.status === 'meeting_scheduled' ? 'AGENDADO' :
                                   lead.status === 'converted' ? 'CONVERTIDO' :
                                   lead.status === 'lost' ? 'PERDIDO' : 'BLACKLIST'}
                                </div>
                              </TableCell>
                              <TableCell className="px-6 py-4 text-right">
                                <div className="flex flex-col items-end">
                                  <span className="text-[10px] text-natural-light font-medium">
                                    {lead.createdAt ? format(new Date(lead.createdAt), 'dd/MM HH:mm', { locale: ptBR }) : '-'}
                                  </span>
                                  {lead.lastContactAt && (
                                    <span className={`text-[9px] font-bold mt-1 ${
                                      (new Date().getTime() - lead.lastContactAt.toDate().getTime()) > 86400000 
                                      ? 'text-red-400' : 'text-emerald-400'
                                    }`}>
                                      {(new Date().getTime() - lead.lastContactAt.toDate().getTime()) > 86400000 
                                      ? 'PEDE FOLLOW-UP' : 'EM DIA'}
                                    </span>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell className="px-6 py-4 text-right">
                                <div className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                                  <Button 
                                    variant="ghost" 
                                    size="icon" 
                                    className="h-8 w-8 rounded-full hover:bg-natural-bg text-natural-light hover:text-natural-accent"
                                    onClick={() => {
                                      setEditingLead(lead);
                                      setIsEditModalOpen(true);
                                    }}
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </Button>
                                  <Button 
                                    variant="ghost" 
                                    size="icon" 
                                    className="h-8 w-8 rounded-full hover:bg-red-50 text-natural-light hover:text-red-500"
                                    onClick={() => handleDeleteLead(lead)}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </AnimatePresence>
                      </TableBody>
                    </Table>
                  </div>
                </div>
              </div>

              {/* Lead Details Modal (Popup) */}
              <Dialog open={isDetailsModalOpen} onOpenChange={setIsDetailsModalOpen}>
                <DialogContent 
                  className="rounded-[2.5rem] w-[96vw] lg:max-w-7xl h-[92vh] max-h-[92vh] p-0 border-none shadow-2xl bg-white flex flex-col overflow-hidden outline-none"
                  onPaste={(e) => {
                    const items = e.clipboardData.items;
                    for (let i = 0; i < items.length; i++) {
                      if (items[i].type.indexOf('image') !== -1) {
                        const file = items[i].getAsFile();
                        if (file) {
                          const reader = new FileReader();
                          reader.onloadend = async () => {
                            const base64String = reader.result as string;
                            try {
                              setIsAiLoading(true);
                              if (selectedLead) {
                                await updateDoc(doc(db, 'leads', selectedLead.id), {
                                  contextImage: base64String
                                });
                                setSelectedLead({ ...selectedLead, contextImage: base64String });
                                alert("Imagem anexada com sucesso via CTRL+V!");
                              }
                            } catch (error) {
                              console.error("Error uploading image:", error);
                            } finally {
                              setIsAiLoading(false);
                            }
                          };
                          reader.readAsDataURL(file);
                        }
                        break;
                      }
                    }
                  }}
                >
                  {selectedLead && (
                    <div className="flex flex-col h-full overflow-hidden">
                      <header className="p-6 lg:p-8 border-b border-natural-border bg-white flex flex-col sm:flex-row items-center justify-between gap-4 shrink-0">
                        <div className="flex items-center gap-4 lg:gap-6">
                          <div className={`h-16 w-16 rounded-[1.25rem] flex items-center justify-center text-white text-2xl font-serif font-bold shadow-lg ${
                            selectedLead.niche === 'beleza' ? 'bg-pink-500 shadow-pink-200' :
                            selectedLead.niche === 'barbearia' ? 'bg-blue-600 shadow-blue-200' :
                            selectedLead.niche === 'alimentacao' ? 'bg-green-600 shadow-green-200' :
                            'bg-natural-accent shadow-natural-accent/20'
                          }`}>
                            {(selectedLead.name || 'S').charAt(0)}
                          </div>
                          <div>
                            <div className="flex items-center gap-3">
                              <h3 className="font-bold text-3xl text-natural-text font-serif leading-none">{selectedLead.name || 'Sem Nome'}</h3>
                              <Badge variant="outline" className={`text-[10px] uppercase font-bold tracking-widest px-3 py-1 rounded-full ${
                                selectedLead.status === 'meeting_scheduled' ? 'bg-indigo-50 text-indigo-700 border-indigo-200' :
                                selectedLead.status === 'converted' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                                selectedLead.status === 'blacklist' ? 'bg-red-50 text-red-700 border-red-200' :
                                'bg-stone-50 text-stone-500 border-stone-100'
                              }`}>
                                {selectedLead.status === 'meeting_scheduled' ? 'Agendado' :
                                 selectedLead.status === 'converted' ? 'Convertido' :
                                 selectedLead.status === 'blacklist' ? 'Blacklist' : selectedLead.status}
                              </Badge>
                            </div>
                            <div className="flex items-center gap-3 mt-2">
                              <p className="text-sm text-natural-muted font-bold uppercase tracking-widest">{selectedLead.source}</p>
                              <div className="h-1 w-1 rounded-full bg-natural-light"></div>
                              <p className="text-sm font-mono text-natural-muted">{selectedLead.phoneNumber}</p>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                           {selectedLead.instagram && (
                             <Button variant="outline" size="icon" onClick={() => window.open(selectedLead.instagram, '_blank')} className="h-12 w-12 rounded-full text-natural-light hover:text-natural-accent border-natural-border transition-all hover:scale-110">
                               <MessageSquare className="h-5 w-5" />
                             </Button>
                           )}
                           <Button 
                             onClick={() => openWhatsApp(selectedLead.phoneNumber)} 
                             className="bg-natural-accent hover:bg-natural-accent-dark text-white rounded-full h-12 px-8 font-bold gap-3 shadow-xl shadow-natural-accent/30 transition-all hover:scale-[1.02] active:scale-95"
                           >
                             <ExternalLink className="h-4 w-4" /> FALAR NO WHATSAPP
                           </Button>
                        </div>
                      </header>

                      <div className="flex-1 overflow-y-auto bg-white custom-scrollbar">
                        <div className="p-6 lg:p-10 pb-32">
                            <Tabs defaultValue="ai" className="w-full">
                          <TabsList className="w-full h-14 bg-natural-bg p-1.5 rounded-[1.25rem] mb-10">
                            <TabsTrigger value="ai" className="flex-1 rounded-[1rem] gap-3 font-bold uppercase tracking-widest text-[11px] data-[state=active]:bg-white data-[state=active]:shadow-sm">
                              <Zap className="h-4 w-4" /> Assistente de Vendas
                            </TabsTrigger>
                            <TabsTrigger value="history" className="flex-1 rounded-[1rem] gap-3 font-bold uppercase tracking-widest text-[11px] data-[state=active]:bg-white data-[state=active]:shadow-sm">
                              <Clock className="h-4 w-4" /> Histórico da Conversa
                            </TabsTrigger>
                            <TabsTrigger value="info" className="flex-1 rounded-[1rem] gap-3 font-bold uppercase tracking-widest text-[11px] data-[state=active]:bg-white data-[state=active]:shadow-sm">
                              <Users className="h-4 w-4" /> Perfil do Lead
                            </TabsTrigger>
                          </TabsList>
                          
                          <TabsContent value="ai" className="space-y-10 animate-in fade-in slide-in-from-bottom-4 duration-500 fill-mode-both">
                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
                              <div className="lg:col-span-2 space-y-8">
                                <AnimatePresence mode="wait">
                                  {isAiLoading ? (
                                    <motion.div 
                                      key="loading"
                                      initial={{ opacity: 0, scale: 0.95 }}
                                      animate={{ opacity: 1, scale: 1 }}
                                      exit={{ opacity: 0, scale: 0.95 }}
                                      className="h-[350px] flex flex-col items-center justify-center gap-6 bg-natural-card-bg rounded-[2.5rem] border-2 border-dashed border-natural-border shadow-inner"
                                    >
                                      <div className="relative">
                                        <Zap className="h-16 w-16 animate-pulse text-amber-500 fill-amber-500 blur-[1px]" />
                                        <div className="absolute inset-0 h-16 w-16 animate-ping text-amber-400 opacity-20">
                                          <Zap className="h-full w-full" />
                                        </div>
                                      </div>
                                      <div className="text-center">
                                        <p className="text-base font-bold uppercase tracking-[0.2em] text-natural-text mb-1">Engenhando Resposta...</p>
                                        <p className="text-xs text-natural-muted font-medium">Analisando contexto de vendas e tom de voz</p>
                                      </div>
                                    </motion.div>
                                  ) : aiError ? (
                                    (() => {
                                      const isProjectBlock = aiError.includes('BLOQUEIO_DE_PROJETO') || aiError.includes('BLOQUEIO_DE_PROJETO_USUARIO') || aiError.includes('denied access') || aiError.includes('PERMISSION_DENIED');
                                      const isLimitZero = aiError.includes('LIMITE_ZERO') || aiError.includes('LIMITE_ZERO_USUARIO');
                                      const isQuota = aiError.includes('LIMITE_DE_COTA') || aiError.includes('LIMITE_DE_COTA_USUARIO') || aiError.includes('429') || aiError.includes('RESOURCE_EXHAUSTED');

                                      let errorTitle = "Instabilidade Temporária / Erro de IA";
                                      let cleanMsg = aiError;
                                      let bgClass = "bg-red-50/50 border-red-200";
                                      let textClass = "text-red-950 font-bold";
                                      let subTextClass = "text-red-700 font-medium";
                                      let iconColor = "text-red-600 bg-red-100";

                                      if (isProjectBlock) {
                                        errorTitle = "Chave Rejeitada pelo Google (Erro 403)";
                                        cleanMsg = aiError.replace('BLOQUEIO_DE_PROJETO_USUARIO: ', '').replace('BLOQUEIO_DE_PROJETO: ', '');
                                        bgClass = "bg-amber-50/80 border-amber-200";
                                        textClass = "text-amber-950 font-bold";
                                        subTextClass = "text-amber-800 font-medium";
                                        iconColor = "text-amber-700 bg-amber-100";
                                      } else if (isLimitZero) {
                                        errorTitle = "Limite de Cota Escasso (Limite 0)";
                                        cleanMsg = aiError.replace('LIMITE_ZERO_USUARIO: ', '').replace('LIMITE_ZERO: ', '');
                                        bgClass = "bg-orange-50/80 border-orange-200";
                                        textClass = "text-orange-950 font-bold";
                                        subTextClass = "text-orange-850 font-medium";
                                        iconColor = "text-orange-700 bg-orange-100";
                                      } else if (isQuota) {
                                        errorTitle = "Limite de Cota por Minuto Atingido";
                                        cleanMsg = aiError.replace('LIMITE_DE_COTA_USUARIO: ', '').replace('LIMITE_DE_COTA: ', '');
                                        bgClass = "bg-amber-50/40 border-amber-100";
                                        textClass = "text-amber-900 font-bold";
                                        subTextClass = "text-amber-800 font-medium";
                                        iconColor = "text-amber-600 bg-amber-50";
                                      }

                                      return (
                                        <motion.div
                                          key="error"
                                          initial={{ opacity: 0, scale: 0.95 }}
                                          animate={{ opacity: 1, scale: 1 }}
                                          className={`h-auto min-h-[350px] flex flex-col items-center justify-center p-8 text-center gap-5 rounded-[2.5rem] border shadow-sm ${bgClass}`}
                                        >
                                          <div className={`h-14 w-14 rounded-full flex items-center justify-center ${iconColor} shadow-sm animate-pulse`}>
                                            <AlertTriangle className="h-6 w-6" />
                                          </div>
                                          <div className="max-w-md">
                                            <h3 className={`text-base font-black mb-1.5 uppercase tracking-wider ${textClass}`}>{errorTitle}</h3>
                                            <p className={`text-xs leading-relaxed mb-4 ${subTextClass}`}>
                                              {cleanMsg}
                                            </p>
                                            
                                            {(isProjectBlock || isLimitZero) && (
                                              <div className="bg-white/95 p-5 rounded-2xl border border-stone-200 shadow-sm text-left mt-3">
                                                <p className="text-xs text-stone-900 font-extrabold mb-1.5 flex items-center gap-1.5">
                                                  <span>💡</span> Como resolver de graça e usar sem limites:
                                                </p>
                                                <p className="text-[11px] text-stone-700 leading-relaxed mb-2">
                                                  O painel de testes utiliza um projeto gratuito global do Gemini criado automaticamente. Para evitar bloqueios do Google, você pode gerar sua própria chave de forma 100% gratuita.
                                                </p>
                                                <ol className="list-decimal list-inside text-[10.5px] text-stone-600 space-y-1 leading-normal">
                                                  <li>Acesse o site oficial <a href="https://aistudio.google.com" target="_blank" rel="noopener noreferrer" className="text-indigo-600 underline font-bold">aistudio.google.com</a></li>
                                                  <li>Crie uma chave de API (<strong>Get API Key</strong>)</li>
                                                  <li>Abra o menu de <strong>Configurações &gt; Secrets</strong> do AI Studio (no canto inferior ou seletor de variáveis do painel da plataforma) e insira uma variável chamada <code>GEMINI_API_KEY</code> com o valor da sua nova chave.</li>
                                                </ol>
                                              </div>
                                            )}
                                          </div>
                                        </motion.div>
                                      );
                                    })()
                                  ) : aiSuggestion ? (
                                    <motion.div
                                      key="suggestion"
                                      initial={{ opacity: 0, scale: 0.98 }}
                                      animate={{ opacity: 1, scale: 1 }}
                                      className="space-y-8"
                                    >
                                      <div className="bg-[#FAF9F6] rounded-[2.5rem] p-10 border border-natural-border relative group shadow-sm transition-all hover:shadow-md">
                                        <Zap className="absolute top-8 right-8 h-8 w-8 text-amber-500/10" />
                                        <h4 className="text-[11px] font-black text-amber-600 uppercase tracking-[0.3em] mb-8 flex items-center gap-2">
                                            <div className="w-8 h-px bg-amber-600/30"></div>
                                            Copiloto de Vendas
                                        </h4>
                                        <p className="text-2xl text-natural-text leading-relaxed font-serif italic mb-10 selection:bg-amber-100">
                                          "{aiSuggestion}"
                                        </p>
                                        <div className="flex gap-4">
                                          <Button 
                                            className="flex-1 bg-natural-accent hover:bg-natural-accent-dark text-white rounded-full h-16 gap-4 font-bold text-base shadow-2xl shadow-natural-accent/30 transition-all hover:scale-[1.02] active:scale-95"
                                            onClick={() => {
                                              openWhatsApp(selectedLead.phoneNumber, aiSuggestion);
                                              logInteraction(aiSuggestion, 'outbound');
                                            }}
                                          >
                                            <Send className="h-6 w-6" /> ENVIAR VIA WHATSAPP
                                          </Button>
                                          <Button 
                                            variant="outline" 
                                            className="rounded-full h-16 w-16 border-natural-border text-natural-accent hover:bg-white hover:border-natural-accent transition-colors"
                                            onClick={() => {
                                              navigator.clipboard.writeText(aiSuggestion);
                                              alert("Pronto para colar!");
                                            }}
                                          >
                                            <FileText className="h-7 w-7" />
                                          </Button>
                                        </div>

                                        <div className="mt-10 pt-10 border-t border-natural-border/50">
                                            <div className="flex items-center justify-between mb-4">
                                                <label className="text-[10px] font-black text-natural-light uppercase tracking-widest">Refinar tom ou conteúdo</label>
                                                <Badge variant="outline" className="text-[9px] bg-white">Ctrl + Enter</Badge>
                                            </div>
                                            <div className="flex gap-3">
                                              <Input 
                                                 placeholder="Ex: Refaça com menos texto / foque no agendamento..."
                                                 value={refinementText}
                                                 onChange={(e) => setRefinementText(e.target.value)}
                                                 onKeyDown={(e) => {
                                                   if (e.key === 'Enter' && refinementText) {
                                                     generateAiSuggestion('Ajuste de mensagem', refinementText);
                                                   }
                                                 }}
                                                 className="h-14 rounded-full bg-white border-natural-border text-base flex-1 px-8 shadow-inner focus:ring-natural-accent"
                                              />
                                              <Button 
                                                 size="icon" 
                                                 disabled={!refinementText || isAiLoading}
                                                 onClick={() => generateAiSuggestion('Ajuste de mensagem', refinementText)}
                                                 className="h-14 w-14 rounded-full bg-natural-accent text-white shadow-lg transition-transform active:scale-90"
                                               >
                                                <Zap className="h-6 w-6" />
                                              </Button>
                                            </div>
                                        </div>
                                      </div>
                                    </motion.div>
                                  ) : (
                                    <div className="h-[350px] flex flex-col items-center justify-center gap-6 bg-natural-card-bg rounded-[2.5rem] border-2 border-dashed border-natural-border text-natural-muted shadow-inner">
                                      <div className="h-20 w-20 rounded-full bg-white flex items-center justify-center shadow-sm border border-natural-border">
                                        <MessageSquare className="h-10 w-10 opacity-20" />
                                      </div>
                                      <div className="text-center">
                                        <p className="text-sm font-bold uppercase tracking-widest text-natural-light mb-1">Aguardando Comando</p>
                                        <p className="text-xs text-natural-muted font-medium">Escolha um objetivo ao lado para iniciar a estratégia.</p>
                                      </div>
                                    </div>
                                  )}
                                </AnimatePresence>
                              </div>

                              <div className="space-y-8">
                                <div className="space-y-4">
                                  <h4 className="text-[11px] font-black text-natural-light uppercase tracking-[0.2em] mb-4">Objetivos Sugeridos</h4>
                                  <div className="grid grid-cols-1 gap-3">
                                    <Button 
                                      variant="outline" 
                                      className="group justify-between h-14 rounded-[1.25rem] text-sm font-bold border-natural-border hover:bg-natural-accent hover:text-white transition-all shadow-sm" 
                                      onClick={() => generateAiSuggestion('Prosseguir na venda')}
                                      disabled={isAiLoading}
                                    >
                                        <span>🚀 FOCAR NA VENDA</span>
                                        <Zap className="h-4 w-4 opacity-0 group-hover:opacity-100 transition-opacity" />
                                    </Button>
                                    <Button 
                                      variant="outline" 
                                      className="group justify-between h-14 rounded-[1.25rem] text-sm font-bold border-natural-border hover:bg-indigo-600 hover:text-white transition-all shadow-sm" 
                                      onClick={() => generateAiSuggestion('Agendar reunião')}
                                      disabled={isAiLoading}
                                    >
                                        <span>📅 AGENDAR REUNIÃO</span>
                                        <Calendar className="h-4 w-4 opacity-0 group-hover:opacity-100 transition-opacity" />
                                    </Button>
                                    <Button 
                                      variant="outline" 
                                      className="group justify-between h-14 rounded-[1.25rem] text-sm font-bold border-natural-border hover:bg-amber-600 hover:text-white transition-all shadow-sm" 
                                      onClick={() => generateAiSuggestion('Superar objeção')}
                                      disabled={isAiLoading}
                                    >
                                        <span>🎯 QUEBRAR OBJEÇÃO</span>
                                        <Filter className="h-4 w-4 opacity-0 group-hover:opacity-100 transition-opacity" />
                                    </Button>
                                    <Button 
                                      variant="outline" 
                                      className="group justify-between h-14 rounded-[1.25rem] text-sm font-bold border-natural-border hover:bg-stone-800 hover:text-white transition-all shadow-sm" 
                                      onClick={() => getFirstMessage(selectedLead)}
                                      disabled={isAiLoading}
                                    >
                                        <span>👋 MENSAGEM INICIAL</span>
                                        <Zap className="h-4 w-4 opacity-0 group-hover:opacity-100 transition-opacity" />
                                    </Button>
                                    <Button 
                                      variant="ghost" 
                                      className="justify-center h-12 rounded-[1.25rem] text-[10px] font-black text-red-500 hover:bg-red-50 tracking-[0.15em] border border-red-100 border-dashed" 
                                      onClick={() => generateAiSuggestion('Reativar contato parado há 24h')}
                                      disabled={isAiLoading}
                                    >
                                        TEMPO PARADO +24H? REATIVAR IA
                                    </Button>
                                  </div>
                                </div>

                                <div className="p-8 bg-natural-card-bg rounded-[2.5rem] border border-natural-border shadow-inner">
                                  <h4 className="text-[11px] font-black text-natural-light uppercase tracking-[0.2em] mb-6">Mover Lead no Funil</h4>
                                  <div className="grid grid-cols-1 gap-3">
                                   <Button 
                                     size="sm" 
                                     variant={selectedLead.status === 'meeting_scheduled' ? 'default' : 'outline'} 
                                     className={`h-14 rounded-2xl font-black text-[11px] uppercase tracking-[0.2em] transition-all shadow-lg ${
                                       selectedLead.status === 'meeting_scheduled' 
                                         ? 'bg-indigo-600 text-white shadow-indigo-200 ring-4 ring-indigo-50 border-indigo-600' 
                                         : 'text-indigo-600 border-indigo-100 bg-white hover:bg-indigo-50'
                                     }`} 
                                     onClick={() => handleUpdateStatus(selectedLead.id, 'meeting_scheduled')}
                                   >
                                     <Calendar className="h-4 w-4 mr-2" /> REUNIÃO AGENDADA
                                   </Button>
                                   <Button 
                                     size="sm" 
                                     variant={selectedLead.status === 'converted' ? 'default' : 'outline'} 
                                     className={`h-14 rounded-2xl font-black text-[11px] uppercase tracking-[0.2em] transition-all shadow-lg ${
                                       selectedLead.status === 'converted' 
                                         ? 'bg-emerald-600 text-white shadow-emerald-200 ring-4 ring-emerald-50 border-emerald-600' 
                                         : 'text-emerald-700 border-emerald-100 bg-white hover:bg-emerald-50'
                                     }`} 
                                     onClick={() => handleUpdateStatus(selectedLead.id, 'converted')}
                                   >
                                     <CheckCircle2 className="h-4 w-4 mr-2" /> FECHOU CONTRATO
                                   </Button>
                                   <div className="grid grid-cols-2 gap-3 mt-2">
                                      <Button 
                                        size="sm" 
                                        variant={selectedLead.status === 'following_up' ? 'default' : 'outline'} 
                                        className={`h-12 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all ${
                                          selectedLead.status === 'following_up' 
                                            ? 'bg-amber-100 text-amber-700 border-amber-300' 
                                            : 'text-amber-700 border-amber-100 bg-amber-50/30 hover:bg-amber-50'
                                        }`} 
                                        onClick={() => handleUpdateStatus(selectedLead.id, 'following_up')}
                                      >
                                        FOLLOW-UP
                                      </Button>
                                      <Button 
                                        size="sm" 
                                        variant={selectedLead.status === 'contacted' ? 'default' : 'outline'} 
                                        className={`h-12 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all ${
                                          selectedLead.status === 'contacted' 
                                            ? 'bg-natural-accent text-white shadow-natural-accent/20 border-natural-accent' 
                                            : 'text-natural-light border-natural-border bg-white hover:bg-stone-50'
                                        }`} 
                                        onClick={() => handleUpdateStatus(selectedLead.id, 'contacted')}
                                      >
                                        CONTATADO
                                      </Button>
                                   </div>
                                   <Button 
                                     size="sm" 
                                     variant={selectedLead.status === 'blacklist' ? 'default' : 'outline'} 
                                     className={`h-10 rounded-xl font-black text-[9px] uppercase tracking-widest mt-2 border-red-50 ${
                                       selectedLead.status === 'blacklist' 
                                         ? 'bg-red-600 text-white shadow-lg shadow-red-200' 
                                         : 'text-red-300 bg-white hover:bg-red-50 hover:text-red-500'
                                     }`} 
                                     onClick={() => handleUpdateStatus(selectedLead.id, 'blacklist')}
                                   >
                                     BLACKLIST (NÃO MANDAR NADA)
                                   </Button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </TabsContent>

                          <TabsContent value="history" className="animate-in fade-in duration-500">
                             <div className="grid lg:grid-cols-3 gap-10">
                                <div className="lg:col-span-2 space-y-6 max-h-[600px] overflow-auto pr-6 custom-scrollbar">
                                  {interactions.length === 0 ? (
                                    <div className="h-[300px] flex flex-col items-center justify-center text-natural-muted bg-natural-card-bg rounded-[2.5rem] border-2 border-dashed border-natural-border">
                                      <Clock className="h-12 w-12 opacity-10 mb-4" />
                                      <p className="text-sm font-bold uppercase tracking-widest opacity-30">Sem registros históricos</p>
                                    </div>
                                  ) : interactions.map((i, idx) => (
                                    <div key={idx} className={`flex flex-col ${i.type === 'outbound' ? 'items-end' : 'items-start'}`}>
                                      <div className={`max-w-[85%] rounded-[1.5rem] p-6 shadow-sm border ${
                                        i.type === 'outbound' ? 'bg-natural-accent text-white rounded-tr-none border-natural-accent' : 
                                        i.type === 'inbound' ? 'bg-white text-natural-text rounded-tl-none border-natural-border' : 
                                        'bg-stone-50 text-stone-400 text-xs italic border-stone-100'
                                      }`}>
                                        <p className="text-base leading-relaxed">{i.content}</p>
                                        <div className={`text-[10px] mt-4 font-bold opacity-60 tracking-wider uppercase flex items-center gap-2 ${i.type === 'outbound' ? 'justify-end' : 'justify-start'}`}>
                                          <Clock className="h-3 w-3" />
                                          {i.timestamp ? format(i.timestamp.toDate(), 'HH:mm - d MMM', { locale: ptBR }) : 'Pendente...'}
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>

                                <div className="space-y-6">
                                   <Card className="rounded-[2rem] border-natural-border bg-natural-card-bg shadow-sm overflow-hidden p-6">
                                      <h4 className="text-[11px] font-black text-natural-light uppercase tracking-[0.2em] mb-6 italic">Registrar Atividade</h4>
                                      <Textarea 
                                        placeholder="O que aconteceu no WhatsApp? A IA usará isso de contexto..."
                                        className="bg-white border-natural-border p-5 rounded-2xl resize-none focus-visible:ring-natural-accent text-sm min-h-[180px] text-natural-text shadow-inner"
                                        id="interactionInputPopup"
                                      />
                                      <div className="grid grid-cols-2 gap-3 mt-4">
                                          <Button variant="outline" className="h-12 rounded-xl text-[10px] font-bold uppercase tracking-widest border-natural-border bg-white hover:bg-stone-50" onClick={() => {
                                            const input = document.getElementById('interactionInputPopup') as HTMLTextAreaElement;
                                            if (input.value) { logInteraction(input.value, 'inbound'); input.value = ''; }
                                          }}>CLIENTE DISSE</Button>
                                          <Button variant="outline" className="h-12 rounded-xl text-[10px] font-bold uppercase tracking-widest border-natural-border bg-white hover:bg-stone-50" onClick={() => {
                                            const input = document.getElementById('interactionInputPopup') as HTMLTextAreaElement;
                                            if (input.value) { logInteraction(input.value, 'outbound'); input.value = ''; }
                                          }}>EU RESPONDI</Button>
                                      </div>
                                   </Card>
                                </div>
                             </div>
                          </TabsContent>

                          <TabsContent value="info" className="animate-in fade-in duration-500">
                             <div className="grid lg:grid-cols-2 gap-10 bg-[#FAF9F6] p-12 rounded-[3rem] border border-natural-border">
                                <div className="space-y-8">
                                   <div className="group">
                                      <label className="text-[11px] font-black text-natural-light uppercase tracking-[0.3em] block mb-3 opacity-50">DADOS DE IDENTIFICAÇÃO</label>
                                      <div className="space-y-6">
                                         <div>
                                            <p className="text-[10px] font-bold text-natural-light uppercase tracking-widest mb-1">NOME SOCIAL</p>
                                            <p className="font-serif text-3xl font-light">{selectedLead.name || 'Anônimo'}</p>
                                         </div>
                                         <div>
                                            <p className="text-[10px] font-bold text-natural-light uppercase tracking-widest mb-1">CONEXÃO WHATSAPP</p>
                                            <p className="font-mono text-xl tracking-tight text-natural-accent">{selectedLead.phoneNumber}</p>
                                         </div>
                                         <div>
                                            <p className="text-[10px] font-bold text-natural-light uppercase tracking-widest mb-1">CATEGORIA / NICHO</p>
                                            <Badge className="px-4 py-1 rounded-full bg-natural-accent/10 text-natural-accent border-natural-accent/20 capitalize font-bold text-xs">{selectedLead.niche || 'Geral'}</Badge>
                                         </div>
                                      </div>
                                   </div>
                                </div>
                                <div className="space-y-8">
                                   <div>
                                      <label className="text-[11px] font-black text-natural-light uppercase tracking-[0.3em] block mb-3 opacity-50">ORIGEM E MÉTRICAS</label>
                                      <div className="space-y-6">
                                         <div className="p-6 bg-white rounded-2xl border border-natural-border shadow-sm">
                                            <p className="text-[10px] font-bold text-natural-light uppercase tracking-widest mb-1">CANAL DE CAPTAÇÃO</p>
                                            <p className="text-base font-bold italic text-natural-text">"{selectedLead.source}"</p>
                                         </div>
                                         <div className="flex justify-between items-center px-4 py-2 bg-stone-50 rounded-xl border border-stone-100">
                                            <p className="text-[10px] font-bold text-natural-light uppercase tracking-widest">REGISTRADO EM</p>
                                            <p className="text-xs font-medium">{selectedLead.createdAt ? format(new Date(selectedLead.createdAt), "d 'de' MMMM, yyyy", { locale: ptBR }) : '-'}</p>
                                         </div>
                                         <div className="grid grid-cols-2 gap-3 pt-4">
                                            {selectedLead.instagram && (
                                              <Button variant="outline" className="h-11 rounded-xl text-[10px] font-bold uppercase tracking-widest border-stone-200 bg-white" onClick={() => window.open(selectedLead.instagram, '_blank')}>INSTAGRAM</Button>
                                            )}
                                            {selectedLead.facebook && (
                                              <Button variant="outline" className="h-11 rounded-xl text-[10px] font-bold uppercase tracking-widest border-stone-200 bg-white" onClick={() => window.open(selectedLead.facebook, '_blank')}>FACEBOOK</Button>
                                            )}
                                         </div>
                                      </div>
                                   </div>
                                </div>
                             </div>

                             <div className="space-y-8 pt-12 border-t border-natural-border mt-12 mb-12 relative">
                                <div className="mb-2 flex justify-between items-end">
                                   <div>
                                     <h4 className="text-[11px] font-black text-natural-light uppercase tracking-[0.3em] block mb-1">NOTAS ESTRATÉGICAS / CONTEXTO ADICIONAL</h4>
                                     <p className="text-xs text-natural-muted">Adicione detalhes sobre o cliente (ex: "é dono de padaria", "está com pressa") para a IA usar no texto.</p>
                                   </div>
                                   {saveIndicator === 'saved' && (
                                     <motion.div 
                                       initial={{ opacity: 0, y: 5 }}
                                       animate={{ opacity: 1, y: 0 }}
                                       className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-500 uppercase tracking-widest bg-emerald-50 px-3 py-1 rounded-full border border-emerald-100"
                                     >
                                       <CheckCircle2 className="h-3 w-3" /> Alterações Salvas
                                     </motion.div>
                                   )}
                                </div>
                                <div className="p-8 bg-natural-card-bg rounded-[2.5rem] border border-natural-border shadow-inner">
                                   <Textarea 
                                     placeholder="Escreva aqui observações importantes sobre este lead..." 
                                     className="bg-transparent border-none focus-visible:ring-0 text-base min-h-[120px] resize-none p-0"
                                     value={selectedLead.notes || ''}
                                     onChange={async (e) => {
                                       const newNotes = e.target.value;
                                       setSelectedLead({ ...selectedLead, notes: newNotes });
                                       try {
                                         await updateDoc(doc(db, 'leads', selectedLead.id), { notes: newNotes });
                                         setSaveIndicator('saved');
                                         setTimeout(() => setSaveIndicator('idle'), 2000);
                                       } catch (error) {
                                         console.error("Error saving notes:", error);
                                       }
                                     }}
                                   />
                                </div>
                             </div>

                             <div className="space-y-8 pt-12 border-t border-natural-border mt-12">
                                <div className="flex items-center justify-between mb-2">
                                   <div>
                                      <h4 className="text-[11px] font-black text-natural-light uppercase tracking-[0.3em] block mb-1">CONTEXTO VISUAL PARA IA</h4>
                                      <p className="text-xs text-natural-muted">Anexe prints do perfil ou de anúncios que esse lead viu para a IA personalizar a abordagem.</p>
                                   </div>
                                   {selectedLead.contextImage && (
                                     <Badge className="bg-amber-50 text-amber-600 border-amber-200">
                                       INTELIGÊNCIA VISUAL ATIVA
                                     </Badge>
                                   )}
                                </div>
                                
                                <div className="grid lg:grid-cols-2 gap-8">
                                   <div 
                                     onClick={() => document.getElementById('contextImageInput')?.click()}
                                     className="p-10 bg-natural-card-bg border-2 border-dashed border-natural-border rounded-[2.5rem] flex flex-col items-center justify-center text-center gap-6 group hover:border-natural-accent transition-all hover:bg-white cursor-pointer"
                                   >
                                     <input 
                                       type="file" 
                                       accept="image/*" 
                                       id="contextImageInput" 
                                       className="hidden" 
                                       onChange={handleImageUpload}
                                     />
                                     <div className="h-20 w-20 rounded-[1.5rem] bg-white flex items-center justify-center shadow-sm group-hover:scale-110 group-hover:shadow-xl group-hover:shadow-natural-accent/10 transition-all">
                                       <ImageIcon className="h-10 w-10 text-natural-light group-hover:text-natural-accent" />
                                     </div>
                                     <div className="space-y-2">
                                       <p className="text-base font-bold text-natural-text">Anexar Print ou Anúncio</p>
                                       <p className="text-xs text-natural-muted px-4">A IA analisará o que esse lead está vendo para ser 3x mais assertiva.</p>
                                       <p className="text-[10px] text-natural-accent font-bold mt-2">DICA: VOCÊ PODE DAR CTRL+V AQUI</p>
                                     </div>
                                     <Button 
                                       variant="outline" 
                                       className="rounded-full px-8 h-12 text-[11px] font-black uppercase tracking-[0.2em] border-natural-border hover:bg-natural-accent hover:text-white shadow-sm transition-all"
                                       onClick={(e) => {
                                         e.stopPropagation();
                                         document.getElementById('contextImageInput')?.click();
                                       }}
                                     >
                                       ESCOLHER ARQUIVO
                                     </Button>
                                   </div>
                                   
                                   {selectedLead.contextImage ? (
                                     <div className="relative rounded-[2.5rem] overflow-hidden border-2 border-natural-border h-[320px] group shadow-2xl">
                                       <img src={selectedLead.contextImage} className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110" />
                                       <div className="absolute inset-0 bg-natural-text/60 opacity-0 group-hover:opacity-100 transition-all flex items-center justify-center backdrop-blur-[2px]">
                                         <Button 
                                           variant="destructive" 
                                           className="rounded-full gap-3 px-8 h-12 font-bold shadow-2xl hover:scale-105 active:scale-95 transition-transform"
                                           onClick={async () => {
                                             await updateDoc(doc(db, 'leads', selectedLead.id), { contextImage: deleteField() });
                                             setSelectedLead({ ...selectedLead, contextImage: undefined });
                                           }}
                                         >
                                           <Trash2 className="h-5 w-5" /> REMOVER CONTEXTO
                                         </Button>
                                       </div>
                                       <div className="absolute top-6 left-6 bg-white/90 backdrop-blur px-4 py-2 rounded-full border border-white/20 shadow-xl">
                                         <p className="text-[10px] font-black text-natural-accent uppercase tracking-[0.2em] flex items-center gap-2">
                                           <div className="h-1.5 w-1.5 rounded-full bg-natural-accent animate-pulse"></div>
                                           FEED DE DADOS ATIVO
                                         </p>
                                       </div>
                                     </div>
                                   ) : (
                                     <div className="h-[320px] rounded-[2.5rem] border-2 border-dashed border-natural-border/40 flex flex-col items-center justify-center text-natural-light/30">
                                        <ImageIcon className="h-16 w-16 mb-4 opacity-10" />
                                        <p className="text-[10px] font-bold uppercase tracking-widest">Nenhuma imagem de contexto</p>
                                     </div>
                                   )}
                                </div>
                             </div>
                          </TabsContent>
                        </Tabs>
                      </div>
                    </div>
                  </div>
                )}
              </DialogContent>
          </Dialog>
        </div>
      </>
    ) : (
          <div className="flex-1 flex flex-col">
            <header className="mb-8">
              <h1 className="text-3xl font-serif font-light text-natural-text">Automação de Vendas</h1>
              <p className="text-natural-muted text-sm">Status e treinamento do seu agente de vendas pessoal.</p>
            </header>
            
            <div className="grid md:grid-cols-3 gap-6">
              <Card className="rounded-3xl border-natural-border shadow-sm p-6 bg-white overflow-hidden relative">
                <Zap className="absolute top-[-10px] right-[-10px] h-24 w-24 text-natural-accent/5" />
                <h3 className="text-xs font-bold uppercase tracking-widest text-natural-light mb-4">Cérebro do Agente</h3>
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <span className="text-sm">Contexto do Negócio</span>
                    <Badge variant={appConfig?.businessContext ? 'default' : 'outline'} className={appConfig?.businessContext ? 'bg-emerald-500' : ''}>
                      {appConfig?.businessContext ? 'Treinado' : 'Pendente'}
                    </Badge>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm">Tom de Voz</span>
                    <Badge variant={appConfig?.toneOfVoice ? 'default' : 'outline'} className={appConfig?.toneOfVoice ? 'bg-emerald-500' : ''}>
                      {appConfig?.toneOfVoice ? 'Definido' : 'Pendente'}
                    </Badge>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm">Base de Conhecimento (FAQ)</span>
                    <Badge variant={appConfig?.faq ? 'default' : 'outline'} className={appConfig?.faq ? 'bg-emerald-500' : ''}>
                      {appConfig?.faq ? 'Ativa' : 'Pendente'}
                    </Badge>
                  </div>
                </div>
                <Button variant="link" onClick={() => setIsSettingsOpen(true)} className="mt-6 p-0 text-natural-accent font-bold text-xs uppercase tracking-widest">Abrir Treinamento →</Button>
              </Card>

              <Card className="rounded-3xl border-natural-border shadow-sm p-6 bg-white flex flex-col justify-center items-center text-center">
                <div className="h-12 w-12 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600 mb-4 animate-pulse">
                  <Clock className="h-6 w-6" />
                </div>
                <h4 className="font-bold text-sm mb-1">IA em Tempo Real</h4>
                <p className="text-[10px] text-natural-muted uppercase tracking-tighter">O agente está analisando leads 24h por dia</p>
              </Card>

              <Card className="rounded-3xl border-natural-border shadow-sm p-6 bg-white flex flex-col justify-center items-center text-center">
                <div className="h-12 w-12 rounded-full bg-amber-100 flex items-center justify-center text-amber-600 mb-4">
                  <MessageSquare className="h-6 w-6" />
                </div>
                <h4 className="font-bold text-sm mb-1">{leads.length}</h4>
                <p className="text-[10px] text-natural-muted uppercase tracking-tighter">Leads sendo monitorados</p>
              </Card>
            </div>

            <div className="mt-8 bg-[#5A5A40]/5 rounded-3xl p-8 border border-[#5A5A40]/10 border-dashed">
              <h3 className="font-serif text-xl mb-4">O que o ZapFlow faz agora por você?</h3>
              <div className="grid md:grid-cols-2 gap-8">
                <div className="space-y-2">
                  <h4 className="font-bold text-sm text-natural-accent flex items-center gap-2">
                    <Zap className="h-4 w-4" /> Análise de Perfil
                  </h4>
                  <p className="text-xs text-natural-muted leading-relaxed">
                    Sempre que um novo lead chega (seja do Facebook ou Instagram), a IA já prepara uma sugestão baseada na origem dele.
                  </p>
                </div>
                <div className="space-y-2">
                  <h4 className="font-bold text-sm text-natural-accent flex items-center gap-2">
                    <MessageSquare className="h-4 w-4" /> Sugestão de Fechamento
                  </h4>
                  <p className="text-xs text-natural-muted leading-relaxed">
                    Dentro do chat do lead, você tem botões de ação (Venda, Reunião, Objeção). Clique e a IA escreve por você.
                  </p>
                </div>
                <div className="space-y-2">
                  <h4 className="font-bold text-sm text-natural-accent flex items-center gap-2">
                    <Plus className="h-4 w-4" /> Memória do Negócio
                  </h4>
                  <p className="text-xs text-natural-muted leading-relaxed">
                    Tudo que você salvou em "Configurações" serve de "cérebro". A IA nunca vai inventar informações que você não autorizou.
                  </p>
                </div>
                <div className="space-y-2">
                  <h4 className="font-bold text-sm text-natural-accent flex items-center gap-2">
                    <ExternalLink className="h-4 w-4" /> Link Direto WhatsApp
                  </h4>
                  <p className="text-xs text-natural-muted leading-relaxed">
                    A automação gera a mensagem e abre seu WhatsApp Web ou APP com um clique, poupando tempo de digitar.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Edit Lead Dialog */}
      <Dialog open={isEditModalOpen} onOpenChange={setIsEditModalOpen}>
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>Editar Lead</DialogTitle>
          </DialogHeader>
          {editingLead && (
            <form onSubmit={handleEditLead} className="space-y-4 pt-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Nome (Opcional)</label>
                  <Input name="name" defaultValue={editingLead.name} placeholder="Ex: Maria Silva" className="rounded-xl" />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-natural-text font-bold uppercase">NICHO</label>
                  <select name="niche" defaultValue={editingLead.niche} required className="flex h-10 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
                    <option value="beleza">Beleza / Estética Fem</option>
                    <option value="barbearia">Barbearia</option>
                    <option value="alimentacao">Alimentação</option>
                    <option value="outro">Outro Nicho</option>
                  </select>
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Descreva o Nicho (Se escolheu 'Outro')</label>
                <Input name="customNiche" defaultValue={editingLead.customNiche} placeholder="Ex: Fotografia, Advocacia..." className="rounded-xl" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">WhatsApp (DDI + DDD + Número)</label>
                <Input name="phoneNumber" defaultValue={editingLead.phoneNumber} placeholder="Ex: +55 11 999..." required className="rounded-xl" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Origem</label>
                <Input name="source" defaultValue={editingLead.source} placeholder="Ex: Grupo Facebook - Marketing" required className="rounded-xl" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Instagram (Link)</label>
                  <Input name="instagram" defaultValue={editingLead.instagram} placeholder="Ex: instagram.com/user" className="rounded-xl" />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Facebook (Link)</label>
                  <Input name="facebook" defaultValue={editingLead.facebook} placeholder="Ex: facebook.com/user" className="rounded-xl" />
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" type="button" onClick={() => setIsEditModalOpen(false)} className="flex-1 rounded-xl">Cancelar</Button>
                <Button type="submit" className="flex-1 bg-emerald-600 hover:bg-emerald-700 rounded-xl">Salvar Alterações</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Schedule Meeting Dialog */}
      <Dialog open={isScheduleDialogOpen} onOpenChange={setIsScheduleDialogOpen}>
        <DialogContent className="rounded-3xl max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-indigo-600" />
              Agendar Reunião
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-6 pt-4">
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-natural-light uppercase tracking-widest">Data</label>
                <Input 
                  type="date" 
                  className="rounded-xl h-12" 
                  value={meetingDate}
                  onChange={(e) => setMeetingDate(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-natural-light uppercase tracking-widest">Horário</label>
                <Input 
                  type="time" 
                  className="rounded-xl h-12" 
                  value={meetingTime}
                  onChange={(e) => setMeetingTime(e.target.value)}
                />
              </div>
            </div>
            <Button 
              className="w-full h-14 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
              onClick={confirmMeetingSchedule}
            >
              Confirmar e Abrir Google Agenda
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={isDeleteModalOpen} onOpenChange={setIsDeleteModalOpen}>
        <DialogContent className="sm:max-w-[400px] border-none shadow-2xl rounded-[2.5rem] p-10 bg-white">
          <div className="flex flex-col items-center text-center">
            <div className="h-20 w-20 bg-red-50 rounded-[1.5rem] flex items-center justify-center mb-6 shadow-sm">
              <Trash2 className="h-10 w-10 text-red-500" />
            </div>
            <h3 className="text-2xl font-serif font-bold text-natural-text mb-2">Excluir Lead?</h3>
            <p className="text-sm text-natural-muted mb-8 leading-relaxed px-4">
              Você está prestes a remover <span className="font-bold text-natural-text">{leadToDelete?.name || leadToDelete?.phoneNumber}</span>. 
              Esta ação é definitiva e apagará todo o histórico.
            </p>
            
            <div className="flex flex-col w-full gap-3">
              <Button 
                variant="destructive" 
                className="rounded-full h-14 font-bold text-[11px] uppercase tracking-[0.2em] shadow-xl shadow-red-500/20 hover:scale-[1.02] active:scale-[0.98] transition-all"
                onClick={confirmDeleteLead}
              >
                Confirmar Exclusão
              </Button>
              <Button 
                variant="ghost" 
                className="rounded-full h-14 font-bold text-[11px] uppercase tracking-[0.2em] text-natural-light hover:bg-natural-bg"
                onClick={() => setIsDeleteModalOpen(false)}
              >
                Manter Lead
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
