// Speicher über Firebase (Firestore + anonyme Anmeldung). Kennt keine Oberfläche.
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';

export class StoreError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const explain = e => {
  const c = String(e?.code || '');
  if (c.includes('operation-not-allowed') || c.includes('admin-restricted')) return new StoreError('setup', 'In Firebase ist die anonyme Anmeldung noch nicht eingeschaltet (Authentication, Anmeldemethode, Anonym).');
  if (c.includes('configuration-not-found')) return new StoreError('setup', 'In Firebase wurde Authentication noch nicht gestartet.');
  if (c.includes('unavailable') || c.includes('network')) return new StoreError('offline', 'Keine Verbindung. Schau kurz aufs Internet und probier es nochmal.');
  if (c.includes('permission-denied')) return new StoreError('denied', 'Dafür fehlen dir die Rechte.');
  if (c.includes('resource-exhausted')) return new StoreError('quota', 'Das Gratis-Kontingent für heute ist aufgebraucht. Morgen geht es weiter.');
  return new StoreError(c || 'unknown', e?.message || 'Unbekannter Fehler');
};

export async function openFirebaseStore(config) {
  const [A, U, F] = await Promise.all(['app', 'auth', 'firestore'].map(m => import(SDK + 'firebase-' + m + '.js')));
  const app = A.initializeApp(config);
  const auth = U.getAuth(app);
  let db;
  try {
    db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  } catch {
    db = F.initializeFirestore(app, {});
  }
  const ref = path => F.doc(db, ...path.split('/'));
  const patchOf = p => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v === undefined ? F.deleteField() : v]));
  const withId = s => (s.exists() ? { ...s.data(), id: s.id } : null);

  let stops = [];
  const stopAll = () => { stops.forEach(f => f()); stops = []; };

  const store = {
    mode: 'firebase',
    onError: () => {},
    id: () => F.doc(F.collection(db, 'games')).id.replace(/^[^A-Za-z]/, 'a'),

    /** Meldet laufend, wer dieses Gerät ist: { role, code, name, session } oder null. */
    async start(onMe) {
      await auth.authStateReady();
      this._onMe = onMe;
      if (auth.currentUser) this._follow(); else onMe(null);
    },
    _follow() {
      stopAll();
      let stopCode = () => {};
      const uid = auth.currentUser.uid;
      const lost = e => { stopCode(); this._onMe(null, e && explain(e)); };
      stops.push(F.onSnapshot(ref('access/' + uid), s => {
        stopCode();
        if (!s.exists()) { if (!s.metadata.fromCache) this._onMe(null); return; }
        const code = s.data().code;
        stopCode = F.onSnapshot(ref('codes/' + code), c => {
          if (c.exists()) this._onMe({ ...c.data(), code });
          else if (!c.metadata.fromCache) this._onMe(null, new StoreError('revoked', 'Dein Code gilt nicht mehr. Frag nach einem neuen.'));
        }, lost);
      }, lost), () => stopCode());
    },
    async needsSetup() {
      try { return !(await F.getDoc(ref('app/setup'))).exists(); } catch (e) {
        const x = explain(e);
        if (x.code === 'denied') throw new StoreError('setup', 'Die Regeln aus firestore.rules sind in Firebase noch nicht veröffentlicht.');
        throw x;
      }
    },
    async _auth() { if (!auth.currentUser) await U.signInAnonymously(auth); return auth.currentUser.uid; },
    async lookup(code) {
      try { await this._auth(); return withId(await F.getDoc(ref('codes/' + code))); } catch (e) { throw explain(e); }
    },
    async login(code) {
      try {
        const uid = await this._auth();
        if (!(await F.getDoc(ref('codes/' + code))).exists()) throw new StoreError('wrong', 'Diesen Code gibt es nicht. Vertippt?');
        await F.setDoc(ref('access/' + uid), { code, at: Date.now() });
        this._follow();
      } catch (e) { throw e instanceof StoreError ? e : explain(e); }
    },
    async setup({ config: conf, codes, adminCode }) {
      try {
        const uid = await this._auth();
        const b = F.writeBatch(db);
        b.set(ref('app/setup'), { at: Date.now() });
        b.set(ref('app/config'), conf);
        for (const { id, ...c } of codes) b.set(ref('codes/' + id), c);
        b.set(ref('access/' + uid), { code: adminCode, at: Date.now() });
        await b.commit();
        this._follow();
      } catch (e) { throw explain(e); }
    },
    async logout() {
      const u = auth.currentUser;
      stopAll();
      if (u) { try { await F.deleteDoc(ref('access/' + u.uid)); await U.deleteUser(u); } catch { await U.signOut(auth); } }
      this._onMe(null);
    },

    watch(path, cb) {
      return F.onSnapshot(ref(path), s => cb(withId(s)), e => { cb(null); this.onError(explain(e), path); });
    },
    watchAll(col, cb, where) {
      const c = F.collection(db, col);
      const q = where ? F.query(c, F.where(where[0], '==', where[1])) : c;
      return F.onSnapshot(q, s => cb(s.docs.map(withId)), e => { this.onError(explain(e), col); });
    },
    // Schreiben wirkt sofort lokal und wird offline nachgereicht. Darum hier kein Warten.
    write(ops) {
      const b = F.writeBatch(db);
      for (const [op, path, data] of ops) {
        if (op === 'set') b.set(ref(path), data);
        if (op === 'update') b.update(ref(path), patchOf(data));
        if (op === 'del') b.delete(ref(path));
      }
      return b.commit().catch(e => { this.onError(explain(e), 'write'); });
    },

    /** Spielt mit einem zweiten, frischen Zugang durch, ob die Regeln wirklich dichthalten. */
    async testRights({ viewCode, guestCode, guestSession }) {
      const app2 = A.initializeApp(config, 'rechte-' + Date.now());
      const auth2 = U.initializeAuth(app2, { persistence: U.inMemoryPersistence });
      const db2 = F.initializeFirestore(app2, {});
      const r2 = p => F.doc(db2, ...p.split('/'));
      const out = [];
      const check = async (text, want, fn) => {
        let got;
        try { await fn(); got = 'ok'; } catch (e) { got = String(e.code || e).includes('permission-denied') ? 'denied' : 'error: ' + (e.code || e.message); }
        out.push({ text, ok: got === want, got });
      };
      const list = c => F.getDocs(F.query(F.collection(db2, c), F.limit(1)));
      try {
        const { user } = await U.signInAnonymously(auth2);
        const me = c => F.setDoc(r2('access/' + user.uid), { code: c, at: Date.now() });
        await check('Ohne Code sieht man keine Spieler', 'denied', () => list('players'));
        await check('Ohne Code sieht man keine Spiele', 'denied', () => list('games'));
        await check('Ein erfundener Code wird abgelehnt', 'denied', () => me('GIBTESNICHT99'));
        if (viewCode) {
          await check('Mit Zuschauer-Code kommt man rein', 'ok', () => me(viewCode));
          await check('Zuschauer sehen die Spiele', 'ok', () => list('games'));
          await check('Zuschauer können nichts eintragen', 'denied', () => F.setDoc(r2('players/rechtetest'), { name: 'Test' }));
          await check('Zuschauer sehen die Codes nicht', 'denied', () => list('codes'));
        }
        if (guestCode) {
          await check('Mit Sitzungscode kommt man rein', 'ok', () => me(guestCode));
          await check('Gäste sehen ihre Sitzung', 'ok', () => F.getDoc(r2('sessions/' + guestSession)));
          await check('Gäste sehen keine anderen Spiele', 'denied', () => list('games'));
          await check('Gäste können nichts eintragen', 'denied', () => F.setDoc(r2('players/rechtetest'), { name: 'Test' }));
        }
        await F.deleteDoc(r2('access/' + user.uid)).catch(() => {});
        await U.deleteUser(user).catch(() => {});
      } catch (e) { throw explain(e); } finally { A.deleteApp(app2).catch(() => {}); }
      return out;
    },
  };
  return store;
}
