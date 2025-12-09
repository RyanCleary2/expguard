import { useState } from 'react';
import { View, TextInput, Pressable, StyleSheet, Alert } from 'react-native';
import { router } from 'expo-router';
import { sendPasswordResetEmail } from 'firebase/auth';
import { auth } from '../../firebase/client';
import { ThemedText } from '../../components/themed-text';
import { ThemedView } from '../../components/themed-view';

export default function ResetPasswordScreen() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);

  const onReset = async () => {
    if (!email) {
      Alert.alert('Missing email', 'Please enter your email');
      return;
    }
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      Alert.alert('Check your email', 'We sent reset instructions.');
    } catch (e: any) {
      Alert.alert('Request failed', e?.message ?? 'Please try again later.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ThemedView style={styles.container}>
      <ThemedText type="title">Reset your password</ThemedText>
      <View style={styles.form}>
        <TextInput
          style={styles.input}
          value={email}
          onChangeText={setEmail}
          placeholder="Email"
          autoCapitalize="none"
          keyboardType="email-address"
        />
        <Pressable style={[styles.button, loading && styles.buttonDisabled]} onPress={onReset} disabled={loading}>
          <ThemedText style={styles.buttonText}>{loading ? 'Sending…' : 'Send reset link'}</ThemedText>
        </Pressable>
      </View>

      <View style={styles.linksRow}>
        <Pressable onPress={() => router.push('/(auth)/login' as any)}>
          <ThemedText type="link">Back to Sign in</ThemedText>
        </Pressable>
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, gap: 12, justifyContent: 'center' },
  form: { marginTop: 12, gap: 12 },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: '#fff' },
  button: { backgroundColor: '#FF9F0A', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: 'white', fontWeight: '600' },
  linksRow: { flexDirection: 'row', gap: 18, marginTop: 16, justifyContent: 'center' },
});
