/** Business actions belong to this AIUI Agent; the SDK handles delivery and results. */
export function createCallTools(setOrbColor, nav) {
  return [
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
    ...(nav
      ? [
          {
            name: 'navigateTo',
            description:
              'Start walking directions to a place when the user asks to go somewhere, for example "take me to Seoul Station". Pass the place name as the user said it. Do not use for questions about places.',
            parameters: {
              type: 'object',
              properties: { place: { type: 'string', minLength: 2, maxLength: 80 } },
              required: ['place'],
              additionalProperties: false,
            },
            async execute({ place }, { signal }) {
              signal.throwIfAborted();
              const found = await nav.find(place, signal);
              signal.throwIfAborted();
              if (!found) return { found: false };
              nav.open(found);
              return { found: true, name: found.name, address: found.address };
            },
          },
        ]
      : []),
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
