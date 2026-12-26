export const costOf = (dollars) => (dollars > 0 && dollars < 0.005 ? 'under $0.01' : `about $${dollars.toFixed(2)}`);

function turnText({ command, message, parts, failure }) {
  const asked = [command && `[${command}]`, message.trim()].filter(Boolean).join(' ');
  return [
    `You: ${asked}`,
    ...parts
      .filter((part) => part.type !== 'thinking')
      .map((part) => (part.type === 'text' ? `Assistant: ${part.text.trim()}` : `Look-up: ${part.summary}`)),
    ...(failure ? [`Not finished: ${failure}`] : []),
  ].join('\n');
}

/** The assistant's conversation as a text to read; it cannot be loaded back. */
export function conversationText({ turns, cost }) {
  const heading = ['Conversation with the assistant', ...(cost == null ? [] : [`Cost: ${costOf(cost)}`])].join('\n');
  return `${[heading, ...turns.map(turnText)].join('\n\n')}\n`;
}
