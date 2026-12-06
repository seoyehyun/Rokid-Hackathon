// Copy this template to configuration.local.js and configure the glasses package.
// Never put AGORA_APP_CERTIFICATE or cloud vendor API keys in this agent.
export default {
  // 'agora': English / Agora Cloud. 'shengwang': Chinese / 声网 Cloud.
  // UI only; configure the matching service in your backend.
  provider: 'agora',
  backendURL: 'http://YOUR_LAN_SERVER_IP:8787',
  // Enable after the backend sets VOICE_TOOLS_PUBLIC_URL. Actions are defined in pages/call/tools.js.
  localTools: false,
  // Compare the same camera capture before and during a voice call.
  photoFirstTrial: false,
  // Re-photograph a few times while the character explains an object so its outline follows head
  // movement. Set false if the repeated camera preview is distracting.
  objectTracking: true,
  // Select 'image-capture' for the older Web ImageCapture path.
  cameraCapture: 'ink-camera',
  // Use a host with echo cancellation or headphones. Otherwise use 'half-duplex'.
  microphoneMode: 'full-duplex',
  async authorization() {
    // Replace this with the same token as BACKEND_API_TOKEN in examples/server/.env.
    // For production, return a short-lived credential from your user login flow.
    return 'Bearer REPLACE_WITH_BACKEND_API_TOKEN';
  },
};
