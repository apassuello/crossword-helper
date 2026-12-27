// The bold headings of the Assistant's answers: points 1 to 5 of their behaviour page.
import { describe, it, expect } from 'vitest';
import { boldParts } from '../boldText';

const bold = (text) => ({ text, bold: true });
const plain = (text) => ({ text, bold: false });

describe('boldParts: the list it returns', () => {
  it('gives no part for an empty text', () => {
    expect(boldParts('')).toEqual([]);
  });

  it('gives a text without asterisks as one plain part', () => {
    expect(boldParts('Keep all three.')).toEqual([plain('Keep all three.')]);
  });

  it('gives a pair that is the whole text as one bold part, with no empty part around it', () => {
    expect(boldParts('**A**')).toEqual([bold('A')]);
  });

  it('keeps the text before and after a pair', () => {
    expect(boldParts('Now **Answer:** yes.')).toEqual([plain('Now '), bold('Answer:'), plain(' yes.')]);
  });

  it('keeps the line breaks before, between and after the pairs', () => {
    expect(boldParts('one\n\n**A**\ntwo\n\n**B**\n')).toEqual([
      plain('one\n\n'),
      bold('A'),
      plain('\ntwo\n\n'),
      bold('B'),
      plain('\n'),
    ]);
  });
});

describe('boldParts: what is a bold pair', () => {
  it.each([
    ['a heading of several words', '**Why the grid is stuck**', 'Why the grid is stuck'],
    ['one asterisk inside', '**a*b**', 'a*b'],
    ['HTML inside', '**<b>x</b>**', '<b>x</b>'],
  ])('makes a content with %s bold', (_, typed, content) => {
    expect(boldParts(typed)).toEqual([bold(content)]);
  });

  it.each([
    ['a full stop on both sides', '.**A**.', '.', '.'],
    ['a comma and a colon', ',**A**:', ',', ':'],
    ['an exclamation and a question mark', '!**A**?', '!', '?'],
    ['hyphens', '-**A**-', '-', '-'],
    ['round brackets', '(**A**)', '(', ')'],
    ['square brackets', '[**A**]', '[', ']'],
    ['double quotes', '"**A**"', '"', '"'],
    ['single quotes', "'**A**'", "'", "'"],
    ['curly quotes', '“**A**”', '“', '”'],
    ['spaces', 'x **A** y', 'x ', ' y'],
  ])('allows %s around a pair', (_, typed, before, after) => {
    expect(boldParts(typed)).toEqual([plain(before), bold('A'), plain(after)]);
  });

  it('takes the start of a line as no character before a pair', () => {
    expect(boldParts('x\n**A** y')).toEqual([plain('x\n'), bold('A'), plain(' y')]);
  });

  it('takes the end of a line as no character after a pair', () => {
    expect(boldParts('x **A**\ny')).toEqual([plain('x '), bold('A'), plain('\ny')]);
  });

  it.each([
    ['**A:** one, **B:** two', [bold('A:'), plain(' one, '), bold('B:'), plain(' two')]],
    ['**A** **B**', [bold('A'), plain(' '), bold('B')]],
  ])('finds each of several pairs on one line: %s', (typed, parts) => {
    expect(boldParts(typed)).toEqual(parts);
  });
});

describe('boldParts: what stays as typed', () => {
  it.each([
    ['a letter', 'a**A**'],
    ['a digit', '1**A**'],
    ['an asterisk', '***A**'],
    ['an accented capital', 'É**A**'],
    ['an accented small letter', 'é**A**'],
    ['a letter of another alphabet', 'Ω**A**'],
  ])('leaves a pair with %s before it', (_, typed) => {
    expect(boldParts(typed)).toEqual([plain(typed)]);
  });

  it.each([
    ['a letter', '**A**a'],
    ['a digit', '**A**1'],
    ['an asterisk', '**A***'],
    ['an accented capital', '**A**É'],
    ['an accented small letter', '**A**é'],
    ['a letter of another alphabet', '**A**ж'],
  ])('leaves a pair with %s after it', (_, typed) => {
    expect(boldParts(typed)).toEqual([plain(typed)]);
  });

  it.each([
    ['starts with a space', '** A**'],
    ['ends with a space', '**A **'],
    ['has a space at both ends', '** A **'],
    ['holds two asterisks', '**a**b**'],
  ])('leaves a pair whose content %s', (_, typed) => {
    expect(boldParts(typed)).toEqual([plain(typed)]);
  });

  it('leaves a pair that goes over a line break', () => {
    expect(boldParts('**A\nB**')).toEqual([plain('**A\nB**')]);
  });

  it.each([
    'a ** without a partner',
    '**Answer: yes',
    'S**T',
    'S**T and C**D',
    '**ING and **ED',
    '****',
    '***A***',
    '*one* asterisk',
    '# Heading',
    '`code` and ```fence```',
    '- item\n1. step',
    '__two underscores__',
  ])('leaves %j', (typed) => {
    expect(boldParts(typed)).toEqual([plain(typed)]);
  });
});

describe('boldParts: an opening ** that finds no closing one', () => {
  it('does not stop a later pair: the example of the page', () => {
    expect(boldParts('S**T, then **Answer:** yes')).toEqual([plain('S**T, then '), bold('Answer:'), plain(' yes')]);
  });

  it('does not stop a later pair when the next ** follows a space', () => {
    expect(boldParts('**ING and **Answer:** yes')).toEqual([plain('**ING and '), bold('Answer:'), plain(' yes')]);
  });

  it('does not stop a later pair when a letter follows the next **', () => {
    expect(boldParts('**open(**A** ok')).toEqual([plain('**open('), bold('A'), plain(' ok')]);
  });

  it('does not stop a pair on the next line', () => {
    expect(boldParts('**open\n**A**')).toEqual([plain('**open\n'), bold('A')]);
  });

  it('does not stop a later pair when a letter comes before it', () => {
    expect(boldParts('a**b **C** d')).toEqual([plain('a**b '), bold('C'), plain(' d')]);
  });
});

describe('boldParts: an answer the model gave', () => {
  const ANSWER = [
    '**Answer:** You can keep all three. The simplest fix is to swap Silver Screening and Golden Retriever.',
    '',
    '**Why the grid is stuck**',
    'The grid has only the three theme words in it, so Undo has nothing to take back.',
    '',
    '**How to swap**',
    '1. Select Silver Screening (18 Across, row 4).',
    '2. Open the Grid tool.',
  ].join('\n');

  it('makes its three headings bold and changes nothing else', () => {
    const parts = boldParts(ANSWER);
    expect(parts.filter((part) => part.bold).map((part) => part.text)).toEqual([
      'Answer:',
      'Why the grid is stuck',
      'How to swap',
    ]);
    expect(parts.map((part) => part.text).join('')).toBe(ANSWER.replaceAll('**', ''));
  });
});
