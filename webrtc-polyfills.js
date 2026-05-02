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
