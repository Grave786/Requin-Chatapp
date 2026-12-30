import { NativeModules } from "react-native";

let webrtc = null;
let webRTCAvailable = false;

if (NativeModules?.WebRTCModule) {
  try {
    webrtc = require("react-native-webrtc");
    webRTCAvailable = Boolean(webrtc?.RTCPeerConnection && webrtc?.mediaDevices);
  } catch {
    webrtc = null;
    webRTCAvailable = false;
  }
}

export const isWebRTCAvailable = webRTCAvailable;

if (typeof webrtc?.registerGlobals === "function") {
  try {
    webrtc.registerGlobals();
  } catch {
    // ignore if native WebRTC globals cannot be registered
  }
}

if (typeof global.window === "undefined") {
  global.window = global;
}
if (typeof global.window.addEventListener !== "function") {
  global.window.addEventListener = () => {};
}
if (typeof global.window.removeEventListener !== "function") {
  global.window.removeEventListener = () => {};
}

if (typeof global.navigator === "undefined") {
  global.navigator = {};
}
if (!global.navigator.userAgent) {
  global.navigator.userAgent = "ReactNative";
}

if (webrtc?.RTCPeerConnection) {
  global.RTCPeerConnection = webrtc.RTCPeerConnection;
  global.window.RTCPeerConnection = webrtc.RTCPeerConnection;
}
if (webrtc?.RTCSessionDescription) {
  global.RTCSessionDescription = webrtc.RTCSessionDescription;
  global.window.RTCSessionDescription = webrtc.RTCSessionDescription;
}
if (webrtc?.RTCIceCandidate) {
  global.RTCIceCandidate = webrtc.RTCIceCandidate;
  global.window.RTCIceCandidate = webrtc.RTCIceCandidate;
}
if (webrtc?.MediaStream) {
  global.MediaStream = webrtc.MediaStream;
  global.window.MediaStream = webrtc.MediaStream;
}
if (webrtc?.mediaDevices) {
  global.navigator.mediaDevices = webrtc.mediaDevices;
}
