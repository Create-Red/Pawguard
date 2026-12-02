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
  Alert,
} from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '../../components/Icon';

import { supabase } from '../../config/supabase';
import { useAuth } from '../../context/AuthContext';
import { colors, fonts } from '../../Theme';

// ---------------------------------------------------------
// Forgot password with a 6-digit email code
//   Step 1  email    -> supabase.auth.resetPasswordForEmail
//   Step 2  code     -> supabase.auth.verifyOtp({ type: 'recovery' })
//   Step 3  password -> supabase.auth.updateUser({ password })
// ---------------------------------------------------------

const CODE_LENGTH = 6;
const RESEND_SECONDS = 60; // Supabase allows one email per address every 60 s
const MIN_PASSWORD = 6; // same as SignUpScreen

const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

export default function ForgotPasswordScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();

  const [step, setStep] = useState('email'); // 'email' | 'code' | 'password'
  const [email, setEmail] = useState(route?.params?.email || '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [cooldown, setCooldown] = useState(0);

  const { beginRecovery, endRecovery } = useAuth();

  const mounted = useRef(true);
  // True from a correct code until the new password is saved
  const inRecovery = useRef(false);

  useEffect(() => () => {
    mounted.current = false;
    // Left the screen without saving a new password: log out again,
    // so having the code alone does not keep anyone signed in.
    if (inRecovery.current) {
      inRecovery.current = false;
      endRecovery({ keepSession: false });
    }
  }, []);

  const cancelRecovery = async () => {
    if (!inRecovery.current) return;
    inRecovery.current = false;
    await endRecovery({ keepSession: false });
  };

  // Resend countdown
  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const cleanEmail = email.trim().toLowerCase();

  // ---------------------------------------------------------
  // Step 1: send the code
  // ---------------------------------------------------------
  const sendCode = async () => {
    setError('');
    if (!isEmail(cleanEmail)) {
      setError('Enter a valid email address.');
      return;
    }

    setBusy(true);
    try {
      // Only registered, confirmed accounts can reset a password
      const { data: status, error: checkErr } = await supabase.rpc('check_reset_email', {
        p_email: cleanEmail,
      });
      if (checkErr) {
        setError('Could not check this email. Check your internet and try again.');
        return;
      }
      if (status === 'not_found') {
        setError('No PawGuard account uses this email. Check the spelling or create an account.');
        return;
      }
      if (status === 'unconfirmed') {
        setError('This account is not confirmed yet. Log in to get a confirmation code first.');
        return;
      }

      const { error: err } = await supabase.auth.resetPasswordForEmail(cleanEmail);
      if (err) {
        if (err.status === 429 || /rate|seconds/i.test(err.message)) {
          setError('Please wait a minute before requesting another code.');
        } else {
          setError(err.message);
        }
        return;
      }
      setStep('code');
      setCode('');
      setCooldown(RESEND_SECONDS);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  // ---------------------------------------------------------
  // Step 2: check the code
  // ---------------------------------------------------------
  const verifyCode = async () => {
    setError('');
    if (code.length !== CODE_LENGTH) {
      setError(`Enter the ${CODE_LENGTH}-digit code from the email.`);
      return;
    }

    setBusy(true);
    // Tell AuthContext not to open the app when this code signs the user in
    beginRecovery();
    inRecovery.current = true;
    try {
      const { error: err } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: code,
        type: 'recovery',
      });
      if (err) {
        await cancelRecovery();
        setError('That code is wrong or has expired. Check the email or send a new code.');
        return;
      }
      setStep('password');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  // ---------------------------------------------------------
  // Step 3: save the new password
  // ---------------------------------------------------------
  const savePassword = async () => {
    setError('');
    if (password.length < MIN_PASSWORD) {
      setError(`Use at least ${MIN_PASSWORD} characters.`);
      return;
    }
    if (password !== confirm) {
      setError('The passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      const { error: err } = await supabase.auth.updateUser({ password });
      if (err) {
        if (/different from the old/i.test(err.message)) {
          setError('Choose a password different from your old one.');
        } else if (/session/i.test(err.message)) {
          await cancelRecovery();
          setError('Your reset session expired. Please request a new code.');
          setStep('email');
        } else {
          setError(err.message);
        }
        return;
      }

      // Done: let AuthContext use the session, which opens the app
      // with the user signed in under the new password.
      inRecovery.current = false;
      Alert.alert('Password changed', 'Your new password is saved.');
      await endRecovery({ keepSession: true });
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  // ---------------------------------------------------------
  // UI
  // ---------------------------------------------------------
  const titles = {
    email: ['Forgot password', `Enter the email you signed up with. We will send you a ${CODE_LENGTH}-digit code.`],
    code: ['Enter the code', `We sent a ${CODE_LENGTH}-digit code to ${cleanEmail}. It may take a minute, and check your spam folder.`],
    password: ['New password', `Choose a new password with at least ${MIN_PASSWORD} characters.`],
  };
  const [title, subtitle] = titles[step];

  const onBack = () => {
    setError('');
    if (step === 'code') setStep('email');
    else navigation?.goBack?.();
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
        {step !== 'password' && (
          <TouchableOpacity style={styles.back} onPress={onBack} hitSlop={12}>
            <Icon name="chevron-back" size={24} color={colors.ink} />
          </TouchableOpacity>
        )}

        <Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>

        {step === 'email' && (
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="Email"
            placeholderTextColor={colors.muted}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            returnKeyType="send"
            onSubmitEditing={sendCode}
            editable={!busy}
          />
        )}

        {step === 'code' && (
          <>
            <TextInput
              key="code"
              style={[styles.input, styles.codeInput]}
              value={code}
              onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, CODE_LENGTH))}
              placeholder={'•'.repeat(CODE_LENGTH)}
              placeholderTextColor={colors.muted}
              keyboardType="number-pad"
              maxLength={CODE_LENGTH}
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              autoFocus
              returnKeyType="done"
              onSubmitEditing={verifyCode}
              editable={!busy}
            />
            <TouchableOpacity
              onPress={sendCode}
              disabled={cooldown > 0 || busy}
              style={styles.linkWrap}
            >
              <Text style={[styles.link, (cooldown > 0 || busy) && styles.linkDisabled]}>
                {cooldown > 0 ? `Send a new code in ${cooldown}s` : 'Send a new code'}
              </Text>
            </TouchableOpacity>
          </>
        )}

        {step === 'password' && (
          <>
            <View style={styles.passwordRow}>
              <TextInput
                key="new-password"
                style={[styles.input, styles.secureInput, styles.passwordInput]}
                value={password}
                onChangeText={setPassword}
                placeholder="New password"
                placeholderTextColor={colors.muted}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoComplete="password-new"
                autoFocus
                editable={!busy}
              />
              <TouchableOpacity
                style={styles.eye}
                onPress={() => setShowPassword((v) => !v)}
                hitSlop={10}
              >
                <Icon name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.muted} />
              </TouchableOpacity>
            </View>
            <TextInput
              key="confirm-password"
              style={[styles.input, styles.secureInput]}
              value={confirm}
              onChangeText={setConfirm}
              placeholder="Confirm new password"
              placeholderTextColor={colors.muted}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoComplete="password-new"
              returnKeyType="done"
              onSubmitEditing={savePassword}
              editable={!busy}
            />
          </>
        )}

        {!!error && <Text style={styles.error}>{error}</Text>}

        <TouchableOpacity
          style={[styles.button, busy && styles.buttonBusy]}
          onPress={step === 'email' ? sendCode : step === 'code' ? verifyCode : savePassword}
          disabled={busy}
        >
          {busy ? (
            <ActivityIndicator color={colors.onAccent} />
          ) : (
            <Text style={styles.buttonText}>
              {step === 'email' ? 'Send code' : step === 'code' ? 'Verify code' : 'Save password'}
            </Text>
          )}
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
  title: {
    fontFamily: fonts.medium,
    fontSize: 28,
    color: colors.ink,
    marginTop: 8,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 21,
    color: colors.muted,
    marginTop: 8,
    marginBottom: 24,
  },
  input: {
    height: 54,
    borderRadius: 18,
    paddingHorizontal: 18,
    backgroundColor: colors.tile,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.ink,
    letterSpacing: 0,
    marginBottom: 12,
  },
  // Password fields: normal spacing so the hidden dots are not spread out
  secureInput: {
    letterSpacing: 0,
    fontSize: 16,
  },
  codeInput: {
    fontFamily: fonts.medium,
    fontSize: 26,
    letterSpacing: 12,
    textAlign: 'center',
  },
  passwordRow: {
    justifyContent: 'center',
  },
  passwordInput: {
    paddingRight: 52,
  },
  eye: {
    position: 'absolute',
    right: 16,
    top: 16,
  },
  linkWrap: {
    alignSelf: 'center',
    paddingVertical: 8,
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
  error: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.danger,
    marginTop: 4,
    marginBottom: 4,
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
});