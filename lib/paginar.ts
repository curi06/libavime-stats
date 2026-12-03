/**
 * Supabase (PostgREST) devuelve como máximo 1000 filas por consulta y corta
 * el resto SIN avisar. `traerTodo` pide la lista por tramos con `.range()`
 * hasta traerla completa.
 *
 * Uso: pasa una función que CONSTRUYA la consulta desde cero en cada tramo
 * (los constructores de supabase-js no se pueden reutilizar) y que termine en
 * `.range(desde, hasta)`. Para que los tramos no repitan ni salten filas, la
 * consulta debe tener un orden estable: su orden habitual y, al final,
 * `.order("id")` como desempate.
 *
 *   const { data, error } = await traerTodo((desde, hasta) =>
 *     supabase.from("jugadores").select("*").eq("liga_id", liga.id)
 *       .order("nombre").order("id").range(desde, hasta)
 *   );
 *
 * Devuelve la misma forma que una consulta normal ({ data, error }). Si un
 * tramo falla, devuelve ese error y `data: null`, igual que si hubiera
 * fallado la consulta única.
 */

export const TAMANO_TRAMO = 1000;

type Respuesta<T, E> = { data: T[] | null; error: E | null };

export async function traerTodo<T, E = unknown>(
  consulta: (desde: number, hasta: number) => PromiseLike<Respuesta<T, E>>,
  tamano: number = TAMANO_TRAMO
): Promise<Respuesta<T, E>> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += tamano) {
    const { data, error } = await consulta(desde, desde + tamano - 1);
    if (error) return { data: null, error };
    const tramo = data ?? [];
    filas.push(...tramo);
    if (tramo.length < tamano) break;
  }
  return { data: filas, error: null };
}
