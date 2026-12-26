// The panel's `Model` and `Effort` lists, what each answer ran on, and what a change will cost.
import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '../fixtures/apiMocks';
import AssistantView from '../../components/AssistantView';
import { fromCliStrings } from '../../api/gridCodec';

const OPUS_PRICES = { input: 4, output: 20, cache_write: 8, cache_read: 0.2 };
const MODELS = [
  { id: 'claude-opus-5-5', label: 'Opus 5.5', prices: OPUS_PRICES },
  { id: 'claude-opus-5-6', label: 'Opus 5.6', prices: OPUS_PRICES },
  { id: 'claude-sonnet-5-6', label: 'Sonnet 5.6', prices: { input: 2, output: 10, cache_write: 4, cache_read: 0.1 } },
  { id: 'claude-fable-5-2', label: 'Fable 5.2', prices: { input: 8, output: 40, cache_write: 16, cache_read: 0.2 } },
];
const DEFAULTS = { model: 'claude-opus-5-5', effort: 'high' };
// Neither is first in its list, so a list that only falls back to its first option does not pass for it.
const OTHER_DEFAULTS = { model: 'claude-sonnet-5-6', effort: 'medium' };
const CHECK = { id: 'check', label: 'Check', needs: 'set' };
const OFFERED = { models: MODELS, efforts: ['low', 'medium', 'high'], defaults: DEFAULTS };

const statusIs = (over = {}, before) =>
  server.use(
    http.get('*/api/assistant/status', async () => {
      await before;
      return HttpResponse.json({ available: true, missing: [], commands: [CHECK], ...OFFERED, ...over });
    })
  );

const GRID = fromCliStrings([['.', '.'], ['.', '.']]);
const SET = { entries: [{ text: 'Moon River' }] };
const chat = (over = {}) => ({
  turns: [],
  running: false,
  cost: null,
  draft: '',
  model: null,
  effort: null,
  setModel: vi.fn(),
  setEffort: vi.fn(),
  setDraft: vi.fn(),
  send: vi.fn(),
  sendCommand: vi.fn(),
  stop: vi.fn(),
  startOver: vi.fn(),
  ...over,
});
const viewOf = (given) => <AssistantView chat={given} grid={GRID} themeSet={SET} onAdd={() => {}} addDisabled={false} />;

const messageBox = () => screen.findByRole('textbox', { name: 'Message' });
const modelList = () => screen.getByRole('combobox', { name: 'Model' });
const effortList = () => screen.getByRole('combobox', { name: 'Effort' });
const optionsOf = (list) => within(list).getAllByRole('option').map((option) => option.textContent);

/** The panel with the status in; `again` draws it with a chat that differs from the first one by `change`. */
const show = async (over = {}, status = {}) => {
  statusIs(status);
  const given = chat(over);
  const view = render(viewOf(given));
  await messageBox();
  return { ...view, chat: given, again: (change) => view.rerender(viewOf({ ...given, ...change })) };
};

const turnOf = (message, over = {}) => ({
  message,
  setLength: 0,
  parts: [{ type: 'text', text: `About ${message}.` }],
  failure: null,
  unavailable: false,
  ...over,
});
/** What a turn ran on; `tokens` is that of its last request. */
const ran = (model, effort, tokens = 1000, cost = 0.21) => ({ model, effort, tokens, cost });
const OPUS_HIGH = (tokens, cost) => ran('claude-opus-5-5', 'high', tokens, cost);

