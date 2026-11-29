const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    transcricao: {
      type: 'STRING',
      description: 'Transcrição fiel, limpa e pontuada de tudo que foi falado no áudio em português.',
    },
    tarefas: {
      type: 'ARRAY',
      description: 'Lista de tarefas ou anotações extraídas do áudio (pelo menos 1 item).',
      items: {
        type: 'OBJECT',
        properties: {
          titulo: {
            type: 'STRING',
            description: 'Título curto, claro e objetivo da tarefa ou anotação (máximo 70 caracteres).',
          },
          descricao: {
            type: 'STRING',
            description: 'Resumo claro e organizado da tarefa com o contexto importante falado.',
          },
          detalhes: {
            type: 'ARRAY',
            description: 'Lista de pontos específicos citados (endereços, nomes, valores, documentos, subitens).',
            items: { type: 'STRING' },
          },
          data: {
            type: 'STRING',
            description: 'Data de referência no formato YYYY-MM-DD. Se não citar data, usar a data de hoje informada.',
          },
          horario: {
            type: 'STRING',
            description: 'Horário no formato HH:MM (24h) apenas se mencionado no áudio; caso contrário string vazia "".',
          },
          importancia: {
            type: 'STRING',
            enum: ['alta', 'media', 'baixa'],
            description: 'Nível de importância inferido pelo que foi falado e pelo tom de urgência.',
          },
          categoria: {
            type: 'STRING',
            description: 'Uma categoria curta em português (ex: Casa, Saúde, Contas, Família, Trabalho, Compras, Pessoal).',
          },
        },
        required: ['titulo', 'descricao', 'detalhes', 'data', 'horario', 'importancia', 'categoria'],
      },
    },
  },
  required: ['transcricao', 'tarefas'],
};

function buildPrompt(today, weekday, timeNow, includeJsonFormat = false) {
  const jsonSpec = includeJsonFormat
    ? `\n\nResponda EXCLUSIVAMENTE com um objeto JSON válido neste formato exato:
{
  "transcricao": "texto fiel e pontuado em português",
  "tarefas": [
    {
      "titulo": "título curto (máx 70 caracteres)",
      "descricao": "resumo claro com o contexto importante",
      "detalhes": ["detalhe 1", "detalhe 2"],
      "data": "YYYY-MM-DD",
      "horario": "HH:MM ou string vazia",
      "importancia": "alta | media | baixa",
      "categoria": "Casa | Saúde | Contas | Família | Compras | Trabalho | Pessoal | Outro"
    }
  ]
}`
    : '';

  return `Você é um assistente pessoal brasileiro muito cuidadoso, especializado em transformar falas informais (inclusive com pausas e trocas de raciocínio) em tarefas e anotações organizadas para um calendário.

Contexto temporal atual do usuário:
- Data de hoje: ${today} (${weekday})
- Horário atual: ${timeNow}

Instruções importantes:
1. No campo "transcricao", mantenha o texto fiel, limpo e bem pontuado em português do Brasil.
2. Extraia TODAS as tarefas, compromissos ou anotações mencionados. Se a pessoa mudar de ideia no meio da fala (ex: "na terça... não, melhor quinta"), considere a decisão FINAL. Se falar de 2 ou mais assuntos distintos, crie um item separado em "tarefas" para cada um.
3. Converta expressões relativas de tempo usando a data de hoje (${today}, ${weekday}):
   - "hoje" -> ${today}
   - "amanhã", "depois de amanhã", "na sexta", "semana que vem", "dia 15", "ontem" -> calcule a data exata YYYY-MM-DD.
   - Se nenhuma data for mencionada, use ${today}.
4. Só preencha "horario" (HH:MM, formato 24h) se um horário específico for mencionado. Caso contrário, deixe "".
5. Classifique "importancia" como:
   - "alta": urgente, médico/saúde, vencimento de conta, prazo fixo crítico ou quando enfatizar que é muito importante.
   - "media": tarefa comum importante do dia a dia.
   - "baixa": ideia, lembrete leve, anotação sem pressa.
6. Coloque detalhes práticos (nomes, endereços, telefones, valores, itens para levar/comprar, observações) na lista "detalhes".
7. Escreva sempre em português do Brasil claro, simples e acolhedor.${jsonSpec}`;
}

function normalizeTasks(parsed, fallbackDate, fallbackTranscript = '') {
  const validDate = (d) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : fallbackDate);
  const validTime = (t) => (typeof t === 'string' && /^\d{2}:\d{2}$/.test(t) ? t : '');
  const validImportance = (imp) => (['alta', 'media', 'baixa'].includes(imp) ? imp : 'media');

  const transcricao =
    typeof parsed?.transcricao === 'string' && parsed.transcricao.trim()
      ? parsed.transcricao.trim()
      : String(fallbackTranscript || '').trim();

  const rawTasks =
    Array.isArray(parsed?.tarefas) && parsed.tarefas.length > 0
      ? parsed.tarefas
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

  const tarefas = rawTasks.map((t) => ({
    titulo: String(t.titulo || 'Tarefa sem título').trim().slice(0, 120),
    descricao: String(t.descricao || '').trim(),
    detalhes: Array.isArray(t.detalhes)
      ? t.detalhes.map((item) => String(item).trim()).filter(Boolean)
      : [],
    data: validDate(t.data),
    horario: validTime(t.horario),
    importancia: validImportance(t.importancia),
    categoria: String(t.categoria || 'Pessoal').trim().slice(0, 30),
  }));

  return { transcricao, tarefas };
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

