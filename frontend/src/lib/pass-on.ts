/** A text for somebody else: with the share sheet of the phone, or by the clipboard at a desk. */
export async function passOn(text: string): Promise<'shared' | 'copied' | null> {
  try {
    if (typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ text });
      return 'shared';
    }
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    // Cancelled or not allowed
    return null;
  }
}
