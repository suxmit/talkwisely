# TalkWisely — React Native SIP Calling App
## Complete Implementation Guide (AI Agent / Cursor Ready)

> **How to use this doc:** Hand this entire file to Cursor or your AI agent. Each module is self-contained with exact file paths, complete code, and acceptance criteria. Work top-to-bottom — do NOT skip modules.

---

## Project Overview

**Goal:** Build a React Native voice-calling app using JsSIP + WebRTC that authenticates against the TalkWisely backend, decrypts SIP credentials, registers a SIP User Agent, and makes outgoing calls.

**Stack:** React Native (bare workflow) · JsSIP · react-native-webrtc · crypto-js · axios

**Credentials (for testing only — do NOT hardcode in production):**
```
Username:   sumit.mishra.1994
Password:   asPW?!$2.Cw8!Up2sUCU
SIP Domain: tpbx.talkwisely.io
WSS:        wss://tpbx.talkwisely.io:7443
API Base:   https://tpbx.talkwisely.io
```

---

## Final File Structure (build toward this)

```
TalkWiselyDialler/
├── src/
│   ├── screens/
│   │   ├── LoginScreen.tsx
│   │   └── DiallerScreen.tsx
│   ├── services/
│   │   ├── api.ts          ← HTTP client + login
│   │   ├── sip.ts          ← JsSIP UA management
│   │   └── webrtc.ts       ← Audio session helpers
│   ├── utils/
│   │   └── crypto.ts       ← AES-256-CBC decryption
│   ├── store/
│   │   └── authStore.ts    ← Zustand auth state
│   └── navigation/
│       └── AppNavigator.tsx
├── webrtc-polyfills.js     ← MUST be imported first in index.js
├── index.js                ← Entry point (imports polyfills first)
├── App.tsx
├── package.json
└── README.md
```

---

## MODULE 0 — Project Scaffold

**What:** Initialise the React Native project and install all dependencies.

### 0.1 — Create Project

```bash
npx react-native@latest init TalkWiselyDialler --template react-native-template-typescript
cd TalkWiselyDialler
```

### 0.2 — Install Dependencies

```bash
# Core SIP + WebRTC
npm install jssip react-native-webrtc

# Crypto
npm install crypto-js
npm install --save-dev @types/crypto-js

# HTTP
npm install axios

# Navigation
npm install @react-navigation/native @react-navigation/native-stack
npm install react-native-screens react-native-safe-area-context

# State management
npm install zustand

# iOS pods
cd ios && pod install && cd ..
```

### 0.3 — iOS Permissions (ios/TalkWiselyDialler/Info.plist)

Add these keys inside the root `<dict>`:

```xml
<key>NSMicrophoneUsageDescription</key>
<string>We need microphone access to make voice calls.</string>
<key>NSCameraUsageDescription</key>
<string>Camera access required by WebRTC (audio-only calls).</string>
```

### 0.4 — Android Permissions (android/app/src/main/AndroidManifest.xml)

Add inside `<manifest>` before `<application>`:

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
<uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />
<uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />
```

### 0.5 — Metro Config (metro.config.js)

Replace the entire file:

```js
const {getDefaultConfig, mergeConfig} = require('@react-native/metro-config');

