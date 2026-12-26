export const obsScenes = [
  { slug: 'comecando', label: 'Começando a live', color: '#74f5ff', sun: 440 },
  { slug: 'pausa', label: 'Em pausa', color: '#ffbd63', sun: 340 },
  { slug: 'encerrando', label: 'Encerrando', color: '#ff999f', sun: 545 },
  { slug: 'fora-do-ar', label: 'Fora do ar', color: '#a6bcff', sun: 290 }
] as const

export type ObsScene = (typeof obsScenes)[number]
