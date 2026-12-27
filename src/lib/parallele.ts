/** Traite les éléments à `simultanes` au plus en même temps ; les résultats gardent l'ordre. La première erreur arrête la suite. */
export async function enParallele<T, R>(elements: readonly T[], simultanes: number, traiter: (element: T, indice: number) => Promise<R>): Promise<R[]> {
  const resultats = new Array<R>(elements.length);
  let suivant = 0;
  let arret = false;
  const ouvrier = async () => {
    while (!arret && suivant < elements.length) {
      const indice = suivant++;
      try {
        resultats[indice] = await traiter(elements[indice]!, indice);
      } catch (erreur) {
        arret = true;
        throw erreur;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(simultanes, elements.length) }, ouvrier));
  return resultats;
}
