import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

const corePath = path.resolve(process.cwd(), 'public/life-os/js/08b_lockedin_core.js');
const loadCore = () => {
  const code = readFileSync(corePath, 'utf8');
  const ctx: any = { window: { WP: {} }, globalThis: undefined };
  ctx.self = ctx.window;
  ctx.globalThis = ctx.window;
  vm.runInNewContext(code, ctx, { filename: corePath });
  return ctx.window.WP.li;
};

describe('lockedInCore', () => {
  it('performs 3-way rev() undo without clobbering unrelated edits', () => {
    const C = loadCore();
    const was = { water: 500, mood: null, items: [{ id: 'a', done: false }] };
    const aft = { water: 750, mood: null, items: [{ id: 'a', done: false }] };
    const cur = {
      water: 1000,
      mood: 8,
      items: [
        { id: 'a', done: true },
        { id: 'b', done: false },
      ],
    };
    const reverted = C.rev(was, aft, cur);
    expect(reverted.water).toBe(750);
    expect(reverted.mood).toBe(8);
    expect(reverted.items).toEqual([
      { id: 'a', done: true },
      { id: 'b', done: false },
    ]);
  });

  it('handles 2-of-7 Lift rest day rule, day lock, XP curve, and streak shields', () => {
    const C = loadCore();
    const habits = [
      { id: 'h1', name: 'Lift weights' },
      { id: 'h2', name: 'Meditate' },
    ];
    const days = {
      '2027-01-01': { done: ['h1', 'h2'], locked: true },
      '2027-01-02': { done: ['h2'], locked: false },
      '2027-01-03': { done: ['h2'], locked: false },
      '2027-01-04': { done: ['h2'], locked: false },
    };
    expect(C.restDayForLift('2027-01-02', habits, days)).toBe('h1');
    expect(C.restDayForLift('2027-01-03', habits, days)).toBe('h1');
    // 2 rest days already used in the past 6 days -> 3rd rest day disallowed
    expect(C.restDayForLift('2027-01-04', habits, days)).toBeNull();
    expect(C.isDayLocked('2027-01-02', habits, days, '2027-01-04')).toBe(true);
    expect(C.isDayLocked('2027-01-04', habits, days, '2027-01-04')).toBe(false);

    // 7 kept days earn a shield (max 2); 1 missed day consumes 1 shield
    const runDays: Record<string, any> = {};
    for (let i = 1; i <= 7; i++) {
      runDays[`2027-01-0${i}`] = { done: ['h1', 'h2'], locked: true };
    }
    runDays['2027-01-09'] = { done: ['h2'], locked: false };
    const streak = C.walkStreaksAndShields(runDays, '2027-01-09');
    expect(streak.shields).toBe(1); // started 1 -> +1 at day 7 (2) -> -1 for Jan 8 = 1
    expect(streak.shieldDates).toContain('2027-01-08');
    expect(streak.n).toBe(8);
    expect(streak.back).toBe(1);

    const lvl = C.levelFromXp(135);
    expect(lvl.level).toBe(3); // 60 + 70 = 130
    expect(lvl.current).toBe(5);
    expect(lvl.need).toBe(80);
  });

  it('validates supplement label numbers strictly (labelOk anti-hallucination)', () => {
    const C = loadCore();
    const parsed: any = {
      photo: false,
      food: [],
      lifts: [],
      cardio: [],
      label: [
        {
          n: 'Multivitamin',
          l: {
            sv: '2 tablets',
            x: { vd: 50, mg: 400 },
            o: [{ n: 'Zinc', amt: 11, u: 'mg' }],
          },
        },
      ],
    };
    const filtered = C.labelOk(parsed, 'label multivitamin 2000 IU vitamin D and 11 mg zinc');
    expect(filtered).toHaveLength(1);
    expect(filtered[0].l.x.vd).toBe(50); // 2000 IU / 40 = 50 mcg
    expect(filtered[0].l.x.mg).toBeUndefined(); // hallucinated 400 mg stripped
    expect(filtered[0].l.o).toEqual([{ n: 'Zinc', amt: 11, u: 'mg' }]);
    expect(parsed.note).toMatch(/left them out/i);

    // Photos trust label payload verbatim when not mixed with unrelated items
    const photoParsed = {
      photo: true,
      food: [],
      lifts: [],
      cardio: [],
      label: parsed.label,
    };
    expect(C.labelOk(photoParsed, '')).toEqual(parsed.label);
  });

  it('computes micronutrients split across food vs supplements and flags limits', () => {
    const C = loadCore();
    const supps = [
      { id: 's1', name: 'Mag', nutrients: { mg: 300, vd: 120 } },
    ];
    const foods = [
      { name: 'Bowl', cal: 600, pro: 40, micro: { fib: 10, na: 2500, mg: 150 } },
    ];
    const res = C.micronutrientsTotal(foods, ['s1'], supps);
    expect(res.food.mg).toBe(150);
    expect(res.sup.mg).toBe(300);
    expect(res.total.mg).toBe(450);
    expect(res.over.na).toBe('limit');
    expect(res.over.vd).toBe('upper');
  });

  it('parses cardio lines and auto-corrects treadmill incline > 40 as feet climbed', () => {
    const C = loadCore();
    const c = C.cardioIn({ n: 'treadmill walk', min: 20, mi: 1.2, inc: 475, mph: 3.1 });
    expect(c.inc).toBeUndefined();
    expect(c.climb).toBe(475);
    expect(C.gradeOf(c)).toEqual([7.5, 'about ']);

    const parsed = C.parseCardioLine('walked 30 min at 12% incline 3.2 mph 140 bpm');
    expect(parsed).toMatchObject({ n: 'Walk', min: 30, inc: 12, mph: 3.2, hr: 140 });
    expect(C.parseCardioLine('bench press 3x8 at 185')).toBeNull();
  });

  it('matches saved meals with creatine amounts', () => {
    const C = loadCore();
    const meals = [{ id: 'm1', name: 'Protein shake', aliases: ['shake'], kcal: 420, pro: 38, creatineG: 5 }];
    expect(C.savedMealMatch('made my shake with 10 g creatine', meals)).toMatchObject({
      mealId: 'm1',
      cal: 420,
      pro: 38,
      creatineG: 10,
    });
    expect(C.savedMealMatch('had the protein shake without creatine', meals)).toMatchObject({
      mealId: 'm1',
      creatineG: 0,
    });
    expect(C.savedMealMatch('had pizza', meals)).toBeNull();
  });

  it('computes recomp weight pace slope and strength-holding check', () => {
    const C = loadCore();
    const scale: Record<string, { w: number; u: 'lb' | 'kg' }> = {};
    for (let i = 0; i < 21; i++) {
      const d = `2027-01-${String(i + 1).padStart(2, '0')}`;
      scale[d] = { w: 180 - i * 0.15, u: 'lb' };
    }
    const pace = C.recompPace(scale, '2027-01-21', 'lb');
    expect(pace.wk).toBeCloseTo(-1.05, 1);
    expect(pace.n).toBe(21);

    const sessions = [
      {
        date: '2027-01-01',
        sets: [{ ex: 'bench', w: 180, u: 'lb', r: 5 }],
      },
      {
        date: '2027-01-20',
        sets: [{ ex: 'bench', w: 190, u: 'lb', r: 5 }],
      },
    ];
    expect(C.strengthHolding(sessions, '2027-01-21')).toEqual({ up: 1, same: 0, down: 0 });
  });

  it('maps Life OS muscle ids to 3D BodyParts3D muscle names', () => {
    const C = loadCore();
    const out = C.lifeOsToBody3dLevels({
      'upper-back': 1,
      'lower-back': 0.5,
      deltoids: 0.9,
      quadriceps: 0.8,
      gluteal: 0.4,
      chest: 0.2,
    });
    expect(out.back).toBe(1);
    expect(out.shoulders).toBe(1);
    expect(out.quads).toBe(1);
    expect(out.glutes).toBe(2);
    expect(out.chest).toBe(3);
  });

  it('cleans Brain pages safely and rejects unsafe URLs / oversized ids', () => {
    const C = loadCore();
    expect(C.brClean({ k: 'x' })).toBeNull();
    const p = C.brClean({
      k: 'p',
      g: 'goals',
      n: 'Plan <script>alert(1)</script>',
      b: 'body',
      l: ['ok-1', '../evil', 'ok-1'],
      ph: ['ph1', 'bad/id'],
      at: 1000,
    });
    expect(p.l).toEqual(['ok-1']);
    expect(p.ph).toEqual(['ph1']);
    expect(C.esc('<img src=x onerror=1>')).toBe('&lt;img src=x onerror=1&gt;');
    expect(C.sm2Next(0, true, '2027-01-01')).toEqual({ n: 1, due: '2027-01-04' });
    expect(C.sm2Next(3, false, '2027-01-01')).toEqual({ n: 0, due: '2027-01-02' });
  });

  it('parses CSV bank deposits cleanly and flags duplicates', () => {
    const C = loadCore();
    const csv = 'Date,Description,Amount\n2027-01-02,"Client, Retainer",1500.00\n2027-01-03,"Coffee Shop",-4.50\n2027-01-04,"Course Sale",250';
    const existing = [{ date: '2027-01-02', amount: 1500, name: 'Retainer' }];
    const rows = C.parseCsvDeposits(csv, existing);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ date: '2027-01-02', name: 'Client, Retainer', amount: 1500, possibleDuplicate: 'Retainer' });
    expect(rows[1]).toMatchObject({ date: '2027-01-04', name: 'Course Sale', amount: 250, possibleDuplicate: null });
  });

  it('computes brain mix score and converts units safely', () => {
    const C = loadCore();
    const score = C.brainScore({ rt: 220, mem: 9, acc: 0.95, ft: 480 });
    expect(score).toBeGreaterThan(70);
    expect(score).toBeLessThanOrEqual(100);
    expect(C.convertWeight(100, 'kg', 'lb')).toBeCloseTo(220.5, 1);
    expect(C.convertDist(10, 'km', 'mi')).toBeCloseTo(6.21, 1);
    expect(C.fmtMoney(1234.5, '₹')).toBe('₹1,234.5');
    expect(C.fmtMoney(-50, '$')).toBe('−$50');
  });
});
