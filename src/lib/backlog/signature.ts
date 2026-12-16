/**
 * Canonical task signature generator for BacklogHQ & Tracker 360.
 * Eliminates practice task collisions and unifies reconciliation across
 * BacklogWizard, adaptive recalculation, and BacklogHQ.
 */

export function classifyPracticeSubtype(task: {
  backlogTaskSubtype?: string;
  text?: string;
  title?: string;
  id?: string | number;
}): 'final' | 'mid' | 'standard' {
  const explicitSub = (task.backlogTaskSubtype || '').toLowerCase().trim();
  const taskText = (task.text || task.title || '').toLowerCase().trim();
  const idStr = String(task.id || '').toLowerCase().trim();

  const isExplicitMid = explicitSub === 'mid' || idStr.endsWith('_practice_mid') || idStr.includes('practice_mid');
  if (isExplicitMid) return 'mid';

  const isFinal =
    explicitSub === 'final' ||
    /\b(mastery|final)\b/i.test(taskText) ||
    idStr.endsWith('_practice_final') ||
    idStr.includes('practice_final');
  if (isFinal) return 'final';

  const isMid =
    /\bmid\b/i.test(taskText) ||
    /\bpractice\s*\(\s*\d+\s*questions?\s*\)/i.test(taskText);
  if (isMid) return 'mid';

  return 'standard';
}

export function classifyRevisionSubtype(task: {
  backlogTaskSubtype?: string;
  text?: string;
  title?: string;
  id?: string | number;
  lectureNumber?: number;
}): string {
  const explicitSub = (task.backlogTaskSubtype || '').toLowerCase().trim();
  const taskText = (task.text || task.title || '').toLowerCase().trim();
  const idStr = String(task.id || '').toLowerCase().trim();
  const lecNum =
    typeof task.lectureNumber === 'number' && !isNaN(task.lectureNumber) ? task.lectureNumber : 0;

  if (explicitSub === 'final' || idStr.endsWith('_rev_final') || idStr.includes('rev_final')) {
    return 'final';
  }
  if (explicitSub.startsWith('part_')) return explicitSub;

  const partMatch = taskText.match(/\bpart\s*(\d+)\b/i);
  if (partMatch) return `part_${partMatch[1]}`;

  if (/\bfull\s+chapter\s+revision\b/i.test(taskText) || /\b(full|final)\b/i.test(taskText)) {
    return 'final';
  }
  if (lecNum > 0) return `lec_${lecNum}`;
  const revIdMatch = idStr.match(/_rev_(\d+)$/);
  if (revIdMatch) return `part_${revIdMatch[1]}`;
  return 'standard';
}

export function getTaskSignature(task: {
  backlogChapterId?: string;
  chapter?: string;
  subject?: string;
  backlogTaskType?: string;
  backlogTaskSubtype?: string;
  type?: string;
  lectureNumber?: number;
  text?: string;
  title?: string;
  id?: string | number;
}): string {
  const chap = (task.backlogChapterId || task.chapter || '').toLowerCase().trim();
  const rawType = (task.backlogTaskType || task.type || '').toLowerCase().trim();
  const lecNum = typeof task.lectureNumber === 'number' && !isNaN(task.lectureNumber) ? task.lectureNumber : 0;

  // 1. Practice tasks: distinguish mid-practice from final/mastery practice using word-boundary subtype classification
  if (rawType.includes('practice')) {
    const sub = classifyPracticeSubtype(task);
    return `${chap}_practice_${sub}`;
  }

  // 2. Revision tasks: distinguish interim part revisions from full chapter revisions
  if (rawType.includes('revision')) {
    const sub = classifyRevisionSubtype(task);
    return `${chap}_revision_${sub}`;
  }

  // 3. Test tasks
  if (rawType.includes('test')) {
    return `${chap}_test`;
  }

  // 4. Default: Lecture
  return `${chap}_lecture_${lecNum}`;
}

/**
 * Returns all possible legacy signature representations for a task.
 * Used during transition so existing completed tasks saved in localStorage or Firestore
 * are recognized without resurrection.
 */
export function getTaskSignaturesWithLegacy(task: {
  backlogChapterId?: string;
  chapter?: string;
  subject?: string;
  backlogTaskType?: string;
  backlogTaskSubtype?: string;
  type?: string;
  lectureNumber?: number;
  text?: string;
  title?: string;
  id?: string | number;
}): string[] {
  const canonical = getTaskSignature(task);
  const chap = (task.backlogChapterId || task.chapter || '').toLowerCase().trim();
  const rawType = (task.backlogTaskType || task.type || '').toLowerCase().trim();
  const lecNum = typeof task.lectureNumber === 'number' && !isNaN(task.lectureNumber) ? task.lectureNumber : 0;
  const legacy1 = `${chap}_${rawType}_${lecNum}`;
  const legacy2 = `${(task.subject || '').toLowerCase().trim()}_${chap}_${(task.text || task.title || '').toLowerCase().trim()}`;

  const set = new Set([canonical, legacy1, legacy2].filter(Boolean));
  return Array.from(set);
}
