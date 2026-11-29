const WEEKDAYS_PT = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    transcricao: {
      type: 'STRING',
      description: 'Transcrição fiel, limpa e pontuada de tudo que foi falado em português.',
    },
    tarefas: {
      type: 'ARRAY',
      description: 'Lista de TODAS as tarefas ou anotações separadas extraídas da fala.',
      items: {
        type: 'OBJECT',
        properties: {
          titulo: {
            type: 'STRING',
            description: 'Título curto e claro de ação (3 a 7 palavras, ex: "Pagar conta de luz").',
          },
          descricao: {
            type: 'STRING',
            description: 'Resumo organizado apenas desta tarefa específica.',
          },
          detalhes: {
            type: 'ARRAY',
            description: 'Lista de pontos práticos apenas desta tarefa (nomes, valores, endereços, itens).',
            items: { type: 'STRING' },
          },
          data: {
            type: 'STRING',
            description: 'Data exata desta tarefa no formato YYYY-MM-DD.',
          },
          horario: {
            type: 'STRING',
            description: 'Horário HH:MM (24h) apenas se mencionado para esta tarefa; senão "".',
          },
          importancia: {
            type: 'STRING',
            enum: ['alta', 'media', 'baixa'],
            description: 'Nível de importância desta tarefa específica.',
          },
          categoria: {
            type: 'STRING',
            description: 'Categoria curta: Casa, Saúde, Contas, Família, Compras, Trabalho, Pessoal ou Outro.',
          },
        },
        required: ['titulo', 'descricao', 'detalhes', 'data', 'horario', 'importancia', 'categoria'],
      },
    },
  },
  required: ['transcricao', 'tarefas'],
};

