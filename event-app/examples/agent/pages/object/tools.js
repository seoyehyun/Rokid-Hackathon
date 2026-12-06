/** Business actions belong to this AIUI Agent; the SDK handles delivery and results. */
const fraction = (description) => ({ type: 'number', minimum: 0, maximum: 1, description });

export function createCallTools(setOrbColor, focusObject = () => {}, captureSurroundings = async () => ({ captured: false })) {
  return [
    {
      name: 'lookAtSurroundings',
      description:
        'Take a new photo with the glasses camera right now, so you can see what the wearer sees. Call this first when the wearer asks about something in front of them (what is this, what is that) unless they just shared a photo. When it returns captured true, you have the image: call guideToObject next. If captured is false, tell the wearer briefly and ask them to try again.',
      parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
      async execute(_, { signal }) {
        signal.throwIfAborted();
        return captureSurroundings();
      },
    },
    {
      name: 'guideToObject',
      description:
        'Call this FIRST when the user asks what an object they can see is and a photo was shared. Give the object name and its bounding box in the shared photo; then explain the object aloud in one or two short sentences. The companion character walks to the object and outlines it on the lens. If the object is not clearly visible in the photo, do not call this tool; ask for a new photo instead.',
      parameters: {
        type: 'object',
        properties: {
          label: { type: 'string', maxLength: 40, description: 'Short name of the object.' },
          x: fraction('Left edge of the box as a fraction of the photo width.'),
          y: fraction('Top edge of the box as a fraction of the photo height.'),
          width: fraction('Box width as a fraction of the photo width.'),
          height: fraction('Box height as a fraction of the photo height.'),
        },
        required: ['label', 'x', 'y', 'width', 'height'],
        additionalProperties: false,
      },
      execute({ label, x, y, width, height }, { signal }) {
        signal.throwIfAborted();
        const box = {
          x: Math.min(x, 0.98),
          y: Math.min(y, 0.98),
          width: Math.max(0.04, Math.min(width, 1 - Math.min(x, 0.98))),
          height: Math.max(0.04, Math.min(height, 1 - Math.min(y, 0.98))),
        };
        focusObject(label, box);
        return { label, guided: true };
      },
    },
    {
      name: 'setOrbColor',
      description:
        'Change the color of the orb on this screen when the user asks. Use default to restore its original appearance.',
      parameters: {
        type: 'object',
        properties: {
          color: { type: 'string', enum: ['default', 'blue', 'green', 'purple', 'orange'] },
        },
        required: ['color'],
        additionalProperties: false,
      },
      execute({ color }, { signal }) {
        signal.throwIfAborted();
        setOrbColor(color);
        return { color };
      },
    },
    {
      name: 'endConversation',
      description:
        'End this voice conversation only when the user explicitly asks to hang up or end the call. Do not use for a request to stop speaking or change topics.',
      parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
      execute(_, { endConversation }) {
        endConversation();
        return { ending: true };
      },
    },
  ];
}
