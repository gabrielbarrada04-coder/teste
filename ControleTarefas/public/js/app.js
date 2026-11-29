import {
  renderDayView,
  renderMonthView,
  renderPeriodTitle,
  renderSearchView,
  renderWeekView,
} from './calendar.js';
import { VoiceRecorder } from './recorder.js';
import { TaskStore } from './storage.js';
import {
  CATEGORIES,
  WEEKDAYS_LONG,
  addDays,
  addMonths,
  blobToBase64,
  escapeHtml,
  formatDuration,
  getCurrentTimeString,
  parseDateKey,
  todayKey,
} from './utils.js';

const store = new TaskStore();

const uiState = {
  view: 'day', // 'day' | 'week' | 'month' | 'search'
  selectedDate: todayKey(),
  filters: {
    query: '',
    importance: 'todas',
    status: 'todas',
  },
  storeState: store.getState(),
  reviewDraft: null, // { transcricao, tarefas: [...] }
  editingTaskId: null,
  isRecording: false,
  isAnalyzing: false,
  bannerDismissed: false,
};

let activeRecorder = null;
let toastTimer = null;

// Elementos principais
const els = {
  authGate: document.getElementById('auth-gate'),
  appShell: document.getElementById('app-shell'),
  googleLoginBtn: document.getElementById('google-login-btn'),
  accountArea: document.getElementById('account-area'),
  modeBanner: document.getElementById('mode-banner'),
  periodBar: document.getElementById('period-bar'),
  periodTitle: document.getElementById('period-title'),
  btnPrev: document.getElementById('btn-prev'),
  btnNext: document.getElementById('btn-next'),
  btnToday: document.getElementById('btn-today'),
  viewContent: document.getElementById('view-content'),
  viewTabs: document.querySelectorAll('[data-view-tab]'),

  // Bottom / action buttons
  btnRecord: document.getElementById('btn-record'),
  btnManual: document.getElementById('btn-manual'),
  btnUploadAudio: document.getElementById('btn-upload-audio'),
  audioFileInput: document.getElementById('audio-file-input'),

  // Modais
  recordModal: document.getElementById('record-modal'),
  recordTimer: document.getElementById('record-timer'),
  recordBars: document.querySelectorAll('#record-visualizer .viz-bar'),
  btnStopRecord: document.getElementById('btn-stop-record'),
  btnCancelRecord: document.getElementById('btn-cancel-record'),

  analyzingModal: document.getElementById('analyzing-modal'),
  analyzingMessage: document.getElementById('analyzing-message'),

  reviewModal: document.getElementById('review-modal'),
  reviewBody: document.getElementById('review-body'),
  btnSaveReview: document.getElementById('btn-save-review'),
  btnCloseReview: document.getElementById('btn-close-review'),

  taskModal: document.getElementById('task-modal'),
  taskModalTitle: document.getElementById('task-modal-title'),
  taskForm: document.getElementById('task-form'),
  btnCloseTask: document.getElementById('btn-close-task'),
  btnDeleteTask: document.getElementById('btn-delete-task'),
  btnAiOrganizeText: document.getElementById('btn-ai-organize-text'),
  transcriptSection: document.getElementById('task-transcript-section'),
  transcriptText: document.getElementById('task-transcript-text'),

  helpModal: document.getElementById('help-modal'),
  btnCloseHelp: document.getElementById('btn-close-help'),

  toast: document.getElementById('toast'),
};

function showToast(message, type = 'info') {
  els.toast.textContent = message;
  els.toast.className = `toast show toast-${type}`;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.remove('show');
  }, 3600);
}

function openModal(el) {
  el.classList.add('open');
  el.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
}

function closeModal(el) {
  el.classList.remove('open');
  el.setAttribute('aria-hidden', 'true');
  const anyOpen = document.querySelector('.modal-backdrop.open');
  if (!anyOpen) document.body.classList.remove('modal-open');
}

