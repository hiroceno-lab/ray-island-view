// Visual-only copy of src/tools.js:291-317,331-346. The three yard props
// already come from the matching index.html:394-430 in the viewer entry.
export const toolDefs = {
  hoop: { shape: 'hoop', color: '#f4c24f' },
  rope: { shape: 'rope', color: '#dcbb80' },
  branch: { shape: 'branch', color: '#9a6c46' },
  stone: { shape: 'gem', color: '#8fd8c8', lightSource: true },
  tiedRing: { shape: 'hoop', color: '#d7bb83' },
  glowRing: { shape: 'hoop', color: '#9fdfd3', lightSource: true },
};

export const lightVisual = { dayColor: '#8fd8c8', nightColor: '#e58fd0', size: .11, glow: .9 };
export const neckSize = .5;

export function makeToolItem(T, col, id, k, night = false) {
  const tool = toolDefs[id] || toolDefs.stone;
  const shape = tool.shape || id;
  const color = col(tool.lightSource ? (night ? lightVisual.nightColor : lightVisual.dayColor) : tool.color);
  const mat = tool.lightSource
    ? new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: lightVisual.glow, flatShading: true, roughness: .4 })
    : new T.MeshStandardMaterial({ color, flatShading: true, roughness: .7 });
  const geo = shape === 'hoop' ? new T.TorusGeometry(.34 * k, .04 * k, 5, 14)
    : shape === 'rope' ? new T.TorusGeometry(.22 * k, .07 * k, 5, 10)
    : shape === 'branch' ? new T.CylinderGeometry(.03 * k, .045 * k, .9 * k, 4)
    : new T.IcosahedronGeometry(lightVisual.size * k, 0);
  const mesh = new T.Mesh(geo, mat); mesh.castShadow = true;
  if (shape === 'branch') mesh.rotation.z = 1.2;
  return mesh;
}

export function makeGroundTool(T, col, id, props, night = false) {
  // src/tools.js:60-62 uses these prebuilt props, then src/tools.js:309-317
  // reparents and positions them. Their geometry is owned by index.html.
  const mesh = props[id] || makeToolItem(T, col, id, 1, night);
  const shape = toolDefs[id]?.shape || id;
  const height = shape === 'hoop' ? .33 : toolDefs[id]?.lightSource ? lightVisual.size * .8 : .04;
  return { mesh, height, borrowed: !!props[id] };
}

export function makeWornTool(T, col, id, slot, scale, night = false) {
  const tool = toolDefs[id];
  const group = new T.Group();
  const k = slot === 'hand' ? .65 / scale : neckSize;
  const size = tool?.lightSource && tool.shape === 'gem' ? (slot === 'hand' ? .8 : neckSize) / scale : k;
  const item = makeToolItem(T, col, id, size, night);
  if (slot === 'neck') {
    const cord = new T.Mesh(new T.TorusGeometry(.2, .012, 4, 12),
      new T.MeshStandardMaterial({ color: col('#7a5a3c'), roughness: .9 }));
    cord.rotation.x = 1.15; cord.position.set(0, .12, -.16); group.add(cord);
  }
  group.add(item); group.traverse((o) => o.layers.set(1));
  return group;
}
