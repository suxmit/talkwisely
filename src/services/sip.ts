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
  onIncomingCall?: (callerUri: string) => void;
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

      if (session.direction === 'incoming') {
        // Store the incoming session and notify the UI
        if (currentSession) {
          // Already in a call — reject the new one
          session.terminate();
          return;
        }

        currentSession = session;
        const caller = data.request?.from?.uri?.toString() || 'Unknown';
        console.log('[SIP] Incoming call from:', caller);
        callbacks?.onIncomingCall?.(caller);
        callbacks?.onCallStatus('calling');

        // Attach event handlers for the incoming session
        session.on('confirmed', () => {
          console.log('[SIP] Incoming call confirmed (connected)');
          callbacks?.onCallStatus('connected');
          if (session.connection) {
            const remoteStream = new MediaStream();
            const receivers = session.connection.getReceivers
              ? session.connection.getReceivers()
              : [];
            receivers.forEach((receiver: any) => {
              if (receiver.track) {
                remoteStream.addTrack(receiver.track);
              }
            });
            callbacks?.onAudioStream?.(remoteStream);
          }
        });

        session.on('ended', (e: any) => {
          console.log('[SIP] Incoming call ended:', e.cause);
          currentSession = null;
          callbacks?.onCallStatus('ended', e.cause);
        });

        session.on('failed', (e: any) => {
          console.error('[SIP] Incoming call failed:', e.cause);
          currentSession = null;
          callbacks?.onCallStatus('failed', e.cause);
        });
      }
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
      pcConfig: {
        iceServers: [{urls: ['stun:stun.l.google.com:19302']}],
        sdpSemantics: 'unified-plan',
      },
      rtcOfferConstraints: {
        offerToReceiveAudio: 1,
        offerToReceiveVideo: 0,
      },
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
   * Answer an incoming call.
   */
  answerIncoming(): void {
    if (currentSession && currentSession.direction === 'incoming') {
      console.log('[SIP] Answering incoming call');
      currentSession.answer({
        mediaConstraints: {audio: true, video: false},
      });
    }
  },

  /**
   * Reject an incoming call.
   */
  rejectIncoming(): void {
    if (currentSession && currentSession.direction === 'incoming') {
      console.log('[SIP] Rejecting incoming call');
      currentSession.terminate();
      currentSession = null;
      callbacks?.onCallStatus('idle');
    }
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