function renderAccountArea() {
  const { mode, user } = uiState.storeState;
  if (mode === 'firebase' && user) {
    const firstName = (user.displayName || user.email || 'Conta').split(' ')[0];
    els.accountArea.innerHTML = `
      <div class="account-pill">
        <span class="sync-dot online" title="Sincronizado na nuvem"></span>
        <span class="account-name">${escapeHtml(firstName)}</span>
        <button type="button" class="btn-header-link" data-action="sign-out">Sair</button>
      </div>
    `;
  } else {
    els.accountArea.innerHTML = `
      <button type="button" class="account-pill clickable" data-action="open-help" title="Ver status da nuvem e IA">
        <span class="sync-dot local"></span>
        <span class="account-name">Modo Local</span>
      </button>
    `;
  }
}

function renderBanner() {
  const { mode, aiConfigured, localCount } = uiState.storeState;

  if (mode === 'firebase' && localCount > 0) {
    els.modeBanner.hidden = false;
    els.modeBanner.innerHTML = `
      <div class="banner-inner">
        <span>Você tem <strong>${localCount}</strong> tarefa(s) salva(s) localmente neste aparelho.</span>
        <button type="button" class="btn-banner" data-action="import-local">Enviar para a nuvem</button>
      </div>
    `;
    return;
  }

  if (uiState.bannerDismissed) {
    els.modeBanner.hidden = true;
    return;
  }

  if (mode === 'local' || !aiConfigured) {
    const missing = [];
    if (mode === 'local') missing.push('nuvem (Firebase)');
    if (!aiConfigured) missing.push('IA de áudio (Gemini)');
    els.modeBanner.hidden = false;
    els.modeBanner.innerHTML = `
      <div class="banner-inner">
        <span>Falta configurar: <strong>${missing.join(' e ')}</strong>. Você já pode testar o calendário normalmente.</span>
        <div class="banner-actions">
          <button type="button" class="btn-banner" data-action="open-help">Como configurar</button>
          <button type="button" class="btn-banner-close" data-action="dismiss-banner" aria-label="Fechar aviso">✕</button>
        </div>
      </div>
    `;
    return;
  }

  els.modeBanner.hidden = true;
}

function render() {
  const { mode, user, tasks } = uiState.storeState;

  if (mode === 'loading') {
    els.authGate.hidden = true;
    els.appShell.hidden = false;
    els.viewContent.innerHTML = `<div class="loading-box">Carregando sua agenda...</div>`;
    return;
  }

  if (mode === 'firebase' && !user) {
    els.authGate.hidden = false;
    els.appShell.hidden = true;
    return;
  }

  els.authGate.hidden = true;
  els.appShell.hidden = false;

  renderAccountArea();
  renderBanner();

  // Tabs
  els.viewTabs.forEach((btn) => {
    const active = btn.dataset.viewTab === uiState.view;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });

  // Barra de período
  els.periodBar.hidden = uiState.view === 'search';
  els.periodTitle.textContent = renderPeriodTitle(uiState.view, uiState.selectedDate);
  els.btnToday.hidden = uiState.selectedDate === todayKey();

  // Preservar foco do campo de busca se estiver digitando
  const activeElId = document.activeElement?.id;
  const selStart = document.activeElement?.selectionStart;

  if (uiState.view === 'day') {
    els.viewContent.innerHTML = renderDayView(tasks, uiState.selectedDate);
  } else if (uiState.view === 'week') {
    els.viewContent.innerHTML = renderWeekView(tasks, uiState.selectedDate);
  } else if (uiState.view === 'month') {
    els.viewContent.innerHTML = renderMonthView(tasks, uiState.selectedDate);
  } else {
    els.viewContent.innerHTML = renderSearchView(tasks, uiState.filters);
    if (activeElId === 'search-input') {
      const input = document.getElementById('search-input');
      if (input) {
        input.focus();
        if (typeof selStart === 'number') input.setSelectionRange(selStart, selStart);
      }
    }
  }
}

