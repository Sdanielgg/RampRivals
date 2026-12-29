export type VehicleId = 'rally' | 'crawler' | 'cart' | 'steam' | 'ambulance' | 'roadster' | 'tram' | 'wagon' | 'bike' | 'boat' | 'formula' | 'suv' | 'spy' | 'truck' | 'police';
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
  police:{id:'police',name:'Patrulha Azul',category:'Polícia',color:'#164e88',
    benefit:'Carro-patrulha branco e azul, com letreiros, faróis LED e barra de emergência.',
    tradeoff:'Mesma física, velocidade e aceleração de todos os carros.',visualHeightScale:1},
  truck:{id:'truck',name:'Titan Cab',category:'Camião pesado',color:'#bc482d',
    benefit:'Camião europeu de cabine avançada com grelha alta, depósitos, espelhos e quinta roda.',
    tradeoff:'Mesma física, velocidade e aceleração de todos os carros.',visualHeightScale:1},
  spy:{id:'spy',name:'Phantom GT',category:'Coupé de espionagem',color:'#25292e',
    benefit:'Coupé preto metalizado de agente secreto, com capot longo, tejadilho fastback e vidros escurecidos.',
    tradeoff:'Mesma física, velocidade e aceleração de todos os carros.',visualHeightScale:1},
  suv:{id:'suv',name:'Atlas Sport',category:'SUV',color:'#50675d',
    benefit:'SUV desportivo com carroçaria esculpida, tejadilho panorâmico, frisos e jantes de liga leve.',
    tradeoff:'Mesma física, velocidade e aceleração de todos os carros.',visualHeightScale:1},
  formula:{id:'formula',name:'Apex F1',category:'Monolugar',color:'#ed7b25',
    benefit:'Monolugar de competição com halo, asas, difusor e rodas slick expostas.',
    tradeoff:'Mesma física, velocidade e aceleração de todos os carros.',visualHeightScale:1},
  boat:{id:'boat',name:'Atlântico GT',category:'Lancha',color:'#235d7a',
    benefit:'Lancha de recreio com casco em V, cabine aberta, bancos e motor fora de borda.',
    tradeoff:'Mesma física, velocidade e aceleração de todos os carros.',visualHeightScale:1},
  bike:{id:'bike',name:'Falcão R',category:'Moto desportiva',color:'#7656cc',
    benefit:'Moto desportiva com duas rodas visuais, carenagem, motor, guiador e escape.',
    tradeoff:'Mesma física, velocidade e aceleração de todos os carros.',visualHeightScale:1},
  wagon:{id:'wagon',name:'Carroça da Aldeia',category:'Carroça',color:'#617d4c',
    benefit:'Carroça de madeira com banco, ferragens, rodas de raios, barril e saco de carga.',
    tradeoff:'Mesma física, velocidade e aceleração de todos os carros.',visualHeightScale:1},
  tram:{id:'tram',name:'Elétrico da Ribeira',category:'Elétrico',color:'#dda937',
    benefit:'Elétrico clássico português com bancos de madeira, janelas e letreiro do Porto.',
    tradeoff:'Mesma física, velocidade e aceleração de todos os carros.',visualHeightScale:1},
  roadster:{id:'roadster',name:'Maré Roadster',category:'Descapotável',color:'#2458aa',
    benefit:'Descapotável desportivo de dois lugares com interior em pele e jantes de raios duplos.',
    tradeoff:'Mesma física, velocidade e aceleração de todos os carros.',visualHeightScale:1},
  ambulance:{id:'ambulance',name:'Resgate 112',category:'Ambulância',color:'#f04e19',
    benefit:'Ambulância de emergência com carroçaria alta, faixas refletoras e luzes azuis.',
    tradeoff:'Mesma física, velocidade e aceleração de todos os carros.',visualHeightScale:1},
  steam:{id:'steam',name:'Expresso a Vapor',category:'Locomotiva',color:'#245c48',
    benefit:'Locomotiva clássica com caldeira, chaminé, metais polidos e rodas de raios.',
    tradeoff:'Mesma física, velocidade e aceleração de todos os carros.',visualHeightScale:1},
  cart:{id:'cart',name:'Teddy Turbo',category:'Carrinho de compras',color:'#d54b36',
    benefit:'Cesto metálico, rodas com jantes e um urso de peluche sentado no carrinho.',
    tradeoff:'Mesma física, velocidade e aceleração de todos os carros.',visualHeightScale:1},
};
export const vehicles:Record<VehicleId,VehicleSpec>={
  rally:{...sharedVehiclePhysics,...appearances.rally},
  crawler:{...sharedVehiclePhysics,...appearances.crawler},
  cart:{...sharedVehiclePhysics,...appearances.cart},
  steam:{...sharedVehiclePhysics,...appearances.steam},
  ambulance:{...sharedVehiclePhysics,...appearances.ambulance},
  roadster:{...sharedVehiclePhysics,...appearances.roadster},
  tram:{...sharedVehiclePhysics,...appearances.tram},
  wagon:{...sharedVehiclePhysics,...appearances.wagon},
  bike:{...sharedVehiclePhysics,...appearances.bike},
  boat:{...sharedVehiclePhysics,...appearances.boat},
  formula:{...sharedVehiclePhysics,...appearances.formula},
  suv:{...sharedVehiclePhysics,...appearances.suv},
  spy:{...sharedVehiclePhysics,...appearances.spy},
  truck:{...sharedVehiclePhysics,...appearances.truck},
  police:{...sharedVehiclePhysics,...appearances.police},
};
export const vehicleList=Object.values(vehicles);
export function vehicleName(id:string){
  return vehicles[id as VehicleId]?.name??({jeep:'Serra 4×4 (arquivado)',gt3:'Serra GT3 (arquivado)'} as Record<string,string>)[id]??id;
}
export function groundClearance(spec:VehiclePhysicsSpec=sharedVehiclePhysics){
  return spec.wheelRadius+spec.suspensionRest-9.81/(4*spec.suspensionStiffness)-(spec.bellyDepth??.18)*spec.heightScale;
}
