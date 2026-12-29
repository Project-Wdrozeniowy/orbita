import {
  deadlineFromState,
  expectedDeletionDeadline,
  formatDeletionDay,
  formatDeletionMoment,
} from '../accountDeletion';

describe('expectedDeletionDeadline', () => {
  it('is 14 days after the given moment', () => {
    const deadline = expectedDeletionDeadline(new Date('2026-12-20T10:15:00.000Z'));
    expect(deadline.toISOString()).toBe('2027-01-03T10:15:00.000Z');
  });
});

describe('formatting', () => {
  it('writes the day and the moment in words', () => {
    expect(formatDeletionDay(new Date('2027-01-03T12:00:00.000Z'))).toBe('3 January 2027');
    expect(formatDeletionMoment('2027-01-03T12:00:00.000Z')).toContain('3 January 2027');
  });

  it('gives null for a value that is not a date', () => {
    expect(formatDeletionDay('nope')).toBeNull();
    expect(formatDeletionMoment('nope')).toBeNull();
  });
});

describe('deadlineFromState', () => {
  it('reads a real deadline', () => {
    expect(deadlineFromState({ deletionDeadline: '2027-01-03T12:00:00.000Z' })).toBe(
      '2027-01-03T12:00:00.000Z'
    );
  });

  it.each([null, undefined, 'x', 3, {}, { deletionDeadline: 5 }, { deletionDeadline: 'nope' }])(
    'ignores %j',
    (state) => {
      expect(deadlineFromState(state)).toBeNull();
    }
  );
});
