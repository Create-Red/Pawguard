import React, { useEffect, useRef, useState } from 'react';

import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
} from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '../../components/Icon';

import { supabase } from '../../config/supabase';
import { colors, fonts } from '../../Theme';

// ---------------------------------------------------------
// Confirm a new account with the 6-digit code from the email
//   verify -> supabase.auth.verifyOtp({ type: 'email' })
//   resend -> supabase.auth.resend({ type: 'signup' })
// After a correct code the user is signed in, and the app's
// onAuthStateChange listener takes them into the app.
// ---------------------------------------------------------

const CODE_LENGTH = 6;
const RESEND_SECONDS = 60; // Supabase allows one email per address every 60 s

export default function VerifyEmailScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();

  const email = (route?.params?.email || '').trim().toLowerCase();
  // Login sends { resend: true } when the account exists but was never confirmed
  const resendOnOpen = !!route?.params?.resend;

  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [cooldown, setCooldown] = useState(resendOnOpen ? 0 : RESEND_SECONDS);

  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  // Coming from Login with an unconfirmed account: send a fresh code once
  useEffect(() => {
    if (resendOnOpen && email) resendCode();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const verify = async (value = code) => {
    setError('');
    setInfo('');
    if (value.length !== CODE_LENGTH) {
      setError(`Enter the ${CODE_LENGTH}-digit code from the email.`);
      return;
    }

    setBusy(true);
    try {
      const { error: err } = await supabase.auth.verifyOtp({
        email,
        token: value,
        type: 'email',
      });
      if (err) {
        setError('That code is wrong or has expired. Check the email or send a new code.');
        return;
      }
      // Success: the user is now signed in. The auth listener switches
      // to the main app. Nothing else to do here.
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const resendCode = async () => {
    setError('');
    setInfo('');
    if (!email) {
      setError('Email missing. Go back and sign up again.');
      return;
    }

    setBusy(true);
    try {
      const { error: err } = await supabase.auth.resend({ type: 'signup', email });
      if (err) {
        if (err.status === 429 || /rate|seconds/i.test(err.message)) {
          setError('Please wait a minute before requesting another code.');
        } else {
          setError(err.message);
        }
        return;
      }
      setInfo('A new code is on its way.');
      setCode('');
      setCooldown(RESEND_SECONDS);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const onChangeCode = (t) => {
    const digits = t.replace(/\D/g, '').slice(0, CODE_LENGTH);
    setCode(digits);
    if (digits.length === CODE_LENGTH && !busy) verify(digits); // auto-submit
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
      >
        <TouchableOpacity style={styles.back} onPress={() => navigation?.goBack?.()} hitSlop={12}>
          <Icon name="chevron-back" size={24} color={colors.ink} />
        </TouchableOpacity>

        <View style={styles.badge}>
          <Icon name="mail-outline" size={30} color={colors.ink} />
        </View>

        <Text style={styles.title}>Check your email</Text>
        <Text style={styles.subtitle}>
          We sent a {CODE_LENGTH}-digit code to{'\n'}
          <Text style={styles.email}>{email}</Text>
          {'\n'}It may take a minute. Check your spam folder too.
        </Text>

        <TextInput
          style={styles.codeInput}
          value={code}
          onChangeText={onChangeCode}
          placeholder={'•'.repeat(CODE_LENGTH)}
          placeholderTextColor={colors.muted}
          keyboardType="number-pad"
          maxLength={CODE_LENGTH}
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          autoFocus
          returnKeyType="done"
          onSubmitEditing={() => verify()}
          editable={!busy}
        />

        {!!error && <Text style={styles.error}>{error}</Text>}
        {!!info && <Text style={styles.info}>{info}</Text>}

        <TouchableOpacity
          style={[styles.button, busy && styles.buttonBusy]}
          onPress={() => verify()}
          disabled={busy}
        >
          {busy ? (
            <ActivityIndicator color={colors.onAccent} />
          ) : (
            <Text style={styles.buttonText}>Confirm email</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          onPress={resendCode}
          disabled={cooldown > 0 || busy}
          style={styles.linkWrap}
        >
          <Text style={[styles.link, (cooldown > 0 || busy) && styles.linkDisabled]}>
            {cooldown > 0 ? `Send a new code in ${cooldown}s` : 'Send a new code'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={() => navigation?.goBack?.()} style={styles.linkWrap}>
          <Text style={styles.smallLink}>Wrong email? Go back</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.white,
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 24,
  },
  back: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    marginBottom: 8,
  },
  badge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#DCE3D6',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
  },
  title: {
    fontFamily: fonts.medium,
    fontSize: 28,
    color: colors.ink,
    marginTop: 18,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.muted,
    marginTop: 8,
    marginBottom: 24,
  },
  email: {
    fontFamily: fonts.medium,
    color: colors.ink,
  },
  codeInput: {
    height: 64,
    borderRadius: 20,
    backgroundColor: colors.tile,
    fontFamily: fonts.medium,
    fontSize: 28,
    letterSpacing: 14,
    textAlign: 'center',
    color: colors.ink,
    marginBottom: 12,
  },
  error: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.danger,
    marginTop: 4,
  },
  info: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.muted,
    marginTop: 4,
  },
  button: {
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.accent,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 16,
  },
  buttonBusy: {
    opacity: 0.7,
  },
  buttonText: {
    fontFamily: fonts.medium,
    fontSize: 16,
    color: colors.onAccent,
  },
  linkWrap: {
    alignSelf: 'center',
    paddingVertical: 10,
  },
  link: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.ink,
    textDecorationLine: 'underline',
  },
  linkDisabled: {
    color: colors.muted,
  },
  smallLink: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.muted,
  },
});