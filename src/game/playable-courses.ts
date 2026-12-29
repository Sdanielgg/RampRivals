/** Published solo race catalog. Old courses stay in the physics/network
 * engine for compatibility, but old links cannot reopen retired solo maps. */
export const playableCourses={
  stunt:{name:'Rota dos Cumes',description:'1,56 km por volta · 3 voltas · 6 saltos e 2 montes.'},
  city:{name:'Cidade Néon',description:'Corrida urbana noturna · 3 voltas · 6 saltos e cruzamentos.'},
  valley:{name:'Vale Dourado',description:'Estradas de encosta · 3 voltas · salto sobre o rio ao pôr do sol.'},
  moon:{name:'Circuito Lunar',description:'Crateras, rochas e marcas no regolito · 3 voltas · gravidade reduzida.'},
} as const;
export type PlayableCourseId=keyof typeof playableCourses;
export function resolvePlayableCourse(value:unknown):PlayableCourseId{
  return value==='moon'?'moon':value==='valley'?'valley':value==='city'?'city':'stunt';
}
