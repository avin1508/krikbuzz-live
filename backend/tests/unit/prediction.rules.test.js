import { bucketOf, completesOver, openOver, pointsFor } from '../../src/modules/predictions/prediction.rules.js';

describe('bucketOf', () => {
  test.each([
    [0, '0-5'],
    [5, '0-5'],
    [6, '6-10'],
    [10, '6-10'],
    [11, '11+'],
    [36, '11+'],
  ])('%i runs → %s', (runs, bucket) => {
    expect(bucketOf(runs)).toBe(bucket);
  });
});

describe('pointsFor', () => {
  test('10 for the right bucket', () => {
    expect(pointsFor('0-5', 3)).toBe(10);
    expect(pointsFor('6-10', 6)).toBe(10);
    expect(pointsFor('11+', 20)).toBe(10);
  });

  test('3 for the bucket next to it', () => {
    expect(pointsFor('6-10', 5)).toBe(3);
    expect(pointsFor('0-5', 7)).toBe(3);
    expect(pointsFor('11+', 10)).toBe(3);
    expect(pointsFor('6-10', 11)).toBe(3);
  });

  test('0 when two buckets away', () => {
    expect(pointsFor('0-5', 11)).toBe(0);
    expect(pointsFor('11+', 2)).toBe(0);
  });
});

describe('openOver', () => {
  test('before the first ball: over 0 of innings 1, match 1', () => {
    expect(openOver(null)).toEqual({ matchNumber: 1, innings: 1, over: 0 });
  });

  test('during an over: the next over', () => {
    expect(openOver({ matchNumber: 3, innings: 1, over: 4, endOfInnings: false })).toEqual({
      matchNumber: 3,
      innings: 1,
      over: 5,
    });
  });

  test('after innings 1 ends: over 0 of innings 2', () => {
    expect(openOver({ matchNumber: 3, innings: 1, over: 19, endOfInnings: true })).toEqual({
      matchNumber: 3,
      innings: 2,
      over: 0,
    });
  });

  test('after the match ends: over 0 of the next match', () => {
    expect(openOver({ matchNumber: 3, innings: 2, over: 12, endOfInnings: true })).toEqual({
      matchNumber: 4,
      innings: 1,
      over: 0,
    });
  });
});

describe('completesOver', () => {
  const ball = (legal, legalBalls, endOfInnings = false) => ({ legal, score: { legalBalls }, endOfInnings });

  test('the 6th legal ball ends the over', () => {
    expect(completesOver(ball(true, 6))).toBe(true);
    expect(completesOver(ball(true, 12))).toBe(true);
  });

  test('other balls do not', () => {
    expect(completesOver(ball(true, 5))).toBe(false);
    expect(completesOver(ball(true, 7))).toBe(false);
  });

  test('a wide right after the 6th ball does not end the next over', () => {
    expect(completesOver(ball(false, 6))).toBe(false);
  });

  test('the innings ending mid-over ends the over', () => {
    expect(completesOver(ball(true, 40, true))).toBe(true);
  });
});