function formatDateKeyUTC(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildCalendarLookup(todayStr) {
  const [y, m, d] = todayStr.split('-').map(Number);
  const base = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  const lines = [];
  for (let offset = -2; offset <= 14; offset++) {
    const dt = new Date(base.getTime() + offset * 86400000);
    const key = formatDateKeyUTC(dt);
    const dow = WEEKDAYS_PT[dt.getUTCDay()];
    let tag = '';
    if (offset === -2) tag = ' (Anteontem)';
    else if (offset === -1) tag = ' (Ontem)';
    else if (offset === 0) tag = ' (HOJE)';
    else if (offset === 1) tag = ' (Amanhã)';
    else if (offset === 2) tag = ' (Depois de amanhã)';
    lines.push(`- ${key} = ${dow}${tag}`);
  }
  return lines.join('\n');
}

function buildPrompt(today, weekday, timeNow, includeJsonFormat = false) {
  const calendarTable = buildCalendarLookup(today);
  const jsonExample = includeJsonFormat
    ? `

EXEMPLO DE COMO SEPARAR UM ÁUDIO COM VÁRIAS TAREFAS:
Entrada falada: "Oi, deixa eu anotar aqui... amanhã às 9 horas preciso levar o exame de sangue no cardiologista, isso é muito importante não posso esquecer de levar a carteirinha do convênio. Ah, e na quarta-feira... não, melhor quinta, tenho que pagar a conta de água. Também quando der, sem pressa, comprar um vaso de flor pra sala."
Saída JSON esperada:
{
  "transcricao": "Amanhã às 9 horas preciso levar o exame de sangue no cardiologista, é muito importante e não posso esquecer a carteirinha do convênio. Na quinta-feira tenho que pagar a conta de água. Também, sem pressa, comprar um vaso de flor para a sala.",
  "tarefas": [
    {
      "titulo": "Ir ao cardiologista",
      "descricao": "Consulta no cardiologista para levar o exame de sangue.",
      "detalhes": ["Levar exame de sangue", "Levar carteirinha do convênio"],
      "data": "<data de amanhã YYYY-MM-DD>",
      "horario": "09:00",
      "importancia": "alta",
      "categoria": "Saúde"
    },
    {
      "titulo": "Pagar conta de água",
      "descricao": "Efetuar o pagamento da conta de água.",
      "detalhes": [],
      "data": "<data da próxima quinta YYYY-MM-DD>",
      "horario": "",
      "importancia": "media",
      "categoria": "Contas"
    },
    {
      "titulo": "Comprar vaso de flor",
      "descricao": "Comprar um vaso de flor para a sala quando tiver tempo.",
      "detalhes": ["Para a sala"],
      "data": "${today}",
      "horario": "",
      "importancia": "baixa",
      "categoria": "Casa"
    }
  ]
}

Responda EXCLUSIVAMENTE com um objeto JSON válido contendo as chaves "transcricao" e "tarefas" (sem texto antes ou depois).`
    : '';

  return `Você é um assistente pessoal brasileiro especialista em organizar áudios falados do dia a dia em tarefas limpas e separadas para um calendário.

CONTEXTO TEMPORAL:
- Hoje é: ${today} (${weekday}), horário atual: ${timeNow}
- Tabela exata de datas (USE ESTA TABELA para nunca errar o dia da semana):
${calendarTable}

REGRAS OBRIGATÓRIAS:
1. SEPARE CADA TAREFA: Se a pessoa mencionou 2, 3 ou mais compromissos, compras, pagamentos, ligações ou anotações diferentes — mesmo falando tudo junto num único áudio — crie UM item separado no array "tarefas" para CADA um deles! NUNCA junte assuntos diferentes na mesma tarefa.
2. TÍTULO CURTO E COM SENTIDO: Cada "titulo" deve ser uma ação clara e curta (3 a 7 palavras, ex: "Marcar retorno no dentista", "Pagar boleto do condomínio", "Comprar remédio na farmácia"). NUNCA copie frases soltas ou o começo do áudio como título.
3. DATAS CORRETAS POR TAREFA: Cada tarefa tem sua própria "data" (YYYY-MM-DD) baseada na tabela acima. Se a pessoa se corrigir no meio da frase ("terça... quer dizer, quinta"), use a decisão FINAL. Se uma tarefa específica não tiver data citada, use ${today}.
4. HORÁRIO: Só preencha "horario" ("HH:MM" em 24h) se houver horário falado para aquela tarefa; caso contrário deixe "".
5. IMPORTÂNCIA (avalie tarefa por tarefa):
   - "alta": urgente, médico/saúde, prazo crítico, vencimento importante ou quando a pessoa enfatizar ("muito importante", "urgente", "não posso esquecer", "prioridade").
   - "media": compromisso ou tarefa comum importante do dia a dia.
   - "baixa": ideia, lembrete leve, "quando der", "sem pressa", anotação simples.
6. DESCRIÇÃO E DETALHES: Coloque em "descricao" um resumo claro apenas daquela tarefa (não cole o áudio inteiro em todas as tarefas!). Coloque itens práticos (nomes, valores, endereços, documentos, lista de compras) em "detalhes".
7. TRANSCRIÇÃO: No campo "transcricao" da raiz do JSON, coloque o texto completo, fiel e bem pontuado de todo o áudio.${jsonExample}`;
}

function stripAccents(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function normalizeImportance(val) {
  const clean = stripAccents(val);
  if (clean.includes('alt') || clean.includes('urg') || clean.includes('high') || clean.includes('critic')) {
    return 'alta';
  }
  if (clean.includes('baix') || clean.includes('lev') || clean.includes('low') || clean.includes('pouca')) {
    return 'baixa';
  }
  return 'media';
}

function normalizeTime(val) {
  const s = String(val || '').trim();
  const match = s.match(/^(\d{1,2})[:hH](\d{2})?/);
  if (!match) return '';
  const hh = Number(match[1]);
  const mm = Number(match[2] || '0');
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return '';
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function normalizeDate(val, fallbackDate) {
  const s = String(val || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return fallbackDate;
}

function extractJsonObject(rawText) {
  const cleaned = String(rawText || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('JSON inválido retornado pela IA');
  }
}

function normalizeTasks(parsed, fallbackDate, fallbackTranscript = '', warning = '') {
  const transcricao =
    typeof parsed?.transcricao === 'string' && parsed.transcricao.trim()
      ? parsed.transcricao.trim()
      : String(fallbackTranscript || '').trim();

  const candidateList = Array.isArray(parsed?.tarefas)
    ? parsed.tarefas
    : Array.isArray(parsed?.tasks)
      ? parsed.tasks
      : Array.isArray(parsed)
        ? parsed
        : [];

  const rawTasks =
    candidateList.length > 0
      ? candidateList
      : [
          {
            titulo: transcricao ? transcricao.slice(0, 68) : 'Nova anotação por áudio',
            descricao: transcricao,
            detalhes: [],
            data: fallbackDate,
            horario: '',
            importancia: 'media',
            categoria: 'Pessoal',
          },
        ];

  const tarefas = rawTasks.map((t) => {
    const rawDetails = t.detalhes ?? t.details ?? [];
    const detalhes = Array.isArray(rawDetails)
      ? rawDetails.map((item) => String(item).trim()).filter(Boolean)
      : typeof rawDetails === 'string' && rawDetails.trim()
        ? rawDetails.split('\n').map((s) => s.trim()).filter(Boolean)
        : [];

    return {
      titulo: String(t.titulo || t.title || 'Tarefa sem título').trim().slice(0, 120),
      descricao: String(t.descricao || t.description || '').trim(),
      detalhes,
      data: normalizeDate(t.data || t.date, fallbackDate),
      horario: normalizeTime(t.horario || t.time),
      importancia: normalizeImportance(t.importancia || t.priority || t.relevancia),
      categoria: String(t.categoria || t.category || 'Pessoal').trim().slice(0, 30),
    };
  });

  const out = { transcricao, tarefas };
  if (warning) out.warning = warning;
  return out;
}

function mimeToFilename(mimeType) {
  const m = String(mimeType || '').toLowerCase();
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return 'audio.m4a';
  if (m.includes('mpeg') || m.includes('mp3')) return 'audio.mp3';
  if (m.includes('ogg') || m.includes('opus')) return 'audio.ogg';
  if (m.includes('wav')) return 'audio.wav';
  if (m.includes('flac')) return 'audio.flac';
  return 'audio.webm';
}

function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

// ---------- MOTOR 1: GROQ WHISPER TURBO + LLAMA 3.3 (~1.5 a 3s) ----------

async function transcribeWithGroq(groqKey, audioBase64, cleanMime) {
  const audioBuffer = Buffer.from(audioBase64, 'base64');
  const filename = mimeToFilename(cleanMime);
  const form = new FormData();
  form.append('file', new Blob([audioBuffer], { type: cleanMime || 'audio/webm' }), filename);
  form.append('model', (process.env.GROQ_WHISPER_MODEL || 'whisper-large-v3-turbo').trim());
  form.append('language', 'pt');
  form.append('response_format', 'json');
  form.append('temperature', '0');

  const res = await fetchWithTimeout(
    'https://api.groq.com/openai/v1/audio/transcriptions',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${groqKey}` },
      body: form,
    },
    22000
  );

  if (!res.ok) {
    const errText = await res.text();
    const err = new Error(`Groq Whisper HTTP ${res.status}: ${errText.slice(0, 300)}`);
    err.status = res.status;
    throw err;
  }

  const data = await res.json();
  return String(data?.text || '').trim();
}

let cachedGroqModels = null;
let cachedGroqModelsAt = 0;

function scoreGroqChatModel(id) {
  const s = id.toLowerCase();
  let score = 0;
  if (s.includes('llama-4-maverick')) score += 100;
  else if (s.includes('llama-4-scout')) score += 95;
  else if (s.includes('llama-4')) score += 90;
  else if (s.includes('gpt-oss-120b')) score += 88;
  else if (s.includes('kimi-k2')) score += 85;
  else if (s.includes('qwen3') || s.includes('qwen-3')) score += 82;
  else if (s.includes('llama-3.3') || s.includes('70b')) score += 80;
  else if (s.includes('gpt-oss-20b')) score += 75;
  else if (s.includes('qwen')) score += 70;
  else if (s.includes('llama')) score += 60;
  else if (s.includes('gemma')) score += 55;
  else score += 40;

  if (s.includes('instruct') || s.includes('versatile')) score += 8;
  if (s.includes('compound')) score -= 30;
  if (s.includes('instant') || s.includes('mini') || s.includes('8b')) score -= 5;
  return score;
}

async function discoverGroqChatModels(groqKey) {
  const envModel = (process.env.GROQ_LLM_MODEL || '').trim();
  const now = Date.now();

  if (!cachedGroqModels || now - cachedGroqModelsAt > 10 * 60 * 1000) {
    try {
      const res = await fetchWithTimeout(
        'https://api.groq.com/openai/v1/models',
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${groqKey}` },
        },
        8000
      );
      if (res.ok) {
        const json = await res.json();
        const nonChatRe = /whisper|guard|tts|speech|audio|orpheus|playai|embed|rerank|moderation|safeguard|batched|allam/i;
        const activeChat = (json?.data || [])
          .filter((m) => m && m.id && m.active !== false && !nonChatRe.test(m.id))
          .map((m) => m.id)
          .sort((a, b) => scoreGroqChatModel(b) - scoreGroqChatModel(a));

        if (activeChat.length > 0) {
          cachedGroqModels = activeChat;
          cachedGroqModelsAt = now;
          console.log('Groq active chat models:', activeChat.slice(0, 6).join(', '));
        }
      }
    } catch (err) {
      console.error('Não foi possível listar modelos do Groq:', err?.message || err);
    }
  }

  const fallbacks = [
    'meta-llama/llama-4-scout-17b-16e-instruct',
    'meta-llama/llama-4-maverick-17b-128e-instruct',
    'openai/gpt-oss-120b',
    'openai/gpt-oss-20b',
    'qwen/qwen3-32b',
  ];

  const list = [];
  if (envModel) list.push(envModel);
  if (cachedGroqModels) list.push(...cachedGroqModels);
  list.push(...fallbacks);
  return Array.from(new Set(list)).slice(0, 5);
}

