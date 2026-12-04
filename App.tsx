import type { Session } from '@supabase/supabase-js';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { H1, Muted } from './src/components/ui';
import { getMyProfile } from './src/lib/api';
import { isConfigured, supabase } from './src/lib/supabase';
import type { Profile } from './src/lib/types';
import AuthScreen from './src/screens/AuthScreen';
import Home from './src/screens/Home';
import NewPassword from './src/screens/NewPassword';
import ProfileSetup from './src/screens/ProfileSetup';
import { colors } from './src/theme';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);
  const [recovering, setRecovering] = useState(false);

  const loadProfile = useCallback(async () => {
    try { setProfile(await getMyProfile()); } catch { setProfile(null); }
  }, []);

  useEffect(() => {
    if (!isConfigured) { setReady(true); return; }
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      if (data.session) await loadProfile();
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      setSession(s);
      if (s) loadProfile(); else setProfile(null);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  let body;
  if (!isConfigured) {
    body = (
      <View>
        <H1>Setup needed</H1>
        <Muted>Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY (see README).</Muted>
      </View>
    );
  } else if (!ready) body = <ActivityIndicator color={colors.primary} />;
  else if (!session) body = <AuthScreen />;
  else if (recovering) body = <NewPassword onDone={() => setRecovering(false)} />;
  else if (!profile) body = <ProfileSetup onDone={loadProfile} />;
  else return (
    <SafeAreaView style={s.root}><View style={s.inner}><Home profile={profile} /></View><StatusBar style="dark" /></SafeAreaView>
  );

  return (
    <SafeAreaView style={s.root}>
      <ScrollView contentContainerStyle={s.inner}>{body}</ScrollView>
      <StatusBar style="dark" />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  inner: { flexGrow: 1, padding: 20, paddingTop: 40, width: '100%', maxWidth: 560, alignSelf: 'center' },
});