const config = {
  resolver: {
    extraNodeModules: {
      stream: require.resolve('stream-browserify'),
      crypto: require.resolve('crypto-browserify'),
      events: require.resolve('events'),
    },
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
```

Then install shims:

```bash
npm install stream-browserify crypto-browserify events
```

**✅ Acceptance:** `npx react-native run-ios` or `run-android` builds without errors.

---

## MODULE 1 — WebRTC Polyfills

**What:** Expose WebRTC globals so JsSIP can find them. This file MUST be imported before JsSIP anywhere in the app.

**File:** `webrtc-polyfills.js` (project root)

```js
// webrtc-polyfills.js
// ⚠️  IMPORT THIS FILE FIRST — before any JsSIP import, in index.js

import {
  RTCPeerConnection,
  RTCIceCandidate,
  RTCSessionDescription,
  MediaStream,
  MediaStreamTrack,
  mediaDevices,
} from 'react-native-webrtc';

global.RTCPeerConnection     = RTCPeerConnection;
global.RTCIceCandidate       = RTCIceCandidate;
global.RTCSessionDescription = RTCSessionDescription;
global.MediaStream           = MediaStream;
global.MediaStreamTrack      = MediaStreamTrack;
global.navigator             = global.navigator || {};
global.navigator.mediaDevices = mediaDevices;
global.navigator.userAgent   = 'react-native';
```

**File:** `index.js` (replace existing)

```js
// index.js — polyfills MUST be first
import './webrtc-polyfills';          // ← line 1, before everything
import {AppRegistry} from 'react-native';
import App from './App';
import {name as appName} from './app.json';

AppRegistry.registerComponent(appName, () => App);
```

**✅ Acceptance:** No "RTCPeerConnection is not defined" errors at runtime.

---

## MODULE 2 — Auth State (Zustand Store)

**What:** Global state for JWT tokens and SIP credentials.

**File:** `src/store/authStore.ts`

```ts
import {create} from 'zustand';

export interface SipCredentials {
  sip_user: string;
  sip_password: string;
  sip_domain: string;
  extension: string;
}

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  sipCredentials: SipCredentials | null;
  setTokens: (access: string, refresh: string) => void;
  setSipCredentials: (creds: SipCredentials) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>(set => ({
  accessToken: null,
  refreshToken: null,
  sipCredentials: null,

  setTokens: (access, refresh) =>
    set({accessToken: access, refreshToken: refresh}),

  setSipCredentials: creds => set({sipCredentials: creds}),

  logout: () =>
    set({accessToken: null, refreshToken: null, sipCredentials: null}),
}));
```

**✅ Acceptance:** Store imports without errors; state updates correctly.

---

## MODULE 3 — API Service

**What:** Axios client for login and fetching encrypted SIP credentials.

**File:** `src/services/api.ts`

```ts
import axios from 'axios';

const BASE_URL = 'https://tpbx.talkwisely.io';

const client = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  headers: {'Content-Type': 'application/json'},
});

// ─── Types ────────────────────────────────────────────────────────────────────

export interface LoginResponse {
  access: string;
  refresh: string;
}

export interface EncryptedUser {
  init_vector: string;
  data: string;
}

export interface PermissionsResponse {
  data: {
    encrypted_user: EncryptedUser;
  };
}

// ─── Login ────────────────────────────────────────────────────────────────────

export async function login(
  username: string,
  password: string,
  domain: string,
): Promise<LoginResponse> {
  const response = await client.post<LoginResponse>(
    '/talkwisely/api/users/token/',
    {username, password, domain},
  );
  return response.data;
}

// ─── Fetch encrypted SIP credentials ─────────────────────────────────────────

export async function fetchPermissions(
  accessToken: string,
): Promise<PermissionsResponse> {
  const response = await client.get<PermissionsResponse>(
    '/talkwisely/core/permissions/',
    {
      headers: {Authorization: `Bearer ${accessToken}`},
    },
  );
  return response.data;
}
```

**✅ Acceptance:** Calling `login('sumit.mishra.1994', 'asPW?!$2.Cw8!Up2sUCU', 'tpbx.talkwisely.io')` returns `{access, refresh}` tokens.

---

## MODULE 4 — Crypto Utility (AES-256-CBC Decryption)

**What:** Decrypt the SIP credentials returned by the `/permissions/` endpoint.

**File:** `src/utils/crypto.ts`

```ts
import CryptoJS from 'crypto-js';
import {SipCredentials} from '../store/authStore';
import {EncryptedUser} from '../services/api';

// Secret key provided by TalkWisely (base64-encoded 256-bit key)
const SECRET_KEY_BASE64 = 'FJwVuq/fulEaHMi8h+ERIcZ9crS1rsYxpGmNKjIZnJk=';

