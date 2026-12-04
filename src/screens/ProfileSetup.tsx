import { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { createProfile, signOut } from '../lib/api';
import { CATEGORIES, Role } from '../lib/types';
import { Button, Chips, ErrorText, Field, H1, H2, Muted } from '../components/ui';

export default function ProfileSetup({ onDone }: { onDone: () => void }) {
  const [role, setRole] = useState<Role>('worker');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [cnic4, setCnic4] = useState('');
  const [wa, setWa] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    setErr(null);
    if (!name.trim() || !city.trim() || !phone.trim()) return setErr('Name, phone and city are required');
    if (role === 'worker' && !/^\d{4}$/.test(cnic4)) return setErr('Enter the last 4 digits of your CNIC');
    setBusy(true);
    try {
      await createProfile({ role, full_name: name.trim(), phone, city: city.trim(), skills, cnic_last4: role === 'worker' ? cnic4 : null, whatsapp_opt_in: wa });
      onDone();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <View>
      <H1>Set up your profile</H1>
      <H2>I am a…</H2>
      <Chips options={['worker', 'customer']} value={[role]} onChange={(v) => setRole(v[0] as Role)} />
      <Field label="Full name" value={name} onChangeText={setName} />
      <Field label="Mobile number" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
      <Field label="City" value={city} onChangeText={setCity} />
      {role === 'worker' && (
        <>
          <H2>Skills</H2>
          <Chips multi options={CATEGORIES} value={skills} onChange={setSkills} />
          <Field label="Last 4 digits of your CNIC" keyboardType="number-pad" maxLength={4} value={cnic4} onChangeText={setCnic4} />
          <Muted>You collect your pay in cash at a JazzCash / Easypaisa agent with your own CNIC and fingerprint. No bank account needed. Only you can collect it.</Muted>
        </>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16 }}>
        <Switch value={wa} onValueChange={setWa} />
        <Text style={{ flex: 1 }}>Send me job updates on WhatsApp · واٹس ایپ پر پیغامات بھیجیں</Text>
      </View>
      <Muted>Use the same number as your WhatsApp. Reply "help" on WhatsApp to see what you can do there, or "stop" to turn messages off.</Muted>
      <ErrorText msg={err} />
      <Button title="Save" onPress={save} busy={busy} />
      <Button title="Sign out" variant="ghost" onPress={signOut} />
    </View>
  );
}
