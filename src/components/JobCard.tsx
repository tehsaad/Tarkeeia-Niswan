import { ReactElement, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import * as api from '../lib/api';
import type { Job, Role } from '../lib/types';
import { colors } from '../theme';
import { Badge, Button, Card, ErrorText, Muted } from './ui';

const HINT: Record<Role, Partial<Record<Job['status'], string>>> = {
  customer: {
    open: 'Waiting for a worker to accept.',
    assigned: 'A worker accepted. Pay into escrow so she can start.',
    funded: 'Money is held safely. The worker can start.',
    completed: 'The worker says the job is done. Check and release payment.',
    released: 'Paid. She can collect cash with her CNIC.',
    disputed: 'Under review. Money stays held until resolved.',
  },
  worker: {
    assigned: 'Waiting for the customer to put the money in escrow. Do not start yet.',
    funded: 'Money is held for you. You can start the work.',
    completed: 'Waiting for the customer to confirm.',
    released: 'Your money is ready. See "My payouts".',
    disputed: 'Under review. Money stays held until resolved.',
  },
};

export default function JobCard({ job, role, browsing, onChange }: {
  job: Job; role: Role; browsing?: boolean; onChange: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [other, setOther] = useState<{ full_name: string; phone: string } | null>(null);

  const otherId = role === 'customer' ? job.worker_id : job.customer_id;
  useEffect(() => {
    if (!browsing && otherId) api.getCounterparty(otherId).then(setOther).catch(() => {});
  }, [browsing, otherId]);

  const act = (key: string, fn: () => Promise<unknown>) => async () => {
    setErr(null); setBusy(key);
    try { await fn(); onChange(); } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };

  const fee = Math.max(20, Math.round(job.wage_pkr * 0.01));
  const a: ReactElement[] = [];
  if (browsing) a.push(<Button key="acc" title="Accept job" busy={busy === 'acc'} onPress={act('acc', () => api.acceptJob(job.id))} />);
  else if (role === 'customer') {
    if (job.status === 'assigned') a.push(<Button key="fund" title={`Pay Rs ${job.wage_pkr + fee} into escrow (simulated)`} busy={busy === 'fund'} onPress={act('fund', () => api.fundEscrow(job.id))} />);
    if (job.status === 'completed') a.push(<Button key="rel" title="Confirm & release payment" busy={busy === 'rel'} onPress={act('rel', () => api.releasePayment(job.id))} />);
    if (job.status === 'open' || job.status === 'assigned') a.push(<Button key="can" variant="ghost" title="Cancel job" busy={busy === 'can'} onPress={act('can', () => api.cancelJob(job.id))} />);
  } else {
    if (job.status === 'funded') a.push(<Button key="done" title="I have finished the work" busy={busy === 'done'} onPress={act('done', () => api.markCompleted(job.id))} />);
  }
  if (!browsing && (job.status === 'funded' || job.status === 'completed'))
    a.push(<Button key="dis" variant="danger" title="Report a problem" busy={busy === 'dis'} onPress={act('dis', () => api.raiseDispute(job.id, 'Reported from app'))} />);

  return (
    <Card>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontSize: 17, fontWeight: '700', color: colors.ink, flex: 1 }}>{job.title}</Text>
        <Badge status={job.status} />
      </View>
      <Text style={{ fontSize: 20, fontWeight: '800', color: colors.primary, marginVertical: 6 }}>Rs {job.wage_pkr.toLocaleString()}</Text>
      <Muted>{job.category} · {job.city}</Muted>
      {job.description ? <Text style={{ color: colors.ink, marginTop: 6 }}>{job.description}</Text> : null}
      {role === 'customer' && job.status === 'assigned' && <Muted>Transfer fee Rs {fee} is paid by you, so the worker gets her full wage.</Muted>}
      {other && <Text style={{ marginTop: 6, color: colors.ink }}>{role === 'customer' ? 'Worker' : 'Customer'}: {other.full_name} · {other.phone}</Text>}
      {!browsing && HINT[role][job.status] && <Text style={{ marginTop: 6, color: colors.muted, fontStyle: 'italic' }}>{HINT[role][job.status]}</Text>}
      <ErrorText msg={err} />
      <View style={{ marginTop: 8 }}>{a}</View>
    </Card>
  );
}