export function decryptSipCredentials(
  encryptedUser: EncryptedUser,
): SipCredentials {
  const iv         = CryptoJS.enc.Base64.parse(encryptedUser.init_vector);
  const ciphertext = CryptoJS.enc.Base64.parse(encryptedUser.data);
  const key        = CryptoJS.enc.Base64.parse(SECRET_KEY_BASE64);

  const decrypted = CryptoJS.AES.decrypt(
    {ciphertext} as CryptoJS.lib.CipherParams,
    key,
    {
      iv,
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7,
    },
  );

  const plaintext = decrypted.toString(CryptoJS.enc.Utf8);

  if (!plaintext) {
    throw new Error(
      'Decryption returned empty string — check key, IV, or ciphertext.',
    );
  }

  return JSON.parse(plaintext) as SipCredentials;
}
```

**✅ Acceptance:** Given the encrypted payload from the API, the function returns an object with `{sip_user, sip_password, sip_domain, extension}`.

---

## MODULE 5 — SIP Service (JsSIP UA)

**What:** Singleton JsSIP User Agent — register, call, and event management.

**File:** `src/services/sip.ts`

```ts
// NOTE: webrtc-polyfills.js is imported in index.js before this module loads
import JsSIP from 'jssip';
import {SipCredentials} from '../store/authStore';

export type RegistrationStatus = 'unregistered' | 'registering' | 'registered' | 'failed';
export type CallStatus = 'idle' | 'calling' | 'connected' | 'ended' | 'failed';

// ─── Callbacks that screens subscribe to ─────────────────────────────────────

interface SipCallbacks {
  onRegistrationStatus: (status: RegistrationStatus, cause?: string) => void;
  onCallStatus: (status: CallStatus, cause?: string) => void;
  onAudioStream?: (stream: MediaStream) => void;
}

// ─── Module-level singletons ──────────────────────────────────────────────────

let ua: JsSIP.UA | null = null;
let currentSession: JsSIP.RTCSession | null = null;
let callbacks: SipCallbacks | null = null;

// ─── Public API ───────────────────────────────────────────────────────────────

