import type { EngineBank } from '../../src/game/engine-audio';

// Altera os caminhos aqui para substituir os sons em todas as plataformas.
// O Metro precisa de caminhos escritos diretamente dentro de require().
export const sounds = {
  // Volume dos motores entre 0 e 1. A buzina tem o seu próprio volume.
  engineVolume: 0.26,
  engines: {
    // coast = acelerador solto; power = a acelerar (opcional).
    crawler: { coast: require('./rally-coast.wav'), power: require('./rally-power.wav') },
    rally: { coast: require('./rally-coast.wav'), power: require('./rally-power.wav') },
    formula: { coast: require('./rally-coast.wav'), power: require('./rally-power.wav') },
    suv: { coast: require('./rally-coast.wav'), power: require('./rally-power.wav') },
    spy: { coast: require('./rally-coast.wav'), power: require('./rally-power.wav') },
    truck: { coast: require('./rally-coast.wav'), power: require('./rally-power.wav') },
    police: { coast: require('./rally-coast.wav'), power: require('./rally-power.wav') },
    boat: { coast: require('./rally-coast.wav'), power: require('./rally-power.wav') },
    bike: { coast: require('./rally-coast.wav'), power: require('./rally-power.wav') },
    wagon: { coast: require('./rally-coast.wav'), power: require('./rally-power.wav') },
    tram: { coast: require('./rally-coast.wav'), power: require('./rally-power.wav') },
    roadster: { coast: require('./rally-coast.wav'), power: require('./rally-power.wav') },
    ambulance: { coast: require('./rally-coast.wav'), power: require('./rally-power.wav') },
    steam: { coast: require('./rally-coast.wav'), power: require('./rally-power.wav') },
    cart: { coast: require('./rally-coast.wav'), power: require('./rally-power.wav') },
  } satisfies EngineBank<number>,
  horn: require('./horn.wav') as number,
};
