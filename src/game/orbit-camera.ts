export function smoothCameraYaw(current: number, target: number, dt: number, response = 2.2) {
  const difference = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + difference * (1 - Math.exp(-Math.max(0, dt) * response));
}

// The chase rig follows a horizontal heading, never the chassis pitch or roll.
// A car with constrained steering exposes that heading directly. Older tracks
// and network snapshots instead update their heading only on upright wheel contact.
type Rotation = { x: number; y: number; z: number; w: number };

export function createChaseHeading() {
  let heading = 0, target = 0, initialized = false;
  return {
    reset() { initialized = false; },
    update(rotation: Rotation, dt: number, response: number, snap: boolean,
      steeringHeading: number | null, grounded: boolean) {
      if (steeringHeading !== null) {
        target = steeringHeading;
      } else {
        const { x, y, z, w } = rotation;
        const upright = 1 - 2 * (x * x + z * z);
        // Freeze the last valid driving direction while airborne or overturned.
        // A newly spawned car may not yet have wheel contact.
        if (upright > .35 && (grounded || !initialized)) {
          target = Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y));
        }
      }
      heading = snap || !initialized ? target : smoothCameraYaw(heading, target, dt, response);
      initialized = true;
      return heading;
    },
  };
}

export function createOrbitCamera() {
  let yaw = 0.58;
  let pitch = 0.38;
  let drag: { id: number; x: number; y: number } | null = null;
  return {
    begin(id: number, x: number, y: number) {
      if (!drag) drag = { id, x, y };
    },
    move(id: number, x: number, y: number) {
      if (!drag || drag.id !== id) return;
      yaw -= (x - drag.x) * 0.006;
      pitch = Math.max(0.12, Math.min(1.35, pitch + (y - drag.y) * 0.006));
      drag.x = x; drag.y = y;
    },
    end(id: number) { if (drag?.id === id) drag = null; },
    cancel() { drag = null; },
    offset(distance: number) {
      return {
        x: Math.sin(yaw) * Math.cos(pitch) * distance,
        y: Math.sin(pitch) * distance,
        z: Math.cos(yaw) * Math.cos(pitch) * distance,
      };
    },
  };
}