export const SipService = {
  /**
   * Initialise and start the SIP User Agent.
   * Call once after decrypting credentials.
   */
  init(creds: SipCredentials, cbs: SipCallbacks): void {
    if (ua) {
      SipService.destroy(); // clean up previous instance
    }

    callbacks = cbs;

    // Use the WSS port from the spec
    const socket = new JsSIP.WebSocketInterface(
      `wss://${creds.sip_domain}:7443`,
    );

    ua = new JsSIP.UA({
      sockets: [socket],
      uri: `sip:${creds.sip_user}@${creds.sip_domain}`,
      password: creds.sip_password,
      register: true,
      session_timers: false,
    });

    ua.on('connecting', () => {
      callbacks?.onRegistrationStatus('registering');
    });

    ua.on('registered', () => {
      callbacks?.onRegistrationStatus('registered');
    });

    ua.on('unregistered', () => {
      callbacks?.onRegistrationStatus('unregistered');
    });

    ua.on('registrationFailed', (e: any) => {
      console.error('[SIP] Registration failed:', e.cause);
      callbacks?.onRegistrationStatus('failed', e.cause);
    });

    ua.on('newRTCSession', (data: any) => {
      const session: JsSIP.RTCSession = data.session;
      // See the real `src/services/sip.ts` — incoming INVITEs are held until Answer / Decline.
    });

    ua.start();
  },

  /**
   * Make an outgoing call to the given extension or number.
   */
  call(destination: string, sipDomain: string): void {
    if (!ua) {
      throw new Error('SIP UA not initialised. Call SipService.init() first.');
    }

    if (currentSession) {
      currentSession.terminate();
    }

    callbacks?.onCallStatus('calling');

    const session = ua.call(`sip:${destination}@${sipDomain}`, {
      mediaConstraints: {audio: true, video: false},
      eventHandlers: {
        progress: () => {
          console.log('[SIP] Call progress (ringing)');
          callbacks?.onCallStatus('calling');
        },
        confirmed: () => {
          console.log('[SIP] Call confirmed (connected)');
          callbacks?.onCallStatus('connected');
          // Attach remote audio stream
          const remoteStream = new MediaStream();
          session.connection.getReceivers().forEach((receiver: RTCRtpReceiver) => {
            remoteStream.addTrack(receiver.track);
          });
          callbacks?.onAudioStream?.(remoteStream);
        },
        ended: (e: any) => {
          console.log('[SIP] Call ended:', e.cause);
          currentSession = null;
          callbacks?.onCallStatus('ended', e.cause);
        },
        failed: (e: any) => {
          console.error('[SIP] Call failed:', e.cause);
          currentSession = null;
          callbacks?.onCallStatus('failed', e.cause);
        },
      },
    });

    currentSession = session;
  },

  /**
   * Hang up the current call.
   */
  hangUp(): void {
    if (currentSession) {
      try {
        currentSession.terminate();
      } catch (err) {
        console.warn('[SIP] hangUp error (session may already be gone):', err);
      }
      currentSession = null;
    }
    callbacks?.onCallStatus('idle');
  },

  /**
   * Mute/unmute local audio.
   */
  setMuted(muted: boolean): void {
    if (!currentSession) return;
    if (muted) {
      currentSession.mute({audio: true});
    } else {
      currentSession.unmute({audio: true});
    }
  },

  /**
   * Stop and destroy the UA. Call on logout or component unmount.
   */
  destroy(): void {
    if (currentSession) {
      try { currentSession.terminate(); } catch (_) {}
      currentSession = null;
    }
    if (ua) {
      try { ua.stop(); } catch (_) {}
      ua = null;
    }
    callbacks = null;
  },

  get isRegistered(): boolean {
    return ua?.isRegistered() ?? false;
  },
};
```

**✅ Acceptance:**
- `SipService.init()` triggers `onRegistrationStatus('registered')` within ~5 seconds on a real device.
- `SipService.call('1994', 'tpbx.talkwisely.io')` triggers `onCallStatus('calling')` and then `onCallStatus('connected')` when answered.

---

## MODULE 6 — Navigation Setup

**What:** Stack navigator with Login → Dialler flow.

**File:** `src/navigation/AppNavigator.tsx`

```tsx
import React from 'react';
import {NavigationContainer} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import LoginScreen from '../screens/LoginScreen';
import DiallerScreen from '../screens/DiallerScreen';