function stepPeriod(direction) {
  if (uiState.view === 'day') {
    uiState.selectedDate = addDays(uiState.selectedDate, direction);
  } else if (uiState.view === 'week') {
    uiState.selectedDate = addDays(uiState.selectedDate, direction * 7);
  } else if (uiState.view === 'month') {
    uiState.selectedDate = addMonths(uiState.selectedDate, direction);
  }
  render();
}

// ---------- Fluxo de Áudio Contínuo & IA ----------

async function startRecording() {
  if (uiState.isRecording || uiState.isAnalyzing) return;

  els.recordTimer.textContent = '00:00';
  updateVisualizer(0);
  openModal(els.recordModal);

  activeRecorder = new VoiceRecorder({
    onTick: (sec) => {
      els.recordTimer.textContent = formatDuration(sec);
    },
    onLevel: (level) => {
      updateVisualizer(level);
    },
  });

  try {
    await activeRecorder.start();
    uiState.isRecording = true;
  } catch (err) {
    closeModal(els.recordModal);
    activeRecorder = null;
    uiState.isRecording = false;
    showToast(err.message || 'Não foi possível acessar o microfone.', 'error');
  }
}

function updateVisualizer(level) {
  const weights = [0.45, 0.75, 1, 0.85, 0.55];
  els.recordBars.forEach((bar, i) => {
    const h = Math.max(10, Math.round(10 + level * 42 * weights[i % weights.length]));
    bar.style.height = `${h}px`;
  });
}

async function stopRecordingAndAnalyze() {
  if (!activeRecorder) return;
  const recorder = activeRecorder;
  activeRecorder = null;
  uiState.isRecording = false;

  try {
    const result = await recorder.stop();
    closeModal(els.recordModal);
    if (!result) return;
    await analyzeWithAI({ blob: result.blob, mimeType: result.mimeType });
  } catch (err) {
    closeModal(els.recordModal);
    showToast(err.message || 'Erro ao finalizar a gravação.', 'error');
  }
}

function cancelRecording() {
  if (activeRecorder) {
    activeRecorder.cancel();
    activeRecorder = null;
  }
  uiState.isRecording = false;
  closeModal(els.recordModal);
}

async function analyzeWithAI({ blob = null, mimeType = '', textNote = '' }) {
  uiState.isAnalyzing = true;
  els.analyzingMessage.textContent = blob
    ? 'Ouvindo seu áudio e organizando as tarefas...'
    : 'Organizando sua anotação com a IA...';
  openModal(els.analyzingModal);

  try {
    const today = todayKey();
    const weekday = WEEKDAYS_LONG[parseDateKey(today).getDay()];
    const payload = {
      today,
      weekday,
      timeNow: getCurrentTimeString(),
    };

    if (blob) {
      if (blob.size > 4.2 * 1024 * 1024) {
        throw new Error('O áudio ficou muito grande (acima de 4 MB). Tente dividir em áudios menores.');
      }
      payload.audioBase64 = await blobToBase64(blob);
      payload.mimeType = mimeType || blob.type || 'audio/webm';
    } else if (textNote) {
      payload.textNote = textNote;
    }

    const res = await fetch('/api/analyze-audio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (data.code === 'MISSING_API_KEY') {
        closeModal(els.analyzingModal);
        uiState.isAnalyzing = false;
        showToast('Configure sua chave gratuita do Gemini primeiro (veja "Como configurar").', 'error');
        openModal(els.helpModal);
        return;
      }
      throw new Error(data.error || 'Não foi possível analisar com a IA agora.');
    }

    closeModal(els.analyzingModal);
    uiState.isAnalyzing = false;

    openReviewModal({
      transcricao: data.transcricao || textNote || '',
      warning: data.warning || '',
      tarefas: (data.tarefas || []).map((t) => ({
        ...t,
        origem: blob ? 'audio' : 'texto-ia',
      })),
    });
  } catch (err) {
    closeModal(els.analyzingModal);
    uiState.isAnalyzing = false;
    showToast(err.message || 'Erro ao conectar com a IA.', 'error');
  }
}