async function structureWithGroq(groqKey, transcript, safeToday, safeWeekday, safeTimeNow) {
  const modelsToTry = await discoverGroqChatModels(groqKey);
  const systemPrompt = buildPrompt(safeToday, safeWeekday, safeTimeNow, true);

  let lastErr = null;
  for (const model of modelsToTry) {
    for (const useJsonMode of [true, false]) {
      try {
        const payload = {
          model,
          temperature: 0.1,
          max_tokens: 2800,
          messages: [
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: `Analise cuidadosamente a transcrição abaixo, separe TODAS as tarefas/assuntos distintos com suas datas, horários, relevâncias e títulos curtos e claros, e responda APENAS em JSON:\n"""\n${transcript.slice(0, 14000)}\n"""`,
            },
          ],
        };
        if (useJsonMode) {
          payload.response_format = { type: 'json_object' };
        }

        const res = await fetchWithTimeout(
          'https://api.groq.com/openai/v1/chat/completions',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${groqKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
          },
          15000
        );

        if (!res.ok) {
          const errText = await res.text();
          console.error(`Groq LLM (${model}, jsonMode=${useJsonMode}) HTTP ${res.status}:`, errText.slice(0, 300));
          lastErr = new Error(`Groq LLM (${model}) HTTP ${res.status}`);
          // Se o modelo não existe (404) ou sem acesso (403), pula direto para o próximo modelo
          if (res.status === 404 || res.status === 403 || res.status === 429) {
            break;
          }
          // Se for 400 por causa de response_format, tenta sem jsonMode na próxima volta
          continue;
        }

        const data = await res.json();
        const content = data?.choices?.[0]?.message?.content;
        if (!content) {
          lastErr = new Error(`Groq LLM (${model}) retornou vazio`);
          continue;
        }

        const parsed = extractJsonObject(content);
        return { parsed, modelUsed: model };
      } catch (err) {
        console.error(`Groq LLM (${model}) falhou:`, err?.message || err);
        lastErr = err;
        break;
      }
    }
  }

  throw lastErr || new Error('Falha ao organizar texto com Groq');
}

