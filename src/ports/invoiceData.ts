export type OrderSnapshotReadResult =
  | { ok: true; snapshotJson: string | null }
  | { ok: false; reason: 'unavailable' | 'permission' | 'timeout' | 'invalid_response' }

/** Reads only the immutable snapshot for a system-generated Order ID. */
export interface OrderSnapshotReader {
  findSnapshotByOrderId(orderId: string): Promise<OrderSnapshotReadResult>
}
