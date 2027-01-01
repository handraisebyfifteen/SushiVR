import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from '@iwsdk/core';
import { seg } from './detail.js';

/**
 * The deba (出刃包丁). On the Quest (2027-01-01) the user could not tell which
 * side of it cut: one flat grey plate, its point down by the edge. So, as a
 * real one is made: a thick dark back, clouded flats, and a wide bright bevel
 * (切刃) running out to a white edge that rises to the point. The bevel is on
 * both faces here (a real one has it on one), for the blade is seen from
 * either as the wrist turns.
 */
const LENGTH = 0.172;
const TIP_Z = -0.008;
const STATIONS = 26;
const BACK = new Color('#2C2F32');
const FLAT = new Color('#6C737A');
const BEVEL = new Color('#DDE4EA');
const EDGE = new Color('#FFFFFF');

const blade = new MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.35 });
const handleWood = new MeshStandardMaterial({ color: '#6B4A2E', roughness: 0.6 });
const horn = new MeshStandardMaterial({ color: '#1E1B19', roughness: 0.4 });

/** The edge (+Z) straight from the heel, then up to the point; the back (-Z) nearly straight, falling a little to it. */
const edgeZ = (x: number): number => (x < 0.1 ? 0.024 - 0.015 * x : 0.0225 - (0.0225 - TIP_Z) * ((x - 0.1) / (LENGTH - 0.1)) ** 2.2);
const backZ = (x: number): number => (x < 0.12 ? -0.024 + 0.0167 * x : -0.022 + (TIP_Z + 0.022) * ((x - 0.12) / (LENGTH - 0.12)) ** 1.5);
const thick = (x: number): number => (x < 0.12 ? 0.006 - 0.0125 * x : 0.0045 - 0.0033 * ((x - 0.12) / (LENGTH - 0.12)));

/** Lying flat on y = 0, its heel at the origin, its point toward +X. */
function bladeGeometry(): BufferGeometry {
  const at: number[] = [];
  const tint: number[] = [];
  const put = (c: Color, ...points: [number, number, number][]): void => {
    for (const [x, y, z] of points) {
      at.push(x, y + 0.003, z);
      tint.push(c.r, c.g, c.b);
    }
  };
  const quad = (c: Color, a: [number, number, number], b: [number, number, number], d: [number, number, number], e: [number, number, number]): void => put(c, a, b, d, a, d, e);
  const section = (i: number) => {
    const x = LENGTH * (1 - (1 - i / STATIONS) ** 1.3);
    const e = edgeZ(x), b = backZ(x), h = thick(x) / 2;
    const high = Math.max(0, e - b);
    return { x, h, b, e, mid: e - Math.min(0.016, high * 0.5), fine: e - Math.min(0.0028, high * 0.12) };
  };
  for (let i = 0; i < STATIONS; i++) {
    const p = section(i), q = section(i + 1);
    quad(BACK, [p.x, -p.h, p.b], [q.x, -q.h, q.b], [q.x, q.h, q.b], [p.x, p.h, p.b]);
    for (const s of [1, -1] as const) {
      const strip = (c: Color, z0: number, y0: number, z1: number, y1: number, w0: number, v0: number, w1: number, v1: number): void => {
        const a: [number, number, number] = [p.x, s * y0, z0], b: [number, number, number] = [p.x, s * y1, z1];
        const d: [number, number, number] = [q.x, s * v1, w1], e: [number, number, number] = [q.x, s * v0, w0];
        if (s > 0) quad(c, a, b, d, e);
        else quad(c, a, e, d, b);
      };
      const pf = p.h * 0.2, qf = q.h * 0.2;
      strip(FLAT, p.b, p.h, p.mid, p.h, q.b, q.h, q.mid, q.h);
      strip(BEVEL, p.mid, p.h, p.fine, pf, q.mid, q.h, q.fine, qf);
      strip(EDGE, p.fine, pf, p.e, 0, q.fine, qf, q.e, 0);
    }
  }
  const o = section(0);
  put(FLAT, [0, o.h, o.b], [0, -o.h, o.b], [0, -o.h, o.mid], [0, o.h, o.b], [0, -o.h, o.mid], [0, o.h, o.mid], [0, o.h, o.mid], [0, -o.h, o.mid], [0, 0, o.e]);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(tint), 3));
  g.computeVertexNormals();
  return g;
}

/** Like the board's knife: origin at the bolster, the blade along +X, lying flat, its edge at +Z. */
export function createDeba(): Group {
  const root = new Group();
  root.name = 'Deba';
  const part = (name: string, mesh: Mesh): Mesh => {
    mesh.name = name;
    root.add(mesh);
    return mesh;
  };
  part('Blade', new Mesh(bladeGeometry(), blade));
  const handle = part('Handle', new Mesh(new CylinderGeometry(0.012, 0.014, 0.12, seg(10), 1), handleWood));
  handle.rotation.z = Math.PI / 2;
  handle.position.set(-0.07, 0.006, 0);
  const bolster = part('Bolster', new Mesh(new CylinderGeometry(0.013, 0.013, 0.012, seg(10), 1), horn));
  bolster.rotation.z = Math.PI / 2;
  bolster.position.set(-0.006, 0.006, 0);
  return root;
}
