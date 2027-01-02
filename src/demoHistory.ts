import { assertState, REVIEW_WINDOW, EXTENSION_LENGTH, type EngineState } from './engine.ts';

// Local demo only. Stable IDs let existing demos gain examples without a reset.
export function withDemoHistory(input: EngineState): EngineState {
  const s = structuredClone(input);
  const day = 86_400_000;
  for (const goalId of ['gym', 'read', 'project']) {
    const g = s.goals.find(g => g.id === goalId);
    if (!g || s.evidence.some(e => e.goalId === goalId)) continue;
    const at = s.clock.virtual;
    for (const [index, status] of (['rejected', 'accepted'] as const).entries()) {
      const id = `demo-history-${goalId}-${index}`;
      const dueAt = at - (3 - index) * day;
      s.occurrences.push({ id, goalId, opensAt: dueAt - day, dueAt,
        stakeCents: Math.round(g.stake * 100), status: status === 'accepted' ? 'completed' : 'missed', resolvedAt: dueAt });
      s.evidence.push({ id: `${id}-proof`, occurrenceId: id, goalId,
        submittedAt: dueAt - 3_600_000, deadlineAt: dueAt,
        verification: 'Friend', friend: 'Alex', kind: 'Written evidence',
        text: goalId === 'gym' ? 'Demo check-in: 45-minute strength session, followed by a 10-minute cooldown.' : goalId === 'read' ? 'Demo check-in: read pages 41–60 of Atomic Habits and wrote down three takeaways.' : 'Demo check-in: finished the project settings screen and checked the mobile layout.',
        status, reviewedAt: dueAt - 1_800_000,
        reviewer: index === 1 ? 'ניר בירנבוים' : 'Alex',
        feedback: status === 'accepted' ? 'Looks good — nice follow-through!' : 'Please include a little more detail in your next check-in.' });
    }
    if (g.strictness !== 'Strict' && !s.requests.some(r => r.goalId === goalId)) {
      const occurrenceId = `demo-history-${goalId}-0`;
      const deadlineAt = at - 3 * day;
      s.requests.push({ id: `demo-history-${goalId}-extension`, occurrenceId, goalId,
        submittedAt: deadlineAt - 7_200_000, deadlineAt, reviewBy: deadlineAt + REVIEW_WINDOW,
        friend: 'Alex', kind: 'extension', reason: 'Demo request: work ran late. Could I have one extra day?',
        newDueAt: deadlineAt + EXTENSION_LENGTH, status: 'rejected', reviewedAt: deadlineAt - 3_600_000,
        reviewer: 'Alex', feedback: 'Let’s keep the original deadline this time.' });
    }
    // A real, reviewable pending example on the existing demo deadline.
    if (goalId === 'project') {
      const o = s.occurrences.find(o => o.goalId === goalId && o.status === 'active' && o.dueAt > s.lastNow);
      if (o && !s.requests.some(r => r.occurrenceId === o.id && r.status === 'pending')) {
        s.evidence.push({ id: 'demo-history-project-pending', occurrenceId: o.id, goalId,
          submittedAt: s.lastNow, deadlineAt: o.dueAt, verification: 'Friend', friend: g.friend,
          kind: 'Written evidence', text: 'Demo check-in: the working prototype is ready for your review.', status: 'pending' });
      }
    }
  }
  assertState(s);
  return s;
}