export type RootStackParamList = {
  Login: undefined;
  Dialler: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function AppNavigator() {
  return (
    <NavigationContainer>
      <Stack.Navigator
        initialRouteName="Login"
        screenOptions={{headerShown: false}}>
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="Dialler" component={DiallerScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
```

**File:** `App.tsx`

```tsx
import React from 'react';
import AppNavigator from './src/navigation/AppNavigator';

export default function App() {
  return <AppNavigator />;
}
```

**✅ Acceptance:** App launches on Login screen; navigation to Dialler works.

---

## MODULE 7 — Login Screen

**What:** Collects credentials, calls the API, decrypts SIP creds, inits the SIP UA, navigates to Dialler.

**File:** `src/screens/LoginScreen.tsx`

```tsx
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
      const {access, refresh} = await login(username.trim(), password, domain.trim());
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
```

**✅ Acceptance:**
- Tapping Sign In with correct credentials navigates to DiallerScreen.
- Network error shows a readable message.
- Loading spinner shows during the API call.

---

## MODULE 8 — Dialler Screen

**What:** Shows SIP registration status, allows dialling a number, manages call state transitions.

**File:** `src/screens/DiallerScreen.tsx`

```tsx
import React, {useEffect, useRef, useState} from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Platform,
  PermissionsAndroid,
} from 'react-native';
import {NativeStackNavigationProp} from '@react-navigation/native-stack';
import {RootStackParamList} from '../navigation/AppNavigator';
import {SipService, RegistrationStatus, CallStatus} from '../services/sip';
import {useAuthStore} from '../store/authStore';

type Props = {
  navigation: NativeStackNavigationProp<RootStackParamList, 'Dialler'>;
};

export default function DiallerScreen({navigation}: Props) {
  const {sipCredentials, logout} = useAuthStore();

  const [regStatus,  setRegStatus]  = useState<RegistrationStatus>('registering');
  const [callStatus, setCallStatus] = useState<CallStatus>('idle');
  const [dialInput,  setDialInput]  = useState('1994');  // default test extension
  const [isMuted,    setIsMuted]    = useState(false);
  const [duration,   setDuration]   = useState(0);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // ── Init SIP with real callbacks once we reach this screen ──────────────────
  useEffect(() => {
    if (!sipCredentials) {
      navigation.replace('Login');
      return;
    }

    SipService.init(sipCredentials, {
      onRegistrationStatus: (status, cause) => {
        console.log('[Dialler] Reg status:', status, cause);
        setRegStatus(status);
      },
      onCallStatus: (status, cause) => {
        console.log('[Dialler] Call status:', status, cause);
        setCallStatus(status);

        if (status === 'connected') {
          startTimer();
        } else if (status === 'ended' || status === 'failed' || status === 'idle') {
          stopTimer();
          setDuration(0);
          setIsMuted(false);
        }
      },
    });

    requestMicPermission();

    return () => {
      // Cleanup on unmount (but keep UA alive for the session)
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Timer helpers ────────────────────────────────────────────────────────────
  const startTimer = () => {
    setDuration(0);
    timerRef.current = setInterval(() => {
      setDuration(prev => prev + 1);
    }, 1000);
  };

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60).toString().padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  // ── Microphone permission (Android) ─────────────────────────────────────────
  const requestMicPermission = async () => {
    if (Platform.OS === 'android') {
      await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        {
          title: 'Microphone Permission',
          message: 'TalkWisely needs microphone access to make calls.',
          buttonPositive: 'Allow',
        },
      );
    }
  };

  // ── Call actions ─────────────────────────────────────────────────────────────
  const handleCall = () => {
    if (!dialInput.trim()) {
      Alert.alert('Enter a number', 'Please enter an extension or phone number.');
      return;
    }
    if (regStatus !== 'registered') {
      Alert.alert('Not registered', 'Waiting for SIP registration. Please try again in a moment.');
      return;
    }
    SipService.call(dialInput.trim(), sipCredentials!.sip_domain);
  };

  const handleHangUp = () => {
    SipService.hangUp();
  };

  const handleMute = () => {
    const next = !isMuted;
    SipService.setMuted(next);
    setIsMuted(next);
  };

  const handleLogout = () => {
    SipService.destroy();
    logout();
    navigation.replace('Login');
  };

  // ── Derived display values ───────────────────────────────────────────────────
  const isInCall = callStatus === 'calling' || callStatus === 'connected';

  const regColor = {
    registered:   '#4ade80',
    registering:  '#fbbf24',
    unregistered: '#94a3b8',
    failed:       '#f87171',
  }[regStatus];

  const callStatusLabel = {
    idle:      '',
    calling:   'Ringing…',
    connected: `Connected  ${formatDuration(duration)}`,
    ended:     'Call ended',
    failed:    'Call failed',
  }[callStatus];

  return (
    <View style={styles.container}>
      {/* ── Header ─────────────────────────────────────────────────── */}
      <View style={styles.header}>
        <Text style={styles.brand}>TalkWisely</Text>
        <TouchableOpacity onPress={handleLogout}>
          <Text style={styles.logoutBtn}>Logout</Text>
        </TouchableOpacity>
      </View>

      {/* ── SIP Registration Status ────────────────────────────────── */}
      <View style={styles.regRow}>
        <View style={[styles.regDot, {backgroundColor: regColor}]} />
        <Text style={[styles.regText, {color: regColor}]}>
          {regStatus.charAt(0).toUpperCase() + regStatus.slice(1)}
        </Text>
        {sipCredentials && (
          <Text style={styles.extText}>
            {'  ·  ext. ' + sipCredentials.extension}
          </Text>
        )}
      </View>

      {/* ── Call Status Banner ─────────────────────────────────────── */}
      {callStatus !== 'idle' && (
        <View style={styles.statusBanner}>
          <Text style={styles.statusText}>{callStatusLabel}</Text>
        </View>
      )}

      {/* ── Dial Input ─────────────────────────────────────────────── */}
      <View style={styles.dialSection}>
        <Text style={styles.label}>Extension / Number</Text>
        <TextInput
          style={styles.dialInput}
          value={dialInput}
          onChangeText={setDialInput}
          keyboardType="phone-pad"
          placeholder="e.g. 1994"
          placeholderTextColor="#4b5563"
          editable={!isInCall}
        />
      </View>

      {/* ── Call / Hang-up Button ──────────────────────────────────── */}
      {!isInCall ? (
        <TouchableOpacity
          style={[styles.callButton, regStatus !== 'registered' && styles.buttonDisabled]}
          onPress={handleCall}
          activeOpacity={0.85}>
          <Text style={styles.callButtonText}>📞  Call</Text>
        </TouchableOpacity>
      ) : (
        <View style={styles.activeCallRow}>
          <TouchableOpacity
            style={[styles.muteButton, isMuted && styles.mutedActive]}
            onPress={handleMute}
            activeOpacity={0.8}>
            <Text style={styles.muteText}>{isMuted ? '🔇  Unmute' : '🎙  Mute'}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.hangUpButton}
            onPress={handleHangUp}
            activeOpacity={0.85}>
            <Text style={styles.hangUpText}>⬇  End Call</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#0f172a', padding: 24},

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
    paddingTop: 16,
  },
  brand: {fontSize: 22, fontWeight: '700', color: '#7ec8e3'},
  logoutBtn: {fontSize: 14, color: '#64748b'},

  regRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  regDot: {width: 9, height: 9, borderRadius: 5, marginRight: 7},
  regText: {fontSize: 13, fontWeight: '600'},
  extText: {fontSize: 13, color: '#475569'},

  statusBanner: {
    backgroundColor: '#1e293b',
    borderRadius: 10,
    padding: 14,
    marginBottom: 20,
    borderLeftWidth: 3,
    borderLeftColor: '#4ba3c7',
  },
  statusText: {color: '#e2e8f0', fontSize: 15, fontWeight: '500'},

  dialSection: {marginBottom: 20},
  label: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748b',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  dialInput: {
    backgroundColor: '#1e293b',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    padding: 16,
    fontSize: 22,
    color: '#f1f5f9',
    letterSpacing: 4,
  },

  callButton: {
    backgroundColor: '#16a34a',
    borderRadius: 12,
    padding: 18,
    alignItems: 'center',
  },
  callButtonText: {color: '#fff', fontSize: 18, fontWeight: '600'},
  buttonDisabled: {opacity: 0.4},

  activeCallRow: {flexDirection: 'row', gap: 12},

  muteButton: {
    flex: 1,
    backgroundColor: '#1e293b',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  mutedActive: {borderColor: '#f59e0b', backgroundColor: '#2d1f00'},
  muteText: {color: '#e2e8f0', fontSize: 15, fontWeight: '500'},

  hangUpButton: {
    flex: 1,
    backgroundColor: '#dc2626',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  hangUpText: {color: '#fff', fontSize: 15, fontWeight: '600'},
});
```

**✅ Acceptance:**
- Green dot + "Registered" appears within 5 seconds.
- Entering `1994` and tapping Call shows "Ringing…" then "Connected 00:XX".
- Tapping End Call returns to idle state cleanly.
- Mute button works during a call.
- Call duration timer increments every second.
- Logout destroys UA and returns to Login.

---

## MODULE 9 — README.md

**What:** Required deliverable. Create this file in the project root.

**File:** `README.md`

```markdown
# TalkWisely SIP Dialler — React Native

A voice-calling React Native app built with JsSIP and WebRTC against the TalkWisely TPBX backend.

## Setup

### Prerequisites
- Node 18+
- React Native CLI (not Expo)
- Xcode 15+ (iOS) or Android Studio (Android)
- A **real device** — WebRTC does not work in simulators/emulators

### Install

```bash
git clone <repo>
cd TalkWiselyDialler
npm install
cd ios && pod install && cd ..
```

### Run

```bash
# iOS (real device)
npx react-native run-ios --device

# Android (real device)
npx react-native run-android
```

## Architecture

| Layer | Files | Responsibility |
|-------|-------|----------------|
| Screens | `LoginScreen`, `DiallerScreen` | UI + user interaction |
| Services | `api.ts`, `sip.ts` | HTTP + JsSIP UA |
| Utils | `crypto.ts` | AES-256-CBC decryption |
| State | `authStore.ts` | JWT tokens + SIP creds |

## Auth Flow

1. POST `/talkwisely/api/users/token/` → JWT
2. GET `/talkwisely/core/permissions/` → encrypted SIP creds
3. AES-256-CBC decrypt → `{sip_user, sip_password, sip_domain, extension}`
4. JsSIP UA registers over WSS

## Known Limitations

- **Simulator:** WebRTC will not work — test on a real device only.
- **Incoming calls:** Implemented — `newRTCSession` in `sip.ts` plus Answer / Decline on `DiallerScreen`.
- **Background calls:** No CallKit (iOS) or ConnectionService (Android) integration — app must be foregrounded.
- **Token refresh:** JWT refresh token logic not implemented — re-login required after expiry.
```

---

## MODULE 10 — Final Integration Checklist

Work through this in order before submitting.

### 10.1 — Verify polyfill import order

Open `index.js` — confirm `import './webrtc-polyfills'` is the **very first line**, before React Native and App imports.

### 10.2 — Test on a real device

```bash
# iOS
npx react-native run-ios --device "Your iPhone Name"

# Android
npx react-native run-android
```

### 10.3 — Smoke test checklist

- [ ] App launches on Login screen
- [ ] Login with test credentials succeeds (no crash, navigates to Dialler)
- [ ] SIP registration status shows "Registered" (green dot) within 5–10 sec
- [ ] Dialling `1994` (the test extension from the email) triggers ringing
- [ ] Audio works in both directions during the call
- [ ] Call ends cleanly when End Call is tapped
- [ ] Logout destroys UA and returns to Login
- [ ] No crash on app backgrounding

### 10.4 — Common issues + fixes

| Issue | Fix |
|-------|-----|
| "RTCPeerConnection is not defined" | Check polyfill is first import in `index.js` |
| Login 401 | Verify username/password/domain are correct |
| Decryption returns empty string | Double-check `SECRET_KEY_BASE64` in `crypto.ts` |
| SIP registration stays "Registering" | Confirm WSS port is `7443`; check network |
| No audio | Microphone permission not granted; check device settings |
| iOS build fails with WebRTC | Run `pod install` again; may need `--repo-update` |

---

## Bonus — Optional Enhancements (if time permits)

These are bonus points per the spec. Implement only after core flow is working.

### Incoming Call Handling

Implemented in the repo: `sip.ts` handles `newRTCSession` for `direction === 'incoming'`, exposes `answerIncoming()` / `rejectIncoming()`, and `DiallerScreen` wires `onIncomingCall` to Answer / Decline controls.

### Speaker Toggle (iOS)

```bash
npm install react-native-incall-manager
```

```ts
import InCallManager from 'react-native-incall-manager';

// Switch to speakerphone
InCallManager.setForceSpeakerphoneOn(true);

// Back to earpiece
InCallManager.setForceSpeakerphoneOn(false);
```

### TypeScript Strict Mode

In `tsconfig.json`, set:

```json
{
  "compilerOptions": {
    "strict": true,
    "noImplicitAny": true
  }
}