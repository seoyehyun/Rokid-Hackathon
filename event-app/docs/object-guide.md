# Object guide: "What is this?"

Ask "what is this?" about something you are looking at. The agent takes a photo through the
glasses camera by itself, finds the object, and the character walks next to it and outlines it
while the voice agent explains.

Flow: the LLM calls `lookAtSurroundings` (photo taken and sent to the agent) → `guideToObject`
with the object's box → the glasses move the character and draw a padded box → the backend
segments the photo (MobileSAM) and the box becomes the object's real outline, grown about 3% so it
still covers the object if the wearer's head moved → every 4 s (up to 4 times) a fresh photo is
sent to the backend only, so the outline follows the object. Set `objectTracking: false` in
`configuration.js` to turn the refreshes off; they briefly show the camera view.

## 1. Turn on local tools (required)

The cloud LLM can only call the tool through your backend, so Agora must reach it over HTTPS.

1. Expose the backend publicly over HTTPS (for example a tunnel to `localhost:8787`) and set
   `VOICE_TOOLS_PUBLIC_URL=https://your-host` in `examples/server/.env`.
2. Use a pipeline whose LLM supports function calling. The backend registers the tools for you.
3. In the glasses `configuration.js`, set `localTools: true` and `backendURL` to the same backend.
4. Restart the backend, rebuild/reinstall the agent, and start a new call.

See [local-tools.md](local-tools.md) for the delivery path.

## 2. Turn on outlines (optional)

Without this the character still walks to the object and draws a padded box.

1. `cd event-app && npm install` (installs the optional `onnxruntime-node` and `jpeg-js`).
2. Download the two MobileSAM files (MIT) from <https://huggingface.co/Acly/MobileSAM>:
   `mobile_sam_image_encoder.onnx` and `sam_mask_decoder_single.onnx`.
3. Set `SEGMENT_ENCODER_PATH` and `SEGMENT_DECODER_PATH` in `examples/server/.env`.

Cost: about 0.8 s once per photo plus 0.6 s per outline on a laptop CPU. Photos must be JPEG.
The backend keeps only the most recent photo per session in memory.
