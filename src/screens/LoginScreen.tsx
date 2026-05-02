import React, {useState} from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
} from 'react-native';
import {NativeStackNavigationProp} from '@react-navigation/native-stack';
import {RootStackParamList} from '../navigation/AppNavigator';
import {login, fetchPermissions} from '../services/api';
import {decryptSipCredentials} from '../utils/crypto';
import {SipService} from '../services/sip';
import {useAuthStore} from '../store/authStore';

type Props = {
  navigation: NativeStackNavigationProp<RootStackParamList, 'Login'>;
};

export default function LoginScreen({navigation}: Props) {
  const [username, setUsername] = useState('sumit.mishra.1994');
  const [password, setPassword] = useState('asPW?!$2.Cw8!Up2sUCU');
  const [domain,   setDomain]   = useState('tpbx.talkwisely.io');
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState<string | null>(null);

  const {setTokens, setSipCredentials} = useAuthStore();

  const handleLogin = async () => {
    if (!username.trim() || !password.trim() || !domain.trim()) {
      setError('All fields are required.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // Step 1: Get JWT tokens
      const loginRes: any = await login(username.trim(), password, domain.trim());
      console.log('[Login] raw login response:', loginRes);
      
      const access = loginRes.access || loginRes.data?.access;
      const refresh = loginRes.refresh || loginRes.data?.refresh;
      
      if (!access) {
        throw new Error('Access token is missing from the login response');
      }
      
      setTokens(access, refresh);

      // Step 2: Fetch encrypted SIP credentials
      const perms = await fetchPermissions(access);
      const encryptedUser = perms.data.encrypted_user;

      // Step 3: Decrypt
      const sipCreds = decryptSipCredentials(encryptedUser);
      setSipCredentials(sipCreds);

      // Step 4: Initialise SIP UA (registration happens in DiallerScreen)
      // We pass a no-op here; DiallerScreen will re-init with proper callbacks
      SipService.init(sipCreds, {
        onRegistrationStatus: () => {},
        onCallStatus: () => {},
      });

      navigation.replace('Dialler');
    } catch (err: any) {
      console.error('[Login] Error:', err);
      const msg =
        err?.response?.data?.detail ||
        err?.message ||
        'Login failed. Please check your credentials.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.brand}>TalkWisely</Text>
          <Text style={styles.subtitle}>Sign in to your SIP account</Text>
        </View>

        <View style={styles.form}>
          <Text style={styles.label}>Username</Text>
          <TextInput
            style={styles.input}
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="username"
            placeholderTextColor="#999"
          />

          <Text style={styles.label}>Password</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="password"
            placeholderTextColor="#999"
          />

          <Text style={styles.label}>SIP Domain</Text>
          <TextInput
            style={styles.input}
            value={domain}
            onChangeText={setDomain}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="tpbx.talkwisely.io"
            placeholderTextColor="#999"
          />

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <TouchableOpacity
            style={[styles.button, loading && styles.buttonDisabled]}
            onPress={handleLogin}
            disabled={loading}
            activeOpacity={0.8}>
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.buttonText}>Sign In</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1, backgroundColor: '#0f172a'},
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 28,
    backgroundColor: '#0f172a',
  },
  header: {marginBottom: 36},
  brand: {
    fontSize: 30,
    fontWeight: '700',
    color: '#7ec8e3',
    marginBottom: 6,
  },
  subtitle: {fontSize: 15, color: '#64748b'},
  form: {},
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: '#94a3b8',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  input: {
    backgroundColor: '#1e293b',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    padding: 14,
    fontSize: 15,
    color: '#f1f5f9',
    marginBottom: 18,
  },
  error: {
    color: '#f87171',
    fontSize: 13,
    marginBottom: 14,
    backgroundColor: '#450a0a',
    padding: 10,
    borderRadius: 8,
  },
  button: {
    backgroundColor: '#4ba3c7',
    borderRadius: 10,
    padding: 16,
    alignItems: 'center',
    marginTop: 6,
  },
  buttonDisabled: {opacity: 0.6},
  buttonText: {color: '#fff', fontSize: 16, fontWeight: '600'},
});
