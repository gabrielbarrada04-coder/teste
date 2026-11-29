import { addDays, generateId, todayKey } from './utils.js';

const LOCAL_STORAGE_KEY = 'agenda_voz_tasks_v1';
const LOCAL_SEEDED_KEY = 'agenda_voz_seeded_v1';
const FIREBASE_VERSION = '11.6.0';

function createInitialExamples() {
  const today = todayKey();
  return [
    {
      id: generateId(),
      titulo: 'Exemplo: Marcar retorno no médico',
      descricao: 'Ligar para a clínica para confirmar o exame de sangue e agendar retorno.',
      detalhes: ['Levar pedido médico antigo', 'Confirmar se precisa de jejum de 8 horas'],
      data: today,
      horario: '10:00',
      importancia: 'alta',
      categoria: 'Saúde',
      concluida: false,
      transcricao:
        'Preciso lembrar hoje às 10 da manhã de ligar na clínica para marcar o retorno no médico, é bem importante, levar o pedido médico antigo e perguntar se precisa de jejum.',
      origem: 'exemplo',
      criadoEm: Date.now() - 3600_000,
      atualizadoEm: Date.now() - 3600_000,
    },
    {
      id: generateId(),
      titulo: 'Exemplo: Pagar conta de luz',
      descricao: 'Conferir boleto que chegou no e-mail e pagar antes do vencimento.',
      detalhes: ['Verificar valor na fatura'],
      data: addDays(today, 2),
      horario: '',
      importancia: 'media',
      categoria: 'Contas',
      concluida: false,
      transcricao: '',
      origem: 'exemplo',
      criadoEm: Date.now() - 7200_000,
      atualizadoEm: Date.now() - 7200_000,
    },
    {
      id: generateId(),
      titulo: 'Exemplo: Anotação da feira da semana',
      descricao: 'Comprei frutas, legumes e café. O tomate estava com preço ótimo na barraca do fundo.',
      detalhes: ['Banana, maçã e mamão', 'Café torrado na barraca do Sr. João'],
      data: addDays(today, -1),
      horario: '',
      importancia: 'baixa',
      categoria: 'Compras',
      concluida: true,
      transcricao:
        'Ontem fui na feira e comprei frutas, legumes e café. Deixando anotado que o tomate estava ótimo na barraca do fundo.',
      origem: 'exemplo',
      criadoEm: Date.now() - 86400_000,
      atualizadoEm: Date.now() - 86400_000,
    },
  ];
}

function readLocalTasks() {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
    if (!localStorage.getItem(LOCAL_SEEDED_KEY)) {
      const examples = createInitialExamples();
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(examples));
      localStorage.setItem(LOCAL_SEEDED_KEY, '1');
      return examples;
    }
    return [];
  } catch {
    return [];
  }
}

function writeLocalTasks(tasks) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(tasks));
    localStorage.setItem(LOCAL_SEEDED_KEY, '1');
  } catch (err) {
    console.error('Erro ao salvar no navegador:', err);
  }
}

export class TaskStore {
  constructor() {
    this.mode = 'loading'; // 'loading' | 'local' | 'firebase'
    this.aiConfigured = false;
    this.user = null;
    this.tasks = [];
    this.listeners = new Set();

    // Firebase handles
    this.fbAuth = null;
    this.fbDb = null;
    this.fbModules = null;
    this.unsubscribeSnapshot = null;
  }

  subscribe(callback) {
    this.listeners.add(callback);
    callback(this.getState());
    return () => this.listeners.delete(callback);
  }

  getState() {
    return {
      mode: this.mode,
      aiConfigured: this.aiConfigured,
      user: this.user,
      tasks: this.tasks,
      localCount: this.mode === 'firebase' ? this.getPendingLocalTasks().length : 0,
    };
  }

  emit() {
    const state = this.getState();
    for (const cb of this.listeners) {
      cb(state);
    }
  }