// ---------- MOTOR 1 (RECOMENDADO): GROQ WHISPER TURBO + LLAMA 3.3 (~1.5 a 3s) ----------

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

async function structureWithGroq(groqKey, transcript, safeToday, safeWeekday, safeTimeNow) {
  const primaryModel = (process.env.GROQ_LLM_MODEL || 'llama-3.3-70b-versatile').trim();
  const modelsToTry = Array.from(new Set([primaryModel, 'llama-3.1-8b-instant']));
  const systemPrompt = buildPrompt(safeToday, safeWeekday, safeTimeNow, true);

  let lastErr = null;
  for (const model of modelsToTry) {
    try {
      const res = await fetchWithTimeout(
        'https://api.groq.com/openai/v1/chat/completions',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${groqKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            temperature: 0.15,
            max_tokens: 1500,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: systemPrompt },
              {
                role: 'user',
                content: `Organize em JSON a seguinte transcrição de voz:\n"""\n${transcript.slice(0, 12000)}\n"""`,
              },
            ],
          }),
        },
        18000
      );

      if (!res.ok) {
        const errText = await res.text();
        lastErr = new Error(`Groq LLM (${model}) HTTP ${res.status}: ${errText.slice(0, 300)}`);
        continue;
      }

      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content;
      if (!content) {
        lastErr = new Error(`Groq LLM (${model}) retornou vazio`);
        continue;
      }

      return { parsed: JSON.parse(content), modelUsed: model };
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr || new Error('Falha ao organizar texto com Groq');
}

async function analyzeWithGroq({ groqKey, audioBase64, cleanMime, textNote, safeToday, safeWeekday, safeTimeNow }) {
  const t0 = Date.now();
  let transcript = String(textNote || '').trim();

  if (audioBase64) {
    transcript = await transcribeWithGroq(groqKey, audioBase64, cleanMime);
    if (!transcript) {
      throw new Error('Não consegui identificar fala nesse áudio. Tente falar um pouco mais perto do microfone.');
    }
  }
  const tTranscribe = Date.now() - t0;

  try {
    const { parsed, modelUsed } = await structureWithGroq(
      groqKey,
      transcript,
      safeToday,
      safeWeekday,
      safeTimeNow
    );
    const totalMs = Date.now() - t0;
    console.log(`Groq OK (whisper=${tTranscribe}ms, llm=${modelUsed}, total=${totalMs}ms)`);
    return normalizeTasks(parsed, safeToday, transcript);
  } catch (llmErr) {
    // Resgate automático: mesmo se o LLM falhar, devolve a transcrição pronta para não perder a gravação!
    console.error('Groq LLM falhou, usando resgate com transcrição:', llmErr?.message || llmErr);
    return normalizeTasks({}, safeToday, transcript);
  }
}

// ---------- MOTOR 2 (FALLBACK): GEMINI ----------

function buildGenerationConfig(thinkingConfig) {
  const cfg = {
    temperature: 0.2,
    maxOutputTokens: 1600,
    responseMimeType: 'application/json',
    responseSchema: RESPONSE_SCHEMA,
  };
  if (thinkingConfig) {
    cfg.thinkingConfig = thinkingConfig;
  }
  return cfg;
}

async function analyzeWithGemini({ apiKey, audioBase64, cleanMime, textNote, safeToday, safeWeekday, safeTimeNow }) {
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
      text: `Texto ditado/anotado pelo usuário:\n"""\n${String(textNote).slice(0, 8000)}\n"""`,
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
      25000
    );

    if (res.ok) {
      const elapsedMs = Date.now() - t0;
      console.log(`Gemini OK (${model}, ${audioBase64 ? 'audio' : 'text'}) in ${elapsedMs}ms`);
      const geminiData = await res.json();
      const textOutput = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!textOutput) {
        throw new Error('A IA não retornou resposta legível. Tente novamente.');
      }
      return normalizeTasks(JSON.parse(textOutput), safeToday, textNote || '');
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

// ---------- HANDLER PRINCIPAL ----------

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
        const result = await analyzeWithGroq({
          groqKey,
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
        // Se também houver Gemini configurado, tenta como plano B rápido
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
    });
    res.status(200).json(result);
  } catch (err) {
    const isAbort = err?.name === 'AbortError';
    console.error('Erro em /api/analyze-audio:', err?.message || err);
    res.status(isAbort ? 504 : 502).json({
      error: isAbort
        ? 'A IA demorou demais para responder (pico de uso). Configure a chave gratuita do Groq (GROQ_API_KEY) para respostas em ~2 segundos.'
        : err?.message || 'Não foi possível analisar o áudio agora.',
    });
  }
}
