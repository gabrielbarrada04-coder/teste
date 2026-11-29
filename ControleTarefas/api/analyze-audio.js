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

function buildPrompt(today, weekday, timeNow) {
  return `Você é um assistente pessoal brasileiro muito cuidadoso, especializado em transformar áudios do dia a dia em tarefas e anotações organizadas para um calendário.

Contexto temporal atual do usuário:
- Data de hoje: ${today} (${weekday})
- Horário atual: ${timeNow}

Instruções importantes:
1. Transcreva fielmente tudo o que foi falado no áudio no campo "transcricao", corrigindo apenas hesitações óbvias e colocando pontuação natural em português do Brasil.
2. Extraia TODAS as tarefas, compromissos ou anotações mencionados. Se a pessoa falar de 2 ou mais assuntos distintos no mesmo áudio, crie um item separado em "tarefas" para cada um. Se for apenas um assunto ou registro/anotação, crie 1 item.
3. Converta expressões relativas de tempo usando a data de hoje (${today}, ${weekday}):
   - "hoje" -> ${today}
   - "amanhã", "depois de amanhã", "na sexta", "semana que vem", "dia 15", "ontem" (se for um registro passado) -> calcule a data exata YYYY-MM-DD.
   - Se nenhuma data for mencionada, use ${today}.
4. Só preencha "horario" (HH:MM) se o áudio mencionar um horário específico (ex: "às 14h", "meio-dia", "9 e meia"). Caso contrário, deixe "".
5. Classifique "importancia" como:
   - "alta": urgente, médico/saúde, vencimento de conta, prazo fixo crítico ou quando a pessoa enfatizar que é muito importante/não pode esquecer.
   - "media": tarefa comum importante do dia a dia.
   - "baixa": ideia, lembrete leve, anotação sem pressa.
6. Coloque detalhes práticos (nomes, endereços, telefones, valores, itens para levar/comprar, observações) na lista "detalhes" para que nada se perca.
7. Escreva sempre em português do Brasil claro, simples e acolhedor.`;
}

function normalizeTasks(parsed, fallbackDate) {
  const validDate = (d) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : fallbackDate);
  const validTime = (t) => (typeof t === 'string' && /^\d{2}:\d{2}$/.test(t) ? t : '');
  const validImportance = (imp) => (['alta', 'media', 'baixa'].includes(imp) ? imp : 'media');

  const transcricao = typeof parsed.transcricao === 'string' ? parsed.transcricao.trim() : '';
  const rawTasks = Array.isArray(parsed.tarefas) && parsed.tarefas.length > 0
    ? parsed.tarefas
    : [{
        titulo: transcricao ? transcricao.slice(0, 65) : 'Nova anotação por áudio',
        descricao: transcricao,
        detalhes: [],
        data: fallbackDate,
        horario: '',
        importancia: 'media',
        categoria: 'Pessoal',
      }];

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

async function callGeminiFast(endpoint, model, parts) {
  const isGemini3 = /^gemini-3/i.test(model);
  const attempts = isGemini3
    ? [{ thinkingLevel: 'minimal' }, { thinkingBudget: 0 }, null]
    : [{ thinkingBudget: 0 }, null];

  let lastRes = null;
  let lastErrText = '';

  for (const thinkingConfig of attempts) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: buildGenerationConfig(thinkingConfig),
      }),
    });

    if (res.ok) return { ok: true, res };

    const errText = await res.text();
    lastRes = res;
    lastErrText = errText;

    // Se o modelo rejeitou apenas o formato do thinkingConfig (HTTP 400), tenta a próxima variação
    if (res.status === 400 && /thinking/i.test(errText)) {
      continue;
    }
    break;
  }

  return { ok: false, res: lastRes, errText: lastErrText };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método não permitido' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(503).json({
      error: 'A chave GEMINI_API_KEY ainda não foi configurada no servidor.',
      code: 'MISSING_API_KEY',
    });
    return;
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const { audioBase64, mimeType, textNote, today, weekday, timeNow } = body;

    const safeToday = typeof today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(today)
      ? today
      : new Date().toISOString().slice(0, 10);
    const safeWeekday = typeof weekday === 'string' && weekday ? weekday : 'hoje';
    const safeTimeNow = typeof timeNow === 'string' && timeNow ? timeNow : '12:00';

    if (!audioBase64 && !textNote) {
      res.status(400).json({ error: 'Envie um áudio ou texto para análise.' });
      return;
    }

    const cleanMime = String(mimeType || 'audio/webm').split(';')[0].trim();
    const parts = [{ text: buildPrompt(safeToday, safeWeekday, safeTimeNow) }];

    if (audioBase64) {
      parts.push({
        inline_data: {
          mime_type: cleanMime,
          data: audioBase64,
        },
      });
    } else if (textNote) {
      parts.push({
        text: `Texto ditado/anotado pelo usuário:\n"""\n${String(textNote).slice(0, 8000)}\n"""`,
      });
    }

    const rawModel = (process.env.GEMINI_MODEL || 'gemini-3.8-flash').trim();
    const model = rawModel.replace(/^models\//i, '') || 'gemini-3.8-flash';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const t0 = Date.now();
    const result = await callGeminiFast(endpoint, model, parts);
    const elapsedMs = Date.now() - t0;

    if (!result.ok) {
      const geminiRes = result.res;
      const errText = result.errText;
      let friendly = 'Não foi possível analisar com a IA agora.';
      if (geminiRes.status === 429) {
        friendly = 'Limite momentâneo da API gratuita do Gemini atingido. Aguarde alguns segundos e tente novamente.';
      } else if (geminiRes.status === 400 || geminiRes.status === 403) {
        friendly = 'Verifique se a chave GEMINI_API_KEY está correta e ativa no Google AI Studio.';
      }
      console.error(`Gemini API error (${model}, ${elapsedMs}ms):`, geminiRes.status, errText);
      res.status(geminiRes.status === 429 ? 429 : 502).json({
        error: friendly,
        details: errText.slice(0, 400),
      });
      return;
    }

    console.log(`Gemini OK (${model}, ${audioBase64 ? 'audio' : 'text'}) in ${elapsedMs}ms`);
    const geminiData = await result.res.json();
    const textOutput = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!textOutput) {
      res.status(502).json({ error: 'A IA não retornou resposta legível. Tente gravar novamente falando mais perto do microfone.' });
      return;
    }

    const parsed = JSON.parse(textOutput);
    const normalized = normalizeTasks(parsed, safeToday);

    res.status(200).json(normalized);
  } catch (err) {
    console.error('Erro em /api/analyze-audio:', err);
    res.status(500).json({
      error: 'Ocorreu um erro interno ao processar o áudio.',
      details: err?.message || String(err),
    });
  }
}
