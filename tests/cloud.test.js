import test from 'node:test';
import assert from 'node:assert/strict';

async function setup() {
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  const user = { id: 'user_test', fullName: 'Test User' };
  let record = { user_id: user.id, version: 1, master_profile: { summary: 'Original' } };
  const resumes = [];
  globalThis.window = {
    Clerk: { loaded: true, user },
    supabase: {
      createClient: () => ({
        from(table) {
          const filters = [];
          let payload;
          return {
            select() { return this; },
            eq(key, value) { filters.push([key, value]); return this; },
            update(value) { payload = value; return this; },
            insert(value) { payload = value; return this; },
            async single() {
              if (!payload) return this.maybeSingle();
              if (resumes.some(item => item.id === payload.id)) return { data: null, error: { code: '23505' } };
              resumes.push(structuredClone(payload));
              return { data: structuredClone(payload) };
            },
            async maybeSingle() {
              if (table === 'resumes') return { data: structuredClone(resumes.find(item => filters.every(([key, value]) => item[key] === value)) || null) };
              if (!filters.every(([key, value]) => record[key] === value)) return { data: null };
              if (payload) record = { ...record, ...structuredClone(payload) };
              return { data: structuredClone(record) };
            }
          };
        }
      })
    }
  };
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ clerkPublishableKey: 'test', supabaseUrl: 'https://example.test', supabasePublishableKey: 'test' })
  });
  const cloud = await import('../public/js/supabaseAuth.js?test=' + Math.random());
  await cloud.initSupabase();
  return {
    cloud,
    remoteEdit() { record = { ...record, version: record.version + 1, master_profile: { summary: 'Other device' } }; },
    record: () => record,
    resumes,
    cleanup() { globalThis.window = previousWindow; globalThis.fetch = previousFetch; }
  };
}

test('background profile reads preserve the save baseline until the fetched copy is accepted', async () => {
  const h = await setup();
  try {
    await h.cloud.fetchMasterProfileFromCloud();
    h.remoteEdit();
    const newer = await h.cloud.fetchMasterProfileFromCloud({ updateBaseline: false });
    assert.equal(h.cloud.getMasterProfileVersion(), 1);
    await assert.rejects(h.cloud.saveMasterProfileToCloud({ summary: 'Unsynced local edit' }), { code: 'PROFILE_SYNC_CONFLICT' });
    assert.equal(h.record().master_profile.summary, 'Other device');
    h.cloud.setMasterProfileBaseline(newer);
    await h.cloud.saveMasterProfileToCloud({ summary: 'Edited accepted cloud copy' });
    assert.equal(h.record().version, 3);
    assert.equal(h.record().master_profile.summary, 'Edited accepted cloud copy');
  } finally { h.cleanup(); }
});

test('a profile baseline from a different account is rejected', async () => {
  const h = await setup();
  try {
    assert.throws(() => h.cloud.setMasterProfileBaseline({ user_id: 'user_other', version: 8 }), /another account/);
  } finally { h.cleanup(); }
});

test('a retried profile save accepts identical cloud content after the version advanced', async () => {
  const h = await setup();
  try {
    await h.cloud.fetchMasterProfileFromCloud();
    h.remoteEdit();
    const saved = await h.cloud.saveMasterProfileToCloud({ summary: 'Other device' });
    assert.equal(saved.version, 2);
    assert.equal(h.cloud.getMasterProfileVersion(), 2);
  } finally { h.cleanup(); }
});

test('retrying a created resume reuses its ID and protects newer or different cloud content', async () => {
  const h = await setup();
  try {
    const resume = { personalInfo: { name: 'Candidate', title: 'Engineer' } };
    const options = { creationId: 'resume-retry' };
    await h.cloud.saveResumeToCloud(resume, options);
    const retry = await h.cloud.saveResumeToCloud({ personalInfo: { title: 'Engineer', name: 'Candidate' } }, options);
    assert.equal(retry.id, 'resume-retry');
    assert.equal(h.resumes.length, 1);
    await assert.rejects(
      h.cloud.saveResumeToCloud({ personalInfo: { name: 'Changed' } }, options),
      { code: 'SYNC_CONFLICT' }
    );
    assert.equal(h.resumes.length, 1);
    assert.equal(h.resumes[0].resume_data.personalInfo.name, 'Candidate');
  } finally { h.cleanup(); }
});
