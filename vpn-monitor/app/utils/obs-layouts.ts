export const obsLayouts = {
  handcam: { label: 'Handcam', description: 'Moldura de câmera no canto inferior direito.' },
  cinema: {
    label: 'Cinema',
    description: 'Duas faixas de 135 px. Centralize a captura no quadro da live.'
  },
  'tarja-inferior': {
    label: 'Tarja inferior',
    description: 'Faixa de 270 px. Alinhe a captura ao topo do quadro da live.'
  }
} as const

export type ObsLayout = keyof typeof obsLayouts

export function isObsLayout(value: unknown): value is ObsLayout {
  return typeof value === 'string' && Object.hasOwn(obsLayouts, value)
}
