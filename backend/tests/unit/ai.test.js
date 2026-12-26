// Pure AI helpers: the number guard, template commentary, AI line checks, the rules answerer.
import { numbersIn, onlyKnownNumbers } from '../../src/modules/ai/grounding.js';
import { aiLinesForOver, ballLabel, templateLine } from '../../src/modules/ai/commentary.js';
import { answerFromRules } from '../../src/modules/ask/rules.js';

const ball = (over) => ({
  seq: 10, batter: 'Kabir Shah', nonStriker: 'Vikram Rao', bowler: 'Tarun Reddy', runs: 0, extras: null,
  wicket: null, legal: true, score: { runs: 135, wickets: 2, legalBalls: 85 }, endOfInnings: false, result: null, ...over,
});

describe('number guard', () => {
  test('finds whole and decimal numbers', () => {
    expect(numbersIn('135/2 after 14.1 overs, rate 9.53')).toEqual(['135', '2', '14.1', '9.53']);
  });

  test('passes when every number is in the facts', () => {
    expect(onlyKnownNumbers('Kabir has 15 off 8', { runs: 15, balls: 8 })).toBe(true);
  });

  test('fails when the reply has a number the facts do not', () => {
    expect(onlyKnownNumbers('Kabir has 17 off 8', { runs: 15, balls: 8 })).toBe(false);
  });

  test('numbers from the question are allowed too', () => {
    expect(onlyKnownNumbers('Nobody has passed 50 yet.', { runs: 15 }, 'has anyone scored 50?')).toBe(true);
  });
});

describe('ballLabel', () => {
  test('the 85th legal ball is 14.1', () => {
    expect(ballLabel(ball())).toBe('14.1');
  });
  test('a wide after 84 legal balls is also 14.1 (it does not count)', () => {
    expect(ballLabel(ball({ legal: false, extras: { type: 'wide', runs: 1 }, score: { runs: 1, wickets: 0, legalBalls: 84 } }))).toBe('14.1');
  });
});

describe('templateLine', () => {
  test.each([
    [{ runs: 6 }, /SIX/],
    [{ runs: 4 }, /FOUR/],
    [{ runs: 0 }, /Tarun Reddy/],
    [{ runs: 1 }, /single/],
    [{ runs: 2 }, /2 runs/],
    [{ extras: { type: 'wide', runs: 1 }, legal: false }, /Wide/],
    [{ extras: { type: 'noball', runs: 1 }, legal: false, runs: 4 }, /No-ball.*4/],
    [{ wicket: { kind: 'bowled', playerOut: 'Kabir Shah' } }, /Kabir Shah.*bowled|bowled.*Kabir Shah/],
  ])('%o', (change, pattern) => {
    expect(templateLine(ball(change))).toMatch(pattern);
  });

  test('mentions the result on the last ball of a match', () => {
    expect(templateLine(ball({ endOfInnings: true, result: 'CHE won by 4 wickets' }))).toMatch(/CHE won by 4 wickets/);
  });

  test('uses only numbers from the ball', () => {
    const b = ball({ runs: 2, endOfInnings: true });
    expect(onlyKnownNumbers(templateLine(b), b)).toBe(true);
  });
});

describe('aiLinesForOver', () => {
  const balls = [ball({ seq: 1, runs: 4 }), ball({ seq: 2, runs: 6 }), ball({ seq: 3, runs: 1 })];

  test('keeps good lines, drops invented numbers, missing seqs and junk', async () => {
    const ask = async () => ({
      lines: [
        { seq: 1, text: 'Kabir Shah punches Tarun Reddy for four!' },
        { seq: 2, text: 'A 95-metre SIX from Kabir Shah!' }, // 95 is not in the data
        { seq: 99, text: 'A ball that does not exist' },
      ],
    });
    const lines = await aiLinesForOver(balls, { ask });
    expect([...lines]).toEqual([[1, 'Kabir Shah punches Tarun Reddy for four!']]);
  });

  test('a broken reply gives no lines (templates stay)', async () => {
    const lines = await aiLinesForOver(balls, { ask: async () => ({ nonsense: true }) });
    expect(lines.size).toBe(0);
  });
});

describe('answerFromRules', () => {
  const facts = {
    status: 'in progress',
    result: null,
    innings: [
      { innings: 1, battingTeam: 'Chennai Cyclones', runs: 169, wickets: 5, overs: '20.0', runRate: 8.45, extras: 9, sixes: 7 },
      {
        innings: 2, battingTeam: 'Mumbai Monsoons', runs: 135, wickets: 2, overs: '14.1', runRate: 9.53, extras: 11, sixes: 5,
        target: 170, runsNeeded: 35, ballsLeft: 35,
      },
    ],
    topScorers: ['Rohan Kulkarni (Mumbai Monsoons) 54 off 33'],
    bestBowlers: ['Sai Kiran (Chennai Cyclones) 2/18'],
    mostSixes: ['Rohan Kulkarni 3'],
    now: { batting: 'Mumbai Monsoons', bowler: 'Tarun Reddy', batters: ['Kabir Shah', 'Vikram Rao'] },
  };

  test.each([
    ['Who is the top scorer?', /Rohan Kulkarni.*54/],
    ['best bowler?', /Sai Kiran.*2\/18/],
    ['What is the run rate?', /9.53/],
    ['How many do they need to win?', /35 off 35.*170/],
    ["What's the score?", /169\/5.*135\/2/],
    ['who is batting', /Kabir Shah and Vikram Rao/],
    ['who is bowling now', /Tarun Reddy/],
    ['who won?', /still in progress/],
  ])('%s', (question, pattern) => {
    expect(answerFromRules(question, facts)).toMatch(pattern);
  });

  test('questions outside this match get no answer', () => {
    expect(answerFromRules('Who was the top scorer in the last match?', facts)).toBeNull();
    expect(answerFromRules("What is Kabir Shah's career average?", facts)).toBeNull();
  });

  test('unknown questions get no answer', () => {
    expect(answerFromRules('What is the weather like?', facts)).toBeNull();
  });
});