// ---------- MOTOR 2: GEMINI (TEXTO RÁPIDO OU ÁUDIO FALLBACK) ----------

function buildGenerationConfig(thinkingConfig) {
  const cfg = {
    temperature: 0.15,
    maxOutputTokens: 2800,
    responseMimeType: 'application/json',
    responseSchema: RESPONSE_SCHEMA,
  };
  if (thinkingConfig) {
    cfg.thinkingConfig = thinkingConfig;
  }
  return cfg;
}

async function analyzeWithGemini({
  apiKey,
  audioBase64,
  cleanMime,
  textNote,
  safeToday,
  safeWeekday,
  safeTimeNow,
  timeoutMs = 20000,
}) {
  const parts = [{ text: buildPrompt(safeToday, safeWeekday, safeTimeNow, false) }];

  if (audioBase64) {
    parts.push({
      inline_data: {
        mime_type: cleanMime,
        data: audioBase64,
      },
    });
  } else {
    parts.push({
      text: `Analise cuidadosamente a transcrição abaixo e separe TODAS as tarefas distintas com suas datas, relevâncias e títulos claros:\n"""\n${String(textNote).slice(0, 14000)}\n"""`,
    });
  }

  const rawModel = (process.env.GEMINI_MODEL || 'gemini-3.8-flash').trim();
  const model = rawModel.replace(/^models\//i, '') || 'gemini-3.8-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const isGemini3 = /^gemini-3/i.test(model);
  const attempts = isGemini3
    ? [{ thinkingLevel: 'minimal' }, { thinkingBudget: 0 }, null]
    : [{ thinkingBudget: 0 }, null];

  const t0 = Date.now();
  let lastRes = null;
  let lastErrText = '';

  for (const thinkingConfig of attempts) {
    const res = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: buildGenerationConfig(thinkingConfig),
        }),
      },
      timeoutMs
    );

    if (res.ok) {
      const elapsedMs = Date.now() - t0;
      console.log(`Gemini OK (${model}, ${audioBase64 ? 'audio' : 'text'}) in ${elapsedMs}ms`);
      const geminiData = await res.json();
      const textOutput = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!textOutput) {
        throw new Error('A IA não retornou resposta legível. Tente novamente.');
      }
      return normalizeTasks(extractJsonObject(textOutput), safeToday, textNote || '');
    }

    lastRes = res;
    lastErrText = await res.text();
    if (res.status === 400 && /thinking/i.test(lastErrText)) {
      continue;
    }
    break;
  }

  const err = new Error(`Gemini API error (${model}): ${lastErrText.slice(0, 300)}`);
  err.status = lastRes?.status || 502;
  throw err;
}

