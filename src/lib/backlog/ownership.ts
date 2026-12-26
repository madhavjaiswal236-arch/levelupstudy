import type { Todo } from '@/context/AppContext';
import type { RoadmapDay } from './types';
import { getTaskSignature } from './signature';

export function ownedByPlan(task: Todo, planId: string): boolean {
  return Boolean(planId && task.isBacklogTask && task.backlogPlanId === planId);
}

// Require a unique chapter and task match in both directions.
export function bindLegacyTasks(todos: Todo[], planId: string, roadmap: RoadmapDay[]): Todo[] {
  if (!planId || !todos.some(t => t.isBacklogTask && !t.backlogPlanId && !t.isDeleted)) return todos;
  const targets = new Map<string, string[]>();
  for (const task of roadmap.flatMap(day => day.tasks)) {
    if (!task.chapterId) continue;
    const key = getTaskSignature({ ...task, backlogChapterId: task.chapterId });
    targets.set(key, [...(targets.get(key) || []), task.subject]);
  }
  const counts = new Map<string, number>();
  for (const task of todos) {
    if (!task.isBacklogTask || task.isDeleted || !task.backlogChapterId) continue;
    const key = getTaskSignature(task);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return todos.map(task => {
    if (!task.isBacklogTask || task.isDeleted || task.backlogPlanId || !task.backlogChapterId) return task;
    const key = getTaskSignature(task);
    const subjects = targets.get(key);
    if (counts.get(key) !== 1 || subjects?.length !== 1 ||
        (task.subject && task.subject !== subjects[0])) return task;
    return { ...task, backlogPlanId: planId };
  });
}

export function removableByPlan(task: Todo, planId: string): boolean {
  return ownedByPlan(task, planId) && !task.completed && !task.isDeleted;
}
