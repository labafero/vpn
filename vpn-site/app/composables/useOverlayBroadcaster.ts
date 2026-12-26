export function useOverlayBroadcaster() {
  return useState<string>('overlay:broadcaster', () => '')
}
