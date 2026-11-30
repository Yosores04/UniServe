export type Position = [number, number];
export type CampusPoint = { latitude: number; longitude: number };
export type CampusArea = { ring: Position[]; landmarks: (CampusPoint & { name: string })[] };

export function withinCampus(ring: Position[], point: CampusPoint) {
  const { longitude: x, latitude: y } = point;
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1], [bx, by] = ring[i];
    const cross = (x - ax) * (by - ay) - (y - ay) * (bx - ax);
    if (Math.abs(cross) < 1e-13 && x >= Math.min(ax,bx) && x <= Math.max(ax,bx) && y >= Math.min(ay,by) && y <= Math.max(ay,by)) return true;
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

export function campusPoint(area: CampusArea, label: string, point?: CampusPoint | null) {
  const candidate = point ?? area.landmarks.find(p => p.name.toLowerCase() === label.trim().toLowerCase());
  return candidate && withinCampus(area.ring, candidate) ? { latitude: candidate.latitude, longitude: candidate.longitude } : null;
}