const follows = (first, second) => Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('the Model and Effort lists', () => {
  it('offer the models by their labels, in the order given, and the efforts, showing the defaults', async () => {
    await show();
    expect(optionsOf(modelList())).toEqual(['Opus 5.5', 'Opus 5.6', 'Sonnet 5.6', 'Fable 5.2']);
    expect(optionsOf(effortList())).toEqual(['low', 'medium', 'high']);
    expect(modelList()).toHaveDisplayValue('Opus 5.5');
    expect(effortList()).toHaveDisplayValue('high');
  });

  it('show the defaults the status gives where nothing is chosen', async () => {
    await show({}, { defaults: OTHER_DEFAULTS });
    expect(modelList()).toHaveDisplayValue('Sonnet 5.6');
    expect(effortList()).toHaveDisplayValue('medium');
  });

  it('show the choice', async () => {
    const { again } = await show({ model: 'claude-fable-5-2', effort: 'low' });
    expect(modelList()).toHaveDisplayValue('Fable 5.2');
    expect(effortList()).toHaveDisplayValue('low');
    again({ model: 'claude-opus-5-6', effort: null });
    expect(modelList()).toHaveDisplayValue('Opus 5.6');
    expect(effortList()).toHaveDisplayValue('high');
  });

  it('stand below the command buttons and above the message box', async () => {
    await show();
    const commands = screen.getByRole('group', { name: 'Commands' });
    const box = screen.getByRole('textbox', { name: 'Message' });
    [modelList(), effortList()].forEach((list) => {
      expect(follows(commands, list)).toBe(true);
      expect(commands.contains(list)).toBe(false);
      expect(follows(list, box)).toBe(true);
    });
  });

  it.each([
    ['with no turn running', false],
    ['while an answer runs', true],
  ])('give the model’s id and the effort to the chat %s', async (_, running) => {
    const user = userEvent.setup();
    const turns = running ? [turnOf('One', { parts: [] })] : [];
    const { chat: given } = await show({ turns, running });
    expect(modelList()).toBeEnabled();
    expect(effortList()).toBeEnabled();

    await user.selectOptions(modelList(), 'Sonnet 5.6');
    expect(given.setModel).toHaveBeenCalledTimes(1);
    expect(given.setModel).toHaveBeenLastCalledWith('claude-sonnet-5-6');
    expect(given.setEffort).not.toHaveBeenCalled();

    await user.selectOptions(effortList(), 'medium');
    expect(given.setEffort).toHaveBeenCalledTimes(1);
    expect(given.setEffort).toHaveBeenLastCalledWith('medium');
    expect(given.setModel).toHaveBeenCalledTimes(1);
    expect(given.stop).not.toHaveBeenCalled();
    expect(given.send).not.toHaveBeenCalled();
  });

  it.each([
    ['no models', { models: undefined, efforts: undefined, defaults: undefined }],
    ['an empty list of models', { models: [] }],
  ])('are both left out by a status with %s, and the panel works as before', async (_, status) => {
    const turns = [turnOf('One', OPUS_HIGH(102500))];
    const usual = await show({ turns, model: 'claude-sonnet-5-6' });
    expect(modelList()).toBeInTheDocument();
    usual.unmount();

    const user = userEvent.setup();
    const { chat: given } = await show({ turns, model: 'claude-sonnet-5-6', draft: 'Hello' }, status);
    expect(screen.queryByRole('combobox', { name: 'Model' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Effort' })).toBeNull();
    expect(screen.queryByText(/Changed since the last answer it remembers/)).toBeNull();
    expect(screen.getByText('About One.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Check' }));
    expect(given.sendCommand).toHaveBeenCalledWith(CHECK);
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(given.send).toHaveBeenCalledTimes(1);
  });
});

/** The panel over a chat that holds its choice, as the hook does. */
function Holding({ first, spies }) {
  const [model, setModel] = useState(first.model);
  const [effort, setEffort] = useState(first.effort);
  return viewOf(
    chat({
      model,
      effort,
      setModel: (value) => {
        spies.setModel(value);
        setModel(value);
      },
      setEffort: (value) => {
        spies.setEffort(value);
        setEffort(value);
      },
    })
  );
}
const holding = (first) => {
  const spies = { setModel: vi.fn(), setEffort: vi.fn() };
  render(<Holding first={first} spies={spies} />);
  return spies;
};

describe('a kept choice that is no longer offered', () => {
  it.each([
    ['model', { model: 'claude-opus-4-1', effort: 'low' }, 'Sonnet 5.6', 'low', ['setModel']],
    ['effort', { model: 'claude-fable-5-2', effort: 'max' }, 'Fable 5.2', 'medium', ['setEffort']],
    ['model and effort', { model: 'claude-opus-4-1', effort: 'max' }, 'Sonnet 5.6', 'medium', ['setModel', 'setEffort']],
  ])('is dropped, and the default is shown: the %s', async (_, first, model, effort, dropped) => {
    statusIs({ defaults: OTHER_DEFAULTS });
    const spies = holding(first);
    await messageBox();
    await waitFor(() => dropped.forEach((name) => expect(spies[name]).toHaveBeenCalledWith(null)));
    expect(modelList()).toHaveDisplayValue(model);
    expect(effortList()).toHaveDisplayValue(effort);
    ['setModel', 'setEffort'].forEach((name) => {
      if (dropped.includes(name)) spies[name].mock.calls.forEach(([value]) => expect(value).toBeNull());
      else expect(spies[name]).not.toHaveBeenCalled();
    });
  });

  it('is not dropped before the status is in', async () => {
    let answer;
    statusIs({}, new Promise((resolve) => (answer = resolve)));
    const spies = holding({ model: 'claude-opus-4-1', effort: 'max' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(spies.setModel).not.toHaveBeenCalled();
    expect(spies.setEffort).not.toHaveBeenCalled();
    answer();
    await waitFor(() => expect(spies.setModel).toHaveBeenCalledWith(null));
    await waitFor(() => expect(spies.setEffort).toHaveBeenCalledWith(null));
  });

  it.each([
    ['one that is offered', { model: 'claude-fable-5-2', effort: 'low' }],
    ['none', { model: null, effort: null }],
  ])('is not what %s is', async (_, first) => {
    statusIs();
    const spies = holding(first);
    await messageBox();
    expect(modelList()).toBeInTheDocument();
    expect(spies.setModel).not.toHaveBeenCalled();
    expect(spies.setEffort).not.toHaveBeenCalled();
  });
});

describe('the line under each answer', () => {
  const lines = () => screen.queryAllByText(/ · (low|medium|high) · /).map((line) => line.textContent);

  it('says the model and effort it ran on and its own cost, under its answer', async () => {
    const turns = [
      turnOf('One', ran('claude-sonnet-5-6', 'medium', 1000, 0.213)),
      turnOf('Two', ran('claude-fable-5-2', 'low', 1000, 0.004)),
    ];
    // What is chosen now is another: the lines are the turns' own.
    await show({ turns, cost: 0.42, model: 'claude-opus-5-6', effort: 'high' });
    const one = screen.getByText('Sonnet 5.6 · medium · about $0.21');
    const two = screen.getByText('Fable 5.2 · low · under $0.01');
    expect(follows(screen.getByText('About One.'), one)).toBe(true);
    expect(follows(one, screen.getByText('Two'))).toBe(true);
    expect(follows(screen.getByText('About Two.'), two)).toBe(true);
    expect(screen.getByText('This conversation so far: about $0.42')).toBeInTheDocument();
  });

  it.each([
    ['was stopped', 'You stopped this answer. This message and its answer are not remembered.'],
    ['failed', 'It broke. This message and its answer are not remembered.'],
  ])('is under an answer that %s too', async (_, failure) => {
    await show({ turns: [turnOf('One', { ...OPUS_HIGH(), failure })] });
    expect(screen.getByText('Opus 5.5 · high · about $0.21')).toBeInTheDocument();
  });

  it('is not under an answer while it runs', async () => {
    const turns = [turnOf('One', OPUS_HIGH()), turnOf('Two', ran('claude-fable-5-2', 'low', 1000, 0.3))];
    const { again } = await show({ turns, running: true });
    expect(lines()).toEqual(['Opus 5.5 · high · about $0.21']);
    again({ running: false });
    expect(lines()).toEqual(['Opus 5.5 · high · about $0.21', 'Fable 5.2 · low · about $0.30']);
  });

  it('is not under a turn that does not say what it ran on', async () => {
    const turns = [
      turnOf('From before'),
      turnOf('Refused', { parts: [], failure: 'No word list is selected' }),
      turnOf('One', OPUS_HIGH()),
    ];
    await show({ turns, cost: 0.5 });
    expect(lines()).toEqual(['Opus 5.5 · high · about $0.21']);
    expect(screen.getByText('This conversation so far: about $0.50')).toBeInTheDocument();
  });

  it('shows the id of a model the status does not list', async () => {
    await show({ turns: [turnOf('One', ran('claude-opus-4-1', 'high'))] });
    expect(screen.getByText('claude-opus-4-1 · high · about $0.21')).toBeInTheDocument();
  });
});

describe('what a change of model or effort can cost', () => {
  const sentence = (amount) =>
    `Changed since the last answer it remembers. The next message reads the whole conversation anew, which can cost ${amount} on top of its answer, once.`;
  const anySentence = () => screen.queryByText(/Changed since the last answer it remembers/);
  // 102500 tokens at the cache_write price: Opus $0.82, Sonnet $0.41, Fable $1.64.
  const LAST = turnOf('One', OPUS_HIGH(102500));

  it.each([
    ['the model, to a cheaper one', { model: 'claude-sonnet-5-6' }, 'about $0.41'],
    ['the model, to a dearer one', { model: 'claude-fable-5-2' }, 'about $1.64'],
    ['the effort alone', { effort: 'low' }, 'about $0.82'],
    ['both', { model: 'claude-sonnet-5-6', effort: 'medium' }, 'about $0.41'],
  ])('is said when the choice differs in %s, at the price of the model now shown', async (_, choice, amount) => {
    const { again } = await show({ turns: [LAST] });
    expect(anySentence()).toBeNull();
    again(choice);
    expect(screen.getByText(sentence(amount))).toBeInTheDocument();
    expect(within(screen.getByRole('log', { name: 'Conversation' })).queryByText(sentence(amount))).toBeNull();
  });

  it('appears inside an element with role status that stands there empty before and after', async () => {
    const { again } = await show();
    // Other status elements may stand elsewhere in the panel: it is one of the empty ones.
    const empty = screen.queryAllByRole('status').filter((element) => element.textContent === '');
    again({ turns: [LAST], model: 'claude-sonnet-5-6' });
    const said = screen.getByText(sentence('about $0.41'));
    const region = empty.find((element) => element.contains(said));
    expect(region).toBeDefined();
    expect(region.textContent).toBe(sentence('about $0.41'));

    const nothingToSay = [
      { turns: [LAST], model: null },
      { turns: [], model: 'claude-sonnet-5-6' },
      { turns: [LAST], model: 'claude-sonnet-5-6', running: true },
    ];
    nothingToSay.forEach((change) => {
      again(change);
      expect(region).toBeInTheDocument();
      expect(region).toBeEmptyDOMElement();
    });
    again({ turns: [LAST], model: 'claude-fable-5-2' });
    expect(region).toBeInTheDocument();
    expect(region.textContent).toBe(sentence('about $1.64'));
  });

  it.each([
    ['no models', { models: undefined, efforts: undefined, defaults: undefined }],
    ['an empty list of models', { models: [] }],
  ])('has no status element of its own in a panel without the lists: a status with %s', async (_, status) => {
    // Nothing is changed here, so the two panels differ in the lists and what stands with them only.
    const usual = await show({ turns: [LAST] });
    const withLists = screen.queryAllByRole('status').length;
    usual.unmount();

    await show({ turns: [LAST] }, status);
    expect(withLists - screen.queryAllByRole('status').length).toBe(1);
  });

  it('is gone when the old values are chosen again', async () => {
    const { again } = await show({ turns: [LAST], model: 'claude-sonnet-5-6', effort: 'low' });
    expect(screen.getByText(sentence('about $0.41'))).toBeInTheDocument();
    again({ model: 'claude-opus-5-5', effort: 'high' });
    expect(anySentence()).toBeNull();
    again({ model: null, effort: null });
    expect(anySentence()).toBeNull();
  });

  it('compares with what the lists show, a default too', async () => {
    const onDefault = await show({ turns: [LAST] }, { defaults: OTHER_DEFAULTS });
    expect(screen.getByText(sentence('about $0.41'))).toBeInTheDocument();
    onDefault.unmount();

    await show({ turns: [turnOf('One', ran('claude-sonnet-5-6', 'medium', 102500))] });
    expect(screen.getByText(sentence('about $0.82'))).toBeInTheDocument();
  });

  it('goes by the last turn that did not fail and has tokens', async () => {
    // At Sonnet's price: the first turn alone $1.60, the failed one $3.60, the two good ones together $2.01.
    const turns = [
      turnOf('Early', ran('claude-fable-5-2', 'low', 400000)),
      LAST,
      turnOf('From before'),
      turnOf('Broke', { ...ran('claude-sonnet-5-6', 'medium', 900000), failure: 'It broke.' }),
      turnOf('Refused', { parts: [], failure: 'No word list is selected' }),
    ];
    // What is chosen is what the failed turn ran on.
    const { again } = await show({ turns, model: 'claude-sonnet-5-6', effort: 'medium' });
    expect(screen.getByText(sentence('about $0.41'))).toBeInTheDocument();
    again({ model: 'claude-opus-5-5', effort: 'high' });
    expect(anySentence()).toBeNull();
  });

  it.each([
    ['a new conversation', []],
    ['only turns that failed', [turnOf('One', { ...OPUS_HIGH(900000), failure: 'It broke.' })]],
    ['only turns without tokens', [turnOf('From before')]],
  ])('is not said with %s', async (_, turns) => {
    const { again } = await show({ turns: [LAST], model: 'claude-sonnet-5-6' });
    expect(screen.getByText(sentence('about $0.41'))).toBeInTheDocument();
    again({ turns });
    expect(anySentence()).toBeNull();
  });

  it('is not said while an answer runs, and is once it has ended', async () => {
    const turns = [LAST, turnOf('Two', OPUS_HIGH(200000))];
    const { again } = await show({ turns, running: true, model: 'claude-sonnet-5-6' });
    expect(modelList()).toHaveDisplayValue('Sonnet 5.6');
    expect(anySentence()).toBeNull();
    again({ running: false });
    expect(screen.getByText(sentence('about $0.80'))).toBeInTheDocument();
  });

  it('is said for a conversation that came back', async () => {
    await show({ turns: [{ ...LAST, restored: true }], model: 'claude-sonnet-5-6' });
    expect(screen.getByText(sentence('about $0.41'))).toBeInTheDocument();
  });

  it('words a very small amount as the costs are worded', async () => {
    await show({ turns: [turnOf('One', OPUS_HIGH(500))], model: 'claude-sonnet-5-6' });
    expect(screen.getByText(sentence('under $0.01'))).toBeInTheDocument();
  });
});
