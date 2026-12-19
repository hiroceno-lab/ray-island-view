const unknown = { shape: 'crystal', color: '#9fe8ff' };
export function createItemMesh(T, col, definitions, id, kind) {
  const def = definitions[id] || unknown;
  const shape = def.shape;
  let geo;
  if (shape === 'crystal') { geo = new T.OctahedronGeometry(.17, 0); geo.scale(.8, 1.7, .8); }
  else if (shape === 'sphere_small') geo = new T.SphereGeometry(.17, 7, 5);
  else if (shape === 'blob') geo = new T.IcosahedronGeometry(.2, 1);
  else if (shape === 'cone_spiral') geo = new T.ConeGeometry(.17, .4, 7);
  else if (shape === 'flat_card') geo = new T.BoxGeometry(.34, .025, .24);
  else geo = new T.IcosahedronGeometry(.11, 0);
  const color = col(def.color);
  const mesh = new T.Mesh(geo, new T.MeshStandardMaterial({ color, flatShading: true, roughness: .6,
    emissive: color, emissiveIntensity: id === 'unknown' ? .4 : .12 }));
  mesh.castShadow = true;
  return mesh;
}