// ---------- Card de Revisão Rápida ----------

function openReviewModal(draft) {
  uiState.reviewDraft = draft;
  renderReviewCards();
  openModal(els.reviewModal);
}

function renderReviewCards() {
  const draft = uiState.reviewDraft;
  if (!draft) return;

  const warningHtml = draft.warning
    ? `<div class="review-warning" role="alert">⚠️ ${escapeHtml(draft.warning)}</div>`
    : '';

  const summaryHtml =
    draft.tarefas.length > 1
      ? `<div class="review-summary-pill">✨ ${draft.tarefas.length} tarefas separadas automaticamente do seu áudio</div>`
      : '';

  const transcriptHtml = draft.transcricao
    ? `
      <details class="review-transcript" open>
        <summary>🎙️ O que foi entendido no áudio</summary>
        <p>${escapeHtml(draft.transcricao)}</p>
      </details>
    `
    : '';

  const cardsHtml = draft.tarefas
    .map((t, idx) => {
      const detailsText = Array.isArray(t.detalhes) ? t.detalhes.join('\n') : '';
      const catOptions = Array.from(new Set([...CATEGORIES, t.categoria || 'Pessoal']))
        .map(
          (c) =>
            `<option value="${escapeHtml(c)}"${c === (t.categoria || 'Pessoal') ? ' selected' : ''}>${escapeHtml(c)}</option>`
        )
        .join('');

      return `
        <div class="review-card" data-review-idx="${idx}">
          <div class="review-card-head">
            <span class="review-card-num">Tarefa ${idx + 1} de ${draft.tarefas.length}</span>
            ${
              draft.tarefas.length > 1
                ? `<button type="button" class="btn-remove-draft" data-action="remove-draft" data-idx="${idx}">Remover</button>`
                : ''
            }
          </div>

          <label class="field">
            <span>Título da tarefa</span>
            <input type="text" data-draft-field="titulo" value="${escapeHtml(t.titulo)}" required />
          </label>

          <div class="field-row-2">
            <label class="field">
              <span>Data</span>
              <input type="date" data-draft-field="data" value="${escapeHtml(t.data || todayKey())}" required />
            </label>
            <label class="field">
              <span>Horário (opcional)</span>
              <input type="time" data-draft-field="horario" value="${escapeHtml(t.horario || '')}" />
            </label>
          </div>

          <div class="field">
            <span>Importância</span>
            <div class="imp-picker" data-draft-imp="${idx}">
              ${['alta', 'media', 'baixa']
                .map(
                  (lvl) => `
                  <button
                    type="button"
                    class="imp-option imp-${lvl}${t.importancia === lvl ? ' selected' : ''}"
                    data-action="pick-draft-imp"
                    data-idx="${idx}"
                    data-value="${lvl}"
                  >
                    ${lvl === 'alta' ? '🔴 Alta' : lvl === 'media' ? '🟡 Média' : '🟢 Baixa'}
                  </button>
                `
                )
                .join('')}
            </div>
          </div>

          <label class="field">
            <span>Categoria</span>
            <select data-draft-field="categoria">${catOptions}</select>
          </label>

          <label class="field">
            <span>Descrição / Resumo</span>
            <textarea rows="2" data-draft-field="descricao">${escapeHtml(t.descricao || '')}</textarea>
          </label>

          <label class="field">
            <span>Detalhes importantes (um por linha)</span>
            <textarea rows="3" data-draft-field="detalhes" placeholder="Ex: Levar documento&#10;Confirmar endereço">${escapeHtml(detailsText)}</textarea>
          </label>
        </div>
      `;
    })
    .join('');

  const addMoreBtn = `
    <button type="button" class="btn-soft-lg" data-action="add-draft-task">
      + Adicionar outra tarefa deste áudio
    </button>
  `;

  els.reviewBody.innerHTML = `${warningHtml}${summaryHtml}${transcriptHtml}${cardsHtml}${addMoreBtn}`;
  els.btnSaveReview.textContent =
    draft.tarefas.length > 1
      ? `Salvar ${draft.tarefas.length} tarefas no calendário`
      : 'Salvar no calendário';
}

