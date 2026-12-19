export interface HandoverNotifier {
  notify(input: { event: 'human_handover' }): Promise<
    | { ok: true }
    | { ok: false; reason: 'unavailable' | 'rejected' }
  >
}

/** Deliberately excludes customer data and allows one notification attempt only. */
export async function requestHumanHandover(notifier: HandoverNotifier): Promise<boolean> {
  try {
    const result = await notifier.notify({ event: 'human_handover' })
    return result.ok
  } catch {
    return false
  }
}
