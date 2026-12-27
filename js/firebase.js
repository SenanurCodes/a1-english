/* ============================================================
   A1 English v2.0 - Firebase Entegrasyonu
   AuthService (Google & E-posta Girişi, Misafir Modu)
   CloudDatabaseService (Firebase Realtime Database Düello Motoru)
   ============================================================ */

const FIREBASE_CONFIG_KEY = 'a1_firebase_config';

const DEFAULT_FIREBASE_CONFIG = {
  apiKey: "AIzaSyCsK3eNAey8glF4N04Ey-rf76BTEf95_OM",
  authDomain: "a1-english-91fff.firebaseapp.com",
  projectId: "a1-english-91fff",
  storageBucket: "a1-english-91fff.firebasestorage.app",
  messagingSenderId: "808229244489",
  appId: "1:808229244489:web:c0cefe8fb7cf9bd88cf998",
  measurementId: "G-66B2H7SHQL",
  databaseURL: "https://a1-english-91fff-default-rtdb.firebaseio.com"
};

class AuthService {
  constructor(appStore) {
    this.store = appStore;
    this.auth = null;
    this.provider = null;
    this._init();
  }

  _init() {
    try {
      let config = DEFAULT_FIREBASE_CONFIG;
      const savedConfig = localStorage.getItem(FIREBASE_CONFIG_KEY);
      if (savedConfig) {
        try {
          const parsed = JSON.parse(savedConfig);
          if (parsed && parsed.apiKey && parsed.projectId) {
            config = parsed;
          } else {
            localStorage.removeItem(FIREBASE_CONFIG_KEY);
          }
        } catch (e) {
          localStorage.removeItem(FIREBASE_CONFIG_KEY);
        }
      }

      if (window.firebase) {
        if (!firebase.apps.length) {
          firebase.initializeApp(config);
        }
        this.auth = firebase.auth();
        this.provider = new firebase.auth.GoogleAuthProvider();

        this.auth.onAuthStateChanged(user => {
          if (user) {
            this.store.setAuth({
              uid: user.uid,
              email: user.email,
              displayName: user.displayName || user.email.split('@')[0],
              photoURL: user.photoURL
            }, false, user.providerData?.[0]?.providerId || 'firebase');
          } else {
            // Çıkış yapıldıysa misafir moduna al
            if (!this.store.state.auth.isGuest) {
              this.store.setAuth(null, true, 'guest');
            }
          }
        });
      }
    } catch (e) {
      console.warn('Firebase init notice:', e.message);
    }

    // Eski yerel e-posta hesapları varsa misafir profiline güvenli biçimde taşı
    try {
      this.migrateLegacyLocalAccounts();
    } catch (e) {
      console.warn('Legacy local account migration notice:', e.message);
    }
  }

  isConfigured() {
    if (!window.firebase) return false;
    if (!firebase.apps.length) {
      this._init();
    }
    return !!(firebase.apps && firebase.apps.length);
  }

  setupConfig(configObj) {
    localStorage.setItem(FIREBASE_CONFIG_KEY, JSON.stringify(configObj));
    if (window.firebase && !firebase.apps.length) {
      firebase.initializeApp(configObj);
      this.auth = firebase.auth();
      this.provider = new firebase.auth.GoogleAuthProvider();
      return true;
    }
    return true;
  }

  // Google ile Giriş
  async signInWithGoogle() {
    if (!this.isConfigured() || !this.auth) {
      this._init();
    }
    if (!this.auth) {
      throw new Error('Firebase bağlantısı kurulamadı. İnternet bağlantını kontrol edip sayfayı yenile.');
    }
    try {
      const res = await this.auth.signInWithPopup(this.provider);
      return res.user;
    } catch (err) {
      if (err.code === 'auth/popup-closed-by-user') {
        return null;
      }
      if (err.code === 'auth/unauthorized-domain') {
        throw new Error(((typeof location !== 'undefined' && location.hostname) || 'patilingo.vercel.app') + ' henüz Firebase Yetkili Alan Adı (Authorized Domain) olarak eklenmemiş.');
      }
      if (err.code === 'auth/popup-blocked') {
        throw new Error('Açılır pencere tarayıcın tarafından engellendi. Lütfen açılır pencerelere izin ver.');
      }
      if (err.code === 'auth/operation-not-allowed' || err.code === 'auth/internal-error' || (err.message && err.message.includes('internal-error'))) {
        throw new Error('Firebase Konsolunda Google ile giriş henüz etkinleştirilmemiş.');
      }
      throw new Error(err.message || 'Google girişi tamamlanamadı.');
    }
  }

