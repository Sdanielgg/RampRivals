export type VehicleId = 'rally' | 'crawler';
export const defaultVehicleId:VehicleId='rally';

export type VehiclePhysicsSpec = {
  mass: number; widthScale: number; heightScale: number; lengthScale: number;
  wheelRadius: number; wheelWidth: number; track: number;
  suspensionRest: number; suspensionTravel: number; suspensionStiffness: number;
  grip: number; rollInfluence: number; steering: number;
  bellyDepth?: number; bumperDepth?: number; brakeForce?: number; downforceCoefficient?: number;
  high: { engineForce: number; forwardLimit: number; reverseLimit: number };
  low: { engineForce: number; forwardLimit: number; reverseLimit: number };
};

// One chassis for every skin. This is the balanced setup already validated on
// the jumps and both circuits. New models cannot introduce gameplay stats.
export const sharedVehiclePhysics:VehiclePhysicsSpec={
  mass:700,widthScale:1,heightScale:1,lengthScale:1,
  wheelRadius:.46,wheelWidth:.32,track:.96,
  suspensionRest:.34,suspensionTravel:.23,suspensionStiffness:30,
  grip:3.8,rollInfluence:.08,steering:.46,
  bellyDepth:.18,bumperDepth:.04,brakeForce:25,
  high:{engineForce:1850,forwardLimit:38,reverseLimit:8},
  low:{engineForce:3000,forwardLimit:9,reverseLimit:4},
};
export const sharedStuntSuspension={rest:.44,travel:.32,stiffness:26,compression:5.8,rebound:6.0};

type VehicleAppearance={
  id:VehicleId;name:string;category:string;color:string;benefit:string;tradeoff:string;visualHeightScale:number;
};
export type VehicleSpec=VehicleAppearance&VehiclePhysicsSpec;

const appearances:Record<VehicleId,VehicleAppearance>={
  rally:{id:'rally',name:'Vale Rally',category:'Rally',color:'#c6242d',
    benefit:'Carroçaria de rally com spoiler, linhas de competição e jantes desportivas.',
    tradeoff:'Mesma física, velocidade e aceleração de todos os carros.',visualHeightScale:.68},
  crawler:{id:'crawler',name:'Rocha Crawler',category:'Off-road',color:'#79a53b',
    benefit:'Carroçaria aberta, gaiola tubular e estilo todo-o-terreno.',
    tradeoff:'Mesma física, velocidade e aceleração de todos os carros.',visualHeightScale:1.02},
};
export const vehicles:Record<VehicleId,VehicleSpec>={
  rally:{...sharedVehiclePhysics,...appearances.rally},
  crawler:{...sharedVehiclePhysics,...appearances.crawler},
};
export const vehicleList=Object.values(vehicles);
export function vehicleName(id:string){
  return vehicles[id as VehicleId]?.name??({jeep:'Serra 4×4 (arquivado)',gt3:'Serra GT3 (arquivado)'} as Record<string,string>)[id]??id;
}
export function groundClearance(spec:VehiclePhysicsSpec=sharedVehiclePhysics){
  return spec.wheelRadius+spec.suspensionRest-9.81/(4*spec.suspensionStiffness)-(spec.bellyDepth??.18)*spec.heightScale;
}