// ---------- PIPELINE COMPLETO ----------

async function runGroqPipeline({ groqKey, geminiKey, audioBase64, cleanMime, textNote, safeToday, safeWeekday, safeTimeNow }) {
  const t0 = Date.now();
  let transcript = String(textNote || '').trim();

  if (audioBase64) {
    transcript = await transcribeWithGroq(groqKey, audioBase64, cleanMime);
    if (!transcript) {
      throw new Error('Não consegui identificar fala nesse áudio. Tente falar um pouco mais perto do microfone.');
    }
  }
  const tTranscribe = Date.now() - t0;

  // 1) Tenta organizar com Groq Llama (rápido e estruturado)
  try {
    const { parsed, modelUsed } = await structureWithGroq(
      groqKey,
      transcript,
      safeToday,
      safeWeekday,
      safeTimeNow
    );
    const totalMs = Date.now() - t0;
    const normalized = normalizeTasks(parsed, safeToday, transcript);
    console.log(
      `Groq OK (whisper=${tTranscribe}ms, llm=${modelUsed}, tarefas=${normalized.tarefas.length}, total=${totalMs}ms)`
    );
    return normalized;
  } catch (groqLlmErr) {
    console.error('Groq LLM falhou, tentando fallback Gemini só texto:', groqLlmErr?.message || groqLlmErr);

    // 2) Plano B: Gemini APENAS no texto já transcrito (muito mais rápido que áudio!)
    if (geminiKey) {
      try {
        return await analyzeWithGemini({
          apiKey: geminiKey,
          audioBase64: null,
          cleanMime: '',
          textNote: transcript,
          safeToday,
          safeWeekday,
          safeTimeNow,
          timeoutMs: 14000,
        });
      } catch (gemErr) {
        console.error('Fallback Gemini texto também falhou:', gemErr?.message || gemErr);
      }
    }

    // 3) Resgate: devolve transcrição intacta com aviso transparente
    return normalizeTasks(
      {},
      safeToday,
      transcript,
      'A transcrição do áudio funcionou, mas a organização automática falhou neste instante. Você pode ajustar os campos abaixo ou adicionar outras tarefas.'
    );
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método não permitido' });
    return;
  }

  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();

  if (!groqKey && !geminiKey) {
    res.status(503).json({
      error: 'Configure GROQ_API_KEY (recomendado, ~2s) ou GEMINI_API_KEY nas variáveis da Vercel.',
      code: 'MISSING_API_KEY',
    });
    return;
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const { audioBase64, mimeType, textNote, today, weekday, timeNow } = body;

    const safeToday =
      typeof today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(today)
        ? today
        : new Date().toISOString().slice(0, 10);
    const safeWeekday = typeof weekday === 'string' && weekday ? weekday : 'hoje';
    const safeTimeNow = typeof timeNow === 'string' && timeNow ? timeNow : '12:00';

    if (!audioBase64 && !textNote) {
      res.status(400).json({ error: 'Envie um áudio ou texto para análise.' });
      return;
    }

    const cleanMime = String(mimeType || 'audio/webm').split(';')[0].trim();

    if (groqKey) {
      try {
        const result = await runGroqPipeline({
          groqKey,
          geminiKey,
          audioBase64,
          cleanMime,
          textNote,
          safeToday,
          safeWeekday,
          safeTimeNow,
        });
        res.status(200).json(result);
        return;
      } catch (groqErr) {
        console.error('Erro no Groq:', groqErr?.message || groqErr);
        if (!geminiKey) {
          const isAuth = groqErr?.status === 401 || groqErr?.status === 403;
          const isRate = groqErr?.status === 429;
          res.status(isRate ? 429 : 502).json({
            error: isAuth
              ? 'Verifique se a chave GROQ_API_KEY na Vercel está correta.'
              : isRate
                ? 'Limite momentâneo do Groq atingido. Aguarde alguns segundos e tente novamente.'
                : groqErr?.message || 'Não foi possível transcrever o áudio agora.',
          });
          return;
        }
      }
    }

    const result = await analyzeWithGemini({
      apiKey: geminiKey,
      audioBase64,
      cleanMime,
      textNote,
      safeToday,
      safeWeekday,
      safeTimeNow,
      timeoutMs: 25000,
    });
    res.status(200).json(result);
  } catch (err) {
    const isAbort = err?.name === 'AbortError';
    console.error('Erro em /api/analyze-audio:', err?.message || err);
    res.status(isAbort ? 504 : 502).json({
      error: isAbort
        ? 'A IA demorou demais para responder. Tente novamente em alguns segundos.'
        : err?.message || 'Não foi possível analisar o áudio agora.',
    });
  }
}
