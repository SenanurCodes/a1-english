const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');

const RULES_PATH = path.resolve(__dirname, '../database.rules.json');
const PROJECT_ID = 'demo-patilingo-rules';

let passed = 0;
let failed = 0;

async function runCase(name, fn) {
  try {
    await fn();
    console.log('✅ ' + name);
    passed++;
  } catch (err) {
    console.error('❌ ' + name);
    console.error('   → ' + (err && err.stack ? err.stack : err));
    failed++;
  }
}

(async () => {
  const rulesText = fs.readFileSync(RULES_PATH, 'utf8');
  console.log('Firebase RTDB Emulator Testi başlatılıyor...');
  console.log('Kurallar dosyası:', RULES_PATH);

  const testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    database: {
      host: '127.0.0.1',
      port: 9000,
      rules: rulesText
    }
  });

  try {
    await testEnv.clearDatabase();

    const aliceDb = testEnv.authenticatedContext('uid_alice').database();
    const bobDb = testEnv.authenticatedContext('uid_bob').database();
    const legacyDb = testEnv.authenticatedContext('uid_legacy').database();
    const ghostDb = testEnv.authenticatedContext('uid_ghost').database();
    const guestDb = testEnv.unauthenticatedContext().database();

    // 1. SENKRON (users/$uid)
    await runCase('1. Senkron: Alice kendi users/uid_alice profilini (streak {count,last} dahil) yazıp okuyabilir', async () => {
      const payload = {
        xp: 450,
        name: 'Alice',
        streak: { count: 7, last: '2026-12-27' },
        unitsDone: 12,
        mascot: 'findik',
        lastSync: Date.now()
      };
      await assertSucceeds(aliceDb.ref('users/uid_alice').set(payload));
      const snap = await assertSucceeds(aliceDb.ref('users/uid_alice').once('value'));
      assert.strictEqual(snap.val().xp, 450);
      assert.strictEqual(snap.val().streak.count, 7);
      assert.strictEqual(snap.val().streak.last, '2026-12-27');
    });

    await runCase('1b. Senkron doğrulama: Negatif XP ve girişsiz (misafir) yazma/okuma reddedilir', async () => {
      await assertFails(aliceDb.ref('users/uid_alice/xp').set(-10));
      await assertFails(guestDb.ref('users/uid_alice').once('value'));
      await assertFails(guestDb.ref('users/uid_alice').set({ xp: 10 }));
    });

    // 2. LİG KURMA (leagues/$roomId)
    await runCase('2. Lig kurma: Alice yeni leagues/room_emu1 odasını kendi authUid ile kurabilir', async () => {
      await assertSucceeds(aliceDb.ref('leagues/room_emu1').set({
        createdAt: Date.now(),
        members: {
          u_alice: {
            name: 'Alice',
            xp: 450,
            avatar: '🐿️',
            streak: 7,
            unitsDone: 12,
            authUid: 'uid_alice',
            updatedAt: Date.now()
          }
        }
      }));
    });

    await runCase('2b. Lig kurma güvenliği: Misafir lig kuramaz ve mevcut oda kökten ezilemez', async () => {
      await assertFails(guestDb.ref('leagues/room_guest').set({ createdAt: Date.now() }));
      await assertFails(bobDb.ref('leagues/room_emu1').set({ createdAt: Date.now(), members: {} }));
    });

    // 3. LİGE KATILMA (leagues/$roomId/members/$memberId)
    await runCase('3. Lige katılma: Bob odayı okuyup kendi authUid ile leagues/room_emu1/members/u_bob olarak katılabilir', async () => {
      const roomSnap = await assertSucceeds(bobDb.ref('leagues/room_emu1').once('value'));
      assert.ok(roomSnap.exists());
      await assertSucceeds(bobDb.ref('leagues/room_emu1/members/u_bob').set({
        name: 'Bob',
        xp: 120,
        avatar: '🦊',
        streak: 2,
        unitsDone: 3,
        authUid: 'uid_bob',
        updatedAt: Date.now()
      }));
    });

    await runCase('3b. Lige katılma güvenliği: Bob başkasının authUid değeriyle üye ekleyemez', async () => {
      await assertFails(bobDb.ref('leagues/room_emu1/members/u_spoof').set({
        name: 'Sahte',
        xp: 999,
        streak: 1,
        unitsDone: 1,
        authUid: 'uid_alice'
      }));
    });

    // 4. PUAN GÜNCELLEME
    await runCase('4. Puan güncelleme: Bob kendi üye kaydının XP/streak/unitsDone alanlarını güncelleyebilir', async () => {
      await assertSucceeds(bobDb.ref('leagues/room_emu1/members/u_bob').set({
        name: 'Bob',
        xp: 350,
        avatar: '🦊',
        streak: 4,
        unitsDone: 5,
        authUid: 'uid_bob',
        updatedAt: Date.now()
      }));
      const snap = await assertSucceeds(bobDb.ref('leagues/room_emu1/members/u_bob').once('value'));
      assert.strictEqual(snap.val().xp, 350);
    });

    // 5. BAŞKASININ VERİSİNE YAZAMAMA / OKUYAMAMA
    await runCase('5. Başkasının verisine yazamama: Bob, Alice profilini okuyamaz/yazamaz/silemez ve Alice lig kaydını değiştiremez/silemez', async () => {
      await assertFails(bobDb.ref('users/uid_alice').once('value'));
      await assertFails(bobDb.ref('users/uid_alice').set({ xp: 0, name: 'Hack' }));
      await assertFails(bobDb.ref('users/uid_alice/xp').set(9999));
      await assertFails(bobDb.ref('users/uid_alice').remove());
      await assertFails(bobDb.ref('leagues/room_emu1/members/u_alice').set({
        name: 'Hack', xp: 0, streak: 0, unitsDone: 0, authUid: 'uid_bob'
      }));
      await assertFails(bobDb.ref('leagues/room_emu1/members/u_alice/xp').set(0));
      await assertFails(bobDb.ref('leagues/room_emu1/members/u_alice').remove());
      await assertFails(bobDb.ref('/').set({ hacked: true }));
    });

    // 6. HESAP SİLME (normal üye + eski authUid'siz üye + var olmayan üye)
    async function appDeleteCloudData(db, authUid, roomId, userId) {
      await db.ref('users/' + authUid).remove();
      if (roomId && userId) {
        const memberRef = db.ref('leagues/' + roomId + '/members/' + userId);
        let canRemoveMember = false;
        try {
          const snap = await memberRef.once('value');
          const val = snap && typeof snap.val === 'function' ? snap.val() : null;
          if (snap && snap.exists() && val && val.authUid === authUid) {
            canRemoveMember = true;
          }
        } catch (_) {}
        if (canRemoveMember) {
          await memberRef.remove();
        }
      }
    }

    await runCase('6a. Hesap silme (authUid-li üye): Alice kendi users/uid_alice ve leagues/room_emu1/members/u_alice kaydını silebilir', async () => {
      await assertSucceeds(appDeleteCloudData(aliceDb, 'uid_alice', 'room_emu1', 'u_alice'));
      const uSnap = await aliceDb.ref('users/uid_alice').once('value');
      const mSnap = await bobDb.ref('leagues/room_emu1/members/u_alice').once('value');
      assert.strictEqual(uSnap.exists(), false);
      assert.strictEqual(mSnap.exists(), false);
    });

    await runCase('6b. Hesap silme (eski authUid-siz üye): Doğrudan remove reddedilir (kural sıkı), ama uygulama akışı kilitlenmeden users/uid_legacy verisini siler', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const adminDb = ctx.database();
        await adminDb.ref('users/uid_legacy').set({ xp: 90, name: 'EskiUye', streak: { count: 1, last: '2026-01-01' }, unitsDone: 1, mascot: 'findik', lastSync: Date.now() });
        await adminDb.ref('leagues/room_emu1/members/u_legacy').set({ name: 'EskiUye', xp: 90, streak: 1, unitsDone: 1 });
      });

      await assertFails(legacyDb.ref('leagues/room_emu1/members/u_legacy').remove());
      await assertSucceeds(appDeleteCloudData(legacyDb, 'uid_legacy', 'room_emu1', 'u_legacy'));
      const uSnap = await legacyDb.ref('users/uid_legacy').once('value');
      assert.strictEqual(uSnap.exists(), false);
    });

    await runCase('6c. Hesap silme (var olmayan lig üyesi): Doğrudan remove reddedilir (kural sıkı), ama uygulama akışı kilitlenmeden users/uid_ghost verisini siler', async () => {
      await assertSucceeds(ghostDb.ref('users/uid_ghost').set({ xp: 50, name: 'Ghost', streak: { count: 0, last: null }, unitsDone: 0, mascot: 'findik', lastSync: Date.now() }));
      await assertFails(ghostDb.ref('leagues/room_emu1/members/u_ghost').remove());
      await assertSucceeds(appDeleteCloudData(ghostDb, 'uid_ghost', 'room_emu1', 'u_ghost'));
      const uSnap = await ghostDb.ref('users/uid_ghost').once('value');
      assert.strictEqual(uSnap.exists(), false);
    });
  } finally {
    await testEnv.cleanup();
  }

  console.log('\n============================================================');
  console.log(`Firebase Emulator Testleri — Toplam: ${passed + failed} | Geçen: ${passed} | Başarısız: ${failed}`);
  console.log('============================================================');
  if (failed > 0) process.exit(1);
})();
