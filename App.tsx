import { Figtree_400Regular, Figtree_600SemiBold, Figtree_700Bold } from '@expo-google-fonts/figtree';
import { NotoNaskhArabic_400Regular, NotoNaskhArabic_600SemiBold, NotoNaskhArabic_700Bold } from '@expo-google-fonts/noto-naskh-arabic';
import { NotoNastaliqUrdu_700Bold } from '@expo-google-fonts/noto-nastaliq-urdu';
import type { Session } from '@supabase/supabase-js';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, SafeAreaView, View } from 'react-native';
import { Txt } from './src/components/ui';
import { LangProvider, useLang } from './src/i18n';
import { DemoBar } from './src/components/Demo';
import { getMyProfile, isDemoEmail, isDemoTab, markDemoTab, startDemo } from './src/lib/api';
import { isConfigured, supabase } from './src/lib/supabase';
import type { Profile } from './src/lib/types';
import About from './src/screens/About';
import AdminApp from './src/screens/AdminApp';
import AuthScreen from './src/screens/AuthScreen';
import BusinessApp from './src/screens/BusinessApp';
import CustomerApp from './src/screens/CustomerApp';
import Landing from './src/screens/Landing';
import NewPassword from './src/screens/NewPassword';
import ProfileSetup from './src/screens/ProfileSetup';
import WorkerApp from './src/screens/WorkerApp';
import { colors } from './src/theme';

// No visible scrollbars on the web: pages still scroll by touch, wheel and keyboard.
if (Platform.OS === 'web' && typeof document !== 'undefined' && !document.getElementById('tn-noscrollbar')) {
  const st = document.createElement('style');
  st.id = 'tn-noscrollbar';
  st.textContent = '*{scrollbar-width:none;-ms-overflow-style:none}*::-webkit-scrollbar{display:none;width:0;height:0}';
  document.head.appendChild(st);
}

export default function App() {
  const [fontsReady] = useFonts({
    NotoNastaliqUrdu_700Bold, NotoNaskhArabic_400Regular, NotoNaskhArabic_600SemiBold, NotoNaskhArabic_700Bold,
    Figtree_400Regular, Figtree_600SemiBold, Figtree_700Bold,
  });
  // Never hold the page back for fonts for more than a moment: after 1.5 s the
  // text shows in a system font and switches when the web fonts arrive.
  const [waited, setWaited] = useState(false);
  useEffect(() => { const h = setTimeout(() => setWaited(true), 1500); return () => clearTimeout(h); }, []);
  return <LangProvider><Root fontsLoaded={fontsReady || waited} /></LangProvider>;
}

function Root({ fontsLoaded }: { fontsLoaded: boolean }) {
  const { rtl, t } = useLang();
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [openingDemo, setOpeningDemo] = useState(false);
  const [screen, setScreen] = useState<'landing' | 'auth' | 'about'>(Platform.OS === 'web' ? 'landing' : 'auth');

  const loadProfile = useCallback(async () => {
    try { setProfile(await getMyProfile()); } catch { setProfile(null); }
  }, []);

  useEffect(() => {
    if (!isConfigured) { setReady(true); return; }
    supabase.auth.getSession().then(async ({ data }) => {
      // A plain visit opens the home page. A link such as ?demo=worker or
      // ?demo=business opens a demo straight away; ?signin opens the sign-in page.
      const q = Platform.OS === 'web' ? new URLSearchParams(window.location.search) : null;
      if (q?.has('signin')) {
        window.history.replaceState(null, '', window.location.pathname);
        setScreen('auth');
      }
      const want = q?.get('demo') ?? null;
      if (want) setOpeningDemo(true);
      if (want === 'worker' || want === 'business') {
        window.history.replaceState(null, '', window.location.pathname);
        const s = data.session;
        if (!s || !isDemoEmail(s.user.email) || !s.user.email?.includes(`-${want}@`)) {
          try { await startDemo(want); setReady(true); return; } catch { /* fall back to the home page */ }
        } else markDemoTab();
      }
      let s = data.session;
      // A demo left over from an earlier visit is dropped, so the link always
      // opens the home page. Reloading the tab that runs the demo keeps it.
      if (Platform.OS === 'web' && s && isDemoEmail(s.user.email) && !isDemoTab()) {
        await supabase.auth.signOut({ scope: 'local' });
        s = null;
      }
      setSession(s);
      if (s) await loadProfile();
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      setSession(s);
      if (s) loadProfile(); else setProfile(null);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  const demo = !!session && !!profile && isDemoEmail(session.user.email);
  let body;
  if (!isConfigured) body = (
    <View style={{ padding: 24, gap: 8 }}>
      <Txt variant="title">Setup needed</Txt>
      <Txt variant="muted">Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY (see README).</Txt>
    </View>
  );
  else if (!ready || !fontsLoaded) body = (
    <View style={{ marginTop: 80, alignItems: 'center', gap: 14, paddingHorizontal: 24 }}>
      <ActivityIndicator color={colors.primary} size="large" />
      {fontsLoaded && openingDemo ? <Txt center variant="muted">{t('آپ کے لیے نمونہ کھل رہا ہے… نہ اکاؤنٹ، نہ پاس ورڈ۔', 'Opening a demo for you… no account, no password.')}</Txt> : null}
    </View>
  );
  else if (!session) {
    if (screen === 'landing') body = <Landing onSignIn={() => setScreen('auth')} onAbout={() => setScreen('about')} />;
    else if (screen === 'about') body = <About onBack={() => setScreen('landing')} />;
    else body = <AuthScreen onBack={Platform.OS === 'web' ? () => setScreen('landing') : undefined} />;
  } else if (recovering) body = <NewPassword onDone={() => setRecovering(false)} />;
  else if (!profile) body = <ProfileSetup onDone={loadProfile} />;
  else if (profile.role === 'admin') body = <AdminApp key={profile.id} profile={profile} />;
  else if (profile.role === 'worker') body = <WorkerApp key={profile.id} profile={profile} demo={demo} />;
  else if (profile.account_type === 'business') body = <BusinessApp key={profile.id} profile={profile} />;
  else body = <CustomerApp key={profile.id} profile={profile} />;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg, direction: rtl ? 'rtl' : 'ltr' }}>
      {demo && profile ? <DemoBar profile={profile} /> : null}
      {body}
      <StatusBar style="dark" />
    </SafeAreaView>
  );
}