  // E-posta & Şifre ile Kayıt (Yalnızca Firebase)
  async registerWithEmail(email, password, displayName) {
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Lütfen geçerli bir e-posta adresi gir.');
    }
    if (!password || password.length < 6) {
      throw new Error('Şifre en az 6 karakter olmalıdır.');
    }

    const name = (displayName || '').trim() || cleanEmail.split('@')[0];

    if (!this.isConfigured() || !this.auth) {
      this._init();
    }
    if (!this.isConfigured() || !this.auth) {
      const err = new Error('Bulut bağlantısı şu an kullanılamıyor. İnternet bağlantını kontrol et veya misafir olarak devam et.');
      err.code = 'auth/firebase-unavailable';
      err.canContinueAsGuest = true;
      throw err;
    }

    try {
      const res = await this.auth.createUserWithEmailAndPassword(cleanEmail, password);
      if (res.user) {
        await res.user.updateProfile({ displayName: name }).catch(() => {});
        const u = {
          uid: res.user.uid,
          email: cleanEmail,
          displayName: name,
          photoURL: null
        };
        this.store.setAuth(u, false, 'firebase');
        return u;
      }
      throw new Error('Kayıt işlemi tamamlanamadı.');
    } catch (fbErr) {
      if (fbErr.code === 'auth/email-already-in-use') {
        throw new Error('Bu e-posta adresi zaten kayıtlı. Lütfen giriş yap.');
      }
      if (fbErr.code === 'auth/weak-password') {
        throw new Error('Şifreniz çok zayıf. Lütfen en az 6 karakterli bir şifre seçin.');
      }
      if (fbErr.code === 'auth/invalid-email') {
        throw new Error('Geçersiz bir e-posta adresi girdin.');
      }
      if (
        fbErr.code === 'auth/network-request-failed' ||
        fbErr.code === 'auth/operation-not-allowed' ||
        fbErr.code === 'auth/unauthorized-domain' ||
        fbErr.code === 'auth/internal-error'
      ) {
        const netErr = new Error('İnternet bağlantısı veya bulut servisi şu an kullanılamıyor. İstersen misafir olarak devam edebilirsin.');
        netErr.code = fbErr.code;
        netErr.canContinueAsGuest = true;
        throw netErr;
      }
      throw new Error(fbErr.message || 'Kayıt işlemi tamamlanamadı.');
    }
  }

  // E-posta & Şifre ile Giriş (Yalnızca Firebase)
  async signInWithEmail(email, password) {
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Lütfen geçerli bir e-posta adresi gir.');
    }
    if (!password) {
      throw new Error('Lütfen şifreni gir.');
    }

    if (!this.isConfigured() || !this.auth) {
      this._init();
    }
    if (!this.isConfigured() || !this.auth) {
      const err = new Error('Bulut bağlantısı şu an kullanılamıyor. İnternet bağlantını kontrol et veya misafir olarak devam et.');
      err.code = 'auth/firebase-unavailable';
      err.canContinueAsGuest = true;
      throw err;
    }

    try {
      const res = await this.auth.signInWithEmailAndPassword(cleanEmail, password);
      if (res.user) {
        const u = {
          uid: res.user.uid,
          email: cleanEmail,
          displayName: res.user.displayName || cleanEmail.split('@')[0],
          photoURL: res.user.photoURL
        };
        this.store.setAuth(u, false, 'firebase');
        return u;
      }
      throw new Error('Giriş yapılamadı.');
    } catch (fbErr) {
      if (fbErr.code === 'auth/wrong-password' || fbErr.code === 'auth/invalid-credential') {
        throw new Error('E-posta veya şifre hatalı.');
      }
      if (fbErr.code === 'auth/user-not-found') {
        throw new Error('Bu e-posta adresine ait bir hesap bulunamadı. Lütfen önce kayıt ol.');
      }
      if (fbErr.code === 'auth/invalid-email') {
        throw new Error('Geçersiz bir e-posta adresi girdin.');
      }
      if (fbErr.code === 'auth/user-disabled') {
        throw new Error('Bu kullanıcı hesabı devre dışı bırakılmış.');
      }
      if (
        fbErr.code === 'auth/network-request-failed' ||
        fbErr.code === 'auth/operation-not-allowed' ||
        fbErr.code === 'auth/unauthorized-domain' ||
        fbErr.code === 'auth/internal-error'
      ) {
        const netErr = new Error('İnternet bağlantısı veya bulut servisi şu an kullanılamıyor. İstersen misafir olarak devam edebilirsin.');
        netErr.code = fbErr.code;
        netErr.canContinueAsGuest = true;
        throw netErr;
      }
      throw new Error(fbErr.message || 'Giriş yapılamadı.');
    }
  }

  _getLocalAccounts() {
    try {
      return JSON.parse(localStorage.getItem('patilingo_local_accounts') || '{}');
    } catch (e) {
      return {};
    }
  }

  // Mevcut eski yerel (çevrimdışı) e-posta hesaplarının ilerlemesini silmeden misafir profiline taşı
  // - Birden fazla yerel hesap varsa ilerlemeleri karıştırmaz, hangisinin taşınacağını kullanıcıya sorar, diğerlerini silmez
  // - Misafirde zaten ilerleme varsa kullanıcıya sorar
  // - Saklanan şifre özetlerini (patilingo_local_accounts) yalnızca taşıma başarılı olduktan sonra temizler
  migrateLegacyLocalAccounts(options = {}) {
    const accs = this._getLocalAccounts();
    const accEntries = Object.values(accs || {}).filter(a => a && typeof a === 'object');
    const activeAuth = this.store?.state?.auth || { isGuest: true, user: null, provider: 'guest' };
    const isActiveLegacyEmail = !activeAuth.isGuest && activeAuth.provider === 'email' && activeAuth.user;

    if (accEntries.length === 0 && !isActiveLegacyEmail) {
      return { migrated: false, reason: 'none', hashesCleared: false };
    }

    const hasProgress = st => Boolean(st && ((st.xp || 0) > 0 || Object.keys(st.units || {}).length > 0));
    const readJson = key => {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return (parsed && typeof parsed === 'object') ? parsed : null;
      } catch (_) {
        return null;
      }
    };

    const byKey = new Map();
    const registerCandidate = (userObj, isActiveMatch) => {
      const uid = userObj.uid || ('email_' + (userObj.email || ''));
      const email = (userObj.email || '').toLowerCase();
      const mapKey = uid || email;
      if (!mapKey) return;
      const profileKey = this.store._profileStorageKey(userObj, false);
      let candidateState = readJson(profileKey);
      if (isActiveMatch && this.store?.state) {
        const activeState = { ...this.store.state };
        if (!candidateState || (activeState.xp || 0) >= (candidateState.xp || 0)) {
          candidateState = activeState;
        }
      }
      const existing = byKey.get(mapKey);
      if (!existing || (!existing.state && candidateState)) {
        byKey.set(mapKey, {
          uid,
          email,
          displayName: userObj.displayName || (candidateState && candidateState.name) || (email ? email.split('@')[0] : 'Öğrenci'),
          profileKey,
          state: candidateState,
          hasProgress: hasProgress(candidateState)
        });
      }
    };

    for (const acc of accEntries) {
      const isMatch = Boolean(
        isActiveLegacyEmail &&
        ((activeAuth.user.uid && acc.uid === activeAuth.user.uid) ||
          (activeAuth.user.email && acc.email && activeAuth.user.email.toLowerCase() === acc.email.toLowerCase()))
      );
      registerCandidate(acc, isMatch);
    }
    if (isActiveLegacyEmail) {
      registerCandidate(activeAuth.user, true);
    }

    const allCandidates = Array.from(byKey.values());
    const candidatesWithProgress = allCandidates.filter(c => c.hasProgress);

    const clearPasswordHashes = () => {
      try {
        localStorage.removeItem('patilingo_local_accounts');
      } catch (_) {}
    };

    const guestKey = this.store._profileStorageKey(null, true);
    let guestState = readJson(guestKey);
    if (!guestState && activeAuth.isGuest && this.store?.state) {
      guestState = { ...this.store.state };
    }

    // İlerleme içeren eski yerel hesap yoksa sadece aktif yerel oturumu misafire çevir ve şifre özetlerini temizle
    if (candidatesWithProgress.length === 0) {
      if (isActiveLegacyEmail) {
        this.store._state.auth = { isGuest: true, user: null, provider: 'guest' };
        this.store.save();
        try { localStorage.setItem(guestKey, JSON.stringify(this.store._state)); } catch (_) {}
      }
      clearPasswordHashes();
      return { migrated: true, chosen: null, hashesCleared: true };
    }

    // 1 veya birden fazla ilerlemeli yerel hesap seçimi
    let chosen = null;
    if (candidatesWithProgress.length === 1) {
      chosen = candidatesWithProgress[0];
    } else {
      const chooser = typeof options.chooseAccount === 'function'
        ? options.chooseAccount
        : (typeof window !== 'undefined' && typeof window.chooseLocalAccountToMigrate === 'function'
          ? window.chooseLocalAccountToMigrate
          : null);

      if (!chooser) {
        return { migrated: false, reason: 'selection-required', candidates: candidatesWithProgress, hashesCleared: false };
      }

      const picked = chooser(candidatesWithProgress);
      if (!picked) {
        return { migrated: false, reason: 'cancelled', hashesCleared: false };
      }
      chosen = typeof picked === 'number'
        ? candidatesWithProgress[picked]
        : (typeof picked === 'string'
          ? candidatesWithProgress.find(c => c.uid === picked || c.email === picked.toLowerCase())
          : candidatesWithProgress.find(c => c.uid === picked.uid || c.email === picked.email) || null);
      if (!chosen) {
        return { migrated: false, reason: 'invalid-choice', hashesCleared: false };
      }
    }

    // Misafir profilinde zaten ilerleme varsa kullanıcıya sor
    const guestHasProgress = hasProgress(guestState);
    let targetState = null;

    if (guestHasProgress) {
      const confirmer = typeof options.confirmMerge === 'function'
        ? options.confirmMerge
        : (msg => (typeof confirm === 'function' ? confirm(msg) : false));
      const approved = confirmer(
        `Misafir profilinde zaten kayıtlı ilerleme var (${guestState.xp || 0} XP). "${chosen.displayName}" (${chosen.state.xp || 0} XP) hesabının ilerlemesini misafir profiliyle birleştirmek ister misin?\n\nTamam: Birleştir (mevcut misafir verisi yedeklenir)\nİptal: Şimdilik taşıma (hiçbir veri silinmez)`
      );
      if (!approved) {
        return { migrated: false, reason: 'guest-conflict-declined', hashesCleared: false };
      }
      // Mevcut misafir verisini yedekle
      try {
        localStorage.setItem(`${guestKey}_pre_local_backup_${Date.now()}`, JSON.stringify(guestState));
      } catch (_) {}

      const mergedUnits = { ...(guestState.units || {}) };
      for (const [uid, uval] of Object.entries(chosen.state.units || {})) {
        if (!mergedUnits[uid]) mergedUnits[uid] = { ...uval };
        else mergedUnits[uid] = {
          ...mergedUnits[uid],
          best: Math.max(mergedUnits[uid].best || 0, uval.best || 0),
          done: Boolean(mergedUnits[uid].done || uval.done),
          attempts: Math.max(mergedUnits[uid].attempts || 0, uval.attempts || 0),
          correct: Math.max(mergedUnits[uid].correct || 0, uval.correct || 0),
          total: Math.max(mergedUnits[uid].total || 0, uval.total || 0)
        };
      }
      const mergedWords = { ...(guestState.words || {}) };
      for (const [wk, wv] of Object.entries(chosen.state.words || {})) {
        if (!mergedWords[wk]) mergedWords[wk] = { ...wv };
        else mergedWords[wk] = {
          ...mergedWords[wk],
          box: Math.max(mergedWords[wk].box || 1, wv.box || 1),
          right: Math.max(mergedWords[wk].right || 0, wv.right || 0),
          wrong: Math.max(mergedWords[wk].wrong || 0, wv.wrong || 0)
        };
      }
      targetState = {
        ...defaultState(),
        ...guestState,
        xp: Math.max(guestState.xp || 0, chosen.state.xp || 0),
        unlockedUpTo: Math.max(guestState.unlockedUpTo || 0, chosen.state.unlockedUpTo || 0),
        a1BossPassed: Boolean(guestState.a1BossPassed || chosen.state.a1BossPassed),
        a2Unlocked: Boolean(guestState.a2Unlocked || chosen.state.a2Unlocked),
        a2BossPassed: Boolean(guestState.a2BossPassed || chosen.state.a2BossPassed),
        b1Unlocked: Boolean(guestState.b1Unlocked || chosen.state.b1Unlocked),
        b1BossPassed: Boolean(guestState.b1BossPassed || chosen.state.b1BossPassed),
        b2Unlocked: Boolean(guestState.b2Unlocked || chosen.state.b2Unlocked),
        b2BossPassed: Boolean(guestState.b2BossPassed || chosen.state.b2BossPassed),
        units: mergedUnits,
        words: mergedWords,
        onboarded: Boolean(guestState.onboarded || chosen.state.onboarded),
        auth: { isGuest: true, user: null, provider: 'guest' }
      };
    } else {
      targetState = {
        ...defaultState(),
        ...chosen.state,
        auth: { isGuest: true, user: null, provider: 'guest' }
      };
    }

    // Taşınan profili misafir profiline kaydet (diğer hesapların profil anahtarlarına dokunulmaz!)
    this.store._state = targetState;
    this.store.save();
    try {
      localStorage.setItem(guestKey, JSON.stringify(targetState));
    } catch (_) {}

    // Şifre özetlerini YALNIZCA taşıma başarılı olduktan sonra temizle
    clearPasswordHashes();
    this.store._notify('AUTH_CHANGE', this.store._state.auth);

    return {
      migrated: true,
      chosen: { uid: chosen.uid, email: chosen.email, displayName: chosen.displayName },
      preservedOthers: candidatesWithProgress.filter(c => c.uid !== chosen.uid).map(c => c.profileKey),
      hashesCleared: true
    };
  }

  // Çıkış
  async logout() {
    if (this.auth) {
      try { await this.auth.signOut(); } catch (e) {}
    }
    this.store.setAuth(null, true, 'guest');
  }

  // Hesabı & Verileri Kalıcı Olarak Sil (Google Play & KVKK / GDPR Uyumlu)
  // Kesin sıra: 1) Yeniden kimlik doğrulama -> 2) Bulut verisi silme -> 3) Hesap silme -> 4) Yerel temizlik
  async deleteCurrentAccount(options = {}) {
    const user = this.auth?.currentUser;
    const authUid = user?.uid || this.store?.state?.auth?.user?.uid;

    // 1. Yeniden kimlik doğrulama (Re-authentication)
    if (user) {
      const providers = Array.isArray(user.providerData) ? user.providerData.map(p => p && p.providerId) : [];
      if (providers.includes('google.com') && typeof user.reauthenticateWithPopup === 'function' && this.provider) {
        await user.reauthenticateWithPopup(this.provider);
      } else if (providers.includes('password') && typeof user.reauthenticateWithCredential === 'function' && typeof firebase !== 'undefined' && firebase.auth && firebase.auth.EmailAuthProvider) {
        const pwd = typeof options.password === 'string'
          ? options.password
          : (typeof window !== 'undefined' && typeof window.requestPasswordReauthModal === 'function'
            ? await window.requestPasswordReauthModal()
            : '');
        if (!pwd || !pwd.trim()) {
          const cancelErr = new Error('Kimlik doğrulama iptal edildi. Hesabın silinmedi.');
          cancelErr.code = 'auth/reauth-cancelled';
          throw cancelErr;
        }
        const cred = firebase.auth.EmailAuthProvider.credential(user.email, pwd);
        await user.reauthenticateWithCredential(cred);
      }
    }

    // 2. Bulut veritabanı (RTDB) verilerini sil — hata olursa hesabı ve yerel veriyi silmeden dur!
    if (typeof getFirebaseDatabase === 'function') {
      const db = getFirebaseDatabase();
      if (db) {
        if (authUid && /^[a-zA-Z0-9_-]{3,128}$/.test(authUid)) {
          await db.ref('users/' + authUid).remove();
        }
        const roomId = this.store?.state?.leagueRoomId;
        const userId = this.store?.state?.userId;
        if (roomId && userId && typeof isValidLeagueRoomId === 'function' && isValidLeagueRoomId(roomId)) {
          const memberRef = db.ref('leagues/' + roomId + '/members/' + userId);
          let canRemoveMember = false;
          if (typeof memberRef.once === 'function') {
            try {
              const snap = await memberRef.once('value');
              const val = snap && typeof snap.val === 'function' ? snap.val() : null;
              if (snap && typeof snap.exists === 'function' && snap.exists() && val && authUid && val.authUid === authUid) {
                canRemoveMember = true;
              }
            } catch (readErr) {
              console.warn('League member pre-check skipped during account deletion:', readErr);
            }
          } else {
            canRemoveMember = true;
          }
          if (canRemoveMember) {
            await memberRef.remove();
          }
        }
      }
    }

    // 3. Firebase Auth hesabını sil — herhangi bir hata olursa fırlat!
    if (user && typeof user.delete === 'function') {
      try {
        await user.delete();
      } catch (e) {
        if (e && e.code === 'auth/requires-recent-login') {
          const err = new Error('Güvenlik gereği hesabınızı silmek için lütfen çıkış yapıp tekrar giriş yapın.');
          err.code = 'auth/requires-recent-login';
          throw err;
        }
        throw new Error((e && e.message) || 'Hesap sunucudan silinemedi. Lütfen tekrar dene.');
      }
    }

    // 4. Yalnızca üstteki tüm adımlar başarılıysa oturumu kapat
    await this.logout();
  }

  // Misafir Modu ile Devam Et
  continueAsGuest(name = 'Öğrenci') {
    this.store.state.name = name;
    this.store.setAuth(null, true, 'guest');
    this.store.state.onboarded = true;
    this.store.save();
  }
}

const authService = new AuthService(store);
