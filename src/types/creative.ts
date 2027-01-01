interface Base { id: string; x: number; y: number; w: number; h: number; rot: number; opacity: number }
export interface ImageFx { brightness: number; contrast: number; saturate: number; blur: number; flip: boolean }
export type Element =
  | (Base & { type: 'path'; points: [number, number][]; stroke: string; width: number })
  | (Base & { type: 'line'; stroke: string; width: number; /** runs from bottom-left instead of top-left */ up: boolean })
  | (Base & { type: 'rect' | 'ellipse'; fill: string; stroke: string; width: number; radius: number })
  | (Base & { type: 'text'; text: string; fill: string; size: number; font: string; bold: boolean })
  | (Base & { type: 'image'; file: string; fx: ImageFx })
