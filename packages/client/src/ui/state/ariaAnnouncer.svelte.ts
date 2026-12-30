type CancelScheduledAnnouncement = () => void;

function scheduleNextFrame(callback: () => void): CancelScheduledAnnouncement {
  if (typeof requestAnimationFrame === 'function' && typeof cancelAnimationFrame === 'function') {
    const id = requestAnimationFrame(callback);
    return () => cancelAnimationFrame(id);
  }
  const id = setTimeout(callback, 0);
  return () => clearTimeout(id);
}

class AriaAnnouncerStore {
  public politeMessage = $state('');
  public assertiveMessage = $state('');
  public politeNonce = $state(0);
  public assertiveNonce = $state(0);

  private politeSeq = 0;
  private assertiveSeq = 0;
  private cancelPoliteFrame: CancelScheduledAnnouncement | null = null;
  private cancelAssertiveFrame: CancelScheduledAnnouncement | null = null;

  public announcePolite(message: string): void {
    const trimmed = message.trim();
    if (!trimmed) return;

    this.cancelPoliteFrame?.();
    this.cancelPoliteFrame = null;

    const expectedNonce = ++this.politeSeq;
    this.politeNonce = expectedNonce;
    this.politeMessage = '';

    this.cancelPoliteFrame = scheduleNextFrame(() => {
      this.cancelPoliteFrame = null;
      if (this.politeSeq === expectedNonce) {
        this.politeMessage = trimmed;
      }
    });
  }

  public announceAssertive(message: string): void {
    const trimmed = message.trim();
    if (!trimmed) return;

    this.cancelAssertiveFrame?.();
    this.cancelAssertiveFrame = null;

    const expectedNonce = ++this.assertiveSeq;
    this.assertiveNonce = expectedNonce;
    this.assertiveMessage = '';

    this.cancelAssertiveFrame = scheduleNextFrame(() => {
      this.cancelAssertiveFrame = null;
      if (this.assertiveSeq === expectedNonce) {
        this.assertiveMessage = trimmed;
      }
    });
  }

  public clear(): void {
    this.cancelPoliteFrame?.();
    this.cancelPoliteFrame = null;
    this.cancelAssertiveFrame?.();
    this.cancelAssertiveFrame = null;
    this.politeMessage = '';
    this.assertiveMessage = '';
  }
}

export const ariaAnnouncer = new AriaAnnouncerStore();
