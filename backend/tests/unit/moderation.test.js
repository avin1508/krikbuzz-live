import { jest } from '@jest/globals';
import { hasBlockedWord, moderate } from '../../src/modules/chat/moderation.js';

describe('hasBlockedWord', () => {
  test.each(['you idiot', 'what the fuck', 'Chutiya umpire', 'FUUUCK this', 'sh1t bowling', 'b!tch', 'ok bc'])(
    'blocks "%s"',
    (text) => {
      expect(hasBlockedWord(text)).toBe(true);
    },
  );

  test.each([
    'What a shot!',
    'worst bowling ever, MUM will lose',
    'Scunthorpe is a town', // a blocked word inside a longer word is fine
    'chodo yaar, next over',
    '4 runs off the last ball',
  ])('allows "%s"', (text) => {
    expect(hasBlockedWord(text)).toBe(false);
  });
});

describe('moderate', () => {
  test('the word list blocks without asking the AI', async () => {
    const classify = jest.fn();
    expect(await moderate('you idiot', { classify })).toEqual({ blocked: true, by: 'words' });
    expect(classify).not.toHaveBeenCalled();
  });

  test('the AI blocks what the list misses', async () => {
    const classify = jest.fn(async () => true);
    expect(await moderate('you are a disgrace to your family', { classify })).toEqual({ blocked: true, by: 'ai' });
  });

  test('the AI lets banter through', async () => {
    expect(await moderate('MUM bowling is a joke today', { classify: async () => false })).toEqual({
      blocked: false,
      by: null,
    });
  });

  test('if the AI fails, the word list alone decides (chat keeps working)', async () => {
    const classify = async () => {
      throw new Error('timeout');
    };
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await moderate('nice six', { classify })).toEqual({ blocked: false, by: null });
    expect(await moderate('you idiot', { classify })).toEqual({ blocked: true, by: 'words' });
    warn.mockRestore();
  });

  test('without an AI key, only the word list is used', async () => {
    expect(await moderate('hello', { classify: null })).toEqual({ blocked: false, by: null });
  });
});
