import React, { useState } from 'react';

import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import Mascot from '../../components/Mascot';
import { supabase } from '../../config/supabase';
import { colors, fonts, tones } from '../../Theme';

// Labeled input that looks like the dashboard's info tiles.
function Field({ label, focused, error, right, ...inputProps }) {
  return (
    <View
      style={[
        styles.field,
        focused && styles.fieldFocused,
        error && styles.fieldError,
      ]}
    >
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.fieldRow}>
        <TextInput
          style={styles.input}
          placeholderTextColor={colors.muted}
          {...inputProps}
        />
        {right}
      </View>
    </View>
  );
}

export default function LoginScreen({ navigation }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [focused, setFocused] = useState(null); // 'email' | 'password' | null
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const canSubmit = email.trim().length > 0 && password.length > 0 && !loading;

  async function handleLogin() {
    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }

    setError('');
    setLoading(true);

    const cleanEmail = email.trim().toLowerCase();

    const { error: authError } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    setLoading(false);

    if (!authError) return; // AuthContext handles navigation

    // Account exists but the email was never confirmed:
    // send a fresh code and open the code screen.
    if (
      authError.code === 'email_not_confirmed' ||
      /not confirmed/i.test(authError.message)
    ) {
      navigation.navigate('VerifyEmail', { email: cleanEmail, resend: true });
      return;
    }

    if (authError.code === 'invalid_credentials' || /invalid login/i.test(authError.message)) {
      setError('Wrong email or password.');
      return;
    }

    setError(authError.message);
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Brand, same as the dashboard header */}
        <View style={styles.brand}>
          <Text style={styles.brandText}>PawGuard</Text>
          <View style={styles.brandDot} />
        </View>

        {/* Pastel hero card */}
        <View style={[styles.hero, { backgroundColor: tones.brand.bg }]}>
          <View style={styles.heroCopy}>
            <Text style={[styles.heroTitle, { color: tones.brand.text }]}>
              Welcome back
            </Text>
            <Text style={[styles.heroText, { color: tones.brand.pillText }]}>
              Sign in to check on your pet's health and location.
            </Text>
          </View>

          {/* The PawGuard dog, peeking over the card */}
          <Mascot animation="wave" size={196} style={styles.heroMascot} />
        </View>

        {/* Form */}
        <View style={styles.form}>
          <Field
            label="Email"
            placeholder="you@example.com"
            value={email}
            onChangeText={(t) => {
              setEmail(t);
              if (error) setError('');
            }}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            returnKeyType="next"
            focused={focused === 'email'}
            error={!!error}
            onFocus={() => setFocused('email')}
            onBlur={() => setFocused(null)}
          />

          <Field
            label="Password"
            placeholder="Your password"
            value={password}
            onChangeText={(t) => {
              setPassword(t);
              if (error) setError('');
            }}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            autoComplete="password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={handleLogin}
            focused={focused === 'password'}
            error={!!error}
            onFocus={() => setFocused('password')}
            onBlur={() => setFocused(null)}
            right={
              <TouchableOpacity
                onPress={() => setShowPassword((v) => !v)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              >
                <Text style={styles.toggle}>
                  {showPassword ? 'Hide' : 'Show'}
                </Text>
              </TouchableOpacity>
            }
          />

          {!!error && <Text style={styles.errorText}>{error}</Text>}

          <TouchableOpacity
            style={styles.forgot}
            onPress={() => navigation.navigate('ForgotPassword', { email: email.trim() })}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
          >
            <Text style={styles.forgotText}>Forgot password?</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.primaryButton, !canSubmit && styles.dimmed]}
          onPress={handleLogin}
          disabled={!canSubmit}
          accessibilityRole="button"
        >
          {loading ? (
            <ActivityIndicator color={colors.onAccent} />
          ) : (
            <Text style={styles.primaryButtonText}>Log in</Text>
          )}
        </TouchableOpacity>

        <View style={styles.footer}>
          <Text style={styles.footerText}>New to PawGuard?</Text>
          <TouchableOpacity
            onPress={() => navigation.navigate('SignUp')}
            hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
          >
            <Text style={styles.footerLink}>Create an account</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.white,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 64,
    paddingBottom: 40,
  },

  // Brand
  brand: {
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  brandText: {
    fontFamily: fonts.bold,
    fontSize: 22,
    color: colors.ink,
  },
  brandDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.accent,
    marginLeft: 3,
    marginBottom: 7,
  },

  // Hero card
  hero: {
    borderRadius: 30,
    paddingHorizontal: 22,
    paddingTop: 26,
    paddingBottom: 26,
    marginTop: 60, // room for the dog's head above the card
    minHeight: 150,
    justifyContent: 'center',
  },
  heroCopy: {
    paddingRight: 130, // keep text clear of the dog
  },
  heroMascot: {
    position: 'absolute',
    right: -14,
    bottom: 6, // taller than the card, so its head peeks over the top
  },
  heroTitle: {
    fontFamily: fonts.medium,
    fontSize: 28,
  },
  heroText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 6,
  },

  // Form
  form: {
    marginTop: 28,
    gap: 12,
  },
  field: {
    backgroundColor: colors.tile,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  fieldFocused: {
    borderColor: colors.accent,
  },
  fieldError: {
    borderColor: colors.danger,
  },
  fieldLabel: {
    fontFamily: fonts.regular,
    fontSize: 12,
    letterSpacing: 0.6,
    color: colors.tileLabel,
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 16,
    color: colors.ink,
    paddingVertical: Platform.OS === 'ios' ? 6 : 2,
    paddingHorizontal: 0,
  },
  toggle: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.ink,
    marginLeft: 10,
  },
  errorText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.danger,
    paddingHorizontal: 4,
  },

  forgot: { alignSelf: 'flex-end', paddingHorizontal: 4 },
  forgotText: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },

  // Button
  primaryButton: {
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.accent,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 28,
  },
  primaryButtonText: {
    fontFamily: fonts.medium,
    fontSize: 16,
    color: colors.onAccent,
  },
  dimmed: {
    opacity: 0.5,
  },

  // Footer
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 24,
    gap: 6,
  },
  footerText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.muted,
  },
  footerLink: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.ink,
    textDecorationLine: 'underline',
  },
});