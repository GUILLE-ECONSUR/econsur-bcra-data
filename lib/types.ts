export type Variable = {
  /** Número de variable monetaria, o código ISO de la moneda. */
  id: string;
  descripcion: string;
  categoria: string;
  tipoSerie: string;
  periodicidad: string;
  unidad: string;
  moneda: string;
  desde: string;
  hasta: string;
  ultimo: number | null;
};
export type Point = { d: string; v: number };
