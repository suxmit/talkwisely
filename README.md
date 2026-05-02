# TalkWisely SIP Dialler — React Native

A voice-calling React Native app built with **JsSIP** and **react-native-webrtc** against the TalkWisely TPBX backend.

### Run

```bash
# Start Metro bundler
npm start

# Android (real device connected via USB)
npx react-native run-android

# iOS (real device)
npx react-native run-ios --device
```

## Architecture

```
src/
├── screens/
│   ├── LoginScreen.tsx      # Username/password/domain login form
│   └── DiallerScreen.tsx    # SIP status, dial pad, call controls
├── services/
│   ├── api.ts               # Axios client — login + fetch permissions
│   └── sip.ts               # JsSIP User Agent — register + call
├── store/
│   └── authStore.ts         # Zustand store — JWT tokens + SIP creds
├── utils/
│   └── crypto.ts            # AES-256-CBC decryption (CryptoJS)
├── navigation/
│   └── AppNavigator.tsx     # React Navigation stack (Login → Dialler)
webrtc-polyfills.js          # Maps react-native-webrtc globals for JsSIP
```

## Auth & Call Flow

1. **Login** — `POST /talkwisely/api/users/token/` → JWT access + refresh tokens
2. **Fetch Credentials** — `GET /talkwisely/core/permissions/` with `Bearer <access>` → encrypted SIP credentials
3. **Decrypt** — AES-256-CBC / PKCS7 with the provided base64 secret key → `{ sip_user, sip_password, sip_domain, extension }`
4. **Register** — JsSIP UA connects via `wss://<sip_domain>:7443` and registers
5. **Call** — `ua.call()` creates an outgoing WebRTC audio session to the target extension
6. **Incoming** — JsSIP fires `newRTCSession` for inbound INVITEs; the UI can **Answer** (`session.answer()`) or **Decline** (`session.terminate()`)

## Approach

- **WebRTC Polyfills**: `webrtc-polyfills.js` is imported as the very first line in `index.js` to ensure `RTCPeerConnection`, `MediaStream`, and other WebRTC globals exist before JsSIP loads.
- **State Management**: Zustand provides a lightweight global store for JWT tokens and decrypted SIP credentials, persisted across screen navigation.
- **SIP Service**: A singleton module (`SipService`) wraps JsSIP's UA lifecycle. Screens subscribe to callbacks for registration and call status updates.
- **Decryption**: Uses `crypto-js` for AES-256-CBC with PKCS7 padding, parsing both the IV and ciphertext from base64.
- **Navigation**: Two-screen stack — Login navigates to Dialler on successful authentication. Logout destroys the UA and navigates back.

## Bonus Features Implemented

- ✅ **Mute / Unmute** — Toggle local audio during a call
- ✅ **Call Duration Timer** — Increments every second while connected
- ✅ **TypeScript** — Full TypeScript implementation with typed interfaces
- ✅ **Error Handling** — Login errors, registration failures, and call failures displayed to user
- ✅ **Incoming Calls** — `newRTCSession` stores the session, shows caller URI, Answer / Decline on the dialler

## Known Limitations

- **Simulator**: WebRTC will not work — test on a real device only.
- **Background Calls**: No CallKit (iOS) or ConnectionService (Android) integration — app must be foregrounded.
- **Token Refresh**: JWT refresh token logic not implemented — re-login required after token expiry.
- **RTP/NAT**: If the FreeSWITCH server's `ext-rtp-ip` is not configured for external access, media (audio) may not flow through NAT. A TURN server may be required for production use.

## Dependencies

| Package | Purpose |
|---------|---------|
| `jssip` | SIP User Agent (signaling over WebSocket) |
| `react-native-webrtc` | WebRTC APIs for React Native |
| `axios` | HTTP client for API calls |
| `zustand` | Lightweight state management |
| `crypto-js` | AES-256-CBC decryption |
| `@react-navigation/native` | Screen navigation |
| `@react-navigation/native-stack` | Stack navigator |
| `react-native-safe-area-context` | Safe area handling |
| `react-native-screens` | Native screen containers |
| `stream-browserify` | Node stream polyfill |
| `crypto-browserify` | Node crypto polyfill |
