import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Switch, Text, View } from 'react-native';
import JobCard from '../components/JobCard';
import PayoutCard from '../components/PayoutCard';
import { Button, Chips, ErrorText, Field, H1, H2, Muted } from '../components/ui';
import * as api from '../lib/api';
import { supabase } from '../lib/supabase';
import { CATEGORIES, Job, Payout, Profile } from '../lib/types';

type Tab = 'jobs' | 'find' | 'post' | 'payouts';

export default function Home({ profile }: { profile: Profile }) {
  const isWorker = profile.role === 'worker';
  const [tab, setTab] = useState<Tab>(isWorker ? 'find' : 'jobs');
  const [mine, setMine] = useState<Job[]>([]);
  const [open, setOpen] = useState<Job[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [wa, setWa] = useState(profile.whatsapp_opt_in);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      setMine(await api.listMyJobs(profile));
      if (isWorker) {
        setOpen(await api.listOpenJobs());
        setPayouts(await api.listMyPayouts());
      }
    } catch (e) { setErr((e as Error).message); } finally { setLoading(false); }
  }, [profile, isWorker]);

  useEffect(() => { load(); }, [load]);

  // Live updates: refresh when any job row this user can see changes.
  useEffect(() => {
    const ch = supabase.channel('jobs-' + profile.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jobs' }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [profile.id, load]);

  const tabs: { key: Tab; label: string }[] = isWorker
    ? [{ key: 'find', label: 'Find work' }, { key: 'jobs', label: 'My jobs' }, { key: 'payouts', label: 'My payouts' }]
    : [{ key: 'jobs', label: 'My jobs' }, { key: 'post', label: 'Post a job' }];

  return (
    <ScrollView refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />} contentContainerStyle={{ paddingBottom: 40 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <H1>Salaam, {profile.full_name.split(' ')[0]}</H1>
          <Muted>{isWorker ? 'Worker' : 'Customer'} · {profile.city}</Muted>
        </View>
        <Text onPress={() => api.signOut()} style={{ color: '#8E2C48', fontWeight: '600' }}>Sign out</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 }}>
        <Switch value={wa} onValueChange={async (on) => {
          setWa(on);
          try { await api.setWhatsAppOptIn(profile.id, on); } catch (e) { setWa(!on); setErr((e as Error).message); }
        }} />
        <Muted>WhatsApp updates {wa ? 'on' : 'off'}</Muted>
      </View>
      <View style={{ height: 12 }} />
      <Chips options={tabs.map((t) => t.label)} value={[tabs.find((t) => t.key === tab)!.label]}
        onChange={(v) => setTab(tabs.find((t) => t.label === v[0])!.key)} />
      <ErrorText msg={err} />

      {tab === 'find' && (open.length
        ? open.map((j) => <JobCard key={j.id} job={j} role="worker" browsing onChange={() => { load(); setTab('jobs'); }} />)
        : <Muted>No open jobs right now. Pull down to refresh.</Muted>)}

      {tab === 'jobs' && (mine.length
        ? mine.map((j) => <JobCard key={j.id} job={j} role={profile.role} onChange={load} />)
        : <Muted>No jobs yet.</Muted>)}

      {tab === 'payouts' && (payouts.length
        ? payouts.map((p) => <PayoutCard key={p.id} payout={p} onChange={load} />)
        : <Muted>No payouts yet. When a customer releases payment, it appears here.</Muted>)}

      {tab === 'post' && <PostJob city={profile.city ?? ''} onPosted={() => { load(); setTab('jobs'); }} />}
    </ScrollView>
  );
}

function PostJob({ city: defaultCity, onPosted }: { city: string; onPosted: () => void }) {
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [cat, setCat] = useState(CATEGORIES[0]);
  const [city, setCity] = useState(defaultCity);
  const [wage, setWage] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    setErr(null);
    const w = parseInt(wage, 10);
    if (title.trim().length < 3) return setErr('Add a short title');
    if (!(w >= 100)) return setErr('Wage must be at least Rs 100');
    setBusy(true);
    try { await api.postJob({ title: title.trim(), description: desc.trim(), category: cat, city: city.trim(), wage_pkr: w }); onPosted(); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <View>
      <H2>Post a job</H2>
      <Field label="Title" placeholder="e.g. Stitch 5 kurtas" value={title} onChangeText={setTitle} />
      <Chips options={CATEGORIES} value={[cat]} onChange={(v) => setCat(v[0])} />
      <Field label="Details" multiline value={desc} onChangeText={setDesc} />
      <Field label="City" value={city} onChangeText={setCity} />
      <Field label="Wage (PKR)" keyboardType="number-pad" value={wage} onChangeText={setWage} />
      <Muted>You pay into escrow only after a worker accepts. She is paid when you confirm the work is done.</Muted>
      <ErrorText msg={err} />
      <Button title="Post job" onPress={submit} busy={busy} />
    </View>
  );
}