  getPendingLocalTasks() {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      return arr.filter((t) => t.origem !== 'exemplo');
    } catch {
      return [];
    }
  }

  async init() {
    let config = { firebaseConfigured: false, firebase: null, aiConfigured: false };
    try {
      const res = await fetch('/api/config', { cache: 'no-store' });
      if (res.ok) {
        config = await res.json();
      }
    } catch (err) {
      console.warn('Não foi possível ler /api/config, usando modo local:', err);
    }

    this.aiConfigured = Boolean(config.aiConfigured);

    if (config.firebaseConfigured && config.firebase) {
      try {
        await this.initFirebase(config.firebase);
        return;
      } catch (err) {
        console.error('Erro ao iniciar Firebase, alternando para modo local:', err);
      }
    }

    this.mode = 'local';
    this.tasks = readLocalTasks();
    this.emit();
  }

  async initFirebase(firebaseConfig) {
    const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;
    const [appMod, authMod, fsMod] = await Promise.all([
      import(`${base}/firebase-app.js`),
      import(`${base}/firebase-auth.js`),
      import(`${base}/firebase-firestore.js`),
    ]);

    const app = appMod.initializeApp(firebaseConfig);
    const auth = authMod.getAuth(app);

    let db;
    try {
      db = fsMod.initializeFirestore(app, {
        localCache: fsMod.persistentLocalCache({
          tabManager: fsMod.persistentMultipleTabManager(),
        }),
      });
    } catch {
      db = fsMod.getFirestore(app);
    }

    this.fbAuth = auth;
    this.fbDb = db;
    this.fbModules = { authMod, fsMod };
    this.mode = 'firebase';

    authMod.onAuthStateChanged(auth, (user) => {
      this.user = user
        ? {
            uid: user.uid,
            displayName: user.displayName || 'Usuário',
            email: user.email || '',
            photoURL: user.photoURL || '',
          }
        : null;

      if (this.unsubscribeSnapshot) {
        this.unsubscribeSnapshot();
        this.unsubscribeSnapshot = null;
      }

      if (user) {
        const colRef = fsMod.collection(db, 'users', user.uid, 'tasks');
        const q = fsMod.query(colRef, fsMod.orderBy('data', 'asc'));
        this.unsubscribeSnapshot = fsMod.onSnapshot(
          q,
          (snapshot) => {
            this.tasks = snapshot.docs.map((docSnap) => ({
              id: docSnap.id,
              ...docSnap.data(),
            }));
            this.emit();
          },
          (err) => {
            console.error('Erro ao sincronizar Firestore:', err);
          }
        );
      } else {
        this.tasks = [];
      }
      this.emit();
    });

    this.emit();
  }

  async signInWithGoogle() {
    if (this.mode !== 'firebase' || !this.fbAuth || !this.fbModules) return;
    const { authMod } = this.fbModules;
    const provider = new authMod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      await authMod.signInWithPopup(this.fbAuth, provider);
    } catch (err) {
      if (
        err?.code === 'auth/popup-blocked' ||
        err?.code === 'auth/operation-not-supported-in-this-environment'
      ) {
        await authMod.signInWithRedirect(this.fbAuth, provider);
      } else if (err?.code !== 'auth/popup-closed-by-user') {
        throw err;
      }
    }
  }

  async signOut() {
    if (this.mode !== 'firebase' || !this.fbAuth || !this.fbModules) return;
    await this.fbModules.authMod.signOut(this.fbAuth);
  }

  async importLocalTasksToCloud() {
    const localItems = this.getPendingLocalTasks();
    if (!localItems.length || this.mode !== 'firebase' || !this.user) return 0;
    await this.createTasks(localItems);
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify([]));
    this.emit();
    return localItems.length;
  }

  async createTasks(items) {
    const now = Date.now();
    const prepared = items.map((item, idx) => ({
      id: item.id || generateId(),
      titulo: String(item.titulo || 'Nova tarefa').trim(),
      descricao: String(item.descricao || '').trim(),
      detalhes: Array.isArray(item.detalhes)
        ? item.detalhes.map((x) => String(x).trim()).filter(Boolean)
        : [],
      data: item.data || todayKey(),
      horario: item.horario || '',
      importancia: ['alta', 'media', 'baixa'].includes(item.importancia) ? item.importancia : 'media',
      categoria: String(item.categoria || 'Pessoal').trim(),
      concluida: Boolean(item.concluida),
      transcricao: String(item.transcricao || '').trim(),
      origem: item.origem || 'manual',
      criadoEm: item.criadoEm || now + idx,
      atualizadoEm: now + idx,
    }));

    if (this.mode === 'firebase' && this.user && this.fbModules) {
      const { fsMod } = this.fbModules;
      const batch = fsMod.writeBatch(this.fbDb);
      for (const task of prepared) {
        const { id, ...data } = task;
        const ref = fsMod.doc(this.fbDb, 'users', this.user.uid, 'tasks', id);
        batch.set(ref, data);
      }
      await batch.commit();
      return prepared;
    }

    this.tasks = [...this.tasks, ...prepared];
    writeLocalTasks(this.tasks);
    this.emit();
    return prepared;
  }

  async updateTask(id, patch) {
    const cleanPatch = {
      ...patch,
      atualizadoEm: Date.now(),
    };
    delete cleanPatch.id;

    if (this.mode === 'firebase' && this.user && this.fbModules) {
      const { fsMod } = this.fbModules;
      const ref = fsMod.doc(this.fbDb, 'users', this.user.uid, 'tasks', id);
      await fsMod.updateDoc(ref, cleanPatch);
      return;
    }

    this.tasks = this.tasks.map((t) => (t.id === id ? { ...t, ...cleanPatch } : t));
    writeLocalTasks(this.tasks);
    this.emit();
  }

  async toggleDone(task) {
    await this.updateTask(task.id, { concluida: !task.concluida });
  }

  async deleteTask(id) {
    if (this.mode === 'firebase' && this.user && this.fbModules) {
      const { fsMod } = this.fbModules;
      const ref = fsMod.doc(this.fbDb, 'users', this.user.uid, 'tasks', id);
      await fsMod.deleteDoc(ref);
      return;
    }

    this.tasks = this.tasks.filter((t) => t.id !== id);
    writeLocalTasks(this.tasks);
    this.emit();
  }
}
