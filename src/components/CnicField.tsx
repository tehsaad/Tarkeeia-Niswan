import { useEffect, useState } from 'react';
import * as api from '../lib/api';
import { supabase } from '../lib/supabase';
import { Button, ErrorText, Field, Txt } from './ui';

type T = (ur: string, en: string) => string;

/** Plain-language message for a refused CNIC, or null if the error is something else. */
export function cnicError(code: string, t: T): string | null {
  switch (code) {
    case 'CNIC_format': return t('شناختی کارڈ کے پورے 13 ہندسے لکھیں', 'Enter all 13 digits of your CNIC');
    case 'CNIC_taken': return t('یہ شناختی کارڈ کسی اور اکاؤنٹ پر درج ہے۔ مدد کے لیے ہم سے رابطہ کریں۔', 'This CNIC is already on another account. Contact us for help.');
    case 'CNIC_locked': return t('آپ کا شناختی کارڈ تصدیق ہو چکا ہے۔ بدلنے کے لیے ہم سے رابطہ کریں۔', 'Your CNIC is verified. Contact us to change it.');
    case 'CNIC_limit': return t('بہت زیادہ کوششیں۔ ایک گھنٹے بعد دوبارہ کوشش کریں۔', 'Too many tries. Try again in an hour.');
    case 'CNIC_demo': return t('ڈیمو میں شناختی کارڈ محفوظ نہیں کیا جاتا۔', 'The demo does not store a CNIC.');
    default: return null;
  }
}

/** Shows the worker's masked CNIC, or lets her add it if none is stored yet. */
export function MyCnic({ t, onSaved }: { t: T; onSaved?: () => void }) {
  const [masked, setMasked] = useState<string | null | undefined>(undefined);
  const [cnic, setCnic] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setDemo(api.isDemoEmail(data.user?.email)));
    api.myCnicMasked().then(setMasked).catch(() => setMasked(null));
  }, []);
  if (masked === undefined) return null;
  if (demo) return <Txt variant="small">{t('ڈیمو: شناختی کارڈ نہیں مانگا جاتا۔', 'Demo: no CNIC is asked for or stored.')}</Txt>;
  if (masked) return <Txt variant="num" size={15}>CNIC {masked}</Txt>;
  return (
    <>
      <Field label={t('شناختی کارڈ نمبر', 'CNIC number')} ltr noVoice keyboardType="number-pad" maxLength={15} placeholder="35202-1234567-1"
        autoComplete="off" value={cnic} onChangeText={(v) => setCnic(api.formatCnic(v))} />
      <ErrorText msg={err} />
      <Button small title={t('شناختی کارڈ محفوظ کریں', 'Save CNIC')} busy={busy} onPress={async () => {
        setErr(null);
        if (!api.isCnic(cnic)) return setErr(cnicError('CNIC_format', t));
        setBusy(true);
        try { await api.setMyCnic(cnic); setCnic(''); setMasked(await api.myCnicMasked()); onSaved?.(); }
        catch (e) { setErr(cnicError((e as Error).message, t) ?? (e as Error).message); }
        finally { setBusy(false); }
      }} />
    </>
  );
}