function syncDraftFromDom() {
  if (!uiState.reviewDraft) return;
  const cards = els.reviewBody.querySelectorAll('.review-card');
  cards.forEach((card) => {
    const idx = Number(card.dataset.reviewIdx);
    const target = uiState.reviewDraft.tarefas[idx];
    if (!target) return;

    target.titulo = card.querySelector('[data-draft-field="titulo"]').value.trim();
    target.data = card.querySelector('[data-draft-field="data"]').value || todayKey();
    target.horario = card.querySelector('[data-draft-field="horario"]').value || '';
    target.categoria = card.querySelector('[data-draft-field="categoria"]').value || 'Pessoal';
    target.descricao = card.querySelector('[data-draft-field="descricao"]').value.trim();
    target.detalhes = card
      .querySelector('[data-draft-field="detalhes"]')
      .value.split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
  });
}

async function saveReviewDraft() {
  if (!uiState.reviewDraft) return;
  syncDraftFromDom();

  const valid = uiState.reviewDraft.tarefas.filter((t) => t.titulo);
  if (!valid.length) {
    showToast('Preencha pelo menos um título antes de salvar.', 'error');
    return;
  }

  els.btnSaveReview.disabled = true;
  try {
    const toSave = valid.map((t) => ({
      ...t,
      transcricao: uiState.reviewDraft.transcricao || '',
    }));
    await store.createTasks(toSave);

    const firstDate = toSave[0].data || todayKey();
    uiState.selectedDate = firstDate;
    if (uiState.view === 'search') uiState.view = 'day';

    uiState.reviewDraft = null;
    closeModal(els.reviewModal);
    render();
    showToast(
      toSave.length > 1
        ? `${toSave.length} tarefas salvas no calendário!`
        : 'Tarefa salva no calendário!',
      'success'
    );
  } catch (err) {
    showToast('Erro ao salvar: ' + (err.message || 'tente novamente.'), 'error');
  } finally {
    els.btnSaveReview.disabled = false;
  }
}

// ---------- Modal Manual / Edição ----------

function openTaskModal(task = null, defaultDate = null) {
  uiState.editingTaskId = task ? task.id : null;
  els.taskModalTitle.textContent = task ? 'Detalhes da Tarefa' : 'Nova Anotação';
  els.btnDeleteTask.hidden = !task;
  els.btnAiOrganizeText.hidden = Boolean(task);

  const form = els.taskForm;
  form.elements.titulo.value = task?.titulo || '';
  form.elements.data.value = task?.data || defaultDate || uiState.selectedDate || todayKey();
  form.elements.horario.value = task?.horario || '';
  form.elements.importancia.value = task?.importancia || 'media';
  form.elements.categoria.value = task?.categoria || 'Pessoal';
  form.elements.descricao.value = task?.descricao || '';
  form.elements.detalhes.value = Array.isArray(task?.detalhes) ? task.detalhes.join('\n') : '';

  updateModalImportanceButtons(form.elements.importancia.value);

  if (task?.transcricao) {
    els.transcriptSection.hidden = false;
    els.transcriptText.textContent = task.transcricao;
  } else {
    els.transcriptSection.hidden = true;
    els.transcriptText.textContent = '';
  }

  openModal(els.taskModal);
}

function updateModalImportanceButtons(value) {
  els.taskForm.elements.importancia.value = value;
  els.taskForm.querySelectorAll('[data-modal-imp]').forEach((btn) => {
    btn.classList.toggle('selected', btn.dataset.modalImp === value);
  });
}

