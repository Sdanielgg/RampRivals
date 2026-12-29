/** Published solo race catalog. Old courses stay in the physics/network
 * engine for compatibility, but old links cannot reopen retired solo maps. */
export const playableCourses={
  stunt:{name:'Rota dos Cumes',description:'1,56 km por volta · 3 voltas · 6 saltos e 2 montes.'},
  city:{name:'Cidade Néon',description:'Corrida urbana noturna · 3 voltas · 6 saltos e cruzamentos.'},
} as const;
export type PlayableCourseId=keyof typeof playableCourses;
export function resolvePlayableCourse(value:unknown):PlayableCourseId{
  return value==='city'?'city':'stunt';
}
