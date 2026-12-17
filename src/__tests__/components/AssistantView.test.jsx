// The Assistant view of the theme panel (theme-assistant spec, section 5).
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '../fixtures/apiMocks';
import AssistantView from '../../components/AssistantView';

const SENT_TO = /your messages and your theme set are sent to Anthropic/i;

const statusIs = (missing) =>
  server.use(
    http.get('*/api/assistant/status', () =>
      HttpResponse.json({ available: missing.length === 0, missing, commands: [] })
    )
  );
const chat = (over = {}) => ({ turns: [], running: false, draft: '', setDraft: vi.fn(), send: vi.fn(), ...over });
const input = () => screen.findByRole('textbox', { name: 'Message' });

describe('AssistantView', () => {
  it('says what is sent to Anthropic before the first message only', async () => {
    statusIs([]);
    const { rerender } = render(<AssistantView chat={chat()} />);
    expect(await screen.findByText(SENT_TO)).toBeInTheDocument();
    rerender(<AssistantView chat={chat({ turns: [{ message: 'Hi', reply: 'Hello', failure: null }] })} />);
    expect(screen.queryByText(SENT_TO)).toBeNull();
    expect(screen.getByText('Hi')).toBeInTheDocument();
    expect(screen.getByText('Hello')).toBeInTheDocument();
  });

  it('Enter sends; Shift and Enter does not', async () => {
    statusIs([]);
    const c = chat({ draft: 'What pairs?' });
    render(<AssistantView chat={c} />);
    const user = userEvent.setup();
    await user.click(await input());
    await user.keyboard('{Shift>}{Enter}{/Shift}');
    expect(c.send).not.toHaveBeenCalled();
    expect(c.setDraft).toHaveBeenCalledWith('What pairs?\n');
    c.setDraft.mockClear();
    await user.keyboard('{Enter}');
    expect(c.send).toHaveBeenCalledTimes(1);
    expect(c.setDraft).not.toHaveBeenCalled();
  });

  it('the Send button sends, and is off with a blank message or a running turn', async () => {
    statusIs([]);
    const c = chat({ draft: 'What pairs?' });
    const { rerender } = render(<AssistantView chat={c} />);
    const button = await screen.findByRole('button', { name: 'Send' });
    await userEvent.setup().click(button);
    expect(c.send).toHaveBeenCalledTimes(1);
    rerender(<AssistantView chat={chat({ draft: '  ' })} />);
    expect(button).toBeDisabled();
    rerender(<AssistantView chat={chat({ draft: 'x', running: true })} />);
    expect(button).toBeDisabled();
  });

  it('says that an answer is on its way until its first piece, and shows why a turn failed', async () => {
    statusIs([]);
    const turn = { message: 'Hi', reply: '', failure: null };
    const { rerender } = render(<AssistantView chat={chat({ turns: [turn], running: true })} />);
    expect(await screen.findByText('Thinking…')).toBeInTheDocument();
    rerender(<AssistantView chat={chat({ turns: [{ ...turn, reply: 'He' }], running: true })} />);
    expect(screen.queryByText('Thinking…')).toBeNull();
    rerender(<AssistantView chat={chat({ turns: [{ ...turn, failure: 'It broke.' }] })} />);
    expect(screen.queryByText('Thinking…')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent('It broke.');
  });

  it('puts one sentence per missing item in place of the chat', async () => {
    statusIs(['package', 'credentials']);
    render(<AssistantView chat={chat()} />);
    expect(await screen.findByText(/pip install -r requirements-assistant.txt/)).toBeInTheDocument();
    expect(screen.getByText(/ANTHROPIC_API_KEY/)).toBeInTheDocument();
    expect(screen.queryByText(/Python 3.10/)).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
    expect(screen.queryByText(SENT_TO)).toBeNull();
  });

  it('names the Python version when that is what is missing', async () => {
    statusIs(['python']);
    render(<AssistantView chat={chat()} />);
    expect(await screen.findByText(/Python 3.10/)).toBeInTheDocument();
  });

  it('offers Retry when the status cannot be read', async () => {
    server.use(http.get('*/api/assistant/status', () => HttpResponse.error()));
    render(<AssistantView chat={chat()} />);
    expect(await screen.findByText(/backend could not be reached/i)).toBeInTheDocument();
    statusIs([]);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(await input()).toBeInTheDocument();
  });
});