async function handleTaskFormSubmit(e) {
  e.preventDefault();
  const form = els.taskForm;
  const payload = {
    titulo: form.elements.titulo.value.trim(),
    data: form.elements.data.value || todayKey(),
    horario: form.elements.horario.value || '',
    importancia: form.elements.importancia.value || 'media',
    categoria: form.elements.categoria.value || 'Pessoal',
    descricao: form.elements.descricao.value.trim(),
    detalhes: form.elements.detalhes.value
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean),
  };

  if (!payload.titulo) {
    showToast('Escreva um título para a tarefa.', 'error');
    return;
  }

  try {
    if (uiState.editingTaskId) {
      await store.updateTask(uiState.editingTaskId, payload);
      showToast('Alterações salvas!', 'success');
    } else {
      await store.createTasks([{ ...payload, origem: 'manual' }]);
      uiState.selectedDate = payload.data;
      showToast('Anotação salva no calendário!', 'success');
    }
    closeModal(els.taskModal);
    render();
  } catch (err) {
    showToast('Erro ao salvar: ' + (err.message || 'tente novamente.'), 'error');
  }
}

async function handleDeleteEditingTask() {
  if (!uiState.editingTaskId) return;
  if (!window.confirm('Tem certeza que deseja apagar esta tarefa?')) return;
  try {
    await store.deleteTask(uiState.editingTaskId);
    closeModal(els.taskModal);
    showToast('Tarefa apagada.', 'info');
  } catch {
    showToast('Não foi possível apagar agora.', 'error');
  }
}

// ---------- Eventos ----------

