import { challengeCourse, challengeGates, challengeHeightAt, challengeSpawn } from './challenge-course';
import { stuntCourse, stuntGates, stuntHeightAt, stuntSpawn } from './stunt-course';
import { cityCourse,cityGates,cityHeightAt,citySpawn } from './city-course';
import { valleyCourse,valleyGates,valleyHeightAt,valleySpawn } from './valley-course';
import { moonCourse,moonGates,moonHeightAt,moonSpawn } from './moon-course';
import { defaultVehicleId,type VehicleId } from './vehicles';

export type LocalCourseId = 'challenge' | 'stunt' | 'city' | 'valley' | 'moon';
type Position = { x: number; y: number; z: number };
export type ChallengeStatus = {
  courseId: LocalCourseId; courseName: string; lap: number; laps: number;
  phase: 'idle' | 'countdown' | 'running' | 'finished';
  elapsed: number; countdown: number; passed: number; total: number;
  next: string; distance: number; recoveries: number; recoveryPenalty: number; best: number | null;
  vehicleId: VehicleId; bestByVehicle: Partial<Record<VehicleId, number>>;
};
export function formatRaceTime(seconds: number) {
  const ticks = Math.max(0, Math.floor(seconds * 100));
  const minutes = Math.floor(ticks / 6000).toString().padStart(2, '0');
  const secs = (Math.floor(ticks / 100) % 60).toString().padStart(2, '0');
  return `${minutes}:${secs}.${(ticks % 100).toString().padStart(2, '0')}`;
}
export function localCourse(id: LocalCourseId) {
  if(id==='moon')return {...moonCourse,gates:moonGates,spawn:moonSpawn,heightAt:moonHeightAt,gateClearance:24};
  if(id==='valley')return {...valleyCourse,gates:valleyGates,spawn:valleySpawn,heightAt:valleyHeightAt,gateClearance:18};
  if(id==='city')return { ...cityCourse,gates:cityGates,spawn:citySpawn,heightAt:cityHeightAt,gateClearance:20 };
  return id === 'stunt'
    ? { ...stuntCourse, gates: stuntGates, spawn: stuntSpawn, heightAt: stuntHeightAt, gateClearance: 20 }
    : { ...challengeCourse, laps: 1, gates: challengeGates, spawn: challengeSpawn, heightAt: challengeHeightAt, gateClearance: 4 };
}
export function createChallengeRun(bestByVehicle: Partial<Record<VehicleId, number>> = {}, courseId: LocalCourseId = 'challenge') {
  const course = localCourse(courseId);
  let phase: ChallengeStatus['phase'] = 'idle';
  let elapsed = 0; let countdown = 0; let passed = 0; let recoveries = 0;
  let vehicleId: VehicleId = defaultVehicleId;
  let previous: Position = { ...course.spawn };
  const total = course.gates.length * course.laps;
  const gateAt = (index: number) => index >= 0 && index < total ? course.gates[index % course.gates.length] : undefined;
  function status(position = previous): ChallengeStatus {
    const gate = gateAt(passed);
    return { courseId, courseName: course.name, lap: Math.min(course.laps, Math.floor(passed / course.gates.length) + 1), laps: course.laps,
      phase, elapsed, countdown, passed, total,
      next: gate?.name ?? 'Nível concluído', distance: gate ? Math.hypot(gate.x - position.x, gate.z - position.z) : 0,
      recoveries, recoveryPenalty: course.recoveryPenalty, best: bestByVehicle[vehicleId] ?? null, vehicleId, bestByVehicle: { ...bestByVehicle } };
  }
  return {
    status,
    start(id: VehicleId = defaultVehicleId) { vehicleId = id; phase = 'countdown'; elapsed = 0; countdown = course.countdown; passed = 0; recoveries = 0; previous = { ...course.spawn }; return status(); },
    cancel() { phase = 'idle'; return status(); },
    step(dt: number, position: Position) {
      if (phase === 'countdown') {
        countdown = Math.max(0, countdown - dt);
        if (countdown <= .00001) { countdown = 0; phase = 'running'; }
      } else if (phase === 'running') {
        const gate = gateAt(passed)!;
        const from = (previous.x - gate.x) * gate.dx + (previous.z - gate.z) * gate.dz;
        const to = (position.x - gate.x) * gate.dx + (position.z - gate.z) * gate.dz;
        let crossed = false; let fraction = 1;
        if (from < 0 && to >= 0 && Math.hypot(position.x - previous.x, position.z - previous.z) < 8) {
          fraction = -from / (to - from);
          const x = previous.x + (position.x - previous.x) * fraction;
          const z = previous.z + (position.z - previous.z) * fraction;
          const y = previous.y + (position.y - previous.y) * fraction;
          crossed = Math.abs((x - gate.x) * gate.nx + (z - gate.z) * gate.nz) <= gate.halfWidth
            && y >= course.heightAt(x, z) - .2 && y < course.heightAt(x, z) + course.gateClearance;
        }
        elapsed += dt * (crossed && passed === total - 1 ? fraction : 1);
        if (crossed) {
          passed++;
          if (passed === total) { phase = 'finished'; bestByVehicle[vehicleId] = Math.min(bestByVehicle[vehicleId] ?? Infinity, elapsed); }
        }
      }
      previous = { ...position }; return status(position);
    },
    recover() {
      if (phase !== 'running') return null;
      const gate = gateAt(passed - 1);
      const spawn = gate ? { x: gate.x + gate.dx * 3, z: gate.z + gate.dz * 3, yaw: Math.atan2(-gate.dx, -gate.dz) } : course.spawn;
      const point = { ...spawn, y: course.heightAt(spawn.x, spawn.z) + 1.4 };
      recoveries++; previous = point; return point;
    },
  };
}
