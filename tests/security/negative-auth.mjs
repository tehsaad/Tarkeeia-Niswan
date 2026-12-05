// Negative authorization tests over the real API (PostgREST, RPC, Auth, Edge
// Functions), using synthetic demo accounts only. No real user data, no real
// money, and no WhatsApp message is sent (PIN "send" is never called).
//
//   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_ANON_KEY=<publishable key> node tests/security/negative-auth.mjs
//
// Each test states what must be refused. Exit code 1 if any test fails.
const URL_ = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_ANON_KEY;
if (!URL_ || !KEY) { console.error('Set SUPABASE_URL and SUPABASE_ANON_KEY'); process.exit(2); }

const results = [];
const test = async (name, fn) => {
  try { const ok = await fn(); results.push([ok === true, name, ok === true ? '' : String(ok)]); }
  catch (e) { results.push([false, name, 'threw: ' + e.message]); }
};

async function call(path, { method = 'GET', token, body, headers = {} } = {}) {
  const r = await fetch(URL_ + path, {
    method,
    headers: { apikey: KEY, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, json };
}
const rest = (table, q, o) => call(`/rest/v1/${table}${q ?? ''}`, o);
const rpc = (fn, args, token) => call(`/rest/v1/rpc/${fn}`, { method: 'POST', token, body: args ?? {} });
const denied = (r) => r.status === 401 || r.status === 403 || (r.status >= 400 && /permission denied|not allowed|42501/i.test(JSON.stringify(r.json)));
const failed = (r) => r.status >= 400;
const empty = (r) => r.status === 200 && Array.isArray(r.json) && r.json.length === 0;
const show = (r) => `${r.status} ${JSON.stringify(r.json).slice(0, 160)}`;

async function demo(side) {
  const r = await call('/functions/v1/demo', { method: 'POST', body: { action: 'start', side } });
  if (!r.json?.ok) throw new Error('demo start failed: ' + show(r));
  const me = await call('/auth/v1/user', { token: r.json.access_token });
  const sw = await call('/functions/v1/demo', { method: 'POST', token: r.json.access_token, body: { action: 'switch' } });
  const other = await call('/auth/v1/user', { token: sw.json.access_token });
  return side === 'worker'
    ? { worker: { token: r.json.access_token, id: me.json.id }, business: { token: sw.json.access_token, id: other.json.id } }
    : { business: { token: r.json.access_token, id: me.json.id }, worker: { token: sw.json.access_token, id: other.json.id } };
}

const A = await demo('worker');
const B = await demo('worker');
const jobsOf = async (who) => (await rest('jobs', '?select=id,customer_id,worker_id,status', { token: who.token })).json;
const bJobs = await jobsOf(B.business);
const bOpen = bJobs.find((j) => j.status === 'open');

// --- Signed-out visitors -------------------------------------------------
for (const t of ['profiles', 'jobs', 'payouts', 'escrow_transactions', 'disputes', 'notifications', 'whatsapp_messages']) {
  await test(`anon cannot read ${t}`, async () => { const r = await rest(t, '?select=*'); return denied(r) || empty(r) || show(r); });
}
for (const [fn, args] of [['post_job', { p_title: 'x', p_description: '', p_category: 'Other', p_city: 'Lahore', p_wage_pkr: 1000 }],
  ['accept_job', { p_job: bOpen.id }], ['my_profile', {}], ['admin_overview', {}], ['pin_verify', { p_phone: '923000000001', p_code_hash: 'x' }]]) {
  await test(`anon cannot call ${fn}`, async () => { const r = await rpc(fn, args); return denied(r) || show(r); });
}

// --- Profiles: minimal projection, no escalation, no cross-account writes --
await test('worker cannot select * from profiles (sensitive columns hidden)', async () => {
  const r = await rest('profiles', '?select=*', { token: A.worker.token }); return denied(r) || show(r);
});
for (const col of ['phone', 'cnic_last4', 'whatsapp_opt_in', 'phone_verified']) {
  await test(`counterparty column ${col} is not readable`, async () => {
    const r = await rest('profiles', `?select=id,${col}&id=eq.${A.business.id}`, { token: A.worker.token }); return denied(r) || show(r);
  });
}
await test('own sensitive fields come only from my_profile()', async () => {
  const r = await rpc('my_profile', {}, A.worker.token);
  return (r.status === 200 && r.json.length === 1 && r.json[0].id === A.worker.id) || show(r);
});
await test('my_profile() never returns another account', async () => {
  const r = await rpc('my_profile', {}, A.worker.token); return r.json.every((p) => p.id === A.worker.id) || show(r);
});
await test('a demo profile has no phone and no CNIC', async () => {
  const r = await rpc('my_profile', {}, A.worker.token); return (r.json[0].phone === null && r.json[0].cnic_last4 === null) || show(r);
});
for (const [col, val] of [['role', 'admin'], ['verified', true], ['phone', '923001234567'], ['phone_verified', true]]) {
  await test(`cannot set own ${col}`, async () => {
    const r = await rest('profiles', `?id=eq.${A.worker.id}`, { method: 'PATCH', token: A.worker.token, body: { [col]: val }, headers: { Prefer: 'return=minimal' } });
    return denied(r) || show(r);
  });
}
await test("cannot update another account's profile", async () => {
  await rest('profiles', `?id=eq.${B.worker.id}`, { method: 'PATCH', token: A.worker.token, body: { full_name: 'pwned' }, headers: { Prefer: 'return=minimal' } });
  const r = await rpc('my_profile', {}, B.worker.token); return r.json[0].full_name !== 'pwned' || 'name changed';
});
await test('cannot insert a profile for another id', async () => {
  const r = await rest('profiles', '', { method: 'POST', token: A.worker.token, body: { id: B.worker.id, role: 'worker', full_name: 'x', city: 'x' }, headers: { Prefer: 'return=minimal' } });
  return failed(r) || show(r);
});
await test('demo account cannot turn WhatsApp on', async () => {
  await rest('profiles', `?id=eq.${A.worker.id}`, { method: 'PATCH', token: A.worker.token, body: { whatsapp_opt_in: true }, headers: { Prefer: 'return=minimal' } });
  const r = await rpc('my_profile', {}, A.worker.token); return r.json[0].whatsapp_opt_in === false || 'opt-in stuck';
});

// --- Direct table writes are closed ------------------------------------
for (const [t, body] of [['jobs', { customer_id: A.business.id, title: 'xxx', category: 'Other', city: 'Lahore', wage_pkr: 1000 }],
  ['payouts', { job_id: bOpen.id, worker_id: A.worker.id, amount_pkr: 1, reference_code: '1' }],
  ['escrow_transactions', { job_id: bOpen.id, amount_pkr: 1 }], ['notifications', { profile_id: A.worker.id, kind: 'x', body: 'x' }],
  ['disputes', { job_id: bOpen.id, raised_by: A.worker.id, reason: 'xxx' }]]) {
  await test(`cannot insert into ${t} directly`, async () => {
    const r = await rest(t, '', { method: 'POST', token: A.business.token, body, headers: { Prefer: 'return=minimal' } }); return denied(r) || show(r);
  });
}
await test('cannot update jobs directly', async () => {
  const r = await rest('jobs', `?id=eq.${bOpen.id}`, { method: 'PATCH', token: B.business.token, body: { status: 'released' }, headers: { Prefer: 'return=minimal' } });
  return denied(r) || show(r);
});

// --- Demo isolation and cross-account job actions ----------------------
await test("worker A does not see pair B's open jobs", async () => {
  const mine = await jobsOf(A.worker); return !mine.some((j) => j.customer_id === B.business.id) || 'B job visible';
});
await test("worker A cannot accept pair B's job", async () => failed(await rpc('accept_job', { p_job: bOpen.id }, A.worker.token)) || 'accepted');
await test("business A cannot fund/cancel B's job", async () => {
  const f = await rpc('fund_escrow', { p_job: bOpen.id }, A.business.token);
  const c = await rpc('cancel_job', { p_job: bOpen.id }, A.business.token);
  return (failed(f) && failed(c)) || `${show(f)} | ${show(c)}`;
});
await test("worker A cannot read B's payouts", async () => {
  const r = await rest('payouts', `?worker_id=eq.${B.worker.id}&select=id`, { token: A.worker.token }); return empty(r) || show(r);
});
await test("worker A cannot mark B's payout collected", async () => {
  const p = (await rest('payouts', '?select=id', { token: B.worker.token })).json[0];
  return failed(await rpc('simulate_cash_collected', { p_payout: p.id }, A.worker.token)) || 'collected';
});
await test('a worker cannot post jobs', async () => failed(await rpc('post_job', { p_title: 'Test job', p_description: '', p_category: 'Other', p_city: 'Lahore', p_wage_pkr: 1000 }, A.worker.token)) || 'posted');
await test('post_job rejects unknown category and past dates', async () => {
  const a = await rpc('post_job', { p_title: 'Test job', p_description: '', p_category: 'Hacking', p_city: 'Lahore', p_wage_pkr: 1000 }, A.business.token);
  const b = await rpc('post_job', { p_title: 'Test job', p_description: '', p_category: 'Other', p_city: 'Lahore', p_wage_pkr: 1000, p_scheduled_on: '2020-01-01' }, A.business.token);
  return (failed(a) && failed(b)) || `${show(a)} | ${show(b)}`;
});

// --- Service-role-only and admin functions -----------------------------
for (const [fn, args] of [['pin_verify', { p_phone: '923000000001', p_code_hash: 'x' }], ['pin_request', { p_phone: '923000000001', p_code_hash: 'x', p_body: 'x' }],
  ['pin_auth_user', { p_email: 'x@phone.tarkeeia.app' }], ['pin_bind_phone', { p_uid: A.worker.id, p_phone: '923000000001' }],
  ['bridge_claim', { p_limit: 1 }], ['bridge_ack', { p_id: bOpen.id, p_ok: true }], ['bridge_check', { p_hash: 'x' }],
  ['demo_seed', { p_pair: A.worker.id, p_worker: A.worker.id, p_business: A.business.id, p_city: 'x' }], ['demo_cleanup', { p_hours: 1 }],
  ['demo_partner', { p_profile: B.worker.id }], ['demo_recent', {}], ['security_housekeeping', {}],
  ['wa_accept_job', { p_worker: A.worker.id, p_code: 'abcdef' }], ['wa_mark_done', { p_worker: A.worker.id, p_code: 'abcdef' }], ['wa_open_jobs', { p_worker: A.worker.id }],
  ['_notify', { p_profile: A.worker.id, p_job: null, p_kind: 'x', p_body: 'x' }], ['_payout_ref', {}], ['job_code', { p_id: bOpen.id }]]) {
  await test(`authenticated cannot call ${fn}`, async () => { const r = await rpc(fn, args, A.worker.token); return denied(r) || r.status === 404 || show(r); });
}
for (const [fn, args] of [['admin_overview', {}], ['admin_verify_worker', { p_worker: A.worker.id }], ['admin_resolve_dispute', { p_job: bOpen.id, p_release: true }]]) {
  await test(`non-admin cannot call ${fn}`, async () => { const r = await rpc(fn, args, A.business.token); return failed(r) || show(r); });
}

// --- Money flow: idempotency, uniqueness, dispute rules ----------------
const aOpen = (await jobsOf(A.business)).find((j) => j.status === 'open');
await rpc('accept_job', { p_job: aOpen.id }, A.worker.token);
await test('fund_escrow twice holds once (idempotent)', async () => {
  const f1 = await rpc('fund_escrow', { p_job: aOpen.id }, A.business.token);
  const f2 = await rpc('fund_escrow', { p_job: aOpen.id }, A.business.token);
  const e = await rest('escrow_transactions', `?job_id=eq.${aOpen.id}&select=id`, { token: A.business.token });
  return (f1.status === 200 && f2.status === 200 && e.json.length === 1) || `${show(f1)} | ${show(f2)} | ${show(e)}`;
});
await test("buyer's report does not fund the job (awaiting confirmation)", async () => {
  const j = await rest('jobs', `?id=eq.${aOpen.id}&select=status`, { token: A.business.token });
  return j.json[0]?.status === 'assigned' || show(j);
});
await test('buyer cannot confirm funding', async () => failed(await rpc('confirm_funding', { p_job: aOpen.id, p_source: 'admin' }, A.business.token)) || 'confirmed');
await test('buyer cannot use the payout confirmation', async () => failed(await rpc('confirm_payout', { p_payout: aOpen.id, p_to: 'paid' }, A.business.token)) || 'confirmed');
await test('worker cannot mark work done before payment is confirmed', async () => failed(await rpc('mark_completed', { p_job: aOpen.id }, A.worker.token)) || 'completed');
await rpc('demo_simulate', { p_job: aOpen.id, p_step: 'confirm_funding' }, A.business.token);
await test('dispute needs a reason', async () => failed(await rpc('raise_dispute', { p_job: aOpen.id, p_reason: '  ' }, A.worker.token)) || 'accepted empty');
await test('worker cannot release her own payment', async () => failed(await rpc('release_payment', { p_job: aOpen.id }, A.worker.token)) || 'released');
await rpc('mark_completed', { p_job: aOpen.id }, A.worker.token);
await test('release_payment twice gives one payout (idempotent, unique)', async () => {
  const r1 = await rpc('release_payment', { p_job: aOpen.id }, A.business.token);
  const r2 = await rpc('release_payment', { p_job: aOpen.id }, A.business.token);
  const p = await rest('payouts', `?job_id=eq.${aOpen.id}&select=id`, { token: A.worker.token });
  return (r1.status === 200 && r2.status === 200 && r1.json.id === r2.json.id && p.json.length === 1) || `${show(r1)} | ${show(r2)}`;
});
await test('release approval is not payment: payout starts pending, no reference', async () => {
  const p = await rest('payouts', `?job_id=eq.${aOpen.id}&select=status,reference_code`, { token: A.worker.token });
  return (p.json[0]?.status === 'pending' && p.json[0]?.reference_code === null) || show(p);
});
await rpc('demo_simulate', { p_job: aOpen.id, p_step: 'payout_ready' }, A.worker.token);
await test('payout reference is 10 digits once ready', async () => {
  const p = await rest('payouts', `?job_id=eq.${aOpen.id}&select=reference_code`, { token: A.worker.token });
  return /^\d{10}$/.test(p.json[0]?.reference_code) || show(p);
});
await rpc('demo_simulate', { p_job: aOpen.id, p_step: 'payout_collected' }, A.worker.token);
await test('cannot dispute once the payout is collected', async () => failed(await rpc('raise_dispute', { p_job: aOpen.id, p_reason: 'late change' }, A.business.token)) || 'disputed');
const second = (await jobsOf(A.business)).find((j) => j.status === 'open');
await rpc('accept_job', { p_job: second.id }, A.worker.token);
await rpc('report_funding', { p_job: second.id }, A.business.token);
await rpc('demo_simulate', { p_job: second.id, p_step: 'confirm_funding' }, A.business.token);
await test('only one open dispute per job (a repeat returns the same one)', async () => {
  const d1 = await rpc('raise_dispute', { p_job: second.id, p_reason: 'did not come' }, A.business.token);
  const d2 = await rpc('raise_dispute', { p_job: second.id, p_reason: 'again' }, A.worker.token);
  return (d1.status === 200 && (failed(d2) || d2.json.id === d1.json.id)) || `${show(d1)} | ${show(d2)}`;
});
await test('demo worker can mark own payout collected (positive control)', async () => {
  const p = (await rest('payouts', '?select=id,status&status=eq.ready', { token: A.worker.token })).json[0];
  const r = await rpc('simulate_cash_collected', { p_payout: p.id }, A.worker.token); return r.status === 200 || show(r);
});

// --- Auth and Edge Functions -------------------------------------------
await test('cannot sign up into the phone domain', async () => failed(await call('/auth/v1/signup', { method: 'POST', body: { email: '923001112223@phone.tarkeeia.app', password: '123456' } })) || 'signed up');
await test('cannot sign up into the demo domain', async () => failed(await call('/auth/v1/signup', { method: 'POST', body: { email: 'demo-x-worker@demo.tarkeeia.app', password: 'Aa123456!' } })) || 'signed up');
await test('demo account cannot change its email', async () => {
  const r = await call('/auth/v1/user', { method: 'PUT', token: A.worker.token, body: { email: 'someone@gmail.com' } }); return failed(r) || show(r);
});
await test('wrong PIN is refused without side effects', async () => {
  const r = await call('/functions/v1/whatsapp-pin', { method: 'POST', body: { action: 'verify', phone: '03000000001', pin: '123456' } });
  return (r.json?.ok === false && r.json?.reason === 'pin' && !r.json.access_token) || show(r);
});
await test('demo switch refuses a non-demo/invalid token', async () => {
  const r = await call('/functions/v1/demo', { method: 'POST', token: 'not-a-jwt', body: { action: 'switch' } }); return (r.json?.ok === false) || show(r);
});
// Full CNIC (migration 0014): never stored for demo accounts, never readable by non-admins.
await test('demo account cannot store a CNIC', async () => {
  const r = await rpc('set_my_cnic', { p_cnic: '0000000000099' }, A.worker.token); return r.json?.reason === 'demo' || show(r);
});
await test('anon cannot call set_my_cnic', async () => denied(await rpc('set_my_cnic', { p_cnic: '0000000000099' })) || 'allowed');
await test('non-admin cannot read a full CNIC', async () => {
  const r = await rpc('admin_worker_cnic', { p_worker: A.worker.id }, A.business.token); return failed(r) || show(r);
});
await test('anon cannot read a full CNIC', async () => denied(await rpc('admin_worker_cnic', { p_worker: A.worker.id })) || 'allowed');
await test('identities table is not exposed over the API', async () => failed(await rest('identities', '?select=*', { token: A.worker.token })) || 'readable');
await test('demo profile has no CNIC digits', async () => {
  const r = await rpc('my_profile', {}, A.worker.token); return (r.json?.[0] && r.json[0].cnic_last4 === null) || show(r);
});
await test('bridge refuses requests without its key', async () => {
  const r = await call('/functions/v1/whatsapp-bridge', { method: 'POST', body: { action: 'outbox' }, headers: { 'x-bridge-key': 'x'.repeat(30) } }); return r.status === 401 || show(r);
});

// -------------------------------------------------------------------------
const pass = results.filter((r) => r[0]).length;
for (const [ok, name, why] of results) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${why ? '  — ' + why : ''}`);
console.log(`\n${pass}/${results.length} passed`);
console.log('Synthetic demo users used:', [A.worker.id, A.business.id, B.worker.id, B.business.id].join(' '));
process.exit(pass === results.length ? 0 : 1);