function bindEvents() {
  // Login Google
  els.googleLoginBtn.addEventListener('click', async () => {
    try {
      await store.signInWithGoogle();
    } catch (err) {
      showToast('Não foi possível entrar com o Google: ' + (err.message || ''), 'error');
    }
  });

  // Abas de visualização
  els.viewTabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.view = btn.dataset.viewTab;
      render();
    });
  });

  // Navegação do calendário
  els.btnPrev.addEventListener('click', () => stepPeriod(-1));
  els.btnNext.addEventListener('click', () => stepPeriod(1));
  els.btnToday.addEventListener('click', () => {
    uiState.selectedDate = todayKey();
    render();
  });

  // Botões principais de captura
  els.btnRecord.addEventListener('click', () => startRecording());
  els.btnManual.addEventListener('click', () => openTaskModal(null, uiState.selectedDate));
  els.btnUploadAudio.addEventListener('click', () => els.audioFileInput.click());

  els.audioFileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await analyzeWithAI({ blob: file, mimeType: file.type || 'audio/mp4' });
  });

  // Controles de gravação
  els.btnStopRecord.addEventListener('click', stopRecordingAndAnalyze);
  els.btnCancelRecord.addEventListener('click', cancelRecording);

  // Revisão da IA
  els.btnSaveReview.addEventListener('click', saveReviewDraft);
  els.btnCloseReview.addEventListener('click', () => {
    uiState.reviewDraft = null;
    closeModal(els.reviewModal);
  });

  els.reviewBody.addEventListener('click', (e) => {
    const impBtn = e.target.closest('[data-action="pick-draft-imp"]');
    if (impBtn && uiState.reviewDraft) {
      syncDraftFromDom();
      const idx = Number(impBtn.dataset.idx);
      uiState.reviewDraft.tarefas[idx].importancia = impBtn.dataset.value;
      renderReviewCards();
      return;
    }

    const remBtn = e.target.closest('[data-action="remove-draft"]');
    if (remBtn && uiState.reviewDraft) {
      syncDraftFromDom();
      const idx = Number(remBtn.dataset.idx);
      uiState.reviewDraft.tarefas.splice(idx, 1);
      renderReviewCards();
      return;
    }

    const addBtn = e.target.closest('[data-action="add-draft-task"]');
    if (addBtn && uiState.reviewDraft) {
      syncDraftFromDom();
      uiState.reviewDraft.tarefas.push({
        titulo: '',
        descricao: '',
        detalhes: [],
        data: uiState.selectedDate || todayKey(),
        horario: '',
        importancia: 'media',
        categoria: 'Pessoal',
        origem: 'audio',
      });
      renderReviewCards();
      els.reviewBody.scrollTop = els.reviewBody.scrollHeight;
    }
  });

  // Form tarefa manual / edição
  els.taskForm.addEventListener('submit', handleTaskFormSubmit);
  els.btnCloseTask.addEventListener('click', () => closeModal(els.taskModal));
  els.btnDeleteTask.addEventListener('click', handleDeleteEditingTask);

  els.taskForm.addEventListener('click', (e) => {
    const impBtn = e.target.closest('[data-modal-imp]');
    if (impBtn) {
      updateModalImportanceButtons(impBtn.dataset.modalImp);
    }
  });

  els.btnAiOrganizeText.addEventListener('click', async () => {
    const text = [
      els.taskForm.elements.titulo.value.trim(),
      els.taskForm.elements.descricao.value.trim(),
      els.taskForm.elements.detalhes.value.trim(),
    ]
      .filter(Boolean)
      .join('\n');

    if (!text) {
      showToast('Escreva ou dite algo na descrição para a IA organizar.', 'error');
      return;
    }
    closeModal(els.taskModal);
    await analyzeWithAI({ textNote: text });
  });

  // Ajuda
  els.btnCloseHelp.addEventListener('click', () => closeModal(els.helpModal));

  // Fechar modais clicando fora (exceto gravação/análise para não perder áudio sem querer)
  [els.taskModal, els.helpModal, els.reviewModal].forEach((modal) => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal(modal);
    });
  });

  // Delegação global de cliques no conteúdo, cabeçalho e banner
  document.addEventListener('click', async (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;

    const action = target.dataset.action;

    if (action === 'toggle-done') {
      const task = uiState.storeState.tasks.find((t) => t.id === target.dataset.taskId);
      if (task) {
        await store.toggleDone(task);
        showToast(task.concluida ? 'Tarefa reaberta.' : 'Tarefa concluída! 🎉', 'success');
      }
      return;
    }

    if (action === 'open-task') {
      const task = uiState.storeState.tasks.find((t) => t.id === target.dataset.taskId);
      if (task) openTaskModal(task);
      return;
    }

    if (action === 'move-today') {
      e.stopPropagation();
      const id = target.dataset.taskId;
      if (id) {
        await store.updateTask(id, { data: todayKey() });
        showToast('Tarefa trazida para hoje!', 'success');
      }
      return;
    }

    if (action === 'quick-add-date') {
      e.stopPropagation();
      openTaskModal(null, target.dataset.date || uiState.selectedDate);
      return;
    }

    if (action === 'select-month-day') {
      uiState.selectedDate = target.dataset.date;
      render();
      return;
    }

    if (action === 'jump-day') {
      uiState.selectedDate = target.dataset.date;
      uiState.view = 'day';
      render();
      return;
    }

    if (action === 'filter-imp') {
      uiState.filters.importance = target.dataset.value;
      render();
      return;
    }

    if (action === 'filter-status') {
      uiState.filters.status = target.dataset.value;
      render();
      return;
    }

    if (action === 'clear-search') {
      uiState.filters.query = '';
      render();
      return;
    }

    if (action === 'open-help') {
      openModal(els.helpModal);
      return;
    }

    if (action === 'dismiss-banner') {
      uiState.bannerDismissed = true;
      render();
      return;
    }

    if (action === 'sign-out') {
      if (window.confirm('Deseja sair da sua conta Google?')) {
        await store.signOut();
      }
      return;
    }

    if (action === 'import-local') {
      const count = await store.importLocalTasksToCloud();
      showToast(`${count} tarefa(s) enviada(s) para a nuvem!`, 'success');
    }
  });

  // Busca em tempo real
  els.viewContent.addEventListener('input', (e) => {
    if (e.target.id === 'search-input') {
      uiState.filters.query = e.target.value;
      render();
    }
  });
}

// Registrar PWA Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

// Inicialização
bindEvents();
store.subscribe((state) => {
  uiState.storeState = state;
  render();
});
store.init();
