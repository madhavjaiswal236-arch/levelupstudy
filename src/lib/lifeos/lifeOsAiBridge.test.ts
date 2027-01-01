import { describe, expect, it } from 'vitest';
import {
  extractJsonObject,
  sanitizeLifeOsAiActions,
  sanitizeMindSparkResult,
} from './lifeOsAiBridge';

describe('lifeOsAiBridge sanitization & parsing', () => {
  it('extracts JSON from raw strings, markdown fences, and prefixed prose', () => {
    expect(extractJsonObject('{"actions":[{"kind":"mood","value":8}]}')).toEqual({
      actions: [{ kind: 'mood', value: 8 }],
    });
    expect(
      extractJsonObject('Sure thing!\n```json\n{"title":"Focus","body":"Block distractions."}\n```\nDone.'),
    ).toEqual({
      title: 'Focus',
      body: 'Block distractions.',
    });
    expect(
      extractJsonObject('Quick reply: {"actions":[{"kind":"task","title":"Gym {7pm}","dur":60}],"reply":"Added"}'),
    ).toEqual({
      actions: [{ kind: 'task', title: 'Gym {7pm}', dur: 60 }],
      reply: 'Added',
    });
    expect(extractJsonObject('not json at all')).toBeNull();
  });

  it('strips prototype keys and clamps out-of-range AI actions', () => {
    const raw = extractJsonObject(
      '{"__proto__":{"polluted":true},"actions":[' +
        '{"kind":"task","title":"  Workout at 7pm  ","date":"bad-date","time":1140,"dur":9999},' +
        '{"kind":"water","ml":500},' +
        '{"kind":"mood","value":8},' +
        '{"kind":"meditation","min":15},' +
        '{"kind":"cardio","name":"Incline walk","min":30},' +
        '{"kind":"income","name":"Freelance","amount":500.256},' +
        '{"kind":"water","ml":999999},' +
        '{"kind":"mood","value":12}' +
        '],"reply":"Added your evening plan."}',
    );
    const res = sanitizeLifeOsAiActions(raw, '2027-01-02');
    expect(({} as any).polluted).toBeUndefined();
    expect(res.reply).toBe('Added your evening plan.');
    expect(res.actions).toEqual([
      { kind: 'task', title: 'Workout at 7pm', date: '2027-01-02', time: 1140, dur: 720 },
      { kind: 'water', ml: 500 },
      { kind: 'mood', value: 8 },
      { kind: 'meditation', min: 15 },
      { kind: 'cardio', name: 'Incline walk', min: 30 },
      { kind: 'income', name: 'Freelance', amount: 500.26 },
    ]);

    // Enforces max-8 action cap and rejects blank/unknown items
    const overflow = sanitizeLifeOsAiActions(
      {
        actions: [
          ...Array.from({ length: 12 }, (_, i) => ({ kind: 'water', ml: 100 + i })),
          { kind: 'task', title: '   ' },
          { kind: 'unknown', evil: true },
        ],
      },
      '2027-01-02',
    );
    expect(overflow.actions).toHaveLength(8);
  });

  it('validates Mind spark plans and custom spaced-repetition lessons safely', () => {
    const plan = sanitizeMindSparkResult(
      {
        title: 'Conquer Electrostatics',
        body: '- Start with Gauss law examples\n- Do 20 timed PYQs',
        tasks: [
          { title: 'Gauss law drills', date: '2027-01-02', time: '18:30', dur: 90 },
          { title: '', dur: 30 },
        ],
      },
      'plan',
      'Mind',
      '2027-01-02',
    );
    expect(plan).not.toBeNull();
    expect(plan?.suggestedTasks).toEqual([
      { title: 'Gauss law drills', date: '2027-01-02', time: 1110, dur: 90 },
    ]);

    const lesson = sanitizeMindSparkResult(
      {
        title: 'Second-Order Thinking',
        paragraphs: ['First-order effects are obvious.', 'Second-order effects shape outcomes.'],
        quiz: [
          {
            question: 'What asks "and then what?"',
            options: ['First-order', 'Second-order', 'Impulse'],
            answerIndex: 1,
            explanation: 'Second-order thinking looks one step past the immediate result.',
          },
        ],
      },
      'lesson',
      'AI',
      '2027-01-02',
    );
    expect(lesson?.lesson?.k).toBe('AI');
    expect(lesson?.lesson?.b).toHaveLength(2);
    expect(lesson?.lesson?.q).toHaveLength(1);
    expect(lesson?.lesson?.q[0][2]).toBe(1);

    // Rejects malformed lesson with fewer than 3 options
    expect(
      sanitizeMindSparkResult(
        {
          title: 'Bad lesson',
          paragraphs: ['One paragraph'],
          quiz: [{ question: 'Q?', options: ['A', 'B'], answerIndex: 0 }],
        },
        'lesson',
        'Mind',
        '2027-01-02',
      ),
    ).toBeNull();
  });
});
