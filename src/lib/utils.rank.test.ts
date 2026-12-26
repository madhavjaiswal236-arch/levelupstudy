import { describe, expect, it } from 'vitest';
import { getRankInfo } from './utils';

describe('getRankInfo target exam titles', () => {
  it('keeps default Level 100 title backward compatible for JEE and omitted targetExam', () => {
    expect(getRankInfo(100).title).toBe('IIT Legend 🏆');
    expect(getRankInfo(100, 'JEE').title).toBe('IIT Legend 🏆');
    expect(getRankInfo(75).title).toBe('IIT Contender');
  });

  it('uses AIIMS titles for NEET students', () => {
    expect(getRankInfo(100, 'NEET').title).toBe('AIIMS Legend 🏆');
    expect(getRankInfo(80, 'NEET UG').title).toBe('AIIMS Contender');
  });

  it('uses universal Apex titles for non-JEE/NEET exam tracks', () => {
    expect(getRankInfo(100, 'SAT').title).toBe('Apex Legend 🏆');
    expect(getRankInfo(75, 'UPSC').title).toBe('Apex Contender');
  });
});
