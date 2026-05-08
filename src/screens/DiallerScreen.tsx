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
import InCallManager from 'react-native-incall-manager';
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
  const [dialInput,  setDialInput]  = useState('1994');
  const [isMuted,    setIsMuted]    = useState(false);
  const [duration,   setDuration]   = useState(0);
  const [incomingCaller, setIncomingCaller] = useState<string | null>(null);
  const [micPermissionGranted, setMicPermissionGranted] = useState(Platform.OS !== 'android');
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);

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
      onIncomingCall: (callerUri) => {
        setIncomingCaller(callerUri);
      },
      onAudioStream: (stream) => {
        remoteStreamRef.current = stream;
        const trackCount = (stream as any)?.getAudioTracks?.().length ?? 0;
        console.log('[Dialler] Remote audio stream received. Tracks:', trackCount);
      },
      onCallStatus: (status, cause) => {
        console.log('[Dialler] Call status:', status, cause);
        setCallStatus(status);

        if (status === 'connected') {
          setIncomingCaller(null);
          startTimer();
          // Ensure Android routes audio to call channel for WebRTC sessions.
          InCallManager.start({media: 'audio', auto: true});
          InCallManager.setSpeakerphoneOn(true);
        } else if (status === 'ended' || status === 'failed' || status === 'idle') {
          setIncomingCaller(null);
          stopTimer();
          setDuration(0);
          setIsMuted(false);
          remoteStreamRef.current = null;
          InCallManager.stop();
        }
      },
    });

    void requestMicPermission();

    return () => {
      stopTimer();
      remoteStreamRef.current = null;
      InCallManager.stop();
      SipService.destroy();
    };
  }, [navigation, sipCredentials]);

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

  const requestMicPermission = async (): Promise<boolean> => {
    if (Platform.OS !== 'android') {
      setMicPermissionGranted(true);
      return true;
    }

    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      {
        title: 'Microphone Permission',
        message: 'TalkWisely needs microphone access to make calls.',
        buttonPositive: 'Allow',
      },
    );
    const granted = result === PermissionsAndroid.RESULTS.GRANTED;
    setMicPermissionGranted(granted);
    if (!granted) {
      Alert.alert(
        'Microphone permission required',
        'Please allow microphone access from Android settings before calling.',
      );
    }
    return granted;
  };

  const handleCall = async () => {
    if (!dialInput.trim()) {
      Alert.alert('Enter a number', 'Please enter an extension or phone number.');
      return;
    }
    if (!micPermissionGranted) {
      const granted = await requestMicPermission();
      if (!granted) {
        return;
      }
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

  const handleAnswerIncoming = () => {
    SipService.answerIncoming();
  };

  const handleRejectIncoming = () => {
    SipService.rejectIncoming();
  };

  const handleMute = () => {
    const next = !isMuted;
    SipService.setMuted(next);
    setIsMuted(next);
  };

  const handleLogout = () => {
    InCallManager.stop();
    SipService.destroy();
    logout();
    navigation.replace('Login');
  };

  const isInCall = callStatus === 'calling' || callStatus === 'connected';
  const isIncomingRinging =
    incomingCaller != null && callStatus === 'calling';

  const regColor = {
    registered:   '#4ade80',
    registering:  '#fbbf24',
    unregistered: '#94a3b8',
    failed:       '#f87171',
  }[regStatus];

  const callStatusLabel = (() => {
    if (callStatus === 'idle') return '';
    if (callStatus === 'calling' && incomingCaller) {
      return `Incoming call\n${incomingCaller}`;
    }
    if (callStatus === 'calling') return 'Ringing…';
    if (callStatus === 'connected') return `Connected  ${formatDuration(duration)}`;
    if (callStatus === 'ended') return 'Call ended';
    return 'Call failed';
  })();

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.brand}>TalkWisely</Text>
        <TouchableOpacity onPress={handleLogout}>
          <Text style={styles.logoutBtn}>Logout</Text>
        </TouchableOpacity>
      </View>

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

      {callStatus !== 'idle' && (
        <View style={styles.statusBanner}>
          <Text style={[styles.statusText, isIncomingRinging && styles.statusMultiline]}>
            {callStatusLabel}
          </Text>
        </View>
      )}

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

      {isIncomingRinging ? (
        <View style={styles.activeCallRow}>
          <TouchableOpacity
            style={styles.answerButton}
            onPress={handleAnswerIncoming}
            activeOpacity={0.85}>
            <Text style={styles.answerText}>✓  Answer</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.rejectButton}
            onPress={handleRejectIncoming}
            activeOpacity={0.85}>
            <Text style={styles.hangUpText}>✕  Decline</Text>
          </TouchableOpacity>
        </View>
      ) : !isInCall ? (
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
  statusMultiline: {lineHeight: 22},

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

  answerButton: {
    flex: 1,
    backgroundColor: '#16a34a',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  answerText: {color: '#fff', fontSize: 15, fontWeight: '600'},
  rejectButton: {
    flex: 1,
    backgroundColor: '#b91c1c',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },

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
